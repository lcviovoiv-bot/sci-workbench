/**
 * Local Python / R runtime auto-discovery & graceful fallback guidance.
 * Probes PATH, active virtualenv/conda, and common macOS/Linux/Windows locations
 * using `execFile` (shell: false) with tight timeouts, and returns structured
 * Chinese/English install guidance whenever a native runtime or package is absent.
 */

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

function candidatePythonBins(env = process.env) {
  const home = homedir()
  const list = []
  if (env.SCI_PYTHON_BIN) list.push(env.SCI_PYTHON_BIN)
  if (env.VIRTUAL_ENV) {
    list.push(join(env.VIRTUAL_ENV, 'bin', 'python3'), join(env.VIRTUAL_ENV, 'Scripts', 'python.exe'))
  }
  if (env.CONDA_PREFIX) {
    list.push(join(env.CONDA_PREFIX, 'bin', 'python3'), join(env.CONDA_PREFIX, 'python.exe'))
  }
  list.push(
    'python3',
    'python',
    '/opt/homebrew/bin/python3',
    '/usr/local/bin/python3',
    join(home, 'miniconda3', 'bin', 'python3'),
    join(home, 'anaconda3', 'bin', 'python3'),
    join(home, 'miniforge3', 'bin', 'python3'),
  )
  return [...new Set(list.filter(Boolean))]
}

function candidateRBins(env = process.env) {
  const list = []
  if (env.SCI_RSCRIPT_BIN) list.push(env.SCI_RSCRIPT_BIN)
  if (env.CONDA_PREFIX) {
    list.push(join(env.CONDA_PREFIX, 'bin', 'Rscript'))
  }
  list.push('Rscript', '/opt/homebrew/bin/Rscript', '/usr/local/bin/Rscript', '/usr/bin/Rscript')
  return [...new Set(list.filter(Boolean))]
}

async function tryVersion(bin, args, timeoutMs = 2500) {
  if (bin.includes('/') && !existsSync(bin)) return null
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      shell: false,
      timeout: timeoutMs,
      maxBuffer: 256 * 1024,
    })
    const text = `${stdout || ''}${stderr || ''}`.trim().split(/\r?\n/)[0] || ''
    return { bin, version: text }
  } catch {
    return null
  }
}

export function buildGracefulFallback({
  runtime = 'python',
  packageName = '',
  pipName = packageName,
  condaName = packageName,
  rPkgName = packageName,
  runtimeFound = false,
  reason = '',
} = {}) {
  const installHints = []
  if (runtime === 'r') {
    if (!runtimeFound) {
      installHints.push('conda install -c conda-forge r-base')
      installHints.push('brew install r   # macOS Homebrew')
    }
    if (rPkgName) {
      installHints.push(`Rscript -e 'install.packages("${rPkgName}")'`)
    }
  } else {
    if (!runtimeFound) {
      installHints.push('conda create -n sci python=3.11 && conda activate sci')
      installHints.push('brew install python@3.11   # macOS Homebrew')
    }
    if (pipName) {
      installHints.push(`pip install ${pipName}`)
    }
    if (condaName) {
      installHints.push(`conda install -c conda-forge ${condaName}`)
    }
  }

  const targetLabel = packageName
    ? `${runtime.toUpperCase()} 包 "${packageName}"`
    : `${runtime.toUpperCase()} 运行环境`

  const messageZh = !runtimeFound
    ? `未检测到本地 ${runtime.toUpperCase()} 环境，已自动回退至内置纯 Node 确定性计算引擎并生成可复现脚本；如需原生加速，请安装后重试。`
    : `已检测到本地 ${runtime.toUpperCase()}，但缺少 ${targetLabel}，已自动回退至内置确定性引擎并生成可复现脚本。`

  return {
    available: false,
    fallbackMode: 'builtin-deterministic',
    runtime,
    runtimeFound,
    packageName: packageName || null,
    reason: reason || (runtimeFound ? 'package_missing' : 'runtime_missing'),
    messageZh,
    installHints,
  }
}

export async function probeRuntimeEnvironment({
  runtime = 'python',
  packageName = '',
  pipName = packageName,
  condaName = packageName,
  rPkgName = packageName,
  timeoutMs = 2500,
  env = process.env,
} = {}) {
  const kind = String(runtime || 'python').toLowerCase() === 'r' ? 'r' : 'python'
  const candidates = kind === 'r' ? candidateRBins(env) : candidatePythonBins(env)
  const versionArgs = kind === 'r' ? ['--version'] : ['--version']

  let detected = null
  for (const bin of candidates) {
    detected = await tryVersion(bin, versionArgs, timeoutMs)
    if (detected) break
  }

  if (!detected) {
    return buildGracefulFallback({
      runtime: kind,
      packageName,
      pipName,
      condaName,
      rPkgName,
      runtimeFound: false,
      reason: 'runtime_missing',
    })
  }

  if (!packageName) {
    return {
      available: true,
      fallbackMode: 'native',
      runtime: kind,
      runtimeFound: true,
      bin: detected.bin,
      version: detected.version,
      packageName: null,
      messageZh: `已检测到本地 ${kind.toUpperCase()} 环境 (${detected.version})。`,
      installHints: [],
    }
  }

  const safePkg = String(packageName).replace(/[^a-zA-Z0-9._-]/g, '')
  if (!safePkg) {
    return buildGracefulFallback({ runtime: kind, packageName, runtimeFound: true, reason: 'invalid_package_name' })
  }

  try {
    const checkArgs = kind === 'r'
      ? ['-e', `if (!requireNamespace("${safePkg}", quietly=TRUE)) quit(status=1)`]
      : ['-c', `import importlib.util, sys; sys.exit(0 if importlib.util.find_spec("${safePkg}") else 1)`]
    await execFileAsync(detected.bin, checkArgs, {
      shell: false,
      timeout: timeoutMs,
      maxBuffer: 256 * 1024,
    })
    return {
      available: true,
      fallbackMode: 'native',
      runtime: kind,
      runtimeFound: true,
      bin: detected.bin,
      version: detected.version,
      packageName: safePkg,
      messageZh: `已检测到本地 ${kind.toUpperCase()} (${detected.version}) 与科学包 "${safePkg}"，可直接本地执行。`,
      installHints: [],
    }
  } catch {
    return buildGracefulFallback({
      runtime: kind,
      packageName: safePkg,
      pipName: pipName || safePkg,
      condaName: condaName || safePkg,
      rPkgName: rPkgName || safePkg,
      runtimeFound: true,
      reason: 'package_missing',
    })
  }
}
