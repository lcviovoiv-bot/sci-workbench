/**
 * Tier A executable engine for Boltz-2 (@sci-workbench/dsh-ai4s-boltz-2).
 * Supports deterministic Boltz-2 YAML complex/affinity input generation and
 * confidence/affinity JSON result parsing with SHA-256 provenance artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_boltz_yaml',
  'parse_confidence',
])

const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWYX]+$/
const VALID_DNA_RE = /^[ACGTRYKMSWBDHVN]+$/
const VALID_RNA_RE = /^[ACGURYKMSWBDHVN]+$/
const VALID_CHAIN_ID_RE = /^[A-Za-z0-9]{1,8}$/
const VALID_JOB_NAME_RE = /^[A-Za-z0-9._-]+$/

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function yamlScalar(val) {
  const s = String(val)
  if (/^[A-Za-z0-9._/-]+$/.test(s)) return s
  return JSON.stringify(s)
}

function validateChainId(id, seen, label) {
  const clean = String(id ?? '').trim()
  if (!VALID_CHAIN_ID_RE.test(clean)) {
    throw new Error(`Invalid ${label} chain id "${id}". Use 1-8 alphanumeric characters (e.g. A, B, L1).`)
  }
  if (seen.has(clean)) {
    throw new Error(`Duplicate chain id "${clean}" in Boltz-2 input.`)
  }
  seen.add(clean)
  return clean
}

function buildBoltzYaml(params) {
  const jobName = String(params.job_name || 'boltz2_complex').trim()
  if (!VALID_JOB_NAME_RE.test(jobName)) {
    throw new Error(`Invalid job_name "${jobName}". Use only alphanumeric characters, ".", "_", or "-".`)
  }

  const proteins = Array.isArray(params.proteins) ? params.proteins : []
  const ligands = Array.isArray(params.ligands) ? params.ligands : []
  const dnaChains = Array.isArray(params.dna) ? params.dna : []
  const rnaChains = Array.isArray(params.rna) ? params.rna : []

  if (proteins.length + ligands.length + dnaChains.length + rnaChains.length === 0) {
    throw new Error('Provide at least one entry in params.proteins, params.ligands, params.dna, or params.rna.')
  }

  const seenIds = new Set()
  const ligandIds = new Set()
  const lines = ['version: 1', 'sequences:']
  let totalResidues = 0

  for (let i = 0; i < proteins.length; i += 1) {
    const p = proteins[i] || {}
    const id = validateChainId(p.id || String.fromCharCode(65 + i), seenIds, 'protein')
    const seq = String(p.sequence || '').replace(/\s+/g, '').toUpperCase()
    if (!seq || !VALID_AA_RE.test(seq)) {
      throw new Error(`Invalid protein sequence for chain ${id}. Use standard 20 amino acid codes (or X).`)
    }
    totalResidues += seq.length
    lines.push('  - protein:')
    lines.push(`      id: ${yamlScalar(id)}`)
    lines.push(`      sequence: ${yamlScalar(seq)}`)
    if (typeof p.msa === 'string' && p.msa.trim()) {
      lines.push(`      msa: ${yamlScalar(p.msa.trim())}`)
    }
  }

  for (let i = 0; i < dnaChains.length; i += 1) {
    const d = dnaChains[i] || {}
    const id = validateChainId(d.id || `D${i + 1}`, seenIds, 'dna')
    const seq = String(d.sequence || '').replace(/\s+/g, '').toUpperCase()
    if (!seq || !VALID_DNA_RE.test(seq)) {
      throw new Error(`Invalid DNA sequence for chain ${id}.`)
    }
    totalResidues += seq.length
    lines.push('  - dna:')
    lines.push(`      id: ${yamlScalar(id)}`)
    lines.push(`      sequence: ${yamlScalar(seq)}`)
  }

  for (let i = 0; i < rnaChains.length; i += 1) {
    const r = rnaChains[i] || {}
    const id = validateChainId(r.id || `R${i + 1}`, seenIds, 'rna')
    const seq = String(r.sequence || '').replace(/\s+/g, '').toUpperCase()
    if (!seq || !VALID_RNA_RE.test(seq)) {
      throw new Error(`Invalid RNA sequence for chain ${id}.`)
    }
    totalResidues += seq.length
    lines.push('  - rna:')
    lines.push(`      id: ${yamlScalar(id)}`)
    lines.push(`      sequence: ${yamlScalar(seq)}`)
  }

  for (let i = 0; i < ligands.length; i += 1) {
    const l = ligands[i] || {}
    const id = validateChainId(l.id || `L${i + 1}`, seenIds, 'ligand')
    ligandIds.add(id)
    const smiles = typeof l.smiles === 'string' ? l.smiles.trim() : ''
    const ccd = typeof l.ccd === 'string' ? l.ccd.trim().toUpperCase() : ''
    if (!smiles && !ccd) {
      throw new Error(`Ligand ${id} must provide either "smiles" or "ccd".`)
    }
    lines.push('  - ligand:')
    lines.push(`      id: ${yamlScalar(id)}`)
    if (smiles) lines.push(`      smiles: ${JSON.stringify(smiles)}`)
    else lines.push(`      ccd: ${yamlScalar(ccd)}`)
  }

  const predictAffinity = params.predict_affinity === true
  let binderId = null
  if (predictAffinity) {
    binderId = typeof params.binder === 'string' && params.binder.trim()
      ? params.binder.trim()
      : [...ligandIds][0] || null
    if (!binderId || !ligandIds.has(binderId)) {
      throw new Error('predict_affinity=true requires a declared ligand chain id (params.binder).')
    }
    lines.push('properties:')
    lines.push('  - affinity:')
    lines.push(`      binder: ${yamlScalar(binderId)}`)
  }

  const yamlText = `${lines.join('\n')}\n`
  const useMsaServer = params.use_msa_server !== false
  const cliArgs = ['predict', `${jobName}.yaml`, '--out_dir', './boltz_out']
  if (useMsaServer) cliArgs.push('--use_msa_server')
  if (Number.isInteger(params.recycling_steps) && params.recycling_steps >= 1) {
    cliArgs.push('--recycling_steps', String(params.recycling_steps))
  }
  if (Number.isInteger(params.diffusion_samples) && params.diffusion_samples >= 1) {
    cliArgs.push('--diffusion_samples', String(params.diffusion_samples))
  }

  return {
    task: 'build_boltz_yaml',
    engine: 'builtin-boltz2-spec',
    jobName,
    chainCount: seenIds.size,
    proteinCount: proteins.length,
    ligandCount: ligands.length,
    nucleicAcidCount: dnaChains.length + rnaChains.length,
    totalResidues,
    predictAffinity,
    binderId,
    yamlText,
    cliRecipe: {
      command: 'boltz',
      args: cliArgs,
    },
  }
}

function classifyStructureTier(confidenceScore, ptm, iptm) {
  const primary = typeof confidenceScore === 'number'
    ? confidenceScore
    : (typeof iptm === 'number' && typeof ptm === 'number' ? 0.8 * iptm + 0.2 * ptm : ptm)
  if (typeof primary !== 'number' || !Number.isFinite(primary)) return 'unknown'
  if (primary >= 0.8) return 'high'
  if (primary >= 0.6) return 'medium'
  return 'low'
}

function parseConfidencePayload(conf, affinity) {
  if (!conf || typeof conf !== 'object') {
    throw new Error('Provide Boltz-2 confidence JSON via input_path or params.confidence.')
  }
  const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(4)) : null)
  const confidenceScore = numOrNull(conf.confidence_score)
  const ptm = numOrNull(conf.ptm)
  const iptm = numOrNull(conf.iptm)
  const complexPlddt = numOrNull(conf.complex_plddt)
  const complexIplddt = numOrNull(conf.complex_iplddt)
  const complexPde = numOrNull(conf.complex_pde)

  const structureQualityTier = classifyStructureTier(confidenceScore, ptm, iptm)

  let affinitySummary = null
  const affObj = affinity && typeof affinity === 'object' ? affinity : conf
  if (typeof affObj.affinity_pred_value === 'number' && Number.isFinite(affObj.affinity_pred_value)) {
    // Boltz-2 reports affinity_pred_value as log10(IC50 in uM)
    const log10Ic50uM = Number(affObj.affinity_pred_value.toFixed(4))
    const estimatedIc50uM = Number((10 ** log10Ic50uM).toFixed(4))
    // Approximate dG (kcal/mol) at 298K: pIC50 = 6 - log10(IC50_uM); dG ~= -1.364 * pIC50
    const estimatedPic50 = Number((6 - log10Ic50uM).toFixed(4))
    const estimatedDeltaGKcalMol = Number((-1.364 * estimatedPic50).toFixed(3))
    const binderProb = numOrNull(affObj.affinity_probability_binary)
    let binderLikelihood = 'moderate'
    if (binderProb !== null) {
      binderLikelihood = binderProb >= 0.7 ? 'strong' : binderProb >= 0.4 ? 'moderate' : 'weak'
    } else if (estimatedIc50uM <= 1) {
      binderLikelihood = 'strong'
    } else if (estimatedIc50uM > 10) {
      binderLikelihood = 'weak'
    }
    affinitySummary = {
      log10Ic50uM,
      estimatedIc50uM,
      estimatedPic50,
      estimatedDeltaGKcalMol,
      affinityProbabilityBinary: binderProb,
      binderLikelihood,
      note: 'DeltaG is an approximate 298K conversion from predicted log10(IC50 uM); verify experimentally.',
    }
  }

  return {
    task: 'parse_confidence',
    engine: 'builtin-boltz2-parser',
    confidenceScore,
    ptm,
    iptm,
    complexPlddt,
    complexIplddt,
    complexPde,
    structureQualityTier,
    affinity: affinitySummary,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Boltz-2 Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_boltz_yaml') {
    result = buildBoltzYaml(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const yamlPath = join(outputDir, `${result.jobName}.yaml`)
      await writeFile(yamlPath, result.yamlText, 'utf8')
      artifacts.push({
        path: yamlPath,
        sha256: sha256Text(result.yamlText),
        bytes: Buffer.byteLength(result.yamlText, 'utf8'),
      })
    }
  } else {
    let confObj = params.confidence
    if (!confObj && inputPath) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      confObj = JSON.parse(raw)
    }
    result = parseConfidencePayload(confObj, params.affinity)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const summaryPath = join(outputDir, 'boltz2-summary.json')
      const text = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(summaryPath, text, 'utf8')
      artifacts.push({
        path: summaryPath,
        sha256: sha256Text(text),
        bytes: Buffer.byteLength(text, 'utf8'),
      })
    }
  }

  return {
    status: 'executed',
    remoteResult: {
      ...result,
      artifacts,
    },
    planSteps: [`Executed Boltz-2 Tier A task "${task}"`],
    notes: `Boltz-2 Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
