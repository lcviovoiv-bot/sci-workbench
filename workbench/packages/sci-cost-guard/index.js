/**
 * Budget and runaway-loop guard plugin for SciWorkbench.
 * Enforces per-turn step caps, per-turn tool-call caps, and session token/credit caps
 * via `agent/pre-step`, `tools/pre-execute`, and `session/event`, and exposes a
 * read-only `sci_budget_status` tool for transparency.
 */

import {
  configureGateway,
  getGatewayStatus,
  hydrateDshProviderOnStartup,
  redeemGatewayCode,
} from './src/gateway-auth.js'

export const name = 'sci-cost-guard'
export const inject = ['tools']

export const DEFAULT_CONFIG = Object.freeze({
  maxStepsPerTurn: 12,
  maxToolCallsPerTurn: 25,
  maxEstimatedTokensPerSession: 120000,
  softWarningRatio: 0.75,
  creditRatePer1kTokens: 1,
})

function assertPositiveInt(value, field) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`sci-cost-guard: "${field}" must be a positive integer (received ${JSON.stringify(value)})`)
  }
  return value
}

function assertPositiveNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`sci-cost-guard: "${field}" must be a positive finite number (received ${JSON.stringify(value)})`)
  }
  return value
}

function assertRatio(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new Error(`sci-cost-guard: "${field}" must be strictly between 0 and 1 (received ${JSON.stringify(value)})`)
  }
  return value
}

/**
 * Validate and normalize plugin configuration (fails loud on invalid values).
 * @param {object} raw - Raw plugin configuration.
 */
export function resolveConfig(raw = {}) {
  if (raw === null || typeof raw !== 'object') {
    throw new Error('sci-cost-guard: config must be an object')
  }
  const merged = { ...DEFAULT_CONFIG, ...raw }
  return Object.freeze({
    maxStepsPerTurn: assertPositiveInt(merged.maxStepsPerTurn, 'maxStepsPerTurn'),
    maxToolCallsPerTurn: assertPositiveInt(merged.maxToolCallsPerTurn, 'maxToolCallsPerTurn'),
    maxEstimatedTokensPerSession: assertPositiveInt(merged.maxEstimatedTokensPerSession, 'maxEstimatedTokensPerSession'),
    softWarningRatio: assertRatio(merged.softWarningRatio, 'softWarningRatio'),
    creditRatePer1kTokens: assertPositiveNumber(merged.creditRatePer1kTokens, 'creditRatePer1kTokens'),
  })
}

function estimateCredits(tokens, creditRatePer1kTokens) {
  return Math.round(((tokens / 1000) * creditRatePer1kTokens) * 1000) / 1000
}

/**
 * Pure per-agent budget tracker used by the plugin and unit tests.
 * @param {object} rawConfig - Optional config overrides.
 */
