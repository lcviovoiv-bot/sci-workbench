/**
 * Research Group "Graduation One-Click Handover Archive" builder.
 * Walks a project directory safely (excludes secrets/cache/node_modules and
 * refuses symlinks escaping the source root), computes SHA-256 checksums for
 * every archived file, and emits `HANDOFF_MANIFEST.json` + `HANDOFF_README.md`.
 */

import { createHash } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { extname, join, relative, resolve, sep } from 'node:path'

const EXCLUDED_DIRS = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv', '.pytest_cache', '.DS_Store'])
const SECRET_PATTERN = /(^\.env(\.|$)|id_rsa|id_ed25519|\.pem$|\.key$|credentials|gateway-auth\.json$)/i

function classifyFile(relPath) {
  const ext = extname(relPath).toLowerCase()
  if (['.csv', '.tsv', '.json', '.parquet', '.h5', '.h5ad', '.nc', '.fasta', '.fa', '.fastq', '.pdb', '.cif', '.sdf'].includes(ext)) return 'data'
  if (['.py', '.r', '.sh', '.mjs', '.js', '.ipynb', '.jl'].includes(ext)) return 'script'
  if (['.svg', '.png', '.jpg', '.jpeg', '.pdf', '.tiff'].includes(ext)) return 'figure_or_doc'
  if (['.md', '.txt', '.yml', '.yaml', '.toml'].includes(ext)) return 'metadata'
  return 'other'
}

async function walkSafe(rootReal, currentDir, maxFiles, collected, skippedSecrets) {
  if (collected.length >= maxFiles) return
  const entries = (await readdir(currentDir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (collected.length >= maxFiles) break
    if (EXCLUDED_DIRS.has(entry.name)) continue
    const full = join(currentDir, entry.name)
    const st = await lstat(full)
    if (st.isSymbolicLink()) {
      const targetReal = await realpath(full).catch(() => null)
      if (!targetReal || (targetReal !== rootReal && !targetReal.startsWith(rootReal + sep))) {
        continue
      }
      continue
    }
    const rel = relative(rootReal, full).split('\\').join('/')
    if (SECRET_PATTERN.test(entry.name)) {
      skippedSecrets.push(rel)
      continue
    }
    if (entry.isDirectory()) {
      await walkSafe(rootReal, full, maxFiles, collected, skippedSecrets)
    } else if (entry.isFile()) {
      const buf = await readFile(full)
      const sha256 = createHash('sha256').update(buf).digest('hex')
      collected.push({
        path: rel,
        category: classifyFile(rel),
        sizeBytes: buf.byteLength,
        sha256,
      })
    }
  }
}

export async function buildLabHandoffArchive({
  sourceDir,
  outputDir,
  projectName = 'SciWorkbench Research Project',
  author = 'Researcher',
  maxFiles = 500,
} = {}) {
  const srcRoot = await realpath(resolve(sourceDir))
  const outRoot = resolve(outputDir || join(srcRoot, 'handoff-archive'))
  await mkdir(outRoot, { recursive: true })

  const files = []
  const skippedSecrets = []
  await walkSafe(srcRoot, srcRoot, maxFiles, files, skippedSecrets)

  const countsByCategory = { data: 0, script: 0, figure_or_doc: 0, metadata: 0, other: 0 }
  let totalBytes = 0
  for (const f of files) {
    countsByCategory[f.category] = (countsByCategory[f.category] || 0) + 1
    totalBytes += f.sizeBytes
  }

  const manifest = {
    schemaVersion: 1,
    projectName,
    author,
    generatedAt: new Date().toISOString(),
    sourceDirName: srcRoot.split(sep).pop(),
    fileCount: files.length,
    totalBytes,
    countsByCategory,
    skippedSecretFiles: skippedSecrets,
    files,
  }

  const manifestPath = join(outRoot, 'HANDOFF_MANIFEST.json')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  const readmeLines = [
    `# ${projectName} — 课题组交接归档清单`,
    '',
    `- 交接人：${author}`,
    `- 生成时间：${manifest.generatedAt}`,
    `- 归档文件数：**${manifest.fileCount}**（总大小 ${Math.round((totalBytes / 1024) * 10) / 10} KB）`,
    `- 分类统计：数据 ${countsByCategory.data} / 脚本 ${countsByCategory.script} / 图表文档 ${countsByCategory.figure_or_doc} / 配置说明 ${countsByCategory.metadata} / 其他 ${countsByCategory.other}`,
    ...(skippedSecrets.length > 0 ? [`- 已自动排除敏感文件（共 ${skippedSecrets.length} 项）：${skippedSecrets.join(', ')}`] : []),
    '',
    '## 文件与 SHA-256 校验表',
    '',
    '| Path | Category | Size (B) | SHA-256 |',
    '| --- | --- | ---: | --- |',
    ...files.slice(0, 200).map(f => `| \`${f.path}\` | ${f.category} | ${f.sizeBytes} | \`${f.sha256.slice(0, 16)}…\` |`),
  ]
  const readmePath = join(outRoot, 'HANDOFF_README.md')
  await writeFile(readmePath, `${readmeLines.join('\n')}\n`, 'utf8')

  return {
    ok: true,
    manifestPath,
    readmePath,
    fileCount: manifest.fileCount,
    totalBytes,
    countsByCategory,
    skippedSecretFiles: skippedSecrets,
  }
}
