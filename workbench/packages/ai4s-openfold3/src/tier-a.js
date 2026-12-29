/**
 * Tier A executable engine for OpenFold3 (@sci-workbench/dsh-ai4s-openfold3).
 * Supports OpenFold3 query JSON generation and PDB/JSON confidence metric parsing
 * with SHA-256 provenance artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_openfold3_query',
  'parse_structure_metrics',
])

const VALID_JOB_RE = /^[A-Za-z0-9._-]+$/
const VALID_CHAIN_TYPES = new Set(['protein', 'rna', 'dna', 'ligand'])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildOpenfold3Query(params) {
  const jobName = String(params.job_name || 'openfold3_job').trim()
  if (!VALID_JOB_RE.test(jobName)) {
    throw new Error(`Invalid job_name "${jobName}". Use only alphanumeric characters, ".", "_", or "-".`)
  }
  const chains = Array.isArray(params.chains) ? params.chains : []
  if (chains.length === 0) {
    throw new Error('Provide non-empty params.chains array: [{ molecule_type, chain_ids, sequence|smiles }].')
  }

  const normalizedChains = chains.map((c, idx) => {
    const moleculeType = String(c?.molecule_type || 'protein').trim().toLowerCase()
    if (!VALID_CHAIN_TYPES.has(moleculeType)) {
      throw new Error(`Unsupported molecule_type "${c?.molecule_type}" at chain index ${idx}.`)
    }
    const chainIds = Array.isArray(c?.chain_ids) && c.chain_ids.length > 0
      ? c.chain_ids.map(id => String(id).trim())
      : [String.fromCharCode(65 + idx)]
    if (moleculeType === 'ligand') {
      const smiles = String(c?.smiles || '').trim()
      if (!smiles) throw new Error(`Ligand chain ${chainIds.join(',')} requires "smiles".`)
      return { molecule_type: 'ligand', chain_ids: chainIds, smiles }
    }
    const sequence = String(c?.sequence || '').replace(/\s+/g, '').toUpperCase()
    if (!sequence) throw new Error(`${moleculeType} chain ${chainIds.join(',')} requires "sequence".`)
    return { molecule_type: moleculeType, chain_ids: chainIds, sequence }
  })

  const querySpec = {
    queries: {
      [jobName]: {
        chains: normalizedChains,
      },
    },
  }

  const numDiffusionSamples = Number.isInteger(params.num_diffusion_samples) ? params.num_diffusion_samples : 5
  const cliArgs = [
    'predict',
    '--query_json', `${jobName}-query.json`,
    '--output_dir', './openfold3_out',
    '--num_diffusion_samples', String(numDiffusionSamples),
  ]

  return {
    task: 'build_openfold3_query',
    engine: 'builtin-openfold3-spec',
    jobName,
    chainCount: normalizedChains.length,
    querySpec,
    cliRecipe: {
      command: 'run_openfold',
      args: cliArgs,
    },
  }
}

function parsePdbPlddtFromText(pdbText) {
  const lines = String(pdbText ?? '').split(/\r?\n/)
  const vals = []
  const chains = new Set()
  for (const line of lines) {
    if (!line.startsWith('ATOM  ')) continue
    const atomName = line.slice(12, 16).trim()
    if (atomName !== 'CA' && atomName !== "C4'") continue
    const chainId = line.slice(21, 22).trim() || 'A'
    const bFactor = Number.parseFloat(line.slice(60, 66).trim())
    if (Number.isFinite(bFactor)) {
      vals.push(bFactor)
      chains.add(chainId)
    }
  }
  if (vals.length === 0) throw new Error('No CA/C4\' ATOM records with B-factor pLDDT found in PDB text.')
  const maxRaw = Math.max(...vals)
  const scaled = maxRaw <= 1.0 ? vals.map(v => v * 100) : vals
  const meanPlddt = Number((scaled.reduce((a, b) => a + b, 0) / scaled.length).toFixed(2))
  return {
    sourceFormat: 'pdb',
    residueCount: scaled.length,
    chains: [...chains],
    meanPlddt,
    minPlddt: Number(Math.min(...scaled).toFixed(2)),
    maxPlddt: Number(Math.max(...scaled).toFixed(2)),
    qualityTier: meanPlddt >= 85 ? 'high' : meanPlddt >= 70 ? 'medium' : 'low',
  }
}

function parseStructureMetrics(payload) {
  if (typeof payload === 'string') {
    const trimmed = payload.trim()
    if (trimmed.startsWith('{')) {
      return parseStructureMetrics(JSON.parse(trimmed))
    }
    return {
      task: 'parse_structure_metrics',
      engine: 'builtin-openfold3-parser',
      ...parsePdbPlddtFromText(trimmed),
    }
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('Provide OpenFold3 confidence JSON or PDB text via input_path or params.metrics/params.pdb_text.')
  }
  const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(4)) : null)
  const ptm = numOrNull(payload.ptm)
  const iptm = numOrNull(payload.iptm)
  const plddt = numOrNull(payload.avg_plddt ?? payload.plddt)
  const pde = numOrNull(payload.pde)
  const rankingScore = (iptm !== null && ptm !== null)
    ? Number((0.8 * iptm + 0.2 * ptm).toFixed(4))
    : ptm
  const qualityTier = rankingScore !== null
    ? (rankingScore >= 0.8 ? 'high' : rankingScore >= 0.6 ? 'medium' : 'low')
    : (plddt !== null ? (plddt >= 85 ? 'high' : plddt >= 70 ? 'medium' : 'low') : 'unknown')

  return {
    task: 'parse_structure_metrics',
    engine: 'builtin-openfold3-parser',
    sourceFormat: 'json',
    ptm,
    iptm,
    avgPlddt: plddt,
    pde,
    rankingScore,
    qualityTier,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported OpenFold3 Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_openfold3_query') {
    result = buildOpenfold3Query(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const qPath = join(outputDir, `${result.jobName}-query.json`)
      const text = `${JSON.stringify(result.querySpec, null, 2)}\n`
      await writeFile(qPath, text, 'utf8')
      artifacts.push({ path: qPath, sha256: sha256Text(text), bytes: Buffer.byteLength(text, 'utf8') })
    }
  } else {
    let payload = params.metrics ?? params.pdb_text ?? null
    if (payload === null && inputPath) {
      payload = await readFile(inputPath, { encoding: 'utf8', signal })
    }
    result = parseStructureMetrics(payload)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const sPath = join(outputDir, 'openfold3-metrics-summary.json')
      const text = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(sPath, text, 'utf8')
      artifacts.push({ path: sPath, sha256: sha256Text(text), bytes: Buffer.byteLength(text, 'utf8') })
    }
  }

  return {
    status: 'executed',
    remoteResult: { ...result, artifacts },
    planSteps: [`Executed OpenFold3 Tier A task "${task}"`],
    notes: `OpenFold3 Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
