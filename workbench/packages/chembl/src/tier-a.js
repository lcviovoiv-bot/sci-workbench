/**
 * Tier A executable engine for ChEMBL (@sci-workbench/dsh-chembl).
 * Supports read-only EBI ChEMBL REST API bioactivity queries and deterministic SAR/pChEMBL potency analysis.
 * Note: chembl is academic-byod (CC-BY-SA-3.0 copyleft-review); validator enforces acknowledge_license before Tier A.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'fetch_target_activities',
  'analyze_bioactivity',
])

const CHEMBL_ACTIVITY_URL = 'https://www.ebi.ac.uk/chembl/api/data/activity.json'
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

const UNIT_TO_MOLAR = Object.freeze({
  m: 1,
  mm: 1e-3,
  um: 1e-6,
  'µm': 1e-6,
  nm: 1e-9,
  pm: 1e-12,
  fm: 1e-15,
})

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function toPchembl(record) {
  if (record.pchembl_value != null && Number.isFinite(Number(record.pchembl_value))) {
    return Number(Number(record.pchembl_value).toFixed(3))
  }
  const val = Number(record.standard_value ?? record.value)
  const unit = String(record.standard_units ?? record.units ?? '').trim().toLowerCase()
  const factor = UNIT_TO_MOLAR[unit]
  if (!Number.isFinite(val) || val <= 0 || !factor) return null
  const molar = val * factor
  return Number((-Math.log10(molar)).toFixed(3))
}

function potencyTier(pchembl) {
  if (pchembl === null) return 'unscored'
  if (pchembl >= 8.0) return 'sub-10nM'
  if (pchembl >= 7.0) return '10-100nM'
  if (pchembl >= 6.0) return '100nM-1uM'
  return '>1uM'
}

async function fetchTargetActivities({ outputDir, params = {}, timeoutMs = 15000, signal }) {
  const targetId = String(params.target_chembl_id ?? '').trim().toUpperCase()
  if (!/^CHEMBL\d+$/.test(targetId)) {
    throw new Error('target_chembl_id must match format CHEMBL<digits> (e.g. CHEMBL203)')
  }
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(params.limit ?? 20))))
  const standardType = params.standard_type ? String(params.standard_type).trim() : null

  const url = new URL(CHEMBL_ACTIVITY_URL)
  url.searchParams.set('target_chembl_id', targetId)
  url.searchParams.set('limit', String(limit))
  if (standardType) url.searchParams.set('standard_type', standardType)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('ChEMBL API timed out')), timeoutMs)
  const onAbort = () => controller.abort(signal.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onAbort, { once: true })
  }

  let data
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
    const chunks = []
    let bytes = 0
    if (res.body) {
      for await (const chunk of res.body) {
        bytes += chunk.byteLength
        if (bytes > MAX_RESPONSE_BYTES) {
          controller.abort(new Error('Response exceeded 4 MiB'))
          throw new Error('ChEMBL response exceeded 4 MiB limit')
        }
        chunks.push(chunk)
      }
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (!res.ok) throw new Error(`ChEMBL API HTTP ${res.status}: ${text.slice(0, 200)}`)
    data = JSON.parse(text)
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }

  const activities = (Array.isArray(data?.activities) ? data.activities : []).map((a) => ({
    molecule_chembl_id: a.molecule_chembl_id ?? null,
    canonical_smiles: a.canonical_smiles ?? null,
    standard_type: a.standard_type ?? null,
    standard_relation: a.standard_relation ?? '=',
    standard_value: a.standard_value != null ? Number(a.standard_value) : null,
    standard_units: a.standard_units ?? null,
    pchembl_value: toPchembl(a),
  }))

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `${targetId}_activities.json`)
    const jsonText = JSON.stringify({ target_chembl_id: targetId, activities }, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'fetch_target_activities',
    targetChemblId: targetId,
    count: activities.length,
    activities,
    artifacts,
    notes: `Fetched ${activities.length} ChEMBL bioactivity records for ${targetId}.`,
  }
}

async function analyzeBioactivity({ inputPath, outputDir, params = {} }) {
  let raw
  if (Array.isArray(params.activities) && params.activities.length > 0) {
    raw = params.activities
  } else if (inputPath) {
    const text = await readFile(inputPath, 'utf8')
    const parsed = JSON.parse(text)
    raw = Array.isArray(parsed) ? parsed : parsed.activities
  } else {
    throw new Error('analyze_bioactivity requires params.activities or input_path JSON')
  }

  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('No bioactivity records provided')
  }

  const activeThreshold = Number(params.active_pchembl_threshold ?? 6.0)
  const molMap = new Map()
  let skippedInvalid = 0

  for (const rec of raw) {
    const molId = String(rec.molecule_chembl_id ?? rec.compound_id ?? '').trim()
    if (!molId) {
      skippedInvalid += 1
      continue
    }
    const pchembl = toPchembl(rec)
    if (pchembl === null) {
      skippedInvalid += 1
      continue
    }
    if (!molMap.has(molId)) {
      molMap.set(molId, {
        molecule_chembl_id: molId,
        smiles: rec.canonical_smiles ?? rec.smiles ?? null,
        values: [],
        types: new Set(),
      })
    }
    const entry = molMap.get(molId)
    entry.values.push(pchembl)
    if (rec.standard_type) entry.types.add(String(rec.standard_type))
  }

  const compounds = [...molMap.values()]
    .map((m) => {
      const sorted = [...m.values].sort((a, b) => a - b)
      const medianPchembl = sorted.length % 2 === 1
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      const meanPchembl = sorted.reduce((a, b) => a + b, 0) / sorted.length
      const approxIc50Nm = Number((Math.pow(10, 9 - medianPchembl)).toFixed(2))
      return {
        molecule_chembl_id: m.molecule_chembl_id,
        smiles: m.smiles,
        nMeasurements: m.values.length,
        assayTypes: [...m.types],
        medianPchembl: Number(medianPchembl.toFixed(3)),
        meanPchembl: Number(meanPchembl.toFixed(3)),
        approxPotencyNm: approxIc50Nm,
        potencyTier: potencyTier(medianPchembl),
        isActive: medianPchembl >= activeThreshold,
      }
    })
    .sort((a, b) => b.medianPchembl - a.medianPchembl)

  const tierDistribution = { 'sub-10nM': 0, '10-100nM': 0, '100nM-1uM': 0, '>1uM': 0 }
  let activeCount = 0
  for (const c of compounds) {
    if (tierDistribution[c.potencyTier] !== undefined) tierDistribution[c.potencyTier] += 1
    if (c.isActive) activeCount += 1
  }

  const summary = {
    inputRecords: raw.length,
    skippedInvalid,
    uniqueCompounds: compounds.length,
    activeThresholdPchembl: activeThreshold,
    activeCount,
    hitRatePct: compounds.length ? Number(((activeCount / compounds.length) * 100).toFixed(2)) : 0,
    tierDistribution,
    topHits: compounds.slice(0, 10),
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'chembl_sar_summary.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'analyze_bioactivity',
    summary,
    artifacts,
    notes: `Analyzed ${compounds.length} unique ChEMBL compounds (${activeCount} active at pChEMBL >= ${activeThreshold}).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'fetch_target_activities') return fetchTargetActivities(ctx)
  if (task === 'analyze_bioactivity') return analyzeBioactivity(ctx)
  throw new Error(`Unsupported ChEMBL Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
