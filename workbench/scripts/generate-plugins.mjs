#!/usr/bin/env node
/**
 * Generate self-contained DSH 0.4.x plugins for every `open-source` project in
 * `workbench/inventory/ai4s-projects.json`, mirror SVG icons into `workbench/market/icons/`,
 * and update `workbench/market/index.json` while preserving the 4 core `sci-*` MVP entries.
 */

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const REPO_ROOT = resolve(WORKBENCH_DIR, '..')
const INVENTORY_PATH = join(WORKBENCH_DIR, 'inventory', 'ai4s-projects.json')
const CORE_MVP_PACKAGES = new Set(['sci-brand', 'sci-cost-guard', 'sci-plot', 'sci-workbench-profile'])
const CORE_MVP_PACKAGE_NAMES = new Set([
  '@sci-workbench/dsh-brand',
  '@sci-workbench/dsh-cost-guard',
  '@sci-workbench/dsh-sci-plot',
  '@sci-workbench/dsh-sci-profile',
])
const PACKAGES_DIR = join(WORKBENCH_DIR, 'packages')
const MARKET_DIR = join(WORKBENCH_DIR, 'market')
const MARKET_ICONS_DIR = join(MARKET_DIR, 'icons')
const MARKET_INDEX_PATH = join(MARKET_DIR, 'index.json')

const REPO_URL = 'https://github.com/lcviovoiv-bot/sci-workbench'
const DSH_ENGINES = '>=0.4.0-alpha.1'
const PUBLISH_TIMESTAMP = 1798430400

const DISCIPLINE_CATEGORIES = {
  'general-science': { title: { en: 'General Science', zh: '泛科研通用' } },
  'lab-ops': { title: { en: 'Lab Management', zh: '课题组管控' } },
  bioinformatics: { title: { en: 'Bioinformatics', zh: '生信组学' } },
  chemistry: { title: { en: 'Chemistry & Spectra', zh: '化学波谱' } },
  materials: { title: { en: 'Materials Science', zh: '材料科学' } },
  'physics-astronomy': { title: { en: 'Physics & Astronomy', zh: '物理天文' } },
  'earth-climate': { title: { en: 'Earth & Climate', zh: '地球气候' } },
  'sciml-compute': { title: { en: 'SciML & Computing', zh: '科学计算' } },
  'scientific-agents': { title: { en: 'Scientific Agents', zh: '科研智能体' } },
  'literature-knowledge': { title: { en: 'Literature & Knowledge', zh: '文献知识图谱' } },
  'benchmarks-data': { title: { en: 'Benchmarks & Datasets', zh: '基准与数据集' } },
}

const DISCIPLINE_VISUALS = {
  bioinformatics: {
    stroke: '#10b981',
    accentA: '#34d399',
    accentB: '#38bdf8',
    glyph: '<path d="M22 18c8 6 12 8 20 14M42 18c-8 6-12 8-20 14M22 32c8 6 12 8 20 14M42 32c-8 6-12 8-20 14" stroke="#34d399" stroke-width="2.6" stroke-linecap="round"/><circle cx="22" cy="18" r="2.8" fill="#38bdf8"/><circle cx="42" cy="32" r="2.8" fill="#38bdf8"/><circle cx="22" cy="46" r="2.8" fill="#38bdf8"/>',
  },
  chemistry: {
    stroke: '#f59e0b',
    accentA: '#fbbf24',
    accentB: '#38bdf8',
    glyph: '<polygon points="32,17 44,24 44,38 32,45 20,38 20,24" stroke="#fbbf24" stroke-width="2.5" fill="none"/><circle cx="32" cy="31" r="5" stroke="#38bdf8" stroke-width="2.2"/>',
  },
  materials: {
    stroke: '#8b5cf6',
    accentA: '#a78bfa',
    accentB: '#38bdf8',
    glyph: '<polygon points="32,16 46,24 46,40 32,48 18,40 18,24" stroke="#a78bfa" stroke-width="2.2" fill="none"/><path d="M32 16v32M18 24l28 16M46 24L18 40" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>',
  },
  'physics-astronomy': {
    stroke: '#06b6d4',
    accentA: '#22d3ee',
    accentB: '#f472b6',
    glyph: '<ellipse cx="32" cy="32" rx="15" ry="6" transform="rotate(-30 32 32)" stroke="#22d3ee" stroke-width="2.1"/><ellipse cx="32" cy="32" rx="15" ry="6" transform="rotate(30 32 32)" stroke="#22d3ee" stroke-width="2.1"/><circle cx="32" cy="32" r="3.5" fill="#f472b6"/>',
  },
  'earth-climate': {
    stroke: '#0ea5e9',
    accentA: '#38bdf8',
    accentB: '#34d399',
    glyph: '<circle cx="32" cy="32" r="14" stroke="#38bdf8" stroke-width="2.4"/><path d="M18 32h28M32 18c4 4 4 24 0 28M32 18c-4 4-4 24 0 28" stroke="#34d399" stroke-width="1.9"/>',
  },
  'sciml-compute': {
    stroke: '#3b82f6',
    accentA: '#60a5fa',
    accentB: '#22d3ee',
    glyph: '<path d="M18 40c5-14 9-14 14 0s9 14 14 0" stroke="#60a5fa" stroke-width="2.6" stroke-linecap="round"/><path d="M18 24h28M18 44h28" stroke="#22d3ee" stroke-width="1.8" stroke-dasharray="3 3"/>',
  },
  'scientific-agents': {
    stroke: '#ec4899',
    accentA: '#f472b6',
    accentB: '#38bdf8',
    glyph: '<circle cx="32" cy="21" r="4" fill="#f472b6"/><circle cx="21" cy="41" r="4" fill="#38bdf8"/><circle cx="43" cy="41" r="4" fill="#38bdf8"/><path d="M32 25l-9 12M32 25l9 12M25 41h14" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round"/>',
  },
  'literature-knowledge': {
    stroke: '#14b8a6',
    accentA: '#2dd4bf',
    accentB: '#fbbf24',
    glyph: '<path d="M20 20h10c2 0 2 2 2 4v20c0-2-2-3-4-3H20V20zm24 0H34c-2 0-2 2-2 4v20c0-2 2-3 4-3h8V20z" stroke="#2dd4bf" stroke-width="2.2" stroke-linejoin="round"/>',
  },
  'general-science': {
    stroke: '#38bdf8',
    accentA: '#38bdf8',
    accentB: '#4ade80',
    glyph: '<path d="M27 18h10M29 18v9l-9 15a2 2 0 0 0 1.7 3h20.6A2 2 0 0 0 44 42l-9-15v-9" stroke="#38bdf8" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 38h16" stroke="#4ade80" stroke-width="2.5" stroke-linecap="round"/>',
  },
  'benchmarks-data': {
    stroke: '#f97316',
    accentA: '#fb923c',
    accentB: '#38bdf8',
    glyph: '<ellipse cx="32" cy="21" rx="12" ry="4" stroke="#fb923c" stroke-width="2.2"/><path d="M20 21v22c0 2.2 5.4 4 12 4s12-1.8 12-4V21M20 32c0 2.2 5.4 4 12 4s12-1.8 12-4" stroke="#38bdf8" stroke-width="2"/>',
  },
}

