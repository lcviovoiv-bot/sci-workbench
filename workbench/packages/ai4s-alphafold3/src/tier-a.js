/**
 * Tier A executable domain adapter for AlphaFold 3 (@sci-workbench/dsh-ai4s-alphafold3).
 * Runs strictly behind the academic-byod non-commercial compliance gate enforced in validator.js.
 * Provides deterministic AF3 input JSON generation (dialect: alphafold3, version: 1)
 * and summary_confidences.json quality parsing with SHA-256 provenance.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_af3_json',
  'parse_confidences',
])

const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWY]+$/
const VALID_DNA_RE = /^[ACGT]+$/
const VALID_RNA_RE = /^[ACGU]+$/
const SAFE_NAME_RE = /^[A-Za-z0-9._-]+$/

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildAf3JobSpec(params) {
  const jobName = typeof params.job_name === 'string' && params.job_name.trim()
    ? params.job_name.trim()
    : 'af3_job'
  if (!SAFE_NAME_RE.test(jobName)) {
    throw new Error(`params.job_name "${jobName}" must match ^[A-Za-z0-9._-]+$`)
  }

  const modelSeeds = Array.isArray(params.model_seeds) && params.model_seeds.length > 0
    ? params.model_seeds.map(s => {
        if (!Number.isInteger(s) || s < 0) throw new Error(`Invalid model seed: ${s}`)
        return s
      })
    : [1]

  const sequences = []
  const seenChainIds = new Set()

  const registerIds = (rawId, kind) => {
    const ids = Array.isArray(rawId) ? rawId : [rawId]
    if (ids.length === 0 || ids.some(id => typeof id !== 'string' || !/^[A-Z0-9]{1,4}$/.test(id))) {
      throw new Error(`Invalid ${kind} chain id(s): ${JSON.stringify(rawId)}`)
    }
    for (const id of ids) {
      if (seenChainIds.has(id)) throw new Error(`Duplicate chain id "${id}" in AlphaFold 3 job`)
      seenChainIds.add(id)
    }
    return ids.length === 1 ? ids[0] : ids
  }

  for (const p of Array.isArray(params.proteins) ? params.proteins : []) {
    const seq = String(p?.sequence ?? '').trim().toUpperCase().replace(/\s+/g, '')
    if (!seq || !VALID_AA_RE.test(seq)) {
      throw new Error(`Invalid protein amino acid sequence for chain ${p?.id ?? '?'}`)
    }
    sequences.push({ protein: { id: registerIds(p.id, 'protein'), sequence: seq } })
  }

  for (const r of Array.isArray(params.rna) ? params.rna : []) {
    const seq = String(r?.sequence ?? '').trim().toUpperCase().replace(/\s+/g, '')
    if (!seq || !VALID_RNA_RE.test(seq)) {
      throw new Error(`Invalid RNA sequence for chain ${r?.id ?? '?'}`)
    }
    sequences.push({ rna: { id: registerIds(r.id, 'rna'), sequence: seq } })
  }

  for (const d of Array.isArray(params.dna) ? params.dna : []) {
    const seq = String(d?.sequence ?? '').trim().toUpperCase().replace(/\s+/g, '')
    if (!seq || !VALID_DNA_RE.test(seq)) {
      throw new Error(`Invalid DNA sequence for chain ${d?.id ?? '?'}`)
    }
    sequences.push({ dna: { id: registerIds(d.id, 'dna'), sequence: seq } })
  }

  for (const lig of Array.isArray(params.ligands) ? params.ligands : []) {
    const id = registerIds(lig?.id, 'ligand')
    if (typeof lig?.smiles === 'string' && lig.smiles.trim()) {
      sequences.push({ ligand: { id, smiles: lig.smiles.trim() } })
    } else if (Array.isArray(lig?.ccdCodes) && lig.ccdCodes.length > 0) {
      sequences.push({ ligand: { id, ccdCodes: lig.ccdCodes.map(c => String(c).trim().toUpperCase()) } })
    } else {
      throw new Error(`Ligand ${JSON.stringify(id)} must specify either smiles or ccdCodes`)
    }
  }

  if (sequences.length === 0) {
    throw new Error('Provide at least one entity in params.proteins, params.rna, params.dna, or params.ligands')
  }

  const jobSpec = {
    name: jobName,
    modelSeeds,
    sequences,
    dialect: 'alphafold3',
    version: 1,
  }

  return {
    engine: 'builtin-af3-spec',
    jobName,
    entityCount: sequences.length,
    chainIds: [...seenChainIds],
    jobSpec,
  }
}

function parseAf3Confidences(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    throw new Error('AF3 summary_confidences must be a JSON object')
  }
  const ptm = typeof rawObj.ptm === 'number' ? rawObj.ptm : null
  const iptm = typeof rawObj.iptm === 'number' ? rawObj.iptm : null
  const rankingScore = typeof rawObj.ranking_score === 'number' ? rawObj.ranking_score : null
  const fractionDisordered = typeof rawObj.fraction_disordered === 'number' ? rawObj.fraction_disordered : null
  const hasClash = typeof rawObj.has_clash === 'number' ? rawObj.has_clash : (rawObj.has_clash === true ? 1 : 0)

  let qualityTier = 'unknown'
  if (hasClash > 0) {
    qualityTier = 'clash_detected'
  } else if (iptm !== null) {
    qualityTier = iptm >= 0.8 && (ptm === null || ptm >= 0.7)
      ? 'high'
      : iptm >= 0.6
        ? 'medium'
        : 'low'
  } else if (ptm !== null) {
    qualityTier = ptm >= 0.8 ? 'high' : ptm >= 0.5 ? 'medium' : 'low'
  }

  return {
    engine: 'builtin-af3-confidences',
    ptm,
    iptm,
    rankingScore,
    fractionDisordered,
    hasClash,
    chainPtm: Array.isArray(rawObj.chain_ptm) ? rawObj.chain_ptm : null,
    chainIptm: Array.isArray(rawObj.chain_iptm) ? rawObj.chain_iptm : null,
    qualityTier,
  }
}

export async function executeTierA({ inputPath, outputDir, params, signal }) {
  const task = params?.task
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported AlphaFold 3 Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  let result
  const artifacts = []

  if (task === 'build_af3_json') {
    result = buildAf3JobSpec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const outPath = join(outputDir, `${result.jobName}.af3.json`)
      const payload = `${JSON.stringify(result.jobSpec, null, 2)}\n`
      await writeFile(outPath, payload, 'utf8')
      artifacts.push({ path: outPath, sha256: sha256Text(payload), bytes: Buffer.byteLength(payload, 'utf8') })
    }
  } else {
    let summaryObj = null
    if (params.summary_json && typeof params.summary_json === 'object') {
      summaryObj = params.summary_json
    } else if (inputPath) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      summaryObj = JSON.parse(raw)
    } else {
      throw new Error('Provide input_path (summary_confidences.json) or params.summary_json')
    }
    result = parseAf3Confidences(summaryObj)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const outPath = join(outputDir, 'af3-confidences-summary.json')
      const payload = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(outPath, payload, 'utf8')
      artifacts.push({ path: outPath, sha256: sha256Text(payload), bytes: Buffer.byteLength(payload, 'utf8') })
    }
  }

  const finalResult = { task, ...result, artifacts }
  return {
    status: 'executed',
    command: 'tier-a:alphafold3',
    commandArgs: [task],
    exitCode: 0,
    stdout: JSON.stringify(finalResult, null, 2),
    stderr: '',
    remoteResult: finalResult,
    planSteps: [
      `Tier A AlphaFold 3 task "${task}" completed after non-commercial compliance verification.`,
      ...artifacts.map(a => `Wrote ${a.path} (sha256=${a.sha256.slice(0, 12)}...)`),
    ],
    notes: `Executed Tier A AlphaFold 3 task "${task}" (academic non-commercial use attested).`,
  }
}
