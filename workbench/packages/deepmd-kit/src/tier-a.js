/**
 * Tier A executable engine for DeePMD-kit (@sci-workbench/dsh-deepmd-kit).
 * Supports reproducible DeePMD-kit training input.json generation and lcurve.out convergence diagnostics.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_deepmd_input',
  'analyze_learning_curve',
])

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function assertPositiveFinite(val, name) {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive finite number`)
  return n
}

async function buildDeepmdInput({ outputDir, params = {} }) {
  const typeMap = Array.isArray(params.type_map) && params.type_map.length > 0
    ? params.type_map.map((t) => String(t).trim()).filter(Boolean)
    : ['O', 'H']
  const descriptorType = String(params.descriptor_type ?? 'se_e2_a')
  if (!['se_e2_a', 'se_e2_r', 'se_e3', 'dpa2'].includes(descriptorType)) {
    throw new Error('descriptor_type must be one of se_e2_a, se_e2_r, se_e3, dpa2')
  }
  const rcut = assertPositiveFinite(params.rcut ?? 6.0, 'rcut')
  const rcutSmth = assertPositiveFinite(params.rcut_smth ?? 0.5, 'rcut_smth')
  if (rcutSmth >= rcut) throw new Error('rcut_smth must be smaller than rcut')
  const numbSteps = Math.trunc(assertPositiveFinite(params.numb_steps ?? 100000, 'numb_steps'))
  const startLr = assertPositiveFinite(params.start_lr ?? 0.001, 'start_lr')
  const stopLr = assertPositiveFinite(params.stop_lr ?? 3.51e-8, 'stop_lr')
  const seed = Math.trunc(assertPositiveFinite(params.seed ?? 42, 'seed'))

  const config = {
    model: {
      type_map: typeMap,
      descriptor: {
        type: descriptorType,
        rcut,
        rcut_smth: rcutSmth,
        neuron: [25, 50, 100],
        axis_neuron: 16,
        seed,
      },
      fitting_net: {
        neuron: [240, 240, 240],
        resnet_dt: true,
        seed,
      },
    },
    learning_rate: {
      type: 'exp',
      decay_steps: Math.max(100, Math.trunc(numbSteps / 200)),
      start_lr: startLr,
      stop_lr: stopLr,
    },
    loss: {
      type: 'ener',
      start_pref_e: 0.02,
      limit_pref_e: 1.0,
      start_pref_f: 1000.0,
      limit_pref_f: 1.0,
      start_pref_v: 0.0,
      limit_pref_v: 0.0,
    },
    training: {
      training_data: { systems: params.training_systems ?? ['./data/train'], batch_size: 'auto' },
      validation_data: { systems: params.validation_systems ?? ['./data/val'], batch_size: 1 },
      numb_steps: numbSteps,
      seed,
      disp_file: 'lcurve.out',
      disp_freq: 100,
      save_freq: 1000,
    },
  }

  const jsonText = JSON.stringify(config, null, 2) + '\n'
  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'input.json')
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'build_deepmd_input',
    config,
    configSha256: sha256(jsonText),
    artifacts,
    notes: `Generated DeePMD-kit input.json (${descriptorType}, type_map=[${typeMap.join(',')}], steps=${numbSteps}).`,
  }
}

async function analyzeLearningCurve({ inputPath, outputDir, params = {} }) {
  const text = typeof params.lcurve_text === 'string' && params.lcurve_text.trim()
    ? params.lcurve_text
    : inputPath
      ? await readFile(inputPath, 'utf8')
      : ''
  if (!text.trim()) {
    throw new Error('analyze_learning_curve requires params.lcurve_text or input_path')
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let headers = null
  const rows = []
  for (const line of lines) {
    if (line.startsWith('#')) {
      const cols = line.replace(/^#/, '').trim().split(/\s+/)
      if (cols.includes('step') && cols.some((c) => c.includes('rmse'))) {
        headers = cols
      }
      continue
    }
    const nums = line.split(/\s+/).map(Number)
    if (nums.length >= 4 && nums.every(Number.isFinite)) {
      if (headers && headers.length === nums.length) {
        const rec = {}
        headers.forEach((h, i) => { rec[h] = nums[i] })
        rows.push(rec)
      } else {
        rows.push({
          step: nums[0],
          rmse_val: nums[1],
          rmse_trn: nums[2],
          rmse_e_val: nums[3] ?? null,
          rmse_e_trn: nums[4] ?? null,
          rmse_f_val: nums[5] ?? null,
          rmse_f_trn: nums[6] ?? null,
        })
      }
    }
  }

  if (rows.length < 2) {
    throw new Error('lcurve.out must contain at least 2 numeric rows')
  }

  const first = rows[0]
  const last = rows[rows.length - 1]
  const valKey = last.rmse_val != null ? 'rmse_val' : Object.keys(last).find((k) => k.includes('val'))
  const trnKey = last.rmse_trn != null ? 'rmse_trn' : Object.keys(last).find((k) => k.includes('trn'))

  const bestRow = rows.reduce((best, r) => (r[valKey] < best[valKey] ? r : best), rows[0])
  const improvementPct = first[valKey] > 0
    ? Number((((first[valKey] - last[valKey]) / first[valKey]) * 100).toFixed(2))
    : 0
  const overfitRatio = trnKey && last[trnKey] > 0
    ? Number((last[valKey] / last[trnKey]).toFixed(3))
    : null
  const overfittingSuspected = overfitRatio !== null && overfitRatio > 1.5

  const summary = {
    totalCheckpoints: rows.length,
    stepRange: [first.step, last.step],
    initialValRmse: first[valKey],
    finalValRmse: last[valKey],
    bestValRmse: bestRow[valKey],
    bestStep: bestRow.step,
    valImprovementPct: improvementPct,
    finalForceValRmse: last.rmse_f_val ?? null,
    finalEnergyValRmse: last.rmse_e_val ?? null,
    overfitRatio,
    overfittingSuspected,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'deepmd_lcurve_summary.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'analyze_learning_curve',
    summary,
    artifacts,
    notes: `Analyzed ${rows.length} DeePMD checkpoints: val RMSE improved ${improvementPct}% (best=${bestRow[valKey]} at step ${bestRow.step}).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'build_deepmd_input') return buildDeepmdInput(ctx)
  if (task === 'analyze_learning_curve') return analyzeLearningCurve(ctx)
  throw new Error(`Unsupported DeePMD-kit Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
