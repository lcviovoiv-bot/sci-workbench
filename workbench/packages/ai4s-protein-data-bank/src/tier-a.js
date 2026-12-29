/**
 * Tier A executable domain adapter for RCSB Protein Data Bank (@sci-workbench/dsh-ai4s-protein-data-bank).
 * Provides read-only RCSB PDB REST v1 entry inspection and Search API v2 text lookup
 * with response size caps, redirect blocking, and SHA-256 artifact provenance.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateEndpointUrl } from './validator.js'

export const TIER_A_TASKS = Object.freeze([
  'fetch_entry',
  'search_entries',
])

const PDB_ID_RE = /^[0-9][A-Za-z0-9]{3}$/
const DEFAULT_DATA_API = 'https://data.rcsb.org/rest/v1/core/entry'
const DEFAULT_SEARCH_API = 'https://search.rcsb.org/rcsbsearch/v2/query'
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

async function fetchJsonSafe(url, init, timeoutMs, signal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('RCSB request timed out')), timeoutMs)
  const onParentAbort = () => controller.abort(signal.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onParentAbort, { once: true })
  }
  try {
    const res = await fetch(url, { ...init, redirect: 'error', signal: controller.signal })
    const chunks = []
    let total = 0
    if (res.body) {
      for await (const chunk of res.body) {
        total += chunk.byteLength
        if (total > MAX_RESPONSE_BYTES) {
          controller.abort(new Error('Response exceeded 4 MiB safety limit'))
          throw new Error('RCSB response exceeded 4 MiB safety limit')
        }
        chunks.push(chunk)
      }
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (!res.ok) {
      throw new Error(`RCSB API returned HTTP ${res.status}: ${text.slice(0, 240)}`)
    }
    return text ? JSON.parse(text) : null
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onParentAbort)
  }
}

function summarizeEntry(pdbId, raw) {
  const resolution = Array.isArray(raw?.rcsb_entry_info?.resolution_combined)
    ? raw.rcsb_entry_info.resolution_combined[0]
    : null
  return {
    engine: 'rcsb-rest-v1',
    pdbId,
    title: raw?.struct?.title ?? null,
    experimentalMethod: raw?.exptl?.[0]?.method ?? raw?.rcsb_entry_info?.experimental_method ?? null,
    resolutionAngstrom: typeof resolution === 'number' ? resolution : null,
    releaseDate: raw?.rcsb_accession_info?.initial_release_date ?? null,
    polymerEntityCount: raw?.rcsb_entry_info?.polymer_entity_count ?? null,
    nonPolymerEntityCount: raw?.rcsb_entry_info?.nonpolymer_entity_count ?? null,
    molecularWeightKda: raw?.rcsb_entry_info?.molecular_weight ?? null,
    authors: Array.isArray(raw?.audit_author) ? raw.audit_author.map(a => a.name).filter(Boolean).slice(0, 10) : [],
    portalUrl: `https://www.rcsb.org/structure/${pdbId}`,
  }
}

export async function executeTierA({ outputDir, params, timeoutMs = 30000, signal }) {
  const task = params?.task
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported PDB Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  let result
  if (task === 'fetch_entry') {
    const pdbId = String(params.pdb_id ?? '').trim().toUpperCase()
    if (!PDB_ID_RE.test(pdbId)) {
      throw new Error(`Invalid PDB ID "${pdbId}" (expected 4-character ID like 1CRN or 7BV2)`)
    }
    const base = typeof params.api_base_url === 'string' && params.api_base_url.trim()
      ? validateEndpointUrl(params.api_base_url).replace(/\/+$/, '')
      : DEFAULT_DATA_API
    const raw = await fetchJsonSafe(`${base}/${pdbId}`, { method: 'GET' }, timeoutMs, signal)
    result = summarizeEntry(pdbId, raw)
  } else {
    const query = String(params.query ?? '').trim()
    if (!query) throw new Error('Provide non-empty params.query for search_entries')
    const limit = Number.isInteger(params.limit) && params.limit >= 1 && params.limit <= 50 ? params.limit : 10
    const searchUrl = typeof params.search_api_url === 'string' && params.search_api_url.trim()
      ? validateEndpointUrl(params.search_api_url)
      : DEFAULT_SEARCH_API
    const body = {
      query: {
        type: 'terminal',
        service: 'full_text',
        parameters: { value: query },
      },
      return_type: 'entry',
      request_options: {
        paginate: { start: 0, rows: limit },
      },
    }
    const raw = await fetchJsonSafe(
      searchUrl,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      timeoutMs,
      signal,
    )
    const hits = Array.isArray(raw?.result_set)
      ? raw.result_set.map(item => ({
          pdbId: item.identifier,
          score: typeof item.score === 'number' ? Number(item.score.toFixed(4)) : null,
          portalUrl: `https://www.rcsb.org/structure/${item.identifier}`,
        }))
      : []
    result = {
      engine: 'rcsb-search-v2',
      query,
      totalCount: typeof raw?.total_count === 'number' ? raw.total_count : hits.length,
      returnedCount: hits.length,
      hits,
    }
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `pdb-${task}.json`)
    const payload = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(outPath, payload, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256Text(payload), bytes: Buffer.byteLength(payload, 'utf8') })
  }

  const finalResult = { task, ...result, artifacts }
  return {
    status: 'executed',
    command: 'tier-a:rcsb-pdb',
    commandArgs: [task],
    exitCode: 0,
    stdout: JSON.stringify(finalResult, null, 2),
    stderr: '',
    remoteResult: finalResult,
    planSteps: [
      `Tier A RCSB PDB task "${task}" completed cleanly (${result.engine}).`,
      ...artifacts.map(a => `Wrote ${a.path} (sha256=${a.sha256.slice(0, 12)}...)`),
    ],
    notes: `Executed read-only RCSB PDB API task "${task}".`,
  }
}
