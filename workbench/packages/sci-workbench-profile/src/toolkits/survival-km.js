/**
 * Deterministic Kaplan-Meier survival analysis & two-group log-rank test.
 * Also emits a reproducible Python `lifelines` script for publication plotting.
 */

function erfc(x) {
  // Abramowitz & Stegun 7.1.26 approximation (max error ~1.5e-7)
  const z = Math.abs(x)
  const t = 1 / (1 + 0.5 * z)
  const ans = t * Math.exp(
    -z * z - 1.26551223
    + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806
    + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
  )
  return x >= 0 ? ans : 2 - ans
}

function chiSquare1DofPValue(chi2) {
  if (!Number.isFinite(chi2) || chi2 <= 0) return 1
  return erfc(Math.sqrt(chi2 / 2))
}

export function computeKaplanMeier(records = []) {
  const clean = records
    .map(r => ({ time: Number(r.time), event: r.event ? 1 : 0 }))
    .filter(r => Number.isFinite(r.time) && r.time >= 0)
    .sort((a, b) => a.time - b.time)

  const uniqueTimes = [...new Set(clean.filter(r => r.event === 1).map(r => r.time))]
  let surv = 1.0
  let greenwoodSum = 0.0
  let medianSurvival = null
  const curve = [{ time: 0, atRisk: clean.length, events: 0, survival: 1, ciLow: 1, ciHigh: 1 }]

  for (const t of uniqueTimes) {
    const atRisk = clean.filter(r => r.time >= t).length
    const events = clean.filter(r => r.time === t && r.event === 1).length
    if (atRisk <= 0) continue

    surv *= (atRisk - events) / atRisk
    if (atRisk > events) {
      greenwoodSum += events / (atRisk * (atRisk - events))
    }
    const se = surv * Math.sqrt(greenwoodSum)
    const ciLow = Math.max(0, surv - 1.96 * se)
    const ciHigh = Math.min(1, surv + 1.96 * se)

    if (medianSurvival === null && surv <= 0.5) {
      medianSurvival = t
    }

    curve.push({
      time: t,
      atRisk,
      events,
      survival: Math.round(surv * 10000) / 10000,
      ciLow: Math.round(ciLow * 10000) / 10000,
      ciHigh: Math.round(ciHigh * 10000) / 10000,
    })
  }

  return {
    n: clean.length,
    events: clean.reduce((s, r) => s + r.event, 0),
    censored: clean.reduce((s, r) => s + (1 - r.event), 0),
    medianSurvival,
    curve,
  }
}

export function runLogRankTest(groupA = [], groupB = []) {
  const a = groupA.map(r => ({ time: Number(r.time), event: r.event ? 1 : 0 })).filter(r => Number.isFinite(r.time) && r.time >= 0)
  const b = groupB.map(r => ({ time: Number(r.time), event: r.event ? 1 : 0 })).filter(r => Number.isFinite(r.time) && r.time >= 0)
  const eventTimes = [...new Set([...a, ...b].filter(r => r.event === 1).map(r => r.time))].sort((x, y) => x - y)

  let observedA = 0
  let expectedA = 0
  let variance = 0

  for (const t of eventTimes) {
    const n1 = a.filter(r => r.time >= t).length
    const n2 = b.filter(r => r.time >= t).length
    const n = n1 + n2
    if (n <= 1) continue
    const d1 = a.filter(r => r.time === t && r.event === 1).length
    const d2 = b.filter(r => r.time === t && r.event === 1).length
    const d = d1 + d2
    observedA += d1
    expectedA += (n1 * d) / n
    variance += (n1 * n2 * d * (n - d)) / (n * n * (n - 1))
  }

  const chi2 = variance > 0 ? ((observedA - expectedA) ** 2) / variance : 0
  const pValue = chiSquare1DofPValue(chi2)
  return {
    observedA,
    expectedA: Math.round(expectedA * 10000) / 10000,
    chi2: Math.round(chi2 * 10000) / 10000,
    pValue: Number(pValue.toExponential(4)),
    significantAt005: pValue < 0.05,
  }
}

export function analyzeSurvival(records = []) {
  const groups = new Map()
  for (const r of records) {
    const g = r.group ? String(r.group) : 'all'
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g).push(r)
  }

  const groupNames = [...groups.keys()].sort()
  const groupSummaries = {}
  for (const name of groupNames) {
    groupSummaries[name] = computeKaplanMeier(groups.get(name))
  }

  let logRank = null
  if (groupNames.length === 2) {
    logRank = {
      comparedGroups: [groupNames[0], groupNames[1]],
      ...runLogRankTest(groups.get(groupNames[0]), groups.get(groupNames[1])),
    }
  }

  const pythonScript = [
    'import pandas as pd',
    'from lifelines import KaplanMeierFitter',
    'from lifelines.statistics import logrank_test',
    '',
    '# Replace with your CSV containing columns: time, event, group',
    '# df = pd.read_csv("survival_cohort.csv")',
    `records = ${JSON.stringify(records)}`,
    'df = pd.DataFrame(records)',
    'kmf = KaplanMeierFitter()',
    'for name, sub in df.groupby("group" if "group" in df.columns else lambda _: "all"):',
    '    kmf.fit(sub["time"], event_observed=sub["event"], label=str(name))',
    '    print(f"Group={name} median={kmf.median_survival_time_}")',
    '',
  ].join('\n')

  return {
    totalRecords: records.length,
    groups: groupSummaries,
    logRank,
    pythonScript,
  }
}
