/**
 * Tier A executable engine for DeepChem (@sci-workbench/dsh-ai4s-deepchem).
 * Supports deterministic hashed substructure featurization and leak-free
 * scaffold-grouped train/valid/test dataset splitting with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'featurize_smiles',
  'scaffold_split',
])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function hashTokenToBit(token, nBits) {
  const digest = createHash('sha256').update(token, 'utf8').digest()
  return digest.readUInt32BE(0) % nBits
}

function extractScaffoldKey(smiles) {
  // Deterministic ring/aromatic core approximation for grouping structurally related series
  const ringMatches = smiles.match(/[a-zA-Z]\d[^()\s]*\d/g)
  if (ringMatches && ringMatches.length > 0) {
    return ringMatches.map(r => r.replace(/\[[^\]]*\]/g, 'X')).sort().join('|')
  }
  // Acyclic fallback: carbon/heteroatom backbone without stereochemistry
  return `acyclic:${smiles.replace(/[@/\\()=+-]/g, '').slice(0, 12)}`
}

function featurizeOne(smiles, nBits) {
  const bits = new Array(nBits).fill(0)
  const clean = String(smiles).trim()
  // Extract 1-gram, 2-gram, and 3-gram chemical tokens
  const tokens = clean.match(/Cl|Br|\[[^\]]+\]|[A-Za-z]|[=#()0-9]/g) || []
  for (let i = 0; i < tokens.length; i += 1) {
    bits[hashTokenToBit(`1:${tokens[i]}`, nBits)] = 1
    if (i + 1 < tokens.length) bits[hashTokenToBit(`2:${tokens[i]}${tokens[i + 1]}`, nBits)] = 1
    if (i + 2 < tokens.length) bits[hashTokenToBit(`3:${tokens[i]}${tokens[i + 1]}${tokens[i + 2]}`, nBits)] = 1
  }
  const onBits = bits.reduce((a, b) => a + b, 0)
  const ringClosures = (clean.match(/[0-9]/g) || []).length / 2
  const heteroAtoms = (clean.match(/N|O|S|P|F|Cl|Br|I|n|o|s/g) || []).length
  return {
    smiles: clean,
    scaffoldKey: extractScaffoldKey(clean),
    onBitCount: onBits,
    density: Number((onBits / nBits).toFixed(4)),
    ringCountEst: Math.floor(ringClosures),
    heteroAtomCount: heteroAtoms,
    fingerprint: bits,
  }
}

function runScaffoldSplit(records, params) {
  const fracTrain = Number.isFinite(params.frac_train) ? params.frac_train : 0.8
  const fracValid = Number.isFinite(params.frac_valid) ? params.frac_valid : 0.1
  const fracTest = Number.isFinite(params.frac_test) ? params.frac_test : Number((1 - fracTrain - fracValid).toFixed(4))
  if (Math.abs(fracTrain + fracValid + fracTest - 1) > 1e-3 || fracTrain <= 0 || fracValid < 0 || fracTest < 0) {
    throw new Error('frac_train + frac_valid + frac_test must equal 1.0.')
  }

  const groups = new Map()
  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i]
    const smi = typeof rec === 'string' ? rec.trim() : String(rec?.smiles ?? '').trim()
    if (!smi) throw new Error(`Missing SMILES at record index ${i}.`)
    const key = extractScaffoldKey(smi)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ index: i, smiles: smi, id: rec?.id ?? `mol_${i + 1}`, scaffoldKey: key })
  }

  // DeepChem scaffold splitter orders scaffold sets largest-first for deterministic assignment
  const sortedSets = [...groups.values()].sort((a, b) => b.length - a.length || a[0].scaffoldKey.localeCompare(b[0].scaffoldKey))
  const n = records.length
  const trainCutoff = fracTrain * n
  const validCutoff = (fracTrain + fracValid) * n

  const train = []
  const valid = []
  const test = []
  for (const set of sortedSets) {
    if (train.length + set.length <= trainCutoff || train.length === 0) {
      train.push(...set)
    } else if (train.length + valid.length + set.length <= validCutoff) {
      valid.push(...set)
    } else {
      test.push(...set)
    }
  }

  return {
    task: 'scaffold_split',
    engine: 'builtin-deepchem-scaffold-splitter',
    totalMolecules: n,
    uniqueScaffolds: groups.size,
    requestedFractions: { train: fracTrain, valid: fracValid, test: fracTest },
    counts: { train: train.length, valid: valid.length, test: test.length },
    splits: {
      train: train.map(m => m.id),
      valid: valid.map(m => m.id),
      test: test.map(m => m.id),
    },
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported DeepChem Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  let smilesList = Array.isArray(params.smiles) ? params.smiles : null
  if (!smilesList && inputPath) {
    const raw = await readFile(inputPath, { encoding: 'utf8', signal })
    const lines = raw.trim().split(/\r?\n/).filter(Boolean)
    smilesList = lines.slice(1).map((l, i) => ({ id: `mol_${i + 1}`, smiles: l.split(/[,\t]/)[0].trim() }))
  }
  if (!smilesList || smilesList.length === 0) {
    throw new Error('Provide params.smiles array or input_path CSV.')
  }

  const artifacts = []
  let result

  if (task === 'featurize_smiles') {
    const nBits = Number.isInteger(params.n_bits) && params.n_bits >= 16 && params.n_bits <= 2048 ? params.n_bits : 64
    const features = smilesList.map(item => featurizeOne(typeof item === 'string' ? item : item.smiles, nBits))
    result = {
      task: 'featurize_smiles',
      engine: 'builtin-deepchem-fp',
      nBits,
      moleculeCount: features.length,
      features,
    }
  } else {
    result = runScaffoldSplit(smilesList, params)
  }

  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `deepchem-${task}.json`)
    const text = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(outPath, text, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256Text(text), bytes: Buffer.byteLength(text, 'utf8') })
  }

  return {
    status: 'executed',
    remoteResult: { ...result, artifacts },
    planSteps: [`Executed DeepChem Tier A task "${task}"`],
    notes: `DeepChem Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
