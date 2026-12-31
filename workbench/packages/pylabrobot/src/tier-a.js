/**
 * Tier A executable engine for PyLabRobot (@sci-workbench/dsh-pylabrobot).
 * Deterministic liquid-handling protocol simulator over named wells: every
 * transfer is validated against source volume and enforces volume conservation,
 * emitting a signed transfer ledger for downstream deck execution.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['simulate_liquid_transfers'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function loadProtocol(inputPath, params) {
  if (inputPath) return JSON.parse(await readFile(inputPath, 'utf8'))
  if (params && typeof params.initial === 'object' && Array.isArray(params.transfers)) return params
  throw new Error('simulate_liquid_transfers requires input_path JSON to {initial, transfers} or params.initial/params.transfers')
}

async function simulateLiquidTransfers({ inputPath, outputDir, params = {} }) {
  const protocol = await loadProtocol(inputPath, params)
  const initial = protocol.initial
  if (!initial || typeof initial !== 'object' || Array.isArray(initial)) {
    throw new Error('simulate_liquid_transfers requires an initial object mapping well names to volume')
  }
  const volumes = {}
  for (const [well, raw] of Object.entries(initial)) {
    const value = Number(raw)
    if (!Number.isFinite(value) || value < 0) throw new Error(`invalid initial volume for well "${well}"`)
    volumes[well] = value
  }
  const transfers = Array.isArray(protocol.transfers) ? protocol.transfers : []
  if (transfers.length === 0) throw new Error('simulate_liquid_transfers requires at least one transfer')
  const ledger = []
  for (let index = 0; index < transfers.length; index += 1) {
    const transfer = transfers[index]
    const from = String(transfer.from ?? '')
    const to = String(transfer.to ?? '')
    const volume = Number(transfer.volume)
    if (!Number.isFinite(volume) || volume <= 0) throw new Error(`transfer ${index} requires a positive volume`)
    if (!from || !to || from === to) throw new Error(`transfer ${index} requires distinct from and to wells`)
    if (!Object.hasOwn(volumes, from) || !Object.hasOwn(volumes, to)) throw new Error(`transfer ${index} references unknown well`)
    if (volumes[from] + 1e-9 < volume) throw new Error(`transfer ${index} exceeds minimum volume (${volumes[from]}) in ${from}`)
    volumes[from] -= volume
    volumes[to] += volume
    ledger.push({ index, from, to, volume, remainingFrom: round(volumes[from]) })
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'pylabrobot',
    pipName: 'pylabrobot',
    condaName: 'pylabrobot',
  })

  const before = Object.keys(initial).reduce((sum, well) => sum + Number(initial[well]), 0)
  const after = Object.values(volumes).reduce((sum, value) => sum + value, 0)
  const summary = {
    task: 'simulate_liquid_transfers',
    wellCount: Object.keys(initial).length,
    transferCount: transfers.length,
    totalVolumeBefore: round(before),
    totalVolumeAfter: round(after),
    volumeDrift: round(after - before),
    ledger,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'pylabrobot_liquid_handling.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'simulate_liquid_transfers',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `PyLabRobot simulation: ${summary.transferCount} transfers over ${summary.wellCount} wells, volume conservation drift=${summary.volumeDrift}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'simulate_liquid_transfers') return simulateLiquidTransfers(ctx)
  throw new Error(`Unsupported PyLabRobot Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
