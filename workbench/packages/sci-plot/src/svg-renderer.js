/**
 * Zero-dependency publication-grade SVG renderer for SciWorkbench.
 * Ensures crisp vector output works out-of-the-box even without matplotlib installed.
 */

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function niceNum(range, round) {
  const safe = range > 0 ? range : 1
  const exp = Math.floor(Math.log10(safe))
  const frac = safe / (10 ** exp)
  let niceFrac
  if (round) {
    if (frac < 1.5) niceFrac = 1
    else if (frac < 3) niceFrac = 2
    else if (frac < 7) niceFrac = 5
    else niceFrac = 10
  } else {
    if (frac <= 1) niceFrac = 1
    else if (frac <= 2) niceFrac = 2
    else if (frac <= 5) niceFrac = 5
    else niceFrac = 10
  }
  return niceFrac * (10 ** exp)
}

function computeTicks(minVal, maxVal, targetCount = 5) {
  let lo = Number.isFinite(minVal) ? minVal : 0
  let hi = Number.isFinite(maxVal) ? maxVal : 1
  if (lo === hi) {
    lo -= 1
    hi += 1
  }
  const range = niceNum(hi - lo, false)
  const step = niceNum(range / Math.max(1, targetCount - 1), true)
  const niceMin = Math.floor(lo / step) * step
  const niceMax = Math.ceil(hi / step) * step
  const ticks = []
  for (let v = niceMin; v <= niceMax + step * 0.5; v += step) {
    ticks.push(Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(6)))
  }
  return { min: niceMin, max: niceMax, step, ticks }
}

function formatTick(v) {
  if (Math.abs(v) >= 10000 || (v !== 0 && Math.abs(v) < 0.01)) return v.toExponential(1)
  if (Number.isInteger(v)) return String(v)
  return Number(v.toFixed(2)).toString()
}

function toNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

function meanAndSd(nums) {
  if (nums.length === 0) return { mean: 0, sd: 0 }
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length
  if (nums.length < 2) return { mean, sd: 0 }
  const variance = nums.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (nums.length - 1)
  return { mean, sd: Math.sqrt(variance) }
}

export function quantile(sorted, q) {
  if (sorted.length === 0) return 0
  const pos = (sorted.length - 1) * q
  const base = Math.floor(pos)
  const rest = pos - base
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base])
  }
  return sorted[base]
}

export function computeBoxStats(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (sorted.length === 0) {
    return { n: 0, min: 0, max: 0, q1: 0, median: 0, q3: 0, iqr: 0, whiskerLow: 0, whiskerHigh: 0, outliers: [] }
  }
  const q1 = quantile(sorted, 0.25)
  const median = quantile(sorted, 0.5)
  const q3 = quantile(sorted, 0.75)
  const iqr = q3 - q1
  const lowFence = q1 - 1.5 * iqr
  const highFence = q3 + 1.5 * iqr
  const inliers = sorted.filter(v => v >= lowFence && v <= highFence)
  const outliers = sorted.filter(v => v < lowFence || v > highFence)
  return {
    n: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    q1,
    median,
    q3,
    iqr,
    whiskerLow: inliers.length ? inliers[0] : sorted[0],
    whiskerHigh: inliers.length ? inliers[inliers.length - 1] : sorted[sorted.length - 1],
    outliers,
  }
}

