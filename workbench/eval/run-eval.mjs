#!/usr/bin/env node
/**
 * Real LLM & Mock Tool-Calling Evaluation Harness for SciWorkbench.
 *
 * Modes:
 * - `--mock` (default when no API key is provided): executes deterministic
 *   scripted tool plans through the real DSH tool registry + graders.
 * - `--live`: calls an OpenAI-compatible `/chat/completions` endpoint using
 *   SCI_WORKBENCH_API_KEY / OPENAI_API_KEY or `~/.dsh-sci-workbench/sci-gateway-auth.json`.
 *
 * Usage:
 *   node workbench/eval/run-eval.mjs --mock
 *   node workbench/eval/run-eval.mjs --live --model deepseek-chat --base-url <url>
 *   node workbench/eval/run-eval.mjs --mock --task volcano-nature-plot,crystal-poscar-ase
 */

import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { EVAL_TASKS } from './tasks.mjs'
import { invokeRegisteredTool, loadEvalToolRegistry, toOpenAiTools } from './tool-registry.mjs'

const EVAL_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)))
const DEFAULT_MAX_STEPS = 6

async function loadSavedByokConfig() {
  const authPath = join(homedir(), '.dsh-sci-workbench', 'sci-gateway-auth.json')
  if (!existsSync(authPath)) return {}
  try {
    const raw = JSON.parse(await readFile(authPath, 'utf8'))
    return {
      apiKey: raw.apiKey || '',
      baseUrl: raw.baseUrl || '',
      model: raw.modelId || '',
    }
  } catch {
    return {}
  }
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, messages, tools }) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      tools,
      tool_choice: 'auto',
      temperature: 0,
    }),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`LLM_HTTP_${res.status}: ${text.slice(0, 300)}`)
  }
  return JSON.parse(text)
}

