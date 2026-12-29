import assert from 'node:assert/strict'
import test from 'node:test'

import { renderMarkdownReport, runEvalSuite, runSingleEvalTask } from '../eval/run-eval.mjs'
import { EVAL_TASKS } from '../eval/tasks.mjs'
import { loadEvalToolRegistry, toOpenAiTools } from '../eval/tool-registry.mjs'

test('workbench/eval runs all 12 cross-discipline tasks in mock mode against real DSH tools with 100% pass rate', async () => {
  const summary = await runEvalSuite({ mode: 'mock', writeReport: false })
  assert.equal(summary.total, 12)
  assert.equal(
    summary.passed,
    12,
    `Expected 12/12 eval tasks to pass, failures: ${JSON.stringify(summary.results.filter(r => !r.passed), null, 2)}`,
  )
  assert.equal(summary.failed, 0)
  assert.equal(summary.totalHallucinated, 0)
  assert.equal(summary.totalSchemaErrors, 0)
  assert.equal(summary.totalBudgetBreaches, 0)

  const md = renderMarkdownReport(summary)
  assert.ok(md.includes('**12/12** (100%)'))
  assert.ok(md.includes('multi-step-bio-to-plot'))
})

test('workbench/eval converts registered tools to OpenAI schema and catches hallucinated tools and step budget breaches', async () => {
  const toolMap = await loadEvalToolRegistry()
  const openAiTools = toOpenAiTools(toolMap, ['sci_plot_generate', 'biopython_run'])
  assert.equal(openAiTools.length, 2)
  assert.equal(openAiTools[0].type, 'function')
  assert.ok(openAiTools[0].function.parameters)

  const targetTask = EVAL_TASKS[0]

  // Hallucinated tool name must fail and increment hallucinatedCount
  const hallucinatedRes = await runSingleEvalTask(targetTask, toolMap, {
    mode: 'mock',
    overridePlan: () => [{ name: 'non_existent_quantum_tool', args: {} }],
  })
  assert.equal(hallucinatedRes.passed, false)
  assert.equal(hallucinatedRes.hallucinatedCount, 1)

  // Step budget breach must trip circuit breaker
  const budgetRes = await runSingleEvalTask(targetTask, toolMap, {
    mode: 'mock',
    maxSteps: 1,
    overridePlan: (workDir) => targetTask.mockPlan(workDir), // 2 steps > maxSteps 1
  })
  assert.equal(budgetRes.passed, false)
  assert.equal(budgetRes.stepBudgetExceeded, true)
})
