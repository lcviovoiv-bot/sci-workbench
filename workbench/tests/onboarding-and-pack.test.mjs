import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import {
  listStarterTemplates,
  prepareStarterWorkspace,
} from '../packages/sci-workbench-profile/src/starter-templates.js'
import { apply as applyProfile } from '../packages/sci-workbench-profile/index.js'
import {
  configureGateway,
  formatBillingError,
  getGatewayStatus,
  maskApiKey,
  redeemGatewayCode,
  validateGatewayUrl,
} from '../packages/sci-cost-guard/src/gateway-auth.js'
import { packAllPlugins } from '../scripts/pack-plugins.mjs'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))

test('starter templates list all 4 synthetic datasets with SHA-256 and prepare safely with escape guard', async () => {
  const templates = await listStarterTemplates()
  assert.equal(templates.length, 4)
  for (const tpl of templates) {
    assert.equal(tpl.available, true, `missing sample dataset for ${tpl.id}`)
    assert.ok(tpl.sizeBytes > 0)
    assert.match(tpl.sha256, /^[a-f0-9]{64}$/)
  }

  const workDir = await mkdtemp(join(tmpdir(), 'sci-starter-test-'))
  try {
    const res = await prepareStarterWorkspace('nature-volcano-plot', { cwd: workDir, outputDir: 'demo' })
    assert.equal(res.ok, true)
    assert.equal(res.code, 'OK')
    assert.match(res.sha256, /^[a-f0-9]{64}$/)
    const content = await readFile(res.samplePath, 'utf8')
    assert.ok(content.includes('TP53'))

    // Unknown template returns structured error
    const missing = await prepareStarterWorkspace('non-existent', { cwd: workDir })
    assert.equal(missing.ok, false)
    assert.equal(missing.code, 'STARTER_NOT_FOUND')

    // Path traversal rejected
    await assert.rejects(
      () => prepareStarterWorkspace('bio-fasta-qc', { cwd: workDir, outputDir: '../outside' }),
      /STARTER_PATH_ESCAPE/,
    )

    // Symlink escape rejected
    const outsideDir = await mkdtemp(join(tmpdir(), 'sci-starter-outside-'))
    try {
      await symlink(outsideDir, join(workDir, 'escape-link'))
      await assert.rejects(
        () => prepareStarterWorkspace('bio-fasta-qc', { cwd: workDir, outputDir: 'escape-link' }),
        /STARTER_SYMLINK_ESCAPE/,
      )
    } finally {
      await rm(outsideDir, { recursive: true, force: true })
    }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
})

test('sci-workbench-profile serves /sci-market/starters.json and registers starter tools', async () => {
  let reqHandler = null
  const registeredTools = new Map()
  const mockCtx = {
    on(event, fn) {
      if (event === 'webserver/request') reqHandler = fn
    },
    inject(deps, fn) {
      if (deps.includes('tools')) {
        fn({
          tools: {
            register(def) {
              registeredTools.set(def.name, def)
            },
          },
        })
      }
    },
  }

  applyProfile(mockCtx)
  assert.ok(typeof reqHandler === 'function')
  assert.ok(registeredTools.has('sci_starter_list'))
  assert.ok(registeredTools.has('sci_starter_prepare'))

  let statusCode = 0
  let body = ''
  const headers = {}
  await reqHandler(
    { method: 'GET', url: '/sci-market/starters.json' },
    {
      set statusCode(v) { statusCode = v },
      setHeader(k, v) { headers[k] = v },
      end(chunk) { body = String(chunk ?? '') },
    },
    () => { throw new Error('unexpected next()') },
  )
  assert.equal(statusCode, 200)
  const parsed = JSON.parse(body)
  assert.equal(parsed.format, 1)
  assert.equal(parsed.templates.length, 4)
})

test('gateway-auth enforces HTTPS/SSRF guards, one-click login, balance probe, redeem, and BYOK mode', async () => {
  // SSRF / protocol checks
  assert.equal(validateGatewayUrl('http://api.example.com').code, 'INSECURE_URL')
  assert.equal(validateGatewayUrl('https://169.254.169.254').code, 'BLOCKED_PRIVATE_IP')
  assert.equal(validateGatewayUrl('https://10.0.0.5').code, 'BLOCKED_PRIVATE_IP')
  assert.equal(validateGatewayUrl('https://internal.local').code, 'BLOCKED_PRIVATE_HOST')
  assert.equal(validateGatewayUrl('https://api.bioagent.cloud/').ok, true)
  assert.equal(maskApiKey('sk-sci-1234567890abcd'), 'sk-s****abcd')

  // Friendly billing error formatting
  assert.equal(formatBillingError(402, 'insufficient_quota').code, 'INSUFFICIENT_BALANCE')
  assert.equal(formatBillingError(401, 'unauthorized').code, 'AUTH_REQUIRED')
  assert.equal(formatBillingError(429, 'rate limit').code, 'RATE_LIMITED')

  // Local mock new-api gateway
  let balance = 5.0
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      const body = raw ? JSON.parse(raw) : {}
      res.setHeader('Content-Type', 'application/json')

      if (req.method === 'POST' && req.url === '/api/sci/exchange') {
        if (body.code === 'INVITE-2026') {
          res.statusCode = 200
          res.end(JSON.stringify({
            api_key: 'sk-sci-mock-token-987654321',
            base_url: `http://127.0.0.1:${server.address().port}/v1`,
            balance_cny: balance,
            account_label: body.account,
          }))
          return
        }
        res.statusCode = 401
        res.end(JSON.stringify({ message: 'invalid invite code' }))
        return
      }

      if (req.method === 'GET' && req.url === '/api/sci/balance') {
        res.statusCode = 200
        res.end(JSON.stringify({ balance_cny: balance }))
        return
      }

      if (req.method === 'POST' && req.url === '/api/user/topup') {
        if (body.key === 'CARD-50YUAN') {
          balance += 50.0
          res.statusCode = 200
          res.end(JSON.stringify({ success: true, credited_cny: 50.0, balance_cny: balance }))
          return
        }
        res.statusCode = 400
        res.end(JSON.stringify({ success: false, message: 'invalid card' }))
        return
      }

      res.statusCode = 404
      res.end(JSON.stringify({ message: 'not found' }))
    })
  })

  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const gwUrl = `http://127.0.0.1:${server.address().port}`
  const tmpDir = await mkdtemp(join(tmpdir(), 'sci-auth-test-'))
  const configPath = join(tmpDir, 'sci-gateway-auth.json')

  try {
    // Unconfigured state
    const initial = await getGatewayStatus({ configPath })
    assert.equal(initial.configured, false)
    assert.equal(initial.mode, 'unconfigured')

    // One-click login exchange
    const login = await configureGateway(
      { mode: 'gateway', gatewayUrl: gwUrl, account: 'student@uni.edu.cn', loginCode: 'INVITE-2026' },
      { configPath, allowLocalHttp: true },
    )
    assert.equal(login.ok, true)
    assert.equal(login.code, 'CONFIGURED_GATEWAY')
    assert.equal(login.balanceCny, 5.0)
    assert.equal(login.maskedKey, 'sk-s****4321')

    // File saved with strict 0600 permissions
    const st = await stat(configPath)
    assert.equal(st.mode & 0o777, 0o600)

    // Live balance probe
    const status = await getGatewayStatus({ configPath, fetchBalance: true, allowLocalHttp: true })
    assert.equal(status.configured, true)
    assert.equal(status.balanceProbeOk, true)
    assert.equal(status.balanceCny, 5.0)

    // Redeem top-up card
    const topup = await redeemGatewayCode('CARD-50YUAN', { configPath, allowLocalHttp: true })
    assert.equal(topup.ok, true)
    assert.equal(topup.code, 'REDEEMED')
    assert.equal(topup.balanceCny, 55.0)

    // BYOK override mode
    const byok = await configureGateway(
      { mode: 'byok', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-user-own-key-abcdef' },
      { configPath },
    )
    assert.equal(byok.ok, true)
    assert.equal(byok.code, 'CONFIGURED_BYOK')
    assert.equal(byok.mode, 'byok')
  } finally {
    await new Promise(r => server.close(r))
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('pack-plugins.mjs builds valid npm-compatible .tgz tarballs and npm market index', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'sci-pack-test-'))
  try {
    const { manifest, manifestPath, npmIndexPath } = await packAllPlugins({
      packagesDir: join(WORKBENCH_DIR, 'packages'),
      outDir,
      only: ['sci-plot', 'ai4s-rdkit', 'ai4s-biopython'],
      registry: 'https://npm.sciworkbench.example',
    })
    assert.equal(manifest.packageCount, 3)
    assert.ok(manifest.totalBytes > 0)
    assert.ok(manifestPath.endsWith('tarball-manifest.json'))
    assert.ok(npmIndexPath && npmIndexPath.endsWith('market-npm-index.json'))

    for (const pkg of manifest.packages) {
      assert.match(pkg.sha256, /^[a-f0-9]{64}$/)
      assert.match(pkg.integrity, /^sha512-/)
      const gz = await readFile(join(outDir, pkg.fileName))
      const tar = gunzipSync(gz)
      // Verify standard npm `package/` prefix exists in ustar header
      assert.ok(tar.toString('utf8').includes('package/package.json'), `${pkg.fileName} missing package/package.json`)
    }

    const npmIndex = JSON.parse(await readFile(npmIndexPath, 'utf8'))
    const rdkitEntry = npmIndex.plugins.find(p => p.name === '@sci-workbench/dsh-ai4s-rdkit')
    assert.equal(rdkitEntry.versions[0].source.type, 'npm')
    assert.equal(rdkitEntry.versions[0].source.registry, 'https://npm.sciworkbench.example')
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})
