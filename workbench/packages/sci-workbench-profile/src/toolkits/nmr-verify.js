/**
 * Deterministic 1H / 13C NMR spectrum peak verification helper.
 * Compares observed chemical shifts (ppm) against expected functional-group
 * peak assignments with tolerance windows, integration checks, and multiplicity checks.
 */

const SHIFT_REFERENCE_1H = [
  { group: 'aldehyde (-CHO)', min: 9.0, max: 10.5 },
  { group: 'carboxylic acid (-COOH)', min: 10.0, max: 13.0 },
  { group: 'aromatic (Ar-H)', min: 6.5, max: 8.5 },
  { group: 'alkene (=C-H)', min: 4.5, max: 6.5 },
  { group: 'alpha-heteroatom (O/N-CH)', min: 3.0, max: 4.5 },
  { group: 'benzylic/allylic', min: 1.8, max: 3.0 },
  { group: 'aliphatic (C-H)', min: 0.5, max: 2.0 },
]

export function verifyNmrSpectrum({
  nucleus = '1H',
  observedPeaks = [],
  expectedPeaks = [],
  tolerancePpm = nucleus === '13C' ? 1.5 : 0.15,
} = {}) {
  const obs = observedPeaks
    .map(p => (typeof p === 'number' ? { shift: p } : { ...p, shift: Number(p.shift ?? p.ppm) }))
    .filter(p => Number.isFinite(p.shift))
  const exp = expectedPeaks
    .map(p => (typeof p === 'number' ? { shift: p } : { ...p, shift: Number(p.shift ?? p.ppm) }))
    .filter(p => Number.isFinite(p.shift))

  const tol = Number.isFinite(Number(tolerancePpm)) && Number(tolerancePpm) > 0
    ? Number(tolerancePpm)
    : (nucleus === '13C' ? 1.5 : 0.15)

  const usedObs = new Set()
  const matches = []
  const missing = []

  for (const e of exp) {
    let bestIdx = -1
    let bestDiff = Infinity
    for (let i = 0; i < obs.length; i += 1) {
      if (usedObs.has(i)) continue
      const diff = Math.abs(obs[i].shift - e.shift)
      if (diff <= tol && diff < bestDiff) {
        bestDiff = diff
        bestIdx = i
      }
    }

    if (bestIdx >= 0) {
      usedObs.add(bestIdx)
      const o = obs[bestIdx]
      const multOk = !e.multiplicity || !o.multiplicity
        ? null
        : String(e.multiplicity).toLowerCase() === String(o.multiplicity).toLowerCase()
      const intOk = e.integration == null || o.integration == null
        ? null
        : Math.abs(Number(o.integration) - Number(e.integration)) <= Math.max(0.3, Number(e.integration) * 0.15)
      matches.push({
        label: e.label ?? null,
        expectedShift: e.shift,
        observedShift: o.shift,
        deltaPpm: Math.round((o.shift - e.shift) * 10000) / 10000,
        multiplicityMatch: multOk,
        integrationMatch: intOk,
        consistent: multOk !== false && intOk !== false,
      })
    } else {
      missing.push({
        label: e.label ?? null,
        expectedShift: e.shift,
      })
    }
  }

  const unmatchedObserved = obs
    .filter((_, i) => !usedObs.has(i))
    .map(o => ({
      shift: o.shift,
      multiplicity: o.multiplicity ?? null,
      integration: o.integration ?? null,
      possibleRegions: nucleus === '1H'
        ? SHIFT_REFERENCE_1H.filter(r => o.shift >= r.min && o.shift <= r.max).map(r => r.group)
        : [],
    }))

  const matchedCount = matches.length
  const totalExpected = exp.length
  const matchRate = totalExpected > 0 ? Math.round((matchedCount / totalExpected) * 1000) / 10 : 100
  const allConsistent = missing.length === 0 && unmatchedObserved.length === 0 && matches.every(m => m.consistent)

  return {
    nucleus,
    tolerancePpm: tol,
    totalExpected,
    totalObserved: obs.length,
    matchedCount,
    matchRatePct: matchRate,
    allConsistent,
    matches,
    missing,
    unmatchedObserved,
  }
}
