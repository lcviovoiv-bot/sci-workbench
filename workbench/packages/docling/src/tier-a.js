/**
 * Tier A executable engine for Docling (@sci-workbench/dsh-docling).
 * Deterministic Markdown structure recovery: heading outline, tables, fenced
 * code blocks, word counts, DOI references and a normalized JSON artifact.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['parse_markdown_structure'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function loadDocument(inputPath, params) {
  if (typeof params.content === 'string') return params.content
  if (!inputPath) throw new Error('parse_markdown_structure requires input_path to a Markdown .md/.txt file or params.content')
  return readFile(inputPath, 'utf8')
}

async function parseMarkdownStructure({ inputPath, outputDir, params = {} }) {
  const raw = await loadDocument(inputPath, params)
  const text = raw.replace(/^\uFEFF/, '')
  const lines = text.split(/\r?\n/)
  const headings = []
  let inCode = false
  let codeBlocks = 0
  let tableCells = 0
  let tableLines = 0
  const paragraphs = []

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const trimmed = line.trim()
    if (trimmed.startsWith('```')) {
      if (!inCode) codeBlocks += 1
      inCode = !inCode
      continue
    }
    if (inCode) continue
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(trimmed)
    if (heading && !(params['heading'] === false)) {
      headings.push({ level: heading[1].length, text: heading[2].trim(), lineNumber: i + 1 })
    }
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      tableLines += 1
      if (/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(trimmed)) tableCells += 1
    }
    if (trimmed !== '' && !trimmed.startsWith('#') && !trimmed.startsWith('|')) {
      paragraphs.push(trimmed)
    }
  }

  const textWithoutCode = text.replace(/```[\s\S]*?```/g, '')
  const words = textWithoutCode.match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || []
  const doiSet = new Set(text.match(/10\.\d{4,9}\/[^\s)\]"'<>]+/g) || [])
  const outline = headings.map(h => `${'  '.repeat(Math.max(0, h.level - 1))}- ${h.text}`).join('\n')

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'docling',
    pipName: 'docling',
    condaName: 'docling',
  })

  const summary = {
    task: 'parse_markdown_structure',
    tasks: ['parse_markdown_structure'],
    lineCount: lines.length,
    wordCount: words.length,
    charCount: text.length,
    headingCount: headings.length,
    tableCount: Math.max(0, Math.floor(tableLines / 2)),
    tableSeparatorLines: tableCells,
    codeBlockCount: codeBlocks,
    referenceCount: doiSet.size,
    title: headings[0]?.text ?? null,
    outlineCount: outline ? outline.split('\n').length : 0,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const structured = {
      title: summary.title,
      outline: headings,
      references: [...doiSet],
      metrics: summary,
    }
    const jsonPath = join(outputDir, 'docling_structure.json')
    const jsonText = `${JSON.stringify(structured, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const mdPath = join(outputDir, 'docling_outline.md')
    const mdText = `${outline ? `# Outline\n\n${outline}\n` : '# Outline\n\n(no headings)\n'}\n`
    await writeFile(mdPath, mdText, 'utf8')
    artifacts.push({ path: mdPath, sha256: sha256(mdText), format: 'md' })
  }

  return {
    status: 'executed',
    task: 'parse_markdown_structure',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Parsed ${summary.lineCount} lines, ${summary.headingCount} headings, ${summary.tableCount} tables, ${summary.referenceCount} references and ${summary.codeBlockCount} code blocks. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'parse_markdown_structure') return parseMarkdownStructure(ctx)
  throw new Error(`Unsupported Docling Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
