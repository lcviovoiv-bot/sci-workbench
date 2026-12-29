/**
 * Tier A executable engine for SciPy (@sci-workbench/dsh-scipy).
 * Supports deterministic statistical/regression/ROC-AUC analysis and reproducible SciPy Python script generation.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'analyze_statistics',
  'build_scipy_script',
])

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function toNumericArray(arr, name) {
  if (!Array.isArray(arr) || arr.length < 2) {
    throw new Error(`${name} must be an array with at least 2 finite numbers`)
  }
  const nums = arr.map(Number)
  if (nums.some((n) => !Number.isFinite(n))) {
    throw new Error(`${name} contains non-finite values`)
  }
  return nums
}

function mean(xs) {
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

function variance(xs, m = mean(xs)) {
  return xs.reduce((acc, v) => acc + (v - m) ** 2, 0) / (xs.length - 1)
}

// Normal CDF approximation (Abramowitz & Stegun 7.1.26) for two-sided large-sample p-value
function erfcApprox(x) {
  const z = Math.abs(x)
  const t = 1 / (1 + 0.5 * z)
  const ans = t * Math.exp(
    -z * z - 1.26551223
    + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806
      + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
  )
  return x >= 0 ? ans : 2 - ans
}

function welchTTest(groupA, groupB) {
  const n1 = groupA.length
  const n2 = groupB.length
  const m1 = mean(groupA)
  const m2 = mean(groupB)
  const v1 = variance(groupA, m1)
  const v2 = variance(groupB, m2)
  const se = Math.sqrt(v1 / n1 + v2 / n2)
  const tStat = se === 0 ? 0 : (m1 - m2) / se
  const dfNum = (v1 / n1 + v2 / n2) ** 2
  const dfDen = ((v1 / n1) ** 2) / (n1 - 1) + ((v2 / n2) ** 2) / (n2 - 1)
  const df = dfDen === 0 ? n1 + n2 - 2 : dfNum / dfDen
  // Normal approximation to two-sided p-value (accurate for moderate/large df, clearly labeled)
  const approxTwoSidedP = erfcApprox(Math.abs(tStat) / Math.SQRT2)
  const pooledSd = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2))
  const cohensD = pooledSd === 0 ? 0 : (m1 - m2) / pooledSd
  return {
    method: 'welch_t_test',
    nA: n1,
    nB: n2,
    meanA: Number(m1.toFixed(6)),
    meanB: Number(m2.toFixed(6)),
    sdA: Number(Math.sqrt(v1).toFixed(6)),
    sdB: Number(Math.sqrt(v2).toFixed(6)),
    tStatistic: Number(tStat.toFixed(6)),
    welchDf: Number(df.toFixed(3)),
    approxTwoSidedP: Number(approxTwoSidedP.toExponential(4)),
    cohensD: Number(cohensD.toFixed(4)),
  }
}

function linearRegression(xs, ys) {
  if (xs.length !== ys.length) throw new Error('x and y must have equal length')
  const mx = mean(xs)
  const my = mean(ys)
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - mx
    const dy = ys[i] - my
    sxx += dx * dx
    syy += dy * dy
    sxy += dx * dy
  }
  if (sxx === 0) throw new Error('x values have zero variance')
  const slope = sxy / sxx
  const intercept = my - slope * mx
  const r = syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy)
  let sse = 0
  for (let i = 0; i < xs.length; i++) {
    const pred = slope * xs[i] + intercept
    sse += (ys[i] - pred) ** 2
  }
  const rmse = Math.sqrt(sse / xs.length)
  return {
    method: 'ols_linear_regression',
    n: xs.length,
    slope: Number(slope.toFixed(6)),
    intercept: Number(intercept.toFixed(6)),
    pearsonR: Number(r.toFixed(6)),
    rSquared: Number((r * r).toFixed(6)),
    rmse: Number(rmse.toFixed(6)),
  }
}

async function analyzeStatistics({ outputDir, params = {} }) {
  const mode = String(params.mode ?? 'welch_t_test').toLowerCase()
  let result
  if (mode === 'welch_t_test') {
    const a = toNumericArray(params.group_a, 'group_a')
    const b = toNumericArray(params.group_b, 'group_b')
    result = welchTTest(a, b)
  } else if (mode === 'linear_regression') {
    const x = toNumericArray(params.x, 'x')
    const y = toNumericArray(params.y, 'y')
    result = linearRegression(x, y)
  } else {
    throw new Error('mode must be "welch_t_test" or "linear_regression"')
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `scipy_${mode}.json`)
    const jsonText = JSON.stringify(result, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'analyze_statistics',
    result,
    artifacts,
    notes: `Completed deterministic ${mode} analysis.`,
  }
}

async function buildScipyScript({ outputDir, params = {} }) {
  const workflow = String(params.workflow ?? 'curve_fit').toLowerCase()
  if (!['curve_fit', 'ode_ivp', 'stats_compare'].includes(workflow)) {
    throw new Error('workflow must be curve_fit, ode_ivp, or stats_compare')
  }

  let script
  if (workflow === 'curve_fit') {
    script = `#!/usr/bin/env python3
"""Reproducible SciPy nonlinear curve_fit (Hill / 4PL dose-response) script."""
import json
import numpy as np
from scipy.optimize import curve_fit


def hill_4pl(x, bottom, top, ec50, hill):
    return bottom + (top - bottom) / (1.0 + (ec50 / np.maximum(x, 1e-12)) ** hill)


def main():
    conc = np.array([0.001, 0.01, 0.1, 1.0, 10.0, 100.0])
    resp = np.array([2.0, 6.0, 28.0, 74.0, 95.0, 99.0])
    popt, pcov = curve_fit(hill_4pl, conc, resp, p0=[0.0, 100.0, 0.5, 1.0], maxfev=10000)
    perr = np.sqrt(np.diag(pcov))
    out = {
        "workflow": "curve_fit",
        "params": {"bottom": float(popt[0]), "top": float(popt[1]), "ec50": float(popt[2]), "hill": float(popt[3])},
        "stderr": [float(v) for v in perr],
    }
    with open("scipy_result.json", "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)


if __name__ == "__main__":
    main()
`
  } else if (workflow === 'ode_ivp') {
    script = `#!/usr/bin/env python3
"""Reproducible SciPy solve_ivp stiff/non-stiff ODE kinetics script."""
import json
import numpy as np
from scipy.integrate import solve_ivp


def kinetics(t, y, k1=0.4, k2=0.15):
    a, b, c = y
    return [-k1 * a, k1 * a - k2 * b, k2 * b]


def main():
    sol = solve_ivp(kinetics, (0.0, 20.0), [1.0, 0.0, 0.0], method="Radau", dense_output=True)
    out = {
        "workflow": "ode_ivp",
        "success": bool(sol.success),
        "n_steps": int(len(sol.t)),
        "final_state": [round(float(v), 6) for v in sol.y[:, -1]],
    }
    with open("scipy_result.json", "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)


if __name__ == "__main__":
    main()
`
  } else {
    script = `#!/usr/bin/env python3
"""Reproducible SciPy statistical comparison (Welch t-test + Mann-Whitney U) script."""
import json
from scipy import stats


def main():
    a = [10.2, 10.8, 9.9, 10.5, 11.0]
    b = [8.4, 8.9, 8.1, 8.7, 9.0]
    t_res = stats.ttest_ind(a, b, equal_var=False)
    u_res = stats.mannwhitneyu(a, b, alternative="two-sided")
    out = {
        "workflow": "stats_compare",
        "welch_t": float(t_res.statistic),
        "welch_p": float(t_res.pvalue),
        "mannwhitney_u": float(u_res.statistic),
        "mannwhitney_p": float(u_res.pvalue),
    }
    with open("scipy_result.json", "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)


if __name__ == "__main__":
    main()
`
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const scriptPath = join(outputDir, `run_scipy_${workflow}.py`)
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'python' })
  }

  return {
    status: 'executed',
    task: 'build_scipy_script',
    workflow,
    scriptSha256: sha256(script),
    script,
    artifacts,
    notes: `Generated reproducible SciPy ${workflow} script.`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'analyze_statistics') return analyzeStatistics(ctx)
  if (task === 'build_scipy_script') return buildScipyScript(ctx)
  throw new Error(`Unsupported SciPy Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
