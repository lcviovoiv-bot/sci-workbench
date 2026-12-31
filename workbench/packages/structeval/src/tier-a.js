/**
 * Tier A executable engine for StructEval (@sci-workbench/dsh-structeval).
 * Deterministic SVG structural consistency scorer: SVG element histogram,
 * declared viewport/aspect agreement and visible-text overlap are combined
 * into a reproducible 0-100 StructEval scorecard.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['evaluate_svg_structure'])

const SVG_TAGS = new Set(['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'use', 'image', 'marker', 'pattern'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 4) {
  return Number(value.toFixed(digits))
}

function parseSvgStructure(svg) {
  const counts = {}
  for (const match of svg.matchAll(/<([A-Za-z][\w:-]*)\b/g)) {
    const tag = match[1]
    if (!SVG_TAGS.has(tag)) continue
    counts[tag] = (counts[tag] ?? 0) + 1
  }
  const viewBox = svg.match(/viewBox\s*=\s*["']([^"']+)["']/i)
  if (viewBox) {
    const parts = viewBox[1].trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.slice(2).every(Number.isFinite)) return { counts, width: parts[2], height: parts[3] }
  }
  const width = svg.match(/\bwidth\s*=\s*["']([0-9.]+)/i)
  const height = svg.match(/\bheight\s*=\s*["']([0-9.]+)/i)
  return {
    counts,
    width: width ? Number(width[1]) : null,
    height: height ? Number(height[1]) : null,
  }
}

function visibleText(svg) {
  return [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)]
    .map(match => match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
}

function dice(a, b) {
  const left = new Set(a.split(/\s+/).filter(Boolean))
  const right = new Set(b.split(/\s+/).filter(Boolean))
  if (left.size === 0 && right.size === 0) return 1
  if (left.size === 0 || right.size === 0) return 0
  let intersection = 0
  for (const word of left) if (right.has(word)) intersection += 1
  return (2 * intersection) / (left.size + right.size)
}

async function evaluateSvgStructure({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('evaluate_svg_structure requires input_path to a JSON with reference_svg and candidate_svg')
  let parsed
  try {
    parsed = JSON.parse(await readFile(inputPath, 'utf8'))
  } catch (error) {
    throw new Error(`evaluate_svg_structure could not parse input JSON: ${error.message}`)
  }
  if (typeof parsed.reference_svg !== 'string' || typeof parsed.candidate_svg !== 'string') {
    throw new Error('evaluate_svg_structure requires JSON string fields reference_svg and candidate_svg')
  }
  const reference = parseSvgStructure(parsed.reference_svg)
  const candidate = parseSvgStructure(parsed.candidate_svg)
  const tags = [...new Set([...Object.keys(reference.counts), ...Object.keys(candidate.counts)])]
  let diff = 0
  let total = 0
  for (const tag of tags) {
    const a = reference.counts[tag] ?? 0
    const b = candidate.counts[tag] ?? 0
    diff += Math.abs(a - b)
    total += a + b
  }
  const structureScore = total === 0 ? 1 : Math.max(0, 1 - diff / total)
  let aspectScore = 0.5
  if (reference.width && reference.height && candidate.width && candidate.height) {
    const refAspect = reference.width / reference.height
    const candAspect = candidate.width / candidate.height
    aspectScore = Math.max(0, 1 - Math.abs(refAspect - candAspect) / Math.max(refAspect, candAspect))
  }
  const textScore = dice(visibleText(parsed.reference_svg), visibleText(parsed.candidate_svg))
  const score = Math.round((0.6 * structureScore + 0.3 * aspectScore + 0.1 * textScore) * 100)

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'structeval',
    pipName: 'structeval',
    condaName: 'structeval',
  })

  const summary = {
    task: 'evaluate_svg_structure',
    score,
    passed: score >= 70,
    structureScore: round(structureScore),
    aspectScore: round(aspectScore),
    textScore: round(textScore),
    referenceElementCounts: reference.counts,
    candidateElementCounts: candidate.counts,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'structeval_scorecard.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'evaluate_svg_structure',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `StructEval SVG score=${score}/100 (structure=${summary.structureScore}, aspect=${summary.aspectScore}, text=${summary.textScore}); passed=${summary.passed}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'evaluate_svg_structure') return evaluateSvgStructure(ctx)
  throw new Error(`Unsupported StructEval Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
