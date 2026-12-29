# SciWorkbench 开源插件贡献指南

欢迎高校课题组、研究生与科研开发者把日常实验分析脚本（Python / R / Node）封装成标准 DSH 0.4.x Tier A 科研插件并提交 PR。

## 命名与边界规范

1. **采用工具原名**：包目录为 `workbench/packages/<slug>/`，npm 包名为 `@sci-workbench/dsh-<slug>`，工具名为 `<slug>_info` / `<slug>_run`（**严禁添加 `ai4s-` 前缀**）。
2. **零修改上游代码**：所有改动必须位于 `workbench/` 目录下，不要修改仓库根目录 `packages/*` 或根 `README.md`。
3. **优雅回退与可复现**：插件应优先使用 `probeRuntimeEnvironment` 探测本地 Python / R 与科学包；当用户机器未安装对应环境时，不得直接报错崩溃，而应回退到确定性计算或给出清晰的安装命令并导出可复现脚本与 SHA-256 溯源清单。

## 一键生成插件骨架（30 秒）

```bash
node workbench/scripts/new-tier-a-plugin.mjs \
  --slug flow-gating \
  --name "FlowGating" \
  --discipline biology \
  --runtime python \
  --package fcsparser \
  --license MIT \
  --task analyze_fcs
```

生成器会自动创建：
- `workbench/packages/<slug>/package.json`
- `workbench/packages/<slug>/index.js`（DSH `apply(ctx)` 标准工具注册）
- `workbench/packages/<slug>/src/schema.js`（参数 Schema）
- `workbench/packages/<slug>/src/adapter.js`（`plan` / `run` 入口）
- `workbench/packages/<slug>/src/tier-a.js`（内置 Python/R 探测、优雅回退与 SHA-256 产物输出）
- `workbench/tests/plugin-<slug>.test.mjs`（开箱即跑的单元测试）

## 完善逻辑与本地验证

1. 编辑 `workbench/packages/<slug>/src/tier-a.js`，填入你的核心计算或 Python/R 脚本生成逻辑。
2. 运行单项测试与全量回归：
   ```bash
   node --test workbench/tests/plugin-<slug>.test.mjs
   VERIFY_MARKET_COMMITS=1 node --test workbench/tests/*.test.mjs
   ```
3. 提交 PR 时请在描述中附上：适用学科、输入数据格式、单测通过截图或日志，以及开源协议（MIT / BSD / Apache-2.0 等）。
