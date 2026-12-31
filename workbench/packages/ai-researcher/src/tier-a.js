/**
 * Tier A executable engine for AI-Researcher (@sci-workbench/dsh-ai-researcher).
 * Deterministic research-plan validation: task DAG, dependency-safe execution
 * order, critical path and total duration. A reproducible plan artifact is
 * emitted before a research agent starts literature or hypothesis execution.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['plan_research_pipeline'])

const DEFAULT_STEPS = [
  { id: 'literature', title: 'Literature review', duration: 60, depends_on: [] },
  { id: 'hypothesis', title: 'Hypothesis formulation', duration: 30, depends_on: ['literature'] },
  { id: 'algorithm', title: 'Algorithm implementation', duration: 120, depends_on: ['hypothesis'] },
  { id: 'experiment', title: 'Experiment validation', duration: 90, depends_on: ['algorithm'] },
  { id: 'report', title: 'Publication-grade report', duration: 45, depends_on: ['experiment'] },
]

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function loadSteps(inputPath, params) {
  let raw = params.steps
  if (Array.isArray(params.tasks)) raw = params.tasks
  if (!raw && inputPath) {
    const text = await readFile(inputPath, 'utf8')
    const parsed = JSON.parse(text)
    raw = Array.isArray(parsed) ? parsed : parsed.steps ?? parsed.tasks
  }
  if (!raw) return DEFAULT_STEPS
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('plan_research_pipeline requires a non-empty steps/tasks array')
  return raw
}

function normalizeAndValidatePlan(steps) {
  const seen = new Map()
  for (const [index, step] of steps.entries()) {
    if (!step || typeof step !== 'object') throw new Error(`research step ${index} must be an object`)
    const id = String(step.id ?? '').trim()
    if (!id) throw new Error(`research step ${index} requires a non-empty id`)
    if (seen.has(id)) throw new Error(`duplicate research step id: ${id}`)
    const duration = Number(step.duration ?? 0)
    if (!Number.isFinite(duration) || duration < 0) throw new Error(`research step ${id} requires a non-negative duration`)
    const deps = Array.isArray(step.depends_on) ? step.depends_on.map(String) : []
    seen.set(id, { id, title: String(step.title ?? id), duration, depends_on: deps })
  }
  for (const step of seen.values()) {
    for (const dep of step.depends_on) {
      if (!seen.has(dep)) throw new Error(`research step ${step.id} depends on unknown step ${dep}`)
      if (dep === step.id) throw new Error(`research step ${step.id} should not depend on itself`)
    }
  }
  return [...seen.values()]
}

function buildPlan(plan) {
  const byId = new Map(plan.map(step => [step.id, step]))
  const indegree = new Map(plan.map(step => [step.id, step.depends_on.length]))
  const dependents = new Map(plan.map(step => [step.id, []]))
  for (const step of plan) {
    for (const dep of step.depends_on) dependents.get(dep).push(step.id)
  }
  const ready = plan.filter(step => indegree.get(step.id) === 0).map(step => step.id)
  const order = []
  while (ready.length > 0) {
    ready.sort()
    const id = ready.shift()
    order.push(id)
    for (const child of dependents.get(id)) {
      indegree.set(child, indegree.get(child) - 1)
      if (indegree.get(child) === 0) ready.push(child)
    }
  }
  if (order.length !== plan.length) throw new Error('research plan has a dependency cycle')

  const earliest = new Map()
  const predecessor = new Map()
  for (const id of order) {
    const step = byId.get(id)
    let bestTime = 0
    let bestPred = null
    for (const dep of step.depends_on) {
      const candidate = earliest.get(dep)
      if (candidate > bestTime) {
        bestTime = candidate
        bestPred = dep
      }
    }
    earliest.set(id, bestTime + step.duration)
    predecessor.set(id, bestPred)
  }
  let endId = order[0]
  let makespan = 0
  for (const id of order) {
    if (earliest.get(id) > makespan) {
      makespan = earliest.get(id)
      endId = id
    }
  }
  const criticalPath = []
  let cursor = endId
  while (cursor !== null && cursor !== undefined) {
    criticalPath.unshift(cursor)
    cursor = predecessor.get(cursor)
  }

  return {
    stepCount: plan.length,
    order,
    criticalPath,
    criticalPathDurationMinutes: round(makespan),
  }
}

async function planResearchPipeline({ inputPath, outputDir, params = {} }) {
  const plan = normalizeAndValidatePlan(await loadSteps(inputPath, params))
  const planned = buildPlan(plan)
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'ai-researcher',
    pipName: 'ai-researcher',
    condaName: 'ai-researcher',
  })
  const summary = {
    task: 'plan_research_pipeline',
    stepCount: planned.stepCount,
    order: planned.order,
    criticalPath: planned.criticalPath,
    criticalPathDurationMinutes: planned.criticalPathDurationMinutes,
    runtimeStatus,
  }
  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'ai_researcher_pipeline_plan.json')
    const jsonText = `${JSON.stringify({ summary, steps: plan }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }
  return {
    status: 'executed',
    task: 'plan_research_pipeline',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Research pipeline DAG validated: ${summary.stepCount} steps; critical path ${summary.criticalPath.join(' -> ')} (${summary.criticalPathDurationMinutes} min). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'plan_research_pipeline') return planResearchPipeline(ctx)
  throw new Error(`Unsupported AI-Researcher Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
