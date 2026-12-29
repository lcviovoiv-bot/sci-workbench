import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { apply as applyProfile } from '../packages/sci-workbench-profile/index.js'
import { verifyNmrSpectrum } from '../packages/sci-workbench-profile/src/toolkits/nmr-verify.js'
import { analyzeSurvival } from '../packages/sci-workbench-profile/src/toolkits/survival-km.js'
import { analyzeClimateSeries } from '../packages/sci-workbench-profile/src/toolkits/climate-xarray.js'
import { buildLabHandoffArchive } from '../packages/sci-workbench-profile/src/toolkits/lab-handoff.js'

test('sci_nmr_verify matches 1H chemical shifts, multiplicity, integration, and flags unmatched peaks', () => {
  const ok = verifyNmrSpectrum({
    nucleus: '1H',
    expectedPeaks: [
      { label: 'Ar-H', shift: 7.26, multiplicity: 'm', integration: 5 },
      { label: 'CH3', shift: 2.34, multiplicity: 's', integration: 3 },
    ],
    observedPeaks: [
      { shift: 7.28, multiplicity: 'm', integration: 5.1 },
      { shift: 2.33, multiplicity: 's', integration: 3.0 },
    ],
    tolerancePpm: 0.1,
  })
  assert.equal(ok.matchedCount, 2)
  assert.equal(ok.matchRatePct, 100)
  assert.equal(ok.allConsistent, true)

  const extra = verifyNmrSpectrum({
    nucleus: '1H',
    expectedPeaks: [{ label: 'CH3', shift: 2.34 }],
    observedPeaks: [{ shift: 2.35 }, { shift: 9.82 }],
    tolerancePpm: 0.1,
  })
  assert.equal(extra.allConsistent, false)
  assert.equal(extra.unmatchedObserved.length, 1)
  assert.ok(extra.unmatchedObserved[0].possibleRegions.includes('aldehyde (-CHO)'))
})

test('sci_survival_km computes Kaplan-Meier curve, median survival, log-rank test, and lifelines script', () => {
  const records = [
    { time: 2, event: 1, group: 'control' },
    { time: 4, event: 1, group: 'control' },
    { time: 6, event: 1, group: 'control' },
    { time: 8, event: 1, group: 'control' },
    { time: 10, event: 0, group: 'control' },
    { time: 8, event: 1, group: 'treated' },
    { time: 12, event: 1, group: 'treated' },
    { time: 15, event: 0, group: 'treated' },
    { time: 18, event: 1, group: 'treated' },
    { time: 22, event: 0, group: 'treated' },
  ]
  const res = analyzeSurvival(records)
  assert.equal(res.totalRecords, 10)
  assert.equal(res.groups.control.medianSurvival, 6)
  assert.ok(res.groups.treated.medianSurvival >= 12)
  assert.ok(res.logRank)
  assert.equal(res.logRank.comparedGroups.length, 2)
  assert.ok(res.logRank.chi2 > 0)
  assert.ok(res.pythonScript.includes('KaplanMeierFitter'))
})

test('sci_climate_xarray computes anomalies, decadal linear warming trend, and xarray script', () => {
  const res = analyzeClimateSeries({
    variable: 'tas',
    unit: 'C',
    years: [1990, 2000, 2010, 2020],
    values: [14.0, 14.2, 14.4, 14.6],
    baselineStart: 1990,
    baselineEnd: 2010,
    datasetPath: 'era5_china.nc',
  })
  assert.equal(res.sampleCount, 4)
  assert.ok(Math.abs(res.trendPerDecade - 0.2) < 0.001)
  assert.equal(res.maxAnomaly.year, 2020)
  assert.ok(res.xarrayScript.includes('xr.open_dataset("era5_china.nc")'))
})

test('sci_lab_handoff builds SHA-256 manifest + README and excludes secret files', async () => {
  const src = await mkdtemp(join(tmpdir(), 'sci-handoff-src-'))
  const out = await mkdtemp(join(tmpdir(), 'sci-handoff-out-'))
  try {
    await writeFile(join(src, 'results.csv'), 'gene,fc\nTP53,-2.1\n', 'utf8')
    await writeFile(join(src, 'plot.py'), 'print("ok")\n', 'utf8')
    await writeFile(join(src, 'fig1.svg'), '<svg></svg>', 'utf8')
    await writeFile(join(src, '.env'), 'API_KEY=secret\n', 'utf8')

    const res = await buildLabHandoffArchive({
      sourceDir: src,
      outputDir: out,
      projectName: 'Thesis Demo',
      author: 'Alice',
    })
    assert.equal(res.ok, true)
    assert.equal(res.fileCount, 3)
    assert.equal(res.countsByCategory.data, 1)
    assert.equal(res.countsByCategory.script, 1)
    assert.equal(res.countsByCategory.figure_or_doc, 1)
    assert.deepEqual(res.skippedSecretFiles, ['.env'])

    const manifest = JSON.parse(await readFile(res.manifestPath, 'utf8'))
    assert.equal(manifest.projectName, 'Thesis Demo')
    assert.match(manifest.files[0].sha256, /^[a-f0-9]{64}$/)
    const readme = await readFile(res.readmePath, 'utf8')
    assert.ok(readme.includes('Thesis Demo'))
    assert.ok(readme.includes('.env'))
  } finally {
    await rm(src, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('sci-workbench-profile registers all 4 new scientific toolkit tools', () => {
  const names = new Set()
  applyProfile({
    on() {},
    inject(deps, fn) {
      if (deps.includes('tools')) fn({ tools: { register(def) { names.add(def.name) } } })
    },
  })
  for (const expected of ['sci_nmr_verify', 'sci_survival_km', 'sci_climate_xarray', 'sci_lab_handoff']) {
    assert.ok(names.has(expected), `missing registered tool ${expected}`)
  }
})
