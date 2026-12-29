/**
 * Host service for SciWorkbench profile.
 * Serves:
 * - `/sci-market/index.json` (default git index, or dynamic local `.tgz` npm registry index when `?mode=tarball` / `SCI_WORKBENCH_MARKET_MODE=tarball`)
 * - `/sci-market/starters.json` (4 built-in zero-config scientific starter templates)
 * - `/sci-market/icons/*.svg` (plugin SVG icons)
 * - `/sci-market/tarballs/*.tgz` (local lightweight `.tgz` plugin tarballs from `workbench/dist/tarballs/`)
 * - `/sci-market/npm/<pkg>` (minimal npm packument endpoint backed by `tarball-manifest.json` for instant offline/local install)
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_EXAMPLES_DIR,
  listStarterTemplates,
  prepareStarterWorkspace,
} from './src/starter-templates.js'

const PACKAGE_DIR = fileURLToPath(new URL('.', import.meta.url))
const DEFAULT_MARKET_DIR = resolve(PACKAGE_DIR, '..', '..', 'market')
const DEFAULT_TARBALLS_DIR = resolve(PACKAGE_DIR, '..', '..', 'dist', 'tarballs')

export const name = 'sci-profile'
export const inject = ['webServer']

function isSafeIconName(fileName) {
  return /^[a-z0-9._-]+\.svg$/i.test(fileName) && basename(fileName) === fileName
}

function isSafeTarballName(fileName) {
  return /^[a-z0-9._-]+\.tgz$/i.test(fileName) && basename(fileName) === fileName
}

function resolveRequestOrigin(req) {
  const host = typeof req?.headers?.host === 'string' && req.headers.host.trim()
    ? req.headers.host.trim()
    : `127.0.0.1:${process.env.SCI_WORKBENCH_PORT || '3089'}`
  return `http://${host}`
}

async function loadTarballManifest(tarballsDir) {
  const manifestPath = join(tarballsDir, 'tarball-manifest.json')
  if (!existsSync(manifestPath)) return null
  try {
    return JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    return null
  }
}

export function apply(ctx, rawConfig = {}) {
  const marketDir = typeof rawConfig.marketDir === 'string' && rawConfig.marketDir.length > 0
    ? resolve(rawConfig.marketDir)
    : DEFAULT_MARKET_DIR
  const examplesDir = typeof rawConfig.examplesDir === 'string' && rawConfig.examplesDir.length > 0
    ? resolve(rawConfig.examplesDir)
    : DEFAULT_EXAMPLES_DIR
  const tarballsDir = typeof rawConfig.tarballsDir === 'string' && rawConfig.tarballsDir.length > 0
    ? resolve(rawConfig.tarballsDir)
    : DEFAULT_TARBALLS_DIR

  // Optionally register zero-config starter tools when the `tools` service is present.
  const registerStarterTools = (toolsSvc) => {
    if (!toolsSvc || typeof toolsSvc.register !== 'function') return
    toolsSvc.register({
      name: 'sci_starter_list',
      description: 'List the 4 built-in zero-config scientific starter templates and synthetic example datasets (volcano plot, FASTA QC, Lipinski screening, single-cell QC).',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      async execute() {
        const templates = await listStarterTemplates(examplesDir)
        return { ok: true, count: templates.length, templates }
      },
    })
    toolsSvc.register({
      name: 'sci_starter_prepare',
      description: 'Copy a built-in synthetic scientific example dataset into the current workspace so first-time users can immediately run publication plotting or Tier A analysis.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            enum: ['nature-volcano-plot', 'bio-fasta-qc', 'chem-lipinski-screen', 'sc-expression-qc'],
            description: 'Starter template identifier.',
          },
          output_dir: {
            type: 'string',
            description: 'Relative target subdirectory inside the current workspace (default: sci-starter-demo).',
          },
        },
        required: ['template_id'],
        additionalProperties: false,
      },
      async execute(args, toolCtx) {
        const cwd = toolCtx?.cwd ?? process.cwd()
        return await prepareStarterWorkspace(args.template_id, {
          examplesDir,
          cwd,
          outputDir: args.output_dir ?? 'sci-starter-demo',
        })
      },
    })
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (inner) => registerStarterTools(inner.tools))
  } else if (ctx.tools) {
    registerStarterTools(ctx.tools)
  }

  ctx.on('webserver/request', async (req, res, next) => {
    const rawUrl = req?.url ?? ''
    let parsedUrl = null
    try {
      parsedUrl = new URL(rawUrl, 'http://127.0.0.1')
    } catch {
      return next()
    }
    const pathname = parsedUrl.pathname

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next()
    }

    if (pathname === '/sci-market/index.json') {
      const indexPath = join(marketDir, 'index.json')
      if (!existsSync(indexPath)) {
        res.statusCode = 404
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'market index not found' }))
        return
      }
      const mode = parsedUrl.searchParams.get('mode') || process.env.SCI_WORKBENCH_MARKET_MODE || 'git'
      if (mode === 'tarball') {
        const manifest = await loadTarballManifest(tarballsDir)
        if (manifest && Array.isArray(manifest.packages) && manifest.packages.length > 0) {
          const index = JSON.parse(await readFile(indexPath, 'utf8'))
          const packedNames = new Set(manifest.packages.map(p => p.name))
          const registry = `${resolveRequestOrigin(req)}/sci-market/npm`
          const rewritten = {
            ...index,
            plugins: (index.plugins ?? []).map(p => {
              if (!packedNames.has(p.name)) return p
              return {
                ...p,
                versions: (p.versions ?? []).map(v => ({
                  ...v,
                  source: { type: 'npm', registry },
                })),
              }
            }),
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Cache-Control', 'no-store')
          res.end(req.method === 'HEAD' ? undefined : JSON.stringify(rewritten))
          return
        }
      }
      const data = await readFile(indexPath)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(req.method === 'HEAD' ? undefined : data)
      return
    }

    if (pathname === '/sci-market/starters.json') {
      const templates = await listStarterTemplates(examplesDir)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ format: 1, templates }, null, 2))
      return
    }

    const tarballPrefix = '/sci-market/tarballs/'
    if (pathname.startsWith(tarballPrefix)) {
      const fileName = pathname.slice(tarballPrefix.length)
      if (!isSafeTarballName(fileName)) {
        res.statusCode = 400
        res.end('invalid tarball path')
        return
      }
      const tarballPath = join(tarballsDir, fileName)
      if (!existsSync(tarballPath)) {
        res.statusCode = 404
        res.end('tarball not found')
        return
      }
      const gz = await readFile(tarballPath)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/gzip')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.end(req.method === 'HEAD' ? undefined : gz)
      return
    }

    const npmPrefix = '/sci-market/npm/'
    if (pathname.startsWith(npmPrefix)) {
      let pkgName = ''
      try {
        pkgName = decodeURIComponent(pathname.slice(npmPrefix.length)).replace(/\/+$/, '')
      } catch {
        res.statusCode = 400
        res.end('invalid package name')
        return
      }
      const manifest = await loadTarballManifest(tarballsDir)
      const found = manifest?.packages?.find(p => p.name === pkgName)
      if (!found) {
        res.statusCode = 404
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'package not found' }))
        return
      }
      const origin = resolveRequestOrigin(req)
      const packument = {
        name: found.name,
        'dist-tags': { latest: found.version },
        versions: {
          [found.version]: {
            name: found.name,
            version: found.version,
            dist: {
              tarball: `${origin}/sci-market/tarballs/${found.fileName}`,
              shasum: found.shasum,
              integrity: found.integrity,
            },
          },
        },
      }
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(packument))
      return
    }

    const iconPrefix = '/sci-market/icons/'
    if (pathname.startsWith(iconPrefix)) {
      const fileName = pathname.slice(iconPrefix.length)
      if (!isSafeIconName(fileName)) {
        res.statusCode = 400
        res.end('invalid icon path')
        return
      }
      const iconPath = join(marketDir, 'icons', fileName)
      if (!existsSync(iconPath)) {
        res.statusCode = 404
        res.end('icon not found')
        return
      }
      const svg = await readFile(iconPath)
      res.statusCode = 200
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
      res.setHeader('Content-Security-Policy', "script-src 'none'")
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.end(req.method === 'HEAD' ? undefined : svg)
      return
    }

    return next()
  })
}
