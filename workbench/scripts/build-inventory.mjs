#!/usr/bin/env node
/**
 * Build canonical Global AI4S Project Inventory from:
 * 1. Repo-local Notion snapshot (`workbench/inventory/seed-notion.json`)
 * 2. Curated global web-research additions & Google DeepMind / Google Research paper-only systems
 * 3. Cached GitHub GraphQL license/existence metadata (`workbench/inventory/github-licenses-cache.json`, refreshable via --refresh-github)
 *
 * Outputs:
 * - workbench/inventory/ai4s-projects.json
 * - workbench/inventory/ai4s-projects.csv
 * - workbench/inventory/AI4S_INVENTORY.md
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const WORKBENCH_DIR = resolve(SCRIPT_DIR, '..')
const INVENTORY_DIR = join(WORKBENCH_DIR, 'inventory')

const SEED_PATH = join(INVENTORY_DIR, 'seed-notion.json')
const GH_CACHE_PATH = join(INVENTORY_DIR, 'github-licenses-cache.json')
const OUT_JSON_PATH = join(INVENTORY_DIR, 'ai4s-projects.json')
const OUT_CSV_PATH = join(INVENTORY_DIR, 'ai4s-projects.csv')
const OUT_MD_PATH = join(INVENTORY_DIR, 'AI4S_INVENTORY.md')

const HTTPS_UPGRADE_HOSTS = new Set([
  'github.com',
  'gitlab.com',
  'huggingface.co',
  'arxiv.org',
  'deepmind.google',
  'research.google',
])

const VALID_DISCIPLINES = new Set([
  'bioinformatics',
  'chemistry',
  'materials',
  'physics-astronomy',
  'earth-climate',
  'sciml-compute',
  'scientific-agents',
  'literature-knowledge',
  'general-science',
  'benchmarks-data',
])

const DISCIPLINE_LABELS = {
  bioinformatics: { en: 'Bioinformatics & Life Sciences', zh: '生命科学与医学' },
  chemistry: { en: 'Chemistry & Cheminformatics', zh: '化学与分子科学' },
  materials: { en: 'Materials & Crystals', zh: '材料科学' },
  'physics-astronomy': { en: 'Physics & Astronomy', zh: '物理与天文' },
  'earth-climate': { en: 'Earth & Climate Science', zh: '地球与气候' },
  'sciml-compute': { en: 'SciML & Scientific Computing', zh: '科学机器学习与计算' },
  'scientific-agents': { en: 'Autonomous Scientific Agents', zh: '科研智能体' },
  'literature-knowledge': { en: 'Literature & Knowledge Graphs', zh: '文献解析与知识图谱' },
  'general-science': { en: 'General Science & Workbench', zh: '泛科研工作台与工具' },
  'benchmarks-data': { en: 'Benchmarks & Open Datasets', zh: '基准与开放数据集' },
}

const COMMERCIAL_SAFE_LICENSES = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSD-3-Clause-Clear',
  'ISC',
  'MPL-2.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'CC-BY-4.0',
  'CC0-1.0',
  'Unlicense',
  'BSL-1.0',
  'Zlib',
  'Python-2.0',
  'Eiffel-2.0',
  'ODC-By-1.0',
  'MIT/LGPL',
  'None',
  'Same-As-Code',
])

const NON_COMMERCIAL_LICENSES = new Set([
  'CC-BY-NC-4.0',
  'CC-BY-NC-SA-4.0',
  'CC-BY-NC-ND-4.0',
  'PolyForm-Noncommercial-1.0.0',
  'Non-Commercial',
  'Academic',
  'Research-Only',
  'Gated-NC',
])

const COPYLEFT_LICENSES = new Set([
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'CC-BY-SA-4.0',
  'CC-BY-SA-3.0',
  'ODbL-1.0',
])

function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function canonicalizeUrl(rawUrl) {
  const url = new URL(String(rawUrl).trim())
  const host = url.hostname.toLowerCase()
  if (HTTPS_UPGRADE_HOSTS.has(host)) {
    url.protocol = 'https:'
  }
  url.hash = ''
  // Preserve OpenReview paper id query parameter; strip tracking/query elsewhere
  if (!(host === 'openreview.net' && url.pathname === '/forum' && url.searchParams.has('id'))) {
    url.search = ''
  } else {
    const id = url.searchParams.get('id')
    url.search = `?id=${id}`
  }

  let pathname = url.pathname.replace(/\/+$/, '')
  if (host === 'github.com') {
    const segs = pathname.split('/').filter(Boolean)
    if (segs.length >= 2) {
      segs[0] = segs[0].toLowerCase()
      segs[1] = segs[1].toLowerCase().replace(/\.git$/i, '')
      pathname = '/' + segs.join('/')
    }
  }
  return `${url.protocol}//${host}${pathname}${url.search}`
}

function extractGithubRepoKey(urlStr) {
  const m = String(urlStr).match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)/i)
  if (!m) return null
  return `${m[1]}/${m[2].replace(/\.git$/i, '')}`.toLowerCase()
}

function mapDiscipline(zhCategory, subDiscipline = '', name = '', summaryZh = '') {
  const text = `${subDiscipline} ${name} ${summaryZh}`
  switch (zhCategory) {
    case '生命科学与医学':
    case '农业与生态':
      return 'bioinformatics'
    case '化学与材料': {
      if (
        subDiscipline.includes('化学') ||
        subDiscipline.includes('实验室自动化') ||
        /\b(AiZynthFinder|SyntheMol|Molecular Transformers|LLM4Chemistry|PyLabRobot|BayBE|RoboChem-Flex|MoleCode|ChemMCP|TorchANI|TorchMD-NET|SchNetPack|MLatom|Skala|ChemCrow|PySCF|RDKit|OpenMM|DeepChem|ORCA|Gaussian|NMR)\b/i.test(text)
      ) {
        return 'chemistry'
      }
      return 'materials'
    }
    case '物理与天文':
      return 'physics-astronomy'
    case '地球与气候':
      return 'earth-climate'
    case '科学机器学习':
    case '计算框架':
    case '科学基础模型':
    case '工程':
      return 'sciml-compute'
    case '科研智能体专题':
      return 'scientific-agents'
    case '文献解析':
    case '科学知识图谱':
    case '科研传播':
      return 'literature-knowledge'
    case '科研工作台':
    case '科研辅助工具':
    case '图表与可视化':
    case '论文复现':
    case '社会科学':
      return 'general-science'
    case '数据与基准':
    case '数据标注':
      return 'benchmarks-data'
    default:
      return VALID_DISCIPLINES.has(zhCategory) ? zhCategory : 'general-science'
  }
}

/**
 * Evaluate complianceTier and byodGateType under most-restrictive-wins.
 */
function evaluateCompliance(releaseStatus, codeLicense, weightsLicense) {
  if (releaseStatus !== 'open-source') {
    return {
      complianceTier: 'not-applicable',
      byodGateType: 'none',
      license: codeLicense,
    }
  }

  const classifyOne = (lic) => {
    if (!lic || lic === 'None' || lic === 'Same-As-Code') return 0
    if (COMMERCIAL_SAFE_LICENSES.has(lic)) return 0
    if (COPYLEFT_LICENSES.has(lic)) return 2
    if (NON_COMMERCIAL_LICENSES.has(lic) || /non[- ]commercial|academic|gated|restricted/i.test(lic)) return 3
    return 1 // Unspecified / NOASSERTION / Custom -> license-verification
  }

  const cRank = classifyOne(codeLicense)
  const wRank = classifyOne(weightsLicense)
  const maxRank = Math.max(cRank, wRank)

  let complianceTier = 'commercial-safe'
  let byodGateType = 'none'
  if (maxRank === 3) {
    complianceTier = 'academic-byod'
    byodGateType = 'non-commercial'
  } else if (maxRank === 2) {
    complianceTier = 'academic-byod'
    byodGateType = 'copyleft-review'
  } else if (maxRank === 1) {
    complianceTier = 'academic-byod'
    byodGateType = 'license-verification'
  }

  const license =
    weightsLicense && weightsLicense !== 'None' && weightsLicense !== 'Same-As-Code' && weightsLicense !== codeLicense
      ? `${codeLicense} (code) + ${weightsLicense} (weights)`
      : codeLicense

  return { complianceTier, byodGateType, license }
}