export function evaluatePlotDiagnostics({
  rows,
  chartType,
  xCol,
  yCol,
  groupCol,
  pThreshold = 0.05,
  fcThreshold = 1.0,
}) {
  const warnings = []
  const totalRows = Array.isArray(rows) ? rows.length : 0

  if (chartType === 'volcano') {
    let validRows = 0
    let droppedRows = 0
    let up = 0
    let down = 0
    let notSignificant = 0
    const pLine = -Math.log10(pThreshold)
    for (const r of rows) {
      const fc = toNum(r[xCol])
      const pRaw = toNum(r[yCol])
      if (!Number.isFinite(fc) || !Number.isFinite(pRaw) || pRaw < 0 || pRaw > 1) {
        droppedRows += 1
        continue
      }
      validRows += 1
      const negLogP = -Math.log10(pRaw > 0 ? pRaw : 1e-300)
      if (negLogP >= pLine && fc >= fcThreshold) up += 1
      else if (negLogP >= pLine && fc <= -fcThreshold) down += 1
      else notSignificant += 1
    }
    if (droppedRows > 0) {
      warnings.push(`Dropped ${droppedRows} row(s) with non-numeric or out-of-range p-values (<0 or >1).`)
    }
    if (validRows < 3) {
      warnings.push(`Low observation count (${validRows}) for volcano plot.`)
    }
    return {
      chartType,
      warnings,
      summary: {
        totalRows,
        validRows,
        droppedRows,
        volcanoCounts: { up, down, notSignificant },
      },
    }
  }

  if (chartType === 'bar' || chartType === 'box') {
    const groups = new Map()
    let validRows = 0
    let droppedRows = 0
    for (const r of rows) {
      const y = toNum(r[yCol])
      if (!Number.isFinite(y)) {
        droppedRows += 1
        continue
      }
      validRows += 1
      const key = groupCol && chartType === 'bar'
        ? `${String(r[xCol] ?? '')}::${String(r[groupCol] ?? '')}`
        : String(r[xCol] ?? '')
      groups.set(key, (groups.get(key) || 0) + 1)
    }
    const smallGroups = [...groups.entries()].filter(([, n]) => n < 3).map(([k, n]) => `${k} (n=${n})`)
    if (smallGroups.length > 0) {
      warnings.push(`Small sample size (<3) in group(s): ${smallGroups.join(', ')}; error bars or quartiles may be unstable.`)
    }
    if (droppedRows > 0) {
      warnings.push(`Dropped ${droppedRows} row(s) with non-numeric ${yCol} values.`)
    }
    return {
      chartType,
      warnings,
      summary: {
        totalRows,
        validRows,
        droppedRows,
        groupCounts: Object.fromEntries(groups),
      },
    }
  }

  let validRows = 0
  let droppedRows = 0
  for (const r of rows) {
    const ok = chartType === 'heatmap'
      ? Number.isFinite(toNum(r[yCol]))
      : Number.isFinite(toNum(r[xCol])) && Number.isFinite(toNum(r[yCol]))
    if (ok) validRows += 1
    else droppedRows += 1
  }
  if (droppedRows > 0) {
    warnings.push(`Dropped ${droppedRows} row(s) with non-numeric coordinates.`)
  }
  return {
    chartType,
    warnings,
    summary: { totalRows, validRows, droppedRows },
  }
}

function lerpColor(hexA, hexB, t) {
  const clamped = Math.max(0, Math.min(1, t))
  const parse = h => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ]
  const a = parse(hexA)
  const b = parse(hexB)
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped)
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped)
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped)
  return `#${[r, g, bl].map(x => x.toString(16).padStart(2, '0')).join('')}`
}

function drawLegend(items, x, y, fontSize) {
  if (items.length === 0) return ''
  const parts = [`<g class="legend" transform="translate(${x.toFixed(1)}, ${y.toFixed(1)})">`]
  items.forEach((item, idx) => {
    const cy = idx * (fontSize + 7)
    parts.push(`<rect x="0" y="${(cy - fontSize * 0.72).toFixed(1)}" width="10" height="10" rx="2" fill="${escapeXml(item.color)}"/>`)
    parts.push(`<text x="15" y="${(cy + 1).toFixed(1)}" font-size="${fontSize}" fill="#1f2937">${escapeXml(item.label)}</text>`)
  })
  parts.push('</g>')
  return parts.join('\n')
}