const SHELL_BINARIES = [
  'sh',
  'bash',
  'zsh',
  'fish',
  'dash',
  'csh',
  'tcsh',
  'ksh',
  'cmd',
  'cmd.exe',
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
]

const BASE_ALLOWED_COMMANDS = [
  'python',
  'python3',
  'uv',
  'docker',
  'apptainer',
  'singularity',
  'conda',
  'mamba',
  'Rscript',
  'julia',
  'nextflow',
  'snakemake',
]

function parseCliCommitArg() {
  const idx = process.argv.indexOf('--commit')
  if (idx !== -1 && process.argv[idx + 1]) {
    const sha = process.argv[idx + 1].trim()
    if (!/^[0-9a-f]{40}$/.test(sha)) {
      throw new Error(`Invalid --commit SHA: "${sha}" (expected 40 lowercase hex chars)`)
    }
    return sha
  }
  const sha = execFileSync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`Unexpected git HEAD SHA: "${sha}"`)
  }
  return sha
}

function cleanText(raw, fallback) {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  return text || fallback
}

function validHttpUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return undefined
  const trimmed = raw.trim()
  if (!URL.canParse(trimmed)) return undefined
  const parsed = new URL(trimmed)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
  return parsed.href
}

function deriveCliBinary(project) {
  const base = project.id.replace(/^ai4s-/, '').replace(/[^a-z0-9._-]+/gi, '-').toLowerCase()
  if (!base || SHELL_BINARIES.includes(base)) return null
  return base
}

function buildAllowedCommands(project) {
  const cli = deriveCliBinary(project)
  const list = [...BASE_ALLOWED_COMMANDS]
  if (cli && !list.includes(cli)) list.push(cli)
  return list
}

function buildSvgIcon(project) {
  const visual = DISCIPLINE_VISUALS[project.discipline] ?? DISCIPLINE_VISUALS['general-science']
  const badgeColor = project.complianceTier === 'academic-byod' ? '#f59e0b' : '#22c55e'
  return [
    '<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">',
    '  <rect x="4" y="4" width="56" height="56" rx="16" fill="#0f172a"/>',
    `  <rect x="5" y="5" width="54" height="54" rx="15" stroke="${visual.stroke}" stroke-width="2.5"/>`,
    `  ${visual.glyph}`,
    `  <circle cx="49" cy="15" r="4" fill="${badgeColor}"/>`,
    '</svg>',
    '',
  ].join('\n')
}

function buildPackageJson(project, descEn) {
  return `${JSON.stringify({
    name: project.packageName,
    version: '0.1.0',
    description: descEn,
    license: 'MIT',
    type: 'module',
    main: './index.js',
    icon: './icon.svg',
    exports: {
      '.': './index.js',
      './package.json': './package.json',
      './locale/*.json': './locale/*.json',
    },
    dsh: {
      bundle: {
        patch: './cordis.patch.yml',
      },
    },
    engines: {
      dsh: DSH_ENGINES,
    },
  }, null, 2)}\n`
}

function buildCordisPatch(project) {
  return `- insert:\n    - id: ${project.packageSlug}\n      name: '${project.packageName}'\n`
}

function buildLocales(project, { hasTierA = false } = {}) {
  const isByod = project.complianceTier === 'academic-byod'
  const rawEn = cleanText(project.summaryEn, `${project.name} (${project.discipline})`)
  const rawZh = cleanText(project.summaryZh, `${project.name}（${project.discipline}）`)
  const tierEn = hasTierA ? 'Tier A Executable' : 'Tier B Catalog+BYOD'
  const tierZh = hasTierA ? 'Tier A 真实可执行' : 'Tier B 目录+BYOD'
  const descEn = isByod
    ? `[Academic BYOD | ${tierEn} | ${project.license}] ${rawEn}`
    : `[Commercial-Safe | ${tierEn} | ${project.license}] ${rawEn}`
  const descZh = isByod
    ? `[学术自备与许可核验 | ${tierZh} | ${project.license}] ${rawZh}`
    : `[商用安全集成 | ${tierZh} | ${project.license}] ${rawZh}`
  return {
    descEn,
    descZh,
    enJson: `${JSON.stringify({ meta: { title: project.name, description: descEn } }, null, 2)}\n`,
    zhJson: `${JSON.stringify({ meta: { title: project.name, description: descZh } }, null, 2)}\n`,
  }
}

