/**
 * Tier A executable engine for iText2KG (@sci-workbench/dsh-itext2kg).
 * Deterministic sentence co-occurrence graph graph: text entities are
 * light, normalized mention anchors and edges are emitted as a Neo4j-style
 * node/edge JSON for incremental knowledge-graph.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['extract_cooccurrence_graph'])

const STOPWORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'We', 'Our', 'In', 'An', 'For', 'It', 'With', 'During',
  'As', 'Because', 'However', 'If', 'Some', 'Many', 'All', 'Their', 'Their', 'One', 'Two', 'Three',
  'A', 'Figure', 'Table', 'Section', 'Results', 'Results', 'Methods', 'Conclusion', 'Conclusions',
])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function entitiesOf(sentence) {
  const tokens = sentence.match(/[A-Z][A-Za-z0-9-]{1,}/g) ?? []
  return [...new Set(tokens.filter(token => !STOPWORDS.has(token)))]
}

async function extractCooccurrenceGraph({ inputPath, outputDir, params = {} }) {
  let text = typeof params.text === 'string' ? params.text : null
  if (text === null && inputPath) text = await readFile(inputPath, 'utf8')
  if (text === null) throw new Error('extract_cooccurrence_graph requires input_path to a text file or params.text')
  const minCount = Math.max(1, Math.floor(Number(params.min_count ?? 1)))
  if (!Number.isFinite(minCount)) throw new Error('min_count must be a finite integer')

  const sentences = text.split(/[.!?。！？]+\s*/).map(sentence => sentence.trim()).filter(Boolean)
  const edgeCounts = new Map()
  const nodeCounts = new Map()
  for (const sentence of sentences) {
    const entities = entitiesOf(sentence).sort()
    for (const entity of entities) nodeCounts.set(entity, (nodeCounts.get(entity) ?? 0) + 1)
    for (let i = 0; i < entities.length; i += 1) {
      for (let j = i + 1; j < entities.length; j += 1) {
        const key = `${entities[i]}\u0000${entities[j]}`
        edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1)
      }
    }
  }
  const edges = [...edgeCounts.entries()]
    .map(([key, count]) => {
      const [source, target] = key.split('\u0000')
      return { source, target, count }
    })
    .filter(edge => edge.count >= minCount)
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
  const nodes = [...nodeCounts.entries()]
    .map(([id, count]) => ({ id, degree: count }))
    .sort((a, b) => b.degree - a.degree || a.id.localeCompare(b.id))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'itext2kg',
    pipName: 'itext2kg',
    condaName: 'itext2kg',
  })

  const summary = {
    task: 'extract_cooccurrence_graph',
    sentenceCount: sentences.length,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    topNodes: nodes.slice(0, 10),
    topEdges: edges.slice(0, 10),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'itext2kg_knowledge_graph.json')
    const jsonText = `${JSON.stringify({ nodes, edges, summary }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'extract_cooccurrence_graph',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `iText2KG graph: ${summary.nodeCount} entities, ${summary.edgeCount} co-occurrence edges from ${summary.sentenceCount} sentences. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'extract_cooccurrence_graph') return extractCooccurrenceGraph(ctx)
  throw new Error(`Unsupported iText2KG Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
