/**
 * Tier A executable engine for Nilearn (@sci-workbench/dsh-nilearn).
 * Supports deterministic fMRI ROI functional connectivity (Pearson correlation
 * matrix + Fisher-z transform) and reproducible Nilearn Python script export
 * with local Python/nilearn probing and graceful fallback.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze([
  'compute_roi_connectivity',
  'build_nilearn_script',
])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function pearson(a, b) {
  const n = Math.min(a.length, b.length)
  if (n < 2) return 0
  const ma = a.slice(0, n).reduce((s, v) => s + v, 0) / n
  const mb = b.slice(0, n).reduce((s, v) => s + v, 0) / n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i += 1) {
    const xa = a[i] - ma
    const xb = b[i] - mb
    num += xa * xb
    da += xa * xa
    db += xb * xb
  }
  const den = Math.sqrt(da * db)
  return den > 0 ? num / den : 0
}

async function computeRoiConnectivity({ outputDir, params = {} }) {
  const rois = params.roi_timeseries && typeof params.roi_timeseries === 'object'
    ? params.roi_timeseries
    : {
        DMN_PCC: [0.1, 0.5, 0.8, 0.3, -0.4, -0.7],
        DMN_mPFC: [0.15, 0.48, 0.75, 0.25, -0.38, -0.65],
        DAN_IPS: [-0.2, -0.5, -0.7, -0.2, 0.5, 0.8],
      }

  const names = Object.keys(rois)
  const matrix = {}
  const strongPairs = []

  for (let i = 0; i < names.length; i += 1) {
    const ni = names[i]
    matrix[ni] = {}
    for (let j = 0; j < names.length; j += 1) {
      const nj = names[j]
      const r = i === j ? 1 : pearson(rois[ni].map(Number), rois[nj].map(Number))
      const rounded = Number(r.toFixed(5))
      matrix[ni][nj] = rounded
      if (j > i && Math.abs(rounded) >= 0.5) {
        const clamped = Math.max(-0.9999, Math.min(0.9999, rounded))
        const fisherZ = Number((0.5 * Math.log((1 + clamped) / (1 - clamped))).toFixed(5))
        strongPairs.push({ roiA: ni, roiB: nj, r: rounded, fisherZ })
      }
    }
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'nilearn',
    pipName: 'nilearn',
    condaName: 'nilearn',
  })

  const summary = {
    task: 'compute_roi_connectivity',
    roiCount: names.length,
    roiNames: names,
    correlationMatrix: matrix,
    strongPairs,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'nilearn_roi_connectivity.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'compute_roi_connectivity',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Computed ${names.length}x${names.length} ROI functional connectivity matrix (${strongPairs.length} strong pairs |r|>=0.5). ${runtimeStatus.messageZh}`,
  }
}

async function buildNilearnScript({ outputDir, params = {} }) {
  const fmriPath = String(params.fmri_path ?? 'sub-01_task-rest_bold.nii.gz')
  const atlas = String(params.atlas ?? 'schaefer_2018')
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'nilearn',
    pipName: 'nilearn',
    condaName: 'nilearn',
  })

  const script = [
    'from nilearn.maskers import NiftiLabelsMasker',
    'from nilearn.connectome import ConnectivityMeasure',
    `# Atlas: ${atlas}`,
    'masker = NiftiLabelsMasker(labels_img="atlas_labels.nii.gz", standardize="zscore_sample")',
    `time_series = masker.fit_transform(${JSON.stringify(fmriPath)})`,
    'corr = ConnectivityMeasure(kind="correlation").fit_transform([time_series])[0]',
    'print("Connectivity matrix shape:", corr.shape)',
    '',
  ].join('\n')

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const pyPath = join(outputDir, 'run_nilearn_connectome.py')
    await writeFile(pyPath, script, 'utf8')
    artifacts.push({ path: pyPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'build_nilearn_script',
    summary: { fmriPath, atlas, runtimeStatus },
    remoteResult: { fmriPath, atlas, runtimeStatus },
    artifacts,
    notes: `Generated Nilearn connectome script (${atlas}). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'compute_roi_connectivity') return computeRoiConnectivity(ctx)
  if (task === 'build_nilearn_script') return buildNilearnScript(ctx)
  throw new Error(`Unsupported Nilearn Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
