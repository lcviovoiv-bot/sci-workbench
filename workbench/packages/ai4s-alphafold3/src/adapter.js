/**
 * Self-contained SciWorkbench adapter for AlphaFold3 (@sci-workbench/dsh-ai4s-alphafold3).
 * Zero local heavy model weights or bundled binaries required.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { executeTierA, TIER_A_TASKS } from './tier-a.js'
import { deriveGitCloneUrl, validateRunArgs } from './validator.js'

const execFileAsync = promisify(execFile)

export const PROJECT_METADATA = Object.freeze({
  "id": "ai4s-alphafold3",
  "name": "AlphaFold3",
  "packageSlug": "ai4s-alphafold3",
  "packageName": "@sci-workbench/dsh-ai4s-alphafold3",
  "discipline": "bioinformatics",
  "subDiscipline": "蛋白质与药物发现",
  "releaseStatus": "open-source",
  "codeLicense": "Apache-2.0",
  "weightsLicense": "Non-Commercial (AlphaFold 3 Terms)",
  "license": "Apache-2.0 (code) + Non-Commercial (AlphaFold 3 Terms) (weights)",
  "complianceTier": "academic-byod",
  "byodGateType": "non-commercial",
  "url": "https://github.com/google-deepmind/alphafold3",
  "homepage": "https://deepmind.google/blog/alphafold-3-predicts-the-structure-and-interactions-of-all-lifes-molecules/",
  "organization": "Google DeepMind 与 Isomorphic Labs 联合研发。",
  "summaryZh": "预测蛋白质、核酸和小分子等组分在复合物中的三维结构。",
  "summaryEn": "AlphaFold3 (Bioinformatics & Life Sciences - 蛋白质与药物发现).",
  "allowedCommands": [
    "python",
    "python3",
    "uv",
    "docker",
    "apptainer",
    "singularity",
    "conda",
    "mamba",
    "Rscript",
    "julia",
    "nextflow",
    "snakemake",
    "alphafold3"
  ]
})

function requiredComplianceFlagOf(meta) {
  if (meta.complianceTier !== 'academic-byod') return null
  if (meta.byodGateType === 'non-commercial') return 'confirm_non_commercial'
  return 'acknowledge_license'
}

function buildFetchRecipe(meta, targetDir = null) {
  const cloneUrl = deriveGitCloneUrl(meta.url)
  const commands = cloneUrl
    ? [`git clone --depth 1 ${cloneUrl}${targetDir ? ` "${targetDir}"` : ''}`]
    : [`# Visit upstream portal to obtain dataset/code: ${meta.url}`]
  if (meta.complianceTier === 'academic-byod') {
    commands.push(`# Compliance gate (${meta.byodGateType}): review ${meta.license} before use.`)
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
      `1. Verify upstream license (${PROJECT_METADATA.license}) and compliance tier (${PROJECT_METADATA.complianceTier}).`,
      fetchRecipe.cloneUrl
        ? `2. Fetch upstream repository on demand: ${fetchRecipe.commands[0]}`
        : `2. Access upstream resource portal: ${PROJECT_METADATA.url}`,
      validated.endpointUrl
        ? `3. Invoke remote inference endpoint: POST ${validated.endpointUrl}`
        : validated.commandOverride
          ? `3. Execute allowlisted local command: ${validated.commandOverride} ${validated.commandArgs.join(' ')}`.trim()
          : `3. Run built-in Tier A task via action: 'run' with params.task in [${TIER_A_TASKS.join(', ')}], or provide endpoint_url / command_override.`,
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
        notes: `Upstream URL (${PROJECT_METADATA.url}) is not a direct Git repository; follow the portal instructions manually.`,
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
      notes: `Cloned ${fetchRecipe.cloneUrl} into ${targetDir}.`,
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
        throw new Error(`Remote endpoint returned HTTP ${response.status}: ${rawText.slice(0, 300)}`)
      }
      return {
        ...base,
        status: 'remote_executed',
        remoteStatus: response.status,
        remoteResult,
        planSteps: [`POST ${validated.endpointUrl} -> HTTP ${response.status}`],
        notes: `Remote endpoint executed cleanly (HTTP ${response.status}).`,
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
        planSteps: [`Executed ${validated.commandOverride} (shell: false)`],
        notes: `Local allowlisted command "${validated.commandOverride}" completed with exit code 0.`,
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
          notes: `Local runtime "${validated.commandOverride}" is not installed on PATH; install it or supply endpoint_url.`,
        }
      }
      throw err
    }
  }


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

  return {
    ...base,
    status: 'byod_setup_required',
    planSteps: fetchRecipe.commands,
    notes: `${PROJECT_METADATA.name} is configured in lightweight BYOD adapter mode. Supply endpoint_url or an allowlisted command_override (e.g. python3, docker, uv) after completing local/BYOD setup.`,
  }
}
