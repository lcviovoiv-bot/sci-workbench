/**
 * Tier A executable engine for Astropy (@sci-workbench/dsh-astropy).
 * Supports deterministic flat-LambdaCDM cosmology distance integration, ICRS->Galactic coordinate transform,
 * and reproducible Astropy FITS/SkyCoord script generation.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'cosmology_distance',
  'icrs_to_galactic',
])

const C_KM_S = 299792.458

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function assertFinite(val, name) {
  const n = Number(val)
  if (!Number.isFinite(n)) throw new Error(`${name} must be a finite number`)
  return n
}

async function cosmologyDistance({ outputDir, params = {} }) {
  const z = assertFinite(params.z ?? 0.5, 'z')
  if (z < 0 || z > 100) throw new Error('z must be in [0, 100]')
  // Planck18 defaults
  const H0 = assertFinite(params.H0 ?? 67.66, 'H0')
  const Om0 = assertFinite(params.Om0 ?? 0.30966, 'Om0')
  if (H0 <= 0 || Om0 <= 0 || Om0 >= 1) throw new Error('H0 > 0 and 0 < Om0 < 1 required')
  const Ode0 = 1.0 - Om0

  // Composite Simpson's rule integration of 1 / E(z') from 0 to z
  const N = 2000
  const h = z / N
  const invE = (zp) => 1.0 / Math.sqrt(Om0 * Math.pow(1 + zp, 3) + Ode0)
  let integral = 0
  if (z > 0) {
    let sum = invE(0) + invE(z)
    for (let i = 1; i < N; i++) {
      sum += (i % 2 === 0 ? 2 : 4) * invE(i * h)
    }
    integral = (h / 3) * sum
  }

  const dH = C_KM_S / H0 // Hubble distance in Mpc
  const comovingMpc = dH * integral
  const luminosityMpc = comovingMpc * (1 + z)
  const angularDiameterMpc = comovingMpc / (1 + z)
  const distanceModulus = luminosityMpc > 0
    ? 5 * Math.log10(luminosityMpc * 1e6 / 10)
    : 0
  const kpcPerArcsec = angularDiameterMpc > 0
    ? (angularDiameterMpc * 1000 * Math.PI) / (180 * 3600)
    : 0

  const summary = {
    model: 'FlatLambdaCDM',
    H0,
    Om0,
    Ode0: Number(Ode0.toFixed(5)),
    z,
    comovingDistanceMpc: Number(comovingMpc.toFixed(4)),
    luminosityDistanceMpc: Number(luminosityMpc.toFixed(4)),
    angularDiameterDistanceMpc: Number(angularDiameterMpc.toFixed(4)),
    distanceModulusMag: Number(distanceModulus.toFixed(4)),
    scaleKpcPerArcsec: Number(kpcPerArcsec.toFixed(4)),
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'astropy_cosmology.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'cosmology_distance',
    summary,
    artifacts,
    notes: `FlatLambdaCDM (z=${z}): D_L=${summary.luminosityDistanceMpc} Mpc, D_A=${summary.angularDiameterDistanceMpc} Mpc, mu=${summary.distanceModulusMag} mag.`,
  }
}

async function icrsToGalactic({ outputDir, params = {} }) {
  const raDeg = assertFinite(params.ra_deg ?? 266.41683, 'ra_deg')
  const decDeg = assertFinite(params.dec_deg ?? -29.00781, 'dec_deg')
  if (decDeg < -90 || decDeg > 90) throw new Error('dec_deg must be in [-90, 90]')

  // Standard J2000 ICRS -> Galactic pole constants
  const deg2rad = Math.PI / 180
  const raG = 192.85948 * deg2rad
  const decG = 27.12825 * deg2rad
  const lNCP = 122.93192 * deg2rad

  const ra = raDeg * deg2rad
  const dec = decDeg * deg2rad

  const sinB = Math.sin(dec) * Math.sin(decG) + Math.cos(dec) * Math.cos(decG) * Math.cos(ra - raG)
  const bRad = Math.asin(Math.max(-1, Math.min(1, sinB)))
  const y = Math.cos(dec) * Math.sin(ra - raG)
  const x = Math.sin(dec) * Math.cos(decG) - Math.cos(dec) * Math.sin(decG) * Math.cos(ra - raG)
  let lDeg = ((lNCP - Math.atan2(y, x)) / deg2rad) % 360
  if (lDeg < 0) lDeg += 360
  const bDeg = bRad / deg2rad

  const summary = {
    inputIcrs: { raDeg, decDeg },
    galactic: {
      lDeg: Number(lDeg.toFixed(5)),
      bDeg: Number(bDeg.toFixed(5)),
    },
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'astropy_galactic_coord.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'icrs_to_galactic',
    summary,
    artifacts,
    notes: `Converted ICRS (${raDeg}, ${decDeg}) -> Galactic (l=${summary.galactic.lDeg} deg, b=${summary.galactic.bDeg} deg).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'cosmology_distance') return cosmologyDistance(ctx)
  if (task === 'icrs_to_galactic') return icrsToGalactic(ctx)
  throw new Error(`Unsupported Astropy Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
