/**
 * Tier A executable engine for BioGPT (@sci-workbench/dsh-biogpt).
 * Deterministic biomedical acronym expansion: extracts "Label (ABBR)" and
 * "ABBR (Label)" definitions from a text corpus, counts occurrences and writes
 * an auditable abbreviation table for downstream BioGPT prompts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['extract_abbreviations'])

const LEADING_WORDS = new Set(['the', 'a', 'an', 'in', 'of', 'and', 'for', 'this', 'that', 'with', 'from', 'by', 'as', 'to', 'on', 'is', 'are', 'was', 'were', 'we', 'our', 'their', 'its'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function cleanText(input) {
  return String(input ?? '').replace(/\s+/g, ' ').replace(/[.。]+$/, '').trim()
}

function isAbbreviationLabel(label) {
  return label.length >= 2 && label.length <= 8 && /^[A-Z][A-Z0-9-]*$/.test(label)
}

function acceptDefinition(label, abbr) {
  const full = cleanText(label).replace(/^(the|a|an|in|of|at|on|for|from|by|with|within|using|using)\s+/i, '')
  if (!full || !isAbbreviationLabel(abbr)) return null
  if (/^[A-Z]{1,3}$/.test(full) && full !== abbr) return null
  if (full.length < 40) return { abbr, label: full }
  return null
}

function extractDefinitions(text) {
  const found = new Map()
  const patterns = [
    { re: /([A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z][A-Za-z0-9-]*){0,6})\s*\(([A-Z][A-Z0-9-]{1,7})\)/g, labelGroup: 1, abbrGroup: 2 },
    { re: /\b([A-Z][A-Z0-9-]{1,7})\s*\(([^()]{2,40})\)/g, labelGroup: 2, abbrGroup: 1 },
  ]
  for (const { re, labelGroup, abbrGroup } of patterns) {
    let match
    while ((match = re.exec(text)) !== null) {
      const definition = acceptDefinition(match[labelGroup], match[abbrGroup])
      if (!definition) continue
      const key = definition.abbr
      if (!found.has(key)) found.set(key, definition)
    }
  }
  return found
}

function countOccurrences(text, abbr) {
  const re = new RegExp(`(^|[^A-Za-z0-9])${abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^A-Za-z0-9])`, 'g')
  return (text.match(re) ?? []).length
}

async function extractAbbreviations({ inputPath, outputDir, params = {} }) {
  if (typeof params.text === 'string') {
    // Explicit text is useful in tests but the normal path is input_path.
  } else if (!inputPath) {
    throw new Error('extract_abbreviations requires input_path to a .txt/.md text file or params.text')
  }
  const text = typeof params.text === 'string' ? params.text : await readFile(inputPath, 'utf8')
  const found = extractDefinitions(text)
  const abbreviations = [...found.values()].map(def => ({
    abbreviation: def.abbr,
    expansion: def.label,
    occurrences: countOccurrences(text, def.abbr),
  })).sort((a, b) => a.abbreviation.localeCompare(b.abbreviation))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'transformers',
    pipName: 'transformers',
    condaName: 'transformers',
  })
  const summary = {
    task: 'extract_abbreviations',
    abbreviationCount: abbreviations.length,
    scores: abbreviations.map(item => item.occurrences),
    abbreviations,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'biogpt_abbreviations.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const csvPath = join(outputDir, 'biogpt_abbreviations.csv')
    const csvText = `abbreviation,expansion,occurrences\n${abbreviations.map(item => `${item.abbreviation},${JSON.stringify(item.expansion)},${item.occurrences}`).join('\n')}\n`
    await writeFile(csvPath, csvText, 'utf8')
    artifacts.push({ path: csvPath, sha256: sha256(csvText), format: 'csv' })
  }

  return {
    status: 'executed',
    task: 'extract_abbreviations',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Biomedical acronym scan: ${abbreviations.length} abbreviation definitions found in ${text.length} characters. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'extract_abbreviations') return extractAbbreviations(ctx)
  throw new Error(`Unsupported BioGPT Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