function drawAxesFrame({ plotX, plotY, plotW, plotH, preset, xLabel, yLabel, title, width }) {
  const sw = preset.axisLineWidthPt * 1.1
  const out = []
  if (title) {
    out.push(`<text x="${(plotX + plotW / 2).toFixed(1)}" y="24" text-anchor="middle" font-size="14" font-weight="700" fill="#111827">${escapeXml(title)}</text>`)
  }
  if (preset.openSpines) {
    out.push(`<line x1="${plotX}" y1="${plotY}" x2="${plotX}" y2="${plotY + plotH}" stroke="#111827" stroke-width="${sw}"/>`)
    out.push(`<line x1="${plotX}" y1="${plotY + plotH}" x2="${plotX + plotW}" y2="${plotY + plotH}" stroke="#111827" stroke-width="${sw}"/>`)
  } else {
    out.push(`<rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" fill="none" stroke="#111827" stroke-width="${sw}"/>`)
  }
  if (xLabel) {
    out.push(`<text x="${(plotX + plotW / 2).toFixed(1)}" y="${(plotY + plotH + 44).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="#111827">${escapeXml(xLabel)}</text>`)
  }
  if (yLabel) {
    const cy = plotY + plotH / 2
    out.push(`<text x="20" y="${cy.toFixed(1)}" transform="rotate(-90 20 ${cy.toFixed(1)})" text-anchor="middle" font-size="12" font-weight="600" fill="#111827">${escapeXml(yLabel)}</text>`)
  }
  return out.join('\n')
}

function drawYAxisTicks({ plotX, plotY, plotW, plotH, scale, preset }) {
  const tickLen = preset.tickDirection === 'in' ? 5 : -5
  const out = []
  for (const t of scale.ticks) {
    const ratio = (t - scale.min) / (scale.max - scale.min)
    const py = plotY + plotH - ratio * plotH
    if (preset.grid) {
      out.push(`<line x1="${plotX}" y1="${py.toFixed(1)}" x2="${plotX + plotW}" y2="${py.toFixed(1)}" stroke="#e5e7eb" stroke-dasharray="3,3" stroke-width="0.8"/>`)
    }
    out.push(`<line x1="${plotX}" y1="${py.toFixed(1)}" x2="${plotX + tickLen}" y2="${py.toFixed(1)}" stroke="#111827" stroke-width="0.9"/>`)
    out.push(`<text x="${plotX - 9}" y="${(py + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#374151">${escapeXml(formatTick(t))}</text>`)
  }
  return out.join('\n')
}

function drawXAxisTicksNumeric({ plotX, plotY, plotW, plotH, scale, preset }) {
  const tickLen = preset.tickDirection === 'in' ? -5 : 5
  const out = []
  for (const t of scale.ticks) {
    const ratio = (t - scale.min) / (scale.max - scale.min)
    const px = plotX + ratio * plotW
    if (preset.grid) {
      out.push(`<line x1="${px.toFixed(1)}" y1="${plotY}" x2="${px.toFixed(1)}" y2="${plotY + plotH}" stroke="#e5e7eb" stroke-dasharray="3,3" stroke-width="0.8"/>`)
    }
    out.push(`<line x1="${px.toFixed(1)}" y1="${plotY + plotH}" x2="${px.toFixed(1)}" y2="${plotY + plotH + tickLen}" stroke="#111827" stroke-width="0.9"/>`)
    out.push(`<text x="${px.toFixed(1)}" y="${(plotY + plotH + 18).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#374151">${escapeXml(formatTick(t))}</text>`)
  }
  return out.join('\n')
}

/**
 * Render a publication-styled SVG chart from normalized rows.
 */
