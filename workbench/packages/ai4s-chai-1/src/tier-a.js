/**
 * Tier A executable engine for Chai-1 (@sci-workbench/dsh-ai4s-chai-1).
 * Supports typed multimodal FASTA generation (protein/ligand/dna/rna/glycan),
 * chai-lab CLI spec assembly, and model score ranking with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_chai_fasta',
  'parse_scores',
])

const VALID_ENTITY_TYPES = new Set(['protein', 'ligand', 'dna', 'rna', 'glycan'])
const VALID_NAME_RE = /^[A-Za-z0-9._-]+$/
const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWYX]+$/
const VALID_DNA_RE = /^[ACGTRYKMSWBDHVN]+$/
const VALID_RNA_RE = /^[ACGURYKMSWBDHVN]+$/

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildChaiFasta(params) {
  const jobName = String(params.job_name || 'chai1_complex').trim()
  if (!VALID_NAME_RE.test(jobName)) {
    throw new Error(`Invalid job_name "${jobName}". Use only alphanumeric characters, ".", "_", or "-".`)
  }

  const entities = Array.isArray(params.entities) ? params.entities : []
  if (entities.length === 0) {
    throw new Error('Provide non-empty params.entities array: [{ type: "protein"|"ligand"|"dna"|"rna"|"glycan", name, value }].')
  }

  const fastaBlocks = []
  const countsByType = { protein: 0, ligand: 0, dna: 0, rna: 0, glycan: 0 }

  for (let i = 0; i < entities.length; i += 1) {
    const ent = entities[i] || {}
    const type = String(ent.type || '').trim().toLowerCase()
    if (!VALID_ENTITY_TYPES.has(type)) {
      throw new Error(`Unsupported entity type "${ent.type}" at index ${i}. Allowed: ${[...VALID_ENTITY_TYPES].join(', ')}`)
    }
    const name = String(ent.name || `${type}_${i + 1}`).trim()
    if (!VALID_NAME_RE.test(name)) {
      throw new Error(`Invalid entity name "${name}".`)
    }
    let value = String(ent.value ?? ent.sequence ?? ent.smiles ?? '').trim()
    if (!value || /[\r\n]/.test(value)) {
      throw new Error(`Entity "${name}" must provide a non-empty single-line value.`)
    }
    if (type === 'protein') {
      value = value.replace(/\s+/g, '').toUpperCase()
      if (!VALID_AA_RE.test(value)) throw new Error(`Invalid protein sequence for entity "${name}".`)
    } else if (type === 'dna') {
      value = value.replace(/\s+/g, '').toUpperCase()
      if (!VALID_DNA_RE.test(value)) throw new Error(`Invalid DNA sequence for entity "${name}".`)
    } else if (type === 'rna') {
      value = value.replace(/\s+/g, '').toUpperCase()
      if (!VALID_RNA_RE.test(value)) throw new Error(`Invalid RNA sequence for entity "${name}".`)
    }
    countsByType[type] += 1
    fastaBlocks.push(`>${type}|name=${name}\n${value}`)
  }

  const fastaText = `${fastaBlocks.join('\n')}\n`
  const numTrunkRecycles = Number.isInteger(params.num_trunk_recycles) ? params.num_trunk_recycles : 3
  const numDiffnTimesteps = Number.isInteger(params.num_diffn_timesteps) ? params.num_diffn_timesteps : 200
  const useEsm = params.use_esm_embeddings !== false
  const useMsaServer = params.use_msa_server === true

  const cliArgs = [
    'fold',
    `${jobName}.fasta`,
    './chai1_out',
    '--num-trunk-recycles', String(numTrunkRecycles),
    '--num-diffn-timesteps', String(numDiffnTimesteps),
  ]
  if (!useEsm) cliArgs.push('--no-use-esm-embeddings')
  if (useMsaServer) cliArgs.push('--use-msa-server')

  return {
    task: 'build_chai_fasta',
    engine: 'builtin-chai1-spec',
    jobName,
    entityCount: entities.length,
    countsByType,
    fastaText,
    cliRecipe: {
      command: 'chai-lab',
      args: cliArgs,
    },
  }
}

function parseScores(models) {
  const list = Array.isArray(models) ? models : (models && typeof models === 'object' ? [models] : [])
  if (list.length === 0) {
    throw new Error('Provide Chai-1 score object or array via input_path or params.models.')
  }

  const normalized = list.map((m, idx) => {
    const ptm = typeof m.ptm === 'number' && Number.isFinite(m.ptm) ? Number(m.ptm.toFixed(4)) : null
    const iptm = typeof m.iptm === 'number' && Number.isFinite(m.iptm) ? Number(m.iptm.toFixed(4)) : null
    const aggregateScore = typeof m.aggregate_score === 'number' && Number.isFinite(m.aggregate_score)
      ? Number(m.aggregate_score.toFixed(4))
      : (iptm !== null && ptm !== null ? Number((0.8 * iptm + 0.2 * ptm).toFixed(4)) : ptm)
    const hasClashes = Boolean(m.has_inter_chain_clashes)
    let qualityTier = 'unknown'
    if (aggregateScore !== null) {
      qualityTier = (aggregateScore >= 0.8 && !hasClashes)
        ? 'high'
        : aggregateScore >= 0.6
          ? 'medium'
          : 'low'
    }
    return {
      modelIndex: Number.isInteger(m.model_idx) ? m.model_idx : idx,
      aggregateScore,
      ptm,
      iptm,
      hasInterChainClashes: hasClashes,
      qualityTier,
    }
  })

  const ranked = [...normalized].sort((a, b) => {
    if (a.hasInterChainClashes !== b.hasInterChainClashes) return a.hasInterChainClashes ? 1 : -1
    return (b.aggregateScore ?? -Infinity) - (a.aggregateScore ?? -Infinity)
  })

  return {
    task: 'parse_scores',
    engine: 'builtin-chai1-parser',
    modelCount: ranked.length,
    clashFreeCount: ranked.filter(r => !r.hasInterChainClashes).length,
    bestModel: ranked[0],
    rankedModels: ranked,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Chai-1 Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_chai_fasta') {
    result = buildChaiFasta(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const fastaPath = join(outputDir, `${result.jobName}.fasta`)
      await writeFile(fastaPath, result.fastaText, 'utf8')
      artifacts.push({
        path: fastaPath,
        sha256: sha256Text(result.fastaText),
        bytes: Buffer.byteLength(result.fastaText, 'utf8'),
      })
    }
  } else {
    let models = params.models || params.scores
    if (!models && inputPath) {
      const raw = await readFile(inputPath, { encoding: 'utf8', signal })
      models = JSON.parse(raw)
    }
    result = parseScores(models)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const summaryPath = join(outputDir, 'chai1-scores-summary.json')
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
    planSteps: [`Executed Chai-1 Tier A task "${task}"`],
    notes: `Chai-1 Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
