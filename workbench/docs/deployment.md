# 部署与环境变量

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3089` | Web UI 监听端口，同时联动 `/sci-market/index.json` 地址 |
| `HOST` | `127.0.0.1` | Web UI 监听地址；为 `0.0.0.0` 或 `::` 时市场索引回退至 `127.0.0.1` |
| `SCI_WORKBENCH_DSH_HOME` | `$HOME/.dsh-sci-workbench` | 隔离的 DSH 运行目录（脚本主动忽略外层 `DSH_HOME`） |
| `SCI_WORKBENCH_MARKET_INDEX_URL` | `http://<market-host>:<PORT>/sci-market/index.json` | 显式覆盖市场索引地址 |
| `NODE_BIN` | 自动探测 | Node.js v24+ 可执行文件路径 |
| `PNPM_DIR` / `PNPX_CJS` / `PNPM_CJS` | 自动探测 | 可选指定 `pnpm`/`pnpx` 运行时 |
| `DSH_PKG` | `@deepseek-ai/dsh@0.4.0-alpha.1` | 上游 DSH 包版本 |
| `SCI_WORKBENCH_DUMP_CONFIG` | `/tmp/sci-workbench-dump-config.yml` | `--check` 模式导出配置路径 |

## 本地校验与启动

```bash
# 仅校验依赖与 Cordis 配置树
./workbench/scripts/start-workbench.sh --check

# 指定隔离目录与端口启动
SCI_WORKBENCH_DSH_HOME=/tmp/sci-wb-dev PORT=3090 ./workbench/scripts/start-workbench.sh
```

## Linux / 云服务器部署要点

1. 安装 Node.js 24 LTS 与 `pnpm`（`corepack enable` 或 `npm i -g pnpm`）。
2. 为服务创建独立低权限用户，使用 `HOST=127.0.0.1 PORT=3089` 启动，前置 Nginx/Caddy 做 TLS 与鉴权反代。
3. 将 `SCI_WORKBENCH_DSH_HOME` 指向持久化数据卷（如 `/var/lib/sci-workbench`），升级前先备份该目录。
4. 升级后先执行 `--check` 与 `node --test workbench/tests/*.test.mjs`，确认配置组合与测试全绿再重启进程。
