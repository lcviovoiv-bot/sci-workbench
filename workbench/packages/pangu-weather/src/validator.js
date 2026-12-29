/**
 * Runtime parameter validator and security/compliance guardrails.
 */

import { existsSync, lstatSync, readlinkSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

export const MIN_TIMEOUT_MS = 1000
export const MAX_TIMEOUT_MS = 600000

export const SHELL_BINARIES = new Set(["sh","bash","zsh","fish","dash","csh","tcsh","ksh","cmd","cmd.exe","powershell","powershell.exe","pwsh","pwsh.exe"])

export const BASE_ALLOWED_COMMANDS = new Set(["python","python3","uv","docker","apptainer","singularity","conda","mamba","Rscript","julia","nextflow","snakemake"])

const SHELL_METACHAR_RE = /[;|&$`><()\n\r\0]/
const CONTROL_CHAR_RE = /[\n\r\0]/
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
    throw new ValidationError('INVALID_PATH', `${fieldName} must be a string`)
  }
  if (rawPath.includes('\0') || CONTROL_CHAR_RE.test(rawPath)) {
    throw new ValidationError('INVALID_PATH', `${fieldName} contains null byte or control characters`)
  }
  const trimmed = rawPath.trim()
  if (trimmed === '') {
    throw new ValidationError('INVALID_PATH', `${fieldName} must not be empty or whitespace`)
  }
  const segments = trimmed.split(/[\\/]+/)
  if (segments.includes('..')) {
    throw new ValidationError('PATH_TRAVERSAL', `${fieldName} must not contain '..' traversal segments`)
  }
  const cwd = process.cwd()
  const resolved = resolve(cwd, trimmed)
  if (!isAbsolute(trimmed)) {
    const rel = relative(cwd, resolved)
    if (rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')) {
      throw new ValidationError('PATH_TRAVERSAL', `${fieldName} escapes working directory`)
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
          if (relLink === '..' || relLink.startsWith('../') || relLink.startsWith('..\\') || isAbsolute(relLink)) {
            throw new ValidationError('PATH_TRAVERSAL', `${fieldName} escapes working directory via symlink`)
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
    if (relReal === '..' || relReal.startsWith('../') || relReal.startsWith('..\\') || isAbsolute(relReal)) {
      throw new ValidationError('PATH_TRAVERSAL', `${fieldName} escapes working directory via symlink`)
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
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!m) return null
  const octets = m.slice(1).map(Number)
  if (octets.some(n => n > 255)) return null
  return octets
}

function classifyEndpointHost(rawHostname) {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '')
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
    const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(host)
    if (mapped) return classifyEndpointHost(mapped[1])
  }

  return 'public'
}

function isEndpointHostAllowlisted(host) {
  const raw = process.env.SCI_WORKBENCH_ENDPOINT_ALLOWLIST ?? ''
  if (!raw.trim()) return false
  const allowset = new Set(raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean))
  return allowset.has(host.toLowerCase().replace(/^\[|\]$/g, ''))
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
    throw new ValidationError('INVALID_ENDPOINT_URL', `endpoint_url is not a valid URL: ${trimmed}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('INVALID_ENDPOINT_URL', `endpoint_url must use http: or https: (got ${parsed.protocol})`)
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new ValidationError('INVALID_ENDPOINT_URL', 'endpoint_url must not contain embedded credentials')
  }

  const hostClass = classifyEndpointHost(parsed.hostname)
  if (hostClass === 'metadata') {
    throw new ValidationError('ENDPOINT_SSRF_BLOCKED', `endpoint_url target "${parsed.hostname}" is a blocked link-local/metadata address`)
  }
  if (hostClass === 'loopback') {
    const allowLocal = process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS === '1'
      || process.env.SCI_WORKBENCH_ALLOW_PRIVATE_ENDPOINTS === '1'
      || isEndpointHostAllowlisted(parsed.hostname)
    if (!allowLocal) {
      throw new ValidationError(
        'ENDPOINT_SSRF_BLOCKED',
        `endpoint_url loopback target "${parsed.hostname}" is blocked by default; set SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS=1 or SCI_WORKBENCH_ENDPOINT_ALLOWLIST to opt in`,
      )
    }
  }
  if (hostClass === 'private') {
    const allowPrivate = process.env.SCI_WORKBENCH_ALLOW_PRIVATE_ENDPOINTS === '1'
      || isEndpointHostAllowlisted(parsed.hostname)
    if (!allowPrivate) {
      throw new ValidationError(
        'ENDPOINT_SSRF_BLOCKED',
        `endpoint_url private-network target "${parsed.hostname}" is blocked by default; set SCI_WORKBENCH_ALLOW_PRIVATE_ENDPOINTS=1 or SCI_WORKBENCH_ENDPOINT_ALLOWLIST to opt in`,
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
  if (/\s/.test(trimmed) || SHELL_METACHAR_RE.test(trimmed)) {
    throw new ValidationError('UNSAFE_COMMAND', 'command_override contains whitespace or disallowed shell metacharacters')
  }
  const base = basename(trimmed)
  const lowerBase = base.toLowerCase()
  if (SHELL_BINARIES.has(lowerBase)) {
    throw new ValidationError('SHELL_BINARY_FORBIDDEN', `shell binary "${base}" is forbidden in command_override`)
  }
  const allowedSet = new Set([...BASE_ALLOWED_COMMANDS, ...allowedCommands])
  if (!allowedSet.has(base)) {
    throw new ValidationError('COMMAND_NOT_ALLOWLISTED', `command_override "${base}" is not in the allowlist: ${[...allowedSet].join(', ')}`)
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
      throw new ValidationError('INVALID_COMMAND_ARGS', `command_args[${i}] must be a string`)
    }
    if (CONTROL_CHAR_RE.test(entry)) {
      throw new ValidationError('INVALID_COMMAND_ARGS', `command_args[${i}] contains null byte or newline`)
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
    return `https://${u.hostname}/${parts[0]}/${parts[1].replace(/\.git$/i, '')}`
  }
  if (u.hostname === 'huggingface.co') {
    if (parts[0] === 'datasets' || parts[0] === 'spaces') {
      if (parts.length < 3) return null
      return `https://huggingface.co/${parts[0]}/${parts[1]}/${parts[2].replace(/\.git$/i, '')}`
    }
    if (parts[0] === 'collections' || parts.length < 2) return null
    return `https://huggingface.co/${parts[0]}/${parts[1].replace(/\.git$/i, '')}`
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
        `${metadata.name} uses a non-commercial/gated license (${metadata.license}). Set confirm_non_commercial: true to attest academic non-commercial use before ${action}.`,
        { projectId: metadata.id, byodGateType: gate, license: metadata.license, requiredFlag: 'confirm_non_commercial' },
      )
    }
    return true
  }
  if (args.acknowledge_license !== true && args.confirm_non_commercial !== true) {
    throw new ComplianceGateError(
      'COMPLIANCE_LICENSE_ACK_REQUIRED',
      `${metadata.name} (${metadata.license}, gate=${gate || 'unspecified'}) requires acknowledge_license: true (or confirm_non_commercial: true) before ${action}.`,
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
      throw new ValidationError('UNKNOWN_PARAMETER', `unknown parameter "${key}"`)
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
      throw new ValidationError('INVALID_TIMEOUT', `timeout_ms must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}`)
    }
    timeoutMs = args.timeout_ms
  }

  for (const boolKey of ['confirm_non_commercial', 'acknowledge_license', 'dry_run', 'execute_fetch']) {
    if (args[boolKey] !== undefined && typeof args[boolKey] !== 'boolean') {
      throw new ValidationError('INVALID_BOOLEAN', `${boolKey} must be a boolean`)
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
