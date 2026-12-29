/**
 * Generates a standalone reproducible Python 3 (matplotlib + pandas + numpy) script
 * matching the exact journal preset, columns, palette, and 600 DPI export settings.
 */
export function generatePythonScript({
  preset,
  chartType,
  dataPath,
  inlineData,
  svgPath,
  xCol,
  yCol,
  groupCol,
  title,
  xLabel,
  yLabel,
  pThreshold = 0.05,
  fcThreshold = 1.0,
}) {
  const widthIn = (preset.singleColumnMm * 1.45 / 25.4).toFixed(2)
  const heightIn = (preset.defaultHeightMm * 1.45 / 25.4).toFixed(2)
  const dataLoader = dataPath
    ? (dataPath.toLowerCase().endsWith('.tsv')
        ? `df = pd.read_csv(${JSON.stringify(dataPath)}, sep="\\t")`
        : dataPath.toLowerCase().endsWith('.json')
          ? `df = pd.read_json(${JSON.stringify(dataPath)})`
          : `df = pd.read_csv(${JSON.stringify(dataPath)})`)
    : `df = pd.DataFrame(${JSON.stringify(inlineData ?? [], null, 2)})`

  const plotBody = (() => {
    switch (chartType) {
      case 'bar':
        return groupCol
          ? `summary = df.groupby([${JSON.stringify(xCol)}, ${JSON.stringify(groupCol)}])[${JSON.stringify(yCol)}].agg(["mean", "std"]).reset_index()
categories = list(dict.fromkeys(df[${JSON.stringify(xCol)}].astype(str)))
groups = list(dict.fromkeys(df[${JSON.stringify(groupCol)}].astype(str)))
x = np.arange(len(categories))
w = 0.72 / max(1, len(groups))
for i, g in enumerate(groups):
    sub = summary[summary[${JSON.stringify(groupCol)}].astype(str) == g].set_index(${JSON.stringify(xCol)})
    means = [float(sub.loc[c, "mean"]) if c in sub.index else 0.0 for c in categories]
    stds = [float(sub.loc[c, "std"]) if c in sub.index and pd.notna(sub.loc[c, "std"]) else 0.0 for c in categories]
    ax.bar(x + (i - (len(groups) - 1) / 2) * w, means, w, yerr=stds, capsize=2.5,
           color=PALETTE[i % len(PALETTE)], edgecolor="#111827", linewidth=0.5, label=g)
ax.set_xticks(x)
ax.set_xticklabels(categories)
ax.legend(frameon=False)`
          : `categories = list(dict.fromkeys(df[${JSON.stringify(xCol)}].astype(str)))
summary = df.groupby(${JSON.stringify(xCol)})[${JSON.stringify(yCol)}].agg(["mean", "std"]).reindex(categories).reset_index()
ax.bar(summary[${JSON.stringify(xCol)}].astype(str), summary["mean"].fillna(0), yerr=summary["std"].fillna(0), capsize=3,
       color=[PALETTE[i % len(PALETTE)] for i in range(len(summary))], edgecolor="#111827", linewidth=0.5)`

      case 'box':
        return `categories = list(dict.fromkeys(df[${JSON.stringify(xCol)}].astype(str)))
grouped = [df.loc[df[${JSON.stringify(xCol)}].astype(str) == c, ${JSON.stringify(yCol)}].dropna().values for c in categories]
bp = ax.boxplot(grouped, patch_artist=True, labels=categories)
for i, patch in enumerate(bp["boxes"]):
    patch.set_facecolor(PALETTE[i % len(PALETTE)])
    patch.set_alpha(0.78)`

      case 'line':
      case 'scatter': {
        const call = chartType === 'line'
          ? 'ax.plot(sub[X_COL], sub[Y_COL], marker="o", linewidth=1.6, markersize=4, color=PALETTE[i % len(PALETTE)], label=g)'
          : 'ax.scatter(sub[X_COL], sub[Y_COL], s=24, alpha=0.88, color=PALETTE[i % len(PALETTE)], edgecolors="white", linewidths=0.4, label=g)'
        return groupCol
          ? `X_COL, Y_COL = ${JSON.stringify(xCol)}, ${JSON.stringify(yCol)}
for i, (g, sub) in enumerate(df.groupby(${JSON.stringify(groupCol)})):
    sub = sub.sort_values(X_COL)
    ${call}
ax.legend(frameon=False)`
          : `X_COL, Y_COL = ${JSON.stringify(xCol)}, ${JSON.stringify(yCol)}
sub = df.sort_values(X_COL)
g, i = "Series 1", 0
${call}`
      }

      case 'volcano':
        return `fc = pd.to_numeric(df[${JSON.stringify(xCol)}], errors="coerce")
pv_raw = pd.to_numeric(df[${JSON.stringify(yCol)}], errors="coerce")
valid_mask = fc.notna() & pv_raw.notna() & (pv_raw >= 0) & (pv_raw <= 1)
fc = fc[valid_mask]
pv = pv_raw[valid_mask].clip(lower=1e-12)
neg_log_p = -np.log10(pv)
up = (neg_log_p >= -np.log10(${pThreshold})) & (fc >= ${fcThreshold})
down = (neg_log_p >= -np.log10(${pThreshold})) & (fc <= -${fcThreshold})
ns = ~(up | down)
ax.scatter(fc[ns], neg_log_p[ns], s=18, color="#9ca3af", alpha=0.8, label="Not sig.")
ax.scatter(fc[up], neg_log_p[up], s=22, color=PALETTE[0], alpha=0.9, label="Up-regulated")
ax.scatter(fc[down], neg_log_p[down], s=22, color=PALETTE[1], alpha=0.9, label="Down-regulated")
ax.axhline(-np.log10(${pThreshold}), linestyle="--", linewidth=0.8, color="#6b7280")
ax.axvline(${fcThreshold}, linestyle="--", linewidth=0.8, color="#6b7280")
ax.axvline(-${fcThreshold}, linestyle="--", linewidth=0.8, color="#6b7280")
ax.legend(frameon=False)`

      case 'heatmap':
        return `pivot = df.pivot_table(index=${JSON.stringify(groupCol ?? xCol)}, columns=${JSON.stringify(xCol)}, values=${JSON.stringify(yCol)}, aggfunc="mean")
im = ax.imshow(pivot.values, aspect="auto", cmap="RdBu_r")
ax.set_xticks(np.arange(len(pivot.columns)))
ax.set_xticklabels(pivot.columns.astype(str))
ax.set_yticks(np.arange(len(pivot.index)))
ax.set_yticklabels(pivot.index.astype(str))
fig.colorbar(im, ax=ax, shrink=0.85)`

      default:
        return `# Unsupported chart type: ${chartType}`
    }
  })()

  return `#!/usr/bin/env python3
"""
Auto-generated reproducible figure script by SciWorkbench (sci-plot).
Journal preset: ${preset.label} (${preset.dpi} DPI specification)
Chart type: ${chartType}
Reproducibility environment: Python >= 3.10, numpy >= 1.24, pandas >= 2.0, matplotlib >= 3.7
Install: pip install "numpy>=1.24" "pandas>=2.0" "matplotlib>=3.7"
"""
import numpy as np
import pandas as pd
import matplotlib as mpl
import matplotlib.pyplot as plt

PALETTE = ${JSON.stringify(preset.palette)}

mpl.rcParams.update({
    "font.size": ${preset.baseFontPt},
    "axes.linewidth": ${preset.axisLineWidthPt},
    "xtick.direction": ${JSON.stringify(preset.tickDirection)},
    "ytick.direction": ${JSON.stringify(preset.tickDirection)},
    "svg.fonttype": "none",
})

${dataLoader}

fig, ax = plt.subplots(figsize=(${widthIn}, ${heightIn}), dpi=150)

${plotBody}

ax.set_title(${JSON.stringify(title ?? '')}, fontsize=${preset.titleFontPt}, fontweight="bold")
ax.set_xlabel(${JSON.stringify(xLabel ?? xCol)})
ax.set_ylabel(${JSON.stringify(yLabel ?? yCol)})
${preset.openSpines ? 'ax.spines["top"].set_visible(False)\nax.spines["right"].set_visible(False)' : ''}
${preset.grid ? 'ax.grid(True, linestyle="--", linewidth=0.5, alpha=0.5)' : 'ax.grid(False)'}

fig.tight_layout()
out_svg = ${JSON.stringify(svgPath)}
fig.savefig(out_svg, format="svg", dpi=${preset.dpi}, bbox_inches="tight")
print(f"Saved: {out_svg}")
`
}
