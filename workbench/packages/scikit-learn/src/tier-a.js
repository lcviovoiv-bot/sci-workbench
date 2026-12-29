/**
 * Tier A executable engine for Scikit-learn (@sci-workbench/dsh-scikit-learn).
 * Supports deterministic OLS regression (R2, RMSE, MAE) & binary classification
 * metrics (precision, recall, F1, accuracy) with local Python/sklearn probing
 * and graceful fallback + reproducible script export.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze([
  'evaluate_regression',
  'evaluate_classification',
])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function evaluateRegression({ outputDir, params = {} }) {
  const x = (Array.isArray(params.x) ? params.x : [1, 2, 3, 4, 5]).map(Number)
  const y = (Array.isArray(params.y) ? params.y : [2.1, 3.9, 6.2, 8.1, 9.8]).map(Number)
  const n = Math.min(x.length, y.length)
  if (n < 2) throw new Error('evaluate_regression requires at least 2 numeric (x, y) pairs')

  const meanX = x.slice(0, n).reduce((a, b) => a + b, 0) / n
  const meanY = y.slice(0, n).reduce((a, b) => a + b, 0) / n
  let sxy = 0
  let sxx = 0
  for (let i = 0; i < n; i += 1) {
    sxy += (x[i] - meanX) * (y[i] - meanY)
    sxx += (x[i] - meanX) ** 2
  }
  const slope = sxx > 0 ? sxy / sxx : 0
  const intercept = meanY - slope * meanX

  let ssRes = 0
  let ssTot = 0
  let absErr = 0
  for (let i = 0; i < n; i += 1) {
    const pred = slope * x[i] + intercept
    ssRes += (y[i] - pred) ** 2
    ssTot += (y[i] - meanY) ** 2
    absErr += Math.abs(y[i] - pred)
  }
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1
  const rmse = Math.sqrt(ssRes / n)
  const mae = absErr / n

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'sklearn',
    pipName: 'scikit-learn',
    condaName: 'scikit-learn',
  })

  const summary = {
    task: 'evaluate_regression',
    sampleCount: n,
    slope: Number(slope.toFixed(6)),
    intercept: Number(intercept.toFixed(6)),
    r2: Number(r2.toFixed(6)),
    rmse: Number(rmse.toFixed(6)),
    mae: Number(mae.toFixed(6)),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const script = [
      'import numpy as np',
      'from sklearn.linear_model import LinearRegression',
      'from sklearn.metrics import r2_score, mean_squared_error',
      `X = np.array(${JSON.stringify(x.slice(0, n))}).reshape(-1, 1)`,
      `y = np.array(${JSON.stringify(y.slice(0, n))})`,
      'model = LinearRegression().fit(X, y)',
      'pred = model.predict(X)',
      'print("R2:", r2_score(y, pred), "RMSE:", mean_squared_error(y, pred) ** 0.5)',
      '',
    ].join('\n')
    const pyPath = join(outputDir, 'sklearn_regression.py')
    await writeFile(pyPath, script, 'utf8')
    artifacts.push({ path: pyPath, sha256: sha256(script), format: 'py' })

    const jsonPath = join(outputDir, 'sklearn_regression.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'evaluate_regression',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `OLS regression (n=${n}): y=${summary.slope}x + ${summary.intercept}, R2=${summary.r2}, RMSE=${summary.rmse}. ${runtimeStatus.messageZh}`,
  }
}

async function evaluateClassification({ outputDir, params = {} }) {
  const yTrue = Array.isArray(params.y_true) ? params.y_true.map(v => (v ? 1 : 0)) : [1, 1, 0, 0, 1, 0]
  const yPred = Array.isArray(params.y_pred) ? params.y_pred.map(v => (v ? 1 : 0)) : [1, 0, 0, 0, 1, 1]
  const n = Math.min(yTrue.length, yPred.length)
  if (n < 1) throw new Error('evaluate_classification requires non-empty y_true and y_pred arrays')

  let tp = 0
  let fp = 0
  let tn = 0
  let fn = 0
  for (let i = 0; i < n; i += 1) {
    if (yTrue[i] === 1 && yPred[i] === 1) tp += 1
    else if (yTrue[i] === 0 && yPred[i] === 1) fp += 1
    else if (yTrue[i] === 0 && yPred[i] === 0) tn += 1
    else fn += 1
  }
  const accuracy = (tp + tn) / n
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'sklearn',
    pipName: 'scikit-learn',
    condaName: 'scikit-learn',
  })

  const summary = {
    task: 'evaluate_classification',
    sampleCount: n,
    confusionMatrix: { tp, fp, tn, fn },
    accuracy: Number(accuracy.toFixed(6)),
    precision: Number(precision.toFixed(6)),
    recall: Number(recall.toFixed(6)),
    f1: Number(f1.toFixed(6)),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'sklearn_classification.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'evaluate_classification',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Classification (n=${n}): acc=${summary.accuracy}, F1=${summary.f1}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'evaluate_regression') return evaluateRegression(ctx)
  if (task === 'evaluate_classification') return evaluateClassification(ctx)
  throw new Error(`Unsupported Scikit-learn Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