export function createBudgetTracker(rawConfig = {}) {
  const config = resolveConfig(rawConfig)
  const states = new WeakMap()

  function stateOf(agent) {
    let state = states.get(agent)
    if (!state) {
      state = {
        turnSteps: 0,
        turnToolCalls: 0,
        totalSteps: 0,
        totalToolCalls: 0,
        warnedSoftCap: false,
      }
      states.set(agent, state)
    }
    return state
  }

  function resetTurn(agent) {
    if (!agent) return
    const state = stateOf(agent)
    state.turnSteps = 0
    state.turnToolCalls = 0
  }

  function checkPreStep(agent, estimatedTokens = 0) {
    const state = stateOf(agent)
    const safeTokens = (typeof estimatedTokens === 'number' && Number.isFinite(estimatedTokens) && estimatedTokens >= 0)
      ? Math.round(estimatedTokens)
      : 0

    if (state.turnSteps >= config.maxStepsPerTurn) {
      return {
        allowed: false,
        code: 'MAX_STEPS_EXCEEDED',
        reason: `已达到单轮最大推理步数上限（${config.maxStepsPerTurn} 步），为避免课题组算力浪费已自动暂停。请缩小任务范围或发起新对话继续。`,
        snapshot: snapshotOf(agent, safeTokens),
      }
    }

    if (safeTokens >= config.maxEstimatedTokensPerSession) {
      const credits = estimateCredits(safeTokens, config.creditRatePer1kTokens)
      const capCredits = estimateCredits(config.maxEstimatedTokensPerSession, config.creditRatePer1kTokens)
      return {
        allowed: false,
        code: 'MAX_TOKENS_EXCEEDED',
        reason: `当前会话估算用量已达 ${safeTokens} tokens（约 ${credits} 点），超过上限 ${config.maxEstimatedTokensPerSession} tokens（约 ${capCredits} 点），已触发费用熔断。`,
        snapshot: snapshotOf(agent, safeTokens),
      }
    }

    state.turnSteps += 1
    state.totalSteps += 1

    let warning = null
    if (!state.warnedSoftCap && safeTokens >= Math.floor(config.maxEstimatedTokensPerSession * config.softWarningRatio)) {
      state.warnedSoftCap = true
      warning = `软预警：会话估算用量已达 ${safeTokens}/${config.maxEstimatedTokensPerSession} tokens（>= ${Math.round(config.softWarningRatio * 100)}%）。`
    }

    return {
      allowed: true,
      warning,
      snapshot: snapshotOf(agent, safeTokens),
    }
  }

  function checkPreTool(agent, toolName, isNested = false) {
    if (!agent || isNested || toolName === 'sci_budget_status') {
      return { allowed: true }
    }
    const state = stateOf(agent)
    if (state.turnToolCalls >= config.maxToolCallsPerTurn) {
      return {
        allowed: false,
        code: 'MAX_TOOL_CALLS_EXCEEDED',
        reason: `已达到单轮最大工具调用次数上限（${config.maxToolCallsPerTurn} 次），为防止死循环耗尽额度已拒绝调用 "${toolName}"。`,
      }
    }
    state.turnToolCalls += 1
    state.totalToolCalls += 1
    return { allowed: true }
  }

  function snapshotOf(agent, estimatedTokens = 0, tokenMeterAvailable = true) {
    const state = agent ? stateOf(agent) : {
      turnSteps: 0,
      turnToolCalls: 0,
      totalSteps: 0,
      totalToolCalls: 0,
    }
    const safeTokens = (typeof estimatedTokens === 'number' && Number.isFinite(estimatedTokens) && estimatedTokens >= 0)
      ? Math.round(estimatedTokens)
      : 0
    const estimatedCredits = estimateCredits(safeTokens, config.creditRatePer1kTokens)
    const maxCredits = estimateCredits(config.maxEstimatedTokensPerSession, config.creditRatePer1kTokens)
    const remainingTokens = Math.max(0, config.maxEstimatedTokensPerSession - safeTokens)
    return {
      turnSteps: state.turnSteps,
      maxStepsPerTurn: config.maxStepsPerTurn,
      remainingStepsThisTurn: Math.max(0, config.maxStepsPerTurn - state.turnSteps),
      turnToolCalls: state.turnToolCalls,
      maxToolCallsPerTurn: config.maxToolCallsPerTurn,
      remainingToolCallsThisTurn: Math.max(0, config.maxToolCallsPerTurn - state.turnToolCalls),
      totalSteps: state.totalSteps,
      totalToolCalls: state.totalToolCalls,
      estimatedTokens: safeTokens,
      maxEstimatedTokensPerSession: config.maxEstimatedTokensPerSession,
      remainingEstimatedTokens: remainingTokens,
      estimatedCredits,
      maxCredits,
      remainingCredits: Math.max(0, Math.round((maxCredits - estimatedCredits) * 1000) / 1000),
      softWarningThresholdTokens: Math.floor(config.maxEstimatedTokensPerSession * config.softWarningRatio),
      tokenMeterAvailable: Boolean(tokenMeterAvailable),
    }
  }

  return {
    config,
    resetTurn,
    checkPreStep,
    checkPreTool,
    snapshotOf,
  }
}

function measureEstimatedTokens(ctx, agent) {
  if (!agent?.session) return { tokens: 0, meterAvailable: false }
  try {
    const meter = typeof ctx.get === 'function' ? ctx.get('tokenMeter') : ctx.tokenMeter
    if (meter && typeof meter.measure === 'function') {
      const result = meter.measure(agent.session)
      if (result && typeof result.totalTokens === 'number' && Number.isFinite(result.totalTokens)) {
        return { tokens: result.totalTokens, meterAvailable: true }
      }
    }
  } catch {
    // Fall through to explicit unavailable status below.
  }
  return { tokens: 0, meterAvailable: false }
}