function buildSchemaJs(project) {
  const [infoTool, runTool] = project.toolNames
  return `/**
 * Strict DSH JSON Schema subset definitions for ${project.packageName}.
 * Only uses DSH-supported keywords: type, oneOf, properties, required,
 * additionalProperties, items, enum, const, description, title, default, examples.
 */

export const INFO_TOOL_NAME = ${JSON.stringify(infoTool)}
export const RUN_TOOL_NAME = ${JSON.stringify(runTool)}

export const INFO_TOOL_SCHEMA = {
  type: 'object',
  properties: {},
  additionalProperties: false,
}

export const INFO_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    packageName: { type: 'string' },
    discipline: { type: 'string' },
    subDiscipline: { type: 'string' },
    releaseStatus: { type: 'string' },
    codeLicense: { type: 'string' },
    weightsLicense: { type: 'string' },
    license: { type: 'string' },
    complianceTier: { type: 'string' },
    byodGateType: { type: 'string' },
    url: { type: 'string' },
    homepage: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    organization: { type: 'string' },
    summaryZh: { type: 'string' },
    summaryEn: { type: 'string' },
    requiredComplianceFlag: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    fetchRecipe: {
      type: 'object',
      properties: {
        cloneUrl: { oneOf: [{ type: 'string' }, { type: 'null' }] },
        portalUrl: { type: 'string' },
        commands: { type: 'array', items: { type: 'string' } },
      },
      required: ['cloneUrl', 'portalUrl', 'commands'],
      additionalProperties: false,
    },
    allowedCommands: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'id',
    'name',
    'packageName',
    'discipline',
    'subDiscipline',
    'releaseStatus',
    'codeLicense',
    'weightsLicense',
    'license',
    'complianceTier',
    'byodGateType',
    'url',
    'homepage',
    'organization',
    'summaryZh',
    'summaryEn',
    'requiredComplianceFlag',
    'fetchRecipe',
    'allowedCommands',
  ],
  additionalProperties: false,
}

export const RUN_TOOL_SCHEMA = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['plan', 'run', 'byod_fetch'],
      default: 'plan',
      description: 'Execution mode: plan (dry reproducible recipe), run (execute adapter/endpoint), or byod_fetch (on-demand fetch recipe/clone).',
    },
    input_path: {
      type: 'string',
      description: 'Optional local input file or dataset path.',
    },
    output_dir: {
      type: 'string',
      description: 'Target output or BYOD workspace directory.',
    },
    params: {
      type: 'object',
      additionalProperties: true,
      description: 'Tool-specific parameters forwarded to the upstream adapter.',
    },
    endpoint_url: {
      type: 'string',
      description: 'Optional remote HTTP(S) inference/service endpoint URL.',
    },
    timeout_ms: {
      type: 'integer',
      description: 'Execution timeout in milliseconds (1000..600000).',
    },
    confirm_non_commercial: {
      type: 'boolean',
      description: 'Explicit non-commercial research attestation required for academic-byod non-commercial/gated projects.',
    },
    acknowledge_license: {
      type: 'boolean',
      description: 'Explicit license acknowledgement for copyleft/ShareAlike/unspecified academic-byod projects.',
    },
    command_override: {
      type: 'string',
      description: 'Optional allowlisted executable binary name or non-shell executable path.',
    },
    command_args: {
      type: 'array',
      items: { type: 'string' },
      description: 'Optional argument array passed safely to execFile (shell: false).',
    },
    dry_run: {
      type: 'boolean',
      description: 'When true, skip process execution and return the validated execution plan.',
    },
    execute_fetch: {
      type: 'boolean',
      description: 'When true in byod_fetch mode, clone the declared repository into output_dir.',
    },
  },
  additionalProperties: false,
}

export const RUN_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    status: {
      type: 'string',
      enum: ['planned', 'fetched', 'executed', 'remote_executed', 'byod_setup_required'],
    },
    action: {
      type: 'string',
      enum: ['plan', 'run', 'byod_fetch'],
    },
    projectId: { type: 'string' },
    projectName: { type: 'string' },
    complianceTier: { type: 'string' },
    byodGateType: { type: 'string' },
    complianceVerified: { type: 'boolean' },
    license: { type: 'string' },
    dryRun: { type: 'boolean' },
    inputPath: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    inputSha256: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    outputDir: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    endpointUrl: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    command: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    commandArgs: { type: 'array', items: { type: 'string' } },
    exitCode: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
    stdout: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    stderr: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    remoteStatus: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
    remoteResult: {
      description: 'Lossless JSON result from remote endpoint or null.',
    },
    planSteps: { type: 'array', items: { type: 'string' } },
    fetchRecipe: {
      type: 'object',
      properties: {
        cloneUrl: { oneOf: [{ type: 'string' }, { type: 'null' }] },
        portalUrl: { type: 'string' },
        targetDir: { oneOf: [{ type: 'string' }, { type: 'null' }] },
        commands: { type: 'array', items: { type: 'string' } },
      },
      required: ['cloneUrl', 'portalUrl', 'targetDir', 'commands'],
      additionalProperties: false,
    },
    notes: { type: 'string' },
  },
  required: [
    'status',
    'action',
    'projectId',
    'projectName',
    'complianceTier',
    'byodGateType',
    'complianceVerified',
    'license',
    'dryRun',
    'inputPath',
    'inputSha256',
    'outputDir',
    'endpointUrl',
    'command',
    'commandArgs',
    'exitCode',
    'stdout',
    'stderr',
    'remoteStatus',
    'remoteResult',
    'planSteps',
    'fetchRecipe',
    'notes',
  ],
  additionalProperties: false,
}
`
}

