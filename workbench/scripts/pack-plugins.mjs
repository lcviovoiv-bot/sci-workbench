#!/usr/bin/env node
/**
 * Zero-dependency plugin `.tgz` packer for SciWorkbench.
 *
 * Packs every plugin under `workbench/packages/*` (4 core + 659 AI4S) into
 * standard npm-compatible `.tgz` archives (`package/...` layout) using pure
 * Node.js POSIX ustar + gzip, writes `tarball-manifest.json` with SHA-1/SHA-256/SHA-512
 * integrity + `SHA256SUMS.txt`, and optionally emits:
 * - DSH `format: 1` npm-registry market index (`market-npm-index.json`)
 * - Static npm registry packument metadata (`npm/@sci-workbench/<pkg>`) for
 *   Releases / static hosting / local `/sci-market/npm` serving.
 *
 * Usage:
 *   node workbench/scripts/pack-plugins.mjs \
 *     [--out workbench/dist/tarballs] \
 *     [--only sci-plot,rdkit] \
 *     [--registry <registry-url>] \
 *     [--tarball-base-url <tarball-base-url>] \
 *     [--emit-static-npm]
 */

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const PACKAGES_DIR = join(WORKBENCH_DIR, 'packages')
const MARKET_INDEX_PATH = join(WORKBENCH_DIR, 'market', 'index.json')
const DEFAULT_OUT_DIR = join(WORKBENCH_DIR, 'dist', 'tarballs')

const IGNORED_NAMES = new Set(['.DS_Store', 'node_modules', '.git', 'Thumbs.db'])

function writeOctal(buf, offset, length, value) {
  const oct = Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, '0')
  buf.write(oct.slice(-(length - 1)), offset, length - 1, 'ascii')
  buf[offset + length - 1] = 0
}

function createTarHeader(entryPath, size, mtimeSec = 1700000000) {
  const header = Buffer.alloc(512, 0)
  let name = entryPath
  let prefix = ''
  if (Buffer.byteLength(name) > 100) {
    const idx = name.lastIndexOf('/')
    if (idx > 0 && Buffer.byteLength(name.slice(0, idx)) <= 155 && Buffer.byteLength(name.slice(idx + 1)) <= 100) {
      prefix = name.slice(0, idx)
      name = name.slice(idx + 1)
    } else {
      throw new Error(`Tar entry path too long (>100 bytes): ${entryPath}`)
    }
  }
  header.write(name, 0, 100, 'utf8')
  writeOctal(header, 100, 8, 0o644)
  writeOctal(header, 108, 8, 0)
  writeOctal(header, 116, 8, 0)
  writeOctal(header, 124, 12, size)
  writeOctal(header, 136, 12, mtimeSec)
  header.fill(0x20, 148, 156) // checksum placeholder spaces
  header[156] = 0x30 // '0' regular file
  header.write('ustar\0', 257, 6, 'ascii')
  header.write('00', 263, 2, 'ascii')
  if (prefix) {
    header.write(prefix, 345, 155, 'utf8')
  }
  let checksum = 0
  for (let i = 0; i < 512; i += 1) checksum += header[i]
  writeOctal(header, 148, 7, checksum)
  header[155] = 0x20
  return header
}

async function collectFiles(dir, rootDir) {
  const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
  const files = []
  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath, rootDir)))
    } else if (entry.isFile()) {
      const rel = relative(rootDir, fullPath).split('\\').join('/')
      files.push({ fullPath, rel })
    }
  }
  return files
}

export function buildNpmPackument(pkgMeta, tarballUrl) {
  return {
    name: pkgMeta.name,
    'dist-tags': {
      latest: pkgMeta.version,
    },
    versions: {
      [pkgMeta.version]: {
        name: pkgMeta.name,
        version: pkgMeta.version,
        dist: {
          tarball: tarballUrl,
          shasum: pkgMeta.shasum,
          integrity: pkgMeta.integrity,
        },
      },
    },
  }
}

export async function packSinglePlugin(pkgDir, outDir) {
  const pkgJsonPath = join(pkgDir, 'package.json')
  const pkgJson = JSON.parse(await readFile(pkgJsonPath, 'utf8'))
  const slug = pkgDir.split('/').pop()
  const version = pkgJson.version || '0.1.0'
  const files = await collectFiles(pkgDir, pkgDir)

  const chunks = []
  for (const file of files) {
    const data = await readFile(file.fullPath)
    const header = createTarHeader(`package/${file.rel}`, data.byteLength)
    chunks.push(header, data)
    const rem = data.byteLength % 512
    if (rem !== 0) {
      chunks.push(Buffer.alloc(512 - rem, 0))
    }
  }
  chunks.push(Buffer.alloc(1024, 0)) // EOF two 512-byte zero blocks

  const tarBuffer = Buffer.concat(chunks)
  const gzBuffer = gzipSync(tarBuffer, { level: 9, mtime: 0 })
  const fileName = `${slug}-${version}.tgz`
  const outPath = join(outDir, fileName)
  await writeFile(outPath, gzBuffer)

  const shasum = createHash('sha1').update(gzBuffer).digest('hex')
  const sha256 = createHash('sha256').update(gzBuffer).digest('hex')
  const sha512 = `sha512-${createHash('sha512').update(gzBuffer).digest('base64')}`

  return {
    slug,
    name: pkgJson.name,
    version,
    fileName,
    fileCount: files.length,
    sizeBytes: gzBuffer.byteLength,
    shasum,
    sha256,
    integrity: sha512,
  }
}

