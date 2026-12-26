# SciWorkbench MVP（基于 DeepSeek Harness `dsh v0.4.0-alpha.1`）

本目录位于独立开发分支 `feat/sci-workbench-mvp`，**不修改任何上游 `packages/*` 文件**，以标准 DSH 组合包（Bundle）形式实现高校科研工作台首批核心能力：

- [`packages/sci-brand/`](./packages/sci-brand/) (`@sci-workbench/dsh-brand`)：替换侧边栏品牌徽标与文字、首屏科学徽章与标题（`科研智能工作台`）、页面标题。
- [`packages/sci-workbench-profile/`](./packages/sci-workbench-profile/) (`@sci-workbench/dsh-sci-profile`)：默认 `science` 科研智能体预设、启用「发现」插件市场标签页，并在 `/sci-market/*` 直接提供本地科研插件索引与图标。
- [`packages/sci-cost-guard/`](./packages/sci-cost-guard/) (`@sci-workbench/dsh-cost-guard`)：单轮推理步数、工具调用次数与会话 Token/点数熔断守卫 + 只读 `sci_budget_status` 查询工具。
- [`packages/sci-plot/`](./packages/sci-plot/) (`@sci-workbench/dsh-sci-plot`)：内置 Nature / Science / Cell / ACS / IEEE 五套期刊样式，支持 `bar` / `scatter` / `line` / `box` / `volcano` / `heatmap`，输出矢量 `.svg`、可复现 `.py` 脚本与 `.provenance.json` SHA-256 溯源清单。
- [`market/index.json`](./market/index.json)：符合 DSH `format: 1` 规范的自定义科研插件市场索引。
- [`fixtures/sample-expression.csv`](./fixtures/sample-expression.csv)：示例实验数据集。
- [`tests/sci-workbench.test.mjs`](./tests/sci-workbench.test.mjs)：基于 `node --test` 的自动化单元测试。

## 快速启动

```bash
# 仅校验安装与 Cordis 配置树
./workbench/scripts/start-workbench.sh --check

# 启动科研工作台（默认隔离在 ~/.dsh-sci-workbench，端口 3089）
./workbench/scripts/start-workbench.sh
```
