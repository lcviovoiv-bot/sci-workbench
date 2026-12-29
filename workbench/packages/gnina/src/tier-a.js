/**
 * Tier A executable engine for GNINA (@sci-workbench/dsh-gnina).
 * Supports reproducible CNN-scored molecular docking CLI specs and pose ranking/affinity parsing.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_gnina_spec',
  'parse_docking_poses',
])

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function safeToken(val, name, maxLen = 200) {
  const s = String(val ?? '').trim()
  if (!s || s.length > maxLen || /[\r\n\0;|&`$<>]/.test(s)) {
    throw new Error(`${name} contains disallowed characters or is empty`)
  }
  return s
}

function assertFinite(val, name) {
  const n = Number(val)
  if (!Number.isFinite(n)) throw new Error(`${name} must be a finite number`)
  return n
}

async function buildGninaSpec({ outputDir, params = {} }) {
  const receptor = safeToken(params.receptor ?? 'receptor.pdb', 'receptor')
  const ligand = safeToken(params.ligand ?? 'ligand.sdf', 'ligand')
  const autoboxLigand = params.autobox_ligand ? safeToken(params.autobox_ligand, 'autobox_ligand') : null
  const outSdf = safeToken(params.out_sdf ?? 'docked_poses.sdf', 'out_sdf')
  const exhaustiveness = Math.min(64, Math.max(1, Math.trunc(assertFinite(params.exhaustiveness ?? 8, 'exhaustiveness'))))
  const numModes = Math.min(50, Math.max(1, Math.trunc(assertFinite(params.num_modes ?? 9, 'num_modes'))))
  const cnnScoring = String(params.cnn_scoring ?? 'rescore').toLowerCase()
  if (!['none', 'rescore', 'refinement', 'metrorescore', 'metrorefine', 'all'].includes(cnnScoring)) {
    throw new Error('cnn_scoring must be one of none, rescore, refinement, metrorescore, metrorefine, all')
  }
  const seed = Math.trunc(assertFinite(params.seed ?? 42, 'seed'))

  const args = [
    '-r', receptor,
    '-l', ligand,
    '-o', outSdf,
    '--exhaustiveness', String(exhaustiveness),
    '--num_modes', String(numModes),
    '--cnn_scoring', cnnScoring,
    '--seed', String(seed),
  ]

  if (autoboxLigand) {
    const autoboxAdd = assertFinite(params.autobox_add ?? 4.0, 'autobox_add')
    args.push('--autobox_ligand', autoboxLigand, '--autobox_add', String(autoboxAdd))
  } else {
    const cx = assertFinite(params.center_x ?? 0, 'center_x')
    const cy = assertFinite(params.center_y ?? 0, 'center_y')
    const cz = assertFinite(params.center_z ?? 0, 'center_z')
    const sx = assertFinite(params.size_x ?? 20, 'size_x')
    const sy = assertFinite(params.size_y ?? 20, 'size_y')
    const sz = assertFinite(params.size_z ?? 20, 'size_z')
    args.push(
      '--center_x', String(cx), '--center_y', String(cy), '--center_z', String(cz),
      '--size_x', String(sx), '--size_y', String(sy), '--size_z', String(sz),
    )
  }

  const spec = {
    binary: 'gnina',
    args,
    commandPreview: `gnina ${args.join(' ')}`,
    receptor,
    ligand,
    outSdf,
    cnnScoring,
    exhaustiveness,
    numModes,
    seed,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const specPath = join(outputDir, 'gnina_spec.json')
    const jsonText = JSON.stringify(spec, null, 2) + '\n'
    await writeFile(specPath, jsonText, 'utf8')
    artifacts.push({ path: specPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'build_gnina_spec',
    spec,
    artifacts,
    notes: `Generated GNINA docking spec (cnn_scoring=${cnnScoring}, exhaustiveness=${exhaustiveness}, num_modes=${numModes}).`,
  }
}

function parseGninaTable(logText) {
  const poses = []
  const lines = logText.split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    const m = line.match(/^(\d+)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/)
    if (m) {
      poses.push({
        mode: Number(m[1]),
        vinaAffinityKcalMol: Number(m[2]),
        intramolKcalMol: Number(m[3]),
        cnnPoseScore: Number(m[4]),
        cnnAffinityPk: Number(m[5]),
      })
    }
  }
  return poses
}

async function parseDockingPoses({ inputPath, outputDir, params = {} }) {
  let poses
  if (Array.isArray(params.poses) && params.poses.length > 0) {
    poses = params.poses.map((p, i) => ({
      mode: Number(p.mode ?? i + 1),
      vinaAffinityKcalMol: assertFinite(p.vina_affinity ?? p.vinaAffinityKcalMol, 'vina_affinity'),
      intramolKcalMol: p.intramol != null ? assertFinite(p.intramol, 'intramol') : 0,
      cnnPoseScore: assertFinite(p.cnn_pose_score ?? p.cnnPoseScore, 'cnn_pose_score'),
      cnnAffinityPk: assertFinite(p.cnn_affinity ?? p.cnnAffinityPk, 'cnn_affinity'),
    }))
  } else {
    const text = typeof params.log_text === 'string' && params.log_text.trim()
      ? params.log_text
      : inputPath
        ? await readFile(inputPath, 'utf8')
        : ''
    if (!text.trim()) throw new Error('parse_docking_poses requires params.poses, params.log_text, or input_path')
    poses = parseGninaTable(text)
  }

  if (poses.length === 0) {
    throw new Error('No GNINA docking pose rows found')
  }

  const minCnnScore = Number(params.min_cnn_pose_score ?? 0.5)
  const ranked = [...poses]
    .map((p) => ({
      ...p,
      estCnnKdNm: Number(Math.pow(10, 9 - p.cnnAffinityPk).toFixed(2)),
      passesCnnFilter: p.cnnPoseScore >= minCnnScore,
    }))
    .sort((a, b) => (b.cnnPoseScore - a.cnnPoseScore) || (a.vinaAffinityKcalMol - b.vinaAffinityKcalMol))

  const passing = ranked.filter((p) => p.passesCnnFilter)
  const best = ranked[0]

  const summary = {
    totalPoses: ranked.length,
    passingPoses: passing.length,
    minCnnPoseScore: minCnnScore,
    bestPose: best,
    rankedPoses: ranked,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'gnina_pose_ranking.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'parse_docking_poses',
    summary,
    artifacts,
    notes: `Ranked ${ranked.length} GNINA poses (${passing.length} with CNNscore >= ${minCnnScore}); best mode=${best.mode} (CNNscore=${best.cnnPoseScore}, Vina=${best.vinaAffinityKcalMol} kcal/mol).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'build_gnina_spec') return buildGninaSpec(ctx)
  if (task === 'parse_docking_poses') return parseDockingPoses(ctx)
  throw new Error(`Unsupported GNINA Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
