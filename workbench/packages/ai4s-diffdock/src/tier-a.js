/**
 * Tier A executable engine for DiffDock (@sci-workbench/dsh-ai4s-diffdock).
 * Supports DiffDock protein-ligand input CSV generation and calibrated Top-K
 * docking pose confidence ranking/parsing with SHA-256 provenance artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_diffdock_csv',
  'parse_poses',
])

const VALID_COMPLEX_NAME_RE = /^[A-Za-z0-9._-]+$/
const POSE_FILENAME_RE = /^rank(\d+)_confidence([-+]?\d+(?:\.\d+)?)\.(?:sdf|mol2)$/i

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function csvCell(val) {
  const s = String(val ?? '')
  if (/[\r\n]/.test(s)) {
    throw new Error('Newlines are not allowed inside DiffDock CSV fields.')
  }
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function buildDiffdockCsv(params) {
  let complexes = Array.isArray(params.complexes) ? params.complexes : null
  if (!complexes && (params.complex_name || params.ligand_description || params.protein_path || params.protein_sequence)) {
    complexes = [{
      complex_name: params.complex_name || 'complex_1',
      protein_path: params.protein_path || '',
      ligand_description: params.ligand_description || '',
      protein_sequence: params.protein_sequence || '',
    }]
  }
  if (!complexes || complexes.length === 0) {
    throw new Error('Provide params.complexes array or single complex fields (complex_name, protein_path/protein_sequence, ligand_description).')
  }

  const normalized = complexes.map((item, idx) => {
    const complexName = String(item?.complex_name || `complex_${idx + 1}`).trim()
    if (!VALID_COMPLEX_NAME_RE.test(complexName)) {
      throw new Error(`Invalid complex_name "${complexName}". Use only alphanumeric characters, ".", "_", or "-".`)
    }
    const proteinPath = String(item?.protein_path || '').trim()
    const proteinSequence = String(item?.protein_sequence || '').replace(/\s+/g, '').toUpperCase()
    const ligandDescription = String(item?.ligand_description || item?.smiles || '').trim()
    if (!proteinPath && !proteinSequence) {
      throw new Error(`Complex "${complexName}" must provide either protein_path (.pdb) or protein_sequence.`)
    }
    if (!ligandDescription) {
      throw new Error(`Complex "${complexName}" must provide ligand_description (SMILES or .sdf/.mol2 path).`)
    }
    return { complexName, proteinPath, ligandDescription, proteinSequence }
  })

  const lines = ['complex_name,protein_path,ligand_description,protein_sequence']
  for (const row of normalized) {
    lines.push([
      csvCell(row.complexName),
      csvCell(row.proteinPath),
      csvCell(row.ligandDescription),
      csvCell(row.proteinSequence),
    ].join(','))
  }
  const csvText = `${lines.join('\n')}\n`

  const samplesPerComplex = Number.isInteger(params.samples_per_complex) ? params.samples_per_complex : 10
  const inferenceSteps = Number.isInteger(params.inference_steps) ? params.inference_steps : 20
  const cliArgs = [
    '-m', 'inference',
    '--protein_ligand_csv', 'diffdock-inputs.csv',
    '--out_dir', './diffdock_out',
    '--samples_per_complex', String(samplesPerComplex),
    '--inference_steps', String(inferenceSteps),
  ]

  return {
    task: 'build_diffdock_csv',
    engine: 'builtin-diffdock-spec',
    complexCount: normalized.length,
    complexes: normalized,
    csvText,
    cliRecipe: {
      command: 'python3',
      args: cliArgs,
    },
  }
}

function classifyDiffdockConfidence(score) {
  // DiffDock official calibration: > 0 high confidence, -1.5 to 0 moderate, < -1.5 low
  if (score > 0) return 'high'
  if (score >= -1.5) return 'moderate'
  return 'low'
}

async function resolvePoseEntries(inputPath, params, signal) {
  const entries = []
  if (Array.isArray(params.poses)) {
    for (const p of params.poses) {
      if (typeof p?.confidence === 'number' && Number.isFinite(p.confidence)) {
        entries.push({
          rank: Number.isInteger(p.rank) ? p.rank : entries.length + 1,
          confidence: Number(p.confidence.toFixed(4)),
          filename: typeof p.filename === 'string' ? p.filename : `rank${entries.length + 1}.sdf`,
        })
      }
    }
  }
  const filenames = Array.isArray(params.pose_files) ? [...params.pose_files] : []
  if (inputPath) {
    const st = await stat(inputPath)
    if (st.isDirectory()) {
      const dirFiles = await readdir(inputPath)
      filenames.push(...dirFiles)
    } else if (st.isFile()) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') filenames.push(item)
          else if (typeof item?.confidence === 'number') {
            entries.push({
              rank: Number.isInteger(item.rank) ? item.rank : entries.length + 1,
              confidence: Number(item.confidence.toFixed(4)),
              filename: String(item.filename || `rank${entries.length + 1}.sdf`),
            })
          }
        }
      }
    }
  }
  for (const name of filenames) {
    const base = basename(String(name || '').trim())
    const m = POSE_FILENAME_RE.exec(base)
    if (m) {
      entries.push({
        rank: Number.parseInt(m[1], 10),
        confidence: Number(Number.parseFloat(m[2]).toFixed(4)),
        filename: base,
      })
    }
  }
  if (entries.length === 0) {
    throw new Error('No DiffDock poses found. Provide params.pose_files (e.g. "rank1_confidence0.35.sdf"), params.poses, or input_path.')
  }
  return entries
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported DiffDock Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_diffdock_csv') {
    result = buildDiffdockCsv(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const csvPath = join(outputDir, 'diffdock-inputs.csv')
      await writeFile(csvPath, result.csvText, 'utf8')
      artifacts.push({
        path: csvPath,
        sha256: sha256Text(result.csvText),
        bytes: Buffer.byteLength(result.csvText, 'utf8'),
      })
    }
  } else {
    const rawPoses = await resolvePoseEntries(inputPath, params, signal)
    const sorted = [...rawPoses]
      .sort((a, b) => b.confidence - a.confidence || a.rank - b.rank)
      .map((p, idx) => ({
        ...p,
        sortedRank: idx + 1,
        confidenceTier: classifyDiffdockConfidence(p.confidence),
      }))
    const topK = Number.isInteger(params.top_k) && params.top_k >= 1 ? params.top_k : 5
    const topPoses = sorted.slice(0, topK)
    const tierCounts = { high: 0, moderate: 0, low: 0 }
    for (const p of sorted) tierCounts[p.confidenceTier] += 1

    result = {
      task: 'parse_poses',
      engine: 'builtin-diffdock-parser',
      totalPoses: sorted.length,
      topK: topPoses.length,
      bestPose: sorted[0],
      tierCounts,
      topPoses,
    }
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const summaryPath = join(outputDir, 'diffdock-poses-summary.json')
      const text = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(summaryPath, text, 'utf8')
      artifacts.push({
        path: summaryPath,
        sha256: sha256Text(text),
        bytes: Buffer.byteLength(text, 'utf8'),
      })
    }
  }

  return {
    status: 'executed',
    remoteResult: {
      ...result,
      artifacts,
    },
    planSteps: [`Executed DiffDock Tier A task "${task}"`],
    notes: `DiffDock Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
