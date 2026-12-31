/**
 * Tier A executable engine for JAX (@sci-workbench/dsh-jax).
 * Deterministic gradient-descent autodiff check: the gradients of
 * MSE(w, b) = mean((w*x+b-y)^2) are re-derived in pure JS and producing a
 * reproducible line inside the default axes.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['gradient_descent_linear'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

async function gradientDescentLinear({ outputDir, params = {} }) {
  const x = Array.isArray(params.x) ? params.x.map(Number) : [1, 2, 3, 4]
  const y = Array.isArray(params.y) ? params.y.map(Number) : [3, 5, 7, 9]
  const n = Math.min(x.length, y.length)
  if (n < 2 || !x.slice(0, n).every(Number.isFinite) || !y.slice(0, n).every(Number.isFinite)) {
    throw new Error('gradient_descent_linear requires at least 2 finite (x, y) pairs')
  }
  const steps = Math.max(0, Math.floor(Number(params.steps ?? 500)))
  const learningRate = Number(params.learning_rate ?? 0.02)
  if (!Number.isFinite(learningRate) || learningRate <= 0) throw new Error('learning_rate must be positive')
  let weight = Number(params.initial_weight ?? 0)
  let bias = Number(params.initial_bias ?? 0)
  if (!Number.isFinite(weight) || !Number.isFinite(bias)) throw new Error('initial weight/bias must be finite')

  let loss = 0
  for (let step = 0; step <= steps; step += 1) {
    let squared = 0
    let gradWeight = 0
    let gradBias = 0
    for (let i = 0; i < n; i += 1) {
      const residual = weight * x[i] + bias - y[i]
      squared += residual * residual
      gradWeight += residual * x[i]
      gradBias += residual
    }
    loss = squared / n
    if (step === steps) break
    weight -= learningRate * (2 * gradWeight / n)
    bias -= learningRate * (2 * gradBias / n)
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'jax',
    pipName: 'jax',
    condaName: 'jax',
  })

  const summary = {
    task: 'gradient_descent_linear',
    sampleCount: n,
    steps,
    learningRate,
    weight: round(weight),
    bias: round(bias),
    mse: round(loss),
    converged: loss < 1e-8,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'jax_gradient_descent.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const script = [
      'import jax',
      'import jax.numpy as jnp',
      `x = jnp.array(${JSON.stringify(x.slice(0, n))})`,
      `y = jnp.array(${JSON.stringify(y.slice(0, n))})`,
      'def loss(w, b): return jnp.mean((w * x + b - y) ** 2)',
      'print(jax.grad(loss, argnums=(0, 1))(0.0, 0.0))',
      '',
    ].join('\n')
    const scriptPath = join(outputDir, 'jax_gradient_descent.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'gradient_descent_linear',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `JAX gradient descent: weight=${summary.weight}, bias=${summary.bias}, MSE=${summary.mse}, converged=${summary.converged}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'gradient_descent_linear') return gradientDescentLinear(ctx)
  throw new Error(`Unsupported JAX Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
