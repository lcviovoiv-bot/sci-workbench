/**
 * Host service for SciWorkbench profile.
 * Serves:
 * - `/sci-market/index.json` (default git index, or dynamic local `.tgz` npm registry index when `?mode=tarball` / `SCI_WORKBENCH_MARKET_MODE=tarball`)
 * - `/sci-market/starters.json` (4 built-in zero-config scientific starter templates)
 * - `/sci-market/icons/*.svg` (plugin SVG icons)
 * - `/sci-market/tarballs/*.tgz` (local lightweight `.tgz` plugin tarballs from `workbench/dist/tarballs/`)
 * - `/sci-market/npm/<pkg>` (minimal npm packument endpoint backed by `tarball-manifest.json` for instant offline/local install)
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_EXAMPLES_DIR,
  listStarterTemplates,
  prepareStarterWorkspace,
} from './src/starter-templates.js'
import { verifyNmrSpectrum } from './src/toolkits/nmr-verify.js'
import { analyzeSurvival } from './src/toolkits/survival-km.js'
import { analyzeClimateSeries } from './src/toolkits/climate-xarray.js'
import { buildLabHandoffArchive } from './src/toolkits/lab-handoff.js'
import { probeRuntimeEnvironment } from './src/toolkits/runtime-probe.js'

const PACKAGE_DIR = fileURLToPath(new URL('.', import.meta.url))
const DEFAULT_MARKET_DIR = resolve(PACKAGE_DIR, '..', '..', 'market')
const DEFAULT_TARBALLS_DIR = resolve(PACKAGE_DIR, '..', '..', 'dist', 'tarballs')

export const name = 'sci-profile'
export const inject = ['webServer']

function isSafeIconName(fileName) {
  return /^[a-z0-9._-]+\.svg$/i.test(fileName) && basename(fileName) === fileName
}

function isSafeTarballName(fileName) {
  return /^[a-z0-9._-]+\.tgz$/i.test(fileName) && basename(fileName) === fileName
}

function resolveRequestOrigin(req) {
  const host = typeof req?.headers?.host === 'string' && req.headers.host.trim()
    ? req.headers.host.trim()
    : `127.0.0.1:${process.env.SCI_WORKBENCH_PORT || '3089'}`
  return `http://${host}`
}

async function loadTarballManifest(tarballsDir) {
  const manifestPath = join(tarballsDir, 'tarball-manifest.json')
  if (!existsSync(manifestPath)) return null
  try {
    return JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    return null
  }
}

export function apply(ctx, rawConfig = {}) {
  const marketDir = typeof rawConfig.marketDir === 'string' && rawConfig.marketDir.length > 0
    ? resolve(rawConfig.marketDir)
    : DEFAULT_MARKET_DIR
  const examplesDir = typeof rawConfig.examplesDir === 'string' && rawConfig.examplesDir.length > 0
    ? resolve(rawConfig.examplesDir)
    : DEFAULT_EXAMPLES_DIR
  const tarballsDir = typeof rawConfig.tarballsDir === 'string' && rawConfig.tarballsDir.length > 0
    ? resolve(rawConfig.tarballsDir)
    : DEFAULT_TARBALLS_DIR

  // Optionally register zero-config starter tools when the `tools` service is present.
  const registerStarterTools = (toolsSvc) => {
    if (!toolsSvc || typeof toolsSvc.register !== 'function') return
    toolsSvc.register({
      name: 'sci_starter_list',
      description: 'List the 4 built-in zero-config scientific starter templates and synthetic example datasets (volcano plot, FASTA QC, Lipinski screening, single-cell QC).',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      async execute() {
        const templates = await listStarterTemplates(examplesDir)
        return { ok: true, count: templates.length, templates }
      },
    })
    toolsSvc.register({
      name: 'sci_starter_prepare',
      description: 'Copy a built-in synthetic scientific example dataset into the current workspace so first-time users can immediately run publication plotting or Tier A analysis.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            enum: ['nature-volcano-plot', 'bio-fasta-qc', 'chem-lipinski-screen', 'sc-expression-qc'],
            description: 'Starter template identifier.',
          },
          output_dir: {
            type: 'string',
            description: 'Relative target subdirectory inside the current workspace (default: sci-starter-demo).',
          },
        },
        required: ['template_id'],
        additionalProperties: false,
      },
      async execute(args, toolCtx) {
        const cwd = toolCtx?.cwd ?? process.cwd()
        return await prepareStarterWorkspace(args.template_id, {
          examplesDir,
          cwd,
          outputDir: args.output_dir ?? 'sci-starter-demo',
        })
      },
    })
    toolsSvc.register({
      name: 'sci_nmr_verify',
      description: 'Verify observed 1H/13C NMR chemical shifts (ppm), multiplicity, and integration against expected assignments with tolerance checking.',
      parameters: {
        type: 'object',
        properties: {
          nucleus: { type: 'string', enum: ['1H', '13C'], description: 'NMR nucleus (default: 1H).' },
          observed_peaks: { type: 'array', description: 'Observed NMR peak objects or ppm numbers.', items: { anyOf: [{ type: 'number' }, { type: 'object', additionalProperties: true }] } },
          expected_peaks: { type: 'array', description: 'Expected NMR peak objects or ppm numbers.', items: { anyOf: [{ type: 'number' }, { type: 'object', additionalProperties: true }] } },
          tolerance_ppm: { type: 'number', description: 'Chemical shift match tolerance in ppm.' },
        },
        required: ['observed_peaks', 'expected_peaks'],
        additionalProperties: false,
      },
      async execute(args) {
        return verifyNmrSpectrum({
          nucleus: args.nucleus ?? '1H',
          observedPeaks: args.observed_peaks,
          expectedPeaks: args.expected_peaks,
          tolerancePpm: args.tolerance_ppm,
        })
      },
    })
    toolsSvc.register({
      name: 'sci_survival_km',
      description: 'Compute Kaplan-Meier survival curves (with 95% Greenwood CI and median survival), two-group log-rank test, and a reproducible Python lifelines script.',
      parameters: {
        type: 'object',
        properties: {
          records: {
            type: 'array',
            description: 'Array of cohort records: { time: number, event: 0|1|boolean, group?: string }.',
            items: { type: 'object', additionalProperties: true },
          },
        },
        required: ['records'],
        additionalProperties: false,
      },
      async execute(args) {
        return analyzeSurvival(args.records)
      },
    })
    toolsSvc.register({
      name: 'sci_climate_xarray',
      description: 'Analyze climate/meteorology time series anomalies and linear trend per decade, and generate a reproducible Python xarray/NetCDF script.',
      parameters: {
        type: 'object',
        properties: {
          variable: { type: 'string', description: 'NetCDF variable name (default: tas).' },
          unit: { type: 'string', description: 'Physical unit (default: C).' },
          years: { type: 'array', items: { type: 'number' } },
          values: { type: 'array', items: { type: 'number' } },
          baseline_start: { type: 'number' },
          baseline_end: { type: 'number' },
          dataset_path: { type: 'string' },
        },
        required: ['years', 'values'],
        additionalProperties: false,
      },
      async execute(args) {
        return analyzeClimateSeries({
          variable: args.variable,
          unit: args.unit,
          years: args.years,
          values: args.values,
          baselineStart: args.baseline_start,
          baselineEnd: args.baseline_end,
          datasetPath: args.dataset_path,
        })
      },
    })
    toolsSvc.register({
      name: 'sci_lab_handoff',
      description: 'Create a research group graduation handover archive manifest (HANDOFF_MANIFEST.json + HANDOFF_README.md) with SHA-256 checksums while excluding secrets and caches.',
      parameters: {
        type: 'object',
        properties: {
          source_dir: { type: 'string', description: 'Project directory to archive (defaults to current workspace cwd).' },
          output_dir: { type: 'string', description: 'Output directory for manifest files.' },
          project_name: { type: 'string' },
          author: { type: 'string' },
        },
        additionalProperties: false,
      },
      async execute(args, toolCtx) {
        const cwd = toolCtx?.cwd ?? process.cwd()
        return await buildLabHandoffArchive({
          sourceDir: args.source_dir ?? cwd,
          outputDir: args.output_dir,
          projectName: args.project_name,
          author: args.author,
        })
      },
    })
    toolsSvc.register({
      name: 'sci_runtime_probe',
      description: 'Auto-detect local Python or R runtime environments (PATH, Conda, virtualenv, Homebrew) and check whether a specific scientific package is installed, returning graceful fallback install instructions when absent.',
      parameters: {
        type: 'object',
        properties: {
          runtime: { type: 'string', enum: ['python', 'r'], description: 'Target runtime (default: python).' },
          package_name: { type: 'string', description: 'Optional Python import name or R package name to probe.' },
          pip_name: { type: 'string', description: 'Optional pip package name if different from import name.' },
          conda_name: { type: 'string', description: 'Optional conda-forge package name.' },
        },
        additionalProperties: false,
      },
      async execute(args) {
        return await probeRuntimeEnvironment({
          runtime: args.runtime ?? 'python',
          packageName: args.package_name ?? '',
          pipName: args.pip_name,
          condaName: args.conda_name,
        })
      },
    })
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (inner) => registerStarterTools(inner.tools))
  } else if (ctx.tools) {
    registerStarterTools(ctx.tools)
  }

  ctx.on('webserver/request', async (req, res, next) => {
    const rawUrl = req?.url ?? ''
    let parsedUrl = null
    try {
      parsedUrl = new URL(rawUrl, 'http://127.0.0.1')
    } catch {
      return next()
    }
    const pathname = parsedUrl.pathname

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next()
    }

    if (pathname === '/sci-market/index.json') {
      const indexPath = join(marketDir, 'index.json')
      if (!existsSync(indexPath)) {
        res.statusCode = 404
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'market index not found' }))
        return
      }
      const mode = parsedUrl.searchParams.get('mode') || process.env.SCI_WORKBENCH_MARKET_MODE || 'git'
      if (mode === 'tarball') {
        const manifest = await loadTarballManifest(tarballsDir)
        if (manifest && Array.isArray(manifest.packages) && manifest.packages.length > 0) {
          const index = JSON.parse(await readFile(indexPath, 'utf8'))
          const packedNames = new Set(manifest.packages.map(p => p.name))
          const registry = `${resolveRequestOrigin(req)}/sci-market/npm`
          const rewritten = {
            ...index,
            plugins: (index.plugins ?? []).map(p => {
              if (!packedNames.has(p.name)) return p
              return {
                ...p,
                versions: (p.versions ?? []).map(v => ({
                  ...v,
                  source: { type: 'npm', registry },
                })),
              }
            }),
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Cache-Control', 'no-store')
          res.end(req.method === 'HEAD' ? undefined : JSON.stringify(rewritten))
          return
        }
      }
      const data = await readFile(indexPath)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(req.method === 'HEAD' ? undefined : data)
      return
    }

    if (pathname === '/sci-market/starters.json') {
      const templates = await listStarterTemplates(examplesDir)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ format: 1, templates }, null, 2))
      return
    }

    const tarballPrefix = '/sci-market/tarballs/'
    if (pathname.startsWith(tarballPrefix)) {
      const fileName = pathname.slice(tarballPrefix.length)
      if (!isSafeTarballName(fileName)) {
        res.statusCode = 400
        res.end('invalid tarball path')
        return
      }
      const tarballPath = join(tarballsDir, fileName)
      if (!existsSync(tarballPath)) {
        res.statusCode = 404
        res.end('tarball not found')
        return
      }
      const gz = await readFile(tarballPath)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/gzip')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.end(req.method === 'HEAD' ? undefined : gz)
      return
    }

    const npmPrefix = '/sci-market/npm/'
    if (pathname.startsWith(npmPrefix)) {
      let pkgName = ''
      try {
        pkgName = decodeURIComponent(pathname.slice(npmPrefix.length)).replace(/\/+$/, '')
      } catch {
        res.statusCode = 400
        res.end('invalid package name')
        return
      }
      const manifest = await loadTarballManifest(tarballsDir)
      const found = manifest?.packages?.find(p => p.name === pkgName)
      if (!found) {
        res.statusCode = 404
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'package not found' }))
        return
      }
      const origin = resolveRequestOrigin(req)
      const packument = {
        name: found.name,
        'dist-tags': { latest: found.version },
        versions: {
          [found.version]: {
            name: found.name,
            version: found.version,
            dist: {
              tarball: `${origin}/sci-market/tarballs/${found.fileName}`,
              shasum: found.shasum,
              integrity: found.integrity,
            },
          },
        },
      }
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(packument))
      return
    }

    const iconPrefix = '/sci-market/icons/'
    if (pathname.startsWith(iconPrefix)) {
      const fileName = pathname.slice(iconPrefix.length)
      if (!isSafeIconName(fileName)) {
        res.statusCode = 400
        res.end('invalid icon path')
        return
      }
      const iconPath = join(marketDir, 'icons', fileName)
      if (!existsSync(iconPath)) {
        res.statusCode = 404
        res.end('icon not found')
        return
      }
      const svg = await readFile(iconPath)
      res.statusCode = 200
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
      res.setHeader('Content-Security-Policy', "script-src 'none'")
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.end(req.method === 'HEAD' ? undefined : svg)
      return
    }

    return next()
  })
}