export async function runSingleEvalTask(task, toolMap, options = {}) {
  const mode = options.mode || 'mock'
  const maxSteps = Number.isInteger(options.maxSteps) && options.maxSteps > 0 ? options.maxSteps : DEFAULT_MAX_STEPS
  const workDir = await mkdtemp(join(tmpdir(), `sci-eval-${task.id}-`))
  const startedAt = Date.now()
  const toolCalls = []
  let hallucinatedCount = 0
  let schemaErrorCount = 0
  let stepBudgetExceeded = false
  let promptTokens = 0
  let completionTokens = 0
  let steps = 0
  let fatalError = null

  try {
    if (mode === 'mock') {
      const plan = typeof options.overridePlan === 'function'
        ? options.overridePlan(workDir)
        : task.mockPlan(workDir)
      for (const plannedCall of plan) {
        steps += 1
        if (steps > maxSteps) {
          stepBudgetExceeded = true
          break
        }
        const execRes = await invokeRegisteredTool(toolMap, plannedCall.name, plannedCall.args, { cwd: workDir })
        if (execRes.hallucinated) hallucinatedCount += 1
        if (!execRes.ok && !execRes.hallucinated) schemaErrorCount += 1
        toolCalls.push({
          step: steps,
          name: plannedCall.name,
          args: plannedCall.args,
          ok: execRes.ok,
          hallucinated: execRes.hallucinated,
          error: execRes.error || null,
          result: execRes.result || null,
        })
      }
    } else {
      const openAiTools = toOpenAiTools(toolMap, task.allowedTools)
      const messages = [
        {
          role: 'system',
          content: `You are SciWorkbench scientific agent. Current working directory is ${workDir}. Always call the registered tools to compute exact results and generate files rather than fabricating outputs.`,
        },
        { role: 'user', content: task.prompt },
      ]

      while (true) {
        steps += 1
        if (steps > maxSteps) {
          stepBudgetExceeded = true
          break
        }
        const completion = await callOpenAiCompatible({
          baseUrl: options.baseUrl,
          apiKey: options.apiKey,
          model: options.model,
          messages,
          tools: openAiTools,
        })
        promptTokens += completion?.usage?.prompt_tokens || 0
        completionTokens += completion?.usage?.completion_tokens || 0

        const assistantMsg = completion?.choices?.[0]?.message
        if (!assistantMsg) break
        messages.push(assistantMsg)

        const calls = Array.isArray(assistantMsg.tool_calls) ? assistantMsg.tool_calls : []
        if (calls.length === 0) break

        for (const call of calls) {
          const fnName = call?.function?.name || ''
          let parsedArgs = {}
          let parseFailed = false
          try {
            parsedArgs = call?.function?.arguments ? JSON.parse(call.function.arguments) : {}
          } catch (err) {
            parseFailed = true
            schemaErrorCount += 1
            toolCalls.push({
              step: steps,
              name: fnName,
              args: call?.function?.arguments,
              ok: false,
              hallucinated: false,
              error: `INVALID_JSON_ARGS: ${err.message}`,
              result: null,
            })
            messages.push({
              role: 'tool',
              tool_call_id: call.id,
              content: JSON.stringify({ error: `Invalid JSON arguments: ${err.message}` }),
            })
          }
          if (parseFailed) continue

          const execRes = await invokeRegisteredTool(toolMap, fnName, parsedArgs, { cwd: workDir })
          if (execRes.hallucinated) hallucinatedCount += 1
          if (!execRes.ok && !execRes.hallucinated) schemaErrorCount += 1
          toolCalls.push({
            step: steps,
            name: fnName,
            args: parsedArgs,
            ok: execRes.ok,
            hallucinated: execRes.hallucinated,
            error: execRes.error || null,
            result: execRes.result || null,
          })
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(execRes.ok ? execRes.result : { error: execRes.error }).slice(0, 8000),
          })
        }
      }
    }

    const grade = task.grade({ toolCalls, workDir })
    const passed = Boolean(grade.passed && !stepBudgetExceeded && hallucinatedCount === 0)
    return {
      id: task.id,
      discipline: task.discipline,
      passed,
      reason: stepBudgetExceeded
        ? `step budget exceeded (>${maxSteps})`
        : hallucinatedCount > 0
          ? `hallucinated tool call (${hallucinatedCount})`
          : grade.reason,
      steps,
      toolCallCount: toolCalls.length,
      hallucinatedCount,
      schemaErrorCount,
      stepBudgetExceeded,
      promptTokens,
      completionTokens,
      latencyMs: Date.now() - startedAt,
    }
  } catch (err) {
    fatalError = err?.message || String(err)
    return {
      id: task.id,
      discipline: task.discipline,
      passed: false,
      reason: fatalError,
      steps,
      toolCallCount: toolCalls.length,
      hallucinatedCount,
      schemaErrorCount,
      stepBudgetExceeded,
      promptTokens,
      completionTokens,
      latencyMs: Date.now() - startedAt,
    }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

export function renderMarkdownReport(summary) {
  const lines = [
    `# SciWorkbench LLM Tool-Calling Eval Report`,
    '',
    `- Mode: \`${summary.mode}\` | Model: \`${summary.model}\``,
    `- Pass Rate: **${summary.passed}/${summary.total}** (${summary.passRatePct}%)`,
    `- Hallucinated Calls: ${summary.totalHallucinated} | Schema Errors: ${summary.totalSchemaErrors} | Budget Breaches: ${summary.totalBudgetBreaches}`,
    `- Generated At: ${summary.generatedAt}`,
    '',
    '| Task | Discipline | Status | Steps | Calls | Latency (ms) | Notes |',
    '| --- | --- | --- | ---: | ---: | ---: | --- |',
  ]
  for (const r of summary.results) {
    lines.push(
      `| \`${r.id}\` | ${r.discipline} | ${r.passed ? 'PASS' : 'FAIL'} | ${r.steps} | ${r.toolCallCount} | ${r.latencyMs} | ${r.reason} |`,
    )
  }
  return `${lines.join('\n')}\n`
}

export async function runEvalSuite(options = {}) {
  const saved = await loadSavedByokConfig()
  const mode = options.mode || 'mock'
  const apiKey = options.apiKey || process.env.SCI_WORKBENCH_API_KEY || process.env.OPENAI_API_KEY || saved.apiKey || ''
  const baseUrl = options.baseUrl || process.env.SCI_EVAL_BASE_URL || saved.baseUrl || ''
  const model = options.model || process.env.SCI_EVAL_MODEL || saved.model || (mode === 'mock' ? 'mock-deterministic' : 'deepseek-chat')

  if (mode === 'live' && (!apiKey || !baseUrl)) {
    throw new Error('LIVE_EVAL_CONFIG_MISSING: Provide --api-key/--base-url, env SCI_WORKBENCH_API_KEY + SCI_EVAL_BASE_URL, or configure BYOK in SciWorkbench first.')
  }

  const toolMap = await loadEvalToolRegistry()
  const filterSet = Array.isArray(options.taskIds) && options.taskIds.length > 0 ? new Set(options.taskIds) : null
  const selectedTasks = filterSet ? EVAL_TASKS.filter(t => filterSet.has(t.id)) : EVAL_TASKS

  const results = []
  for (const task of selectedTasks) {
    const res = await runSingleEvalTask(task, toolMap, {
      mode,
      apiKey,
      baseUrl,
      model,
      maxSteps: options.maxSteps ?? DEFAULT_MAX_STEPS,
    })
    results.push(res)
  }

  const passed = results.filter(r => r.passed).length
  const total = results.length
  const summary = {
    format: 1,
    generatedAt: new Date().toISOString(),
    mode,
    model,
    total,
    passed,
    failed: total - passed,
    passRatePct: total > 0 ? Math.round((passed / total) * 1000) / 10 : 0,
    totalHallucinated: results.reduce((s, r) => s + r.hallucinatedCount, 0),
    totalSchemaErrors: results.reduce((s, r) => s + r.schemaErrorCount, 0),
    totalBudgetBreaches: results.filter(r => r.stepBudgetExceeded).length,
    results,
  }

  if (options.writeReport) {
    const jsonPath = join(EVAL_DIR, 'latest-report.json')
    const mdPath = join(EVAL_DIR, 'latest-report.md')
    await writeFile(jsonPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
    await writeFile(mdPath, renderMarkdownReport(summary), 'utf8')
    summary.reportPaths = { jsonPath, mdPath }
  }

  return summary
}

function parseCliArgs(argv) {
  const opts = { mode: 'mock', writeReport: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--live') opts.mode = 'live'
    else if (a === '--mock') opts.mode = 'mock'
    else if (a === '--write-report') opts.writeReport = true
    else if (a === '--model' && argv[i + 1]) opts.model = argv[++i]
    else if (a === '--base-url' && argv[i + 1]) opts.baseUrl = argv[++i]
    else if (a === '--api-key' && argv[i + 1]) opts.apiKey = argv[++i]
    else if (a === '--max-steps' && argv[i + 1]) opts.maxSteps = Number.parseInt(argv[++i], 10)
    else if (a === '--task' && argv[i + 1]) opts.taskIds = argv[++i].split(',').map(s => s.trim()).filter(Boolean)
  }
  return opts
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runEvalSuite(parseCliArgs(process.argv.slice(2)))
    .then((summary) => {
      console.log(renderMarkdownReport(summary))
      if (summary.failed > 0) process.exit(1)
    })
    .catch((err) => {
      console.error(`[SciWorkbench Eval] ${err?.message || err}`)
      process.exit(1)
    })
}
