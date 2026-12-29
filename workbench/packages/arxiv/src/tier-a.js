/**
 * Tier A executable engine for arXiv (@sci-workbench/dsh-arxiv).
 * Supports read-only arXiv Atom API search and deterministic Atom XML parsing + BibTeX export.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'search_arxiv',
  'parse_atom_feed',
])

const ARXIV_API_URL = 'https://export.arxiv.org/api/query'
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function decodeXmlEntities(str) {
  return String(str ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i')
  const m = block.match(re)
  return m ? decodeXmlEntities(m[1]) : ''
}

function parseAtomEntries(xmlText) {
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
  const entries = []
  let match
  while ((match = entryRegex.exec(xmlText)) !== null) {
    const block = match[1]
    const rawId = extractTag(block, 'id')
    const arxivIdMatch = rawId.match(/abs\/([^?#\s]+)/i)
    const arxivId = arxivIdMatch ? arxivIdMatch[1] : rawId
    const title = extractTag(block, 'title')
    const summary = extractTag(block, 'summary')
    const published = extractTag(block, 'published')
    const updated = extractTag(block, 'updated')
    const yearMatch = published.match(/^(\d{4})/)
    const year = yearMatch ? Number(yearMatch[1]) : null

    const authors = []
    const authorRegex = /<author\b[^>]*>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi
    let am
    while ((am = authorRegex.exec(block)) !== null) {
      const name = decodeXmlEntities(am[1])
      if (name) authors.push(name)
    }

    const categories = []
    const catRegex = /<category\b[^>]*term="([^"]+)"[^>]*\/?>/gi
    let cm
    while ((cm = catRegex.exec(block)) !== null) {
      if (cm[1] && !categories.includes(cm[1])) categories.push(cm[1])
    }

    const pdfMatch = block.match(/<link\b[^>]*title="pdf"[^>]*href="([^"]+)"/i)
      ?? block.match(/<link\b[^>]*href="([^"]+)"[^>]*title="pdf"/i)
    const pdfUrl = pdfMatch ? pdfMatch[1] : (arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null)

    if (title || arxivId) {
      entries.push({
        arxivId,
        title,
        authors,
        published,
        updated,
        year,
        primaryCategory: categories[0] ?? null,
        categories,
        pdfUrl,
        summary,
      })
    }
  }
  return entries
}

function escapeBib(str) {
  return String(str ?? '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
}

function buildArxivBibtex(entries) {
  const seen = new Set()
  const blocks = entries.map((e, idx) => {
    const surname = (e.authors[0] ?? 'arxiv').split(/\s+/).pop().replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'arxiv'
    const baseKey = `${surname}${e.year ?? 'nd'}_${(e.arxivId || `p${idx + 1}`).replace(/[^a-zA-Z0-9]/g, '')}`
    let key = baseKey
    let n = 2
    while (seen.has(key)) key = `${baseKey}_${n++}`
    seen.add(key)
    const lines = [
      `@misc{${key},`,
      `  title = {${escapeBib(e.title)}},`,
    ]
    if (e.authors.length) lines.push(`  author = {${e.authors.map(escapeBib).join(' and ')}},`)
    if (e.year) lines.push(`  year = {${e.year}},`)
    if (e.arxivId) lines.push(`  eprint = {${escapeBib(e.arxivId)}},`)
    lines.push('  archivePrefix = {arXiv},')
    if (e.primaryCategory) lines.push(`  primaryClass = {${escapeBib(e.primaryCategory)}},`)
    lines.push('}')
    return lines.join('\n')
  })
  return blocks.join('\n\n') + (blocks.length ? '\n' : '')
}

function summarizeEntries(entries) {
  const dedup = new Map()
  for (const e of entries) {
    const key = e.arxivId ? e.arxivId.replace(/v\d+$/i, '') : e.title.toLowerCase()
    if (!dedup.has(key)) dedup.set(key, e)
  }
  const unique = [...dedup.values()]
  const categoryCounts = {}
  const yearCounts = {}
  for (const e of unique) {
    if (e.primaryCategory) categoryCounts[e.primaryCategory] = (categoryCounts[e.primaryCategory] ?? 0) + 1
    if (e.year) yearCounts[e.year] = (yearCounts[e.year] ?? 0) + 1
  }
  return {
    totalParsed: entries.length,
    uniquePapers: unique.length,
    duplicatesRemoved: entries.length - unique.length,
    categoryCounts,
    yearCounts,
    papers: unique,
  }
}

async function searchArxiv({ outputDir, params = {}, timeoutMs = 15000, signal }) {
  const query = String(params.query ?? '').trim()
  if (!query) throw new Error('search_arxiv requires a non-empty params.query')
  const maxResults = Math.min(50, Math.max(1, Math.trunc(Number(params.max_results ?? 10))))
  const sortBy = ['relevance', 'lastUpdatedDate', 'submittedDate'].includes(params.sort_by)
    ? params.sort_by
    : 'relevance'

  const url = new URL(ARXIV_API_URL)
  url.searchParams.set('search_query', query)
  url.searchParams.set('start', '0')
  url.searchParams.set('max_results', String(maxResults))
  url.searchParams.set('sortBy', sortBy)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('arXiv API timed out')), timeoutMs)
  const onAbort = () => controller.abort(signal.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onAbort, { once: true })
  }

  let xmlText
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: { accept: 'application/atom+xml, application/xml' },
      signal: controller.signal,
    })
    const chunks = []
    let bytes = 0
    if (res.body) {
      for await (const chunk of res.body) {
        bytes += chunk.byteLength
        if (bytes > MAX_RESPONSE_BYTES) {
          controller.abort(new Error('Response exceeded 4 MiB'))
          throw new Error('arXiv response exceeded 4 MiB limit')
        }
        chunks.push(chunk)
      }
    }
    xmlText = Buffer.concat(chunks).toString('utf8')
    if (!res.ok) throw new Error(`arXiv API HTTP ${res.status}: ${xmlText.slice(0, 200)}`)
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }

  const parsed = summarizeEntries(parseAtomEntries(xmlText))
  const bibtex = buildArxivBibtex(parsed.papers)
  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const bibPath = join(outputDir, 'arxiv_references.bib')
    await writeFile(bibPath, bibtex, 'utf8')
    artifacts.push({ path: bibPath, sha256: sha256(bibtex), format: 'bibtex' })
  }

  return {
    status: 'executed',
    task: 'search_arxiv',
    query,
    ...parsed,
    bibtex,
    bibtexSha256: sha256(bibtex),
    artifacts,
    notes: `Fetched ${parsed.uniquePapers} unique arXiv preprints for "${query}".`,
  }
}

async function parseAtomFeed({ inputPath, outputDir, params = {} }) {
  const xmlText = typeof params.xml_text === 'string' && params.xml_text.trim()
    ? params.xml_text
    : inputPath
      ? await readFile(inputPath, 'utf8')
      : ''
  if (!xmlText.trim()) {
    throw new Error('parse_atom_feed requires params.xml_text or input_path')
  }

  const entries = parseAtomEntries(xmlText)
  if (entries.length === 0) {
    throw new Error('No Atom <entry> records found in XML input')
  }
  const parsed = summarizeEntries(entries)
  const bibtex = buildArxivBibtex(parsed.papers)
  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const bibPath = join(outputDir, 'arxiv_references.bib')
    await writeFile(bibPath, bibtex, 'utf8')
    artifacts.push({ path: bibPath, sha256: sha256(bibtex), format: 'bibtex' })

    const jsonPath = join(outputDir, 'arxiv_digest.json')
    const jsonText = JSON.stringify(parsed, null, 2) + '\n'
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'parse_atom_feed',
    ...parsed,
    bibtex,
    bibtexSha256: sha256(bibtex),
    artifacts,
    notes: `Parsed ${parsed.uniquePapers} unique arXiv entries (${parsed.duplicatesRemoved} duplicates removed).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'search_arxiv') return searchArxiv(ctx)
  if (task === 'parse_atom_feed') return parseAtomFeed(ctx)
  throw new Error(`Unsupported arXiv Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
