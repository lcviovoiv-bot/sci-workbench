#!/usr/bin/env bash
# SciWorkbench macOS 双击启动器（无需手动输入终端命令）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

pause_on_exit() {
  local exit_code=$?
  if [[ "$exit_code" -ne 0 ]]; then
    echo ""
    echo "[SciWorkbench] 启动未完成（退出码 $exit_code）。"
    if [[ -t 0 ]]; then
      read -r -p "按回车键关闭窗口..." _ || true
    fi
  fi
}
trap pause_on_exit EXIT

find_node_bin() {
  if [[ -n "${NODE_BIN:-}" && -x "$NODE_BIN" ]]; then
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
    "$HOME"/.volta/bin/node \
    "$HOME"/.fnm/current/bin/node \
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

echo "=================================================="
echo "  SciWorkbench 开源科研智能工作台 (macOS)"
echo "=================================================="

if ! NODE_BIN="$(find_node_bin)"; then
  echo ""
  echo "[SciWorkbench] 未检测到 Node.js 运行环境。"
  echo "[SciWorkbench] 请先安装 Node.js 20 或 24 LTS：https://nodejs.org/"
  echo "[SciWorkbench] 正在尝试为你打开下载页面..."
  open "https://nodejs.org/" >/dev/null 2>&1 || true
  exit 1
fi

NODE_DIR="$(dirname "$NODE_BIN")"
export PATH="$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:$PATH"

"$NODE_BIN" "$SCRIPT_DIR/scripts/launch-workbench.mjs" "$@"
