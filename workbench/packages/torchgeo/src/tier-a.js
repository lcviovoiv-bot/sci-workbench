/**
 * Tier A executable engine for TorchGeo (@sci-workbench/dsh-torchgeo).
 * Deterministic offline geospatial summaries: WGS84 bounding boxes from
 * point coordinates and vegetation NDVI statistics from red/nir bands.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['geospatial_bbox', 'ndvi_summary'])

const EARTH_RADIUS_KM = 6371.0088

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

async function loadTable(inputPath) {
  if (!inputPath) {
    throw new Error('TorchGeo Tier A tasks require input_path to a CSV table')
  }
  return parseDelimited(await readFile(inputPath, 'utf8'))
}

async function geospatialBbox({ inputPath, outputDir, params = {} }) {
  const table = await loadTable(inputPath)
  const latKey = params.lat_column ?? 'lat'
  const lonKey = params.lon_column ?? 'lon'
  if (!table.columns.includes(latKey) || !table.columns.includes(lonKey)) {
    throw new Error(`geospatial_bbox CSV must contain "${latKey}" and "${lonKey}" columns`)
  }
  const points = []
  for (const row of table.rows) {
    const lat = Number(row[latKey])
    const lon = Number(row[lonKey])
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        throw new Error('geospatial_bbox coordinates out of range (lat -90..90, lon -180..180)')
      }
      points.push({ lat, lon })
    }
  }
  if (points.length < 2) {
    throw new Error('geospatial_bbox requires at least 2 valid coordinates')
  }

  const lats = points.map(p => p.lat)
  const lons = points.map(p => p.lon)
  const west = Math.min(...lons)
  const east = Math.max(...lons)
  const south = Math.min(...lats)
  const north = Math.max(...lats)
  const midLat = ((south + north) / 2) * Math.PI / 180
  const meanLat = points.reduce((sum, p) => sum + p.lat, 0) / points.length
  const meanLon = points.reduce((sum, p) => sum + p.lon, 0) / points.length
  const heightKm = ((north - south) * Math.PI / 180) * EARTH_RADIUS_KM
  const widthKm = ((east - west) * Math.PI / 180) * EARTH_RADIUS_KM * Math.cos(midLat)

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'torchgeo',
    pipName: 'torchgeo',
    condaName: 'torchgeo',
  })

  const summary = {
    task: 'geospatial_bbox',
    pointCount: points.length,
    bbox: { west: round(west), east: round(east), south: round(south), north: round(north) },
    centroid: { lat: round(meanLat), lon: round(meanLon) },
    approximateAreaKm2: round(widthKm * heightKm, 3),
    approximateWidthKm: round(widthKm, 3),
    approximateHeightKm: round(heightKm, 3),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'torchgeo_bbox.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const script = [
      'import json',
      'from torchgeo.datasets.utils import BoundingBox',
      `bbox = BoundingBox(${west}, ${south}, ${east}, ${north}, mint=0.0, maxt=1.0)`,
      'print(json.dumps({"west": bbox.minx, "east": bbox.maxx, "south": bbox.miny, "north": bbox.maxy}))',
      '',
    ].join('\n')
    const scriptPath = join(outputDir, 'torchgeo_bbox.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'geospatial_bbox',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Geospatial bounding box over ${points.length} points: west=${summary.bbox.west}, east=${summary.bbox.east}, south=${summary.bbox.south}, north=${summary.bbox.north}. ${runtimeStatus.messageZh}`,
  }
}

async function ndviSummary({ inputPath, outputDir, params = {} }) {
  const table = await loadTable(inputPath)
  const redKey = params.red_column ?? 'red'
  const nirKey = params.nir_column ?? 'nir'
  if (!table.columns.includes(redKey) || !table.columns.includes(nirKey)) {
    throw new Error(`ndvi_summary CSV must contain "${redKey}" and "${nirKey}" columns`)
  }
  const indices = []
  const bands = { water: 0, bare: 0, sparse: 0, dense: 0 }
  for (const row of table.rows) {
    const red = Number(row[redKey])
    const nir = Number(row[nirKey])
    if (!Number.isFinite(red) || !Number.isFinite(nir) || red + nir === 0) continue
    const ndvi = (nir - red) / (nir + red)
    indices.push(ndvi)
    if (ndvi < 0) bands.water += 1
    else if (ndvi < 0.2) bands.bare += 1
    else if (ndvi < 0.5) bands.sparse += 1
    else bands.dense += 1
  }
  if (indices.length === 0) {
    throw new Error('ndvi_summary could not compute any NDVI value from the CSV')
  }
  const mean = indices.reduce((sum, v) => sum + v, 0) / indices.length
  const min = Math.min(...indices)
  const max = Math.max(...indices)

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'torchgeo',
    pipName: 'torchgeo',
    condaName: 'torchgeo',
  })

  const summary = {
    task: 'ndvi_summary',
    sampleCount: indices.length,
    meanNdvi: round(mean),
    minNdvi: round(min),
    maxNdvi: round(max),
    medianNdvi: round(median(indices)),
    vegetationFraction: round(indices.filter(v => v > 0.2).length / indices.length),
    classes: bands,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'torchgeo_ndvi.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'ndvi_summary',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `NDVI summary (n=${indices.length}): mean=${summary.meanNdvi}, min=${summary.minNdvi}, max=${summary.maxNdvi}; vegetation fraction=${summary.vegetationFraction}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'geospatial_bbox') return geospatialBbox(ctx)
  if (task === 'ndvi_summary') return ndviSummary(ctx)
  throw new Error(`Unsupported TorchGeo Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