function formatBudgetText(snapshot, meterAvailable = true) {
  const tokenLine = meterAvailable
    ? `- 会话估算用量：${snapshot.estimatedTokens} / ${snapshot.maxEstimatedTokensPerSession} tokens（剩余 ${snapshot.remainingEstimatedTokens}）`
    : `- 会话估算用量：${snapshot.estimatedTokens} / ${snapshot.maxEstimatedTokensPerSession} tokens（提示：tokenMeter 未接入，当前仅步数与工具次数熔断生效）`
  return [
    'SciWorkbench 算力预算状态：',
    `- 本轮步数：${snapshot.turnSteps} / ${snapshot.maxStepsPerTurn}（剩余 ${snapshot.remainingStepsThisTurn}）`,
    `- 本轮工具调用：${snapshot.turnToolCalls} / ${snapshot.maxToolCallsPerTurn}（剩余 ${snapshot.remainingToolCallsThisTurn}）`,
    tokenLine,
    `- 估算算力点数：${snapshot.estimatedCredits} / ${snapshot.maxCredits} 点（剩余 ${snapshot.remainingCredits} 点）`,
    `- 累计步数 / 工具调用：${snapshot.totalSteps} / ${snapshot.totalToolCalls}`,
  ].join('\n')
}

export function apply(ctx, rawConfig = {}) {
  const tracker = createBudgetTracker(rawConfig)
  const warnedMissingMeter = new WeakSet()

  function warnIfMeterUnavailable(agent, meterAvailable) {
    if (meterAvailable || !agent || warnedMissingMeter.has(agent)) return
    warnedMissingMeter.add(agent)
    console.warn('[sci-cost-guard] tokenMeter 不可用：会话 token 熔断暂未生效，当前仅执行单轮步数与工具调用上限保护。')
  }

  ctx.on('session/event', (session, event) => {
    if (!event || (event.type !== 'turn/start' && event.type !== 'session/resumed')) return
    const agents = typeof ctx.get === 'function' ? ctx.get('agents') : ctx.agents
    const agent = agents && typeof agents.get === 'function' && session?.id
      ? agents.get(session.id)
      : undefined
    if (agent) {
      tracker.resetTurn(agent)
    }
  })

  ctx.on('agent/pre-step', async (payload, next) => {
    const agent = payload?.agent
    if (agent) {
      const { tokens: estimatedTokens, meterAvailable } = measureEstimatedTokens(ctx, agent)
      warnIfMeterUnavailable(agent, meterAvailable)
      const check = tracker.checkPreStep(agent, estimatedTokens)
      if (!check.allowed) {
        console.warn(`[sci-cost-guard] ${check.code}: ${check.reason}`)
        return { kind: 'reject' }
      }
      if (check.warning) {
        console.warn(`[sci-cost-guard] ${check.warning}`)
      }
    }
    return next()
  })

  ctx.on('tools/pre-execute', async (exec, next) => {
    const check = tracker.checkPreTool(exec?.agent, exec?.name, exec?.parent !== undefined)
    if (!check.allowed) {
      console.warn(`[sci-cost-guard] ${check.code}: ${check.reason}`)
      return {
        kind: 'deny',
        reason: check.reason,
      }
    }
    return next()
  })

  ctx.tools.register({
    name: 'sci_budget_status',
    description: 'Inspect current SciWorkbench session quota and budget guard limits (steps, tool calls, estimated tokens, and estimated credits). Read-only and free of budget count.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          turnSteps: { type: 'integer' },
          maxStepsPerTurn: { type: 'integer' },
          remainingStepsThisTurn: { type: 'integer' },
          turnToolCalls: { type: 'integer' },
          maxToolCallsPerTurn: { type: 'integer' },
          remainingToolCallsThisTurn: { type: 'integer' },
          totalSteps: { type: 'integer' },
          totalToolCalls: { type: 'integer' },
          estimatedTokens: { type: 'integer' },
          maxEstimatedTokensPerSession: { type: 'integer' },
          remainingEstimatedTokens: { type: 'integer' },
          estimatedCredits: { type: 'number' },
          maxCredits: { type: 'number' },
          remainingCredits: { type: 'number' },
          softWarningThresholdTokens: { type: 'integer' },
          tokenMeterAvailable: { type: 'boolean' },
        },
        required: [
          'turnSteps',
          'maxStepsPerTurn',
          'remainingStepsThisTurn',
          'turnToolCalls',
          'maxToolCallsPerTurn',
          'remainingToolCallsThisTurn',
          'totalSteps',
          'totalToolCalls',
          'estimatedTokens',
          'maxEstimatedTokensPerSession',
          'remainingEstimatedTokens',
          'estimatedCredits',
          'maxCredits',
          'remainingCredits',
          'softWarningThresholdTokens',
          'tokenMeterAvailable',
        ],
        additionalProperties: false,
      },
      render: (_args, value) => [{ type: 'text', text: formatBudgetText(value, value.tokenMeterAvailable) }],
    },
    presentCall: () => ({
      card: 'generic',
      title: 'Check research budget status',
      kind: 'read',
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? 'Budget status unavailable' : 'Research budget status',
      content,
    }),
    async execute(_args, exec) {
      const { tokens: estimatedTokens, meterAvailable } = measureEstimatedTokens(ctx, exec?.agent)
      return tracker.snapshotOf(exec?.agent, estimatedTokens, meterAvailable)
    },
  })

  ctx.tools.register({
    name: 'sci_gateway_status',
    description: 'Check SciWorkbench LLM gateway login status, masked API key, BYOK/gateway mode, and optional live CNY balance.',
    parameters: {
      type: 'object',
      properties: {
        fetch_balance: {
          type: 'boolean',
          description: 'When true, query the configured gateway for live account balance.',
        },
      },
      additionalProperties: false,
    },
    async execute(args) {
      return await getGatewayStatus({
        fetchBalance: args?.fetch_balance === true,
      })
    },
  })

  ctx.tools.register({
    name: 'sci_gateway_configure',
    description: 'Configure SciWorkbench LLM access via one-click gateway login (auto-fills API key) or advanced BYOK credentials.',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['gateway', 'byok'],
          description: 'gateway (one-click login auto-provisioning) or byok (bring your own key).',
        },
        gateway_url: {
          type: 'string',
          description: 'HTTPS URL of the SciWorkbench / new-api gateway (required in gateway mode).',
        },
        account: {
          type: 'string',
          description: 'Phone number or email for gateway login.',
        },
        login_code: {
          type: 'string',
          description: 'One-time verification code or invite code.',
        },
        base_url: {
          type: 'string',
          description: 'OpenAI-compatible base URL (required in byok mode).',
        },
        api_key: {
          type: 'string',
          description: 'User-provided API key (required in byok mode).',
        },
        model_id: {
          type: 'string',
          description: 'Default OpenAI-compatible model ID (e.g. deepseek-chat).',
        },
        account_label: {
          type: 'string',
          description: 'Optional display label for this account.',
        },
      },
      required: ['mode'],
      additionalProperties: false,
    },
    async execute(args) {
      return await configureGateway({
        mode: args.mode,
        gatewayUrl: args.gateway_url,
        account: args.account,
        loginCode: args.login_code,
        baseUrl: args.base_url,
        apiKey: args.api_key,
        modelId: args.model_id,
        accountLabel: args.account_label,
      }, { settings: liveSettings ?? ctx.settings })
    },
  })

  ctx.tools.register({
    name: 'sci_gateway_redeem',
    description: 'Redeem a prepaid SciWorkbench / new-api top-up code to add compute balance.',
    parameters: {
      type: 'object',
      properties: {
        redemption_key: {
          type: 'string',
          description: 'Prepaid redemption code (卡密).',
        },
      },
      required: ['redemption_key'],
      additionalProperties: false,
    },
    async execute(args) {
      return await redeemGatewayCode(args.redemption_key)
    },
  })

  // Hydrate saved BYOK credentials into DSH's live llm-pi-ai settings on startup.
  let liveSettings = ctx.settings ?? null
  hydrateDshProviderOnStartup({ settings: liveSettings }).catch(() => {})
  if (typeof ctx.inject === 'function') {
    ctx.inject(['settings'], (inner) => {
      liveSettings = inner.settings ?? liveSettings
      hydrateDshProviderOnStartup({ settings: liveSettings }).catch(() => {})
    })
  }

  // Optional local HTTP API for the Web UI BYOK configuration modal.
  const attachGatewayHttp = (targetCtx) => {
    if (!targetCtx || typeof targetCtx.on !== 'function') return
    targetCtx.on('webserver/request', async (req, res, next) => {
      const handled = await handleGatewayHttpRequest(req, res, {
        allowLocalHttp: process.env.SCI_WORKBENCH_ALLOW_LOCAL_GATEWAY === '1',
        settings: liveSettings ?? ctx.settings,
      })
      if (!handled) return next()
    })
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (inner) => attachGatewayHttp(inner))
  } else if (ctx.webServer) {
    attachGatewayHttp(ctx)
  }
}