function buildValidatorJs() {
  return `/**
 * Runtime parameter validator and security/compliance guardrails.
 */

import { existsSync, lstatSync, readlinkSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

export const MIN_TIMEOUT_MS = 1000
export const MAX_TIMEOUT_MS = 600000

export const SHELL_BINARIES = new Set(${JSON.stringify(SHELL_BINARIES)})

export const BASE_ALLOWED_COMMANDS = new Set(${JSON.stringify(BASE_ALLOWED_COMMANDS)})

const SHELL_METACHAR_RE = /[;|&$\`><()\\n\\r\\0]/
const CONTROL_CHAR_RE = /[\\n\\r\\0]/
const ALLOWED_ACTIONS = new Set(['plan', 'run', 'byod_fetch'])
const ALLOWED_KEYS = new Set([
  'action',
  'input_path',
  'output_dir',
  'params',
  'endpoint_url',
  'timeout_ms',
  'confirm_non_commercial',
  'acknowledge_license',
  'command_override',
  'command_args',
  'dry_run',
  'execute_fetch',
])

export class ValidationError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ValidationError'
    this.code = code
  }
}

export class ComplianceGateError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'ComplianceGateError'
    this.code = code
    this.details = details
  }
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}

export function validateSafePath(rawPath, fieldName) {
  if (typeof rawPath !== 'string') {
    throw new ValidationError('INVALID_PATH', \`\${fieldName} must be a string\`)
  }
  if (rawPath.includes('\\0') || CONTROL_CHAR_RE.test(rawPath)) {
    throw new ValidationError('INVALID_PATH', \`\${fieldName} contains null byte or control characters\`)
  }
  const trimmed = rawPath.trim()
  if (trimmed === '') {
    throw new ValidationError('INVALID_PATH', \`\${fieldName} must not be empty or whitespace\`)
  }
  const segments = trimmed.split(/[\\\\/]+/)
  if (segments.includes('..')) {
    throw new ValidationError('PATH_TRAVERSAL', \`\${fieldName} must not contain '..' traversal segments\`)
  }
  const cwd = process.cwd()
  const resolved = resolve(cwd, trimmed)
  if (!isAbsolute(trimmed)) {
    const rel = relative(cwd, resolved)
    if (rel === '..' || rel.startsWith('../') || rel.startsWith('..\\\\')) {
      throw new ValidationError('PATH_TRAVERSAL', \`\${fieldName} escapes working directory\`)
    }
    const realCwd = realpathSync(cwd)
    let probe = resolved
    const suffixParts = []
    while (true) {
      let st = null
      try {
        st = lstatSync(probe)
      } catch {
        st = null
      }
      if (st !== null) {
        if (st.isSymbolicLink() && !existsSync(probe)) {
          const resolvedLink = resolve(dirname(probe), readlinkSync(probe))
          const relLink = relative(realCwd, resolvedLink)
          if (relLink === '..' || relLink.startsWith('../') || relLink.startsWith('..\\\\') || isAbsolute(relLink)) {
            throw new ValidationError('PATH_TRAVERSAL', \`\${fieldName} escapes working directory via symlink\`)
          }
        }
        break
      }
      const parent = dirname(probe)
      if (parent === probe) break
      suffixParts.unshift(basename(probe))
      probe = parent
    }
    const realAncestor = existsSync(probe) ? realpathSync(probe) : probe
    const realTarget = suffixParts.length > 0 ? join(realAncestor, ...suffixParts) : realAncestor
    const relReal = relative(realCwd, realTarget)
    if (relReal === '..' || relReal.startsWith('../') || relReal.startsWith('..\\\\') || isAbsolute(relReal)) {
      throw new ValidationError('PATH_TRAVERSAL', \`\${fieldName} escapes working directory via symlink\`)
    }
  }
  return resolved
}

const CLOUD_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata.azure.internal',
  '169.254.169.254',
  '100.100.100.200',
])

function parseIpv4(host) {
  const m = /^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$/.exec(host)
  if (!m) return null
  const octets = m.slice(1).map(Number)
  if (octets.some(n => n > 255)) return null
  return octets
}

function classifyEndpointHost(rawHostname) {
  const host = rawHostname.toLowerCase().replace(/^\\[|\\]$/g, '')
  if (CLOUD_METADATA_HOSTS.has(host)) return 'metadata'

  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0:0:0:0:0:0:0:1') {
    return 'loopback'
  }

  const v4 = parseIpv4(host)
  if (v4) {
    const [a, b] = v4
    if (a === 169 && b === 254) return 'metadata'
    if (a === 127) return 'loopback'
    if (a === 0 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
      return 'private'
    }
    return 'public'
  }

  if (host.includes(':')) {
    if (host === '::' || host === '0:0:0:0:0:0:0:0') return 'private'
    if (/^fe[89ab][0-9a-f]:/i.test(host)) return 'metadata'
    if (/^f[cd][0-9a-f]{2}:/i.test(host)) return 'private'
    const mapped = /^::ffff:(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})$/i.exec(host)
    if (mapped) return classifyEndpointHost(mapped[1])
  }

  return 'public'
}

function isEndpointHostAllowlisted(host) {
  const raw = process.env.SCI_WORKBENCH_ENDPOINT_ALLOWLIST ?? ''
  if (!raw.trim()) return false
  const allowset = new Set(raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean))
  return allowset.has(host.toLowerCase().replace(/^\\[|\\]$/g, ''))
}

export function validateEndpointUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw new ValidationError('INVALID_ENDPOINT_URL', 'endpoint_url must be a string')
  }
  if (CONTROL_CHAR_RE.test(rawUrl)) {
    throw new ValidationError('INVALID_ENDPOINT_URL', 'endpoint_url must not contain newlines or null bytes')
  }
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    throw new ValidationError('INVALID_ENDPOINT_URL', 'endpoint_url must not be empty')
  }
  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new ValidationError('INVALID_ENDPOINT_URL', \`endpoint_url is not a valid URL: \${trimmed}\`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('INVALID_ENDPOINT_URL', \`endpoint_url must use http: or https: (got \${parsed.protocol})\`)
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new ValidationError('INVALID_ENDPOINT_URL', 'endpoint_url must not contain embedded credentials')
  }

  const hostClass = classifyEndpointHost(parsed.hostname)
  if (hostClass === 'metadata') {
    throw new ValidationError('ENDPOINT_SSRF_BLOCKED', \`endpoint_url target "\${parsed.hostname}" is a blocked link-local/metadata address\`)
  }
  if (hostClass === 'loopback') {
    const allowLocal = process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS === '1'
      || process.env.SCI_WORKBENCH_ALLOW_PRIVATE_ENDPOINTS === '1'
      || isEndpointHostAllowlisted(parsed.hostname)
    if (!allowLocal) {
      throw new ValidationError(
        'ENDPOINT_SSRF_BLOCKED',
        \`endpoint_url loopback target "\${parsed.hostname}" is blocked by default; set SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS=1 or SCI_WORKBENCH_ENDPOINT_ALLOWLIST to opt in\`,
      )
    }
  }
  if (hostClass === 'private') {
    const allowPrivate = process.env.SCI_WORKBENCH_ALLOW_PRIVATE_ENDPOINTS === '1'
      || isEndpointHostAllowlisted(parsed.hostname)
    if (!allowPrivate) {
      throw new ValidationError(
        'ENDPOINT_SSRF_BLOCKED',
        \`endpoint_url private-network target "\${parsed.hostname}" is blocked by default; set SCI_WORKBENCH_ALLOW_PRIVATE_ENDPOINTS=1 or SCI_WORKBENCH_ENDPOINT_ALLOWLIST to opt in\`,
      )
    }
  }

  return parsed.href
}

export function validateCommandOverride(rawCommand, allowedCommands = []) {
  if (typeof rawCommand !== 'string') {
    throw new ValidationError('INVALID_COMMAND', 'command_override must be a string')
  }
  const trimmed = rawCommand.trim()
  if (!trimmed) {
    throw new ValidationError('INVALID_COMMAND', 'command_override must not be empty')
  }
  if (/\\s/.test(trimmed) || SHELL_METACHAR_RE.test(trimmed)) {
    throw new ValidationError('UNSAFE_COMMAND', 'command_override contains whitespace or disallowed shell metacharacters')
  }
  const base = basename(trimmed)
  const lowerBase = base.toLowerCase()
  if (SHELL_BINARIES.has(lowerBase)) {
    throw new ValidationError('SHELL_BINARY_FORBIDDEN', \`shell binary "\${base}" is forbidden in command_override\`)
  }
  const allowedSet = new Set([...BASE_ALLOWED_COMMANDS, ...allowedCommands])
  if (!allowedSet.has(base)) {
    throw new ValidationError('COMMAND_NOT_ALLOWLISTED', \`command_override "\${base}" is not in the allowlist: \${[...allowedSet].join(', ')}\`)
  }
  return trimmed
}

export function validateCommandArgs(rawArgs) {
  if (!Array.isArray(rawArgs)) {
    throw new ValidationError('INVALID_COMMAND_ARGS', 'command_args must be an array of strings')
  }
  const out = []
  for (let i = 0; i < rawArgs.length; i += 1) {
    const entry = rawArgs[i]
    if (typeof entry !== 'string') {
      throw new ValidationError('INVALID_COMMAND_ARGS', \`command_args[\${i}] must be a string\`)
    }
    if (CONTROL_CHAR_RE.test(entry)) {
      throw new ValidationError('INVALID_COMMAND_ARGS', \`command_args[\${i}] contains null byte or newline\`)
    }
    out.push(entry)
  }
  return out
}

export function deriveGitCloneUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !URL.canParse(rawUrl)) return null
  const u = new URL(rawUrl)
  if (u.protocol !== 'https:') return null
  const parts = u.pathname.split('/').filter(Boolean)
  if (u.hostname === 'github.com' || u.hostname === 'gitlab.com') {
    if (parts.length < 2) return null
    return \`https://\${u.hostname}/\${parts[0]}/\${parts[1].replace(/\\.git$/i, '')}\`
  }
  if (u.hostname === 'huggingface.co') {
    if (parts[0] === 'datasets' || parts[0] === 'spaces') {
      if (parts.length < 3) return null
      return \`https://huggingface.co/\${parts[0]}/\${parts[1]}/\${parts[2].replace(/\\.git$/i, '')}\`
    }
    if (parts[0] === 'collections' || parts.length < 2) return null
    return \`https://huggingface.co/\${parts[0]}/\${parts[1].replace(/\\.git$/i, '')}\`
  }
  return null
}

export function enforceComplianceGate(action, args, metadata) {
  if (action !== 'run' && action !== 'byod_fetch') {
    return metadata.complianceTier !== 'academic-byod'
  }
  if (metadata.complianceTier !== 'academic-byod') {
    return true
  }
  const gate = metadata.byodGateType
  if (gate === 'non-commercial') {
    if (args.confirm_non_commercial !== true) {
      throw new ComplianceGateError(
        'COMPLIANCE_NON_COMMERCIAL_REQUIRED',
        \`\${metadata.name} uses a non-commercial/gated license (\${metadata.license}). Set confirm_non_commercial: true to attest academic non-commercial use before \${action}.\`,
        { projectId: metadata.id, byodGateType: gate, license: metadata.license, requiredFlag: 'confirm_non_commercial' },
      )
    }
    return true
  }
  if (args.acknowledge_license !== true && args.confirm_non_commercial !== true) {
    throw new ComplianceGateError(
      'COMPLIANCE_LICENSE_ACK_REQUIRED',
      \`\${metadata.name} (\${metadata.license}, gate=\${gate || 'unspecified'}) requires acknowledge_license: true (or confirm_non_commercial: true) before \${action}.\`,
      { projectId: metadata.id, byodGateType: gate, license: metadata.license, requiredFlag: 'acknowledge_license' },
    )
  }
  return true
}

export function validateRunArgs(rawArgs, metadata) {
  const args = rawArgs === undefined ? {} : rawArgs
  if (!isPlainObject(args)) {
    throw new ValidationError('INVALID_ARGS', 'arguments must be a plain JSON object')
  }
  for (const key of Object.keys(args)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new ValidationError('UNKNOWN_PARAMETER', \`unknown parameter "\${key}"\`)
    }
  }

  const action = args.action === undefined ? 'plan' : args.action
  if (typeof action !== 'string' || !ALLOWED_ACTIONS.has(action)) {
    throw new ValidationError('INVALID_ACTION', 'action must be one of: plan, run, byod_fetch')
  }

  const inputPath = args.input_path === undefined ? null : validateSafePath(args.input_path, 'input_path')
  const outputDir = args.output_dir === undefined ? null : validateSafePath(args.output_dir, 'output_dir')

  let params = {}
  if (args.params !== undefined) {
    if (!isPlainObject(args.params)) {
      throw new ValidationError('INVALID_PARAMS', 'params must be a plain JSON object')
    }
    params = args.params
  }

  const endpointUrl = args.endpoint_url === undefined ? null : validateEndpointUrl(args.endpoint_url)

  let timeoutMs = 60000
  if (args.timeout_ms !== undefined) {
    if (typeof args.timeout_ms !== 'number' || !Number.isInteger(args.timeout_ms) || args.timeout_ms < MIN_TIMEOUT_MS || args.timeout_ms > MAX_TIMEOUT_MS) {
      throw new ValidationError('INVALID_TIMEOUT', \`timeout_ms must be an integer between \${MIN_TIMEOUT_MS} and \${MAX_TIMEOUT_MS}\`)
    }
    timeoutMs = args.timeout_ms
  }

  for (const boolKey of ['confirm_non_commercial', 'acknowledge_license', 'dry_run', 'execute_fetch']) {
    if (args[boolKey] !== undefined && typeof args[boolKey] !== 'boolean') {
      throw new ValidationError('INVALID_BOOLEAN', \`\${boolKey} must be a boolean\`)
    }
  }

  const commandOverride = args.command_override === undefined
    ? null
    : validateCommandOverride(args.command_override, metadata.allowedCommands)
  const commandArgs = args.command_args === undefined ? [] : validateCommandArgs(args.command_args)

  if (args.command_args !== undefined && !commandOverride) {
    throw new ValidationError('COMMAND_ARGS_WITHOUT_COMMAND', 'command_args requires an allowlisted command_override')
  }

  const dryRun = args.dry_run === true
  const executeFetch = args.execute_fetch === true

  if (executeFetch && action !== 'byod_fetch') {
    throw new ValidationError('EXECUTE_FETCH_REQUIRES_BYOD_FETCH', 'execute_fetch: true is only valid when action is "byod_fetch"')
  }
  if (executeFetch && !outputDir) {
    throw new ValidationError('OUTPUT_DIR_REQUIRED_FOR_FETCH', 'execute_fetch: true requires an explicit validated output_dir')
  }

  const complianceVerified = enforceComplianceGate(action, args, metadata)

  return {
    action,
    inputPath,
    outputDir,
    params,
    endpointUrl,
    timeoutMs,
    confirmNonCommercial: args.confirm_non_commercial === true,
    acknowledgeLicense: args.acknowledge_license === true,
    commandOverride,
    commandArgs,
    dryRun,
    executeFetch,
    complianceVerified,
  }
}
`
}

