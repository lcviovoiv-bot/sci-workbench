/**
 * Tier A executable engine for Scientific Agent Skills
 * (@sci-workbench/dsh-scientific-agent-skills).
 * Deterministic skill-catalog audit: reads skills.json (or a Markdown skill
 * index) and reports duplicates, missing descriptions, categories and a
 * searchable normalized manifest for the research agent.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['audit_skill_registry'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function loadRegistry(inputPath) {
  if (!inputPath) throw new Error('audit_skill_registry requires input_path to skills.json or a Markdown skill index')
  const text = await readFile(inputPath, 'utf8')
  if (inputPath.trim().toLowerCase().endsWith('.json')) {
    try {
      const parsed = JSON.parse(text)
      return Array.isArray(parsed) ? parsed : parsed.skills ?? []
    } catch (error) {
      throw new Error(`audit_skill_registry could not parse skills JSON: ${error.message}`)
    }
  }
  const skills = []
  for (const line of text.split(/\r?\n/)) {
    const heading = /^#{2,4}\s+(.+?)\s*$/.exec(line.trim())
    if (heading) skills.push({ name: heading[1].trim(), description: '' })
  }
  return skills
}

async function auditSkillRegistry({ inputPath, outputDir, params = {} }) {
  const rawSkills = await loadRegistry(inputPath)
  if (!Array.isArray(rawSkills)) throw new Error('audit_skill_registry requires a skills array')
  const seen = new Set()
  const invalid = []
  const duplicates = []
  const skills = []
  for (const [index, raw] of rawSkills.entries()) {
    if (!raw || typeof raw !== 'object') {
      invalid.push({ index, reason: 'not-an-object' })
      continue
    }
    const name = String(raw.name ?? raw.title ?? '').trim()
    const description = String(raw.description ?? '').trim()
    if (!name || !description) {
      invalid.push({ index, name: name || null, reason: !name ? 'missing-name' : 'missing-description' })
      continue
    }
    if (seen.has(name)) {
      duplicates.push(name)
      continue
    }
    seen.add(name)
    skills.push({
      name,
      description,
      tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
      category: raw.category ? String(raw.category) : 'general',
    })
  }

  const categories = {}
  for (const skill of skills) categories[skill.category] = (categories[skill.category] ?? 0) + 1
  const tags = typeof params.tag === 'string' ? skills.filter(skill => skill.tags.includes(params.tag)) : []

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'scientific-agent-skills',
    pipName: 'scientific-agent-skills',
    condaName: 'scientific-agent-skills',
  })

  const summary = {
    task: 'audit_skill_registry',
    rawCount: rawSkills.length,
    validCount: skills.length,
    invalidCount: invalid.length,
    duplicateNames: duplicates,
    categories,
    skills,
    filteredByTag: typeof params.tag === 'string' ? { tag: params.tag, count: tags.length, names: tags.map(skill => skill.name) } : null,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'scientific_agent_skills_registry.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'audit_skill_registry',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Skill registry audit: ${summary.validCount}/${summary.rawCount} valid skills, ${duplicates.length} duplicate names, ${invalid.length} invalid rows. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'audit_skill_registry') return auditSkillRegistry(ctx)
  throw new Error(`Unsupported Scientific Agent Skills Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
