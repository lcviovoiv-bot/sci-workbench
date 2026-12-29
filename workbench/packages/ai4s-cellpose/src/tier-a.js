/**
 * Tier A executable engine for Cellpose (@sci-workbench/dsh-ai4s-cellpose).
 * Supports Cellpose CLI segmentation parameter validation/recipe generation and
 * deterministic 2D instance-mask morphometrics analysis with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_segment_spec',
  'analyze_mask_stats',
])

const VALID_MODELS = new Set([
  'cyto3',
  'cyto2',
  'cyto',
  'nuclei',
  'tissuenet_cp3',
  'livecell_cp3',
  'bact_phase_cp3',
  'bact_fluor_cp3',
])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildSegmentSpec(params) {
  const imageDir = String(params.image_dir || './images').trim()
  if (!imageDir || /[\r\n]/.test(imageDir)) {
    throw new Error('Provide a valid params.image_dir.')
  }
  const modelType = String(params.model_type || 'cyto3').trim()
  if (!VALID_MODELS.has(modelType)) {
    throw new Error(`Unsupported Cellpose model_type "${modelType}". Allowed: ${[...VALID_MODELS].join(', ')}`)
  }
  const diameter = Number.isFinite(params.diameter) ? params.diameter : 0
  if (diameter < 0) throw new Error('params.diameter must be >= 0 (0 = auto-estimate).')

  const channels = Array.isArray(params.channels) && params.channels.length === 2
    ? params.channels.map(c => Number.parseInt(c, 10))
    : [0, 0]
  if (channels.some(c => !Number.isInteger(c) || c < 0 || c > 3)) {
    throw new Error('params.channels must be a 2-element integer array with values in 0..3 (e.g. [0, 0] or [2, 3]).')
  }

  const flowThreshold = Number.isFinite(params.flow_threshold) ? params.flow_threshold : 0.4
  if (flowThreshold < 0 || flowThreshold > 3) {
    throw new Error('params.flow_threshold must be between 0 and 3.')
  }
  const cellprobThreshold = Number.isFinite(params.cellprob_threshold) ? params.cellprob_threshold : 0.0
  if (cellprobThreshold < -6 || cellprobThreshold > 6) {
    throw new Error('params.cellprob_threshold must be between -6 and 6.')
  }
  const do3d = params.do_3d === true

  const cliArgs = [
    '-m', 'cellpose',
    '--dir', imageDir,
    '--pretrained_model', modelType,
    '--diameter', String(diameter),
    '--chan', String(channels[0]),
    '--chan2', String(channels[1]),
    '--flow_threshold', String(flowThreshold),
    '--cellprob_threshold', String(cellprobThreshold),
    '--save_tif',
  ]
  if (do3d) cliArgs.push('--do_3D')

  return {
    task: 'build_segment_spec',
    engine: 'builtin-cellpose-spec',
    imageDir,
    modelType,
    diameter,
    channels,
    flowThreshold,
    cellprobThreshold,
    do3d,
    cliRecipe: {
      command: 'python3',
      args: cliArgs,
    },
  }
}

function analyzeMask(mask, params) {
  if (!Array.isArray(mask) || mask.length === 0 || !Array.isArray(mask[0]) || mask[0].length === 0) {
    throw new Error('Provide a non-empty 2D integer label mask via params.mask or input_path (.json).')
  }
  const height = mask.length
  const width = mask[0].length
  const pixelSizeUm = Number.isFinite(params.pixel_size_um) && params.pixel_size_um > 0 ? params.pixel_size_um : null

  const accum = new Map()
  let foregroundPixels = 0

  for (let y = 0; y < height; y += 1) {
    const row = mask[y]
    if (!Array.isArray(row) || row.length !== width) {
      throw new Error(`Mask row ${y} has inconsistent width; expected ${width}.`)
    }
    for (let x = 0; x < width; x += 1) {
      const id = row[x]
      if (!Number.isInteger(id) || id < 0) {
        throw new Error(`Invalid mask label "${id}" at (${x}, ${y}); expected non-negative integer.`)
      }
      if (id === 0) continue
      foregroundPixels += 1
      let st = accum.get(id)
      if (!st) {
        st = { id, areaPx: 0, sumX: 0, sumY: 0, minX: x, maxX: x, minY: y, maxY: y, boundaryEdges: 0 }
        accum.set(id, st)
      }
      st.areaPx += 1
      st.sumX += x
      st.sumY += y
      if (x < st.minX) st.minX = x
      if (x > st.maxX) st.maxX = x
      if (y < st.minY) st.minY = y
      if (y > st.maxY) st.maxY = y
      // 4-neighbor boundary edge count for perimeter approximation
      if (y === 0 || mask[y - 1][x] !== id) st.boundaryEdges += 1
      if (y === height - 1 || mask[y + 1][x] !== id) st.boundaryEdges += 1
      if (x === 0 || row[x - 1] !== id) st.boundaryEdges += 1
      if (x === width - 1 || row[x + 1] !== id) st.boundaryEdges += 1
    }
  }

  const cells = [...accum.values()]
    .sort((a, b) => a.id - b.id)
    .map(st => {
      const eqDiamPx = 2 * Math.sqrt(st.areaPx / Math.PI)
      const circularity = st.boundaryEdges > 0
        ? Math.min(1, (4 * Math.PI * st.areaPx) / (st.boundaryEdges * st.boundaryEdges))
        : 0
      return {
        cellId: st.id,
        areaPx: st.areaPx,
        areaUm2: pixelSizeUm ? Number((st.areaPx * pixelSizeUm * pixelSizeUm).toFixed(4)) : null,
        perimeterPx: st.boundaryEdges,
        equivalentDiameterPx: Number(eqDiamPx.toFixed(3)),
        circularity: Number(circularity.toFixed(4)),
        centroid: {
          x: Number((st.sumX / st.areaPx).toFixed(2)),
          y: Number((st.sumY / st.areaPx).toFixed(2)),
        },
        boundingBox: {
          minX: st.minX,
          minY: st.minY,
          width: st.maxX - st.minX + 1,
          height: st.maxY - st.minY + 1,
        },
      }
    })

  const totalPixels = height * width
  const areas = cells.map(c => c.areaPx).sort((a, b) => a - b)
  const meanAreaPx = areas.length > 0 ? Number((areas.reduce((a, b) => a + b, 0) / areas.length).toFixed(2)) : 0
  const mid = Math.floor(areas.length / 2)
  const medianAreaPx = areas.length === 0
    ? 0
    : areas.length % 2 === 0
      ? Number(((areas[mid - 1] + areas[mid]) / 2).toFixed(2))
      : areas[mid]

  return {
    task: 'analyze_mask_stats',
    engine: 'builtin-cellpose-morphometrics',
    imageShape: { width, height, totalPixels },
    pixelSizeUm,
    cellCount: cells.length,
    confluencyPct: Number(((foregroundPixels / totalPixels) * 100).toFixed(2)),
    meanAreaPx,
    medianAreaPx,
    cells,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Cellpose Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_segment_spec') {
    result = buildSegmentSpec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const specPath = join(outputDir, 'cellpose-segment-spec.json')
      const text = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(specPath, text, 'utf8')
      artifacts.push({
        path: specPath,
        sha256: sha256Text(text),
        bytes: Buffer.byteLength(text, 'utf8'),
      })
    }
  } else {
    let mask = params.mask
    if (!mask && inputPath) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      const parsed = JSON.parse(raw)
      mask = Array.isArray(parsed) ? parsed : parsed?.mask
    }
    result = analyzeMask(mask, params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const jsonPath = join(outputDir, 'cellpose-mask-stats.json')
      const jsonText = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(jsonPath, jsonText, 'utf8')
      artifacts.push({
        path: jsonPath,
        sha256: sha256Text(jsonText),
        bytes: Buffer.byteLength(jsonText, 'utf8'),
      })

      const csvLines = ['cell_id,area_px,area_um2,perimeter_px,equivalent_diameter_px,circularity,centroid_x,centroid_y']
      for (const c of result.cells) {
        csvLines.push([
          c.cellId,
          c.areaPx,
          c.areaUm2 ?? '',
          c.perimeterPx,
          c.equivalentDiameterPx,
          c.circularity,
          c.centroid.x,
          c.centroid.y,
        ].join(','))
      }
      const csvText = `${csvLines.join('\n')}\n`
      const csvPath = join(outputDir, 'cellpose-cells.csv')
      await writeFile(csvPath, csvText, 'utf8')
      artifacts.push({
        path: csvPath,
        sha256: sha256Text(csvText),
        bytes: Buffer.byteLength(csvText, 'utf8'),
      })
    }
  }

  return {
    status: 'executed',
    remoteResult: {
      ...result,
      artifacts,
    },
    planSteps: [`Executed Cellpose Tier A task "${task}"`],
    notes: `Cellpose Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
