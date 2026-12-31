/**
 * Tier A executable engine for AutoViz (@sci-workbench/dsh-autoviz).
 * Deterministic tabular profiling profile: inferred types, missing counts,
 * numeric summary (mean, quantiles, IQR outliers), Pearson correlation and a
 * Markdown profiling report for rapid data quality.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['profile_csv'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

function numeric(values) {
  const out = []
  for (const value of values) {
    if (value === '' || value === null || value === undefined) continue
    const n = typeof value === 'number' ? value : Number(value)
    if (Number.isFinite(n)) out.push(n)
  }
  return out
}

function quantile(sorted, q) {
  if (sorted.length === 0) return null
  const pos = (sorted.length - 1) * q
  const lower = Math.floor(pos)
  const upper = Math.ceil(pos)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (pos - lower)
}

function pearson(x, y) {
  const n = Math.min(x.length, y.length)
  if (n < 2) return null
  const mx = x.reduce((sum, v) => sum + v, 0) / n
  const my = y.reduce((sum, v) => sum + v, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i += 1) {
    sxy += (x[i] - mx) * (y[i] - my)
    sxx += (x[i] - mx) ** 2
    syy += (y[i] - my) ** 2
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null
}

async function profileCsv({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('profile_csv requires input_path to a CSV file')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  if (table.columns.length === 0) throw new Error('profile_csv received an empty CSV')
  if (table.rows.length === 0) throw new Error('profile_csv requires at least one data row')

  const columnCount = table.columns.length
  const rowCount = table.rows.length
  const profiles = []
  const numericColumns = {}
  const missingCells = table.rows.reduce((total, row) => total + table.columns.filter((col) => {
    const value = row[col]
    return value === '' || value === null || value === undefined
  }).length, 0)

  for (const column of table.columns) {
    const values = table.rows.map(row => row[column])
    const nonEmpty = values.filter(value => value !== '' && value !== null && value !== undefined)
    const numbers = numeric(values)
    const isNumeric = nonEmpty.length > 0 && numbers.length / nonEmpty.length >= 0.8
    if (isNumeric) {
      const sorted = [...numbers].sort((a, b) => a - b)
      const mean = numbers.reduce((sum, v) => sum + v, 0) / numbers.length
      const variance = numbers.reduce((sum, v) => sum + (v - mean) ** 2, 0) / numbers.length
      const q1 = quantile(sorted, 0.25)
      const q3 = quantile(sorted, 0.75)
      const iqr = q3 - q1
      const lowCount = numbers.filter(v => v < q1 - 1.5 * iqr).length
      const highCount = numbers.filter(v => v > q3 + 1.5 * iqr).length
      numericColumns[column] = numbers
      profiles.push({
        column,
        type: 'numeric',
        count: numbers.length,
        missingCount: rowCount - numbers.length,
        mean: round(mean),
        stdDev: round(Math.sqrt(variance)),
        min: sorted[0],
        q1: round(q1),
        median: round(quantile(sorted, 0.5)),
        q3: round(q3),
        max: sorted[sorted.length - 1],
        iqrCount: lowCount + highCount,
      })
    } else {
      const counts = new Map()
      for (const value of values) {
        if (value === '' || value === null || value === undefined) continue
        const key = String(value)
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      profiles.push({
        column,
        type: 'categorical',
        categorical: true,
        missingCount: rowCount - nonEmpty.length,
        uniqueCount: counts.size,
        mode: top,
      })
    }
  }

  const numericPairs = []
  const names = Object.keys(numericColumns)
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const a = numericColumns[names[i]]
      const b = numericColumns[names[j]]
      const n = Math.min(a.length, b.length)
      const r = pearson(a.slice(0, n), b.slice(0, n))
      if (r !== null) numericPairs.push({ a: names[i], b: names[j], r: round(r) })
    }
  }
  numericPairs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r))

  const seenRows = new Set()
  let duplicateRows = 0
  for (const row of table.rows) {
    const key = table.columns.map(column => JSON.stringify(row[column] ?? '')).join('|')
    if (seenRows.has(key)) duplicateRows += 1
    else seenRows.add(key)
  }
  const totalCells = rowCount * columnCount
  const missingFields = missingCells
  const qualityScore = round(1 - (missingCells + duplicateRows) / Math.max(1, totalCells), 4)

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'autoviz',
    pipName: 'autoviz',
    condaName: 'autoviz',
  })

  const summary = {
    task: 'profile_csv',
    rowCount,
    columnCount,
    numericColumns: names.length,
    categoricalColumns: rowCount > 0 ? columnCount - names.length : 0,
    missingFields,
    duplicateRows,
    qualityScore,
    profiles,
    topCorrelations: numericPairs.slice(0, 10),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'autoviz_profile.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const reportLines = [
      '# AutoViz Data Profile',
      '',
      `- Rows: ${summary.rowCount}`,
      `- Columns: ${summary.columnCount}`,
      `- Numeric: ${summary.numericColumns}`,
      `- Categorical: ${summary.categoricalColumns}`,
      `- Missing cells: ${summary.missingFields}`,
      `- Duplicate rows: ${summary.duplicateRows}`,
      `- Quality score: ${summary.qualityScore}`,
      '',
      '| Column | Type | Missing | Summary |',
      '| --- | --- | ---: | --- |',
      ...profiles.map(p => p.type === 'numeric'
        ? `| ${p.column} | numeric | ${p.missingCount} | mean=${p.mean}, std=${p.stdDev}, min=${p.min}, max=${p.max}, iqrOutliers=${p.iqrCount} |`
        : `| ${p.column} | categorical | ${p.missingCount} | unique=${p.uniqueCount}, mode=${p.mode} |`),
      '',
    ]
    const mdPath = join(outputDir, 'autoviz_profile.md')
    const mdText = reportLines.join('\n')
    await writeFile(mdPath, mdText, 'utf8')
    artifacts.push({ path: mdPath, sha256: sha256(mdText), format: 'md' })
  }

  return {
    status: 'executed',
    task: 'profile_csv',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `AutoViz profile: ${rowCount} rows x ${columnCount} columns, ${names.length} numeric fields, quality=${qualityScore}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'profile_csv') return profileCsv(ctx)
  throw new Error(`Unsupported AutoViz Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
