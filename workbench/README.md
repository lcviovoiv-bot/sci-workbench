# SciWorkbench（基于 DeepSeek Harness `dsh v0.4.0-alpha.1`）

开源高校科研智能工作台，**零修改上游 `packages/*` 文件**，以标准 DSH 组合包（Bundle）与插件市场形式提供开箱即用的跨学科科研工作流：

## 4 个核心 Bundle

- [`packages/sci-brand/`](./packages/sci-brand/) (`@sci-workbench/dsh-brand`)：定制科研工作台首屏（含 4 套一键科研示例卡片）、未配置模型时的图形化 BYOK 配置弹窗与品牌标识。
- [`packages/sci-workbench-profile/`](./packages/sci-workbench-profile/) (`@sci-workbench/dsh-sci-profile`)：默认 `science` 科研智能体预设、内置 4 套零配置示例数据与模板（`sci_starter_list` / `sci_starter_prepare`），并在 `/sci-market/*` 直接提供本地科研插件索引与图标。
- [`packages/sci-cost-guard/`](./packages/sci-cost-guard/) (`@sci-workbench/dsh-cost-guard`)：单轮推理步数、工具调用次数与会话 Token 熔断守卫、只读 `sci_budget_status` 查询工具，以及纯开源 BYOK 凭据安全落盘（`0600`）与 DSH 原生 `llm-pi-ai` Provider 自动同步。
- [`packages/sci-plot/`](./packages/sci-plot/) (`@sci-workbench/dsh-sci-plot`)：内置 Nature / Science / Cell / ACS / IEEE 五套期刊样式，支持 `bar` / `scatter` / `line` / `box` / `volcano` / `heatmap`，输出矢量 `.svg`、可复现 `.py` 脚本与 `.provenance.json` SHA-256 溯源清单。

## 659 个开源科研插件（全部采用原名，含 53 个 Tier A 真实可执行引擎）

- [`inventory/`](./inventory/)：全局科研工具总表（704 项：659 开源 / 24 闭源 / 21 仅论文方案）。
- [`packages/<plugin>/`](./packages/)：659 个原名插件包（如 `biopython`、`scanpy`、`rdkit`、`openmm`、`lammps`、`pymatgen`、`mace`、`gnina`、`quantum-espresso`、`esm3`、`scipy`、`astropy` 等），其中 **53 个 Tier A 插件** 内置确定性解析/计算引擎或可复现 Python/CLI 编排并附带 SHA-256 溯源，详见 [分级路线图](./docs/tier-roadmap.md)。
- [`market/index.json`](./market/index.json)：符合 DSH `format: 1` 规范的科研插件市场索引（4 个核心包 + 659 个科研插件）；支持通过 [`scripts/pack-plugins.mjs`](./scripts/pack-plugins.mjs) 一键打包为轻量 `.tgz`（全量 663 包约 `6.57 MB`）。

## 快速启动

### 方式一：零命令行双击启动（推荐，macOS / Windows）
- **macOS**：直接双击 [`Start-SciWorkbench.command`](./Start-SciWorkbench.command)（首次如提示安全限制，右键选择“打开”即可）。
- **Windows**：直接双击 [`Start-SciWorkbench.bat`](./Start-SciWorkbench.bat)（无需安装 Git Bash 或 WSL）。

启动器会自动检测 Node.js（>= 20，缺失时自动引导前往 `nodejs.org`）、隔离配置目录至 `~/.dsh-sci-workbench`、自动避开被占用的端口，并在服务就绪后自动打开浏览器进入工作台。

### 方式二：终端命令启动

```bash
# 仅校验安装与 Cordis 配置树（默认隔离在 ~/.dsh-sci-workbench）
./workbench/scripts/start-workbench.sh --check

# 启动科研工作台（默认端口 3089）
./workbench/scripts/start-workbench.sh

# 自定义端口（市场索引 URL 会自动联动到 3090）
PORT=3090 ./workbench/scripts/start-workbench.sh

# 本地轻量 `.tgz` 模式（打包或解压 Release 约 6.6 MB 轻包至 workbench/dist/tarballs/，免整仓克隆秒装插件）
node workbench/scripts/pack-plugins.mjs
SCI_WORKBENCH_MARKET_MODE=tarball ./workbench/scripts/start-workbench.sh
```

脚本会**主动忽略外层环境变量中的 `DSH_HOME`**，防止在 DSH 会话内执行时误污染桌面版 `~/.dsh`。如需自定义隔离目录，请显式设置 `SCI_WORKBENCH_DSH_HOME`。

## 测试与 CI

```bash
bash -n workbench/scripts/start-workbench.sh
VERIFY_MARKET_COMMITS=1 node --test workbench/tests/*.test.mjs
```

GitHub Actions 工作流见 [`../.github/workflows/sci-workbench-ci.yml`](../.github/workflows/sci-workbench-ci.yml)。

## 延伸文档

- [Tier A/B/C 分级路线图（53 项已实现）](./docs/tier-roadmap.md)
- [子领域代表性覆盖矩阵（10 个一级学科 / 53 个 Tier A）](./docs/tier-coverage.md)
- [开源插件贡献指南与一键脚手架](./docs/contributing-plugins.md)
- [架构说明](./docs/architecture.md)
- [部署与环境变量](./docs/deployment.md)
- [插件开发与分级规范](./docs/plugin-development.md)
