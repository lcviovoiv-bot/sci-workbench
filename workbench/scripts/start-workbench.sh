#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKBENCH_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

NODE_BIN="${NODE_BIN:-/Users/flunent/.local/node-v24.24.0-darwin-arm64/bin/node}"
NODE_DIR="$(dirname "$NODE_BIN")"
PNPM_DIR="${PNPM_DIR:-/Users/flunent/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin}"
PNPX_CJS="${PNPX_CJS:-$PNPM_DIR/pnpx.cjs}"
DSH_PKG="${DSH_PKG:-@deepseek-ai/dsh@0.4.0-alpha.1}"
DSH_HOME="${DSH_HOME:-$HOME/.dsh-sci-workbench}"
PORT="${PORT:-3089}"
HOST="${HOST:-127.0.0.1}"

SHIM_DIR="$DSH_HOME/.bin"
mkdir -p "$SHIM_DIR"
cat > "$SHIM_DIR/pnpm" <<EOF
#!/usr/bin/env bash
exec "$NODE_BIN" "$PNPM_DIR/pnpm.cjs" "\$@"
EOF
chmod +x "$SHIM_DIR/pnpm"

export PATH="$SHIM_DIR:$NODE_DIR:$PNPM_DIR:$PATH"
export DSH_HOME

CHECK_ONLY=0
if [[ "${1:-}" == "--check" ]]; then
  CHECK_ONLY=1
fi

run_dsh() {
  "$NODE_BIN" "$PNPX_CJS" "$DSH_PKG" "$@"
}

PKG_BRAND="$WORKBENCH_DIR/packages/sci-brand"
PKG_COST="$WORKBENCH_DIR/packages/sci-cost-guard"
PKG_PLOT="$WORKBENCH_DIR/packages/sci-plot"
PKG_PROFILE="$WORKBENCH_DIR/packages/sci-workbench-profile"

echo "[SciWorkbench] DSH_HOME=$DSH_HOME"
echo "[SciWorkbench] Installing local bundles into web profile..."

mkdir -p "$DSH_HOME/profiles/web"
run_dsh plugin --profile web add \
  "link:$PKG_BRAND" \
  "link:$PKG_COST" \
  "link:$PKG_PLOT" \
  "link:$PKG_PROFILE"

"$NODE_BIN" -e '
const fs = require("node:fs");
const path = require("node:path");
const pkgPath = path.join(process.env.DSH_HOME, "profiles", "web", "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
pkg.dsh = pkg.dsh || {};
pkg.dsh.profile = pkg.dsh.profile || {};
const current = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : [];
const required = [
  "@sci-workbench/dsh-brand",
  "@sci-workbench/dsh-cost-guard",
  "@sci-workbench/dsh-sci-plot",
  "@sci-workbench/dsh-sci-profile",
];
const merged = [...current];
for (const name of required) {
  if (!merged.includes(name)) merged.push(name);
}
pkg.dsh.profile.bundles = merged;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
console.log("[SciWorkbench] Profile bundles:", merged.join(", "));
'

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  echo "[SciWorkbench] Verifying composed Cordis config..."
  run_dsh web --dump-config >/tmp/sci-workbench-dump-config.yml
  echo "[SciWorkbench] Config dump succeeded (/tmp/sci-workbench-dump-config.yml)"
  exit 0
fi

echo "[SciWorkbench] Starting Web UI on http://$HOST:$PORT ..."
exec "$NODE_BIN" "$PNPX_CJS" "$DSH_PKG" web --host "$HOST" --port "$PORT" --no-open