function buildAdapterJs(project, { hasTierA = false } = {}) {
  const allowedCommands = buildAllowedCommands(project)
  const metadata = {
    id: project.id,
    name: project.name,
    packageSlug: project.packageSlug,
    packageName: project.packageName,
    discipline: project.discipline,
    subDiscipline: project.subDiscipline,
    releaseStatus: project.releaseStatus,
    codeLicense: project.codeLicense,
    weightsLicense: project.weightsLicense,
    license: project.license,
    complianceTier: project.complianceTier,
    byodGateType: project.byodGateType,
    url: project.url,
    homepage: validHttpUrl(project.homepage) ?? null,
    organization: project.organization,
    summaryZh: project.summaryZh,
    summaryEn: project.summaryEn,
    allowedCommands,
  }

  const tierAImport = hasTierA ? "import { executeTierA, TIER_A_TASKS } from './tier-a.js'\n" : ''
  const tierAPlanHint = hasTierA
    ? "`3. Run built-in Tier A task via action: 'run' with params.task in [${TIER_A_TASKS.join(', ')}], or provide endpoint_url / command_override.`"
    : "'3. Provide endpoint_url or allowlisted command_override (e.g. python3/docker/uv) to execute.'"
  const tierADispatch = hasTierA
    ? `
  if (typeof validated.params?.task === 'string' && validated.params.task.trim() !== '') {
    const tierResult = await executeTierA({
      inputPath: validated.inputPath,
      inputSha256,
      outputDir: validated.outputDir,
      params: validated.params,
      timeoutMs: validated.timeoutMs,
      signal,
    })
    return {
      ...base,
      ...tierResult,
    }
  }
`
    : ''

  return `/**
 * Self-contained SciWorkbench adapter for ${project.name} (${project.packageName}).
 * Zero local heavy model weights or bundled binaries required.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
${tierAImport}import { deriveGitCloneUrl, validateRunArgs } from './validator.js'

const execFileAsync = promisify(execFile)

export const PROJECT_METADATA = Object.freeze(${JSON.stringify(metadata, null, 2)})

function requiredComplianceFlagOf(meta) {
  if (meta.complianceTier !== 'academic-byod') return null
  if (meta.byodGateType === 'non-commercial') return 'confirm_non_commercial'
  return 'acknowledge_license'
}

function buildFetchRecipe(meta, targetDir = null) {
  const cloneUrl = deriveGitCloneUrl(meta.url)
  const commands = cloneUrl
    ? [\`git clone --depth 1 \${cloneUrl}\${targetDir ? \` "\${targetDir}"\` : ''}\`]
    : [\`# Visit upstream portal to obtain dataset/code: \${meta.url}\`]
  if (meta.complianceTier === 'academic-byod') {
    commands.push(\`# Compliance gate (\${meta.byodGateType}): review \${meta.license} before use.\`)
  }
  return {
    cloneUrl,
    portalUrl: meta.url,
    targetDir,
    commands,
  }
}

async function computeInputSha256(inputPath, signal) {
  if (!inputPath) return null
  try {
    const st = await stat(inputPath)
    if (!st.isFile()) return null
    const bytes = await readFile(inputPath, { signal })
    return createHash('sha256').update(bytes).digest('hex')
  } catch {
    return null
  }
}

function toSafeJsonResult(rawText) {
  if (rawText === '') return null
  try {
    return JSON.parse(rawText)
  } catch {
    return { rawText }
  }
}

export async function executeInfo(_args = {}) {
  const recipe = buildFetchRecipe(PROJECT_METADATA)
  return {
    id: PROJECT_METADATA.id,
    name: PROJECT_METADATA.name,
    packageName: PROJECT_METADATA.packageName,
    discipline: PROJECT_METADATA.discipline,
    subDiscipline: PROJECT_METADATA.subDiscipline,
    releaseStatus: PROJECT_METADATA.releaseStatus,
    codeLicense: PROJECT_METADATA.codeLicense,
    weightsLicense: PROJECT_METADATA.weightsLicense,
    license: PROJECT_METADATA.license,
    complianceTier: PROJECT_METADATA.complianceTier,
    byodGateType: PROJECT_METADATA.byodGateType,
    url: PROJECT_METADATA.url,
    homepage: PROJECT_METADATA.homepage,
    organization: PROJECT_METADATA.organization,
    summaryZh: PROJECT_METADATA.summaryZh,
    summaryEn: PROJECT_METADATA.summaryEn,
    requiredComplianceFlag: requiredComplianceFlagOf(PROJECT_METADATA),
    fetchRecipe: {
      cloneUrl: recipe.cloneUrl,
      portalUrl: recipe.portalUrl,
      commands: recipe.commands,
    },
    allowedCommands: [...PROJECT_METADATA.allowedCommands],
  }
}

export async function executeAdapter(rawArgs = {}, options = {}) {
  const signal = options.signal
  const validated = validateRunArgs(rawArgs, PROJECT_METADATA)
  const inputSha256 = await computeInputSha256(validated.inputPath, signal)
  const targetDir = validated.outputDir ? join(validated.outputDir, PROJECT_METADATA.id) : null
  const fetchRecipe = buildFetchRecipe(PROJECT_METADATA, targetDir)

  const base = {
    action: validated.action,
    projectId: PROJECT_METADATA.id,
    projectName: PROJECT_METADATA.name,
    complianceTier: PROJECT_METADATA.complianceTier,
    byodGateType: PROJECT_METADATA.byodGateType,
    complianceVerified: validated.complianceVerified,
    license: PROJECT_METADATA.license,
    dryRun: validated.dryRun,
    inputPath: validated.inputPath,
    inputSha256,
    outputDir: validated.outputDir,
    endpointUrl: validated.endpointUrl,
    command: validated.commandOverride,
    commandArgs: validated.commandArgs,
    exitCode: null,
    stdout: null,
    stderr: null,
    remoteStatus: null,
    remoteResult: null,
    fetchRecipe,
  }

  if (validated.action === 'plan' || (validated.action === 'run' && validated.dryRun)) {
    const planSteps = [
      \`1. Verify upstream license (\${PROJECT_METADATA.license}) and compliance tier (\${PROJECT_METADATA.complianceTier}).\`,
      fetchRecipe.cloneUrl
        ? \`2. Fetch upstream repository on demand: \${fetchRecipe.commands[0]}\`
        : \`2. Access upstream resource portal: \${PROJECT_METADATA.url}\`,
      validated.endpointUrl
        ? \`3. Invoke remote inference endpoint: POST \${validated.endpointUrl}\`
        : validated.commandOverride
          ? \`3. Execute allowlisted local command: \${validated.commandOverride} \${validated.commandArgs.join(' ')}\`.trim()
          : ${tierAPlanHint},
    ]
    return {
      ...base,
      status: 'planned',
      planSteps,
      notes: 'Dry execution plan generated without modifying external resources or requiring heavy local weights.',
    }
  }

  if (validated.action === 'byod_fetch') {
    if (validated.dryRun || !validated.executeFetch) {
      return {
        ...base,
        status: 'planned',
        planSteps: fetchRecipe.commands,
        notes: validated.dryRun
          ? 'Dry-run BYOD fetch plan generated without creating directories or invoking git clone.'
          : 'BYOD fetch recipe generated. Pass execute_fetch: true with an explicit output_dir to clone.',
      }
    }
    if (!fetchRecipe.cloneUrl) {
      return {
        ...base,
        status: 'byod_setup_required',
        planSteps: fetchRecipe.commands,
        notes: \`Upstream URL (\${PROJECT_METADATA.url}) is not a direct Git repository; follow the portal instructions manually.\`,
      }
    }
    await mkdir(validated.outputDir, { recursive: true })
    const { stdout, stderr } = await execFileAsync(
      'git',
      ['clone', '--depth', '1', fetchRecipe.cloneUrl, targetDir],
      { shell: false, timeout: validated.timeoutMs, signal, maxBuffer: 4 * 1024 * 1024 },
    )
    return {
      ...base,
      status: 'fetched',
      command: 'git',
      commandArgs: ['clone', '--depth', '1', fetchRecipe.cloneUrl, targetDir],
      exitCode: 0,
      stdout: stdout ?? '',
      stderr: stderr ?? '',
      planSteps: fetchRecipe.commands,
      notes: \`Cloned \${fetchRecipe.cloneUrl} into \${targetDir}.\`,
    }
  }

  if (validated.endpointUrl) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('Request timed out')), validated.timeoutMs)
    const onParentAbort = () => controller.abort(signal.reason)
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason)
      else signal.addEventListener('abort', onParentAbort, { once: true })
    }
    try {
      const response = await fetch(validated.endpointUrl, {
        method: 'POST',
        redirect: 'error',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          projectId: PROJECT_METADATA.id,
          inputPath: validated.inputPath,
          inputSha256,
          outputDir: validated.outputDir,
          params: validated.params,
        }),
        signal: controller.signal,
      })
      const MAX_REMOTE_RESPONSE_BYTES = 4 * 1024 * 1024
      const chunks = []
      let totalBytes = 0
      if (response.body) {
        for await (const chunk of response.body) {
          totalBytes += chunk.byteLength
          if (totalBytes > MAX_REMOTE_RESPONSE_BYTES) {
            controller.abort(new Error('Remote response exceeded 4 MiB limit'))
            throw new Error('Remote endpoint response exceeded 4 MiB safety limit')
          }
          chunks.push(chunk)
        }
      }
      const rawText = Buffer.concat(chunks).toString('utf8')
      const remoteResult = toSafeJsonResult(rawText)
      if (!response.ok) {
        throw new Error(\`Remote endpoint returned HTTP \${response.status}: \${rawText.slice(0, 300)}\`)
      }
      return {
        ...base,
        status: 'remote_executed',
        remoteStatus: response.status,
        remoteResult,
        planSteps: [\`POST \${validated.endpointUrl} -> HTTP \${response.status}\`],
        notes: \`Remote endpoint executed cleanly (HTTP \${response.status}).\`,
      }
    } finally {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onParentAbort)
    }
  }

  if (validated.commandOverride) {
    if (validated.outputDir) {
      await mkdir(validated.outputDir, { recursive: true })
    }
    try {
      const { stdout, stderr } = await execFileAsync(
        validated.commandOverride,
        validated.commandArgs,
        { shell: false, timeout: validated.timeoutMs, signal, maxBuffer: 4 * 1024 * 1024 },
      )
      return {
        ...base,
        status: 'executed',
        exitCode: 0,
        stdout: stdout ?? '',
        stderr: stderr ?? '',
        planSteps: [\`Executed \${validated.commandOverride} (shell: false)\`],
        notes: \`Local allowlisted command "\${validated.commandOverride}" completed with exit code 0.\`,
      }
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return {
          ...base,
          status: 'byod_setup_required',
          exitCode: null,
          stdout: '',
          stderr: err.message,
          planSteps: fetchRecipe.commands,
          notes: \`Local runtime "\${validated.commandOverride}" is not installed on PATH; install it or supply endpoint_url.\`,
        }
      }
      throw err
    }
  }

${tierADispatch}
  return {
    ...base,
    status: 'byod_setup_required',
    planSteps: fetchRecipe.commands,
    notes: \`\${PROJECT_METADATA.name} is configured in lightweight BYOD adapter mode. Supply endpoint_url or an allowlisted command_override (e.g. python3, docker, uv) after completing local/BYOD setup.\`,
  }
}
`
}

