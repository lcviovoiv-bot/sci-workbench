/**
 * Tier A executable engine for ChemMCP (@sci-workbench/dsh-chemmcp).
 * Deterministic chemical formula grounded: recursive-descent parsing
 * (nested parentheses/brackets), atomic counts and molar mass using standard
 * IUPAC atomic weights, before an LLM calls external chemistry tools.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['formula_analysis'])

const ATOMIC_WEIGHTS = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998403,
  Na: 22.989769, Mg: 24.305, Al: 26.981538, Si: 28.085, P: 30.973762, S: 32.06, Cl: 35.45, K: 39.0983,
  Ca: 40.078, Sc: 44.955908, Ti: 47.867, V: 50.9415, Cr: 51.9961, Mn: 54.938044, Fe: 55.845, Co: 58.933194,
  Ni: 58.6934, Cu: 63.546, Zn: 65.38, Ga: 69.723, Ge: 72.63, As: 74.921595, Se: 78.971, Br: 79.904,
  Rb: 85.4678, Sr: 87.62, Y: 88.90584, Zr: 91.224, Nb: 92.90637, Mo: 95.95, Tc: 98.0, Ru: 101.07, Rh: 102.9055,
  Pd: 106.42, Ag: 107.8682, Cd: 112.414, In: 114.818, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.90447,
  Xe: 131.293, Cs: 132.90545, Ba: 137.327, La: 138.90547, Ce: 140.116, Pr: 140.90766, Nd: 144.242, Pm: 144.0,
  Sm: 150.36, Eu: 151.964, Gd: 157.25, Tb: 158.92535, Dy: 162.5, Ho: 164.93033, Er: 167.259, Tm: 168.93422,
  Yb: 173.045, Lu: 174.9668, Hf: 178.49, Ta: 180.94788, W: 183.84, Re: 186.207, Os: 190.23, Ir: 192.217,
  Pt: 195.084, Au: 196.966569, Hg: 200.592, Tl: 204.38, Pb: 207.2, Bi: 208.9804, Po: 208.982, At: 209.987,
  Rn: 222.0, Fr: 223.0, Ra: 226.0, Ac: 227.0, Th: 232.0377, Pa: 231.03588, U: 238.02891,
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function addCounts(target, source, multiplier = 1) {
  for (const [element, count] of source) target.set(element, (target.get(element) ?? 0) + count * multiplier)
}

export function parseFormula(text) {
  const stripped = String(text ?? '').replace(/\s+/g, '')
  if (!stripped) throw new Error('formula_analysis requires a non-empty formula')
  const stack = [new Map()]
  const closers = []
  let i = 0
  const readNumber = () => {
    let start = i
    while (i < stripped.length && /[0-9]/.test(stripped[i])) i += 1
    if (start === i) return 1
    return Number(stripped.slice(start, i))
  }
  while (i < stripped.length) {
    const ch = stripped[i]
    if (ch === '(' || ch === '[') {
      stack.push(new Map())
      closers.push(ch === '(' ? ')' : ']')
      i += 1
      continue
    }
    if (ch === ')' || ch === ']') {
      if (closers.length === 0 || closers.pop() !== ch) throw new Error(`unbalanced formula group at position ${i}`)
      i += 1
      const multiplier = readNumber()
      const group = stack.pop()
      addCounts(stack[stack.length - 1], group, multiplier)
      continue
    }
    if (/[A-Z]/.test(ch)) {
      const start = i
      i += 1
      while (i < stripped.length && /[a-z]/.test(stripped[i])) i += 1
      const token = stripped.slice(start, i)
      if (!Object.hasOwn(ATOMIC_WEIGHTS, token)) throw new Error(`unknown element "${token}" in formula`)
      addCounts(stack[stack.length - 1], new Map([[token, readNumber()]]))
      continue
    }
    if (/[0-9]/.test(ch)) {
      throw new Error(`unexpected number at position ${i} in formula`)
    }
    throw new Error(`unexpected character "${ch}" at position ${i} in formula`)
  }
  if (closers.length !== 0) throw new Error('unclosed formula group')
  return stack[0]
}

async function formulaAnalysis({ params = {}, outputDir }) {
  if (typeof params.formula !== 'string') {
    throw new Error('formula_analysis requires params.formula (for example C6H12O6)')
  }
  const formula = params.formula.trim()
  const counts = parseFormula(formula)
  if (counts.size === 0) throw new Error('formula_analysis produced no elements')
  let molarMass = 0
  let atomCount = 0
  const elements = []
  for (const [element, count] of [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const weight = ATOMIC_WEIGHTS[element]
    molarMass += weight * count
    atomCount += count
    elements.push({ element, count, atomicWeight: weight })
  }
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'chemmcp',
    pipName: 'chemmcp',
    condaName: 'chemmcp',
  })
  const summary = {
    task: 'formula_analysis',
    formula,
    elements,
    atomCount,
    molarMassGmol: round(molarMass),
    runtimeStatus,
  }
  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'chemmcp_formula.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }
  return {
    status: 'executed',
    task: 'formula_analysis',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `ChemMCP formula ${formula}: ${atomCount} atoms, molar mass ${summary.molarMassGmol} g/mol. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'formula_analysis') return formulaAnalysis(ctx)
  throw new Error(`Unsupported ChemMCP Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