export async function packAllPlugins(options = {}) {
  const packagesDir = resolve(options.packagesDir ?? PACKAGES_DIR)
  const outDir = resolve(options.outDir ?? DEFAULT_OUT_DIR)
  const onlySet = Array.isArray(options.only) && options.only.length > 0 ? new Set(options.only) : null
  const registry = typeof options.registry === 'string' && options.registry.trim().length > 0
    ? options.registry.trim().replace(/\/+$/, '')
    : null
  const tarballBaseUrl = typeof options.tarballBaseUrl === 'string' && options.tarballBaseUrl.trim().length > 0
    ? options.tarballBaseUrl.trim().replace(/\/+$/, '')
    : registry
  const emitStaticNpm = Boolean(options.emitStaticNpm)

  await mkdir(outDir, { recursive: true })
  const dirs = (await readdir(packagesDir, { withFileTypes: true }))
    .filter(e => e.isDirectory() && (!onlySet || onlySet.has(e.name)))
    .map(e => e.name)
    .sort()

  const results = []
  let totalBytes = 0
  const CONCURRENCY = 16
  for (let i = 0; i < dirs.length; i += CONCURRENCY) {
    const batch = dirs.slice(i, i + CONCURRENCY)
    const packed = await Promise.all(batch.map(d => packSinglePlugin(join(packagesDir, d), outDir)))
    for (const item of packed) {
      results.push(item)
      totalBytes += item.sizeBytes
    }
  }

  const manifest = {
    format: 1,
    generatedAt: new Date().toISOString(),
    packageCount: results.length,
    totalBytes,
    totalMB: Math.round((totalBytes / (1024 * 1024)) * 100) / 100,
    packages: results,
  }
  const manifestPath = join(outDir, 'tarball-manifest.json')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  const checksumsPath = join(outDir, 'SHA256SUMS.txt')
  const checksumLines = results.map(r => `${r.sha256}  ${r.fileName}`)
  await writeFile(checksumsPath, `${checksumLines.join('\n')}\n`, 'utf8')

  let staticNpmDir = null
  if (emitStaticNpm && tarballBaseUrl) {
    staticNpmDir = join(outDir, 'npm')
    await mkdir(staticNpmDir, { recursive: true })
    for (const item of results) {
      const tarballUrl = `${tarballBaseUrl}/${item.fileName}`
      const packument = buildNpmPackument(item, tarballUrl)
      const relPkgPath = item.name.replace(/^\/+/, '')
      const targetPath = join(staticNpmDir, relPkgPath)
      await mkdir(dirname(targetPath), { recursive: true })
      await writeFile(targetPath, `${JSON.stringify(packument, null, 2)}\n`, 'utf8')
    }
  }

  let npmIndexPath = null
  if (registry && existsSync(MARKET_INDEX_PATH)) {
    const index = JSON.parse(await readFile(MARKET_INDEX_PATH, 'utf8'))
    const packedNames = new Set(results.map(r => r.name))
    const rewritten = {
      ...index,
      plugins: (index.plugins ?? []).map(p => {
        if (!packedNames.has(p.name)) return p
        return {
          ...p,
          versions: (p.versions ?? []).map(v => ({
            ...v,
            source: {
              type: 'npm',
              registry,
            },
          })),
        }
      }),
    }
    npmIndexPath = join(outDir, 'market-npm-index.json')
    await writeFile(npmIndexPath, `${JSON.stringify(rewritten, null, 2)}\n`, 'utf8')
  }

  return { manifest, manifestPath, checksumsPath, npmIndexPath, staticNpmDir }
}

function parseArgs(argv) {
  const opts = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out' && argv[i + 1]) {
      opts.outDir = argv[++i]
    } else if (arg === '--only' && argv[i + 1]) {
      opts.only = argv[++i].split(',').map(s => s.trim()).filter(Boolean)
    } else if (arg === '--registry' && argv[i + 1]) {
      opts.registry = argv[++i]
    } else if (arg === '--tarball-base-url' && argv[i + 1]) {
      opts.tarballBaseUrl = argv[++i]
    } else if (arg === '--emit-static-npm') {
      opts.emitStaticNpm = true
    }
  }
  return opts
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  packAllPlugins(parseArgs(process.argv.slice(2)))
    .then(({ manifest, manifestPath, checksumsPath, npmIndexPath, staticNpmDir }) => {
      console.log(JSON.stringify({
        packageCount: manifest.packageCount,
        totalBytes: manifest.totalBytes,
        totalMB: manifest.totalMB,
        manifestPath,
        checksumsPath,
        npmIndexPath,
        staticNpmDir,
      }, null, 2))
    })
    .catch(err => {
      console.error(err)
      process.exit(1)
    })
}
