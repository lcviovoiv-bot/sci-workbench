/**
 * Tier A executable engine for Semantic Scholar (@sci-workbench/dsh-ai4s-semantic-scholar).
 * Supports read-only Semantic Scholar Graph API paper search (strict host allowlist)
 * and offline deterministic citation bibliometrics + BibTeX export.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'search_papers',
  'analyze_citations',
])

const S2_SEARCH_URL = 'https://api.semanticscholar.org/graph/v1/paper/search'
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function normalizePaper(raw) {
  const title = String(raw.title ?? '').trim()
  const year = Number.isFinite(Number(raw.year)) ? Math.trunc(Number(raw.year)) : null
  const citationCount = Number.isFinite(Number(raw.citationCount ?? raw.citations))
    ? Math.max(0, Math.trunc(Number(raw.citationCount ?? raw.citations)))
    : 0
  const authors = Array.isArray(raw.authors)
    ? raw.authors.map((a) => (typeof a === 'string' ? a : String(a?.name ?? '').trim())).filter(Boolean)
    : []
  const doi = raw.doi ?? raw.externalIds?.DOI ?? null
  const venue = String(raw.venue ?? '').trim() || null
  const paperId = raw.paperId ?? raw.id ?? sha256(`${title}|${year ?? ''}`).slice(0, 12)
  return {
    paperId: String(paperId),
    title,
    year,
    citationCount,
    authors,
    venue,
    doi: doi ? String(doi).trim() : null,
    url: raw.url ?? null,
  }
}

function computeHIndex(citationCounts) {
  const sorted = [...citationCounts].sort((a, b) => b - a)
  let h = 0
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] >= i + 1) h = i + 1
    else break
  }
  return h
}

function toBibtexKey(paper, idx) {
  const firstAuthor = (paper.authors[0] ?? 'anon').split(/\s+/).pop().replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'anon'
  const yr = paper.year ?? 'nd'
  const firstWord = (paper.title.split(/\s+/).find((w) => w.length >= 4) ?? `p${idx + 1}`).replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  return `${firstAuthor}${yr}${firstWord}`
}

function escapeBibtex(str) {
  return String(str ?? '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
}

function buildBibtex(papers) {
  const seenKeys = new Set()
  const entries = papers.map((p, idx) => {
    let key = toBibtexKey(p, idx)
    let suffix = 2
    while (seenKeys.has(key)) {
      key = `${toBibtexKey(p, idx)}_${suffix++}`
    }
    seenKeys.add(key)
    const lines = [
      `@article{${key},`,
      `  title = {${escapeBibtex(p.title)}},`,
    ]
    if (p.authors.length > 0) {
      lines.push(`  author = {${p.authors.map(escapeBibtex).join(' and ')}},`)
    }
    if (p.year) lines.push(`  year = {${p.year}},`)
    if (p.venue) lines.push(`  journal = {${escapeBibtex(p.venue)}},`)
    if (p.doi) lines.push(`  doi = {${escapeBibtex(p.doi)}},`)
    lines.push('}')
    return lines.join('\n')
  })
  return entries.join('\n\n') + (entries.length ? '\n' : '')
}

async function searchPapers({ outputDir, params = {}, timeoutMs = 15000, signal }) {
  const query = String(params.query ?? '').trim()
  if (!query) {
    throw new Error('search_papers requires a non-empty params.query')
  }
  const limit = Math.min(50, Math.max(1, Math.trunc(Number(params.limit ?? 10))))
  const fields = 'paperId,title,year,citationCount,authors,venue,externalIds,url'

  const url = new URL(S2_SEARCH_URL)
  url.searchParams.set('query', query)
  url.searchParams.set('limit', String(limit))
  url.searchParams.set('fields', fields)
  if (params.year) {
    url.searchParams.set('year', String(params.year).trim())
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Semantic Scholar API timed out')), timeoutMs)
  const onAbort = () => controller.abort(signal.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onAbort, { once: true })
  }

  const headers = { accept: 'application/json' }
  if (process.env.S2_API_KEY) {
    headers['x-api-key'] = process.env.S2_API_KEY
  }

  let data
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'error',
      headers,
      signal: controller.signal,
    })
    const chunks = []
    let bytes = 0
    if (res.body) {
      for await (const chunk of res.body) {
        bytes += chunk.byteLength
        if (bytes > MAX_RESPONSE_BYTES) {
          controller.abort(new Error('Response exceeded 4 MiB'))
          throw new Error('Semantic Scholar response exceeded 4 MiB limit')
        }
        chunks.push(chunk)
      }
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (!res.ok) {
      throw new Error(`Semantic Scholar API HTTP ${res.status}: ${text.slice(0, 240)}`)
    }
    data = JSON.parse(text)
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }

  const papers = (Array.isArray(data?.data) ? data.data : []).map(normalizePaper)
  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'semantic_scholar_results.json')
    const jsonText = JSON.stringify({ query, total: data?.total ?? papers.length, papers }, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'search_papers',
    query,
    totalMatched: data?.total ?? papers.length,
    returned: papers.length,
    papers,
    artifacts,
    notes: `Retrieved ${papers.length} papers from Semantic Scholar Graph API for "${query}".`,
  }
}

async function analyzeCitations({ inputPath, outputDir, params = {} }) {
  let rawPapers
  if (Array.isArray(params.papers) && params.papers.length > 0) {
    rawPapers = params.papers
  } else if (inputPath) {
    const text = await readFile(inputPath, 'utf8')
    const parsed = JSON.parse(text)
    rawPapers = Array.isArray(parsed) ? parsed : parsed.papers ?? parsed.data
  } else {
    throw new Error('analyze_citations requires params.papers or input_path JSON')
  }

  if (!Array.isArray(rawPapers) || rawPapers.length === 0) {
    throw new Error('No paper records found for citation analysis')
  }

  const dedupMap = new Map()
  for (const item of rawPapers) {
    const p = normalizePaper(item)
    if (!p.title) continue
    const dedupKey = p.doi ? `doi:${p.doi.toLowerCase()}` : `title:${p.title.toLowerCase()}`
    if (!dedupMap.has(dedupKey) || p.citationCount > dedupMap.get(dedupKey).citationCount) {
      dedupMap.set(dedupKey, p)
    }
  }

  const papers = [...dedupMap.values()].sort((a, b) => b.citationCount - a.citationCount)
  const counts = papers.map((p) => p.citationCount)
  const totalCitations = counts.reduce((a, b) => a + b, 0)
  const sortedAsc = [...counts].sort((a, b) => a - b)
  const medianCitations = sortedAsc.length % 2 === 1
    ? sortedAsc[(sortedAsc.length - 1) / 2]
    : (sortedAsc[sortedAsc.length / 2 - 1] + sortedAsc[sortedAsc.length / 2]) / 2

  const refYear = Number(params.reference_year ?? new Date().getUTCFullYear())
  const yearDist = {}
  const venueCounts = {}
  let doiCount = 0

  for (const p of papers) {
    if (p.doi) doiCount += 1
    if (p.year) yearDist[p.year] = (yearDist[p.year] ?? 0) + 1
    if (p.venue) venueCounts[p.venue] = (venueCounts[p.venue] ?? 0) + 1
  }

  const topByVelocity = papers
    .filter((p) => p.year && p.year <= refYear)
    .map((p) => ({
      title: p.title,
      year: p.year,
      citationCount: p.citationCount,
      citationsPerYear: Number((p.citationCount / Math.max(1, refYear - p.year + 1)).toFixed(2)),
    }))
    .sort((a, b) => b.citationsPerYear - a.citationsPerYear)
    .slice(0, 5)

  const bibtex = buildBibtex(papers)
  const summary = {
    inputRecords: rawPapers.length,
    uniquePapers: papers.length,
    duplicatesRemoved: rawPapers.length - papers.length,
    totalCitations,
    meanCitations: Number((totalCitations / papers.length).toFixed(2)),
    medianCitations: Number(medianCitations.toFixed(2)),
    hIndex: computeHIndex(counts),
    doiCoveragePct: Number(((doiCount / papers.length) * 100).toFixed(1)),
    yearDistribution: yearDist,
    topVenues: Object.entries(venueCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([venue, count]) => ({ venue, count })),
    topByVelocity,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const bibPath = join(outputDir, 'references.bib')
    await writeFile(bibPath, bibtex, 'utf8')
    artifacts.push({ path: bibPath, sha256: sha256(bibtex), format: 'bibtex' })

    const jsonPath = join(outputDir, 'citation_analysis.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'analyze_citations',
    summary,
    bibtex,
    bibtexSha256: sha256(bibtex),
    artifacts,
    notes: `Analyzed ${papers.length} unique papers (h-index=${summary.hIndex}, totalCitations=${totalCitations}, DOI coverage=${summary.doiCoveragePct}%).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'search_papers') return searchPapers(ctx)
  if (task === 'analyze_citations') return analyzeCitations(ctx)
  throw new Error(`Unsupported Semantic Scholar Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
