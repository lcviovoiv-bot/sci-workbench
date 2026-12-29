/**
 * Tier A executable engine for ColabFold (@sci-workbench/dsh-ai4s-colabfold).
 * Supports deterministic colabfold_batch FASTA/CLI spec generation and
 * pLDDT / pTM / ipTM / PAE score JSON parsing with SHA-256 provenance artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_colabfold_spec',
  'parse_scores',
])

const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWYX]+$/
const VALID_JOB_NAME_RE = /^[A-Za-z0-9._-]+$/
const VALID_MSA_MODES = new Set(['mmseqs2_uniref_env', 'mmseqs2_uniref', 'single_sequence'])
const VALID_MODEL_TYPES = new Set([
  'auto',
  'alphafold2_ptm',
  'alphafold2_multimer_v3',
  'alphafold2_multimer_v2',
  'alphafold2_multimer_v1',
])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildColabfoldSpec(params) {
  const jobName = String(params.job_name || 'colabfold_target').trim()
  if (!VALID_JOB_NAME_RE.test(jobName)) {
    throw new Error(`Invalid job_name "${jobName}". Use only alphanumeric characters, ".", "_", or "-".`)
  }

  let seqList = []
  if (Array.isArray(params.sequences)) {
    seqList = params.sequences.map(s => String(s ?? '').replace(/\s+/g, '').toUpperCase()).filter(Boolean)
  } else if (typeof params.sequence === 'string' && params.sequence.trim()) {
    seqList = params.sequence.split(':').map(s => s.replace(/\s+/g, '').toUpperCase()).filter(Boolean)
  }
  if (seqList.length === 0) {
    throw new Error('Provide params.sequence (use ":" between chains for multimer) or params.sequences array.')
  }
  for (let i = 0; i < seqList.length; i += 1) {
    if (!VALID_AA_RE.test(seqList[i])) {
      throw new Error(`Invalid amino acid sequence at chain index ${i}.`)
    }
  }

  const msaMode = String(params.msa_mode || 'mmseqs2_uniref_env').trim()
  if (!VALID_MSA_MODES.has(msaMode)) {
    throw new Error(`Unsupported msa_mode "${msaMode}". Allowed: ${[...VALID_MSA_MODES].join(', ')}`)
  }

  const isMultimer = seqList.length > 1
  const modelType = String(params.model_type || (isMultimer ? 'alphafold2_multimer_v3' : 'alphafold2_ptm')).trim()
  if (!VALID_MODEL_TYPES.has(modelType)) {
    throw new Error(`Unsupported model_type "${modelType}". Allowed: ${[...VALID_MODEL_TYPES].join(', ')}`)
  }

  const numRecycle = Number.isInteger(params.num_recycle) ? params.num_recycle : 3
  if (numRecycle < 1 || numRecycle > 48) {
    throw new Error('params.num_recycle must be an integer between 1 and 48.')
  }
  const numModels = Number.isInteger(params.num_models) ? params.num_models : 5
  if (numModels < 1 || numModels > 5) {
    throw new Error('params.num_models must be an integer between 1 and 5.')
  }
  const amber = params.amber === true

  const fastaText = `>${jobName}\n${seqList.join(':')}\n`
  const cliArgs = [
    `${jobName}.fasta`,
    './colabfold_out',
    '--msa-mode', msaMode,
    '--model-type', modelType,
    '--num-recycle', String(numRecycle),
    '--num-models', String(numModels),
  ]
  if (amber) cliArgs.push('--amber')

  return {
    task: 'build_colabfold_spec',
    engine: 'builtin-colabfold-spec',
    jobName,
    isMultimer,
    chainCount: seqList.length,
    chainLengths: seqList.map(s => s.length),
    totalResidues: seqList.reduce((acc, s) => acc + s.length, 0),
    msaMode,
    modelType,
    numRecycle,
    numModels,
    amber,
    fastaText,
    cliRecipe: {
      command: 'colabfold_batch',
      args: cliArgs,
    },
  }
}

function summarizePlddt(plddtArr) {
  if (!Array.isArray(plddtArr) || plddtArr.length === 0) return null
  const vals = plddtArr.filter(v => typeof v === 'number' && Number.isFinite(v))
  if (vals.length === 0) return null
  let sum = 0
  let veryHigh = 0
  let confident = 0
  let low = 0
  let veryLow = 0
  for (const v of vals) {
    sum += v
    if (v >= 90) veryHigh += 1
    else if (v >= 70) confident += 1
    else if (v >= 50) low += 1
    else veryLow += 1
  }
  const n = vals.length
  return {
    residueCount: n,
    meanPlddt: Number((sum / n).toFixed(2)),
    minPlddt: Number(Math.min(...vals).toFixed(2)),
    maxPlddt: Number(Math.max(...vals).toFixed(2)),
    distributionPct: {
      veryHigh90Plus: Number(((veryHigh / n) * 100).toFixed(2)),
      confident70to90: Number(((confident / n) * 100).toFixed(2)),
      low50to70: Number(((low / n) * 100).toFixed(2)),
      veryLowUnder50: Number(((veryLow / n) * 100).toFixed(2)),
    },
  }
}

function summarizePae(pae) {
  if (!Array.isArray(pae) || pae.length === 0) return null
  let sum = 0
  let count = 0
  let maxVal = -Infinity
  for (const row of pae) {
    if (!Array.isArray(row)) continue
    for (const v of row) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v
        count += 1
        if (v > maxVal) maxVal = v
      }
    }
  }
  if (count === 0) return null
  return {
    meanPaeAngstrom: Number((sum / count).toFixed(3)),
    maxPaeAngstrom: Number(maxVal.toFixed(3)),
  }
}

function parseScoresPayload(scoresObj) {
  if (!scoresObj || typeof scoresObj !== 'object') {
    throw new Error('Provide ColabFold scores JSON via input_path or params.scores.')
  }
  const plddtSummary = summarizePlddt(scoresObj.plddt)
  const paeSummary = summarizePae(scoresObj.pae)
  const ptm = typeof scoresObj.ptm === 'number' && Number.isFinite(scoresObj.ptm) ? Number(scoresObj.ptm.toFixed(4)) : null
  const iptm = typeof scoresObj.iptm === 'number' && Number.isFinite(scoresObj.iptm) ? Number(scoresObj.iptm.toFixed(4)) : null
  const rankingConfidence = (iptm !== null && ptm !== null)
    ? Number((0.8 * iptm + 0.2 * ptm).toFixed(4))
    : ptm

  let qualityTier = 'unknown'
  if (rankingConfidence !== null) {
    qualityTier = rankingConfidence >= 0.8 ? 'high' : rankingConfidence >= 0.6 ? 'medium' : 'low'
  } else if (plddtSummary) {
    qualityTier = plddtSummary.meanPlddt >= 85 ? 'high' : plddtSummary.meanPlddt >= 70 ? 'medium' : 'low'
  }

  return {
    task: 'parse_scores',
    engine: 'builtin-colabfold-parser',
    ptm,
    iptm,
    rankingConfidence,
    qualityTier,
    plddt: plddtSummary,
    pae: paeSummary,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported ColabFold Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_colabfold_spec') {
    result = buildColabfoldSpec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const fastaPath = join(outputDir, `${result.jobName}.fasta`)
      await writeFile(fastaPath, result.fastaText, 'utf8')
      artifacts.push({
        path: fastaPath,
        sha256: sha256Text(result.fastaText),
        bytes: Buffer.byteLength(result.fastaText, 'utf8'),
      })
      const specPath = join(outputDir, `${result.jobName}-colabfold-spec.json`)
      const specText = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(specPath, specText, 'utf8')
      artifacts.push({
        path: specPath,
        sha256: sha256Text(specText),
        bytes: Buffer.byteLength(specText, 'utf8'),
      })
    }
  } else {
    let scoresObj = params.scores
    if (!scoresObj && inputPath) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      scoresObj = JSON.parse(raw)
    }
    result = parseScoresPayload(scoresObj)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const summaryPath = join(outputDir, 'colabfold-scores-summary.json')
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
    planSteps: [`Executed ColabFold Tier A task "${task}"`],
    notes: `ColabFold Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
