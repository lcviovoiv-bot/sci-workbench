#!/usr/bin/env node
/**
 * Cross-platform zero-CLI launcher core for SciWorkbench (macOS / Windows / Linux).
 * - Isolates DSH_HOME from desktop ~/.dsh (defaults to ~/.dsh-sci-workbench)
 * - Auto-selects an available localhost port starting at PORT (default 3089)
 * - Configures pnpm-workspace.yaml onlyBuiltDependencies (pnpm v11+)
 * - Links the 4 core SciWorkbench bundles into the web profile
 * - Starts DSH Web UI and automatically opens the user's browser once ready
 */

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
export const WORKBENCH_DIR = resolve(SCRIPT_DIR, '..')
export const DEFAULT_DSH_PKG = '@deepseek-ai/dsh@0.4.0-alpha.1'
export const DEFAULT_PORT = 3089
export const DEFAULT_HOST = '127.0.0.1'
export const MIN_NODE_MAJOR = 20

export const REQUIRED_BUILT_DEPS = [
  '@deepseek-ai/dsh-subprocess-local',
  'koffi',
  'node-pty',
]

export const CORE_BUNDLE_NAMES = [
  '@sci-workbench/dsh-brand',
  '@sci-workbench/dsh-cost-guard',
  '@sci-workbench/dsh-sci-plot',
  '@sci-workbench/dsh-sci-profile',
]

export function parseNodeMajorVersion(versionStr = process.versions.node) {
  const match = String(versionStr || '').trim().replace(/^v/i, '').match(/^(\d+)/)
  return match ? Number.parseInt(match[1], 10) : 0
}

export function resolveIsolatedDshHome({
  homeDir = homedir(),
  env = process.env,
} = {}) {
  const defaultHome = join(homeDir, '.dsh-sci-workbench')
  const requested = env.SCI_WORKBENCH_DSH_HOME && env.SCI_WORKBENCH_DSH_HOME.trim()
    ? resolve(env.SCI_WORKBENCH_DSH_HOME.trim())
    : resolve(defaultHome)
  const desktopHome = resolve(join(homeDir, '.dsh'))
  if (requested === desktopHome && env.SCI_WORKBENCH_ALLOW_DESKTOP_HOME !== '1') {
    throw new Error(
      `REFUSE_DESKTOP_DSH_HOME: Refusing to use desktop DSH_HOME (${desktopHome}). Set SCI_WORKBENCH_DSH_HOME to an isolated directory (default: ${defaultHome}).`,
    )
  }
  return requested
}

export function isPortAvailable(port, host = DEFAULT_HOST) {
  return new Promise((resolvePromise) => {
    const srv = createNetServer()
    srv.unref()
    srv.once('error', () => resolvePromise(false))
    srv.listen(port, host, () => {
      srv.close(() => resolvePromise(true))
    })
  })
}

export async function findAvailablePort(startPort = DEFAULT_PORT, host = DEFAULT_HOST, maxTries = 20) {
  const base = Number.parseInt(String(startPort), 10)
  const initial = Number.isFinite(base) && base > 0 ? base : DEFAULT_PORT
  for (let offset = 0; offset < maxTries; offset++) {
    const candidate = initial + offset
    if (await isPortAvailable(candidate, host)) {
      return candidate
    }
  }
  throw new Error(`NO_FREE_PORT: Unable to find an open port in range ${initial}-${initial + maxTries - 1}`)
}

export function ensurePnpmWorkspaceConfig(webDir) {
  mkdirSync(webDir, { recursive: true })
  const pkgPath = join(webDir, 'package.json')
  const wsPath = join(webDir, 'pnpm-workspace.yaml')

  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    if (pkg.pnpm && Object.prototype.hasOwnProperty.call(pkg.pnpm, 'onlyBuiltDependencies')) {
      delete pkg.pnpm.onlyBuiltDependencies
      if (Object.keys(pkg.pnpm).length === 0) delete pkg.pnpm
      writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    }
  }

  let wsText = existsSync(wsPath) ? readFileSync(wsPath, 'utf8') : ''
  if (!wsText.includes('onlyBuiltDependencies:')) {
    const block = `onlyBuiltDependencies:\n${REQUIRED_BUILT_DEPS.map(d => `  - ${JSON.stringify(d)}`).join('\n')}\n`
    wsText = wsText.trimEnd() ? `${wsText.trimEnd()}\n${block}` : block
  } else {
    for (const dep of REQUIRED_BUILT_DEPS) {
      if (!wsText.includes(dep)) {
        wsText = wsText.replace(/onlyBuiltDependencies:\r?\n/, m => `${m}  - ${JSON.stringify(dep)}\n`)
      }
    }
  }
  writeFileSync(wsPath, wsText, 'utf8')
  return wsPath
}

