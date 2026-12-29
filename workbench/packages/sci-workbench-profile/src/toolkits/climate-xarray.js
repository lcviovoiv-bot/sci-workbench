/**
 * Earth Science / Meteorology time-series anomaly, linear trend, and
 * reproducible xarray / NetCDF Python script builder.
 */

export function analyzeClimateSeries({
  variable = 'tas',
  unit = 'C',
  years = [],
  values = [],
  baselineStart = 1991,
  baselineEnd = 2020,
  datasetPath = 'data.nc',
} = {}) {
  const paired = years
    .map((y, i) => ({ year: Number(y), value: Number(values[i]) }))
    .filter(p => Number.isFinite(p.year) && Number.isFinite(p.value))
    .sort((a, b) => a.year - b.year)

  const n = paired.length
  const meanAll = n > 0 ? paired.reduce((s, p) => s + p.value, 0) / n : 0

  const baselinePts = paired.filter(p => p.year >= baselineStart && p.year <= baselineEnd)
  const baselineUsed = baselinePts.length > 0 ? baselinePts : paired
  const baselineMean = baselineUsed.length > 0
    ? baselineUsed.reduce((s, p) => s + p.value, 0) / baselineUsed.length
    : 0

  const anomalies = paired.map(p => ({
    year: p.year,
    value: p.value,
    anomaly: Math.round((p.value - baselineMean) * 10000) / 10000,
  }))

  // Ordinary least-squares linear trend (units per decade)
  let slopePerYear = 0
  if (n >= 2) {
    const meanX = paired.reduce((s, p) => s + p.year, 0) / n
    const num = paired.reduce((s, p) => s + (p.year - meanX) * (p.value - meanAll), 0)
    const den = paired.reduce((s, p) => s + (p.year - meanX) ** 2, 0)
    slopePerYear = den > 0 ? num / den : 0
  }

  const maxAnomaly = anomalies.length > 0
    ? anomalies.reduce((best, cur) => (cur.anomaly > best.anomaly ? cur : best))
    : null
  const minAnomaly = anomalies.length > 0
    ? anomalies.reduce((best, cur) => (cur.anomaly < best.anomaly ? cur : best))
    : null

  const xarrayScript = [
    'import xarray as xr',
    '',
    `ds = xr.open_dataset(${JSON.stringify(datasetPath)})`,
    `da = ds[${JSON.stringify(variable)}]`,
    `baseline = da.sel(time=slice("${baselineStart}-01-01", "${baselineEnd}-12-31")).mean("time")`,
    'anomaly = da - baseline',
    'annual = anomaly.resample(time="YS").mean()',
    'print(annual)',
    '',
  ].join('\n')

  return {
    variable,
    unit,
    sampleCount: n,
    baselineWindow: `${baselineStart}-${baselineEnd}`,
    baselineMean: Math.round(baselineMean * 10000) / 10000,
    overallMean: Math.round(meanAll * 10000) / 10000,
    trendPerYear: Math.round(slopePerYear * 100000) / 100000,
    trendPerDecade: Math.round(slopePerYear * 10 * 10000) / 10000,
    maxAnomaly,
    minAnomaly,
    anomalies,
    xarrayScript,
  }
}