const MAX_GATEWAY_BODY_BYTES = 16 * 1024

function isLoopbackAddress(addr) {
  if (!addr) return true
  const s = String(addr).trim()
  return s === '127.0.0.1' || s === '::1' || s === '::ffff:127.0.0.1'
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_GATEWAY_BODY_BYTES) {
      const err = new Error('Request body exceeds 16 KiB limit.')
      err.statusCode = 413
      throw err
    }
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    const err = new Error('Invalid JSON request body.')
    err.statusCode = 400
    throw err
  }
}

/**
 * Handles `/sci-gateway/status`, `/sci-gateway/configure`, and `/sci-gateway/redeem`
 * for the local Web UI. Returns true if handled, false to pass through.
 */
export async function handleGatewayHttpRequest(req, res, options = {}) {
  const rawUrl = req?.url ?? ''
  let parsed
  try {
    parsed = new URL(rawUrl, 'http://127.0.0.1')
  } catch {
    return false
  }
  const { pathname } = parsed
  if (!pathname.startsWith('/sci-gateway/')) return false

  const remoteAddr = req?.socket?.remoteAddress
  if (!isLoopbackAddress(remoteAddr)) {
    sendJson(res, 403, { ok: false, code: 'FORBIDDEN_REMOTE', message: 'Gateway configuration API is loopback-only.' })
    return true
  }

  if (pathname === '/sci-gateway/status' && req.method === 'GET') {
    const status = await getGatewayStatus({
      configPath: options.configPath,
      fetchBalance: parsed.searchParams.get('balance') === '1',
      allowLocalHttp: options.allowLocalHttp === true,
      fetchImpl: options.fetchImpl,
    })
    sendJson(res, 200, status)
    return true
  }

  if (req.method === 'POST' && (pathname === '/sci-gateway/configure' || pathname === '/sci-gateway/redeem')) {
    const uiHeader = req.headers?.['x-sci-workbench-ui']
    if (uiHeader !== '1') {
      sendJson(res, 403, { ok: false, code: 'CSRF_HEADER_REQUIRED', message: 'Missing X-Sci-Workbench-UI header.' })
      return true
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (err) {
      sendJson(res, err.statusCode || 400, { ok: false, code: 'BAD_REQUEST', message: err.message })
      return true
    }
    if (pathname === '/sci-gateway/configure') {
      const result = await configureGateway({
        mode: body.mode || 'byok',
        gatewayUrl: body.gateway_url ?? body.gatewayUrl,
        account: body.account,
        loginCode: body.login_code ?? body.loginCode,
        baseUrl: body.base_url ?? body.baseUrl,
        apiKey: body.api_key ?? body.apiKey,
        modelId: body.model_id ?? body.modelId,
        accountLabel: body.account_label ?? body.accountLabel,
      }, options)
      sendJson(res, result.ok ? 200 : 400, result)
      return true
    }
    const result = await redeemGatewayCode(body.redemption_key ?? body.key, options)
    sendJson(res, result.ok ? 200 : 400, result)
    return true
  }

  sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' })
  return true
}
