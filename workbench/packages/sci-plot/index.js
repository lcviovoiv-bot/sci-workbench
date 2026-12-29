/**
 * Publication-grade scientific plotting plugin for SciWorkbench.
 * Exposes `sci_plot_presets` and `sci_plot_generate` tools with:
 * - Nature / Science / Cell / ACS / IEEE journal specifications
 * - Vector SVG output (matplotlib when available, built-in zero-dep renderer fallback)
 * - Standalone reproducible Python script export
 * - Full SHA-256 provenance manifest
 */

import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { CHART_TYPES, JOURNAL_PRESETS, getJournalPreset } from './src/presets.js'
import { loadDataset, sha256Hex } from './src/parser.js'
import { evaluatePlotDiagnostics, renderPublicationSvg } from './src/svg-renderer.js'
import { generatePythonScript } from './src/python-codegen.js'

const execFileAsync = promisify(execFile)

export const name = 'sci-plot'
export const inject = ['tools']

function sanitizeStem(raw) {
  return String(raw || 'figure')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'figure'
}

async function tryRunMatplotlib(scriptPath, svgPath, signal) {
  const candidates = ['python3', 'python']
  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ['-c', 'import matplotlib, pandas, numpy'], {
        timeout: 5000,
        signal,
      })
      await execFileAsync(bin, [scriptPath], {
        timeout: 45000,
        signal,
      })
      const svgBytes = await readFile(svgPath, { signal })
      if (svgBytes.length > 0) {
        return { ok: true, renderer: `python-matplotlib (${bin})`, svgBytes }
      }
    } catch {
      // Fallback cleanly to built-in SVG renderer.
    }
  }
  return { ok: false }
}

