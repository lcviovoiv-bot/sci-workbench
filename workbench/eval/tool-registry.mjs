/**
 * Dynamic DSH tool loader for SciWorkbench LLM tool-calling evaluation.
 * Registers real tools from `workbench/packages/*` using a lightweight mock DSH
 * context and converts them to OpenAI Chat Completions `tools` definitions.
 */

import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const PACKAGES_DIR = resolve(WORKBENCH_DIR, 'packages')

export const EVAL_PLUGIN_SLUGS = [
  'sci-workbench-profile',
  'sci-plot',
  'biopython',
  'rdkit',
  'scanpy',
  'ase',
  'pyscf',
  'mdanalysis',
  'paperqa2',
  'pymatgen',
  'scipy',
  'astropy',
]

export async function loadEvalToolRegistry(pluginSlugs = EVAL_PLUGIN_SLUGS) {
  const tools = new Map()
  const mockCtx = {
    on() {},
    inject(deps, fn) {
      if (Array.isArray(deps) && deps.includes('tools')) {
        fn({
          tools: {
            register(def) {
              if (def && typeof def.name === 'string') {
                tools.set(def.name, def)
              }
            },
          },
        })
      }
    },
    tools: {
      register(def) {
        if (def && typeof def.name === 'string') {
          tools.set(def.name, def)
        }
      },
    },
  }

  for (const slug of pluginSlugs) {
    const entryUrl = pathToFileURL(resolve(PACKAGES_DIR, slug, 'index.js')).href
    const mod = await import(entryUrl)
    if (typeof mod.apply === 'function') {
      mod.apply(mockCtx)
    }
  }

  return tools
}

export function toOpenAiTools(toolMap, allowedNames = null) {
  const allowSet = Array.isArray(allowedNames) && allowedNames.length > 0 ? new Set(allowedNames) : null
  const out = []
  for (const [name, def] of toolMap.entries()) {
    if (allowSet && !allowSet.has(name)) continue
    out.push({
      type: 'function',
      function: {
        name,
        description: String(def.description || name).slice(0, 1024),
        parameters: def.parameters || { type: 'object', properties: {} },
      },
    })
  }
  return out
}

export async function invokeRegisteredTool(toolMap, name, args, execCtx = {}) {
  const def = toolMap.get(name)
  if (!def) {
    return {
      ok: false,
      hallucinated: true,
      error: `HALLUCINATED_TOOL: "${name}" is not registered in SciWorkbench eval registry.`,
    }
  }
  try {
    const result = await def.execute(args ?? {}, execCtx)
    return { ok: true, hallucinated: false, result }
  } catch (err) {
    return {
      ok: false,
      hallucinated: false,
      error: err?.message || String(err),
    }
  }
}
