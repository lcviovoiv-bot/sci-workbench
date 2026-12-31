# SciWorkbench 架构说明

SciWorkbench 以 **零侵入上游 `packages/*`** 为核心边界，所有扩展均位于 `workbench/` 目录下，锚定上游 `dsh-v0.4.0-alpha.1`（`e018ed8b99`）。

## 模块分层

1. **宿主与配置层（`sci-workbench-profile`）**
   - 注册 `webserver/request` 路由，在 `/sci-market/index.json` 与 `/sci-market/icons/*.svg` 直接托管本地市场索引与图标（含 `nosniff` 与 SVG `script-src 'none'` CSP）。
   - 注入 `plugin-market` 与 `ui-plugin-market`，市场索引 URL 通过 `SCI_WORKBENCH_MARKET_INDEX_URL` 或 `SCI_WORKBENCH_PORT` / `PORT` 动态计算，不再硬编码 `3089`。
   - 提供默认 `science` 智能体预设，约束科研分析先验检查、绘图溯源与预算查询习惯。

2. **客户端品牌层（`sci-brand`）**
   - 负责侧边栏、首屏标题及 `document.title` 替换。

3. **安全与预算层（`sci-cost-guard`）**
   - 挂载 `agent/pre-step`、`tools/pre-execute`、`session/event` 钩子，默认单轮步数 12、工具调用 25、会话 Token 120000 熔断。
   - 暴露只读工具 `sci_budget_status`。
   - 注：当前为本地估算熔断，尚未接入真实计费网关/号池。

4. **科研绘图层（`sci-plot`）**
   - 支持 Nature / Science / Cell / ACS / IEEE 五套期刊预设与 `bar` / `scatter` / `line` / `box` / `volcano` / `heatmap` 六类图。
   - 每次生成均输出矢量 `.svg`、可复现 Python 脚本 `.py` 与包含输入/输出 SHA-256 的 `.provenance.json`。

5. **AI4S 插件目录层（`packages/<plugin>`）**
   - 由 `scripts/generate-plugins.mjs` 从 `inventory/` 批量生成 659 个同构插件包。
   - 已按 **53 个 Tier A（真实可执行）/ 606 个 Tier B（Catalog + BYOD 适配器）/ 45 个 Tier C（仅目录：24 闭源 + 21 仅论文方案）** 分层；未实现专属引擎的插件保留 Catalog + BYOD 能力，Tier A 清单与验收门禁见 [`tier-roadmap.md`](./tier-roadmap.md)。

## 运行隔离红线

`workbench/scripts/start-workbench.sh` 强制将 `DSH_HOME` 隔离到 `$HOME/.dsh-sci-workbench`（仅接受 `SCI_WORKBENCH_DSH_HOME` 覆盖），并拒绝直接指向桌面版 `$HOME/.dsh`（除非显式设置 `SCI_WORKBENCH_ALLOW_DESKTOP_HOME=1`）。
