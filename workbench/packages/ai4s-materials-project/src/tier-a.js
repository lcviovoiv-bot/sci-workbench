/**
 * Tier A executable domain adapter for Materials Project (@sci-workbench/dsh-ai4s-materials-project).
 * Provides deterministic offline chemical formula stoichiometry/molar-mass parsing
 * and read-only Materials Project Summary API queries (using BYOD MP_API_KEY).
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateEndpointUrl } from './validator.js'

export const TIER_A_TASKS = Object.freeze([
  'formula_parse',
  'query_summary',
])

const DEFAULT_MP_SUMMARY_URL = 'https://api.materialsproject.org/materials/summary/'
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

const ATOMIC_MASS = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999,
  F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06,
  Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078, Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996,
  Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Ga: 69.723, Ge: 72.63,
  As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224,
  Nb: 92.906, Mo: 95.95, Ru: 101.07, Rh: 102.906, Pd: 106.42, Ag: 107.868, Cd: 112.414,
  In: 114.818, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.904, Cs: 132.905, Ba: 137.327,
  La: 138.905, Ce: 140.116, Nd: 144.242, Sm: 150.36, Eu: 151.964, Gd: 157.25, Hf: 178.49,
  Ta: 180.948, W: 183.84, Re: 186.207, Ir: 192.217, Pt: 195.084, Au: 196.967, Hg: 200.592,
  Pb: 207.2, Bi: 208.98,
}

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function parseChemicalFormula(rawFormula) {
  const formula = String(rawFormula ?? '').trim()
  if (!formula || /\s/.test(formula)) {
    throw new Error('Provide a non-empty chemical formula without whitespace (e.g. LiFePO4, Ca(OH)2)')
  }
  const stack = [{}]
  let i = 0
  while (i < formula.length) {
    const ch = formula[i]
    if (ch === '(' || ch === '[') {
      stack.push({})
      i += 1
    } else if (ch === ')' || ch === ']') {
      if (stack.length < 2) throw new Error(`Unmatched closing bracket in formula "${formula}"`)
      i += 1
      let numStr = ''
      while (i < formula.length && /[0-9.]/.test(formula[i])) { numStr += formula[i]; i += 1 }
      const mult = numStr ? Number(numStr) : 1
      if (!Number.isFinite(mult) || mult <= 0) throw new Error(`Invalid stoichiometric multiplier "${numStr}"`)
      const group = stack.pop()
      const top = stack[stack.length - 1]
      for (const [el, cnt] of Object.entries(group)) {
        top[el] = (top[el] ?? 0) + cnt * mult
      }
    } else if (ch >= 'A' && ch <= 'Z') {
      let el = ch
      i += 1
      if (i < formula.length && formula[i] >= 'a' && formula[i] <= 'z') {
        el += formula[i]
        i += 1
      }
      if (!Object.hasOwn(ATOMIC_MASS, el)) {
        throw new Error(`Unsupported or unknown chemical element "${el}" in formula "${formula}"`)
      }
      let numStr = ''
      while (i < formula.length && /[0-9.]/.test(formula[i])) { numStr += formula[i]; i += 1 }
      const count = numStr ? Number(numStr) : 1
      if (!Number.isFinite(count) || count <= 0) throw new Error(`Invalid element count "${numStr}"`)
      const top = stack[stack.length - 1]
      top[el] = (top[el] ?? 0) + count
    } else {
      throw new Error(`Unexpected character "${ch}" at index ${i} in formula "${formula}"`)
    }
  }
  if (stack.length !== 1) throw new Error(`Unclosed bracket in formula "${formula}"`)
  const composition = stack[0]
  const totalAtoms = Object.values(composition).reduce((a, b) => a + b, 0)
  let molarMass = 0
  for (const [el, cnt] of Object.entries(composition)) {
    molarMass += ATOMIC_MASS[el] * cnt
  }
  const elements = Object.keys(composition).sort().map(el => ({
    element: el,
    count: Number(composition[el].toFixed(4)),
    atomicFraction: Number((composition[el] / totalAtoms).toFixed(4)),
    massFractionPercent: Number(((ATOMIC_MASS[el] * composition[el] / molarMass) * 100).toFixed(2)),
  }))
  return {
    engine: 'builtin-mp-formula',
    formula,
    totalAtoms: Number(totalAtoms.toFixed(4)),
    molarMassGPerMol: Number(molarMass.toFixed(3)),
    elements,
  }
}

async function fetchMpSummary(params, timeoutMs, signal) {
  const customBase = typeof params.api_base_url === 'string' && params.api_base_url.trim()
    ? validateEndpointUrl(params.api_base_url)
    : null
  const apiKey = (typeof params.api_key === 'string' && params.api_key.trim())
    || (process.env.MP_API_KEY ?? '').trim()

  if (!apiKey && !customBase) {
    return { missingKey: true }
  }

  const base = new URL(customBase || DEFAULT_MP_SUMMARY_URL)
  if (Array.isArray(params.material_ids) && params.material_ids.length > 0) {
    base.searchParams.set('material_ids', params.material_ids.map(s => String(s).trim()).join(','))
  } else if (typeof params.material_id === 'string' && params.material_id.trim()) {
    base.searchParams.set('material_ids', params.material_id.trim())
  } else if (typeof params.formula === 'string' && params.formula.trim()) {
    base.searchParams.set('formula', params.formula.trim())
  } else {
    throw new Error('Provide params.material_id, params.material_ids, or params.formula for query_summary')
  }

  const limit = Number.isInteger(params.limit) && params.limit >= 1 && params.limit <= 50 ? params.limit : 10
  base.searchParams.set('_limit', String(limit))

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Materials Project API timed out')), timeoutMs)
  const onParentAbort = () => controller.abort(signal.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onParentAbort, { once: true })
  }

  try {
    const headers = { accept: 'application/json' }
    if (apiKey) headers['X-API-KEY'] = apiKey
    const res = await fetch(base.href, { method: 'GET', redirect: 'error', headers, signal: controller.signal })
    const chunks = []
    let total = 0
    if (res.body) {
      for await (const chunk of res.body) {
        total += chunk.byteLength
        if (total > MAX_RESPONSE_BYTES) {
          controller.abort(new Error('Materials Project response exceeded 4 MiB limit'))
          throw new Error('Materials Project response exceeded 4 MiB safety limit')
        }
        chunks.push(chunk)
      }
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (!res.ok) {
      throw new Error(`Materials Project API returned HTTP ${res.status}: ${text.slice(0, 240)}`)
    }
    const parsed = text ? JSON.parse(text) : {}
    const rows = Array.isArray(parsed?.data) ? parsed.data : []
    return {
      missingKey: false,
      data: {
        engine: 'materials-project-api-v2',
        count: rows.length,
        materials: rows.map(item => ({
          materialId: item.material_id ?? null,
          formulaPretty: item.formula_pretty ?? null,
          bandGapEv: typeof item.band_gap === 'number' ? Number(item.band_gap.toFixed(4)) : null,
          formationEnergyPerAtomEv: typeof item.formation_energy_per_atom === 'number' ? Number(item.formation_energy_per_atom.toFixed(4)) : null,
          energyAboveHullEv: typeof item.energy_above_hull === 'number' ? Number(item.energy_above_hull.toFixed(4)) : null,
          isStable: typeof item.is_stable === 'boolean' ? item.is_stable : null,
          spaceGroup: item.symmetry?.symbol ?? null,
          densityGPerCm3: typeof item.density === 'number' ? Number(item.density.toFixed(3)) : null,
        })),
      },
    }
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onParentAbort)
  }
}

export async function executeTierA({ outputDir, params, timeoutMs = 30000, signal }) {
  const task = params?.task
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Materials Project Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  let result
  if (task === 'formula_parse') {
    result = parseChemicalFormula(params.formula)
  } else {
    const queryRes = await fetchMpSummary(params, timeoutMs, signal)
    if (queryRes.missingKey) {
      return {
        status: 'byod_setup_required',
        command: 'tier-a:materials-project',
        commandArgs: [task],
        exitCode: null,
        stdout: '',
        stderr: '',
        remoteResult: null,
        planSteps: [
          'Obtain a free Materials Project API key from https://next-gen.materialsproject.org/api',
          'Export MP_API_KEY="<your-key>" or pass params.api_key before calling query_summary.',
        ],
        notes: 'Materials Project query_summary requires a BYOD MP_API_KEY (offline formula_parse requires no key).',
      }
    }
    result = queryRes.data
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `materials-project-${task}.json`)
    const payload = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(outPath, payload, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256Text(payload), bytes: Buffer.byteLength(payload, 'utf8') })
  }

  const finalResult = { task, ...result, artifacts }
  return {
    status: 'executed',
    command: 'tier-a:materials-project',
    commandArgs: [task],
    exitCode: 0,
    stdout: JSON.stringify(finalResult, null, 2),
    stderr: '',
    remoteResult: finalResult,
    planSteps: [
      `Tier A Materials Project task "${task}" completed cleanly (${result.engine}).`,
      ...artifacts.map(a => `Wrote ${a.path} (sha256=${a.sha256.slice(0, 12)}...)`),
    ],
    notes: `Executed Tier A Materials Project task "${task}".`,
  }
}
