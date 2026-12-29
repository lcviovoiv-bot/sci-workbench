/**
 * Tier A executable engine for Quantum ESPRESSO (@sci-workbench/dsh-quantum-espresso).
 * Supports reproducible pw.x SCF/relax input deck generation and pw.x stdout energy/force/convergence parsing.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_pw_input',
  'parse_pw_output',
])

const RY_TO_EV = 13.605693122994
const ALLOWED_CALCS = new Set(['scf', 'relax', 'vc-relax', 'nscf', 'bands'])

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function assertPositiveFinite(val, name) {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive finite number`)
  return n
}

function safeToken(val, name, maxLen = 120) {
  const s = String(val ?? '').trim()
  if (!s || s.length > maxLen || /[\r\n\0'"!$`]/.test(s)) {
    throw new Error(`${name} contains disallowed characters or is empty`)
  }
  return s
}

async function buildPwInput({ outputDir, params = {} }) {
  const calculation = String(params.calculation ?? 'scf').toLowerCase()
  if (!ALLOWED_CALCS.has(calculation)) {
    throw new Error(`calculation must be one of ${[...ALLOWED_CALCS].join(', ')}`)
  }
  const prefix = safeToken(params.prefix ?? 'si_scf', 'prefix')
  const pseudoDir = safeToken(params.pseudo_dir ?? './pseudo', 'pseudo_dir')
  const outdir = safeToken(params.outdir ?? './tmp', 'outdir')
  const ecutwfc = assertPositiveFinite(params.ecutwfc ?? 60.0, 'ecutwfc')
  const ecutrho = assertPositiveFinite(params.ecutrho ?? ecutwfc * 8.0, 'ecutrho')
  const convThr = assertPositiveFinite(params.conv_thr ?? 1e-8, 'conv_thr')
  const kgrid = Array.isArray(params.kpoints) && params.kpoints.length === 3
    ? params.kpoints.map((k, i) => Math.max(1, Math.trunc(assertPositiveFinite(k, `kpoints[${i}]`))))
    : [6, 6, 6]
  const celldm1 = assertPositiveFinite(params.celldm_1_bohr ?? 10.26, 'celldm_1_bohr')
  const species = Array.isArray(params.species) && params.species.length > 0
    ? params.species
    : [{ symbol: 'Si', mass: 28.0855, pseudo: 'Si.pbe-n-rrkjus_psl.1.0.0.UPF' }]
  const atoms = Array.isArray(params.atoms) && params.atoms.length > 0
    ? params.atoms
    : [
        { symbol: 'Si', x: 0.0, y: 0.0, z: 0.0 },
        { symbol: 'Si', x: 0.25, y: 0.25, z: 0.25 },
      ]

  const speciesLines = species
    .map((s) => `  ${safeToken(s.symbol, 'symbol')} ${assertPositiveFinite(s.mass, 'mass')} ${safeToken(s.pseudo, 'pseudo')}`)
    .join('\n')
  const atomLines = atoms
    .map((a) => `  ${safeToken(a.symbol, 'symbol')} ${Number(a.x).toFixed(6)} ${Number(a.y).toFixed(6)} ${Number(a.z).toFixed(6)}`)
    .join('\n')

  const ionsBlock = (calculation === 'relax' || calculation === 'vc-relax')
    ? '\n&IONS\n  ion_dynamics = \'bfgs\'\n/\n'
    : ''
  const cellBlock = calculation === 'vc-relax'
    ? '\n&CELL\n  cell_dynamics = \'bfgs\'\n/\n'
    : ''

  const inputDeck = `&CONTROL
  calculation = '${calculation}'
  prefix = '${prefix}'
  pseudo_dir = '${pseudoDir}'
  outdir = '${outdir}'
  tprnfor = .true.
  tstress = .true.
/
&SYSTEM
  ibrav = 2
  celldm(1) = ${celldm1}
  nat = ${atoms.length}
  ntyp = ${species.length}
  ecutwfc = ${ecutwfc}
  ecutrho = ${ecutrho}
  occupations = 'smearing'
  smearing = 'mv'
  degauss = 0.01
/
&ELECTRONS
  conv_thr = ${convThr.toExponential(1).replace('e', 'd')}
  mixing_beta = 0.7
/${ionsBlock}${cellBlock}
ATOMIC_SPECIES
${speciesLines}

ATOMIC_POSITIONS (crystal)
${atomLines}

K_POINTS (automatic)
  ${kgrid[0]} ${kgrid[1]} ${kgrid[2]} 0 0 0
`

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const inPath = join(outputDir, `${prefix}.in`)
    await writeFile(inPath, inputDeck, 'utf8')
    artifacts.push({ path: inPath, sha256: sha256(inputDeck), format: 'qe-pw-in' })
  }

  return {
    status: 'executed',
    task: 'build_pw_input',
    calculation,
    prefix,
    ecutwfc,
    ecutrho,
    kpoints: kgrid,
    deckSha256: sha256(inputDeck),
    inputDeck,
    artifacts,
    notes: `Generated Quantum ESPRESSO pw.x ${calculation} input deck (ecutwfc=${ecutwfc} Ry, kgrid=${kgrid.join('x')}).`,
  }
}

async function parsePwOutput({ inputPath, outputDir, params = {} }) {
  const text = typeof params.output_text === 'string' && params.output_text.trim()
    ? params.output_text
    : inputPath
      ? await readFile(inputPath, 'utf8')
      : ''
  if (!text.trim()) {
    throw new Error('parse_pw_output requires params.output_text or input_path')
  }

  const energiesRy = []
  for (const m of text.matchAll(/^!\s+total energy\s+=\s+(-?\d+(?:\.\d+)?)\s+Ry/gm)) {
    energiesRy.push(Number(m[1]))
  }
  const fermiMatch = text.match(/the Fermi energy is\s+(-?\d+(?:\.\d+)?)\s+ev/i)
  const forceMatch = text.match(/Total force\s+=\s+(-?\d+(?:\.\d+)?)/i)
  const pressMatch = text.match(/P=\s*(-?\d+(?:\.\d+)?)/i)
  const iterMatch = text.match(/convergence has been achieved in\s+(\d+)\s+iterations/i)
  const jobDone = /JOB DONE\./i.test(text)
  const scfFailed = /convergence NOT achieved/i.test(text)

  if (energiesRy.length === 0) {
    throw new Error('No "! total energy = ... Ry" line found in Quantum ESPRESSO output')
  }

  const finalEnergyRy = energiesRy[energiesRy.length - 1]
  const finalEnergyEv = Number((finalEnergyRy * RY_TO_EV).toFixed(6))
  const nAtoms = params.n_atoms ? assertPositiveFinite(params.n_atoms, 'n_atoms') : null

  const summary = {
    scfSteps: energiesRy.length,
    finalEnergyRy,
    finalEnergyEv,
    energyPerAtomEv: nAtoms ? Number((finalEnergyEv / nAtoms).toFixed(6)) : null,
    fermiEnergyEv: fermiMatch ? Number(fermiMatch[1]) : null,
    totalForceRyBohr: forceMatch ? Number(forceMatch[1]) : null,
    pressureKbar: pressMatch ? Number(pressMatch[1]) : null,
    scfIterations: iterMatch ? Number(iterMatch[1]) : null,
    converged: !scfFailed && (Boolean(iterMatch) || jobDone),
    jobDone,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'qe_pw_summary.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'parse_pw_output',
    summary,
    artifacts,
    notes: `Parsed QE pw.x output: E=${finalEnergyRy} Ry (${finalEnergyEv} eV), converged=${summary.converged}.`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'build_pw_input') return buildPwInput(ctx)
  if (task === 'parse_pw_output') return parsePwOutput(ctx)
  throw new Error(`Unsupported Quantum ESPRESSO Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