export async function generatePlotArtifact(args, options = {}) {
  const signal = options.signal
  const preset = getJournalPreset(args.journal_style ?? 'nature')
  const chartType = String(args.chart_type ?? 'bar').toLowerCase()
  if (!CHART_TYPES.includes(chartType)) {
    throw new Error(`sci-plot: unsupported chart_type "${args.chart_type}". Expected one of: ${CHART_TYPES.join(', ')}`)
  }

  const dataset = await loadDataset({
    dataPath: args.data_path ? resolve(args.data_path) : undefined,
    inlineData: args.data,
    signal,
  })

  const xCol = args.x_col ?? dataset.columns[0]
  const yCol = args.y_col ?? dataset.columns[1]
  if (!xCol || !yCol) {
    throw new Error(`sci-plot: need at least x_col and y_col (available columns: ${dataset.columns.join(', ')})`)
  }
  const groupCol = args.group_col || undefined

  const baseDir = args.output_dir
    ? resolve(args.output_dir)
    : dataset.sourcePath
      ? join(dirname(dataset.sourcePath), 'sci-outputs')
      : join(process.cwd(), 'sci-outputs')
  await mkdir(baseDir, { recursive: true })

  const defaultStem = dataset.sourcePath
    ? `${basename(dataset.sourcePath, extname(dataset.sourcePath))}-${chartType}-${preset.id}`
    : `sci-${chartType}-${preset.id}`
  const stem = sanitizeStem(args.filename_stem ?? defaultStem)
  const svgPath = join(baseDir, `${stem}.svg`)
  const scriptPath = join(baseDir, `${stem}.py`)
  const provenancePath = join(baseDir, `${stem}.provenance.json`)

  const pThreshold = typeof args.p_threshold === 'number' ? args.p_threshold : 0.05
  const fcThreshold = typeof args.fc_threshold === 'number' ? args.fc_threshold : 1.0
  const diagnostics = evaluatePlotDiagnostics({
    rows: dataset.rows,
    chartType,
    xCol,
    yCol,
    groupCol,
    pThreshold,
    fcThreshold,
  })

  const pythonScript = generatePythonScript({
    preset,
    chartType,
    dataPath: dataset.sourcePath,
    inlineData: dataset.sourcePath ? undefined : dataset.rows,
    svgPath,
    xCol,
    yCol,
    groupCol,
    title: args.title,
    xLabel: args.x_label,
    yLabel: args.y_label,
    pThreshold,
    fcThreshold,
  })
  await writeFile(scriptPath, pythonScript, { encoding: 'utf8', signal })

  let renderer = 'builtin-svg'
  let svgBuffer = null
  if (args.prefer_matplotlib !== false) {
    const pyResult = await tryRunMatplotlib(scriptPath, svgPath, signal)
    if (pyResult.ok) {
      renderer = pyResult.renderer
      svgBuffer = pyResult.svgBytes
    }
  }

  if (!svgBuffer) {
    const svgText = renderPublicationSvg({
      rows: dataset.rows,
      chartType,
      preset,
      xCol,
      yCol,
      groupCol,
      title: args.title,
      xLabel: args.x_label,
      yLabel: args.y_label,
      pThreshold,
      fcThreshold,
    })
    svgBuffer = Buffer.from(svgText, 'utf8')
    await writeFile(svgPath, svgBuffer, { signal })
  }

  const svgSha256 = sha256Hex(svgBuffer)
  const scriptSha256 = sha256Hex(Buffer.from(pythonScript, 'utf8'))

  const provenance = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    journalStyle: preset.id,
    journalLabel: preset.label,
    dpiSpec: preset.dpi,
    chartType,
    renderer,
    input: {
      path: dataset.sourcePath,
      sha256: dataset.inputSha256,
      rowCount: dataset.rows.length,
      columns: dataset.columns,
    },
    outputs: {
      svgPath,
      svgSha256,
      scriptPath,
      scriptSha256,
    },
    parameters: {
      xCol,
      yCol,
      groupCol: groupCol ?? null,
      title: args.title ?? null,
      xLabel: args.x_label ?? null,
      yLabel: args.y_label ?? null,
      pThreshold,
      fcThreshold,
    },
    diagnostics,
    reproducibility: {
      pythonRequires: '>=3.10',
      dependencies: ['numpy>=1.24', 'pandas>=2.0', 'matplotlib>=3.7'],
    },
  }

  await writeFile(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`, { encoding: 'utf8', signal })

  return {
    svgPath,
    scriptPath,
    provenancePath,
    journalStyle: preset.id,
    chartType,
    renderer,
    rowCount: dataset.rows.length,
    inputSha256: dataset.inputSha256,
    svgSha256,
    scriptSha256,
  }
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'sci_plot_presets',
    description: 'List available publication-grade scientific journal plotting presets (Nature, Science, Cell, ACS, IEEE) including column widths, palettes, typography, and DPI specs.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          chartTypes: { type: 'array', items: { type: 'string' } },
          presets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                singleColumnMm: { type: 'number' },
                doubleColumnMm: { type: 'number' },
                dpi: { type: 'integer' },
                fontFamily: { type: 'string' },
                baseFontPt: { type: 'number' },
                palette: { type: 'array', items: { type: 'string' } },
                notes: { type: 'string' },
              },
              required: ['id', 'label', 'singleColumnMm', 'doubleColumnMm', 'dpi', 'fontFamily', 'baseFontPt', 'palette', 'notes'],
              additionalProperties: false,
            },
          },
        },
        required: ['chartTypes', 'presets'],
        additionalProperties: false,
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `可用图型：${value.chartTypes.join(', ')}`,
          '期刊样式预设：',
          ...value.presets.map(p => `- ${p.id} (${p.label}): 单栏 ${p.singleColumnMm}mm / 双栏 ${p.doubleColumnMm}mm, ${p.dpi} DPI, ${p.notes}`),
        ].join('\n'),
      }],
    },
    presentCall: () => ({
      card: 'generic',
      title: 'List journal plotting presets',
      kind: 'read',
    }),
    async execute() {
      return {
        chartTypes: [...CHART_TYPES],
        presets: Object.values(JOURNAL_PRESETS).map(p => ({
          id: p.id,
          label: p.label,
          singleColumnMm: p.singleColumnMm,
          doubleColumnMm: p.doubleColumnMm,
          dpi: p.dpi,
          fontFamily: p.fontFamily,
          baseFontPt: p.baseFontPt,
          palette: [...p.palette],
          notes: p.notes,
        })),
      }
    },
  })

  ctx.tools.register({
    name: 'sci_plot_generate',
    description: 'Generate a publication-grade vector SVG chart (Nature/Science/Cell/ACS/IEEE style) from a CSV/TSV/JSON file or inline row array, together with a standalone reproducible Python script (.py) and SHA-256 provenance manifest (.provenance.json). Call `present` on the returned svgPath to preview it to the user.',
    timeoutMs: 60000,
    parameters: {
      type: 'object',
      properties: {
        data_path: { type: 'string', description: 'Path to a CSV, TSV, or JSON tabular dataset file.' },
        data: {
          type: 'array',
          description: 'Inline array of row objects (used when data_path is omitted).',
          items: { type: 'object', additionalProperties: true },
        },
        chart_type: {
          type: 'string',
          enum: [...CHART_TYPES],
          description: 'Chart type to generate.',
        },
        journal_style: {
          type: 'string',
          enum: Object.keys(JOURNAL_PRESETS),
          description: 'Journal styling preset (default: nature).',
        },
        x_col: { type: 'string', description: 'Column name for X axis (or log2FC for volcano).' },
        y_col: { type: 'string', description: 'Column name for Y axis (or pvalue for volcano).' },
        group_col: { type: 'string', description: 'Optional grouping/series column (or row axis for heatmap).' },
        title: { type: 'string', description: 'Optional figure title.' },
        x_label: { type: 'string', description: 'Optional X axis label override.' },
        y_label: { type: 'string', description: 'Optional Y axis label override.' },
        p_threshold: { type: 'number', description: 'Significance p-value threshold for volcano plot (default 0.05).' },
        fc_threshold: { type: 'number', description: '|log2FC| threshold for volcano plot (default 1.0).' },
        output_dir: { type: 'string', description: 'Directory for generated .svg, .py, and .provenance.json files.' },
        filename_stem: { type: 'string', description: 'Base filename without extension.' },
        prefer_matplotlib: { type: 'boolean', description: 'Try Python matplotlib first if installed (default true); falls back to built-in vector SVG renderer automatically.' },
      },
      required: ['chart_type'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          svgPath: { type: 'string' },
          scriptPath: { type: 'string' },
          provenancePath: { type: 'string' },
          journalStyle: { type: 'string' },
          chartType: { type: 'string' },
          renderer: { type: 'string' },
          rowCount: { type: 'integer' },
          inputSha256: { type: 'string' },
          svgSha256: { type: 'string' },
          scriptSha256: { type: 'string' },
        },
        required: [
          'svgPath',
          'scriptPath',
          'provenancePath',
          'journalStyle',
          'chartType',
          'renderer',
          'rowCount',
          'inputSha256',
          'svgSha256',
          'scriptSha256',
        ],
        additionalProperties: false,
      },
      presentationMeta: (_args, value) => ({
        svgPath: value.svgPath,
        scriptPath: value.scriptPath,
        journalStyle: value.journalStyle,
        chartType: value.chartType,
        svgSha256: value.svgSha256,
      }),
      render: (_args, value) => [{
        type: 'text',
        text: [
          `已生成顶刊矢量图（${value.journalStyle} · ${value.chartType} · ${value.renderer}，${value.rowCount} 行数据）：`,
          `- 矢量图 SVG：${value.svgPath} (sha256: ${value.svgSha256.slice(0, 12)}…)`,
          `- 复现脚本 Python：${value.scriptPath} (sha256: ${value.scriptSha256.slice(0, 12)}…)`,
          `- 溯源清单 JSON：${value.provenancePath}`,
          `- 输入数据 SHA-256：${value.inputSha256}`,
          '提示：可使用 `present` 工具将矢量图直接呈现给用户预览。',
        ].join('\n'),
      }],
    },
    presentCall: args => ({
      card: 'generic',
      title: `Generate ${args?.journal_style ?? 'nature'} ${args?.chart_type ?? ''} figure`,
      kind: 'execute',
      rawInput: args,
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? 'Figure generation failed' : 'Publication figure generated',
      content,
    }),
    async execute(args, exec) {
      return generatePlotArtifact(args, { signal: exec?.signal })
    },
  })
}
