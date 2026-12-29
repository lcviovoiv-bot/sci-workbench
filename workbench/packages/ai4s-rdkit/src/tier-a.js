/**
 * Tier A executable domain adapter for RDKit (@sci-workbench/dsh-ai4s-rdkit).
 * Uses local Python RDKit when installed (unless params.engine === 'builtin'),
 * and falls back transparently to a deterministic built-in SMILES parser for
 * molecular formula, IUPAC MW, heavy/hetero/ring counts, Lipinski screening,
 * and pharmacophore motif detection.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const TIER_A_TASKS = Object.freeze([
  'smiles_descriptors',
  'lipinski_filter',
  'substructure_screen',
])

const ATOMIC_MASS = {
  H: 1.00794, B: 10.811, C: 12.0107, N: 14.0067, O: 15.9994,
  F: 18.9984, Na: 22.98977, Mg: 24.305, Al: 26.98154, Si: 28.0855,
  P: 30.97376, S: 32.065, Cl: 35.453, K: 39.0983, Ca: 40.078,
  Fe: 55.845, Cu: 63.546, Zn: 65.38, Se: 78.96, Br: 79.904, I: 126.90447,
}

const DEFAULT_VALENCE = {
  B: 3, C: 4, N: 3, O: 2, F: 1, P: 3, S: 2, Cl: 1, Br: 1, I: 1,
}

const MOTIF_PATTERNS = {
  carboxyl: /C\(=O\)O|C\(=O\)\[O-\]|OC\(=O\)/,
  amide: /C\(=O\)N|NC\(=O\)/,
  ester: /C\(=O\)OC|COC\(=O\)/,
  hydroxyl: /(?<!=O)O(?![a-z0-9=()])|\[OH\]/,
  amine: /N(?![+=])/,
  phenyl: /c1ccccc1/i,
  halogen: /Cl|Br|F|I/,
  sulfonamide: /S\(=O\)\(=O\)N|NS\(=O\)\(=O\)/,
  nitro: /\[N\+\]\(=O\)\[O-\]|N\(=O\)=O/,
  carbonyl: /C=O|C\(=O\)/,
}

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function formatFormula(counts) {
  const parts = []
  if (counts.C) parts.push(`C${counts.C === 1 ? '' : counts.C}`)
  if (counts.H) parts.push(`H${counts.H === 1 ? '' : counts.H}`)
  for (const el of Object.keys(counts).filter(k => k !== 'C' && k !== 'H').sort()) {
    if (counts[el] > 0) parts.push(`${el}${counts[el] === 1 ? '' : counts[el]}`)
  }
  return parts.join('')
}

/**
 * Lightweight deterministic SMILES parser for common organic drug-like molecules.
 * Validates balanced parentheses/brackets/ring closures and computes exact IUPAC MW,
 * molecular formula, heavy/hetero/aromatic atom counts, ring count, and Lipinski HBD/HBA proxies.
 */