function buildIndexJs(project, descEn) {
  return `/**
 * DSH 0.4.x plugin entry for ${project.name} (${project.packageName}).
 */

import { executeAdapter, executeInfo, PROJECT_METADATA } from './src/adapter.js'
import {
  INFO_OUTPUT_SCHEMA,
  INFO_TOOL_NAME,
  INFO_TOOL_SCHEMA,
  RUN_OUTPUT_SCHEMA,
  RUN_TOOL_NAME,
  RUN_TOOL_SCHEMA,
} from './src/schema.js'

export const name = ${JSON.stringify(project.packageSlug)}
export const inject = ['tools']

function renderInfoText(value) {
  const complianceHint = value.requiredComplianceFlag
    ? \`Requires \${value.requiredComplianceFlag}=true (\${value.byodGateType})\`
    : 'Commercial-safe direct integration'
  return [
    \`\${value.name} [\${value.discipline} / \${value.subDiscipline}]\`,
    \`License: \${value.license} | Tier: \${value.complianceTier} (\${complianceHint})\`,
    \`Upstream: \${value.url}\`,
    ...value.fetchRecipe.commands.map(cmd => \`Fetch: \${cmd}\`),
  ].join('\\n')
}

function renderRunText(value) {
  return [
    \`[\${value.status}] \${value.projectName} (action=\${value.action}, tier=\${value.complianceTier}, complianceVerified=\${value.complianceVerified})\`,
    \`Notes: \${value.notes}\`,
    ...value.planSteps.map(step => \`- \${step}\`),
  ].join('\\n')
}

export function apply(ctx) {
  ctx.tools.register({
    name: INFO_TOOL_NAME,
    description: ${JSON.stringify(`Inspect metadata, upstream license (${project.license}), compliance tier (${project.complianceTier}), and BYOD fetch recipe for ${project.name}.`)},
    deferLoading: true,
    parameters: INFO_TOOL_SCHEMA,
    output: {
      schema: INFO_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderInfoText(value) }],
    },
    presentCall: () => ({
      card: 'generic',
      title: ${JSON.stringify(`Inspect ${project.name}`)},
      kind: 'read',
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? ${JSON.stringify(`${project.name} inspection failed`)} : ${JSON.stringify(`${project.name} metadata`)},
      content,
    }),
    async execute(args) {
      return executeInfo(args)
    },
  })

  ctx.tools.register({
    name: RUN_TOOL_NAME,
    description: ${JSON.stringify(`${descEn} Supports plan, run, and byod_fetch modes with parameter validation and license compliance gates.`)},
    deferLoading: true,
    timeoutMs: 600000,
    parameters: RUN_TOOL_SCHEMA,
    output: {
      schema: RUN_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderRunText(value) }],
    },
    presentCall: args => ({
      card: 'generic',
      title: \`\${args?.action === 'byod_fetch' ? 'Fetch' : args?.action === 'run' ? 'Run' : 'Plan'} ${project.name}\`,
      kind: args?.action === 'run' || args?.action === 'byod_fetch' ? 'execute' : 'read',
      rawInput: args,
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? ${JSON.stringify(`${project.name} execution failed`)} : ${JSON.stringify(`${project.name} completed`)},
      content,
    }),
    async execute(args, exec) {
      return executeAdapter(args, { signal: exec?.signal })
    },
  })
}

export { PROJECT_METADATA, executeAdapter, executeInfo }
`
}

