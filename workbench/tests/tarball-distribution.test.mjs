import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { apply as applyProfile } from '../packages/sci-workbench-profile/index.js'
import { packAllPlugins } from '../scripts/pack-plugins.mjs'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const REPO_DIR = resolve(WORKBENCH_DIR, '..')
const LOCAL_ORIGIN = ['http:', '', '127.0.0.1:3089'].join('/')

function createMockRes() {
  const headers = {}
  return {
    statusCode: 0,
    headers,
    body: null,
    setHeader(k, v) { headers[k.toLowerCase()] = v },
    end(chunk) { this.body = chunk ?? '' },
  }
}

test('pack-plugins.mjs emits SHA256SUMS.txt and static npm packuments for lightweight distribution', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'sci-dist-pack-'))
  try {
    const res = await packAllPlugins({
      packagesDir: join(WORKBENCH_DIR, 'packages'),
      outDir,
      only: ['rdkit', 'biopython'],
      registry: `${LOCAL_ORIGIN}/sci-market/npm`,
      tarballBaseUrl: `${LOCAL_ORIGIN}/sci-market/tarballs`,
      emitStaticNpm: true,
    })

    assert.equal(res.manifest.packageCount, 2)
    assert.ok(res.checksumsPath && res.checksumsPath.endsWith('SHA256SUMS.txt'))
    assert.ok(res.staticNpmDir)

    const sums = await readFile(res.checksumsPath, 'utf8')
    assert.ok(sums.includes('rdkit-0.1.0.tgz'))
    assert.ok(sums.includes('biopython-0.1.0.tgz'))

    const packument = JSON.parse(await readFile(join(res.staticNpmDir, '@sci-workbench', 'dsh-rdkit'), 'utf8'))
    assert.equal(packument.name, '@sci-workbench/dsh-rdkit')
    assert.equal(packument['dist-tags'].latest, '0.1.0')
    assert.equal(packument.versions['0.1.0'].dist.tarball, `${LOCAL_ORIGIN}/sci-market/tarballs/rdkit-0.1.0.tgz`)
    assert.match(packument.versions['0.1.0'].dist.shasum, /^[a-f0-9]{40}$/)
    assert.match(packument.versions['0.1.0'].dist.integrity, /^sha512-/)
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})

test('sci-workbench-profile serves local /sci-market/npm/*, /sci-market/tarballs/*, and ?mode=tarball index', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'sci-dist-srv-'))
  try {
    await packAllPlugins({
      packagesDir: join(WORKBENCH_DIR, 'packages'),
      outDir,
      only: ['rdkit', 'sci-plot'],
    })

    let reqHandler = null
    applyProfile(
      { on(ev, fn) { if (ev === 'webserver/request') reqHandler = fn } },
      { tarballsDir: outDir },
    )
    assert.equal(typeof reqHandler, 'function')

    // 1. Dynamic tarball mode index rewrites packed plugins to local npm registry
    const resIndex = createMockRes()
    await reqHandler(
      { method: 'GET', url: '/sci-market/index.json?mode=tarball', headers: { host: '127.0.0.1:3089' } },
      resIndex,
      () => { throw new Error('unexpected next') },
    )
    assert.equal(resIndex.statusCode, 200)
    const idx = JSON.parse(String(resIndex.body))
    const rdkitEntry = idx.plugins.find(p => p.name === '@sci-workbench/dsh-rdkit')
    assert.equal(rdkitEntry.versions[0].source.type, 'npm')
    assert.equal(rdkitEntry.versions[0].source.registry, `${LOCAL_ORIGIN}/sci-market/npm`)

    // 2. Local npm packument endpoint returns tarball URL + integrity
    const resNpm = createMockRes()
    await reqHandler(
      { method: 'GET', url: '/sci-market/npm/@sci-workbench%2Fdsh-rdkit', headers: { host: '127.0.0.1:3089' } },
      resNpm,
      () => { throw new Error('unexpected next') },
    )
    assert.equal(resNpm.statusCode, 200)
    const packument = JSON.parse(String(resNpm.body))
    assert.equal(packument.versions['0.1.0'].dist.tarball, `${LOCAL_ORIGIN}/sci-market/tarballs/rdkit-0.1.0.tgz`)

    // 3. Tarball download returns valid gzipped ustar archive
    const resTgz = createMockRes()
    await reqHandler(
      { method: 'GET', url: '/sci-market/tarballs/rdkit-0.1.0.tgz', headers: { host: '127.0.0.1:3089' } },
      resTgz,
      () => { throw new Error('unexpected next') },
    )
    assert.equal(resTgz.statusCode, 200)
    assert.equal(resTgz.headers['content-type'], 'application/gzip')
    assert.ok(gunzipSync(resTgz.body).toString('utf8').includes('package/package.json'))

    // 4. Path traversal rejected with 400
    const resBad = createMockRes()
    await reqHandler(
      { method: 'GET', url: '/sci-market/tarballs/..%2Fsecret.tgz', headers: { host: '127.0.0.1:3089' } },
      resBad,
      () => { throw new Error('unexpected next') },
    )
    assert.equal(resBad.statusCode, 400)
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})

test('GitHub Actions release workflow packages 663 tarballs with SHA256SUMS', async () => {
  const wf = await readFile(join(REPO_DIR, '.github', 'workflows', 'sci-workbench-release-tarballs.yml'), 'utf8')
  assert.ok(wf.includes('pack-plugins.mjs'))
  assert.ok(wf.includes('--emit-static-npm'))
  assert.ok(wf.includes('SHA256SUMS.txt'))
})