export function mergeProfileBundles(webDir) {
  mkdirSync(webDir, { recursive: true })
  const pkgPath = join(webDir, 'package.json')
  const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : {}
  pkg.dsh = pkg.dsh || {}
  pkg.dsh.profile = pkg.dsh.profile || {}
  const current = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
  const merged = [...current]
  for (const name of CORE_BUNDLE_NAMES) {
    if (!merged.includes(name)) merged.push(name)
  }
  pkg.dsh.profile.bundles = merged
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  return merged
}

export function resolvePnpmRunner({
  homeDir = homedir(),
  env = process.env,
  platform = process.platform,
  nodeExec = process.execPath,
} = {}) {
  const bundledDir = join(homeDir, '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'pnpm', 'bin')
  const explicitPnpx = env.PNPX_CJS || (env.PNPM_DIR ? join(env.PNPM_DIR, 'pnpx.cjs') : '')
  const candidatePnpx = explicitPnpx && existsSync(explicitPnpx)
    ? explicitPnpx
    : existsSync(join(bundledDir, 'pnpx.cjs'))
      ? join(bundledDir, 'pnpx.cjs')
      : ''

  if (candidatePnpx) {
    return {
      command: nodeExec,
      prefixArgs: [candidatePnpx],
      pnpmDir: dirname(candidatePnpx),
      kind: 'bundled-pnpx-cjs',
    }
  }

  const pnpxBin = platform === 'win32' ? 'pnpx.cmd' : 'pnpx'
  const probePnpx = spawnSync(pnpxBin, ['--version'], { stdio: 'ignore', shell: platform === 'win32' })
  if (probePnpx.status === 0) {
    return { command: pnpxBin, prefixArgs: [], pnpmDir: '', kind: 'pnpx' }
  }

  const pnpmBin = platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  const probePnpm = spawnSync(pnpmBin, ['--version'], { stdio: 'ignore', shell: platform === 'win32' })
  if (probePnpm.status === 0) {
    return { command: pnpmBin, prefixArgs: ['dlx'], pnpmDir: '', kind: 'pnpm-dlx' }
  }

  return null
}

export function waitForServerReady(url, { timeoutMs = 45000, intervalMs = 500 } = {}) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolvePromise) => {
    const attempt = () => {
      const req = httpRequest(url, { method: 'GET', timeout: 1500 }, (res) => {
        res.resume()
        if (res.statusCode && res.statusCode < 500) {
          resolvePromise(true)
          return
        }
        scheduleNext()
      })
      req.on('error', scheduleNext)
      req.on('timeout', () => {
        req.destroy()
        scheduleNext()
      })
      req.end()
    }
    const scheduleNext = () => {
      if (Date.now() >= deadline) {
        resolvePromise(false)
        return
      }
      setTimeout(attempt, intervalMs)
    }
    attempt()
  })
}

export function openBrowser(url, platform = process.platform) {
  try {
    if (platform === 'darwin') {
      const child = spawn('open', [url], { stdio: 'ignore', detached: true })
      child.unref()
      return true
    }
    if (platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true })
      child.unref()
      return true
    }
    const child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true })
    child.unref()
    return true
  } catch {
    return false
  }
}

