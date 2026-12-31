/**
 * Tier A executable engine for AiZynthFinder (@sci-workbench/dsh-aizynthfinder).
 * Deterministic retrosynthesis planning over a supplied reaction network:
 * minimum-cost AND-OR discovery from a target molecule available to purchasable
 * building blocks, with a reproducible route tree.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['retrosynthesis_plan'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function loadProblem(inputPath, params) {
  if (!inputPath && !params?.target) throw new Error('retrosynthesis_plan requires input_path to a network JSON or params.target/reactions/available')
  if (inputPath) {
    return JSON.parse(await readFile(inputPath, 'utf8'))
  }
  return params
}

async function retrosynthesisPlan({ inputPath, outputDir, params = {} }) {
  const problem = await loadProblem(inputPath, params)
  const target = String(problem.target ?? '').trim()
  const available = new Set((Array.isArray(problem.available) ? problem.available : []).map(String))
  const reactions = Array.isArray(problem.reactions) ? problem.reactions : []
  if (!target) throw new Error('retrosynthesis_plan requires a target molecule')
  if (reactions.length === 0) throw new Error('retrosynthesis_plan requires a non-empty reactions list')

  const byProduct = new Map()
  for (const reaction of reactions) {
    const product = String(reaction.product ?? '').trim()
    if (!product || !Array.isArray(reaction.reactants) || reaction.reactants.length === 0) continue
    if (!byProduct.has(product)) byProduct.set(product, [])
    byProduct.get(product).push({
      id: String(reaction.id ?? `${product}:${reaction.reactants.join('+')}`),
      reactants: reaction.reactants.map(String),
      cost: Number.isFinite(Number(reaction.cost)) ? Number(reaction.cost) : 1,
    })
  }

  const memo = new Map()
  const exploring = new Set()
  function bestOf(molecule) {
    if (available.has(molecule)) return { cost: 0, route: null }
    if (memo.has(molecule)) return memo.get(molecule)
    if (exploring.has(molecule)) return { cost: Infinity, route: null }
    exploring.add(molecule)
    let best = { cost: Infinity, route: null }
    for (const reaction of byProduct.get(molecule) ?? []) {
      let totalCost = reaction.cost
      const children = []
      let valid = true
      for (const reactant of reaction.reactants) {
        const child = bestOf(reactant)
        if (!Number.isFinite(child.cost)) {
          valid = false
          break
        }
        totalCost += child.cost
        children.push({ molecule: reactant, cost: child.cost, route: child.route })
      }
      if (valid && totalCost < best.cost) {
        best = {
          cost: totalCost,
          route: { molecule, reactionId: reaction.id, cost: round(reaction.cost), reactants: children },
        }
      }
    }
    exploring.delete(molecule)
    memo.set(molecule, best)
    return best
  }

  const best = bestOf(target)
  if (!Number.isFinite(best.cost)) {
    memo.clear()
    throw new Error(`no retrosynthesis route found for target "${target}"`)
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'aizynthfinder',
    pipName: 'aizynthfinder',
    condaName: 'aizynthfinder',
  })

  const summary = {
    task: 'retrosynthesis_plan',
    target,
    availableCount: available.size,
    routeCost: round(best.cost),
    feasible: true,
    route: best.route,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'aizynthfinder_plan.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'retrosynthesis_plan',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `AiZynthFinder deterministic finding: "${target}" route cost=${summary.routeCost} across ${available.size} purchasable molecules. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'retrosynthesis_plan') return retrosynthesisPlan(ctx)
  throw new Error(`Unsupported AiZynthFinder Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
