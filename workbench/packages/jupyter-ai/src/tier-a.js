/**
 * Tier A executable engine for Jupyter AI (@sci-workbench/dsh-jupyter-ai).
 * Deterministic notebook inspection (nbformat): cell counts, executed
 * cells, output types and imported modules used as a preflight for the
 * in-notebook AI assistant.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['notebook_summary'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function sourceLines(source) {
  if (Array.isArray(source)) return source.join('')
  return typeof source === 'string' ? source : ''
}

function modulesOfModules(source) {
  const modules = new Set()
  for (const line of source.split(/\r?\n/)) {
    const match = /^\s*(?:import\s+([A-Za-z_][\w.]*)|from\s+([A-Za-z_][\w.]*)\s+import\b)/.exec(line)
    if (match) modules.add(match[1] ?? match[2])
  }
  return [...modules].sort()
}

async function notebookSummary({ inputPath, outputDir }) {
  if (!inputPath) throw new Error('notebook_summary requires input_path to a .ipynb file')
  let notebook
  try {
    notebook = JSON.parse(await readFile(inputPath, 'utf8'))
  } catch (error) {
    throw new Error(`notebook_summary could not parse .ipynb JSON: ${error.message}`)
  }
  if (!Array.isArray(notebook.cells)) throw new Error('notebook_summary requires an .ipynb object with a cells array')

  const counts = { code: 0, markdown: 0, raw: 0 }
  let executedCells = 0
  let cellsWithOutputs = 0
  const modules = new Set()
  for (const cell of notebook.cells) {
    const type = typeof cell?.cell_type === 'string' ? cell.cell_type : 'raw'
    if (Object.hasOwn(counts, type)) counts[type] += 1
    else counts.raw += 1
    if (type === 'code') {
      const outputs = Array.isArray(cell.outputs) ? cell.outputs : []
      if (outputs.length > 0) {
        cellsWithOutputs += 1
        executedCells += 1
      }
      for (const moduleName of modulesOfModules(sourceLines(cell.source))) modules.add(moduleName)
    }
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'jupyter_ai',
    pipName: 'jupyter-ai',
    condaName: 'jupyter-ai',
  })

  const summary = {
    task: 'notebook_summary',
    nbformat: notebook.nbformat ?? null,
    cellCount: notebook.cells.length,
    codeCells: counts.code,
    markdownCells: counts.markdown,
    rawCells: counts.raw,
    executedCells,
    cellsWithOutputs,
    importModules: [...modules].sort(),
    importModuleCount: modules.size,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'jupyter_ai_notebook_summary.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'notebook_summary',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Notebook summary: ${summary.cellCount} cells (${summary.codeCells} code, ${summary.markdownCells} markdown), ${summary.executedCells} with outputs, ${summary.importModuleCount} imported modules. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'notebook_summary') return notebookSummary(ctx)
  throw new Error(`Unsupported Jupyter AI Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
