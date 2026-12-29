/**
 * Tier A executable engine for Cleanlab (@sci-workbench/dsh-ai4s-cleanlab).
 * Implements deterministic Confident Learning label-issue detection and dataset
 * health scoring on scientific classification tables with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'detect_label_issues',
  'dataset_health_summary',
])

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function parseDelimitedRecords(rawText) {
  const lines = String(rawText ?? '').trim().split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length < 2) {
    throw new Error('Input table must contain a header row and at least 1 data row.')
  }
  const sep = lines[0].includes('\t') ? '\t' : ','
  const header = lines[0].split(sep).map(s => s.trim())
  const idIdx = header.findIndex(h => h.toLowerCase() === 'id' || h.toLowerCase() === 'sample_id')
  const labelIdx = header.findIndex(h => h.toLowerCase() === 'label' || h.toLowerCase() === 'given_label')
  if (labelIdx < 0) {
    throw new Error('Input table must contain a "label" (or "given_label") column.')
  }
  const probCols = header
    .map((h, idx) => ({ h, idx }))
    .filter(({ h, idx }) => idx !== idIdx && idx !== labelIdx && (h.startsWith('prob_') || h.startsWith('p_')))
  if (probCols.length < 2) {
    throw new Error('Input table must contain at least 2 probability columns prefixed with "prob_" or "p_".')
  }
  const classNames = probCols.map(({ h }) => h.replace(/^(?:prob_|p_)/, ''))

  const records = []
  for (let r = 1; r < lines.length; r += 1) {
    const parts = lines[r].split(sep).map(s => s.trim())
    if (parts.length !== header.length) {
      throw new Error(`Row ${r + 1} has ${parts.length} columns; expected ${header.length}.`)
    }
    const probs = {}
    for (let c = 0; c < probCols.length; c += 1) {
      const val = Number(parts[probCols[c].idx])
      if (!Number.isFinite(val) || val < 0) {
        throw new Error(`Invalid probability "${parts[probCols[c].idx]}" at row ${r + 1}.`)
      }
      probs[classNames[c]] = val
    }
    records.push({
      id: idIdx >= 0 ? parts[idIdx] : `row_${r}`,
      label: parts[labelIdx],
      probs,
    })
  }
  return { classNames, records }
}

function normalizeRecords(rawRecords, explicitClasses) {
  if (!Array.isArray(rawRecords) || rawRecords.length === 0) {
    throw new Error('Provide params.records array or input_path CSV/TSV with label and prob_* columns.')
  }
  let classNames = Array.isArray(explicitClasses) && explicitClasses.length >= 2
    ? explicitClasses.map(String)
    : null

  if (!classNames) {
    const firstProbs = rawRecords[0]?.probs
    if (Array.isArray(firstProbs)) {
      classNames = firstProbs.map((_, i) => String(i))
    } else if (firstProbs && typeof firstProbs === 'object') {
      classNames = Object.keys(firstProbs)
    } else {
      throw new Error('Each record must include a "probs" array or object mapping class names to probabilities.')
    }
  }
  if (classNames.length < 2) {
    throw new Error('Confident Learning requires at least 2 classes.')
  }

  const warnings = []
  let renormalizedCount = 0
  const normalized = rawRecords.map((rec, idx) => {
    const id = String(rec?.id ?? `row_${idx + 1}`)
    const label = String(rec?.label ?? '')
    if (!classNames.includes(label)) {
      throw new Error(`Record "${id}" has label "${label}" not found in classes [${classNames.join(', ')}].`)
    }
    const rawVec = Array.isArray(rec.probs)
      ? rec.probs.map(Number)
      : classNames.map(c => Number(rec.probs?.[c]))
    if (rawVec.length !== classNames.length || rawVec.some(v => !Number.isFinite(v) || v < 0)) {
      throw new Error(`Record "${id}" has invalid probability vector.`)
    }
    const sum = rawVec.reduce((a, b) => a + b, 0)
    if (sum <= 0) throw new Error(`Record "${id}" probability vector sums to 0.`)
    const probs = Math.abs(sum - 1) > 1e-3
      ? (renormalizedCount += 1, rawVec.map(v => v / sum))
      : rawVec
    return { id, label, labelIndex: classNames.indexOf(label), probs }
  })

  if (renormalizedCount > 0) {
    warnings.push(`Renormalized probability vectors on ${renormalizedCount} record(s) whose sum differed from 1.0.`)
  }
  return { classNames, records: normalized, warnings }
}

function runConfidentLearning({ classNames, records, warnings }, params) {
  const k = classNames.length
  const classSums = new Array(k).fill(0)
  const classCounts = new Array(k).fill(0)

  for (const rec of records) {
    classSums[rec.labelIndex] += rec.probs[rec.labelIndex]
    classCounts[rec.labelIndex] += 1
  }

  // Confident Learning per-class threshold t_j = mean_{i: y_i = j} p(y=j | x_i)
  const classThresholds = classNames.map((cls, j) => ({
    className: cls,
    count: classCounts[j],
    threshold: classCounts[j] > 0 ? Number((classSums[j] / classCounts[j]).toFixed(4)) : 0.5,
  }))

  const minConfidenceFallback = Number.isFinite(params.self_confidence_cutoff)
    ? params.self_confidence_cutoff
    : 0.4

  const scored = records.map(rec => {
    const selfConfidence = rec.probs[rec.labelIndex]
    let bestIdx = 0
    let bestProb = -1
    let maxOtherProb = -1
    let entropy = 0
    for (let j = 0; j < k; j += 1) {
      const p = rec.probs[j]
      if (p > bestProb) { bestProb = p; bestIdx = j }
      if (j !== rec.labelIndex && p > maxOtherProb) maxOtherProb = p
      if (p > 0) entropy -= p * Math.log2(p)
    }
    const normalizedMargin = selfConfidence - maxOtherProb
    const suggestedThreshold = classThresholds[bestIdx].threshold
    const isLabelIssue = (bestIdx !== rec.labelIndex && bestProb >= suggestedThreshold)
      || (bestIdx !== rec.labelIndex && selfConfidence < minConfidenceFallback && bestProb >= 0.5)

    return {
      id: rec.id,
      givenLabel: rec.label,
      suggestedLabel: classNames[bestIdx],
      selfConfidence: Number(selfConfidence.toFixed(4)),
      suggestedProb: Number(bestProb.toFixed(4)),
      normalizedMargin: Number(normalizedMargin.toFixed(4)),
      entropyBits: Number(entropy.toFixed(4)),
      isLabelIssue,
    }
  })

  const rankedIssues = scored
    .filter(s => s.isLabelIssue)
    .sort((a, b) => a.selfConfidence - b.selfConfidence || a.normalizedMargin - b.normalizedMargin)

  const issueRate = Number((rankedIssues.length / records.length).toFixed(4))
  const overallHealthScore = Number((1 - issueRate).toFixed(4))

  return {
    classNames,
    classThresholds,
    totalSamples: records.length,
    issueCount: rankedIssues.length,
    issueRate,
    overallHealthScore,
    warnings,
    issues: rankedIssues,
    allScores: scored,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Cleanlab Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  let parsed
  if (inputPath) {
    const raw = await readFile(inputPath, { encoding: 'utf8', signal })
    const fromTable = parseDelimitedRecords(raw)
    parsed = normalizeRecords(fromTable.records, fromTable.classNames)
  } else {
    parsed = normalizeRecords(params.records, params.classes)
  }

  const cl = runConfidentLearning(parsed, params)
  const artifacts = []
  let result

  if (task === 'detect_label_issues') {
    const maxReturn = Number.isInteger(params.max_issues) && params.max_issues >= 1 ? params.max_issues : 100
    result = {
      task: 'detect_label_issues',
      engine: 'builtin-confident-learning',
      totalSamples: cl.totalSamples,
      issueCount: cl.issueCount,
      issueRate: cl.issueRate,
      overallHealthScore: cl.overallHealthScore,
      classThresholds: cl.classThresholds,
      warnings: cl.warnings,
      issues: cl.issues.slice(0, maxReturn),
    }
  } else {
    const perClass = cl.classThresholds.map(ct => {
      const clsIssues = cl.issues.filter(i => i.givenLabel === ct.className).length
      return {
        className: ct.className,
        sampleCount: ct.count,
        issueCount: clsIssues,
        issueRate: ct.count > 0 ? Number((clsIssues / ct.count).toFixed(4)) : 0,
        confidentThreshold: ct.threshold,
      }
    })
    const confusionMap = new Map()
    for (const iss of cl.issues) {
      const key = `${iss.givenLabel} -> ${iss.suggestedLabel}`
      confusionMap.set(key, (confusionMap.get(key) || 0) + 1)
    }
    const topConfusionPairs = [...confusionMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([pair, count]) => ({ pair, count }))
    const nonZeroCounts = perClass.map(c => c.sampleCount).filter(n => n > 0)
    const imbalanceRatio = nonZeroCounts.length >= 2
      ? Number((Math.max(...nonZeroCounts) / Math.min(...nonZeroCounts)).toFixed(2))
      : 1

    result = {
      task: 'dataset_health_summary',
      engine: 'builtin-confident-learning',
      totalSamples: cl.totalSamples,
      issueCount: cl.issueCount,
      issueRate: cl.issueRate,
      overallHealthScore: cl.overallHealthScore,
      imbalanceRatio,
      perClass,
      topConfusionPairs,
      warnings: cl.warnings,
    }
  }

  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, `cleanlab-${task}.json`)
    const jsonText = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({
      path: jsonPath,
      sha256: sha256Text(jsonText),
      bytes: Buffer.byteLength(jsonText, 'utf8'),
    })
    if (task === 'detect_label_issues') {
      const csvLines = ['id,given_label,suggested_label,self_confidence,suggested_prob,normalized_margin,entropy_bits']
      for (const iss of cl.issues) {
        csvLines.push([
          iss.id,
          iss.givenLabel,
          iss.suggestedLabel,
          iss.selfConfidence,
          iss.suggestedProb,
          iss.normalizedMargin,
          iss.entropyBits,
        ].join(','))
      }
      const csvText = `${csvLines.join('\n')}\n`
      const csvPath = join(outputDir, 'cleanlab-label-issues.csv')
      await writeFile(csvPath, csvText, 'utf8')
      artifacts.push({
        path: csvPath,
        sha256: sha256Text(csvText),
        bytes: Buffer.byteLength(csvText, 'utf8'),
      })
    }
  }

  return {
    status: 'executed',
    remoteResult: {
      ...result,
      artifacts,
    },
    planSteps: [`Executed Cleanlab Tier A task "${task}" (${cl.issueCount}/${cl.totalSamples} label issues flagged)`],
    notes: `Cleanlab Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
