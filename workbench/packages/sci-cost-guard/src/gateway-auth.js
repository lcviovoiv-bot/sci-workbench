/**
 * Zero-config LLM gateway authentication, auto-provisioning, BYOK fallback,
 * balance inspection, and redemption-code top-up for SciWorkbench.
 *
 * Designed to pair with any `new-api` / OpenAI-compatible gateway without
 * requiring users to copy/paste API keys manually, while preserving BYOK
 * under advanced settings.
 */

import { existsSync } from 'node:fs'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'

const DEFAULT_TIMEOUT_MS = 10000
export const DEFAULT_PROVIDER_ID = 'sci-byok'
export const DEFAULT_API_KEY_ENV = 'SCI_WORKBENCH_API_KEY'
export const DEFAULT_MODEL_ID = 'deepseek-chat'

const PRIVATE_IP_PATTERNS = [
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^0\./,
]

export function defaultAuthConfigPath(env = process.env) {
  const base = env.SCI_WORKBENCH_DSH_HOME || env.DSH_HOME || join(homedir(), '.dsh-sci-workbench')
  return resolve(base, 'sci-gateway-auth.json')
}

export function maskApiKey(key) {
  if (typeof key !== 'string' || key.length === 0) return null
  if (key.length <= 8) return `${key.slice(0, 2)}****`
  return `${key.slice(0, 4)}****${key.slice(-4)}`
}

export function validateGatewayUrl(rawUrl, options = {}) {
  const allowLocalHttp = options.allowLocalHttp === true
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return { ok: false, code: 'INVALID_URL', message: '网关地址不能为空。' }
  }
  let parsed
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return { ok: false, code: 'INVALID_URL', message: `网关地址格式无效：${rawUrl}` }
  }

  const host = parsed.hostname.toLowerCase()
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'

  if (parsed.protocol === 'http:') {
    if (!allowLocalHttp || !isLoopback) {
      return {
        ok: false,
        code: 'INSECURE_URL',
        message: '生产网关仅允许 HTTPS 协议（本地开发回环地址需显式允许）。',
      }
    }
  } else if (parsed.protocol !== 'https:') {
    return { ok: false, code: 'INVALID_PROTOCOL', message: `不支持的协议：${parsed.protocol}` }
  }

  if (!isLoopback) {
    if (host.endsWith('.local') || host.endsWith('.internal')) {
      return { ok: false, code: 'BLOCKED_PRIVATE_HOST', message: `禁止访问内网主机：${host}` }
    }
    for (const pat of PRIVATE_IP_PATTERNS) {
      if (pat.test(host)) {
        return { ok: false, code: 'BLOCKED_PRIVATE_IP', message: `禁止访问私有网段地址：${host}` }
      }
    }
  }

  const normalized = parsed.toString().replace(/\/+$/, '')
  return { ok: true, code: 'OK', url: normalized }
}

export async function readAuthConfig(configPath = defaultAuthConfigPath()) {
  if (!existsSync(configPath)) return null
  const raw = await readFile(configPath, 'utf8')
  const data = JSON.parse(raw)
  if (!data || typeof data !== 'object') return null
  return data
}

