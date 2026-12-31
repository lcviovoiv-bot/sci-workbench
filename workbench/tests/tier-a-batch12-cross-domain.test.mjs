import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runAnemoi } from '../packages/anemoi/src/adapter.js'
import { executeAdapter as runTorchgeo } from '../packages/torchgeo/src/adapter.js'
import { executeAdapter as runDeepxde } from '../packages/deepxde/src/adapter.js'
import { executeAdapter as runPhiflow } from '../packages/phiflow/src/adapter.js'
import { executeAdapter as runDocling } from '../packages/docling/src/adapter.js'
import { executeAdapter as runAutoviz } from '../packages/autoviz/src/adapter.js'
import { executeAdapter as runPlantcv } from '../packages/plantcv/src/adapter.js'
import { executeAdapter as runProvGigapath } from '../packages/prov-gigapath/src/adapter.js'
import { executeAdapter as runBiomni } from '../packages/biomni/src/adapter.js'

function approx(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`)
}

test('Batch 12 Anemoi evaluates forecast verification metrics and writes artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-anemoi-'))
  try {
    const csv = join(dir, 'forecast.csv')
    await writeFile(csv, 'observed,predicted\n-2,-1.8\n-1,-0.8\n0,0.2\n1,1.1\n2,2.9\n', 'utf8')
    const res = await runAnemoi({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'evaluate_forecast' },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.summary.sampleCount, 5)
    approx(res.summary.rmse, Math.sqrt(0.94 / 5))
    approx(res.summary.mae, 0.32)
    approx(res.summary.bias, 0.32)
    approx(res.summary.correlation, 0.99001, 1e-4)
    assert.equal(res.artifacts.length, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 TorchGeo computes WGS84 bounds and NDVI values', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-torchgeo-'))
  try {
    const geo = join(dir, 'geo.csv')
    await writeFile(geo, 'lat,lon\n12.1,100.2\n12.5,100.3\n13.0,101.6\n', 'utf8')
    const bbox = await runTorchgeo({
      action: 'run',
      input_path: geo,
      output_dir: join(dir, 'out'),
      params: { task: 'geospatial_bbox' },
    })
    assert.equal(bbox.summary.pointCount, 3)
    assert.deepEqual(bbox.summary.bbox, { west: 100.2, east: 101.6, south: 12.1, north: 13 })
    assert.ok(bbox.summary.approximateAreaKm2 > 15000 && bbox.summary.approximateAreaKm2 < 17000)

    const ndvi = join(dir, 'ndvi.csv')
    await writeFile(ndvi, 'red,nir\n0.1,0.8\n0.2,0.3\n0.3,0.1\n0.4,0.2\n', 'utf8')
    const res = await runTorchgeo({
      action: 'run',
      input_path: ndvi,
      output_dir: join(dir, 'out'),
      params: { task: 'ndvi_summary' },
    })
    approx(res.summary.meanNdvi, 0.036111)
    approx(res.summary.vegetationFraction, 0.25)
    assert.deepEqual(res.summary.classes, { water: 2, bare: 1, sparse: 0, dense: 1 })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 DeepXDE solves the 1D Poisson benchmark and generates a script', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-deepxde-'))
  try {
    const res = await runDeepxde({
      action: 'run',
      output_dir: join(dir, 'out'),
      params: { task: 'solve_poisson_1d', interior_points: 50 },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.summary.interiorPoints, 50)
    assert.ok(res.summary.maxAbsError < 1e-12)
    approx(res.summary.midpointValue, 0.125, 1e-4)
    assert.equal(res.artifacts.length, 1)

    const generated = await runDeepxde({
      action: 'run',
      output_dir: join(dir, 'gen'),
      params: { task: 'generate_deepxde_script', interior_points: 10 },
    })
    assert.equal(generated.summary.scriptBytes > 100, true)
    const script = await readFile(join(dir, 'gen', 'deepxde_poisson.py'), 'utf8')
    assert.ok(script.includes('dde.grad.hessian'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 PhiFlow advection conserves mass and propagates the blob center', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-phiflow-'))
  try {
    const res = await runPhiflow({
      action: 'run',
      output_dir: join(dir, 'out'),
      params: { task: 'simulate_advection_1d', nx: 64, steps: 100, dt: 0.002, velocity: 1, sigma: 0.1 },
    })
    assert.equal(res.status, 'executed')
    assert.ok(res.summary.massError < 1e-10)
    approx(res.summary.centroidStart, 0.5, 1e-3)
    approx(res.summary.centroidEnd, 0.7, 1e-2)
    assert.ok(res.summary.maxValue <= 1)
    assert.ok('minValue' in res.summary)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 Docling recovers headings, tables, code blocks and DOI references', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-docling-'))
  try {
    const md = join(dir, 'paper.md')
    await writeFile(md, [
      '# Title',
      '',
      'Some text with a citation 10.1000/xyz.',
      '',
      '## Section',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '```js',
      'const x=1',
      '```',
      '',
    ].join('\n'), 'utf8')
    const res = await runDocling({
      action: 'run',
      input_path: md,
      output_dir: join(dir, 'out'),
      params: { task: 'parse_markdown_structure' },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.summary.headingCount, 2)
    assert.equal(res.summary.tableCount, 1)
    assert.equal(res.summary.codeBlockCount, 1)
    assert.equal(res.summary.referenceCount, 1)
    assert.equal(res.summary.title, 'Title')
    const structured = JSON.parse(await readFile(join(dir, 'out', 'docling_structure.json'), 'utf8'))
    assert.equal(structured.outline[1].level, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 AutoViz profiles types, missing and correlations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-autoviz-'))
  try {
    const csv = join(dir, 'data.csv')
    await writeFile(csv, 'x,y,group\n1,2,a\n2,4,b\n3,,a\n4,8,a\n', 'utf8')
    const res = await runAutoviz({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'profile_csv' },
    })
    assert.equal(res.summary.rowCount, 4)
    assert.equal(res.summary.columnCount, 3)
    assert.equal(res.summary.numericColumns, 2)
    assert.equal(res.summary.missingFields, 1)
    assert.ok(res.summary.topCorrelations.some(pair => pair.a === 'x' && pair.b === 'y'))
    assert.equal(res.summary.profiles[2].type, 'categorical')
    assert.ok(res.artifacts.some((artifact) => artifact.format === 'md'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 PlantCV segregates green plants and summarizes background RGB', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-plantcv-'))
  try {
    const csv = join(dir, 'rgb.csv')
    await writeFile(csv, 'red,green,blue\n20,200,20\n20,20,200\n200,20,20\n200,200,200\n', 'utf8')
    const res = await runPlantcv({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'analyze_rgb_vegetation' },
    })
    assert.equal(res.summary.pixelCount, 4)
    approx(res.summary.vegetationFraction, 0.25)
    assert.equal(res.summary.meanExg, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 Prov-GigaPath computes tumor fractions and weighted tissue fractions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-gigapath-'))
  try {
    const csv = join(dir, 'tiles.csv')
    await writeFile(csv, 'tile_id,tumor_fraction,tissue_fraction\nt1,0.1,0.9\nt2,0.6,0.8\nt3,0.9,0.4\nt4,0,0.1\n', 'utf8')
    const res = await runProvGigapath({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'compute_tile_tumor_fraction' },
    })
    assert.equal(res.summary.tileCount, 4)
    assert.equal(res.summary.positiveTiles, 2)
    approx(res.summary.tumorFraction, 0.75)
    approx(res.summary.positiveFraction, 0.5)
    approx(res.summary.weightedTumorFraction, 0.422727)
    assert.ok(res.summary.highTumorFraction >= 0 && res.summary.highTumorFraction <= 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 12 Biomni triages differential expression into up and down genes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b12-biomni-'))
  try {
    const csv = join(dir, 'de.csv')
    await writeFile(csv, [
      'gene,log2fc,pvalue',
      'TP53,2.0,0.001',
      'EGFR,-1.0,0.01',
      'MYC,0.5,0.001',
      'BRCA1,-2.5,0.02',
      'GAPDH,0.1,0.02',
      '',
    ].join('\n'), 'utf8')
    const res = await runBiomni({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'analyze_differential_expression' },
    })
    assert.equal(res.summary.geneCount, 5)
    assert.equal(res.summary.significantCount, 3)
    assert.equal(res.summary.upCount, 1)
    assert.equal(res.summary.downCount, 2)
    assert.equal(res.summary.topUp[0].gene, 'TP53')
    assert.equal(res.summary.topDown[0].gene, 'BRCA1')
    const csvArtifact = await readFile(join(dir, 'out', 'biomni_significant_genes.csv'), 'utf8')
    assert.ok(csvArtifact.includes('TP53,2,0.001,up'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