/**
 * Curated overrides for Notion entries whose URLs/releaseStatus/split licenses
 * require verified correction (e.g., 404 GitHub repos, URL overlaps, split code/weights licenses).
 * Keyed by normalized project name (lowercase trimmed).
 */
const NOTION_ENTRY_OVERRIDES = {
  // Dead/404 or results-only DeepMind / Google Research GitHub entries in Notion
  alphaproteo: {
    url: 'https://deepmind.google/blog/alphaproteo-generates-novel-proteins-for-biology-and-health-research/',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'Gated-Trusted-Tester',
    organization: 'Google DeepMind',
    summaryEn: 'Google DeepMind protein binder design system (Trusted Tester & paper release; no public open-source code/weights).',
  },
  'alphaproof nexus': {
    url: 'https://github.com/google-deepmind/alphaproof-nexus-results',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only (Results-Only Repo)',
    weightsLicense: 'None',
    organization: 'Google DeepMind',
    summaryEn: 'AlphaProof formal mathematics RL prover (repository publishes Lean proof results only, not the RL prover itself).',
  },
  alphaqubit: {
    url: 'https://blog.google/innovation-and-ai/models-and-research/google-deepmind/alphaqubit-quantum-error-correction/',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Google DeepMind & Google Quantum AI',
    summaryEn: 'AI decoder for quantum error correction (Nature 2024 technical paper; no official open-source repository).',
  },
  minervaai: {
    url: 'https://arxiv.org/abs/2206.14858',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Google Research',
    summaryEn: 'Quantitative reasoning LLM trained on scientific & mathematical corpora (paper-only; no standalone open release).',
  },
  autor: {
    url: 'https://github.com/AutoX-AI-Labs/AutoR',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Unavailable-Repo (404)',
    weightsLicense: 'None',
    summaryEn: 'Human-centered 9-stage research harness (listed GitHub repository returned HTTP 404 during verification).',
  },
  'sciagent-skills': {
    url: 'https://github.com/jaechang-hits/SciAgent-Skills',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Unavailable-Repo (404)',
    weightsLicense: 'None',
    summaryEn: '197 bioinformatics/life-science skills for AI agents (listed GitHub repository returned HTTP 404 during verification).',
  },
  econet: {
    url: 'https://github.com/microsoft/EcoNet',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Unavailable-Repo (404)',
    weightsLicense: 'None',
    organization: 'Microsoft',
    summaryEn: 'Ecological modeling AI proposal (listed GitHub repository returned HTTP 404 during verification).',
  },
  pathchat: {
    url: 'https://www.modella.ai/',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    organization: 'Mahmood Lab / Modella AI',
    summaryEn: 'Multimodal generative AI co-pilot for human pathology, commercialized by Modella AI without public source.',
  },
  // Notion URL overlap / redirect resolution
  graphcast: {
    url: 'https://github.com/google-deepmind/weathernext/tree/main/docs/weathernext1_graph',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-SA-4.0',
    organization: 'Google DeepMind',
  },
  gencast: {
    url: 'https://github.com/google-deepmind/weathernext/tree/main/docs/weathernext1_gen',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-SA-4.0',
    organization: 'Google DeepMind',
  },
  weathernext: {
    url: 'https://github.com/google-deepmind/weathernext',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-SA-4.0',
    organization: 'Google DeepMind & Google Research',
  },
  'esm cambrian / esmc': {
    url: 'https://github.com/Biohub/esm/tree/main/esm/models',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'EvolutionaryScale Non-Commercial',
    organization: 'EvolutionaryScale / Biohub',
  },
  esm3: {
    url: 'https://github.com/Biohub/esm',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'EvolutionaryScale Non-Commercial',
    organization: 'EvolutionaryScale / Biohub',
  },
  // Remapped live official GitHub repos for Notion entries that linked to homepage/paper
  'earth-copilot': {
    url: 'https://github.com/microsoft/Planetary-Explorer',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
    organization: 'Microsoft',
  },
  'open engineer': {
    url: 'https://github.com/svd-ai-lab/sim-cli',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
    organization: 'SVD AI Lab',
  },
  principia: {
    url: 'https://pypi.org/project/principia-ai',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  chemcrow: {
    url: 'https://github.com/ur-whitelab/chemcrow-public',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
    organization: 'University of Rochester (White Lab) & EPFL',
  },
  toolmaker: {
    url: 'https://github.com/KatherLab/ToolMaker',
    releaseStatus: 'open-source',
    codeLicense: 'Unspecified',
    weightsLicense: 'None',
    organization: 'Kather Lab',
  },
  autop2c: {
    url: 'https://github.com/shoushouyu/Automated-Paper-to-Code',
    releaseStatus: 'open-source',
    codeLicense: 'Unspecified',
    weightsLicense: 'None',
  },
  chartcoder: {
    url: 'https://github.com/thunlp/ChartCoder',
    releaseStatus: 'open-source',
    codeLicense: 'Unspecified',
    weightsLicense: 'Unspecified',
    organization: 'THUNLP (Tsinghua University)',
  },
  scibench: {
    url: 'https://github.com/mandyyyyii/scibench',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  'agent laboratory': {
    url: 'https://github.com/SamuelSchmidgall/AgentLaboratory',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  agentreview: {
    url: 'https://github.com/Ahren09/AgentReview',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
  },
  'auto-slides': {
    url: 'https://github.com/Westlake-AGI-Lab/Auto-Slides',
    releaseStatus: 'open-source',
    codeLicense: 'Unspecified',
    weightsLicense: 'None',
    organization: 'Westlake AGI Lab',
  },
  docling: {
    url: 'https://github.com/docling-project/docling',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
    organization: 'IBM Research / LF AI & Data',
  },
  'ibm data prep kit: pdf→parquet': {
    url: 'https://github.com/data-prep-kit/data-prep-kit',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
    organization: 'IBM Research',
  },
  'hugging face datasets': {
    url: 'https://github.com/huggingface/datasets',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
    organization: 'Hugging Face',
  },
  'scikit-learn': {
    url: 'https://github.com/scikit-learn/scikit-learn',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'None',
  },
  pytorch: {
    url: 'https://github.com/pytorch/pytorch',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'None',
  },
  scipy: {
    url: 'https://github.com/scipy/scipy',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'None',
  },
  numpy: {
    url: 'https://github.com/numpy/numpy',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'None',
  },
  tensorflow: {
    url: 'https://github.com/tensorflow/tensorflow',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
  },
  ase: {
    url: 'https://gitlab.com/ase/ase',
    releaseStatus: 'open-source',
    codeLicense: 'LGPL-2.1',
    weightsLicense: 'None',
    discipline: 'chemistry',
  },
  sciml: {
    url: 'https://github.com/SciML/DifferentialEquations.jl',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  'better bibtex for zotero': {
    url: 'https://github.com/retorquere/zotero-better-bibtex',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  alhazen: {
    url: 'https://github.com/chanzuckerberg/alhazen',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  // Split-license models (code permissive, weights NC / restricted)
  alphafold3: {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'Non-Commercial (AlphaFold 3 Terms)',
  },
  alphafold: {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-4.0',
  },
  alphagenome: {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'Non-Commercial (AlphaGenome Terms)',
  },
  alphamissense: {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-SA-4.0',
  },
  gnome: {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-4.0',
  },
  neuralgcm: {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-SA-4.0',
  },
  aurora: {
    codeLicense: 'MIT',
    weightsLicense: 'CC-BY-NC-SA-4.0',
  },
  'pangu-weather': {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-SA-4.0',
  },
  rfdiffusion3: {
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'Rosetta Commons Academic',
  },
  fairchem: {
    codeLicense: 'MIT',
    weightsLicense: 'CC-BY-NC-4.0',
  },
  openmm: {
    codeLicense: 'MIT',
    weightsLicense: 'None',
  },
  mace: {
    codeLicense: 'MIT',
    weightsLicense: 'MIT',
  },
  boltz: {
    codeLicense: 'MIT',
    weightsLicense: 'MIT',
  },
  'chai-1': {
    codeLicense: 'Apache-2.0',
    weightsLicense: 'Apache-2.0',
  },
  uma: {
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'FAIR Research License (Non-Commercial)',
  },
  txgemma: {
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'Health AI Developer Foundations (Non-Commercial)',
  },
  'h-optimus': {
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-ND-4.0',
  },
  virchow: {
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-NC-ND-4.0',
  },
  chemgpt: {
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'MIT',
  },
  'prithvi wxc': {
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'Apache-2.0',
  },
  bioprobench: {
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
  },
  // Technical-proposal / paper-only Notion items
  aletheia: {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Google DeepMind',
  },
  'ai co-scientist': {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Google DeepMind & Google Research',
  },
  alphaevolve: {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Google DeepMind',
  },
  researchcodeagent: {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
  },
  'lang-pinn': {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
  },
  scitrust: {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Oak Ridge National Laboratory',
  },
  mdtrajnet: {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    discipline: 'chemistry',
  },
  'scholarly kgqa': {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
  },
  coscientist: {
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    organization: 'Carnegie Mellon University',
  },
  // Closed-source Notion items
  scienceone: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  hyra: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  kosmos: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  'connected papers': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'None' },
  'alphafold server': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Non-Commercial SaaS' },
  omicos: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  promptbio: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  plotlyai: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'None' },
  'google colab ai features': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  'notion ai': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  scispace: { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  'palm-2': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  'research rabbit': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'None' },
  'biomni lab': { releaseStatus: 'closed-source', codeLicense: 'Proprietary', weightsLicense: 'Proprietary' },
  // Open-access dataset / knowledge-base API portals
  qm9: { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'gaia archive': { releaseStatus: 'open-source', codeLicense: 'CC-BY-SA-3.0', weightsLicense: 'None' },
  core: { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  openquantummaterials: { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'semantic scholar': { releaseStatus: 'open-source', codeLicense: 'ODC-By-1.0', weightsLicense: 'None' },
  'protein data bank': { releaseStatus: 'open-source', codeLicense: 'CC0-1.0', weightsLicense: 'None' },
  plantnet: { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'particle data group': { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'ligo open science center': { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'moleculefinder everyday molecules': { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'google dataset search': { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  'human protein atlas': { releaseStatus: 'open-source', codeLicense: 'CC-BY-SA-3.0', weightsLicense: 'None' },
  openalex: { releaseStatus: 'open-source', codeLicense: 'CC0-1.0', weightsLicense: 'None' },
  arxiv: { releaseStatus: 'open-source', codeLicense: 'CC0-1.0', weightsLicense: 'None' },
  'open targets': { releaseStatus: 'open-source', codeLicense: 'Apache-2.0', weightsLicense: 'None' },
  'open catalyst project': { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
  chembl: { releaseStatus: 'open-source', codeLicense: 'CC-BY-SA-3.0', weightsLicense: 'None' },
  'ai for earth': { releaseStatus: 'open-source', codeLicense: 'MIT', weightsLicense: 'None' },
  'materials project': { releaseStatus: 'open-source', codeLicense: 'CC-BY-4.0', weightsLicense: 'None' },
}

/**
 * Curated global web-research additions across all scientific disciplines,
 * explicitly ensuring 2025-2026 Google DeepMind / Google Research technical-proposal-only
 * systems, closed-source platforms/binaries, and missing major open-source AI4S tools.
 */
const WEB_RESEARCH_ADDITIONS = [
  // --- Technical-Proposal / Paper-Only (Google Research / Google DeepMind & peer labs) ---
  {
    name: 'Google Research NMR',
    discipline: 'chemistry',
    subDiscipline: '波谱解析与结构阐明',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'None',
    url: 'https://arxiv.org/abs/2612.28288',
    homepage: 'https://arxiv.org/abs/2612.28288',
    organization: 'Google Research',
    summaryZh: 'Google Research 提出的化学接地多智能体实验核磁共振（1D/2D NMR）分子结构自动阐明系统（arXiv:2612.28288），结合 Gemini 协作代理与 RDKit/Uni-Mol 局部物理验证器，在 20 种复杂分子基准上达到 95% Top-1 精准匹配，暂无官方开源代码。',
    summaryEn: 'Chemically grounded agentic molecular structure elucidation system from experimental 1D/2D NMR data by Google Research (arXiv:2612.28288).',
  },
  {
    name: 'Google DeepReview',
    discipline: 'literature-knowledge',
    subDiscipline: '自动同行评审与论文深度审阅',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only (Web/API Service)',
    weightsLicense: 'Proprietary',
    url: 'https://research.google/deepreview/',
    homepage: 'https://research.google/blog/analyzing-technical-documents-with-deep-review/',
    organization: 'Google Research',
    summaryZh: 'Google Research 推出的多阶段智能体长篇科研论文自动评审系统（Deep Review），可分章节并行核查数学推导、实验证据与逻辑漏洞（提供限额 Web/API 试用，未开源代码）。',
    summaryEn: 'Google Research multi-stage agentic system for rigorous peer-review feedback and technical verification of research manuscripts.',
  },
  {
    name: 'Google Tx-LLM',
    discipline: 'bioinformatics',
    subDiscipline: '治疗学与药物发现大语言模型',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'Proprietary',
    url: 'https://arxiv.org/abs/2406.06316',
    homepage: 'https://arxiv.org/abs/2406.06316',
    organization: 'Google Research & Google DeepMind',
    summaryZh: '面向全流程药物发现（66 项治疗学任务、709 个数据集）的通用大语言模型（arXiv:2406.06316，基于 PaLM-2 微调），未公开发布模型权重与独立代码仓库。',
    summaryEn: 'Generalist LLM for therapeutics spanning 66 drug discovery tasks by Google Research & DeepMind (arXiv:2406.06316; paper-only).',
  },
  {
    name: 'Med-PaLM 2',
    discipline: 'bioinformatics',
    subDiscipline: '临床医学大语言模型',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'Proprietary',
    url: 'https://sites.research.google/med-palm/',
    homepage: 'https://sites.research.google/med-palm/',
    organization: 'Google Research & Google DeepMind',
    summaryZh: 'Google 医学专家级大语言模型（Med-PaLM 2），在 USMLE 医学执照考试基准达到 86.5%，仅发表技术报告与受控 MedLM 企业接入，未开源代码与权重。',
    summaryEn: 'Google medical question-answering LLM reaching expert clinician performance; research paper and gated MedLM service without open weights.',
  },
  {
    name: 'Google AMIE',
    discipline: 'bioinformatics',
    subDiscipline: '临床诊断对话智能体',
    releaseStatus: 'technical-proposal/paper-only',
    codeLicense: 'Paper-Only',
    weightsLicense: 'Proprietary',
    url: 'https://research.google/blog/amie-a-research-ai-system-for-diagnostic-medical-reasoning-and-conversations/',
    homepage: 'https://research.google/blog/amie-a-research-ai-system-for-diagnostic-medical-reasoning-and-conversations/',
    organization: 'Google Research & Google DeepMind',
    summaryZh: 'Articulate Medical Intelligence Explorer（AMIE），基于自博弈模拟环境训练的临床诊断对话与医学推理智能体（Nature/Lancet 论文方案，未开源）。',
    summaryEn: 'Diagnostic medical reasoning and clinical conversation AI system trained via simulated self-play by Google Research.',
  },
  // --- Closed-source / commercial / closed academic binaries ---
  {
    name: 'Isomorphic Labs',
    discipline: 'bioinformatics',
    subDiscipline: 'AI 药物研发商业平台',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    url: 'https://www.isomorphiclabs.com/',
    homepage: 'https://www.isomorphiclabs.com/',
    organization: 'Isomorphic Labs (Alphabet)',
    summaryZh: 'Alphabet 旗下 AI 药物研发公司，联合 Google DeepMind 研发 AlphaFold 3 及下一代闭源药物设计引擎 IsoDDE。',
    summaryEn: 'Alphabet AI-first drug discovery company operating proprietary biomolecular design engines.',
  },
  {
    name: 'Chai-2',
    discipline: 'bioinformatics',
    subDiscipline: '零样本抗体与蛋白质从头设计',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    url: 'https://www.chaidiscovery.com/',
    homepage: 'https://www.chaidiscovery.com/',
    organization: 'Chai Discovery',
    summaryZh: 'Chai Discovery 发布的闭源抗体与小蛋白从头设计多模态基础模型（与开源 Chai-1 区分）。',
    summaryEn: 'Closed-source zero-shot antibody and miniprotein design model by Chai Discovery (distinct from open-source Chai-1).',
  },
  {
    name: 'Insilico Pharma.AI',
    discipline: 'bioinformatics',
    subDiscipline: '端到端 AI 制药平台',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    url: 'https://insilico.com/platform',
    homepage: 'https://insilico.com/platform',
    organization: 'Insilico Medicine',
    summaryZh: '英矽智能商业化生成式 AI 制药平台（PandaOmics / Chemistry42 / InClinico），覆盖靶点发现到临床试验预测。',
    summaryEn: 'Commercial generative AI drug discovery suite (PandaOmics, Chemistry42, InClinico) by Insilico Medicine.',
  },
  {
    name: 'Recursion OS',
    discipline: 'bioinformatics',
    subDiscipline: '表型组学与自动化药物发现',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    url: 'https://www.recursion.com/',
    homepage: 'https://www.recursion.com/',
    organization: 'Recursion Pharmaceuticals',
    summaryZh: 'Recursion 闭源工业级生物医学实验自动化与表型组学多模态基础模型平台（Phenom / BioHive）。',
    summaryEn: 'Proprietary automated phenomics and multimodal drug discovery operating system by Recursion.',
  },
  {
    name: 'Schrödinger',
    discipline: 'chemistry',
    subDiscipline: '计算化学与分子模拟套件',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    url: 'https://www.schrodinger.com/',
    homepage: 'https://www.schrodinger.com/',
    organization: 'Schrödinger, Inc.',
    summaryZh: '商业计算化学与药物设计工业标准软件套件（Maestro / FEP+ / Glide / Jaguar）。',
    summaryEn: 'Commercial computational chemistry and physics-based molecular modeling suite (Maestro, FEP+, Glide).',
  },
  {
    name: 'ORCA',
    discipline: 'chemistry',
    subDiscipline: '从头算量子化学软件',
    releaseStatus: 'closed-source',
    codeLicense: 'Academic-Binary-Only',
    weightsLicense: 'None',
    url: 'https://orcaforum.kofo.mpg.de/',
    homepage: 'https://orcaforum.kofo.mpg.de/',
    organization: 'Max Planck Institute for Kohlenforschung',
    summaryZh: '广泛使用的现代电子结构量子化学程序（学术免费但仅发布闭源二进制文件，未公开源码）。',
    summaryEn: 'Modern electronic structure quantum chemistry package distributed as closed-source free-for-academic binaries.',
  },
  {
    name: 'Gaussian',
    discipline: 'chemistry',
    subDiscipline: '计算量子化学套件',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'None',
    url: 'https://gaussian.com/',
    homepage: 'https://gaussian.com/',
    organization: 'Gaussian, Inc.',
    summaryZh: '经典商业闭源量子化学与 DFT 电子结构计算软件。',
    summaryEn: 'Commercial proprietary computational quantum chemistry and electronic structure software suite.',
  },
  {
    name: 'VASP',
    discipline: 'materials',
    subDiscipline: '第一性原理 DFT 材料计算',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'None',
    url: 'https://www.vasp.at/',
    homepage: 'https://www.vasp.at/',
    organization: 'VASP Software GmbH / University of Vienna',
    summaryZh: 'Vienna Ab initio Simulation Package，材料科学第一性原理平面波赝势 DFT 商业/学术授权闭源软件。',
    summaryEn: 'Vienna Ab initio Simulation Package for atomic-scale materials modeling under commercial/academic license.',
  },
  {
    name: 'NVIDIA BioNeMo Cloud',
    discipline: 'bioinformatics',
    subDiscipline: '生物医药云端推理与微调服务',
    releaseStatus: 'closed-source',
    codeLicense: 'Proprietary',
    weightsLicense: 'Proprietary',
    url: 'https://www.nvidia.com/en-us/clara/bionemo/',
    homepage: 'https://www.nvidia.com/en-us/clara/bionemo/',
    organization: 'NVIDIA',
    summaryZh: 'NVIDIA 托管式生物分子基础模型云端 NIM 与平台服务（与开源 bionemo-framework 区分）。',
    summaryEn: 'NVIDIA managed cloud NIM microservices and commercial platform for biomolecular AI (distinct from open bionemo-framework).',
  },
  // --- Open-source global additions missing from Notion ---
  {
    name: 'Boltz-2',
    discipline: 'bioinformatics',
    subDiscipline: '结构预测与结合亲和力联合建模',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'MIT',
    url: 'https://github.com/jwohlwend/boltz/blob/main/README.md',
    homepage: 'https://github.com/jwohlwend/boltz',
    organization: 'MIT Jameel Clinic / Recursion',
    summaryZh: 'MIT 开源的生物分子复合物结构与结合亲和力（接近 FEP 精度、快 1000 倍）联合基础模型，代码与权重均采用商用友好 MIT 协议。',
    summaryEn: 'MIT-licensed biomolecular foundation model jointly predicting 3D complex structures and binding affinities.',
  },
  {
    name: 'FourCastNet',
    discipline: 'earth-climate',
    subDiscipline: '全球高分辨率气象预报',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'CC-BY-NC-4.0',
    url: 'https://github.com/NVlabs/FourCastNet',
    homepage: 'https://github.com/NVlabs/FourCastNet',
    organization: 'NVIDIA Research & LBNL',
    summaryZh: '基于 Adaptive Fourier Neural Operator (AFNO) 的全球高分辨率数据驱动气象预报模型。',
    summaryEn: 'Fourier Neural Operator-based high-resolution global weather forecasting model by NVIDIA & LBNL.',
  },
  {
    name: 'PySCF',
    discipline: 'chemistry',
    subDiscipline: 'Python 量子化学电子结构框架',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
    url: 'https://github.com/pyscf/pyscf',
    homepage: 'https://pyscf.org/',
    organization: 'PySCF Community',
    summaryZh: '开源 Python 量子化学计算框架，支持 HF、DFT、CCSD(T)、CASSCF 与周期性体系，广泛用于 ML 量子化学数据生成与 AI4S 工作流。',
    summaryEn: 'Open-source Python-based Simulations of Chemistry Framework supporting HF, DFT, coupled-cluster, and periodic systems.',
  },
  {
    name: 'Scanpy',
    discipline: 'bioinformatics',
    subDiscipline: '单细胞组学分析工具包',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'None',
    url: 'https://github.com/scverse/scanpy',
    homepage: 'https://scanpy.readthedocs.io/',
    organization: 'scverse / Helmholtz Munich',
    summaryZh: 'Python 单细胞基因表达数据大规模分析核心工具包（AnnData 生态），广泛用于单细胞基础模型预处理与轨迹推断。',
    summaryEn: 'Scalable Python toolkit for analyzing single-cell gene expression data built around AnnData.',
  },
  {
    name: 'MuJoCo',
    discipline: 'physics-astronomy',
    subDiscipline: '多体物理仿真引擎',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'None',
    url: 'https://github.com/google-deepmind/mujoco',
    homepage: 'https://mujoco.org/',
    organization: 'Google DeepMind',
    summaryZh: 'Google DeepMind 开源的高精度多体接触动力学物理仿真引擎（Apache-2.0），广泛用于科学机器人与可微物理控制。',
    summaryEn: 'Open-source Multi-Joint dynamics with Contact physics simulation engine maintained by Google DeepMind.',
  },
  {
    name: 'AlphaProtein Novo',
    discipline: 'bioinformatics',
    subDiscipline: '蛋白质与酶从头扩散设计',
    releaseStatus: 'open-source',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'CC-BY-4.0',
    url: 'https://github.com/google-deepmind/alphaprotein-novo',
    homepage: 'https://github.com/google-deepmind/alphaprotein-novo',
    organization: 'Google DeepMind',
    summaryZh: 'Google DeepMind 开源的基于扩散模型的从头酶与蛋白质设计流水线（代码 Apache-2.0，其余材料 CC-BY-4.0）。',
    summaryEn: 'Google DeepMind open-source generative diffusion pipeline for de novo enzyme and protein design.',
  },
  {
    name: 'DeepReviewer-v2',
    discipline: 'literature-knowledge',
    subDiscipline: '开源多视角自动论文评审',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'MIT',
    url: 'https://github.com/ResearAI/DeepReviewer-v2',
    homepage: 'https://github.com/ResearAI/DeepReviewer-v2',
    organization: 'WestlakeNLP (ResearAI)',
    summaryZh: '开源的学术论文多视角自动同行评审框架（MIT），支持深度检索核验与模拟多审稿人评审意见（与 Google 闭源 Deep Review 区分）。',
    summaryEn: 'Open-source multi-perspective automated peer-review model and pipeline (distinct from Google Deep Review).',
  },
  {
    name: 'OpenAIReview',
    discipline: 'literature-knowledge',
    subDiscipline: '开源多智能体论文审稿助手',
    releaseStatus: 'open-source',
    codeLicense: 'MIT',
    weightsLicense: 'None',
    url: 'https://github.com/ChicagoHAI/OpenAIReview',
    homepage: 'https://github.com/ChicagoHAI/OpenAIReview',
    organization: 'University of Chicago HAI Lab',
    summaryZh: '芝加哥大学 HAI Lab 开源的多智能体论文初稿审阅与分级反馈工具。',
    summaryEn: 'Open-source multi-agent academic draft review tool providing structured severity-tiered feedback.',
  },
  {
    name: 'Biopython',
    discipline: 'bioinformatics',
    subDiscipline: '生物信息学基础计算库',
    releaseStatus: 'open-source',
    codeLicense: 'BSD-3-Clause',
    weightsLicense: 'None',
    url: 'https://github.com/biopython/biopython',
    homepage: 'https://biopython.org/',
    organization: 'Open Bioinformatics Foundation',
    summaryZh: '生物信息学核心 Python 基础库，涵盖序列分析、PDB 结构解析、BLAST/Entrez 接口与系统发育分析。',
    summaryEn: 'Freely available Python tools for computational molecular biology and bioinformatics.',
  },
  {
    name: 'LAMMPS',
    discipline: 'materials',
    subDiscipline: '经典与机器学习分子动力学',
    releaseStatus: 'open-source',
    codeLicense: 'GPL-2.0',
    weightsLicense: 'None',
    url: 'https://github.com/lammps/lammps',
    homepage: 'https://www.lammps.org/',
    organization: 'Sandia National Laboratories / Temple University',
    summaryZh: '大规模原子/分子并行模拟器（GPL-2.0），支持与 MACE、DeepMD-kit、NequIP 等 AI 势函数无缝耦合。',
    summaryEn: 'Large-scale Atomic/Molecular Massively Parallel Simulator supporting ML interatomic potentials.',
  },
  {
    name: 'Quantum ESPRESSO',
    discipline: 'materials',
    subDiscipline: '开源第一性原理 DFT 套件',
    releaseStatus: 'open-source',
    codeLicense: 'GPL-2.0',
    weightsLicense: 'None',
    url: 'https://github.com/QEF/q-e',
    homepage: 'https://www.quantum-espresso.org/',
    organization: 'Quantum ESPRESSO Foundation',
    summaryZh: '开源平面波赝势密度泛函理论（DFT）电子结构计算与材料模拟套件（GPL-2.0）。',
    summaryEn: 'Open-source integrated suite of computer codes for electronic-structure calculations and materials modeling at nanoscale.',
  },
  {
    name: 'CP2K',
    discipline: 'chemistry',
    subDiscipline: '从头算分子动力学与量子化学',
    releaseStatus: 'open-source',
    codeLicense: 'GPL-2.0',
    weightsLicense: 'None',
    url: 'https://github.com/cp2k/cp2k',
    homepage: 'https://www.cp2k.org/',
    organization: 'CP2K Developers Group',
    summaryZh: '开源量子化学与固态物理模拟程序（GPL-2.0），广泛用于 AIMD 与机器学习势主动学习标注。',
    summaryEn: 'Open-source quantum chemistry and solid-state physics software package for atomistic simulations.',
  },
  {
    name: 'NWChem',
    discipline: 'chemistry',
    subDiscipline: '高性能并行计算化学',
    releaseStatus: 'open-source',
    codeLicense: 'Eiffel-2.0',
    weightsLicense: 'None',
    url: 'https://github.com/nwchemgit/nwchem',
    homepage: 'https://nwchemgit.github.io/',
    organization: 'Pacific Northwest National Laboratory (PNNL)',
    summaryZh: '美国太平洋西北国家实验室开源的高性能并行从头算量子化学与分子动力学程序。',
    summaryEn: 'Open-source high-performance computational chemistry tool developed at PNNL.',
  },
]

function makeAsciiBaseSlug(name, canonicalUrl) {
  const raw = String(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')

  if (!raw) {
    return `proj-${sha256Hex(canonicalUrl).slice(0, 8)}`
  }
  return raw.slice(0, 36).replace(/-+$/g, '') || `proj-${sha256Hex(canonicalUrl).slice(0, 8)}`
}

function ownerSlugFromUrl(canonicalUrl) {
  try {
    const u = new URL(canonicalUrl)
    const segs = u.pathname.split('/').filter(Boolean)
    const cand = segs[0] || u.hostname.split('.')[0]
    return cand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 10)
  } catch {
    return ''
  }
}

function escapeCsvCell(value) {
  const str = value == null ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

async function refreshGithubCache(existingCache, allUrls) {
  const repoMap = new Map()
  for (const u of allUrls) {
    const key = extractGithubRepoKey(u)
    if (key) {
      const [owner, name] = key.split('/')
      repoMap.set(key, { owner, name })
    }
  }
  const repos = [...repoMap.values()]
  const next = { fetchedAt: new Date().toISOString(), repos: { ...(existingCache.repos || {}) } }
  const BATCH = 40
  for (let i = 0; i < repos.length; i += BATCH) {
    const chunk = repos.slice(i, i + BATCH)
    const fields = chunk
      .map(
        (r, idx) =>
          `r${idx}: repository(owner: ${JSON.stringify(r.owner)}, name: ${JSON.stringify(r.name)}) { nameWithOwner url homepageUrl isArchived isDisabled licenseInfo { spdxId name } l1: object(expression: "HEAD:LICENSE") { ... on Blob { text } } }`,
      )
      .join('\n')
    const query = `query {\n${fields}\n}`
    let out
    try {
      out = execFileSync('gh', ['api', 'graphql', '-f', `query=${query}`], {
        encoding: 'utf8',
        maxBuffer: 20 * 1024 * 1024,
      })
    } catch (err) {
      out = err.stdout ? err.stdout.toString('utf8') : '{}'
    }
    const parsed = JSON.parse(out)
    const data = parsed.data || {}
    for (let idx = 0; idx < chunk.length; idx++) {
      const key = `${chunk[idx].owner}/${chunk[idx].name}`.toLowerCase()
      const val = data[`r${idx}`]
      if (val) {
        const entry = {
          exists: true,
          nameWithOwner: val.nameWithOwner,
          url: val.url,
          homepageUrl: val.homepageUrl || null,
          isArchived: Boolean(val.isArchived),
          isDisabled: Boolean(val.isDisabled),
          spdxId: val.licenseInfo?.spdxId || null,
          licenseName: val.licenseInfo?.name || null,
        }
        const blob = val.l1?.text?.slice(0, 1500) || ''
        if ((!entry.spdxId || entry.spdxId === 'NOASSERTION') && blob) {
          if (/non[- ]commercial|for academic.*only|not for commercial/i.test(blob)) {
            entry.detectedLicense = /cc[- ]by[- ]nc[- ]sa/i.test(blob)
              ? 'CC-BY-NC-SA-4.0'
              : /cc[- ]by[- ]nc/i.test(blob)
                ? 'CC-BY-NC-4.0'
                : 'Non-Commercial'
          } else if (/Apache License\s*,?\s*Version 2\.0/i.test(blob)) entry.detectedLicense = 'Apache-2.0'
          else if (/MIT License|Permission is hereby granted, free of charge/i.test(blob)) entry.detectedLicense = 'MIT'
          else if (/GNU AFFERO GENERAL PUBLIC LICENSE/i.test(blob)) entry.detectedLicense = 'AGPL-3.0'
          else if (/GNU GENERAL PUBLIC LICENSE\s*Version 3/i.test(blob)) entry.detectedLicense = 'GPL-3.0'
          else if (/GNU GENERAL PUBLIC LICENSE\s*Version 2/i.test(blob)) entry.detectedLicense = 'GPL-2.0'
          else if (/GNU LESSER GENERAL PUBLIC LICENSE\s*Version 3/i.test(blob)) entry.detectedLicense = 'LGPL-3.0'
          else if (/GNU LESSER GENERAL PUBLIC LICENSE\s*Version 2\.1/i.test(blob)) entry.detectedLicense = 'LGPL-2.1'
          else if (/Redistribution and use in source and binary forms/i.test(blob)) {
            entry.detectedLicense = /neither the name of/i.test(blob) ? 'BSD-3-Clause' : 'BSD-2-Clause'
          }
        }
        next.repos[key] = entry
      } else {
        next.repos[key] = { exists: false }
      }
    }
  }
  writeFileSync(GH_CACHE_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8')
  return next
}

async function main() {
  const shouldRefreshGithub = process.argv.includes('--refresh-github')
  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8'))
  let ghCache = existsSync(GH_CACHE_PATH) ? JSON.parse(readFileSync(GH_CACHE_PATH, 'utf8')) : { repos: {} }

  const rawRows = [
    ...seed.sources.agents.rows.map((r) => ({ ...r, _source: 'notion-agents' })),
    ...seed.sources.master.rows.map((r) => ({ ...r, _source: 'notion-master' })),
  ]

  // Deduplicate Notion & web entries by canonical URL
  const byCanonicalUrl = new Map()

  for (const row of rawRows) {
    const name = String(row['项目名称'] || '').trim()
    const nameKey = name.toLowerCase()
    const ov = NOTION_ENTRY_OVERRIDES[nameKey] || {}
    const effectiveUrl = ov.url || row['项目链接']
    const canonicalUrl = canonicalizeUrl(effectiveUrl)

    const existing = byCanonicalUrl.get(canonicalUrl)
    const sourceTag = row._source
    const homepage = row['团队资料入口'] ? String(row['团队资料入口']).trim() : null

    if (existing) {
      if (!existing.sources.includes(sourceTag)) existing.sources.push(sourceTag)
      if (!existing.homepage && homepage) existing.homepage = homepage
      if ((!existing.organization || existing.organization.includes('待核实')) && row['开发团队背景']) {
        existing.organization = String(row['开发团队背景']).trim()
      }
      if (!existing.summaryZh && row['中文简介']) existing.summaryZh = String(row['中文简介']).trim()
      continue
    }

    byCanonicalUrl.set(canonicalUrl, {
      name,
      discipline: ov.discipline || mapDiscipline(row['主分类'], row['细分方向'], name, row['中文简介']),
      subDiscipline: String(row['细分方向'] || '').trim(),
      summaryZh: String(row['中文简介'] || '').trim(),
      summaryEn: ov.summaryEn || '',
      url: canonicalUrl,
      homepage: homepage && homepage !== canonicalUrl ? homepage : null,
      organization: ov.organization || String(row['开发团队背景'] || 'Unknown').trim(),
      sources: [sourceTag],
      _override: ov,
    })
  }

  for (const add of WEB_RESEARCH_ADDITIONS) {
    const canonicalUrl = canonicalizeUrl(add.url)
    const existing = byCanonicalUrl.get(canonicalUrl)
    if (existing) {
      if (!existing.sources.includes('web-research')) existing.sources.push('web-research')
      existing.summaryEn = existing.summaryEn || add.summaryEn
      continue
    }
    byCanonicalUrl.set(canonicalUrl, {
      name: add.name,
      discipline: add.discipline,
      subDiscipline: add.subDiscipline,
      summaryZh: add.summaryZh,
      summaryEn: add.summaryEn,
      url: canonicalUrl,
      homepage: add.homepage || null,
      organization: add.organization,
      sources: ['web-research'],
      _override: {
        releaseStatus: add.releaseStatus,
        codeLicense: add.codeLicense,
        weightsLicense: add.weightsLicense,
      },
    })
  }

  if (shouldRefreshGithub) {
    ghCache = await refreshGithubCache(
      ghCache,
      [...byCanonicalUrl.values()].map((e) => e.url),
    )
  }

  // Deterministic ordering before slug assignment: sort by discipline, releaseStatus, name
  const prelim = [...byCanonicalUrl.values()].map((item) => {
    const ov = item._override || {}
    const ghKey = extractGithubRepoKey(item.url)
    const gh = ghKey ? ghCache.repos?.[ghKey] : null

    let releaseStatus = ov.releaseStatus
    if (!releaseStatus) {
      if (ghKey) {
        releaseStatus = gh && gh.exists === false ? 'technical-proposal/paper-only' : 'open-source'
      } else if (item.url.includes('huggingface.co/datasets/') || item.url.includes('huggingface.co/')) {
        releaseStatus = 'open-source'
      } else {
        releaseStatus = 'technical-proposal/paper-only'
      }
    }

    let codeLicense = ov.codeLicense
    if (!codeLicense) {
      if (releaseStatus === 'closed-source') codeLicense = 'Proprietary'
      else if (releaseStatus === 'technical-proposal/paper-only') codeLicense = 'Paper-Only'
      else if (gh?.exists) {
        codeLicense = gh.detectedLicense || (gh.spdxId && gh.spdxId !== 'NOASSERTION' ? gh.spdxId : 'Unspecified')
      } else {
        codeLicense = 'Unspecified'
      }
    }

    let weightsLicense = ov.weightsLicense
    if (!weightsLicense) {
      weightsLicense = releaseStatus === 'closed-source' ? 'Proprietary' : 'None'
    }

    const { complianceTier, byodGateType, license } = evaluateCompliance(releaseStatus, codeLicense, weightsLicense)

    const summaryEn =
      item.summaryEn ||
      `${item.name} (${DISCIPLINE_LABELS[item.discipline].en}${item.subDiscipline ? ` - ${item.subDiscipline}` : ''}).`

    return {
      name: item.name,
      discipline: item.discipline,
      subDiscipline: item.subDiscipline || DISCIPLINE_LABELS[item.discipline].zh,
      releaseStatus,
      codeLicense,
      weightsLicense,
      license,
      complianceTier,
      byodGateType,
      url: item.url,
      homepage: item.homepage || (gh?.homepageUrl ? gh.homepageUrl : null),
      organization: item.organization,
      summaryZh: item.summaryZh,
      summaryEn,
      sources: item.sources,
      _ghArchived: Boolean(gh?.isArchived),
    }
  })

  prelim.sort((a, b) => a.url.localeCompare(b.url) || a.name.localeCompare(b.name))

  // Assign collision-free slugs & tool names
  const usedSlugs = new Set()
  const usedToolPrefixes = new Set()
  const projects = prelim.map((p) => {
    const base = makeAsciiBaseSlug(p.name, p.url)
    let slug = base
    if (usedSlugs.has(slug)) {
      const ownerPart = ownerSlugFromUrl(p.url)
      if (ownerPart && !usedSlugs.has(`${base}-${ownerPart}`)) {
        slug = `${base}-${ownerPart}`
      } else {
        let i = 2
        while (usedSlugs.has(`${base}-${i}`)) i++
        slug = `${base}-${i}`
      }
    }
    usedSlugs.add(slug)

    const id = `ai4s-${slug}`
    let packageSlug = null
    let packageName = null
    let packageDir = null
    let toolNames = []

    if (p.releaseStatus === 'open-source') {
      packageSlug = id
      packageName = `@sci-workbench/dsh-${packageSlug}`
      packageDir = `workbench/packages/${packageSlug}`

      let snake = slug.replace(/-/g, '_').replace(/^(\d)/, 'n$1').slice(0, 50)
      let toolPrefix = `ai4s_${snake}`
      if (usedToolPrefixes.has(toolPrefix)) {
        let j = 2
        while (usedToolPrefixes.has(`${toolPrefix.slice(0, 48)}_${j}`)) j++
        toolPrefix = `${toolPrefix.slice(0, 48)}_${j}`
      }
      usedToolPrefixes.add(toolPrefix)
      toolNames = [`${toolPrefix}_info`, `${toolPrefix}_run`]
    }

    const { _ghArchived, ...rest } = p
    return {
      id,
      ...rest,
      packageSlug,
      packageName,
      packageDir,
      toolNames,
    }
  })

  // Sort final output cleanly: discipline -> releaseStatus -> name
  projects.sort(
    (a, b) =>
      a.discipline.localeCompare(b.discipline) ||
      a.releaseStatus.localeCompare(b.releaseStatus) ||
      a.name.localeCompare(b.name),
  )

  // Validation assertions
  const seenUrls = new Set()
  const seenIds = new Set()
  const seenPackageNames = new Set()
  const seenToolNames = new Set()
  const pkgNameRe = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/u

  for (const p of projects) {
    if (seenUrls.has(p.url)) throw new Error(`Duplicate canonical URL: ${p.url}`)
    seenUrls.add(p.url)
    if (seenIds.has(p.id)) throw new Error(`Duplicate project id: ${p.id}`)
    seenIds.add(p.id)
    if (!VALID_DISCIPLINES.has(p.discipline)) throw new Error(`Invalid discipline: ${p.discipline}`)

    if (p.releaseStatus === 'open-source') {
      if (!p.packageSlug || !p.packageName || !p.packageDir) throw new Error(`Missing package fields on ${p.id}`)
      if (p.packageSlug.length > 51) throw new Error(`packageSlug > 51 chars: ${p.packageSlug}`)
      if (!pkgNameRe.test(p.packageName) || p.packageName.length > 214) {
        throw new Error(`Invalid packageName: ${p.packageName}`)
      }
      if (seenPackageNames.has(p.packageName)) throw new Error(`Duplicate packageName: ${p.packageName}`)
      seenPackageNames.add(p.packageName)
      if (!Array.isArray(p.toolNames) || p.toolNames.length !== 2) throw new Error(`Invalid toolNames on ${p.id}`)
      for (const tn of p.toolNames) {
        if (tn.length > 64 || tn === 'run_code') throw new Error(`Invalid tool name ${tn} on ${p.id}`)
        if (seenToolNames.has(tn)) throw new Error(`Duplicate tool name ${tn}`)
        seenToolNames.add(tn)
      }
      if (p.complianceTier !== 'commercial-safe' && p.complianceTier !== 'academic-byod') {
        throw new Error(`Invalid complianceTier for open-source ${p.id}: ${p.complianceTier}`)
      }
    } else {
      if (p.packageSlug !== null || p.packageName !== null || p.packageDir !== null) {
        throw new Error(`Non-open-source ${p.id} must have null package fields`)
      }
      if (p.toolNames.length !== 0) throw new Error(`Non-open-source ${p.id} must have empty toolNames`)
      if (p.complianceTier !== 'not-applicable') {
        throw new Error(`Non-open-source ${p.id} must have complianceTier not-applicable`)
      }
    }
  }

  // Build summary
  const summary = {
    totalUnique: projects.length,
    byReleaseStatus: {
      'open-source': projects.filter((p) => p.releaseStatus === 'open-source').length,
      'closed-source': projects.filter((p) => p.releaseStatus === 'closed-source').length,
      'technical-proposal/paper-only': projects.filter((p) => p.releaseStatus === 'technical-proposal/paper-only').length,
    },
    byComplianceTier: {
      'commercial-safe': projects.filter((p) => p.complianceTier === 'commercial-safe').length,
      'academic-byod': projects.filter((p) => p.complianceTier === 'academic-byod').length,
      'not-applicable': projects.filter((p) => p.complianceTier === 'not-applicable').length,
    },
    byByodGateType: {
      none: projects.filter((p) => p.byodGateType === 'none').length,
      'non-commercial': projects.filter((p) => p.byodGateType === 'non-commercial').length,
      'copyleft-review': projects.filter((p) => p.byodGateType === 'copyleft-review').length,
      'license-verification': projects.filter((p) => p.byodGateType === 'license-verification').length,
    },
    byDiscipline: {},
  }
  for (const d of VALID_DISCIPLINES) {
    const sub = projects.filter((p) => p.discipline === d)
    summary.byDiscipline[d] = {
      total: sub.length,
      openSource: sub.filter((p) => p.releaseStatus === 'open-source').length,
      closedSource: sub.filter((p) => p.releaseStatus === 'closed-source').length,
      technicalProposalOnly: sub.filter((p) => p.releaseStatus === 'technical-proposal/paper-only').length,
    }
  }

  const outputJson = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    localDiskSearch: {
      searchedRoot: '/Users/flunent',
      standaloneAi4sSpreadsheetFound: false,
      unrelatedLocalSpreadsheets: [
        '/Users/flunent/WorkBuddy AI/2026-12-23-16-06-54/FR-FCM-Z4KT_31色全光谱流式/实验记录表.xlsx',
        '/Users/flunent/sci-workbench/workbench/fixtures/sample-expression.csv',
      ],
      authoritativeCatalogSources: [
        `Notion: AI for Science 项目总表 (425bfeee-e491-8130-a3a3-000b1e9ee9ab, ${seed.sources.master.rowCount} rows)`,
        `Notion: AI for Science 科研智能体 (425bfeee-e491-8178-aa19-000b6db83fa0, ${seed.sources.agents.rowCount} rows)`,
        `Global Web Research (${WEB_RESEARCH_ADDITIONS.length} curated 2025-2026 additions & GitHub GraphQL license verification)`,
      ],
    },
    summary,
    projects,
  }

  writeFileSync(OUT_JSON_PATH, JSON.stringify(outputJson, null, 2) + '\n', 'utf8')

  // Write CSV (UTF-8 with BOM, RFC-4180)
  const csvHeaders = [
    'id',
    'name',
    'discipline',
    'subDiscipline',
    'releaseStatus',
    'codeLicense',
    'weightsLicense',
    'license',
    'complianceTier',
    'byodGateType',
    'url',
    'organization',
    'summaryZh',
    'packageName',
    'packageDir',
    'sources',
  ]
  const csvLines = [csvHeaders.join(',')]
  for (const p of projects) {
    const row = [
      p.id,
      p.name,
      p.discipline,
      p.subDiscipline,
      p.releaseStatus,
      p.codeLicense,
      p.weightsLicense,
      p.license,
      p.complianceTier,
      p.byodGateType,
      p.url,
      p.organization,
      p.summaryZh,
      p.packageName ?? '',
      p.packageDir ?? '',
      p.sources.join('|'),
    ].map(escapeCsvCell)
    csvLines.push(row.join(','))
  }
  writeFileSync(OUT_CSV_PATH, '\uFEFF' + csvLines.join('\r\n') + '\r\n', 'utf8')

  // Write AI4S_INVENTORY.md
  const paperOnly = projects.filter((p) => p.releaseStatus === 'technical-proposal/paper-only')
  const closed = projects.filter((p) => p.releaseStatus === 'closed-source')
  const open = projects.filter((p) => p.releaseStatus === 'open-source')

  const escMd = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')

  const md = [
    '# Global AI for Science (AI4S) Unified Inventory',
    '',
    `Generated: \`${outputJson.generatedAt}\` | Total Unique Projects: **${summary.totalUnique}**`,
    '',
    '## 1. Local Disk Discovery & Authoritative Sources Audit',
    '',
    '- **Local Disk Search (`/Users/flunent`, `*.xlsx`, `*.xls`, `*.csv`)**: Confirmed **no standalone local AI4S Excel/CSV catalog file** exists on disk (only unrelated lab files such as `实验记录表.xlsx` and the test fixture `workbench/fixtures/sample-expression.csv`).',
    `- **Authoritative Prior Catalog (Notion, snapshotted in \`workbench/inventory/seed-notion.json\`)**:`,
    `  - \`AI for Science 项目总表\` (\`425bfeee-e491-8130-a3a3-000b1e9ee9ab\`): **${seed.sources.master.rowCount}** raw rows`,
    `  - \`AI for Science 科研智能体\` (\`425bfeee-e491-8178-aa19-000b6db83fa0\`): **${seed.sources.agents.rowCount}** raw rows`,
    `- **Cross-Table Merge, URL Verification & Global Web Research**: Deduplicated Notion rows (including resolving \`GraphCast\`/\`GenCast\`/\`WeatherNext\` monorepo overlaps, dead/404 GitHub links such as \`google-deepmind/alphaproteo\` and \`google-deepmind/alphaqubit\`, and results-only \`google-deepmind/alphaproof-nexus-results\`), merged **${WEB_RESEARCH_ADDITIONS.length}** curated 2025–2026 global additions, and verified GitHub SPDX licenses via \`gh api graphql\` (\`workbench/inventory/github-licenses-cache.json\`).`,
    '',
    '## 2. Summary Statistics',
    '',
    '### By Release Status',
    '| Release Status | Count | Plugin Generation Policy |',
    '|---|---:|---|',
    `| \`open-source\` | ${summary.byReleaseStatus['open-source']} | 1:1 \`dsh\` plugin package in \`workbench/packages/ai4s-<slug>/\` |`,
    `| \`closed-source\` | ${summary.byReleaseStatus['closed-source']} | Inventory only (0 plugins) |`,
    `| \`technical-proposal/paper-only\` | ${summary.byReleaseStatus['technical-proposal/paper-only']} | Inventory only (0 plugins) |`,
    `| **Total** | **${summary.totalUnique}** | |`,
    '',
    '### By Compliance Tier (Open-Source Most-Restrictive-Wins)',
    '| Compliance Tier | Gate Type | Count |',
    '|---|---|---:|',
    `| \`commercial-safe\` | \`none\` | ${summary.byComplianceTier['commercial-safe']} |`,
    `| \`academic-byod\` | \`non-commercial\` | ${summary.byByodGateType['non-commercial']} |`,
    `| \`academic-byod\` | \`copyleft-review\` | ${summary.byByodGateType['copyleft-review']} |`,
    `| \`academic-byod\` | \`license-verification\` | ${summary.byByodGateType['license-verification']} |`,
    `| \`not-applicable\` | \`none\` (closed / paper-only) | ${summary.byComplianceTier['not-applicable']} |`,
    '',
    '### By Discipline',
    '| Discipline | Total | Open-Source | Closed-Source | Technical-Proposal / Paper-Only |',
    '|---|---:|---:|---:|---:|',
    ...Object.entries(summary.byDiscipline).map(
      ([d, c]) => `| \`${d}\` (${DISCIPLINE_LABELS[d].zh}) | ${c.total} | ${c.openSource} | ${c.closedSource} | ${c.technicalProposalOnly} |`,
    ),
    '',
    `## 3. Technical-Proposal / Paper-Only Systems (${paperOnly.length})`,
    '',
    '> Systems with published papers, technical reports, or results-only artifacts and **no official open-source code release** — including Google DeepMind / Google Research systems (**Research NMR**, **DeepReview**, **AI Co-Scientist**, **AlphaEvolve**, **Aletheia**, **AlphaProof**, **AlphaProteo**, **AlphaQubit**, **Minerva**, **Tx-LLM**, **Med-PaLM 2**, **AMIE**).',
    '',
    '| Project | Discipline | Organization | Status / License | URL | Summary |',
    '|---|---|---|---|---|---|',
    ...paperOnly.map(
      (p) =>
        `| ${escMd(p.name)} | \`${p.discipline}\` | ${escMd(p.organization)} | ${escMd(p.codeLicense)} | ${p.url} | ${escMd(p.summaryZh || p.summaryEn)} |`,
    ),
    '',
    `## 4. Closed-Source / Commercial / Gated Systems (${closed.length})`,
    '',
    '| Project | Discipline | Organization | License | URL | Summary |',
    '|---|---|---|---|---|---|',
    ...closed.map(
      (p) =>
        `| ${escMd(p.name)} | \`${p.discipline}\` | ${escMd(p.organization)} | ${escMd(p.license)} | ${p.url} | ${escMd(p.summaryZh || p.summaryEn)} |`,
    ),
    '',
    `## 5. Open-Source Projects & Mapped DSH Plugins (${open.length})`,
    '',
    '| Project | Discipline | Code License | Weights License | Compliance Tier | Gate | Package | URL |',
    '|---|---|---|---|---|---|---|---|',
    ...open.map(
      (p) =>
        `| ${escMd(p.name)} | \`${p.discipline}\` | ${escMd(p.codeLicense)} | ${escMd(p.weightsLicense)} | \`${p.complianceTier}\` | \`${p.byodGateType}\` | \`${p.packageSlug}\` | ${p.url} |`,
    ),
    '',
  ].join('\n')

  writeFileSync(OUT_MD_PATH, md, 'utf8')

  console.log(JSON.stringify({ summary, outputs: [OUT_JSON_PATH, OUT_CSV_PATH, OUT_MD_PATH] }, null, 2))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
