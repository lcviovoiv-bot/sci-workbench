/**
 * Host service for SciWorkbench profile.
 * Serves the local custom plugin market index and SVG icons under `/sci-market/*`
 * directly from `workbench/market/` without redirects.
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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