export function parseSmilesBuiltin(rawSmiles) {
  const smiles = String(rawSmiles ?? '').trim()
  if (!smiles || /\s/.test(smiles)) {
    return { smiles, valid: false, error: 'Empty or whitespace-containing SMILES' }
  }

  let parenDepth = 0
  const atoms = []
  const ringOpens = new Map()
  let ringCount = 0
  let pendingBondOrder = 1
  const branchStack = []
  let prevAtomIdx = -1

  let i = 0
  while (i < smiles.length) {
    const ch = smiles[i]
    if (ch === '(') {
      parenDepth += 1
      branchStack.push(prevAtomIdx)
      i += 1
      continue
    }
    if (ch === ')') {
      if (parenDepth === 0) return { smiles, valid: false, error: 'Unmatched closing parenthesis' }
      parenDepth -= 1
      prevAtomIdx = branchStack.pop() ?? -1
      i += 1
      continue
    }
    if (ch === '.') {
      prevAtomIdx = -1
      pendingBondOrder = 1
      i += 1
      continue
    }
    if (ch === '-') { pendingBondOrder = 1; i += 1; continue }
    if (ch === '=') { pendingBondOrder = 2; i += 1; continue }
    if (ch === '#') { pendingBondOrder = 3; i += 1; continue }
    if (ch === ':' ) { pendingBondOrder = 1.5; i += 1; continue }
    if (ch === '/' || ch === '\\') { i += 1; continue }

    if (ch === '%' || (ch >= '0' && ch <= '9')) {
      let ringId = ch
      if (ch === '%') {
        ringId = smiles.slice(i + 1, i + 3)
        if (!/^\d{2}$/.test(ringId)) return { smiles, valid: false, error: 'Invalid %nn ring closure' }
        i += 3
      } else {
        i += 1
      }
      if (prevAtomIdx < 0) return { smiles, valid: false, error: 'Ring digit without preceding atom' }
      if (ringOpens.has(ringId)) {
        const openInfo = ringOpens.get(ringId)
        ringOpens.delete(ringId)
        const order = pendingBondOrder !== 1 ? pendingBondOrder : openInfo.bondOrder
        const a1 = atoms[openInfo.atomIdx]
        const a2 = atoms[prevAtomIdx]
        const effectiveOrder = (a1.aromatic && a2.aromatic && order === 1) ? 1.5 : order
        a1.bondOrderSum += effectiveOrder
        a2.bondOrderSum += effectiveOrder
        a1.degree += 1
        a2.degree += 1
        ringCount += 1
      } else {
        ringOpens.set(ringId, { atomIdx: prevAtomIdx, bondOrder: pendingBondOrder })
      }
      pendingBondOrder = 1
      continue
    }

    let element = null
    let aromatic = false
    let explicitH = null

    if (ch === '[') {
      const closeIdx = smiles.indexOf(']', i + 1)
      if (closeIdx === -1) return { smiles, valid: false, error: 'Unclosed atom bracket' }
      const inner = smiles.slice(i + 1, closeIdx)
      const m = /^\d*([A-Z][a-z]?|[bcnops])(?:@{1,2})?(?:H(\d*))?(?:[+-]\d*|[+-]+)?(?::\d+)?$/.exec(inner)
      if (!m) return { smiles, valid: false, error: `Unsupported bracket atom [${inner}]` }
      const sym = m[1]
      aromatic = sym === sym.toLowerCase()
      element = aromatic ? sym.toUpperCase() : sym
      explicitH = m[2] === undefined ? (inner.includes('H') ? 1 : 0) : (m[2] === '' ? 1 : Number(m[2]))
      i = closeIdx + 1
    } else if (smiles.slice(i, i + 2) === 'Cl' || smiles.slice(i, i + 2) === 'Br') {
      element = smiles.slice(i, i + 2)
      i += 2
    } else if ('BCNOPSFI'.includes(ch)) {
      element = ch
      i += 1
    } else if ('bcnops'.includes(ch)) {
      element = ch.toUpperCase()
      aromatic = true
      i += 1
    } else {
      return { smiles, valid: false, error: `Unexpected SMILES token "${ch}" at index ${i}` }
    }

    if (!Object.hasOwn(ATOMIC_MASS, element)) {
      return { smiles, valid: false, error: `Unknown element "${element}"` }
    }

    const atom = { element, aromatic, explicitH, bondOrderSum: 0, degree: 0 }
    const idx = atoms.length
    atoms.push(atom)

    if (prevAtomIdx >= 0) {
      const prev = atoms[prevAtomIdx]
      const effectiveOrder = (prev.aromatic && atom.aromatic && pendingBondOrder === 1) ? 1.5 : pendingBondOrder
      prev.bondOrderSum += effectiveOrder
      atom.bondOrderSum += effectiveOrder
      prev.degree += 1
      atom.degree += 1
    }
    prevAtomIdx = idx
    pendingBondOrder = 1
  }

  if (parenDepth !== 0) return { smiles, valid: false, error: 'Unbalanced parentheses' }
  if (ringOpens.size !== 0) return { smiles, valid: false, error: 'Unclosed ring digit(s)' }
  if (atoms.length === 0) return { smiles, valid: false, error: 'No atoms parsed' }

  const counts = {}
  let heavyAtoms = 0
  let heteroAtoms = 0
  let aromaticAtoms = 0
  let hbd = 0
  let hba = 0

  for (const atom of atoms) {
    counts[atom.element] = (counts[atom.element] ?? 0) + 1
    if (atom.element !== 'H') heavyAtoms += 1
    if (atom.element !== 'C' && atom.element !== 'H') heteroAtoms += 1
    if (atom.aromatic) aromaticAtoms += 1

    let implicitH = 0
    if (atom.explicitH !== null) {
      implicitH = atom.explicitH
    } else if (Object.hasOwn(DEFAULT_VALENCE, atom.element)) {
      const targetValence = atom.element === 'S' && atom.bondOrderSum > 4
        ? 6
        : atom.element === 'S' && atom.bondOrderSum > 2
          ? 4
          : atom.element === 'P' && atom.bondOrderSum > 3
            ? 5
            : DEFAULT_VALENCE[atom.element]
      implicitH = Math.max(0, Math.floor(targetValence - atom.bondOrderSum + 1e-6))
    }
    if (implicitH > 0) counts.H = (counts.H ?? 0) + implicitH
    if ((atom.element === 'N' || atom.element === 'O') && implicitH > 0) hbd += 1
    if (atom.element === 'N' || atom.element === 'O') hba += 1
  }

  let mw = 0
  for (const [el, cnt] of Object.entries(counts)) {
    mw += (ATOMIC_MASS[el] ?? 0) * cnt
  }

  return {
    smiles,
    valid: true,
    formula: formatFormula(counts),
    molecularWeight: Number(mw.toFixed(3)),
    heavyAtomCount: heavyAtoms,
    heteroAtomCount: heteroAtoms,
    aromaticAtomCount: aromaticAtoms,
    ringCount,
    hbd,
    hba,
    logP: null,
  }
}