export async function runLauncher(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes('--check')
  const noOpen = argv.includes('--no-open') || process.env.SCI_WORKBENCH_NO_OPEN === '1'

  const major = parseNodeMajorVersion(process.versions.node)
  if (major < MIN_NODE_MAJOR) {
    console.error(`[SciWorkbench] 错误：当前 Node.js 版本为 v${process.versions.node}，需要 Node.js >= ${MIN_NODE_MAJOR}（推荐 Node 24 LTS）。`)
    console.error('[SciWorkbench] 请前往 https://nodejs.org/ 下载安装后重新双击启动。')
    process.exit(1)
  }

  const dshHome = resolveIsolatedDshHome()
  const host = process.env.HOST || DEFAULT_HOST
  const requestedPort = Number.parseInt(process.env.PORT || String(DEFAULT_PORT), 10) || DEFAULT_PORT
  const port = checkOnly ? requestedPort : await findAvailablePort(requestedPort, host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host)
  const marketHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host
  const marketIndexUrl = process.env.SCI_WORKBENCH_MARKET_INDEX_URL || `http://${marketHost}:${port}/sci-market/index.json`
  const dshPkg = process.env.DSH_PKG || DEFAULT_DSH_PKG

  const runner = resolvePnpmRunner()
  if (!runner) {
    console.error('[SciWorkbench] 错误：未检测到 pnpm 或 pnpx。')
    console.error('[SciWorkbench] 请在终端执行 `corepack enable pnpm` 或 `npm install -g pnpm` 后重试。')
    process.exit(1)
  }

  const childEnv = {
    ...process.env,
    DSH_HOME: dshHome,
    SCI_WORKBENCH_PORT: String(port),
    SCI_WORKBENCH_MARKET_INDEX_URL: marketIndexUrl,
  }

  const webDir = join(dshHome, 'profiles', 'web')
  ensurePnpmWorkspaceConfig(webDir)

  console.log(`[SciWorkbench] Node.js v${process.versions.node}`)
  console.log(`[SciWorkbench] DSH_HOME=${dshHome}`)
  console.log(`[SciWorkbench] MARKET_INDEX=${marketIndexUrl}`)
  if (port !== requestedPort) {
    console.log(`[SciWorkbench] 端口 ${requestedPort} 已被占用，自动切换到端口 ${port}`)
  }

  const coreDirs = [
    join(WORKBENCH_DIR, 'packages', 'sci-brand'),
    join(WORKBENCH_DIR, 'packages', 'sci-cost-guard'),
    join(WORKBENCH_DIR, 'packages', 'sci-plot'),
    join(WORKBENCH_DIR, 'packages', 'sci-workbench-profile'),
  ]

  console.log('[SciWorkbench] 正在同步本地科研核心组件包...')
  const installArgs = [
    ...runner.prefixArgs,
    dshPkg,
    'plugin',
    '--profile',
    'web',
    'add',
    ...coreDirs.map(d => `link:${d}`),
  ]
  const installRes = spawnSync(runner.command, installArgs, {
    env: childEnv,
    stdio: 'inherit',
    shell: process.platform === 'win32' && runner.kind !== 'bundled-pnpx-cjs',
  })
  if (installRes.status !== 0) {
    console.error(`[SciWorkbench] 组件包同步失败（退出码 ${installRes.status}）。`)
    process.exit(installRes.status || 1)
  }

  const mergedBundles = mergeProfileBundles(webDir)
  console.log(`[SciWorkbench] 已启用核心组件: ${mergedBundles.join(', ')}`)

  if (checkOnly) {
    const checkArgs = [...runner.prefixArgs, dshPkg, 'web', '--dump-config']
    const checkRes = spawnSync(runner.command, checkArgs, {
      env: childEnv,
      stdio: 'pipe',
      encoding: 'utf8',
      shell: process.platform === 'win32' && runner.kind !== 'bundled-pnpx-cjs',
    })
    if (checkRes.status !== 0) {
      if (checkRes.stderr) console.error(checkRes.stderr)
      process.exit(checkRes.status || 1)
    }
    console.log('[SciWorkbench] Cordis 配置校验通过。')
    return
  }

  const uiUrl = `http://${marketHost}:${port}`
  console.log(`[SciWorkbench] 正在启动科研工作台：${uiUrl}`)
  console.log('[SciWorkbench] 请保持此窗口打开；关闭窗口将停止本地工作台服务。')

  const webArgs = [
    ...runner.prefixArgs,
    dshPkg,
    'web',
    '--host',
    host,
    '--port',
    String(port),
    '--no-open',
  ]
  const child = spawn(runner.command, webArgs, {
    env: childEnv,
    stdio: 'inherit',
    shell: process.platform === 'win32' && runner.kind !== 'bundled-pnpx-cjs',
  })

  if (!noOpen) {
    waitForServerReady(`${uiUrl}/sci-market/starters.json`, { timeoutMs: 60000, intervalMs: 600 })
      .then((ready) => {
        if (ready) {
          console.log(`[SciWorkbench] 工作台已就绪，正在自动打开浏览器：${uiUrl}`)
          openBrowser(uiUrl)
        }
      })
      .catch(() => {})
  }

  const forwardSignal = (sig) => {
    if (!child.killed) child.kill(sig)
  }
  process.on('SIGINT', () => forwardSignal('SIGINT'))
  process.on('SIGTERM', () => forwardSignal('SIGTERM'))

  child.on('exit', (code) => {
    process.exit(code ?? 0)
  })
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isDirectRun) {
  runLauncher().catch((err) => {
    console.error(`[SciWorkbench] 启动异常：${err?.message || err}`)
    process.exit(1)
  })
}
