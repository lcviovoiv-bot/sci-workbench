# 插件开发与分级规范

## 分级策略

| 等级 | 定位 | 要求 |
| --- | --- | --- |
| **Tier A** | 真实可执行科研工具（目标首批 Top 20–30） | 专属参数 schema、输入校验、真实命令/端点编排、结果渲染与合成数据集成测试 |
| **Tier B** | BYOD 配置模板 | 明确依赖与部署步骤、合规确认前置、SSR/路径安全门禁 |
| **Tier C** | 仅目录 / 论文方案 | 仅展示元信息与来源链接，不提供伪执行入口 |

## 合规门禁

- `commercial-safe`（当前 506 项）：需保留开源许可证与上游署名。
- `academic-byod`（当前 153 项，含全部 89 个 `Unspecified`）：必须在执行 `byod_fetch` / `git clone` 前强制校验显式非商业确认（`confirm_non_commercial` / `acknowledge_license`）。
- 所有远程调用参数 `endpoint_url` 与本地写入参数 `output_dir` 必须经过白名单/路径逃逸与符号链接检查。

## 目录结构（标准 DSH Bundle）

```text
workbench/packages/<pkg-name>/
  package.json        # license: MIT, type: module, dsh.bundle.patch
  cordis.patch.yml    # 最小化 Cordis 补丁
  icon.svg            # 无脚本 SVG 图标
  locale/zh.json      # 中文 meta.title / meta.description
  locale/en.json      # 英文 meta.title / meta.description
  index.js            # 插件入口
```

## 提交前验证

```bash
node --test workbench/tests/*.test.mjs
./workbench/scripts/start-workbench.sh --check
```
