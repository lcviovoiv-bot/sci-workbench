/**
 * Host service for SciWorkbench profile.
 * Serves the local custom plugin market index and SVG icons under `/sci-market/*`
 * directly from `workbench/market/` without redirects.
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

const PACKAGE_DIR = fileURLToPath(new URL('.', import.meta.url))
const DEFAULT_MARKET_DIR = resolve(PACKAGE_DIR, '..', '..', 'market')

export const name = 'sci-profile'
export const inject = ['webServer']

function isSafeIconName(fileName) {
  return /^[a-z0-9._-]+\.svg$/i.test(fileName) && basename(fileName) === fileName
}

export function apply(ctx, rawConfig = {}) {
  const marketDir = typeof rawConfig.marketDir === 'string' && rawConfig.marketDir.length > 0
    ? resolve(rawConfig.marketDir)
    : DEFAULT_MARKET_DIR
  const examplesDir = typeof rawConfig.examplesDir === 'string' && rawConfig.examplesDir.length > 0
    ? resolve(rawConfig.examplesDir)
    : DEFAULT_EXAMPLES_DIR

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
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (inner) => registerStarterTools(inner.tools))
  } else if (ctx.tools) {
    registerStarterTools(ctx.tools)
  }

  ctx.on('webserver/request', async (req, res, next) => {
    const rawUrl = req?.url ?? ''
    let pathname = ''
    try {
      pathname = new URL(rawUrl, 'http://127.0.0.1').pathname
    } catch {
      return next()
    }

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
