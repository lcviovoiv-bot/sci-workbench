/**
 * Tier A executable engine for AlphaFold2 (@sci-workbench/dsh-ai4s-alphafold).
 * Supports AlphaFold2 FASTA/CLI specification generation and ranking_debug.json
 * parsing with SHA-256 provenance artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_af2_spec',
  'parse_ranking_debug',
])

const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWYX]+$/
const VALID_JOB_RE = /^[A-Za-z0-9._-]+$/
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const VALID_MODEL_PRESETS = new Set(['monomer', 'monomer_casp14', 'monomer_ptm', 'multimer'])
const VALID_DB_PRESETS = new Set(['reduced_dbs', 'full_dbs'])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildAf2Spec(params) {
  const jobName = String(params.job_name || 'af2_target').trim()
  if (!VALID_JOB_RE.test(jobName)) {
    throw new Error(`Invalid job_name "${jobName}".`)
  }
  const sequences = Array.isArray(params.sequences)
    ? params.sequences.map((s, i) => (
      typeof s === 'string'
        ? { id: `chain_${i + 1}`, sequence: s }
        : { id: String(s?.id || `chain_${i + 1}`), sequence: String(s?.sequence || '') }
    ))
    : typeof params.sequence === 'string' && params.sequence.trim()
      ? [{ id: jobName, sequence: params.sequence }]
      : []

  if (sequences.length === 0) {
    throw new Error('Provide params.sequence or params.sequences for AlphaFold2.')
  }
  const cleaned = sequences.map(item => {
    const seq = item.sequence.replace(/\s+/g, '').toUpperCase()
    if (!seq || !VALID_AA_RE.test(seq)) throw new Error(`Invalid protein sequence for "${item.id}".`)
    return { id: item.id, sequence: seq }
  })

  const isMultimer = cleaned.length > 1
  const modelPreset = String(params.model_preset || (isMultimer ? 'multimer' : 'monomer_ptm')).trim()
  if (!VALID_MODEL_PRESETS.has(modelPreset)) {
    throw new Error(`Unsupported model_preset "${modelPreset}". Allowed: ${[...VALID_MODEL_PRESETS].join(', ')}`)
  }
  const dbPreset = String(params.db_preset || 'reduced_dbs').trim()
  if (!VALID_DB_PRESETS.has(dbPreset)) {
    throw new Error(`Unsupported db_preset "${dbPreset}". Allowed: ${[...VALID_DB_PRESETS].join(', ')}`)
  }
  const maxTemplateDate = String(params.max_template_date || '2022-01-01').trim()
  if (!VALID_DATE_RE.test(maxTemplateDate)) {
    throw new Error('params.max_template_date must use YYYY-MM-DD format.')
  }

  const fastaText = `${cleaned.map(c => `>${c.id}\n${c.sequence}`).join('\n')}\n`
  const cliArgs = [
    'run_alphafold.py',
    `--fasta_paths=${jobName}.fasta`,
    `--model_preset=${modelPreset}`,
    `--db_preset=${dbPreset}`,
    `--max_template_date=${maxTemplateDate}`,
    '--output_dir=./af2_out',
  ]

  return {
    task: 'build_af2_spec',
    engine: 'builtin-af2-spec',
    jobName,
    chainCount: cleaned.length,
    totalResidues: cleaned.reduce((a, c) => a + c.sequence.length, 0),
    modelPreset,
    dbPreset,
    maxTemplateDate,
    fastaText,
    cliRecipe: {
      command: 'python3',
      args: cliArgs,
    },
  }
}

function parseRankingDebug(obj) {
  if (!obj || typeof obj !== 'object') {
    throw new Error('Provide AlphaFold2 ranking_debug.json via input_path or params.ranking_debug.')
  }
  const scoreMap = obj['iptm+ptm'] || obj.plddts || obj.ptms
  const metricName = obj['iptm+ptm'] ? 'iptm+ptm' : (obj.plddts ? 'plddt' : (obj.ptms ? 'ptm' : null))
  if (!scoreMap || typeof scoreMap !== 'object' || !metricName) {
    throw new Error('ranking_debug.json must contain "plddts", "iptm+ptm", or "ptms".')
  }
  const order = Array.isArray(obj.order) && obj.order.length > 0
    ? obj.order
    : Object.keys(scoreMap).sort((a, b) => Number(scoreMap[b]) - Number(scoreMap[a]))

  const rankedModels = order.map((modelName, idx) => {
    const score = Number(Number(scoreMap[modelName]).toFixed(4))
    const qualityTier = metricName === 'plddt'
      ? (score >= 85 ? 'high' : score >= 70 ? 'medium' : 'low')
      : (score >= 0.8 ? 'high' : score >= 0.6 ? 'medium' : 'low')
    return { rank: idx + 1, modelName, score, qualityTier }
  })

  return {
    task: 'parse_ranking_debug',
    engine: 'builtin-af2-parser',
    metricName,
    modelCount: rankedModels.length,
    bestModel: rankedModels[0] || null,
    rankedModels,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported AlphaFold2 Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_af2_spec') {
    result = buildAf2Spec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const fPath = join(outputDir, `${result.jobName}.fasta`)
      await writeFile(fPath, result.fastaText, 'utf8')
      artifacts.push({ path: fPath, sha256: sha256Text(result.fastaText), bytes: Buffer.byteLength(result.fastaText, 'utf8') })
    }
  } else {
    let obj = params.ranking_debug
    if (!obj && inputPath) {
      obj = JSON.parse(await readFile(inputPath, { encoding: 'utf8', signal }))
    }
    result = parseRankingDebug(obj)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const sPath = join(outputDir, 'af2-ranking-summary.json')
      const text = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(sPath, text, 'utf8')
      artifacts.push({ path: sPath, sha256: sha256Text(text), bytes: Buffer.byteLength(text, 'utf8') })
    }
  }

  return {
    status: 'executed',
    remoteResult: { ...result, artifacts },
    planSteps: [`Executed AlphaFold2 Tier A task "${task}"`],
    notes: `AlphaFold2 Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
