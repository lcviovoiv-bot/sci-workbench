#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKBENCH_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

find_node_bin() {
  if [[ -n "${NODE_BIN:-}" ]]; then
    printf '%s\n' "$NODE_BIN"
    return 0
  fi
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  local candidate
  for candidate in \
    /opt/homebrew/bin/node \
    /usr/local/bin/node \
    "$HOME"/.local/node-*/bin/node \
    "$HOME"/.nvm/versions/node/*/bin/node
  do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

if ! NODE_BIN="$(find_node_bin)"; then
  echo "[SciWorkbench] Error: Node.js not found. Set NODE_BIN or add node to PATH." >&2
  exit 1
fi
if [[ ! -x "$NODE_BIN" ]]; then
  echo "[SciWorkbench] Error: NODE_BIN is not executable: $NODE_BIN" >&2
  exit 1
fi
NODE_DIR="$(dirname "$NODE_BIN")"

DSH_PKG="${DSH_PKG:-@deepseek-ai/dsh@0.4.0-alpha.1}"
PORT="${PORT:-3089}"
HOST="${HOST:-127.0.0.1}"

# Always isolate from the desktop app's ~/.dsh unless explicitly opted in.
# Ambient DSH_HOME is intentionally ignored so running from inside a DSH session
# cannot mutate ~/.dsh/profiles/web.
DEFAULT_DSH_HOME="$HOME/.dsh-sci-workbench"
DSH_HOME="${SCI_WORKBENCH_DSH_HOME:-$DEFAULT_DSH_HOME}"
RESOLVED_DSH_HOME="$(cd "$(dirname "$DSH_HOME")" 2>/dev/null && pwd)/$(basename "$DSH_HOME")" || RESOLVED_DSH_HOME="$DSH_HOME"
RESOLVED_DESKTOP_HOME="$(cd "$HOME" && pwd)/.dsh"
if [[ "$RESOLVED_DSH_HOME" == "$RESOLVED_DESKTOP_HOME" && "${SCI_WORKBENCH_ALLOW_DESKTOP_HOME:-0}" != "1" ]]; then
  echo "[SciWorkbench] Refusing to use desktop DSH_HOME ($RESOLVED_DESKTOP_HOME)." >&2
  echo "[SciWorkbench] Set SCI_WORKBENCH_DSH_HOME to an isolated directory (default: $DEFAULT_DSH_HOME)." >&2
  exit 1
fi
export DSH_HOME

# Link plugin-market index URL dynamically with HOST/PORT.
MARKET_HOST="$HOST"
if [[ "$MARKET_HOST" == "0.0.0.0" || "$MARKET_HOST" == "::" ]]; then
  MARKET_HOST="127.0.0.1"
fi
export SCI_WORKBENCH_PORT="$PORT"
export SCI_WORKBENCH_MARKET_INDEX_URL="${SCI_WORKBENCH_MARKET_INDEX_URL:-http://${MARKET_HOST}:${PORT}/sci-market/index.json}"

# Auto-discover pnpm / pnpx without hardcoding personal runtime paths.
PNPM_DIR="${PNPM_DIR:-}"
PNPX_CJS="${PNPX_CJS:-}"
PNPM_CJS="${PNPM_CJS:-}"
if [[ -z "$PNPX_CJS" ]]; then
  if [[ -n "$PNPM_DIR" && -f "$PNPM_DIR/pnpx.cjs" ]]; then
    PNPX_CJS="$PNPM_DIR/pnpx.cjs"
    PNPM_CJS="${PNPM_CJS:-$PNPM_DIR/pnpm.cjs}"
  elif [[ -f "$HOME/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpx.cjs" ]]; then
    PNPM_DIR="$HOME/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin"
    PNPX_CJS="$PNPM_DIR/pnpx.cjs"
    PNPM_CJS="${PNPM_CJS:-$PNPM_DIR/pnpm.cjs}"
  fi
fi

SHIM_DIR="$DSH_HOME/.bin"
mkdir -p "$SHIM_DIR"
if [[ -n "$PNPM_CJS" && -f "$PNPM_CJS" ]]; then
  cat > "$SHIM_DIR/pnpm" <<EOF
#!/usr/bin/env bash
exec "$NODE_BIN" "$PNPM_CJS" "\$@"
EOF
  chmod +x "$SHIM_DIR/pnpm"
fi

if [[ -n "$PNPM_DIR" ]]; then
  export PATH="$SHIM_DIR:$NODE_DIR:$PNPM_DIR:$PATH"
else
  export PATH="$SHIM_DIR:$NODE_DIR:$PATH"
fi

run_dsh() {
  if [[ -n "$PNPX_CJS" && -f "$PNPX_CJS" ]]; then
    "$NODE_BIN" "$PNPX_CJS" "$DSH_PKG" "$@"
  elif command -v pnpx >/dev/null 2>&1; then
    pnpx "$DSH_PKG" "$@"
  elif command -v pnpm >/dev/null 2>&1; then
    pnpm dlx "$DSH_PKG" "$@"
  else
    echo "[SciWorkbench] Error: neither pnpx nor pnpm found. Set PNPM_DIR/PNPX_CJS or install pnpm." >&2
    exit 1
  fi
}

CHECK_ONLY=0
if [[ "${1:-}" == "--check" ]]; then
  CHECK_ONLY=1
fi

PKG_BRAND="$WORKBENCH_DIR/packages/sci-brand"
PKG_COST="$WORKBENCH_DIR/packages/sci-cost-guard"
PKG_PLOT="$WORKBENCH_DIR/packages/sci-plot"
PKG_PROFILE="$WORKBENCH_DIR/packages/sci-workbench-profile"

echo "[SciWorkbench] NODE_BIN=$NODE_BIN"
echo "[SciWorkbench] DSH_HOME=$DSH_HOME"
echo "[SciWorkbench] MARKET_INDEX=$SCI_WORKBENCH_MARKET_INDEX_URL"
echo "[SciWorkbench] Installing local bundles into web profile..."

mkdir -p "$DSH_HOME/profiles/web"

# Pre-approve DSH native runtime addons via pnpm-workspace.yaml (pnpm v11+ standard)
# and remove any legacy package.json pnpm.onlyBuiltDependencies to eliminate warnings.
"$NODE_BIN" -e '
const fs = require("node:fs");
const path = require("node:path");
const webDir = path.join(process.env.DSH_HOME, "profiles", "web");
const pkgPath = path.join(webDir, "package.json");
const wsPath = path.join(webDir, "pnpm-workspace.yaml");
const requiredDeps = ["@deepseek-ai/dsh-subprocess-local", "koffi", "node-pty"];

if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkg.pnpm && Object.prototype.hasOwnProperty.call(pkg.pnpm, "onlyBuiltDependencies")) {
    delete pkg.pnpm.onlyBuiltDependencies;
    if (Object.keys(pkg.pnpm).length === 0) delete pkg.pnpm;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
  }
}

let wsText = fs.existsSync(wsPath) ? fs.readFileSync(wsPath, "utf8") : "";
if (!wsText.includes("onlyBuiltDependencies:")) {
  const block = "onlyBuiltDependencies:\n" + requiredDeps.map(d => "  - " + JSON.stringify(d)).join("\n") + "\n";
  wsText = wsText.trimEnd() ? wsText.trimEnd() + "\n" + block : block;
} else {
  for (const dep of requiredDeps) {
    if (!wsText.includes(dep)) {
      wsText = wsText.replace(/onlyBuiltDependencies:\r?\n/, (m) => m + "  - " + JSON.stringify(dep) + "\n");
    }
  }
}
fs.writeFileSync(wsPath, wsText, "utf8");
'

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
  DUMP_PATH="${SCI_WORKBENCH_DUMP_CONFIG:-/tmp/sci-workbench-dump-config.yml}"
  echo "[SciWorkbench] Verifying composed Cordis config..."
  run_dsh web --dump-config >"$DUMP_PATH"
  echo "[SciWorkbench] Config dump succeeded ($DUMP_PATH)"
  exit 0
fi

echo "[SciWorkbench] Starting Web UI on http://$HOST:$PORT ..."
if [[ -n "$PNPX_CJS" && -f "$PNPX_CJS" ]]; then
  exec "$NODE_BIN" "$PNPX_CJS" "$DSH_PKG" web --host "$HOST" --port "$PORT" --no-open
elif command -v pnpx >/dev/null 2>&1; then
  exec pnpx "$DSH_PKG" web --host "$HOST" --port "$PORT" --no-open
else
  exec pnpm dlx "$DSH_PKG" web --host "$HOST" --port "$PORT" --no-open
fi