export async function writeAuthConfig(record, configPath = defaultAuthConfigPath()) {
  const dir = dirname(configPath)
  await mkdir(dir, { recursive: true })
  const payload = {
    version: 1,
    mode: record.mode ?? 'byok',
    gatewayUrl: record.gatewayUrl ?? null,
    baseUrl: record.baseUrl,
    apiKey: record.apiKey,
    modelId: (typeof record.modelId === 'string' && record.modelId.trim()) ? record.modelId.trim() : DEFAULT_MODEL_ID,
    providerId: (typeof record.providerId === 'string' && record.providerId.trim()) ? record.providerId.trim() : DEFAULT_PROVIDER_ID,
    accountLabel: record.accountLabel ?? null,
    updatedAt: new Date().toISOString(),
  }
  await writeFile(configPath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  try {
    await chmod(configPath, 0o600)
  } catch {
    // Best-effort on platforms that ignore POSIX modes.
  }
  return payload
}

export function buildDshProviderPatch(record, options = {}) {
  const providerId = record.providerId || DEFAULT_PROVIDER_ID
  const apiKeyEnv = options.apiKeyEnv || DEFAULT_API_KEY_ENV
  const modelId = record.modelId || DEFAULT_MODEL_ID
  const displayName = record.accountLabel ? `SciWorkbench (${record.accountLabel})` : 'SciWorkbench BYOK'
  return {
    providers: {
      [providerId]: {
        displayName,
        api: 'openai-completions',
        baseURL: record.baseUrl,
        apiKeyEnv,
        models: [
          {
            id: modelId,
            name: modelId,
          },
        ],
      },
    },
  }
}

export async function syncToDshProvider(record, options = {}) {
  if (!record || !record.baseUrl || !record.apiKey) {
    return { synced: false, settingsUpdated: false, providerId: null, apiKeyEnv: null, modelId: null }
  }
  const env = options.env ?? process.env
  const apiKeyEnv = options.apiKeyEnv || DEFAULT_API_KEY_ENV
  const providerId = record.providerId || DEFAULT_PROVIDER_ID
  const modelId = record.modelId || DEFAULT_MODEL_ID

  env[apiKeyEnv] = record.apiKey
  const patch = buildDshProviderPatch({ ...record, providerId, modelId }, { apiKeyEnv })

  if (options.configPath) {
    try {
      const snapPath = join(dirname(options.configPath), 'sci-provider-sync.json')
      await writeFile(
        snapPath,
        `${JSON.stringify({ namespace: 'llm-pi-ai', patch, updatedAt: new Date().toISOString() }, null, 2)}\n`,
        'utf8',
      )
    } catch {
      // Best-effort diagnostic snapshot
    }
  }

  let settingsUpdated = false
  if (options.settings && typeof options.settings.update === 'function') {
    try {
      await options.settings.update('llm-pi-ai', patch)
      settingsUpdated = true
    } catch {
      // Host profile may not mount llm-pi-ai; env var remains hydrated
    }
  }

  return { synced: true, settingsUpdated, providerId, apiKeyEnv, modelId, patch }
}

export async function hydrateDshProviderOnStartup(options = {}) {
  const configPath = options.configPath ?? defaultAuthConfigPath()
  const stored = await readAuthConfig(configPath)
  if (!stored || !stored.apiKey || !stored.baseUrl) {
    return { hydrated: false, synced: false }
  }
  const res = await syncToDshProvider(stored, { ...options, configPath })
  return { hydrated: true, ...res }
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal })
    const text = await res.text()
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { status: res.status, ok: res.ok, json, text }
  } finally {
    clearTimeout(timer)
  }
}

export function formatBillingError(httpStatus, rawMessage = '') {
  const lower = String(rawMessage || '').toLowerCase()
  if (httpStatus === 402 || lower.includes('insufficient_quota') || lower.includes('quota') || lower.includes('balance')) {
    return {
      code: 'INSUFFICIENT_BALANCE',
      userMessage: '算力余额已用完：请在工作台输入兑换码（sci_gateway_redeem）或联系管理员/扫码充值，官方原价按量扣费，充完即可继续当前对话。',
    }
  }
  if (httpStatus === 401 || httpStatus === 403) {
    return {
      code: 'AUTH_REQUIRED',
      userMessage: '尚未登录或 API 令牌已失效：请执行一键登录（sci_gateway_configure）自动获取令牌，或在高级设置中填写自有 Key（BYOK）。',
    }
  }
  if (httpStatus === 429) {
    return {
      code: 'RATE_LIMITED',
      userMessage: '当前模型通道请求繁忙（429），请稍后重试或切换备用通道。',
    }
  }
  return {
    code: 'GATEWAY_ERROR',
    userMessage: `网关请求异常（HTTP ${httpStatus}）：${String(rawMessage || '请稍后重试').slice(0, 160)}`,
  }
}

