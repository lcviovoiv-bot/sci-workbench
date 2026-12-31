/**
 * Tier A executable engine for Chronos (@sci-workbench/dsh-chronos).
 * Deterministic holdout forecasting baseline for time-series CSVs and a
 * reproducible ChronosPipeline zero-shot script. The built-in baseline
 * deliberately stays simple (last-value forecast) so Chronos' improvement
 * can be measured against it.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['forecast_holdout'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function forecastHoldout({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('forecast_holdout requires input_path to a CSV with a value column')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  if (!table.columns.includes('value')) throw new Error('forecast_holdout CSV must contain a numeric "value" column')
  const values = table.rows.map(row => Number(row.value)).filter(Number.isFinite)
  if (values.length < 3) throw new Error('forecast_holdout requires at least 3 finite numeric values')
  const horizon = Math.floor(Number(params.horizon ?? 3))
  if (!Number.isInteger(horizon) || horizon < 1 || horizon >= values.length) {
    throw new Error('forecast_holdout requires horizon between 1 and values.length - 1')
  }

  const train = values.slice(0, values.length - horizon)
  const actual = values.slice(values.length - horizon)
  const last = train[train.length - 1]
  const forecast = actual.map(() => last)
  const sseParts = []
  const absParts = []
  const percentParts = []
  for (let i = 0; i < horizon; i += 1) {
    const error = forecast[i] - actual[i]
    sseParts.push(error * error)
    absParts.push(Math.abs(error))
    if (actual[i] !== 0) percentParts.push(Math.abs(error / actual[i]) * 100)
  }
  const rmse = Math.sqrt(sseParts.reduce((sum, v) => sum + v, 0) / horizon)
  const mae = absParts.reduce((sum, v) => sum + v, 0) / horizon
  const mape = percentParts.length > 0 ? percentParts.reduce((sum, v) => sum + v, 0) / percentParts.length : null

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'chronos',
    pipName: 'chronos-forecasting',
    condaName: 'chronos-forecasting',
  })

  const summary = {
    task: 'forecast_holdout',
    method: 'naive-last-value',
    trainPoints: train.length,
    horizon,
    lastValue: last,
    forecast,
    actual,
    rmse: round(rmse),
    mae: round(mae),
    mape: mape === null ? null : round(mape),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'chronos_forecast_holdout.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const script = [
      'import torch',
      'from chronos import ChronosPipeline',
      'pipeline = ChronosPipeline.from_pretrained("amazon/chronos-t5-small", device_map="cpu")',
      'context = torch.tensor(' + JSON.stringify(train) + ')',
      'forecast = pipeline.predict(context, prediction_length=' + horizon + ')',
      'print(forecast.numpy())',
      '',
    ].join('\n')
    const scriptPath = join(outputDir, 'chronos_forecast.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'forecast_holdout',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Chronos holdout baseline (naive last value, horizon=${horizon}): RMSE=${summary.rmse}, MAE=${summary.mae}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'forecast_holdout') return forecastHoldout(ctx)
  throw new Error(`Unsupported Chronos Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
