/**
 * Tier A executable engine for Better BibTeX for Zotero
 * (@sci-workbench/dsh-better-bibtex-for-zotero).
 * Deterministic citation-key generation from a Zotero-like CSV: first
 * author surname + year + first alphanumeric title word, with collision suffix
 * resolution and an exportable mapping.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['generate_citation_keys'])

const TITLE_STOPWORDS = new Set(['a', 'an', 'the', 'of', 'for', 'and', 'in', 'on', 'to', 'with', 'from', 'by', 'as', 'at', 'is', 'are', 'be'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function surnameOf(author) {
  const cleaned = String(author ?? '').trim()
  if (!cleaned) return ''
  const firstAuthor = cleaned.split(';')[0].trim()
  if (firstAuthor.includes(',')) return firstAuthor.split(',')[0].trim()
  const parts = firstAuthor.split(/\s+/)
  return parts[parts.length - 1] ?? ''
}

function alphaToken(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function titleWord(title) {
  const words = String(title ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  for (const word of words) {
    if (word.length >= 2 && !TITLE_STOPWORDS.has(word)) return word
  }
  return 'untitled'
}

function suffixFor(index) {
  if (index <= 0) return ''
  const alphabet = 'abcdefghijklmnopqrstuvwxyz'
  let n = index - 1
  let out = ''
  do {
    out = alphabet[n % 26] + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}

async function generateCitationKeys({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('generate_citation_keys requires input_path to a CSV with author,title,year')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['author', 'title', 'year']) {
    if (!table.columns.includes(column)) throw new Error(`generate_citation_keys CSV must contain column "${column}"`)
  }
  const seeded = new Map()
  const rows = []
  let malformedRows = 0
  for (const row of table.rows) {
    const surname = alphaToken(surnameOf(row.author))
    const year = String(row.year ?? '').trim()
    const titleWordValue = titleWord(row.title)
    if (!surname || !year) {
      malformedRows += 1
      continue
    }
    const base = `${surname}${year}${titleWordValue}`
    const count = seeded.get(base) ?? 0
    seeded.set(base, count + 1)
    const key = `${base}${suffixFor(count)}`
    rows.push({ key, author: String(row.author ?? '').trim(), title: String(row.title ?? '').trim(), year, suffix: suffixFor(count) })
  }
  if (rows.length === 0) throw new Error('generate_citation_keys found no valid citation rows')

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'betterbibtex',
    pipName: 'betterbibtex',
    condaName: 'betterbibtex',
  })

  const summary = {
    task: 'generate_citation_keys',
    rowCount: rows.length,
    malformedRows,
    collisionCount: rows.filter(row => row.suffix !== '').length,
    keys: rows.map(row => row.key),
    rows,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'better_bibtex_keys.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const csvPath = join(outputDir, 'better_bibtex_keys.csv')
    const csvText = `key,author,year,suffix\n${rows.map(row => `${row.key},${JSON.stringify(row.author)},${row.year},${row.suffix}`).join('\n')}\n`
    await writeFile(csvPath, csvText, 'utf8')
    artifacts.push({ path: csvPath, sha256: sha256(csvText), format: 'csv' })
  }

  return {
    status: 'executed',
    task: 'generate_citation_keys',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Better BibTeX keys: ${rows.length} entries generated, ${summary.collisionCount} collision suffixes resolved. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'generate_citation_keys') return generateCitationKeys(ctx)
  throw new Error(`Unsupported Better BibTeX for Zotero Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
