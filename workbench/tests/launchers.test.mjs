import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  CORE_BUNDLE_NAMES,
  ensurePnpmWorkspaceConfig,
  findAvailablePort,
  mergeProfileBundles,
  parseNodeMajorVersion,
  resolveIsolatedDshHome,
  waitForServerReady,
} from '../scripts/launch-workbench.mjs'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))

test('parseNodeMajorVersion parses standard and prefixed semver strings', () => {
  assert.equal(parseNodeMajorVersion('24.2.0'), 24)
  assert.equal(parseNodeMajorVersion('v20.11.1'), 20)
  assert.equal(parseNodeMajorVersion('18.20.4'), 18)
  assert.equal(parseNodeMajorVersion(''), 0)
})

test('resolveIsolatedDshHome isolates from desktop ~/.dsh by default and refuses desktop path unless opted in', () => {
  const fakeHome = '/tmp/sci-fake-home'
  assert.equal(
    resolveIsolatedDshHome({ homeDir: fakeHome, env: {} }),
    resolve(fakeHome, '.dsh-sci-workbench'),
  )
  assert.throws(
    () => resolveIsolatedDshHome({ homeDir: fakeHome, env: { SCI_WORKBENCH_DSH_HOME: join(fakeHome, '.dsh') } }),
    /REFUSE_DESKTOP_DSH_HOME/,
  )
  assert.equal(
    resolveIsolatedDshHome({
      homeDir: fakeHome,
      env: { SCI_WORKBENCH_DSH_HOME: join(fakeHome, '.dsh'), SCI_WORKBENCH_ALLOW_DESKTOP_HOME: '1' },
    }),
    resolve(fakeHome, '.dsh'),
  )
})

test('findAvailablePort skips an occupied port and returns the next free port', async () => {
  const blocker = createNetServer()
  await new Promise(r => blocker.listen(0, '127.0.0.1', r))
  const occupiedPort = blocker.address().port
  try {
    const chosen = await findAvailablePort(occupiedPort, '127.0.0.1', 10)
    assert.ok(chosen > occupiedPort, `expected fallback port > ${occupiedPort}, got ${chosen}`)
  } finally {
    await new Promise(r => blocker.close(r))
  }
})

test('ensurePnpmWorkspaceConfig migrates legacy onlyBuiltDependencies and mergeProfileBundles merges 4 core bundles', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-launcher-web-'))
  try {
    await writeFile(
      join(tmp, 'package.json'),
      JSON.stringify({
        name: 'dsh-web-profile',
        pnpm: { onlyBuiltDependencies: ['koffi'] },
        dsh: { profile: { bundles: ['@custom/existing'] } },
      }, null, 2),
      'utf8',
    )

    const wsPath = ensurePnpmWorkspaceConfig(tmp)
    const wsText = await readFile(wsPath, 'utf8')
    assert.ok(wsText.includes('onlyBuiltDependencies:'))
    assert.ok(wsText.includes('"@deepseek-ai/dsh-subprocess-local"'))
    assert.ok(wsText.includes('"koffi"'))
    assert.ok(wsText.includes('"node-pty"'))

    const pkgAfterWs = JSON.parse(await readFile(join(tmp, 'package.json'), 'utf8'))
    assert.equal(pkgAfterWs.pnpm, undefined)

    const merged = mergeProfileBundles(tmp)
    assert.equal(merged[0], '@custom/existing')
    for (const bundle of CORE_BUNDLE_NAMES) {
      assert.ok(merged.includes(bundle), `missing bundle ${bundle}`)
    }
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('waitForServerReady resolves true when local server becomes reachable', async () => {
  const server = createHttpServer((req, res) => {
    res.statusCode = 200
    res.end('ok')
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  try {
    const ok = await waitForServerReady(`http://127.0.0.1:${port}/sci-market/starters.json`, {
      timeoutMs: 3000,
      intervalMs: 100,
    })
    assert.equal(ok, true)
  } finally {
    await new Promise(r => server.close(r))
  }
})

test('macOS .command and Windows .bat double-click launchers exist and delegate to launch-workbench.mjs', async () => {
  const macCmd = await readFile(join(WORKBENCH_DIR, 'Start-SciWorkbench.command'), 'utf8')
  assert.ok(macCmd.startsWith('#!/usr/bin/env bash'))
  assert.ok(macCmd.includes('scripts/launch-workbench.mjs'))
  assert.ok(macCmd.includes('https://nodejs.org/'))

  const winBat = await readFile(join(WORKBENCH_DIR, 'Start-SciWorkbench.bat'), 'utf8')
  assert.ok(winBat.includes('chcp 65001'))
  assert.ok(winBat.includes('scripts\\launch-workbench.mjs'))
  assert.ok(winBat.includes('https://nodejs.org/'))
  assert.ok(winBat.includes('pause'))
})