async function generateOnePackage(project) {
  const pkgDir = join(PACKAGES_DIR, project.packageSlug)
  const srcDir = join(pkgDir, 'src')
  const localeDir = join(pkgDir, 'locale')
  await mkdir(srcDir, { recursive: true })
  await mkdir(localeDir, { recursive: true })

  const hasTierA = existsSync(join(srcDir, 'tier-a.js'))
  const { descEn, enJson, zhJson } = buildLocales(project, { hasTierA })
  const svg = buildSvgIcon(project)

  await Promise.all([
    writeFile(join(pkgDir, 'package.json'), buildPackageJson(project, descEn), 'utf8'),
    writeFile(join(pkgDir, 'cordis.patch.yml'), buildCordisPatch(project), 'utf8'),
    writeFile(join(pkgDir, 'icon.svg'), svg, 'utf8'),
    writeFile(join(MARKET_ICONS_DIR, `${project.packageSlug}.svg`), svg, 'utf8'),
    writeFile(join(localeDir, 'en.json'), enJson, 'utf8'),
    writeFile(join(localeDir, 'zh.json'), zhJson, 'utf8'),
    writeFile(join(srcDir, 'schema.js'), buildSchemaJs(project), 'utf8'),
    writeFile(join(srcDir, 'validator.js'), buildValidatorJs(), 'utf8'),
    writeFile(join(srcDir, 'adapter.js'), buildAdapterJs(project, { hasTierA }), 'utf8'),
    writeFile(join(pkgDir, 'index.js'), buildIndexJs(project, descEn), 'utf8'),
  ])

  const homepage = validHttpUrl(project.homepage) ?? validHttpUrl(project.url)
  const keywords = [
    project.discipline,
    cleanText(project.subDiscipline, ''),
    cleanText(project.codeLicense, ''),
    project.complianceTier,
    hasTierA ? 'tier-a' : 'tier-b',
  ].filter(Boolean)

  return {
    descEn,
    descZh: JSON.parse(zhJson).meta.description,
    marketEntry: {
      name: project.packageName,
      title: {
        en: cleanText(project.name, project.packageSlug),
        zh: cleanText(project.name, project.packageSlug),
      },
      description: {
        en: descEn,
        zh: JSON.parse(zhJson).meta.description,
      },
      icon: `icons/${project.packageSlug}.svg`,
      author: cleanText(project.organization, 'AI4S Upstream Maintainers'),
      ...(homepage ? { homepage } : {}),
      repository: {
        url: REPO_URL,
        directory: project.packageDir,
      },
      metadata: {
        category: project.discipline,
        keywords: [...new Set(keywords)],
        labels: [project.complianceTier, 'reproducible', hasTierA ? 'tier-a' : 'tier-b'],
      },
      versions: [
        {
          version: '0.1.0',
          publishTimestamp: PUBLISH_TIMESTAMP,
          engines: { dsh: DSH_ENGINES },
          source: {
            type: 'git',
            url: REPO_URL,
            commit: '__COMMIT_SHA__',
            path: project.packageDir,
          },
        },
      ],
    },
  }
}

