## Summary / 改动说明

<!-- 简述本 PR 解决的问题或新增的能力；若关联 Issue 请写 Fixes #N 或 Refs #N。 -->

## Type of Change / 改动类型

- [ ] New Tier A scientific plugin / 新增 Tier A 真实可执行科研插件
- [ ] Plugin fix or enhancement / 现有插件修复或增强
- [ ] Workbench core (`sci-brand`, `sci-plot`, `sci-cost-guard`, `sci-workbench-profile`) / 核心工作台能力
- [ ] Tests, evals, scripts, or docs / 测试、评测、脚本或文档

## SciWorkbench Checklist / 提交前必查

- [ ] All code changes stay under `workbench/` (no edits to upstream `packages/*` or root `.gitignore`). / 仅改动 `workbench/`，未修改上游 `packages/*` 与根目录 `.gitignore`。
- [ ] Plugin source files live under `src/` (never `lib/`, which is ignored by upstream `.gitignore`). / 插件源码置于 `src/`（严禁建 `lib/`）。
- [ ] Compliance & license verified (`commercial-safe` vs `academic-byod`; no bundled non-commercial weights/datasets). / 已核验开源协议与合规分级（不打包非商用权重或受限数据）。
- [ ] Security guardrails checked (no `shell: true`, path/symlink confinement, SSRF host guard where applicable). / 已核验安全约束（无 `shell: true`、路径防逃逸与 SSRF 校验）。
- [ ] Local checks pass / 本地验证已通过：
  - `node --test workbench/tests/*.test.mjs`
  - `./workbench/scripts/start-workbench.sh --check`

## Verification / 验证结果

<!-- 贴出关键测试输出或效果说明（如新增单测条数、示例产物校验等）。 -->
