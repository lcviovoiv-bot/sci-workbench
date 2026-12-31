/**
 * Tier A executable engine for Runcell Science (@sci-workbench/dsh-runcell-science).
 * Deterministic artifact of the workspace worktree diff: compares two
 * {path, sha256, bytes} manifests produced by interactive notebook and
 * scientific artifacts and reports added, removed, changed and unchanged.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['artifact_manifest_diff'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function normalizeManifest(raw, label) {
  if (Array.isArray(raw)) {
    const byPath = new Map()
    for (const item of raw) {
      if (!item || typeof item.path !== 'string' || !item.path) continue
      if (typeof item.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(item.sha256)) continue
      byPath.set(item.path, { path: item.path, sha256: item.sha256.toLowerCase(), bytes: Number.isFinite(Number(item.bytes)) ? Number(item.bytes) : 0 })
    }
    return byPath
  }
  if (raw && typeof raw === 'object') {
    const byPath = new Map()
    for (const [path, value] of Object.entries(raw)) {
      if (typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value)) byPath.set(path, { path, sha256: value.toLowerCase(), bytes: 0 })
    }
    return byPath
  }
  throw new Error(`${label} must be a manifest array or {path: sha256} object`)
}

async function loadInputs(inputPath, params) {
  if (inputPath) {
    const parsed = JSON.parse(await readFile(inputPath, 'utf8'))
    return { previous: parsed.previous, current: parsed.current }
  }
  return { previous: params.previous, current: params.current }
}

async function artifactManifestDiff({ inputPath, outputDir, params = {} }) {
  const { previous, current } = await loadInputs(inputPath, params)
  const before = normalizeManifest(previous, 'previous')
  const after = normalizeManifest(current, 'current')
  const added = []
  const removed = []
  const changed = []
  const unchanged = []
  for (const [path, artifact] of after) {
    const old = before.get(path)
    if (!old) added.push(path)
    else if (old.sha256 !== artifact.sha256) changed.push({ path, previous: old.sha256, current: artifact.sha256 })
    else unchanged.push(path)
  }
  for (const path of before.keys()) if (!after.has(path)) removed.push(path)

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'runcell',
    pipName: 'runcell',
    condaName: 'runcell',
  })

  const summary = {
    task: 'artifact_manifest_diff',
    previousCount: before.size,
    currentCount: after.size,
    added,
    removed,
    changed,
    unchanged,
    dirty: added.length > 0 || removed.length > 0 || changed.length > 0,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'runcell_science_artifact_diff.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'artifact_manifest_diff',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Runcell worktree diff: +${added.length} -${removed.length} ~${changed.length} (unchanged ${unchanged.length}). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'artifact_manifest_diff') return artifactManifestDiff(ctx)
  throw new Error(`Unsupported Runcell Science Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
