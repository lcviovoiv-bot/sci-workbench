/**
 * Tier A executable engine for Chemprop (@sci-workbench/dsh-ai4s-chemprop).
 * Supports SMILES inference CSV + CLI recipe generation and ADMET/property
 * prediction evaluation & compound ranking with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_predict_spec',
  'evaluate_predictions',
])

const VALID_UNCERTAINTY = new Set(['none', 'ensemble', 'mve', 'dropout'])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function csvCell(val) {
  const s = String(val ?? '')
  if (/[\r\n]/.test(s)) throw new Error('Newlines are not allowed inside Chemprop CSV fields.')
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function buildPredictSpec(params) {
  const smilesList = Array.isArray(params.smiles)
    ? params.smiles.map(s => String(s ?? '').trim()).filter(Boolean)
    : typeof params.smiles === 'string' && params.smiles.trim()
      ? [params.smiles.trim()]
      : []

  if (smilesList.length === 0) {
    throw new Error('Provide params.smiles (non-empty array or string of SMILES).')
  }

  const smilesColumn = String(params.smiles_column || 'smiles').trim()
  const modelPath = String(params.model_path || params.checkpoint_path || './chemprop_model').trim()
  const uncertainty = String(params.uncertainty_method || 'none').trim()
  if (!VALID_UNCERTAINTY.has(uncertainty)) {
    throw new Error(`Unsupported uncertainty_method "${uncertainty}". Allowed: ${[...VALID_UNCERTAINTY].join(', ')}`)
  }
  const batchSize = Number.isInteger(params.batch_size) && params.batch_size >= 1 ? params.batch_size : 64

  const csvLines = [csvCell(smilesColumn)]
  for (const smi of smilesList) csvLines.push(csvCell(smi))
  const csvText = `${csvLines.join('\n')}\n`

  const cliArgs = [
    'predict',
    '--test-path', 'chemprop-input.csv',
    '--model-paths', modelPath,
    '--preds-path', 'chemprop-preds.csv',
    '--smiles-columns', smilesColumn,
    '--batch-size', String(batchSize),
  ]
  if (uncertainty !== 'none') {
    cliArgs.push('--uncertainty-method', uncertainty)
  }

  return {
    task: 'build_predict_spec',
    engine: 'builtin-chemprop-spec',
    moleculeCount: smilesList.length,
    smilesColumn,
    modelPath,
    uncertaintyMethod: uncertainty,
    batchSize,
    csvText,
    cliRecipe: {
      command: 'chemprop',
      args: cliArgs,
    },
  }
}

function parsePredictionTable(rawText) {
  const lines = String(rawText ?? '').trim().split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length < 2) throw new Error('Prediction CSV must have header and at least 1 row.')
  const sep = lines[0].includes('\t') ? '\t' : ','
  const header = lines[0].split(sep).map(s => s.trim())
  const rows = []
  for (let i = 1; i < lines.length; i += 1) {
    const parts = lines[i].split(sep).map(s => s.trim())
    if (parts.length !== header.length) continue
    const obj = {}
    for (let c = 0; c < header.length; c += 1) {
      const raw = parts[c]
      const num = Number(raw)
      obj[header[c]] = raw !== '' && Number.isFinite(num) ? num : raw
    }
    rows.push(obj)
  }
  return { header, rows }
}

function evaluatePredictions(rows, params) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Provide prediction rows via input_path (.csv/.tsv) or params.predictions.')
  }
  const keys = Object.keys(rows[0])
  const smilesCol = params.smiles_column || keys.find(k => k.toLowerCase().includes('smiles')) || keys[0]
  const targetCol = params.target_column || keys.find(k => k !== smilesCol && typeof rows[0][k] === 'number')
  if (!targetCol) {
    throw new Error('Could not identify numeric target_column in predictions.')
  }

  const valid = []
  for (let i = 0; i < rows.length; i += 1) {
    const val = Number(rows[i][targetCol])
    if (Number.isFinite(val)) {
      valid.push({
        index: i,
        smiles: String(rows[i][smilesCol] ?? ''),
        value: Number(val.toFixed(6)),
      })
    }
  }
  if (valid.length === 0) {
    throw new Error(`No finite numeric values found in target_column "${targetCol}".`)
  }

  const sortOrder = params.sort_order === 'asc' ? 'asc' : 'desc'
  const sorted = [...valid].sort((a, b) => (sortOrder === 'asc' ? a.value - b.value : b.value - a.value))
  const vals = sorted.map(v => v.value)
  const ascVals = [...vals].sort((a, b) => a - b)
  const mid = Math.floor(ascVals.length / 2)
  const median = ascVals.length % 2 === 0
    ? (ascVals[mid - 1] + ascVals[mid]) / 2
    : ascVals[mid]
  const mean = vals.reduce((acc, v) => acc + v, 0) / vals.length

  let thresholdSummary = null
  if (typeof params.threshold === 'number' && Number.isFinite(params.threshold)) {
    const op = params.threshold_op === 'lte' ? 'lte' : 'gte'
    const passing = sorted.filter(v => (op === 'lte' ? v.value <= params.threshold : v.value >= params.threshold))
    thresholdSummary = {
      threshold: params.threshold,
      operator: op,
      passingCount: passing.length,
      passingRate: Number((passing.length / sorted.length).toFixed(4)),
    }
  }

  const topK = Number.isInteger(params.top_k) && params.top_k >= 1 ? params.top_k : 10

  return {
    task: 'evaluate_predictions',
    engine: 'builtin-chemprop-eval',
    smilesColumn: smilesCol,
    targetColumn: targetCol,
    sortOrder,
    totalRows: rows.length,
    validCount: sorted.length,
    stats: {
      mean: Number(mean.toFixed(6)),
      median: Number(median.toFixed(6)),
      min: ascVals[0],
      max: ascVals[ascVals.length - 1],
    },
    thresholdSummary,
    topCompounds: sorted.slice(0, topK),
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Chemprop Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_predict_spec') {
    result = buildPredictSpec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const csvPath = join(outputDir, 'chemprop-input.csv')
      await writeFile(csvPath, result.csvText, 'utf8')
      artifacts.push({
        path: csvPath,
        sha256: sha256Text(result.csvText),
        bytes: Buffer.byteLength(result.csvText, 'utf8'),
      })
    }
  } else {
    let rows = Array.isArray(params.predictions) ? params.predictions : null
    if (!rows && inputPath) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      rows = parsePredictionTable(raw).rows
    }
    result = evaluatePredictions(rows, params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const summaryPath = join(outputDir, 'chemprop-eval-summary.json')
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
    planSteps: [`Executed Chemprop Tier A task "${task}"`],
    notes: `Chemprop Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
