/**
 * Tier A executable engine for ESMFold (@sci-workbench/dsh-ai4s-esmfold).
 * Supports single-sequence CLI spec generation, deterministic PDB pLDDT parsing,
 * and SSRF-protected ESM Atlas API folding with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateEndpointUrl } from './validator.js'

export const TIER_A_TASKS = Object.freeze([
  'build_esmfold_spec',
  'parse_pdb_plddt',
  'fold_via_api',
])

const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWYX]+$/
const VALID_JOB_RE = /^[A-Za-z0-9._-]+$/
const DEFAULT_ESMATLAS_URL = 'https://api.esmatlas.com/foldSequence/v1/pdb/'
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function parsePdbPlddt(pdbText) {
  const lines = String(pdbText ?? '').split(/\r?\n/)
  const vals = []
  for (const line of lines) {
    if (!line.startsWith('ATOM  ')) continue
    if (line.slice(12, 16).trim() !== 'CA') continue
    const bFactor = Number.parseFloat(line.slice(60, 66).trim())
    if (Number.isFinite(bFactor)) vals.push(bFactor)
  }
  if (vals.length === 0) {
    throw new Error('No CA ATOM records with B-factor pLDDT found in PDB text.')
  }
  const maxRaw = Math.max(...vals)
  // ESMFold outputs pLDDT in 0..1 scale; normalize to 0..100
  const scaled = maxRaw <= 1.0 ? vals.map(v => v * 100) : vals
  const n = scaled.length
  let sum = 0
  let veryHigh = 0
  let confident = 0
  let low = 0
  let veryLow = 0
  for (const v of scaled) {
    sum += v
    if (v >= 90) veryHigh += 1
    else if (v >= 70) confident += 1
    else if (v >= 50) low += 1
    else veryLow += 1
  }
  const meanPlddt = Number((sum / n).toFixed(2))
  return {
    residueCount: n,
    rawScale: maxRaw <= 1.0 ? '0-1' : '0-100',
    meanPlddt,
    minPlddt: Number(Math.min(...scaled).toFixed(2)),
    maxPlddt: Number(Math.max(...scaled).toFixed(2)),
    qualityTier: meanPlddt >= 85 ? 'high' : meanPlddt >= 70 ? 'medium' : 'low',
    distributionPct: {
      veryHigh90Plus: Number(((veryHigh / n) * 100).toFixed(2)),
      confident70to90: Number(((confident / n) * 100).toFixed(2)),
      low50to70: Number(((low / n) * 100).toFixed(2)),
      veryLowUnder50: Number(((veryLow / n) * 100).toFixed(2)),
    },
  }
}

function buildEsmfoldSpec(params) {
  const jobName = String(params.job_name || 'esmfold_seq').trim()
  if (!VALID_JOB_RE.test(jobName)) throw new Error(`Invalid job_name "${jobName}".`)
  const sequence = String(params.sequence || '').replace(/\s+/g, '').toUpperCase()
  if (!sequence || !VALID_AA_RE.test(sequence)) {
    throw new Error('Provide a valid amino acid params.sequence for ESMFold.')
  }
  const numRecycles = Number.isInteger(params.num_recycles) ? params.num_recycles : 4
  const chunkSize = Number.isInteger(params.chunk_size) ? params.chunk_size : 128
  const warnings = []
  if (sequence.length > 400) {
    warnings.push(`Sequence length (${sequence.length} aa) exceeds public ESM Atlas API 400-aa limit; use local GPU CLI.`)
  }
  const fastaText = `>${jobName}\n${sequence}\n`
  return {
    task: 'build_esmfold_spec',
    engine: 'builtin-esmfold-spec',
    jobName,
    length: sequence.length,
    numRecycles,
    chunkSize,
    warnings,
    fastaText,
    cliRecipe: {
      command: 'esm-fold',
      args: ['-i', `${jobName}.fasta`, '-o', './esmfold_out', '--num-recycles', String(numRecycles), '--chunk-size', String(chunkSize)],
    },
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, timeoutMs = 30000, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported ESMFold Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_esmfold_spec') {
    result = buildEsmfoldSpec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const fPath = join(outputDir, `${result.jobName}.fasta`)
      await writeFile(fPath, result.fastaText, 'utf8')
      artifacts.push({ path: fPath, sha256: sha256Text(result.fastaText), bytes: Buffer.byteLength(result.fastaText, 'utf8') })
    }
  } else if (task === 'parse_pdb_plddt') {
    const pdbText = typeof params.pdb_text === 'string' && params.pdb_text.trim()
      ? params.pdb_text
      : inputPath
        ? await readFile(inputPath, { encoding: 'utf8', signal })
        : null
    if (!pdbText) throw new Error('Provide PDB content via input_path or params.pdb_text.')
    result = {
      task: 'parse_pdb_plddt',
      engine: 'builtin-esmfold-parser',
      ...parsePdbPlddt(pdbText),
    }
  } else {
    const sequence = String(params.sequence || '').replace(/\s+/g, '').toUpperCase()
    if (!sequence || !VALID_AA_RE.test(sequence)) {
      throw new Error('Provide a valid amino acid params.sequence for fold_via_api.')
    }
    const apiUrl = validateEndpointUrl(params.api_url || DEFAULT_ESMATLAS_URL)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('ESMFold API request timed out')), timeoutMs)
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: sequence,
        redirect: 'error',
        signal: controller.signal,
      })
      const pdbText = await response.text()
      if (Buffer.byteLength(pdbText, 'utf8') > MAX_RESPONSE_BYTES) {
        throw new Error('ESMFold API response exceeded 4 MiB safety limit.')
      }
      if (!response.ok) {
        throw new Error(`ESMFold API returned HTTP ${response.status}: ${pdbText.slice(0, 200)}`)
      }
      const plddtStats = parsePdbPlddt(pdbText)
      result = {
        task: 'fold_via_api',
        engine: 'esmatlas-http-api',
        apiUrl,
        sequenceLength: sequence.length,
        ...plddtStats,
      }
      if (outputDir) {
        await mkdir(outputDir, { recursive: true })
        const pdbPath = join(outputDir, `${String(params.job_name || 'esmfold_pred').replace(/[^A-Za-z0-9._-]/g, '_')}.pdb`)
        await writeFile(pdbPath, pdbText, 'utf8')
        artifacts.push({ path: pdbPath, sha256: sha256Text(pdbText), bytes: Buffer.byteLength(pdbText, 'utf8') })
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    status: 'executed',
    remoteResult: { ...result, artifacts },
    planSteps: [`Executed ESMFold Tier A task "${task}"`],
    notes: `ESMFold Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
