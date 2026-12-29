/**
 * Tier A executable engine for PaperQA2 (@sci-workbench/dsh-ai4s-paperqa2).
 * Supports PaperQA2 CLI spec generation and deterministic structured literature
 * evidence-matrix synthesis (Markdown + CSV + JSON + citation coverage audit).
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_paperqa_spec',
  'extract_evidence_matrix',
])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function escapeMd(val) {
  return String(val ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
}

function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ')
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function buildPaperqaSpec(params) {
  const question = String(params.question || '').trim()
  if (!question) throw new Error('Provide params.question for PaperQA2.')
  const paperDir = String(params.paper_directory || './papers').trim()
  const evidenceK = Number.isInteger(params.evidence_k) && params.evidence_k >= 1 ? params.evidence_k : 10
  const maxSources = Number.isInteger(params.answer_max_sources) && params.answer_max_sources >= 1 ? params.answer_max_sources : 5

  return {
    task: 'build_paperqa_spec',
    engine: 'builtin-paperqa2-spec',
    question,
    paperDirectory: paperDir,
    evidenceK,
    answerMaxSources: maxSources,
    cliRecipe: {
      command: 'pqa',
      args: [
        '--settings', 'high_quality',
        '--paper_directory', paperDir,
        '--evidence_k', String(evidenceK),
        '--answer_max_sources', String(maxSources),
        'ask', question,
      ],
    },
  }
}

function extractEvidenceMatrix(papers) {
  if (!Array.isArray(papers) || papers.length === 0) {
    throw new Error('Provide non-empty params.papers array or input_path JSON.')
  }
  const seen = new Set()
  const deduped = []
  let duplicatesRemoved = 0

  for (let i = 0; i < papers.length; i += 1) {
    const p = papers[i] || {}
    const key = String(p.doi || p.title || `paper_${i + 1}`).trim().toLowerCase()
    if (seen.has(key)) {
      duplicatesRemoved += 1
      continue
    }
    seen.add(key)
    deduped.push({
      id: String(p.id || `P${deduped.length + 1}`),
      title: String(p.title || '').trim(),
      year: p.year ?? null,
      method: String(p.method || '').trim(),
      dataset: String(p.dataset || '').trim(),
      metric: String(p.metric || '').trim(),
      value: p.value !== undefined && p.value !== null ? String(p.value).trim() : '',
      limitation: String(p.limitation || '').trim(),
      doi: String(p.doi || '').trim(),
    })
  }

  const withDoi = deduped.filter(p => p.doi.length > 0).length
  const withQuantitativeResult = deduped.filter(p => p.metric.length > 0 && p.value.length > 0).length

  const mdLines = [
    '| ID | Title | Year | Method | Dataset | Metric & Value | Limitation | DOI |',
    '| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |',
  ]
  const csvLines = ['id,title,year,method,dataset,metric,value,limitation,doi']
  for (const p of deduped) {
    const mv = p.metric && p.value ? `${p.metric}: ${p.value}` : (p.value || p.metric)
    mdLines.push(`| ${escapeMd(p.id)} | ${escapeMd(p.title)} | ${escapeMd(p.year ?? '')} | ${escapeMd(p.method)} | ${escapeMd(p.dataset)} | ${escapeMd(mv)} | ${escapeMd(p.limitation)} | ${escapeMd(p.doi)} |`)
    csvLines.push([p.id, p.title, p.year ?? '', p.method, p.dataset, p.metric, p.value, p.limitation, p.doi].map(csvCell).join(','))
  }

  return {
    task: 'extract_evidence_matrix',
    engine: 'builtin-paperqa2-matrix',
    paperCount: deduped.length,
    duplicatesRemoved,
    citationCoveragePct: Number(((withDoi / deduped.length) * 100).toFixed(2)),
    quantitativeCoveragePct: Number(((withQuantitativeResult / deduped.length) * 100).toFixed(2)),
    markdownTable: `${mdLines.join('\n')}\n`,
    csvText: `${csvLines.join('\n')}\n`,
    rows: deduped,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported PaperQA2 Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_paperqa_spec') {
    result = buildPaperqaSpec(params)
  } else {
    let papers = Array.isArray(params.papers) ? params.papers : null
    if (!papers && inputPath) {
      papers = JSON.parse(await readFile(inputPath, { encoding: 'utf8', signal }))
    }
    result = extractEvidenceMatrix(papers)
    if (outputDir) {
      await mkdir(outputDir, { recursive: true })
      const mdPath = join(outputDir, 'evidence-matrix.md')
      await writeFile(mdPath, result.markdownTable, 'utf8')
      artifacts.push({ path: mdPath, sha256: sha256Text(result.markdownTable), bytes: Buffer.byteLength(result.markdownTable, 'utf8') })

      const csvPath = join(outputDir, 'evidence-matrix.csv')
      await writeFile(csvPath, result.csvText, 'utf8')
      artifacts.push({ path: csvPath, sha256: sha256Text(result.csvText), bytes: Buffer.byteLength(result.csvText, 'utf8') })
    }
  }

  return {
    status: 'executed',
    remoteResult: { ...result, artifacts },
    planSteps: [`Executed PaperQA2 Tier A task "${task}"`],
    notes: `PaperQA2 Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
