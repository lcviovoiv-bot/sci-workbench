/**
 * Zero-config scientific starter templates for SciWorkbench.
 * Bundles 4 synthetic, MIT-clean example datasets so first-time users can run
 * publication plotting, bioinformatics QC, cheminformatics screening, or
 * single-cell analysis in <30 seconds without preparing their own files.
 */

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, realpath } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url))
export const DEFAULT_EXAMPLES_DIR = resolve(PACKAGE_DIR, '..', '..', 'examples')

export const STARTER_TEMPLATES = Object.freeze([
  {
    id: 'nature-volcano-plot',
    titleZh: '顶刊火山图一键生成（Nature 样式）',
    titleEn: 'Publication Volcano Plot (Nature Preset)',
    discipline: 'general-science',
    sampleFile: 'volcano_deg.csv',
    recommendedTool: 'sci_plot_generate',
    estimatedSeconds: 10,
    summaryZh: '基于内置 20 个差异表达基因示例，直接生成 Nature 期刊规范矢量 SVG、可复现 Python 脚本与 SHA-256 溯源清单。',
    summaryEn: 'Generate a Nature-style volcano SVG, reproducible Python script, and SHA-256 provenance from 20 synthetic DEGs.',
    promptZh: '请使用内置示例数据 volcano_deg.csv，调用 sci_plot_generate 按 Nature 样式绘制火山图（横轴 log2fc，纵轴 pvalue），输出矢量 SVG、Python 复现脚本与 SHA-256 校验值。',
    promptEn: 'Use volcano_deg.csv with sci_plot_generate (Nature preset) to plot a volcano chart and deliver the SVG, Python script, and SHA-256 provenance.',
  },
  {
    id: 'bio-fasta-qc',
    titleZh: '生信 FASTA 序列统计与翻译',
    titleEn: 'Bioinformatics FASTA QC & Translation',
    discipline: 'bioinformatics',
    sampleFile: 'sample_sequences.fasta',
    recommendedTool: 'ai4s_biopython_run',
    estimatedSeconds: 10,
    summaryZh: '使用 Tier A Biopython 引擎对 4 条合成序列计算长度分布、GC 含量、N50 与蛋白翻译。',
    summaryEn: 'Compute GC%, N50, length statistics, and translation on 4 synthetic sequences via Tier A Biopython.',
    promptZh: '请分析示例文件 sample_sequences.fasta，统计每条序列的长度、GC 含量与 N50，并输出正向翻译结果。',
    promptEn: 'Analyze sample_sequences.fasta for length stats, GC content, N50, and protein translation.',
  },
  {
    id: 'chem-lipinski-screen',
    titleZh: '小分子 SMILES 与类药性（Lipinski）筛选',
    titleEn: 'SMILES Descriptors & Lipinski Screening',
    discipline: 'chemistry',
    sampleFile: 'drug_candidates.csv',
    recommendedTool: 'ai4s_rdkit_run',
    estimatedSeconds: 10,
    summaryZh: '使用 Tier A RDKit 引擎计算 8 个候选小分子的分子量、氢键供受体与 Lipinski 五规则通过率。',
    summaryEn: 'Compute molecular descriptors and Lipinski Rule-of-5 pass rates for 8 drug candidates via Tier A RDKit.',
    promptZh: '请读取示例文件 drug_candidates.csv，计算各小分子的分子量、分子式、HBD/HBA 并按 Lipinski 五规则筛选。',
    promptEn: 'Read drug_candidates.csv, compute molecular descriptors, and filter molecules by Lipinski Rule of 5.',
  },
  {
    id: 'sc-expression-qc',
    titleZh: '单细胞表达矩阵质控与 HVG 筛选',
    titleEn: 'Single-Cell Expression QC & HVG Selection',
    discipline: 'bioinformatics',
    sampleFile: 'single_cell_counts.json',
    recommendedTool: 'ai4s_scanpy_run',
    estimatedSeconds: 15,
    summaryZh: '使用 Tier A Scanpy 引擎过滤高线粒体比例异常细胞（MT-%），并筛选高变基因（HVG）。',
    summaryEn: 'Filter high-mitochondrial cells and select highly variable genes on a synthetic single-cell matrix via Tier A Scanpy.',
    promptZh: '请对示例文件 single_cell_counts.json 执行单细胞线粒体比例质控（过滤 MT-% > 20% 的异常细胞）并筛选 Top 5 高变基因。',
    promptEn: 'Run single-cell mitochondrial QC (filter MT-% > 20%) and select top 5 HVGs on single_cell_counts.json.',
  },
])

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function assertPathWithin(baseDir, targetPath) {
  const realBase = await realpath(resolve(baseDir))
  const resolvedTarget = resolve(realBase, targetPath)
  const rel = relative(realBase, resolvedTarget)
  if (rel.startsWith('..') || resolve(realBase, rel) !== resolvedTarget) {
    throw new Error(`STARTER_PATH_ESCAPE: target "${targetPath}" escapes workspace "${realBase}"`)
  }
  if (existsSync(resolvedTarget)) {
    const st = await lstat(resolvedTarget)
    if (st.isSymbolicLink()) {
      const realTarget = await realpath(resolvedTarget)
      const relReal = relative(realBase, realTarget)
      if (relReal.startsWith('..')) {
        throw new Error(`STARTER_SYMLINK_ESCAPE: symlink "${targetPath}" points outside "${realBase}"`)
      }
    }
  }
  return resolvedTarget
}

export async function listStarterTemplates(examplesDir = DEFAULT_EXAMPLES_DIR) {
  const items = []
  for (const tpl of STARTER_TEMPLATES) {
    const fullPath = join(examplesDir, tpl.sampleFile)
    let available = false
    let sizeBytes = 0
    let sha256 = null
    if (existsSync(fullPath)) {
      const buf = await readFile(fullPath)
      available = true
      sizeBytes = buf.byteLength
      sha256 = sha256Buffer(buf)
    }
    items.push({
      ...tpl,
      available,
      sizeBytes,
      sha256,
    })
  }
  return items
}

export async function prepareStarterWorkspace(templateId, options = {}) {
  const examplesDir = options.examplesDir ?? DEFAULT_EXAMPLES_DIR
  const cwd = resolve(options.cwd ?? process.cwd())
  const outputSubdir = options.outputDir ?? 'sci-starter-demo'

  const tpl = STARTER_TEMPLATES.find(t => t.id === templateId)
  if (!tpl) {
    return {
      ok: false,
      code: 'STARTER_NOT_FOUND',
      message: `Unknown starter template "${templateId}". Available: ${STARTER_TEMPLATES.map(t => t.id).join(', ')}`,
    }
  }

  const srcPath = join(examplesDir, tpl.sampleFile)
  if (!existsSync(srcPath)) {
    return {
      ok: false,
      code: 'STARTER_SAMPLE_MISSING',
      message: `Sample dataset missing: ${tpl.sampleFile}`,
    }
  }

  const targetDir = await assertPathWithin(cwd, outputSubdir)
  await mkdir(targetDir, { recursive: true })
  const destPath = join(targetDir, basename(tpl.sampleFile))
  await copyFile(srcPath, destPath)

  const buf = await readFile(destPath)
  return {
    ok: true,
    code: 'OK',
    templateId: tpl.id,
    titleZh: tpl.titleZh,
    titleEn: tpl.titleEn,
    samplePath: destPath,
    sizeBytes: buf.byteLength,
    sha256: sha256Buffer(buf),
    recommendedTool: tpl.recommendedTool,
    promptZh: tpl.promptZh,
    promptEn: tpl.promptEn,
  }
}
