# SciWorkbench MVP（基于 DeepSeek Harness `dsh v0.4.0-alpha.1`）

本目录位于独立开发分支 `feat/sci-workbench-mvp`，**不修改任何上游 `packages/*` 文件**，以标准 DSH 组合包（Bundle）形式实现高校科研工作台核心能力：

## 4 个核心 Bundle

- [`packages/sci-brand/`](./packages/sci-brand/) (`@sci-workbench/dsh-brand`)：替换侧边栏与首屏标题（`科研智能工作台`）、页面标题。
- [`packages/sci-workbench-profile/`](./packages/sci-workbench-profile/) (`@sci-workbench/dsh-sci-profile`)：默认 `science` 科研智能体预设、启用「发现」插件市场标签页，并在 `/sci-market/*` 直接提供本地科研插件索引与图标。
- [`packages/sci-cost-guard/`](./packages/sci-cost-guard/) (`@sci-workbench/dsh-cost-guard`)：单轮推理步数、工具调用次数与会话 Token/点数熔断守卫 + 只读 `sci_budget_status` 查询工具。
- [`packages/sci-plot/`](./packages/sci-plot/) (`@sci-workbench/dsh-sci-plot`)：内置 Nature / Science / Cell / ACS / IEEE 五套期刊样式，支持 `bar` / `scatter` / `line` / `box` / `volcano` / `heatmap`，输出矢量 `.svg`、可复现 `.py` 脚本与 `.provenance.json` SHA-256 溯源清单。

## AI4S 插件目录（Catalog + BYOD 适配器）

- [`inventory/`](./inventory/)：全局 AI4S 项目总表（704 项：659 开源 / 24 闭源 / 21 仅论文方案）。
- [`packages/<plugin>`](./packages/)：由 [`scripts/generate-plugins.mjs`](./scripts/generate-plugins.mjs) 批量生成的 659 个 DSH 插件包，**当前定位为目录索引 + BYOD 脚手架**（提供规划、`dry_run`、远程端点与受限命令适配，并非全部开箱即用的科学计算工具）。
- [`market/index.json`](./market/index.json)：符合 DSH `format: 1` 规范的自定义科研插件市场索引（4 个核心包 + 659 个 AI4S 目录插件）。

## 快速启动

```bash
# 仅校验安装与 Cordis 配置树（默认隔离在 ~/.dsh-sci-workbench）
./workbench/scripts/start-workbench.sh --check

# 启动科研工作台（默认端口 3089）
./workbench/scripts/start-workbench.sh

# 自定义端口（市场索引 URL 会自动联动到 3090）
PORT=3090 ./workbench/scripts/start-workbench.sh
```

脚本会**主动忽略外层环境变量中的 `DSH_HOME`**，防止在 DSH 会话内执行时误污染桌面版 `~/.dsh`。如需自定义隔离目录，请显式设置 `SCI_WORKBENCH_DSH_HOME`。

## 测试与 CI

```bash
bash -n workbench/scripts/start-workbench.sh
node --test workbench/tests/*.test.mjs
```

GitHub Actions 工作流见 [`../.github/workflows/sci-workbench-ci.yml`](../.github/workflows/sci-workbench-ci.yml)。

## 延伸文档

- [架构说明](./docs/architecture.md)
- [部署与环境变量](./docs/deployment.md)
- [插件开发与分级规范](./docs/plugin-development.md)
