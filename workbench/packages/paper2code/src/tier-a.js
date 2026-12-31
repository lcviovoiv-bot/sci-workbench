/**
 * Tier A executable engine for Paper2Code (@sci-workbench/dsh-paper2code).
 * Deterministic paper-to-repository blueprint extractor: headings, fenced code
 * snippets, tables, reproduction links and the extracted algorithm headings
 * from a Markdown paper, emitted as a structured code-generation blueprint.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['extract_paper_blueprint'])

async function loadPaper(inputPath, params) {
  if (typeof params.content === 'string') return params.content
  if (!inputPath) throw new Error('extract_paper_blueprint requires input_path to a Markdown .md file or params.content')
  return readFile(inputPath, 'utf8')
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function extractPaperBlueprint({ inputPath, outputDir, params = {} }) {
  const text = (await loadPaper(inputPath, params)).replace(/^\uFEFF/, '')
  const lines = text.split(/\r?\n/)
  const headings = []
  const codeBlocks = []
  let inCode = false
  let fenceLanguage = ''
  let codeLines = []
  let tableCount = 0
  let inTable = false

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const trimmed = line.trim()
    const fence = /^```\s*([\w+-]*)\s*$/.exec(trimmed)
    if (fence) {
      if (!inCode) {
        inCode = true
        fenceLanguage = fence[1] || 'text'
        codeLines = []
      } else {
        inCode = false
        codeBlocks.push({ language: fenceLanguage, lines: codeLines.length, bytes: codeLines.join('\n').length })
      }
      continue
    }
    if (inCode) {
      codeLines.push(line)
      continue
    }
    const heading = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(trimmed)
    if (heading) headings.push({ level: heading[1].length, text: heading[2].trim(), lineNumber: i + 1 })
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      if (!inTable) {
        inTable = true
        tableCount += 1
      }
    } else {
      inTable = false
    }
  }

  const languages = [...new Set(codeBlocks.map(block => block.language))]
  const repoLinks = [...new Set(text.match(/https?:\/\/[^\s)]+/g) ?? [])]
  const keywords = ['heading', 'algorithm', 'implementation', 'experiment', 'benchmark', 'reproduc', 'data', 'code']
  const reproducibilitySignals = keywords.filter(keyword => text.toLowerCase().includes(keyword))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'paper2code',
    pipName: 'paper2code',
    condaName: 'paper2code',
  })

  const summary = {
    task: 'extract_paper_blueprint',
    headingCount: headings.length,
    codeBlockCount: codeBlocks.length,
    codeLanguages: languages,
    tableCount,
    repositoryUrlCount: repoLinks.length,
    repositoryUrls: repoLinks.slice(0, 20),
    reproducibilitySignals,
    blueprintReadiness: headings.length > 0 && codeBlocks.length > 0 ? 'ready' : 'partial',
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'paper2code_blueprint.json')
    const jsonText = `${JSON.stringify({ summary, headings, codeBlocks }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const mdPath = join(outputDir, 'paper2code_blueprint.md')
    const mdText = [
      '# Paper2Code Blueprint',
      '',
      ...headings.map((heading) => `${'#'.repeat(Math.min(6, heading.level))} ${heading.text}`),
      '',
      `Code blocks: ${summary.codeBlockCount}, languages: ${summary.codeLanguages.join(', ') || 'none'}`,
      '',
    ].join('\n')
    await writeFile(mdPath, mdText, 'utf8')
    artifacts.push({ path: mdPath, sha256: sha256(mdText), format: 'md' })
  }

  return {
    status: 'executed',
    task: 'extract_paper_blueprint',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Paper2Code blueprint: ${summary.headingCount} headings, ${summary.codeBlockCount} code blocks, ${summary.repositoryUrlCount} repository links, readiness=${summary.blueprintReadiness}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'extract_paper_blueprint') return extractPaperBlueprint(ctx)
  throw new Error(`Unsupported Paper2Code Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
