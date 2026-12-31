/**
 * Tier A executable engine for Biomni (@sci-workbench/dsh-biomni).
 * Deterministic biomedical evidence triage: a differential-expression table
 * (gene, log2fc, pvalue) is ranked into up/down regulated candidate genes
 * before an autonomous agent spends time on molecular databases.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['analyze_differential_expression'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function analyzeDifferentialExpression({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('analyze_differential_expression requires input_path to a CSV with gene,log2fc,pvalue')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['gene', 'log2fc', 'pvalue']) {
    if (!table.columns.includes(column)) throw new Error(`analyze_differential_expression CSV must contain column "${column}"`)
  }
  const minAbsLog2fc = Number(params.min_abs_log2fc ?? 1)
  const pThreshold = Number(params.p_threshold ?? 0.05)
  if (!Number.isFinite(minAbsLog2fc) || minAbsLog2fc < 0) throw new Error('min_abs_log2fc must be a non-negative number')
  if (!Number.isFinite(pThreshold) || pThreshold < 0 || pThreshold > 1) throw new Error('p_threshold must be between 0 and 1')

  const genes = []
  for (const row of table.rows) {
    const gene = String(row.gene ?? '').trim()
    const log2fc = Number(row.log2fc)
    const pvalue = Number(row.pvalue)
    if (!gene || !Number.isFinite(log2fc) || !Number.isFinite(pvalue) || pvalue < 0 || pvalue > 1) continue
    genes.push({ gene, log2fc, pvalue })
  }
  if (genes.length === 0) throw new Error('analyze_differential_expression found no valid genes')

  const significant = genes.filter(g => g.pvalue <= pThreshold && Math.abs(g.log2fc) >= minAbsLog2fc)
  const up = significant.filter(g => g.log2fc > 0).sort((a, b) => b.log2fc - a.log2fc)
  const down = significant.filter(g => g.log2fc < 0).sort((a, b) => a.log2fc - b.log2fc)
  const topUp = up.slice(0, 10).map(g => ({ gene: g.gene, log2fc: round(g.log2fc), pvalue: g.pvalue }))
  const topDown = down.slice(0, 10).map(g => ({ gene: g.gene, log2fc: round(g.log2fc), pvalue: g.pvalue }))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'biomni',
    pipName: 'biomni',
    condaName: 'biomni',
  })

  const summary = {
    task: 'analyze_differential_expression',
    geneCount: genes.length,
    significantCount: significant.length,
    upCount: up.length,
    downCount: down.length,
    minAbsLog2fc,
    pThreshold,
    topUp,
    topDown,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'biomni_differential_expression.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const csvPath = join(outputDir, 'biomni_significant_genes.csv')
    const csvText = `gene,log2fc,pvalue,direction\n${[...up, ...down].map(g => `${g.gene},${g.log2fc},${g.pvalue},${g.log2fc > 0 ? 'up' : 'down'}`).join('\n')}\n`
    await writeFile(csvPath, csvText, 'utf8')
    artifacts.push({ path: csvPath, sha256: sha256(csvText), format: 'csv' })
  }

  return {
    status: 'executed',
    task: 'analyze_differential_expression',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Differential expression triage: ${genes.length} genes, ${significant.length} significant (up=${up.length}, down=${down.length}) at |log2FC|>=${minAbsLog2fc}, p<=${pThreshold}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'analyze_differential_expression') return analyzeDifferentialExpression(ctx)
  throw new Error(`Unsupported Biomni Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
