/**
 * Tier A executable engine for ProteinMPNN (@sci-workbench/dsh-ai4s-proteinmpnn).
 * Supports fixed-backbone design specification generation (JSONL constraints + CLI)
 * and designed FASTA score/sequence-recovery ranking with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_design_spec',
  'parse_fasta_designs',
])

const VALID_CHAIN_RE = /^[A-Za-z0-9]{1,4}$/
const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWYX]+$/

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildDesignSpec(params) {
  const pdbPath = String(params.pdb_path || 'target.pdb').trim()
  if (!pdbPath || /[\r\n]/.test(pdbPath)) {
    throw new Error('Provide a valid params.pdb_path (e.g. "1crn.pdb").')
  }
  const targetName = basename(pdbPath).replace(/\.(?:pdb|cif)$/i, '') || 'target'

  const chainsToDesign = Array.isArray(params.chains_to_design) && params.chains_to_design.length > 0
    ? params.chains_to_design.map(c => String(c).trim())
    : ['A']
  for (const ch of chainsToDesign) {
    if (!VALID_CHAIN_RE.test(ch)) {
      throw new Error(`Invalid chain identifier "${ch}" in chains_to_design.`)
    }
  }

  const fixedPositions = {}
  if (params.fixed_positions && typeof params.fixed_positions === 'object' && !Array.isArray(params.fixed_positions)) {
    for (const [ch, posList] of Object.entries(params.fixed_positions)) {
      if (!VALID_CHAIN_RE.test(ch)) throw new Error(`Invalid chain identifier "${ch}" in fixed_positions.`)
      if (!Array.isArray(posList) || posList.some(p => !Number.isInteger(p) || p < 1)) {
        throw new Error(`fixed_positions["${ch}"] must be an array of positive integers (1-indexed residue numbers).`)
      }
      fixedPositions[ch] = [...new Set(posList)].sort((a, b) => a - b)
    }
  }

  const samplingTemp = Number.isFinite(params.sampling_temp) ? params.sampling_temp : 0.1
  if (samplingTemp <= 0 || samplingTemp > 2.0) {
    throw new Error('params.sampling_temp must be in (0, 2.0] (typical: 0.1 - 0.3).')
  }
  const numSeqPerTarget = Number.isInteger(params.num_seq_per_target) ? params.num_seq_per_target : 8
  if (numSeqPerTarget < 1 || numSeqPerTarget > 500) {
    throw new Error('params.num_seq_per_target must be an integer between 1 and 500.')
  }
  const omitAas = String(params.omit_AAs || params.omit_aas || 'X').replace(/\s+/g, '').toUpperCase()
  if (omitAas && !VALID_AA_RE.test(omitAas)) {
    throw new Error(`Invalid params.omit_AAs "${omitAas}".`)
  }
  const seed = Number.isInteger(params.seed) ? params.seed : 37
  const caOnly = params.ca_only === true

  const assignedChainsJsonl = `${JSON.stringify({ [targetName]: [chainsToDesign, []] })}\n`
  const fixedPositionsJsonl = Object.keys(fixedPositions).length > 0
    ? `${JSON.stringify({ [targetName]: fixedPositions })}\n`
    : null

  const cliArgs = [
    'protein_mpnn_run.py',
    '--pdb_path', pdbPath,
    '--pdb_path_chains', chainsToDesign.join(' '),
    '--out_folder', './proteinmpnn_out',
    '--num_seq_per_target', String(numSeqPerTarget),
    '--sampling_temp', String(samplingTemp),
    '--seed', String(seed),
    '--omit_AAs', omitAas || 'X',
  ]
  if (fixedPositionsJsonl) cliArgs.push('--fixed_positions_jsonl', 'fixed_positions.jsonl')
  if (caOnly) cliArgs.push('--ca_only')

  return {
    task: 'build_design_spec',
    engine: 'builtin-proteinmpnn-spec',
    targetName,
    pdbPath,
    chainsToDesign,
    fixedPositions,
    samplingTemp,
    numSeqPerTarget,
    omitAas,
    seed,
    caOnly,
    assignedChainsJsonl,
    fixedPositionsJsonl,
    cliRecipe: {
      command: 'python3',
      args: cliArgs,
    },
  }
}

function parseProteinMpnnFasta(fastaText, topK = 10) {
  const lines = String(fastaText ?? '').split(/\r?\n/)
  const records = []
  let currentHeader = null
  let seqParts = []

  const flush = () => {
    if (!currentHeader) return
    const sequence = seqParts.join('').replace(/\s+/g, '').toUpperCase()
    const numMatch = (key) => {
      const m = new RegExp(`(?:^|,\\s*)${key}=([-+]?\\d+(?:\\.\\d+)?)`).exec(currentHeader)
      return m ? Number(Number.parseFloat(m[1]).toFixed(4)) : null
    }
    const sampleMatch = /(?:^|,\s*)sample=(\d+)/.exec(currentHeader)
    const isNative = sampleMatch === null
    const cleanSeq = sequence.replace(/\//g, '')
    const cysCount = (cleanSeq.match(/C/g) || []).length
    records.push({
      header: currentHeader,
      isNative,
      sample: sampleMatch ? Number.parseInt(sampleMatch[1], 10) : 0,
      score: numMatch('score'),
      globalScore: numMatch('global_score'),
      temperature: numMatch('T'),
      seqRecovery: numMatch('seq_recovery'),
      length: cleanSeq.length,
      cysCount,
      sequence,
    })
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('>')) {
      flush()
      currentHeader = trimmed.slice(1).trim()
      seqParts = []
    } else {
      seqParts.push(trimmed)
    }
  }
  flush()

  if (records.length === 0) {
    throw new Error('No FASTA records found in ProteinMPNN output.')
  }

  const native = records.find(r => r.isNative) || null
  const designs = records.filter(r => !r.isNative)
  const ranked = [...designs].sort((a, b) => {
    const sa = a.score ?? Infinity
    const sb = b.score ?? Infinity
    return sa - sb
  })

  const validRec = ranked.map(r => r.seqRecovery).filter(v => typeof v === 'number')
  const meanSeqRecovery = validRec.length > 0
    ? Number((validRec.reduce((acc, v) => acc + v, 0) / validRec.length).toFixed(4))
    : null

  return {
    task: 'parse_fasta_designs',
    engine: 'builtin-proteinmpnn-parser',
    nativeSequence: native,
    designCount: ranked.length,
    meanSeqRecovery,
    bestDesign: ranked[0] || null,
    topDesigns: ranked.slice(0, topK),
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported ProteinMPNN Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_design_spec') {
    result = buildDesignSpec(params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const assignedPath = join(outputDir, 'assigned_chains.jsonl')
      await writeFile(assignedPath, result.assignedChainsJsonl, 'utf8')
      artifacts.push({
        path: assignedPath,
        sha256: sha256Text(result.assignedChainsJsonl),
        bytes: Buffer.byteLength(result.assignedChainsJsonl, 'utf8'),
      })
      if (result.fixedPositionsJsonl) {
        const fixedPath = join(outputDir, 'fixed_positions.jsonl')
        await writeFile(fixedPath, result.fixedPositionsJsonl, 'utf8')
        artifacts.push({
          path: fixedPath,
          sha256: sha256Text(result.fixedPositionsJsonl),
          bytes: Buffer.byteLength(result.fixedPositionsJsonl, 'utf8'),
        })
      }
    }
  } else {
    const fastaText = typeof params.fasta === 'string' && params.fasta.trim()
      ? params.fasta
      : inputPath
        ? await readFile(inputPath, { encoding: 'utf8', signal })
        : null
    if (!fastaText) {
      throw new Error('Provide ProteinMPNN FASTA via input_path or params.fasta.')
    }
    const topK = Number.isInteger(params.top_k) && params.top_k >= 1 ? params.top_k : 10
    result = parseProteinMpnnFasta(fastaText, topK)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const summaryPath = join(outputDir, 'proteinmpnn-designs-summary.json')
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
    planSteps: [`Executed ProteinMPNN Tier A task "${task}"`],
    notes: `ProteinMPNN Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
