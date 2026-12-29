/**
 * Tier A executable domain adapter for Scanpy (@sci-workbench/dsh-ai4s-scanpy).
 * Provides deterministic single-cell expression QC, mitochondrial fraction filtering,
 * log1p-CPM highly variable gene (HVG) selection on CSV/TSV count matrices, plus
 * optional Python scanpy/anndata `.h5ad` inspection with SHA-256 provenance.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const TIER_A_TASKS = Object.freeze([
  'expression_qc',
  'hvg_select',
  'h5ad_inspect',
])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/**
 * Parse a delimited count matrix where row 0 is header and col 0 is ID.
 * Default orientation: rows = genes, columns = cells (`genes_by_cells`).
 */
export function parseCountMatrix(rawText, orientation = 'genes_by_cells') {
  const lines = String(rawText ?? '').trim().split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length < 2) throw new Error('Count matrix must contain a header row and at least 1 data row')
  const sep = lines[0].includes('\t') ? '\t' : ','
  const header = lines[0].split(sep).map(s => s.trim())
  if (header.length < 2) throw new Error('Count matrix must contain an ID column and at least 1 numeric column')

  const colNames = header.slice(1)
  const rowNames = []
  const values = []

  for (let r = 1; r < lines.length; r += 1) {
    const parts = lines[r].split(sep).map(s => s.trim())
    if (parts.length !== header.length) {
      throw new Error(`Row ${r + 1} has ${parts.length} columns; expected ${header.length}`)
    }
    rowNames.push(parts[0])
    const rowNums = parts.slice(1).map((v, cIdx) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid non-negative count at row ${r + 1}, col ${cIdx + 2}: "${v}"`)
      }
      return n
    })
    values.push(rowNums)
  }

  if (orientation === 'cells_by_genes') {
    const genes = colNames
    const cells = rowNames
    const matrix = genes.map((_, gIdx) => cells.map((__, cIdx) => values[cIdx][gIdx]))
    return { genes, cells, matrix }
  }
  return { genes: rowNames, cells: colNames, matrix: values }
}

function runExpressionQc({ genes, cells, matrix }, params) {
  const minGenes = Number.isFinite(params.min_genes) ? params.min_genes : 1
  const minCells = Number.isFinite(params.min_cells) ? params.min_cells : 1
  const maxPctMt = Number.isFinite(params.max_pct_mt) ? params.max_pct_mt : 20
  const mtPrefix = typeof params.mt_prefix === 'string' && params.mt_prefix ? params.mt_prefix.toLowerCase() : 'mt-'

  const isMtGene = genes.map(g => g.toLowerCase().startsWith(mtPrefix))

  const cellMetrics = cells.map((cellId, cIdx) => {
    let totalCounts = 0
    let detectedGenes = 0
    let mtCounts = 0
    for (let gIdx = 0; gIdx < genes.length; gIdx += 1) {
      const val = matrix[gIdx][cIdx]
      totalCounts += val
      if (val > 0) detectedGenes += 1
      if (isMtGene[gIdx]) mtCounts += val
    }
    const pctCountsMt = totalCounts > 0 ? Number(((mtCounts / totalCounts) * 100).toFixed(2)) : 0
    const passQc = detectedGenes >= minGenes && pctCountsMt <= maxPctMt
    return { cellId, nCounts: Number(totalCounts.toFixed(3)), nGenesByCounts: detectedGenes, pctCountsMt, passQc }
  })

  const passingCellIndices = cellMetrics.map((m, idx) => (m.passQc ? idx : -1)).filter(idx => idx >= 0)

  const geneMetrics = genes.map((geneId, gIdx) => {
    let nCells = 0
    let sum = 0
    for (const cIdx of passingCellIndices) {
      const val = matrix[gIdx][cIdx]
      if (val > 0) nCells += 1
      sum += val
    }
    const mean = passingCellIndices.length > 0 ? sum / passingCellIndices.length : 0
    const passQc = nCells >= minCells
    return { geneId, isMt: isMtGene[gIdx], nCells, meanCount: Number(mean.toFixed(4)), passQc }
  })

  const passingGeneIndices = geneMetrics.map((m, idx) => (m.passQc ? idx : -1)).filter(idx => idx >= 0)

  return {
    engine: 'builtin-scanpy-qc',
    thresholds: { minGenes, minCells, maxPctMt, mtPrefix },
    inputShape: { nCells: cells.length, nGenes: genes.length },
    filteredShape: { nCells: passingCellIndices.length, nGenes: passingGeneIndices.length },
    cellsRemoved: cells.length - passingCellIndices.length,
    genesRemoved: genes.length - passingGeneIndices.length,
    mtGeneCount: isMtGene.filter(Boolean).length,
    cellMetrics,
    geneMetrics,
    passingCellIndices,
    passingGeneIndices,
  }
}

function runHvgSelect({ genes, cells, matrix }, params) {
  const targetSum = Number.isFinite(params.target_sum) && params.target_sum > 0 ? params.target_sum : 1e4
  const topK = Number.isInteger(params.n_top_genes) && params.n_top_genes > 0
    ? Math.min(params.n_top_genes, genes.length)
    : Math.min(20, genes.length)

  const cellTotals = cells.map((_, cIdx) => {
    let s = 0
    for (let gIdx = 0; gIdx < genes.length; gIdx += 1) s += matrix[gIdx][cIdx]
    return s
  })

  const stats = genes.map((geneId, gIdx) => {
    const logNorm = cells.map((_, cIdx) => {
      const tot = cellTotals[cIdx]
      const norm = tot > 0 ? (matrix[gIdx][cIdx] / tot) * targetSum : 0
      return Math.log1p(norm)
    })
    const mean = logNorm.reduce((a, b) => a + b, 0) / logNorm.length
    const variance = logNorm.length > 1
      ? logNorm.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (logNorm.length - 1)
      : 0
    const dispersion = mean > 1e-12 ? variance / mean : 0
    return {
      geneId,
      meanLog1p: Number(mean.toFixed(5)),
      varianceLog1p: Number(variance.toFixed(5)),
      dispersion: Number(dispersion.toFixed(5)),
    }
  })

  const ranked = [...stats]
    .sort((a, b) => b.dispersion - a.dispersion || b.varianceLog1p - a.varianceLog1p)
    .slice(0, topK)
    .map((entry, idx) => ({ rank: idx + 1, ...entry }))

  return {
    engine: 'builtin-scanpy-hvg',
    targetSum,
    nGenesEvaluated: genes.length,
    nCells: cells.length,
    nTopGenes: ranked.length,
    highlyVariableGenes: ranked,
  }
}

async function runH5adInspect(inputPath, timeoutMs, signal) {
  if (!inputPath) throw new Error('Provide input_path pointing to an .h5ad file')
  const pyCode = [
    'import json, sys',
    'import anndata as ad',
    'adata = ad.read_h5ad(sys.argv[1], backed="r")',
    'print(json.dumps({',
    '    "engine": "anndata-python",',
    '    "nObs": int(adata.n_obs),',
    '    "nVars": int(adata.n_vars),',
    '    "obsKeys": list(adata.obs_keys()),',
    '    "varKeys": list(adata.var_keys()),',
    '    "obsmKeys": list(adata.obsm_keys()),',
    '    "layers": list(adata.layers.keys()),',
    '}))',
  ].join('\n')
  try {
    const { stdout } = await execFileAsync('python3', ['-c', pyCode, inputPath], {
      shell: false,
      timeout: Math.min(timeoutMs, 30000),
      signal,
      maxBuffer: 4 * 1024 * 1024,
    })
    return { ok: true, data: JSON.parse(stdout) }
  } catch (err) {
    return { ok: false, error: err?.message || 'anndata/scanpy unavailable' }
  }
}

export async function executeTierA({ inputPath, outputDir, params, timeoutMs = 30000, signal }) {
  const task = params?.task
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Scanpy Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  if (task === 'h5ad_inspect') {
    const inspected = await runH5adInspect(inputPath, timeoutMs, signal)
    if (!inspected.ok) {
      return {
        status: 'byod_setup_required',
        command: 'python3',
        commandArgs: ['-c', 'import anndata'],
        exitCode: null,
        stdout: '',
        stderr: inspected.error,
        remoteResult: null,
        planSteps: ['Install scanpy/anndata in local Python: pip install scanpy anndata'],
        notes: 'h5ad_inspect requires local Python with anndata/scanpy installed.',
      }
    }
    return {
      status: 'executed',
      command: 'tier-a:scanpy(anndata-python)',
      commandArgs: [task, inputPath],
      exitCode: 0,
      stdout: JSON.stringify(inspected.data, null, 2),
      stderr: '',
      remoteResult: { task, ...inspected.data, artifacts: [] },
      planSteps: [`Inspected .h5ad AnnData (${inspected.data.nObs} cells x ${inspected.data.nVars} genes).`],
      notes: 'Inspected .h5ad file cleanly using local Python anndata.',
    }
  }

  const rawText = typeof params.matrix_csv === 'string' && params.matrix_csv.trim()
    ? params.matrix_csv
    : inputPath
      ? await readFile(inputPath, { encoding: 'utf8', signal })
      : null
  if (!rawText) throw new Error('Provide input_path (CSV/TSV count matrix) or params.matrix_csv')

  const parsed = parseCountMatrix(rawText, params.orientation || 'genes_by_cells')
  const artifacts = []
  let result

  if (task === 'expression_qc') {
    const qc = runExpressionQc(parsed, params)
    const { passingCellIndices, passingGeneIndices, ...publicQc } = qc
    result = publicQc
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const jsonPath = join(outputDir, 'scanpy-expression-qc.json')
      const jsonText = `${JSON.stringify(publicQc, null, 2)}\n`
      await writeFile(jsonPath, jsonText, 'utf8')
      artifacts.push({ path: jsonPath, sha256: sha256Text(jsonText), bytes: Buffer.byteLength(jsonText, 'utf8') })

      const filteredHeader = ['gene', ...passingCellIndices.map(c => parsed.cells[c])].join(',')
      const filteredRows = passingGeneIndices.map(g => [
        parsed.genes[g],
        ...passingCellIndices.map(c => parsed.matrix[g][c]),
      ].join(','))
      const csvText = `${[filteredHeader, ...filteredRows].join('\n')}\n`
      const csvPath = join(outputDir, 'scanpy-filtered-matrix.csv')
      await writeFile(csvPath, csvText, 'utf8')
      artifacts.push({ path: csvPath, sha256: sha256Text(csvText), bytes: Buffer.byteLength(csvText, 'utf8') })
    }
  } else {
    result = runHvgSelect(parsed, params)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const jsonPath = join(outputDir, 'scanpy-hvg.json')
      const jsonText = `${JSON.stringify(result, null, 2)}\n`
      await writeFile(jsonPath, jsonText, 'utf8')
      artifacts.push({ path: jsonPath, sha256: sha256Text(jsonText), bytes: Buffer.byteLength(jsonText, 'utf8') })
    }
  }

  const finalResult = { task, ...result, artifacts }
  return {
    status: 'executed',
    command: 'tier-a:scanpy',
    commandArgs: [task],
    exitCode: 0,
    stdout: JSON.stringify(finalResult, null, 2),
    stderr: '',
    remoteResult: finalResult,
    planSteps: [
      `Tier A Scanpy task "${task}" executed on ${parsed.genes.length} genes x ${parsed.cells.length} cells (${result.engine}).`,
      ...artifacts.map(a => `Wrote ${a.path} (sha256=${a.sha256.slice(0, 12)}...)`),
    ],
    notes: `Executed Tier A Scanpy task "${task}" deterministically with SHA-256 provenance.`,
  }
}
