/**
 * Tier A executable engine for EDSL (@sci-workbench/dsh-edsl).
 * Deterministic survey-analysis crosstab: validates a survey CSV and
 * summarises per-question response distributions, weights and marginals.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['survey_crosstab'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function surveyCrosstab({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('survey_crosstab requires input_path to a CSV with question and response columns')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  const questionColumn = params.question_column ?? 'question'
  const responseColumn = params.response_column ?? 'response'
  for (const column of [questionColumn, responseColumn]) {
    if (!table.columns.includes(column)) throw new Error(`survey_crosstab CSV must contain column "${column}"`)
  }
  const weighted = table.columns.includes('weight')

  const questions = new Map()
  let validRows = 0
  for (const row of table.rows) {
    const question = String(row[questionColumn] ?? '').trim()
    const response = String(row[responseColumn] ?? '').trim()
    if (!question || !response) continue
    const weightValue = Number(weighted ? row.weight : 1)
    const weight = Number.isFinite(weightValue) && weightValue > 0 ? weightValue : 1
    validRows += 1
    if (!questions.has(question)) questions.set(question, { total: 0, counts: new Map() })
    const total = questions.get(question)
    total.total += weight
    total.counts.set(response, (total.counts.get(response) ?? 0) + weight)
  }
  if (validRows === 0) throw new Error('survey_crosstab found no valid complete responses')

  const distributions = [...questions.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([question, counts]) => {
    const answers = [...counts.counts.entries()].sort(([aName, aValue], [bName, bValue]) => bValue - aValue || aName.localeCompare(bName)).map(([response, count]) => ({
      response,
      count: round(count),
      percentages: round((count / counts.total) * 100, 2),
    }))
    return { question, counts: counts.total === 0 ? 0 : round(counts.total), answers }
  })
  const responseCenters = new Map()
  for (const row of table.rows) {
    const response = String(row[responseColumn] ?? '').trim()
    if (!response) continue
    responseCenters.set(response, (responseCenters.get(response) ?? 0) + 1)
  }
  const topResponses = [...responseCenters.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([response, occurrences]) => ({ response, occurrences }))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'edsl',
    pipName: 'edsl',
    condaName: 'edsl',
  })

  const summary = {
    task: 'survey_crosstab',
    validRows,
    questionCount: distributions.length,
    weightedCount: weighted,
    distributions: distributions.slice(0, 25),
    topResponses,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'edsl_survey_crosstab.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'survey_crosstab',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `EDSL survey crosstab: ${validRows} valid responses across ${distributions.length} questions. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'survey_crosstab') return surveyCrosstab(ctx)
  throw new Error(`Unsupported EDSL Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
