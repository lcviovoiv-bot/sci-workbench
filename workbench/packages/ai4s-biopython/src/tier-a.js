/**
 * Tier A executable domain adapter for Biopython (@sci-workbench/dsh-ai4s-biopython).
 * Provides deterministic, zero-dependency FASTA sequence statistics, translation,
 * reverse-complement, and PDB structure summary, with SHA-256 output provenance.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'fasta_stats',
  'translate',
  'reverse_complement',
  'pdb_summary',
])

const CODON_TABLE_1 = {
  TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L',
  TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S',
  TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*',
  TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W',
  CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L',
  CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
  CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q',
  CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R',
  ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M',
  ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T',
  AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K',
  AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R',
  GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V',
  GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A',
  GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
  GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
}

const DNA_COMPLEMENT = {
  A: 'T', T: 'A', C: 'G', G: 'C', U: 'A',
  R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K',
  B: 'V', V: 'B', D: 'H', H: 'D', N: 'N',
  a: 't', t: 'a', c: 'g', g: 'c', u: 'a',
  r: 'y', y: 'r', s: 's', w: 'w', k: 'm', m: 'k',
  b: 'v', v: 'b', d: 'h', h: 'd', n: 'n',
}

const RNA_COMPLEMENT = { ...DNA_COMPLEMENT, A: 'U', a: 'u', T: 'A', t: 'a' }

const DNA_BASE_MW = { A: 313.21, T: 304.19, C: 289.18, G: 329.21, U: 306.17 }

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function parseFasta(rawText) {
  const text = String(rawText ?? '').trim()
  if (!text) return []
  const records = []
  let current = null
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith(';')) continue
    if (line.startsWith('>')) {
      if (current) records.push(current)
      const header = line.slice(1).trim()
      const spaceIdx = header.search(/\s/)
      const id = spaceIdx === -1 ? header : header.slice(0, spaceIdx)
      const description = spaceIdx === -1 ? '' : header.slice(spaceIdx + 1).trim()
      current = { id: id || `seq_${records.length + 1}`, description, sequence: '' }
    } else {
      if (!current) current = { id: 'seq_1', description: '', sequence: '' }
      current.sequence += line.replace(/\s+/g, '')
    }
  }
  if (current) records.push(current)
  return records
}

function computeN50(lengths) {
  if (lengths.length === 0) return 0
  const sorted = [...lengths].sort((a, b) => b - a)
  const half = sorted.reduce((acc, n) => acc + n, 0) / 2
  let running = 0
  for (const len of sorted) {
    running += len
    if (running >= half) return len
  }
  return sorted[sorted.length - 1]
}

function reverseComplementSeq(seq, isRna = false) {
  const table = isRna ? RNA_COMPLEMENT : DNA_COMPLEMENT
  let out = ''
  for (let i = seq.length - 1; i >= 0; i -= 1) {
    const ch = seq[i]
    out += table[ch] ?? 'N'
  }
  return out
}

function translateSeq(seq, { frame = 0, toStop = false, reverseComplement = false } = {}) {
  const clean = seq.toUpperCase().replace(/[^A-Z]/g, '')
  const working = reverseComplement ? reverseComplementSeq(clean, false) : clean
  const dna = working.replace(/U/g, 'T')
  const offset = Number.isInteger(frame) && frame >= 0 && frame <= 2 ? frame : 0
  let protein = ''
  let stopCount = 0
  for (let i = offset; i + 3 <= dna.length; i += 3) {
    const codon = dna.slice(i, i + 3)
    const aa = CODON_TABLE_1[codon] ?? 'X'
    if (aa === '*') {
      stopCount += 1
      if (toStop) break
    }
    protein += aa
  }
  const aaCounts = {}
  for (const ch of protein) {
    aaCounts[ch] = (aaCounts[ch] ?? 0) + 1
  }
  return { protein, length: protein.length, stopCount, frame: offset, aaCounts }
}

async function resolveSequenceRecords(inputPath, params, signal) {
  if (typeof params.fasta === 'string' && params.fasta.trim()) {
    return parseFasta(params.fasta)
  }
  if (typeof params.sequence === 'string' && params.sequence.trim()) {
    return [{ id: params.sequence_id || 'query_1', description: '', sequence: params.sequence.replace(/\s+/g, '') }]
  }
  if (inputPath) {
    const raw = await readFile(inputPath, { encoding: 'utf8', signal })
    return parseFasta(raw)
  }
  throw new Error('Provide input_path (FASTA file), params.fasta, or params.sequence')
}

function runFastaStats(records) {
  if (records.length === 0) throw new Error('No sequences found in FASTA input')
  const perSequence = records.map(rec => {
    const upper = rec.sequence.toUpperCase()
    const len = upper.length
    let a = 0; let t = 0; let u = 0; let g = 0; let c = 0; let n = 0; let other = 0
    let mw = 0
    for (const ch of upper) {
      if (ch === 'A') { a += 1; mw += DNA_BASE_MW.A }
      else if (ch === 'T') { t += 1; mw += DNA_BASE_MW.T }
      else if (ch === 'U') { u += 1; mw += DNA_BASE_MW.U }
      else if (ch === 'G') { g += 1; mw += DNA_BASE_MW.G }
      else if (ch === 'C') { c += 1; mw += DNA_BASE_MW.C }
      else if (ch === 'N') { n += 1; mw += 308.95 }
      else { other += 1 }
    }
    const gcPercent = len > 0 ? Number((((g + c) / len) * 100).toFixed(2)) : 0
    const atPercent = len > 0 ? Number((((a + t + u) / len) * 100).toFixed(2)) : 0
    return {
      id: rec.id,
      length: len,
      gcPercent,
      atPercent,
      counts: { A: a, T: t, U: u, G: g, C: c, N: n, other },
      estimatedSsMwDa: other === 0 && len > 0 ? Number((mw - 61.96).toFixed(2)) : null,
    }
  })
  const lengths = perSequence.map(s => s.length)
  const totalLength = lengths.reduce((acc, v) => acc + v, 0)
  const totalGc = perSequence.reduce((acc, s) => acc + s.counts.G + s.counts.C, 0)
  return {
    engine: 'builtin-biopython-seq',
    sequenceCount: perSequence.length,
    totalLength,
    minLength: Math.min(...lengths),
    maxLength: Math.max(...lengths),
    meanLength: Number((totalLength / perSequence.length).toFixed(2)),
    n50: computeN50(lengths),
    overallGcPercent: totalLength > 0 ? Number(((totalGc / totalLength) * 100).toFixed(2)) : 0,
    sequences: perSequence,
  }
}

function runPdbSummary(rawPdb) {
  const lines = String(rawPdb ?? '').split(/\r?\n/)
  let header = null
  const titleParts = []
  let resolutionAngstrom = null
  let atomCount = 0
  let hetatmCount = 0
  const chainResidues = new Map()
  let minX = Infinity; let minY = Infinity; let minZ = Infinity
  let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity

  for (const line of lines) {
    if (line.startsWith('HEADER')) {
      header = line.slice(10).trim()
    } else if (line.startsWith('TITLE')) {
      titleParts.push(line.slice(10).trim())
    } else if (line.startsWith('REMARK   2 RESOLUTION.')) {
      const m = /RESOLUTION\.\s+([0-9.]+)\s+ANGSTROMS/i.exec(line)
      if (m) resolutionAngstrom = Number(m[1])
    } else if (line.startsWith('ATOM  ') || line.startsWith('HETATM')) {
      const isAtom = line.startsWith('ATOM  ')
      if (isAtom) atomCount += 1
      else hetatmCount += 1
      const chain = (line.slice(21, 22).trim()) || '_'
      const resSeq = line.slice(22, 27).trim()
      if (isAtom) {
        if (!chainResidues.has(chain)) chainResidues.set(chain, new Set())
        chainResidues.get(chain).add(resSeq)
      }
      const x = Number(line.slice(30, 38).trim())
      const y = Number(line.slice(38, 46).trim())
      const z = Number(line.slice(46, 54).trim())
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
    }
  }
  if (atomCount === 0 && hetatmCount === 0) {
    throw new Error('No ATOM or HETATM records found in PDB input')
  }
  const chains = [...chainResidues.entries()].map(([chainId, resSet]) => ({
    chainId,
    residueCount: resSet.size,
  }))
  return {
    engine: 'builtin-biopython-pdb',
    header,
    title: titleParts.join(' ').trim() || null,
    resolutionAngstrom,
    atomCount,
    hetatmCount,
    chainCount: chains.length,
    chains,
    boundingBox: Number.isFinite(minX)
      ? {
          min: [Number(minX.toFixed(3)), Number(minY.toFixed(3)), Number(minZ.toFixed(3))],
          max: [Number(maxX.toFixed(3)), Number(maxY.toFixed(3)), Number(maxZ.toFixed(3))],
        }
      : null,
  }
}

export async function executeTierA({ inputPath, outputDir, params, signal }) {
  const task = params?.task
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Biopython Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  let result
  if (task === 'fasta_stats') {
    const records = await resolveSequenceRecords(inputPath, params, signal)
    result = runFastaStats(records)
  } else if (task === 'translate') {
    const records = await resolveSequenceRecords(inputPath, params, signal)
    result = {
      engine: 'builtin-biopython-seq',
      translations: records.map(rec => ({
        id: rec.id,
        ...translateSeq(rec.sequence, {
          frame: params.frame ?? 0,
          toStop: params.to_stop === true,
          reverseComplement: params.reverse_complement === true,
        }),
      })),
    }
  } else if (task === 'reverse_complement') {
    const records = await resolveSequenceRecords(inputPath, params, signal)
    const isRna = params.molecule === 'rna'
    result = {
      engine: 'builtin-biopython-seq',
      molecule: isRna ? 'rna' : 'dna',
      sequences: records.map(rec => ({
        id: rec.id,
        length: rec.sequence.length,
        reverseComplement: reverseComplementSeq(rec.sequence, isRna),
      })),
    }
  } else {
    const pdbText = typeof params.pdb_text === 'string' && params.pdb_text.trim()
      ? params.pdb_text
      : inputPath
        ? await readFile(inputPath, { encoding: 'utf8', signal })
        : null
    if (!pdbText) throw new Error('Provide input_path (.pdb file) or params.pdb_text for pdb_summary')
    result = runPdbSummary(pdbText)
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `biopython-${task}.json`)
    const payload = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(outPath, payload, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256Text(payload), bytes: Buffer.byteLength(payload, 'utf8') })
  }

  const finalResult = { task, ...result, artifacts }
  return {
    status: 'executed',
    command: 'tier-a:biopython',
    commandArgs: [task],
    exitCode: 0,
    stdout: JSON.stringify(finalResult, null, 2),
    stderr: '',
    remoteResult: finalResult,
    planSteps: [
      `Tier A Biopython task "${task}" executed cleanly (${result.engine}).`,
      ...(artifacts.length > 0 ? [`Wrote ${artifacts[0].path} (sha256=${artifacts[0].sha256.slice(0, 12)}...)`] : []),
    ],
    notes: `Executed Tier A Biopython task "${task}" deterministically without external GPU/weight dependencies.`,
  }
}
