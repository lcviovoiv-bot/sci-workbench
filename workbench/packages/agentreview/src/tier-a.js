/**
 * Tier A executable engine for AgentReview (@sci-workbench/dsh-agentreview).
 * Deterministic peer-review meta-analysis: aggregates reviewer scores per
 * paper, computes mean/std/range and applies an explicit accept threshold,
 * with duplicate-reviewer detection.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['aggregate_reviews'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 4) {
  return Number(value.toFixed(digits))
}

async function aggregateReviews({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('aggregate_reviews requires input_path to a CSV with paper_id,reviewer,score')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['paper_id', 'reviewer', 'score']) {
    if (!table.columns.includes(column)) throw new Error(`aggregate_reviews CSV must contain column "${column}"`)
  }
  const threshold = Number(params.accept_threshold ?? 6)
  if (!Number.isFinite(threshold)) throw new Error('accept_threshold must be a finite number')

  const papers = new Map()
  const duplicateReviewers = []
  let validRows = 0
  for (const row of table.rows) {
    const paperId = String(row.paper_id ?? '').trim()
    const reviewer = String(row.reviewer ?? '').trim()
    const score = Number(row.score)
    if (!paperId || !reviewer || !Number.isFinite(score)) continue
    validRows += 1
    if (!papers.has(paperId)) papers.set(paperId, { scores: [], reviewers: new Set() })
    const item = papers.get(paperId)
    if (item.reviewers.has(reviewer)) duplicateReviewers.push(`${paperId}:${reviewer}`)
    item.reviewers.add(reviewer)
    item.scores.push(score)
  }
  if (validRows === 0) throw new Error('aggregate_reviews found no valid review rows')

  const results = [...papers.entries()].map(([paperId, item]) => {
    const scores = item.scores
    const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length
    const variance = scores.reduce((sum, value) => sum + (value - mean) ** 2, 0) / scores.length
    return {
      paperId,
      reviewerCount: item.reviewers.size,
      scores,
      meanScore: round(mean),
      stdScore: round(Math.sqrt(variance)),
      minScore: round(Math.min(...scores)),
      maxScore: round(Math.max(...scores)),
      accepted: mean >= threshold,
    }
  }).sort((a, b) => a.paperId.localeCompare(b.paperId))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'agentreview',
    pipName: 'agentreview',
    condaName: 'agentreview',
  })

  const summary = {
    task: 'aggregate_reviews',
    paperCount: results.length,
    validRows,
    reviewCount: validRows,
    duplicateReviewers,
    acceptThreshold: threshold,
    acceptedCount: results.filter(result => result.accepted).length,
    papers: results,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'agentreview_aggregate.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'aggregate_reviews',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `AgentReview aggregation: ${results.length} papers, ${validRows} reviews, accepted=${summary.acceptedCount} at threshold ${threshold}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'aggregate_reviews') return aggregateReviews(ctx)
  throw new Error(`Unsupported AgentReview Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