export async function getGatewayStatus(options = {}) {
  const configPath = options.configPath ?? defaultAuthConfigPath()
  const fetchBalance = options.fetchBalance === true
  const allowLocalHttp = options.allowLocalHttp === true
  const fetchImpl = options.fetchImpl ?? fetch

  const stored = await readAuthConfig(configPath)
  if (!stored || !stored.apiKey || !stored.baseUrl) {
    return {
      ok: true,
      configured: false,
      mode: 'unconfigured',
      gatewayUrl: null,
      baseUrl: null,
      modelId: DEFAULT_MODEL_ID,
      providerId: DEFAULT_PROVIDER_ID,
      maskedKey: null,
      accountLabel: null,
      balanceProbeOk: false,
      balanceCny: null,
      message: '尚未配置模型接口。请填写 OpenAI 兼容 Base URL 与自有 API Key（BYOK）。',
    }
  }

  let balanceProbeOk = false
  let balanceCny = null
  let probeMessage = '已配置模型通道（离线模式未查询实时余额）。'

  if (fetchBalance && stored.gatewayUrl) {
    const check = validateGatewayUrl(stored.gatewayUrl, { allowLocalHttp })
    if (check.ok) {
      try {
        const res = await fetchJsonWithTimeout(
          `${check.url}/api/sci/balance`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${stored.apiKey}`,
              Accept: 'application/json',
            },
          },
          options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          fetchImpl,
        )
        if (res.ok && res.json && typeof res.json.balance_cny === 'number') {
          balanceProbeOk = true
          balanceCny = Math.round(res.json.balance_cny * 10000) / 10000
          probeMessage = `已连接网关，当前余额 ¥${balanceCny.toFixed(2)}。`
        } else {
          probeMessage = formatBillingError(res.status, res.json?.message || res.text).userMessage
        }
      } catch (err) {
        probeMessage = `余额查询超时或离线（${err?.message ?? 'network error'}），本地配置仍可用。`
      }
    }
  }

  return {
    ok: true,
    configured: true,
    mode: stored.mode ?? 'byok',
    gatewayUrl: stored.gatewayUrl ?? null,
    baseUrl: stored.baseUrl,
    modelId: stored.modelId ?? DEFAULT_MODEL_ID,
    providerId: stored.providerId ?? DEFAULT_PROVIDER_ID,
    maskedKey: maskApiKey(stored.apiKey),
    accountLabel: stored.accountLabel ?? null,
    balanceProbeOk,
    balanceCny,
    message: probeMessage,
  }
}

export async function configureGateway(input = {}, options = {}) {
  const configPath = options.configPath ?? defaultAuthConfigPath()
  const allowLocalHttp = options.allowLocalHttp === true
  const fetchImpl = options.fetchImpl ?? fetch
  const mode = input.mode === 'byok' ? 'byok' : 'gateway'

  if (mode === 'byok') {
    const urlCheck = validateGatewayUrl(input.baseUrl, { allowLocalHttp })
    if (!urlCheck.ok) {
      return { ok: false, code: urlCheck.code, message: urlCheck.message }
    }
    if (typeof input.apiKey !== 'string' || input.apiKey.trim().length < 8) {
      return { ok: false, code: 'INVALID_API_KEY', message: 'BYOK API Key 格式无效（至少 8 位字符）。' }
    }
    const saved = await writeAuthConfig({
      mode: 'byok',
      gatewayUrl: null,
      baseUrl: urlCheck.url,
      apiKey: input.apiKey.trim(),
      modelId: input.modelId || DEFAULT_MODEL_ID,
      providerId: input.providerId || DEFAULT_PROVIDER_ID,
      accountLabel: input.accountLabel || 'BYOK',
    }, configPath)
    const sync = await syncToDshProvider(saved, { ...options, configPath })
    return {
      ok: true,
      code: 'CONFIGURED_BYOK',
      mode: 'byok',
      baseUrl: saved.baseUrl,
      modelId: saved.modelId,
      providerId: saved.providerId,
      apiKeyEnv: sync.apiKeyEnv,
      providerSynced: sync.synced,
      settingsUpdated: sync.settingsUpdated,
      maskedKey: maskApiKey(saved.apiKey),
      balanceCny: null,
      message: sync.settingsUpdated
        ? `已保存自有 API Key 并同步至 DSH 模型通道（${saved.providerId} / ${saved.modelId}），可直接开始对话。`
        : `已保存自有 API Key（${saved.modelId}）并注入运行时环境变量，可直接开始对话。`,
    }
  }

  // Gateway one-click login / invite-code exchange
  const gwCheck = validateGatewayUrl(input.gatewayUrl, { allowLocalHttp })
  if (!gwCheck.ok) {
    return { ok: false, code: gwCheck.code, message: gwCheck.message }
  }
  const account = typeof input.account === 'string' ? input.account.trim() : ''
  const code = typeof input.loginCode === 'string' ? input.loginCode.trim() : ''
  if (!account || !code) {
    return { ok: false, code: 'MISSING_CREDENTIALS', message: '请提供手机号/邮箱与登录验证码（或邀请码）。' }
  }

  let res
  try {
    res = await fetchJsonWithTimeout(
      `${gwCheck.url}/api/sci/exchange`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ account, code }),
      },
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      fetchImpl,
    )
  } catch (err) {
    return {
      ok: false,
      code: 'GATEWAY_UNREACHABLE',
      message: `无法连接认证网关：${err?.message ?? 'network error'}`,
    }
  }

  if (!res.ok || !res.json || typeof res.json.api_key !== 'string' || res.json.api_key.length < 8) {
    const formatted = formatBillingError(res.status, res.json?.message || res.text)
    return { ok: false, code: formatted.code, message: formatted.userMessage }
  }

  const baseUrlRaw = res.json.base_url || `${gwCheck.url}/v1`
  const baseCheck = validateGatewayUrl(baseUrlRaw, { allowLocalHttp })
  if (!baseCheck.ok) {
    return { ok: false, code: baseCheck.code, message: `网关返回的模型地址不安全：${baseCheck.message}` }
  }

  const saved = await writeAuthConfig({
    mode: 'gateway',
    gatewayUrl: gwCheck.url,
    baseUrl: baseCheck.url,
    apiKey: res.json.api_key,
    accountLabel: res.json.account_label || account,
  }, configPath)

  const balanceCny = typeof res.json.balance_cny === 'number'
    ? Math.round(res.json.balance_cny * 10000) / 10000
    : null

  return {
    ok: true,
    code: 'CONFIGURED_GATEWAY',
    mode: 'gateway',
    baseUrl: saved.baseUrl,
    maskedKey: maskApiKey(saved.apiKey),
    balanceCny,
    message: balanceCny !== null
      ? `登录成功，已自动配置专属 API 令牌，当前余额 ¥${balanceCny.toFixed(2)}。`
      : '登录成功，已自动配置专属 API 令牌，可直接开始科研对话。',
  }
}

export async function redeemGatewayCode(redemptionKey, options = {}) {
  const configPath = options.configPath ?? defaultAuthConfigPath()
  const allowLocalHttp = options.allowLocalHttp === true
  const fetchImpl = options.fetchImpl ?? fetch

  const key = typeof redemptionKey === 'string' ? redemptionKey.trim() : ''
  if (key.length < 6) {
    return { ok: false, code: 'INVALID_REDEMPTION_KEY', message: '兑换码格式无效。' }
  }

  const stored = await readAuthConfig(configPath)
  if (!stored || !stored.gatewayUrl || !stored.apiKey) {
    return {
      ok: false,
      code: 'NOT_LOGGED_IN',
      message: '请先完成网关登录（sci_gateway_configure）后再使用兑换码充值。',
    }
  }

  const gwCheck = validateGatewayUrl(stored.gatewayUrl, { allowLocalHttp })
  if (!gwCheck.ok) {
    return { ok: false, code: gwCheck.code, message: gwCheck.message }
  }

  let res
  try {
    res = await fetchJsonWithTimeout(
      `${gwCheck.url}/api/user/topup`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${stored.apiKey}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({ key }),
      },
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      fetchImpl,
    )
  } catch (err) {
    return {
      ok: false,
      code: 'GATEWAY_UNREACHABLE',
      message: `充值请求失败：${err?.message ?? 'network error'}`,
    }
  }

  if (!res.ok || res.json?.success === false) {
    const formatted = formatBillingError(res.status, res.json?.message || res.text)
    return { ok: false, code: formatted.code, message: formatted.userMessage }
  }

  const creditedCny = typeof res.json?.credited_cny === 'number' ? res.json.credited_cny : null
  const balanceCny = typeof res.json?.balance_cny === 'number' ? res.json.balance_cny : null
  return {
    ok: true,
    code: 'REDEEMED',
    creditedCny,
    balanceCny,
    message: balanceCny !== null
      ? `充值成功！当前余额 ¥${balanceCny.toFixed(2)}。`
      : '兑换码核销成功，余额已到账。',
  }
}