async function cleanStaleAi4sArtifacts(validSlugs) {
  const pkgEntries = await readdir(PACKAGES_DIR, { withFileTypes: true })
  for (const entry of pkgEntries) {
    if (entry.isDirectory() && !CORE_MVP_PACKAGES.has(entry.name) && !validSlugs.has(entry.name)) {
      await rm(join(PACKAGES_DIR, entry.name), { recursive: true, force: true })
    }
  }
  const iconEntries = await readdir(MARKET_ICONS_DIR, { withFileTypes: true })
  for (const entry of iconEntries) {
    if (entry.isFile() && !entry.name.startsWith('sci-') && entry.name.endsWith('.svg')) {
      const slug = entry.name.slice(0, -4)
      if (!validSlugs.has(slug)) {
        await rm(join(MARKET_ICONS_DIR, entry.name), { force: true })
      }
    }
  }
}

async function main() {
  if (!existsSync(INVENTORY_PATH)) {
    throw new Error(`Missing inventory file: ${INVENTORY_PATH}`)
  }
  const commitSha = parseCliCommitArg()
  const inventory = JSON.parse(await readFile(INVENTORY_PATH, 'utf8'))
  const existingIndex = JSON.parse(await readFile(MARKET_INDEX_PATH, 'utf8'))

  const mvpPlugins = (existingIndex.plugins ?? [])
    .filter(p => typeof p.name === 'string' && CORE_MVP_PACKAGE_NAMES.has(p.name))
    .map(p => ({
      ...p,
      versions: (p.versions ?? []).map(v =>
        v?.source?.type === 'git'
          ? { ...v, source: { ...v.source, commit: commitSha } }
          : v,
      ),
    }))
  if (mvpPlugins.length !== 4) {
    throw new Error(`Expected 4 preserved sci-* MVP plugins in market/index.json, found ${mvpPlugins.length}`)
  }

  const openSourceProjects = inventory.projects.filter(p => p.releaseStatus === 'open-source')
  const validSlugs = new Set(openSourceProjects.map(p => p.packageSlug))

  await mkdir(MARKET_ICONS_DIR, { recursive: true })
  await cleanStaleAi4sArtifacts(validSlugs)

  const CONCURRENCY = 24
  const generatedEntries = new Array(openSourceProjects.length)
  for (let i = 0; i < openSourceProjects.length; i += CONCURRENCY) {
    const batch = openSourceProjects.slice(i, i + CONCURRENCY)
    const results = await Promise.all(batch.map(p => generateOnePackage(p)))
    for (let j = 0; j < results.length; j += 1) {
      const entry = results[j].marketEntry
      entry.versions[0].source.commit = commitSha
      generatedEntries[i + j] = entry
    }
  }

  const baseLabels = existingIndex.metadata?.labels ?? {
    'commercial-safe': { title: { en: 'Commercial Safe (MIT/Apache)', zh: '商用安全协议' } },
    'academic-byod': { title: { en: 'Academic BYOD', zh: '学术自备数据' } },
    reproducible: { title: { en: 'SHA-256 Reproducible', zh: 'SHA-256 可复现' } },
  }
  const updatedIndex = {
    format: 1,
    title: existingIndex.title,
    description: existingIndex.description,
    metadata: {
      categories: DISCIPLINE_CATEGORIES,
      labels: {
        ...baseLabels,
        'tier-a': { title: { en: 'Tier A Executable', zh: 'Tier A 真实可执行' } },
        'tier-b': { title: { en: 'Tier B Catalog + BYOD', zh: 'Tier B 目录与 BYOD 适配' } },
      },
    },
    plugins: [...mvpPlugins, ...generatedEntries],
  }

  await writeFile(MARKET_INDEX_PATH, `${JSON.stringify(updatedIndex, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify({
    generatedPackages: openSourceProjects.length,
    mvpPluginsPreserved: mvpPlugins.length,
    totalMarketPlugins: updatedIndex.plugins.length,
    commitSha,
  }, null, 2))
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
