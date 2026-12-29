import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  buildDshProviderPatch,
  configureGateway,
  DEFAULT_API_KEY_ENV,
  DEFAULT_PROVIDER_ID,
  hydrateDshProviderOnStartup,
} from '../packages/sci-cost-guard/src/gateway-auth.js'
import { handleGatewayHttpRequest } from '../packages/sci-cost-guard/index.js'

test('BYOK configureGateway syncs secret-free patch to DSH llm-pi-ai settings and injects env key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-byok-sync-'))
  const configPath = join(dir, 'sci-gateway-auth.json')
  const fakeEnv = {}
  const settingCalls = []
  const fakeSettings = {
    async update(ns, patch) {
      settingCalls.push({ ns, patch })
    },
  }

  try {
    const res = await configureGateway(
      {
        mode: 'byok',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test-byok-12345678',
        modelId: 'deepseek-reasoner',
        accountLabel: 'Lab-A',
      },
      { configPath, env: fakeEnv, settings: fakeSettings },
    )

    assert.equal(res.ok, true)
    assert.equal(res.providerSynced, true)
    assert.equal(res.settingsUpdated, true)
    assert.equal(res.providerId, DEFAULT_PROVIDER_ID)
    assert.equal(res.modelId, 'deepseek-reasoner')
    assert.equal(fakeEnv[DEFAULT_API_KEY_ENV], 'sk-test-byok-12345678')

    // Verify DSH llm-pi-ai settings patch contains apiKeyEnv (never raw apiKey!)
    assert.equal(settingCalls.length, 1)
    assert.equal(settingCalls[0].ns, 'llm-pi-ai')
    const route = settingCalls[0].patch.providers[DEFAULT_PROVIDER_ID]
    assert.equal(route.api, 'openai-completions')
    assert.equal(route.baseURL, 'https://api.deepseek.com/v1')
    assert.equal(route.apiKeyEnv, DEFAULT_API_KEY_ENV)
    assert.equal(route.models[0].id, 'deepseek-reasoner')
    assert.equal(JSON.stringify(settingCalls[0].patch).includes('sk-test-byok'), false)

    // Verify diagnostic snapshot written without secret
    const snap = JSON.parse(await readFile(join(dir, 'sci-provider-sync.json'), 'utf8'))
    assert.equal(snap.namespace, 'llm-pi-ai')
    assert.equal(JSON.stringify(snap).includes('sk-test-byok'), false)

    // Verify restart hydration restores env + DSH settings automatically
    const freshEnv = {}
    const freshCalls = []
    const hydrated = await hydrateDshProviderOnStartup({
      configPath,
      env: freshEnv,
      settings: { async update(ns, patch) { freshCalls.push({ ns, patch }) } },
    })
    assert.equal(hydrated.hydrated, true)
    assert.equal(hydrated.settingsUpdated, true)
    assert.equal(freshEnv[DEFAULT_API_KEY_ENV], 'sk-test-byok-12345678')
    assert.equal(freshCalls.length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('HTTP POST /sci-gateway/configure triggers DSH provider sync and masks key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-byok-http-'))
  const configPath = join(dir, 'sci-gateway-auth.json')
  const fakeEnv = {}
  const calls = []
  const fakeSettings = { async update(ns, patch) { calls.push({ ns, patch }) } }

  const server = createServer((req, res) => {
    handleGatewayHttpRequest(req, res, {
      configPath,
      allowLocalHttp: true,
      env: fakeEnv,
      settings: fakeSettings,
    }).then((handled) => {
      if (!handled) {
        res.statusCode = 404
        res.end('not found')
      }
    })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const base = `http://127.0.0.1:${port}`

  try {
    const res = await fetch(`${base}/sci-gateway/configure`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sci-Workbench-UI': '1',
      },
      body: JSON.stringify({
        mode: 'byok',
        base_url: `${base}/v1`,
        api_key: 'sk-http-sync-98765432',
        model_id: 'deepseek-chat',
      }),
    })
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.ok, true)
    assert.equal(data.providerSynced, true)
    assert.equal(data.settingsUpdated, true)
    assert.equal(data.maskedKey, 'sk-h****5432')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].ns, 'llm-pi-ai')
    assert.equal(fakeEnv[DEFAULT_API_KEY_ENV], 'sk-http-sync-98765432')

    const patch = buildDshProviderPatch({ baseUrl: `${base}/v1`, modelId: 'deepseek-chat' })
    assert.equal(patch.providers[DEFAULT_PROVIDER_ID].models[0].id, 'deepseek-chat')
  } finally {
    server.close()
    await rm(dir, { recursive: true, force: true })
  }
})
