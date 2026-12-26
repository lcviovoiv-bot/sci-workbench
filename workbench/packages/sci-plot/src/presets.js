/**
 * Publication-grade journal style presets for SciWorkbench plotting.
 * All palettes are curated for high contrast and colorblind accessibility.
 */

export const JOURNAL_PRESETS = Object.freeze({
  nature: Object.freeze({
    id: 'nature',
    label: 'Nature (NPG)',
    singleColumnMm: 89,
    doubleColumnMm: 183,
    defaultHeightMm: 68,
    dpi: 600,
    fontFamily: 'Arial, Helvetica, sans-serif',
    baseFontPt: 7,
    titleFontPt: 8.5,
    axisLineWidthPt: 0.75,
    tickDirection: 'out',
    openSpines: true,
    grid: false,
    palette: ['#E64B35', '#4DBBD5', '#00A087', '#3C5488', '#F39B7F', '#8491B4', '#91D1C2', '#DC0000'],
    notes: 'Nature Portfolio guidelines: sans-serif 5–7 pt, clean white background, top/right spines removed, 600 DPI export.',
  }),
  science: Object.freeze({
    id: 'science',
    label: 'Science (AAAS)',
    singleColumnMm: 57,
    doubleColumnMm: 121,
    defaultHeightMm: 52,
    dpi: 600,
    fontFamily: 'Helvetica, Arial, sans-serif',
    baseFontPt: 7,
    titleFontPt: 8.5,
    axisLineWidthPt: 0.75,
    tickDirection: 'out',
    openSpines: true,
    grid: false,
    palette: ['#3B4992', '#EE0000', '#008B45', '#631879', '#008280', '#BB0021', '#5F559B', '#A20056'],
    notes: 'AAAS Science guidelines: compact column width, Helvetica typography, crisp AAAS palette.',
  }),
  cell: Object.freeze({
    id: 'cell',
    label: 'Cell Press',
    singleColumnMm: 85,
    doubleColumnMm: 174,
    defaultHeightMm: 66,
    dpi: 600,
    fontFamily: 'Arial, Helvetica, sans-serif',
    baseFontPt: 7.5,
    titleFontPt: 9,
    axisLineWidthPt: 0.8,
    tickDirection: 'out',
    openSpines: true,
    grid: false,
    palette: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#333333'],
    notes: 'Cell Press guidelines: Okabe-Ito colorblind-safe palette, Arial 6–8 pt, vector PDF/SVG recommended.',
  }),
  acs: Object.freeze({
    id: 'acs',
    label: 'ACS (Chemistry)',
    singleColumnMm: 84,
    doubleColumnMm: 178,
    defaultHeightMm: 64,
    dpi: 600,
    fontFamily: 'Arial, Helvetica, sans-serif',
    baseFontPt: 7.5,
    titleFontPt: 9,
    axisLineWidthPt: 0.85,
    tickDirection: 'in',
    openSpines: false,
    grid: false,
    palette: ['#1F4E78', '#C00000', '#2E7D32', '#ED7D31', '#7030A0', '#00838F', '#595959', '#BF8F00'],
    notes: 'ACS Publications guidelines: boxed axes with inward ticks, strong contrast for spectra and kinetics.',
  }),
  ieee: Object.freeze({
    id: 'ieee',
    label: 'IEEE Transactions',
    singleColumnMm: 88.9,
    doubleColumnMm: 181.8,
    defaultHeightMm: 64,
    dpi: 600,
    fontFamily: '"Times New Roman", Times, Georgia, serif',
    baseFontPt: 8,
    titleFontPt: 9.5,
    axisLineWidthPt: 0.8,
    tickDirection: 'in',
    openSpines: false,
    grid: true,
    palette: ['#0072BD', '#D95319', '#EDB120', '#7E2F8E', '#77AC30', '#4DBEEE', '#A2142F', '#222222'],
    notes: 'IEEE guidelines: serif typography, subtle dashed gridlines, color + marker redundancy for grayscale print.',
  }),
})

export const CHART_TYPES = Object.freeze([
  'bar',
  'scatter',
  'line',
  'box',
  'volcano',
  'heatmap',
])

export function getJournalPreset(styleId = 'nature') {
  const key = String(styleId).toLowerCase()
  const preset = JOURNAL_PRESETS[key]
  if (!preset) {
    throw new Error(`sci-plot: unsupported journal_style "${styleId}". Expected one of: ${Object.keys(JOURNAL_PRESETS).join(', ')}`)
  }
  return preset
}