async function tryRdkitPython(smilesList, timeoutMs, signal) {
  const pyCode = [
    'import json, sys',
    'from rdkit import Chem',
    'from rdkit.Chem import Descriptors, rdMolDescriptors, Lipinski',
    'items = json.loads(sys.stdin.read())',
    'out = []',
    'for s in items:',
    '    m = Chem.MolFromSmiles(s)',
    '    if m is None:',
    '        out.append({"smiles": s, "valid": False, "error": "RDKit failed to parse SMILES"})',
    '        continue',
    '    out.append({',
    '        "smiles": Chem.MolToSmiles(m),',
    '        "valid": True,',
    '        "formula": rdMolDescriptors.CalcMolFormula(m),',
    '        "molecularWeight": round(Descriptors.MolWt(m), 3),',
    '        "heavyAtomCount": m.GetNumHeavyAtoms(),',
    '        "heteroAtomCount": rdMolDescriptors.CalcNumHeteroatoms(m),',
    '        "aromaticAtomCount": sum(1 for a in m.GetAtoms() if a.GetIsAromatic()),',
    '        "ringCount": rdMolDescriptors.CalcNumRings(m),',
    '        "hbd": Lipinski.NumHDonors(m),',
    '        "hba": Lipinski.NumHAcceptors(m),',
    '        "logP": round(Descriptors.MolLogP(m), 3),',
    '        "tpsa": round(Descriptors.TPSA(m), 2),',
    '    })',
    'print(json.dumps(out))',
  ].join('\n')

  try {
    const child = execFileAsync('python3', ['-c', pyCode], {
      shell: false,
      timeout: Math.min(timeoutMs, 30000),
      signal,
      maxBuffer: 4 * 1024 * 1024,
    })
    child.child.stdin.end(JSON.stringify(smilesList))
    const { stdout } = await child
    return { engine: 'rdkit-python', molecules: JSON.parse(stdout) }
  } catch {
    return null
  }
}