export function renderPublicationSvg({
  rows,
  chartType,
  preset,
  xCol,
  yCol,
  groupCol,
  title,
  xLabel,
  yLabel,
  pThreshold = 0.05,
  fcThreshold = 1.0,
}) {
  const palette = preset.palette
  const hasLegend = Boolean(groupCol) || chartType === 'volcano' || chartType === 'heatmap'
  const width = 680
  const height = 460
  const margin = {
    top: title ? 48 : 28,
    right: hasLegend ? 132 : 30,
    bottom: 62,
    left: 68,
  }
  const plotX = margin.left
  const plotY = margin.top
  const plotW = width - margin.left - margin.right
  const plotH = height - margin.top - margin.bottom

  const body = []
  let legendItems = []

  if (chartType === 'bar') {
    const categories = [...new Set(rows.map(r => String(r[xCol] ?? '')))]
    const groups = groupCol ? [...new Set(rows.map(r => String(r[groupCol] ?? '')))] : ['__single__']
    const stats = []
    let maxY = 0
    for (const cat of categories) {
      for (const grp of groups) {
        const vals = rows
          .filter(r => String(r[xCol] ?? '') === cat && (!groupCol || String(r[groupCol] ?? '') === grp))
          .map(r => toNum(r[yCol]))
          .filter(Number.isFinite)
        if (vals.length === 0) continue
        const s = meanAndSd(vals)
        stats.push({ cat, grp, ...s })
        maxY = Math.max(maxY, s.mean + s.sd)
      }
    }
    const yScale = computeTicks(0, maxY * 1.12 || 1)
    body.push(drawYAxisTicks({ plotX, plotY, plotW, plotH, scale: yScale, preset }))

    const catSlot = plotW / Math.max(1, categories.length)
    const groupBand = catSlot * 0.72
    const barW = groupBand / Math.max(1, groups.length)
    const basePy = plotY + plotH - ((0 - yScale.min) / (yScale.max - yScale.min)) * plotH

    for (let ci = 0; ci < categories.length; ci += 1) {
      const cat = categories[ci]
      const catLeft = plotX + ci * catSlot + (catSlot - groupBand) / 2
      const catCenter = plotX + ci * catSlot + catSlot / 2
      body.push(`<line x1="${catCenter.toFixed(1)}" y1="${plotY + plotH}" x2="${catCenter.toFixed(1)}" y2="${plotY + plotH + 5}" stroke="#111827" stroke-width="0.9"/>`)
      body.push(`<text x="${catCenter.toFixed(1)}" y="${(plotY + plotH + 19).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#374151">${escapeXml(cat)}</text>`)

      for (let gi = 0; gi < groups.length; gi += 1) {
        const grp = groups[gi]
        const item = stats.find(s => s.cat === cat && s.grp === grp)
        if (!item) continue
        const color = groupCol ? palette[gi % palette.length] : palette[ci % palette.length]
        const bx = catLeft + gi * barW + 1
        const bw = Math.max(4, barW - 2)
        const valPy = plotY + plotH - ((item.mean - yScale.min) / (yScale.max - yScale.min)) * plotH
        const bh = Math.max(1, basePy - valPy)
        body.push(`<rect x="${bx.toFixed(1)}" y="${valPy.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${color}" fill-opacity="0.9" stroke="#111827" stroke-width="0.6"/>`)
        if (item.sd > 0) {
          const cx = bx + bw / 2
          const topErr = plotY + plotH - ((item.mean + item.sd - yScale.min) / (yScale.max - yScale.min)) * plotH
          const botErr = plotY + plotH - ((item.mean - item.sd - yScale.min) / (yScale.max - yScale.min)) * plotH
          const cap = Math.min(5, bw * 0.28)
          body.push(`<line x1="${cx.toFixed(1)}" y1="${topErr.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${botErr.toFixed(1)}" stroke="#111827" stroke-width="1"/>`)
          body.push(`<line x1="${(cx - cap).toFixed(1)}" y1="${topErr.toFixed(1)}" x2="${(cx + cap).toFixed(1)}" y2="${topErr.toFixed(1)}" stroke="#111827" stroke-width="1"/>`)
          body.push(`<line x1="${(cx - cap).toFixed(1)}" y1="${botErr.toFixed(1)}" x2="${(cx + cap).toFixed(1)}" y2="${botErr.toFixed(1)}" stroke="#111827" stroke-width="1"/>`)
        }
      }
    }
    if (groupCol) {
      legendItems = groups.map((g, i) => ({ label: g, color: palette[i % palette.length] }))
    }
  } else if (chartType === 'box') {
    const categories = [...new Set(rows.map(r => String(r[xCol] ?? '')))]
    const allVals = rows.map(r => toNum(r[yCol])).filter(Number.isFinite)
    const yScale = computeTicks(Math.min(...allVals), Math.max(...allVals))
    body.push(drawYAxisTicks({ plotX, plotY, plotW, plotH, scale: yScale, preset }))
    const slotW = plotW / Math.max(1, categories.length)
    const boxW = Math.min(48, slotW * 0.5)
    const yToPx = v => plotY + plotH - ((v - yScale.min) / (yScale.max - yScale.min)) * plotH

    categories.forEach((cat, idx) => {
      const vals = rows.filter(r => String(r[xCol] ?? '') === cat).map(r => toNum(r[yCol])).filter(Number.isFinite)
      if (vals.length === 0) return
      const stats = computeBoxStats(vals)
      const cx = plotX + idx * slotW + slotW / 2
      const color = palette[idx % palette.length]
      body.push(`<line x1="${cx.toFixed(1)}" y1="${yToPx(stats.whiskerLow).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yToPx(stats.whiskerHigh).toFixed(1)}" stroke="#111827" stroke-width="1"/>`)
      body.push(`<line x1="${(cx - boxW * 0.3).toFixed(1)}" y1="${yToPx(stats.whiskerLow).toFixed(1)}" x2="${(cx + boxW * 0.3).toFixed(1)}" y2="${yToPx(stats.whiskerLow).toFixed(1)}" stroke="#111827" stroke-width="1"/>`)
      body.push(`<line x1="${(cx - boxW * 0.3).toFixed(1)}" y1="${yToPx(stats.whiskerHigh).toFixed(1)}" x2="${(cx + boxW * 0.3).toFixed(1)}" y2="${yToPx(stats.whiskerHigh).toFixed(1)}" stroke="#111827" stroke-width="1"/>`)
      body.push(`<rect x="${(cx - boxW / 2).toFixed(1)}" y="${yToPx(stats.q3).toFixed(1)}" width="${boxW.toFixed(1)}" height="${Math.max(1.5, yToPx(stats.q1) - yToPx(stats.q3)).toFixed(1)}" fill="${color}" fill-opacity="0.72" stroke="#111827" stroke-width="1"/>`)
      body.push(`<line x1="${(cx - boxW / 2).toFixed(1)}" y1="${yToPx(stats.median).toFixed(1)}" x2="${(cx + boxW / 2).toFixed(1)}" y2="${yToPx(stats.median).toFixed(1)}" stroke="#111827" stroke-width="1.8"/>`)
      stats.outliers.forEach((ov) => {
        body.push(`<circle cx="${cx.toFixed(1)}" cy="${yToPx(ov).toFixed(1)}" r="3" fill="none" stroke="#111827" stroke-width="1"/>`)
      })
      body.push(`<text x="${cx.toFixed(1)}" y="${(plotY + plotH + 19).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#374151">${escapeXml(cat)}</text>`)
    })
  } else if (chartType === 'scatter' || chartType === 'line') {
    const groups = groupCol ? [...new Set(rows.map(r => String(r[groupCol] ?? '')))] : ['Series 1']
    const pts = rows.map(r => ({
      x: toNum(r[xCol]),
      y: toNum(r[yCol]),
      g: groupCol ? String(r[groupCol] ?? '') : 'Series 1',
    })).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    if (pts.length === 0) {
      throw new Error(`sci-plot: no valid numeric (x="${xCol}", y="${yCol}") points found for ${chartType} chart`)
    }
    const xScale = computeTicks(Math.min(...pts.map(p => p.x)), Math.max(...pts.map(p => p.x)))
    const yScale = computeTicks(Math.min(...pts.map(p => p.y)), Math.max(...pts.map(p => p.y)))
    body.push(drawYAxisTicks({ plotX, plotY, plotW, plotH, scale: yScale, preset }))
    body.push(drawXAxisTicksNumeric({ plotX, plotY, plotW, plotH, scale: xScale, preset }))

    const xToPx = v => plotX + ((v - xScale.min) / (xScale.max - xScale.min)) * plotW
    const yToPx = v => plotY + plotH - ((v - yScale.min) / (yScale.max - yScale.min)) * plotH

    groups.forEach((grp, gi) => {
      const color = palette[gi % palette.length]
      const grpPts = pts.filter(p => p.g === grp)
      if (chartType === 'line') {
        const sorted = [...grpPts].sort((a, b) => a.x - b.x)
        if (sorted.length > 1) {
          const d = sorted.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xToPx(p.x).toFixed(1)},${yToPx(p.y).toFixed(1)}`).join(' ')
          body.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`)
        }
      }
      grpPts.forEach((p) => {
        body.push(`<circle cx="${xToPx(p.x).toFixed(1)}" cy="${yToPx(p.y).toFixed(1)}" r="${chartType === 'line' ? 3.5 : 4.2}" fill="${color}" fill-opacity="0.88" stroke="#ffffff" stroke-width="0.9"/>`)
      })
    })
    if (groupCol) {
      legendItems = groups.map((g, i) => ({ label: g, color: palette[i % palette.length] }))
    }
  } else if (chartType === 'volcano') {
    const pts = rows.map(r => {
      const fc = toNum(r[xCol])
      const pRaw = toNum(r[yCol])
      if (!Number.isFinite(fc) || !Number.isFinite(pRaw) || pRaw < 0 || pRaw > 1) return null
      const p = pRaw > 0 ? pRaw : 1e-300
      return { fc, negLogP: -Math.log10(p) }
    }).filter(Boolean)
    if (pts.length === 0) {
      throw new Error(`sci-plot: no valid numeric (log2FC="${xCol}", pvalue="${yCol}") points found for volcano chart`)
    }
    const maxAbsFc = Math.max(fcThreshold + 0.5, ...pts.map(p => Math.abs(p.fc)))
    const pLine = -Math.log10(pThreshold)
    const xScale = computeTicks(-maxAbsFc, maxAbsFc)
    const yScale = computeTicks(0, Math.max(pLine + 0.5, ...pts.map(p => p.negLogP)) * 1.1)
    body.push(drawYAxisTicks({ plotX, plotY, plotW, plotH, scale: yScale, preset }))
    body.push(drawXAxisTicksNumeric({ plotX, plotY, plotW, plotH, scale: xScale, preset }))

    const xToPx = v => plotX + ((v - xScale.min) / (xScale.max - xScale.min)) * plotW
    const yToPx = v => plotY + plotH - ((v - yScale.min) / (yScale.max - yScale.min)) * plotH
    const upColor = palette[0]
    const downColor = palette[1]
    const nsColor = '#9ca3af'

    body.push(`<line x1="${plotX}" y1="${yToPx(pLine).toFixed(1)}" x2="${plotX + plotW}" y2="${yToPx(pLine).toFixed(1)}" stroke="#6b7280" stroke-dasharray="4,3" stroke-width="0.9"/>`)
    body.push(`<line x1="${xToPx(-fcThreshold).toFixed(1)}" y1="${plotY}" x2="${xToPx(-fcThreshold).toFixed(1)}" y2="${plotY + plotH}" stroke="#6b7280" stroke-dasharray="4,3" stroke-width="0.9"/>`)
    body.push(`<line x1="${xToPx(fcThreshold).toFixed(1)}" y1="${plotY}" x2="${xToPx(fcThreshold).toFixed(1)}" y2="${plotY + plotH}" stroke="#6b7280" stroke-dasharray="4,3" stroke-width="0.9"/>`)

    pts.forEach((pt) => {
      let color = nsColor
      if (pt.negLogP >= pLine && pt.fc >= fcThreshold) color = upColor
      else if (pt.negLogP >= pLine && pt.fc <= -fcThreshold) color = downColor
      body.push(`<circle cx="${xToPx(pt.fc).toFixed(1)}" cy="${yToPx(pt.negLogP).toFixed(1)}" r="4" fill="${color}" fill-opacity="0.86"/>`)
    })
    legendItems = [
      { label: 'Up-regulated', color: upColor },
      { label: 'Down-regulated', color: downColor },
      { label: 'Not sig.', color: nsColor },
    ]
  } else if (chartType === 'heatmap') {
    const xCats = [...new Set(rows.map(r => String(r[xCol] ?? '')))]
    const yCats = groupCol
      ? [...new Set(rows.map(r => String(r[groupCol] ?? '')))]
      : rows.map((_, i) => `R${i + 1}`)
    const valCol = yCol
    const nums = rows.map(r => toNum(r[valCol])).filter(Number.isFinite)
    const minV = nums.length ? Math.min(...nums) : 0
    const maxV = nums.length ? Math.max(...nums) : 1
    const span = maxV - minV || 1
    const cellW = plotW / Math.max(1, xCats.length)
    const cellH = plotH / Math.max(1, yCats.length)

    yCats.forEach((yc, ri) => {
      body.push(`<text x="${plotX - 8}" y="${(plotY + ri * cellH + cellH / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#374151">${escapeXml(yc)}</text>`)
      xCats.forEach((xc, ci) => {
        const match = rows.find((r, idx) => String(r[xCol] ?? '') === xc && (groupCol ? String(r[groupCol] ?? '') === yc : `R${idx + 1}` === yc))
        const v = match ? toNum(match[valCol]) : NaN
        const t = Number.isFinite(v) ? (v - minV) / span : 0
        const fill = Number.isFinite(v)
          ? (t < 0.5 ? lerpColor('#3C5488', '#F8FAFC', t * 2) : lerpColor('#F8FAFC', '#E64B35', (t - 0.5) * 2))
          : '#e5e7eb'
        body.push(`<rect x="${(plotX + ci * cellW).toFixed(1)}" y="${(plotY + ri * cellH).toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH.toFixed(1)}" fill="${fill}" stroke="#ffffff" stroke-width="0.8"/>`)
        if (Number.isFinite(v) && cellW >= 32 && cellH >= 18) {
          const textColor = t > 0.25 && t < 0.78 ? '#111827' : '#ffffff'
          body.push(`<text x="${(plotX + ci * cellW + cellW / 2).toFixed(1)}" y="${(plotY + ri * cellH + cellH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="${textColor}">${formatTick(v)}</text>`)
        }
      })
    })
    xCats.forEach((xc, ci) => {
      body.push(`<text x="${(plotX + ci * cellW + cellW / 2).toFixed(1)}" y="${(plotY + plotH + 19).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#374151">${escapeXml(xc)}</text>`)
    })
    legendItems = [
      { label: `High (${formatTick(maxV)})`, color: '#E64B35' },
      { label: `Mid (${formatTick((minV + maxV) / 2)})`, color: '#CBD5E1' },
      { label: `Low (${formatTick(minV)})`, color: '#3C5488' },
    ]
  } else {
    throw new Error(`sci-plot: unsupported chart_type "${chartType}"`)
  }

  const effectiveXLabel = xLabel ?? (chartType === 'volcano' ? `log2(${xCol})` : xCol)
  const effectiveYLabel = yLabel ?? (chartType === 'volcano' ? `-log10(${yCol})` : yCol)

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${escapeXml(preset.fontFamily)}">
  <rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>
  ${body.join('\n  ')}
  ${drawAxesFrame({ plotX, plotY, plotW, plotH, preset, xLabel: effectiveXLabel, yLabel: effectiveYLabel, title, width })}
  ${drawLegend(legendItems, plotX + plotW + 18, plotY + 12, 11)}
  <text x="${width - 10}" y="${height - 8}" text-anchor="end" font-size="8.5" fill="#9ca3af">SciWorkbench · ${escapeXml(preset.label)} · ${preset.dpi} DPI spec</text>
</svg>
`
}
