/**
 * Tier A executable engine for ScholarCopilot (@sci-workbench/dsh-scholarcopilot).
 * Deterministic citation export: converts a candidate CSV (key,title,author,
 * year,venue,doi) into a BibTeX bibliography with duplicate-key reporting.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['build_bibtex'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function textField(value) {
  return String(value ?? '').replace(/\s+/g, ' ').replace(/[{}]/g, '').trim()
}

async function buildBibtex({ inputPath, outputDir }) {
  if (!inputPath) throw new Error('build_bibtex requires input_path to a CSV with key,title,author,year,venue,doi')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['key', 'title', 'author', 'year']) {
    if (!table.columns.includes(column)) throw new Error(`build_bibtex CSV must contain column "${column}"`)
  }
  const seen = new Set()
  const duplicates = []
  const entries = []
  let malformedRows = 0
  for (const row of table.rows) {
    const key = String(row.key ?? '').trim()
    const title = textField(row.title)
    const author = textField(row.author)
    const year = String(row.year ?? '').trim()
    if (!key || !title || !author || !year) {
      malformedRows += 1
      continue
    }
    if (seen.has(key)) {
      duplicates.push(key)
      continue
    }
    seen.add(key)
    entries.push({ key, title, author, year, venue: textField(row.venue), doi: textField(row.doi) })
  }
  if (entries.length === 0) throw new Error('build_bibtex found no valid entries')

  const bibtexText = entries.map((entry) => {
    const type = entry.venue ? 'article' : 'misc'
    const lines = [
      `@${type}{${entry.key},`,
      `  author = {${entry.author}},`,
      `  title = {${entry.title}},`,
      `  year = {${entry.year}},`,
    ]
    if (entry.venue) lines.push(`  journal = {${entry.venue}},`)
    if (entry.doi) lines.push(`  doi = {${entry.doi}},`)
    lines.push('}')
    return lines.join('\n')
  }).join('\n\n') + '\n'

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'scholarcopilot',
    pipName: 'scholarcopilot',
    condaName: 'scholarcopilot',
  })

  const summary = {
    task: 'build_bibtex',
    entryCount: entries.length,
    duplicateKeys: duplicates,
    malformedRows,
    bibtexBytes: Buffer.byteLength(bibtexText),
    keys: entries.map(entry => entry.key),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const bibPath = join(outputDir, 'references.bib')
    await writeFile(bibPath, bibtexText, 'utf8')
    artifacts.push({ path: bibPath, sha256: sha256(bibtexText), format: 'bib' })
    const jsonPath = join(outputDir, 'scholarcopilot_bibliography.json')
    const jsonText = `${JSON.stringify({ summary, entries }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'build_bibtex',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `ScholarCopilot bibliography export: ${summary.entryCount} entries, ${duplicates.length} duplicate keys, ${summary.malformedRows} malformed rows. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'build_bibtex') return buildBibtex(ctx)
  throw new Error(`Unsupported ScholarCopilot Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