async function resolveSmilesList(inputPath, params, signal) {
  if (typeof params.smiles === 'string' && params.smiles.trim()) {
    return [params.smiles.trim()]
  }
  if (Array.isArray(params.smiles) && params.smiles.length > 0) {
    return params.smiles.map(s => String(s).trim()).filter(Boolean)
  }
  if (inputPath) {
    const raw = await readFile(inputPath, { encoding: 'utf8', signal })
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    const startIdx = lines[0]?.toLowerCase().startsWith('smiles') ? 1 : 0
    return lines.slice(startIdx).map(l => l.split(/[,\t\s]+/)[0]).filter(Boolean)
  }
  throw new Error('Provide params.smiles (string or array) or input_path (.smi/.csv file)')
}

export async function executeTierA({ inputPath, outputDir, params, timeoutMs = 30000, signal }) {
  const task = params?.task
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported RDKit Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const smilesList = await resolveSmilesList(inputPath, params, signal)
  const preferBuiltin = params.engine === 'builtin'
  const rdkitRes = preferBuiltin ? null : await tryRdkitPython(smilesList, timeoutMs, signal)
  const engine = rdkitRes ? rdkitRes.engine : 'builtin-smiles-parser'
  const molecules = rdkitRes ? rdkitRes.molecules : smilesList.map(parseSmilesBuiltin)

  let result
  if (task === 'smiles_descriptors') {
    const validCount = molecules.filter(m => m.valid).length
    result = {
      engine,
      total: molecules.length,
      validCount,
      invalidCount: molecules.length - validCount,
      molecules,
    }
  } else if (task === 'lipinski_filter') {
    const maxViolations = Number.isInteger(params.max_violations) ? params.max_violations : 1
    const screened = molecules.map(m => {
      if (!m.valid) return { ...m, lipinskiPass: false, violations: ['invalid_smiles'] }
      const violations = []
      if (m.molecularWeight > 500) violations.push('MW>500')
      if (m.hbd > 5) violations.push('HBD>5')
      if (m.hba > 10) violations.push('HBA>10')
      if (typeof m.logP === 'number' && m.logP > 5) violations.push('LogP>5')
      return {
        ...m,
        violationCount: violations.length,
        violations,
        lipinskiPass: violations.length <= maxViolations,
        logPEvaluated: typeof m.logP === 'number',
      }
    })
    const passCount = screened.filter(s => s.lipinskiPass).length
    result = {
      engine,
      maxViolationsAllowed: maxViolations,
      total: screened.length,
      passCount,
      failCount: screened.length - passCount,
      molecules: screened,
    }
  } else {
    const query = String(params.motif || params.smarts || '').trim()
    if (!query) {
      throw new Error(`Provide params.motif (${Object.keys(MOTIF_PATTERNS).join(', ')}) or params.smarts`)
    }
    const regex = MOTIF_PATTERNS[query.toLowerCase()] ?? null
    const matches = molecules.map(m => {
      const matched = m.valid
        ? (regex ? regex.test(m.smiles) : m.smiles.includes(query))
        : false
      return { smiles: m.smiles, valid: m.valid, matched, query }
    })
    result = {
      engine,
      query,
      total: matches.length,
      matchedCount: matches.filter(m => m.matched).length,
      matches,
    }
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `rdkit-${task}.json`)
    const payload = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(outPath, payload, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256Text(payload), bytes: Buffer.byteLength(payload, 'utf8') })
  }

  const finalResult = { task, ...result, artifacts }
  return {
    status: 'executed',
    command: `tier-a:rdkit(${engine})`,
    commandArgs: [task],
    exitCode: 0,
    stdout: JSON.stringify(finalResult, null, 2),
    stderr: '',
    remoteResult: finalResult,
    planSteps: [
      `Tier A RDKit task "${task}" executed on ${smilesList.length} molecule(s) via ${engine}.`,
      ...(artifacts.length > 0 ? [`Wrote ${artifacts[0].path} (sha256=${artifacts[0].sha256.slice(0, 12)}...)`] : []),
    ],
    notes: engine === 'rdkit-python'
      ? `Executed Tier A RDKit task "${task}" using native Python RDKit.`
      : `Executed Tier A RDKit task "${task}" via built-in deterministic SMILES engine (install rdkit in Python for full LogP/TPSA/SMARTS).`,
  }
}
