# SciWorkbench — 面向高校与科研人员的开源 AI4S 智能工作台

[English](README.md) | 中文

**SciWorkbench** 是基于 [DeepSeek Harness（`dsh` v0.4.0-alpha.1，MIT 协议）](https://github.com/deepseek-ai/deepseek-harness) 二次开发的纯开源科研工作台，所有扩展均隔离在 [`workbench/`](workbench/) 目录下，不改动上游 `packages/*` 源码。

### 核心特性
- **零命令行开箱启动**：macOS 双击 [`workbench/Start-SciWorkbench.command`](workbench/Start-SciWorkbench.command)，Windows 双击 [`workbench/Start-SciWorkbench.bat`](workbench/Start-SciWorkbench.bat)，或运行 `./workbench/scripts/start-workbench.sh`（默认隔离在 `~/.dsh-sci-workbench`，不污染桌面版 `~/.dsh`）。
- **62 个 Tier A 真实可执行科研插件 + 659 个 AI4S 开源生态**：覆盖生信、结构生物、化学信息、材料计算、物理天文、气象、文献综述与统计分析，严格区分 `commercial-safe` 与 `academic-byod` 合规门禁，全链路输出 SHA-256 校验值。
- **开箱科研工具集**：顶刊绘图（Nature / Science / Cell / ACS / IEEE 矢量 SVG + 可复现 Python）、1H NMR 核验、Kaplan-Meier 生存分析、气候 xarray 趋势分析、课题组毕业交接归档、首屏 4 大示例模板与算力防失控熔断。
- **轻量 `.tgz` 秒装分发**：通过 `workbench/scripts/pack-plugins.mjs` 与 `sci-v*` Release，663 个插件全量仅 ~6.6 MB。

### 快速开始
```bash
# 校验隔离配置与依赖
./workbench/scripts/start-workbench.sh --check

# 启动 Web 工作台（默认 http://127.0.0.1:3089）
./workbench/scripts/start-workbench.sh

# 运行全量单元测试与 12 项跨学科评测
VERIFY_MARKET_COMMITS=1 node --test workbench/tests/*.test.mjs
node workbench/eval/run-eval.mjs --mock
```

### 如何贡献 / 提交 PR
欢迎高校师生与开源开发者提交 PR（新增 Tier A 科研插件、修复 Bug、补充评测用例或文档）！

1. **Fork** 本仓库并从 `main` 拉出新分支（如 `git checkout -b feat/my-plugin`）。
2. 所有改动保持在 `workbench/` 目录下（不要改动上游 `packages/*` 与根目录 `.gitignore`）；插件源码必须放在 `src/`（**不要建 `lib/`**）。
3. 新增或升级插件请遵循 [`workbench/docs/plugin-development.md`](workbench/docs/plugin-development.md)（标注 `commercial-safe` / `academic-byod` 合规分级、无 `shell: true` 安全调用、附带合成数据单测）。
4. 提 PR（目标分支选 `main`）前在本地跑通校验：
   ```bash
   node --test workbench/tests/*.test.mjs
   ./workbench/scripts/start-workbench.sh --check
   ```

更多说明见 [`workbench/README.md`](workbench/README.md)、[`workbench/docs/tier-roadmap.md`](workbench/docs/tier-roadmap.md) 与 [`workbench/docs/architecture.md`](workbench/docs/architecture.md)。

---

# DeepSeek Harness（上游底座）

[English](README.md) | 中文

DeepSeek Harness（`dsh`）是由 [DeepSeek AI](https://deepseek.com) 开发的开源 agent harness（智能体框架）。

它构建于**一切皆插件**的架构之上，由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)。

文档：[https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## 开发者预览

DeepSeek Harness 处于 _开发者预览_ 阶段，正在快速迭代。**未来将出现破坏兼容性的变更。**

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

## 运行

### 通过 `npm` 运行

安装 `Node.js`，然后运行：

```sh
npx @deepseek-ai/dsh web
```

该命令默认会在 `http://127.0.0.1:3080` 启动 Web UI，本机启动时还会用默认浏览器打开页面。通过 SSH 启动时只打印宿主机 URL，因为本地转发地址由 SSH 客户端或编辑器持有。传入 `--no-open` 可仅运行服务器而不打开浏览器。详见 [Web UI 指南](docs/user/guide/index.zh.md)。

<a id="run-from-source"></a>

### 从源码运行

如需从仓库源码运行：

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` 会准备仓库产物。`pnpm dsh web` 会直接使用这些已构建产物，不会重新构建。

## 社区与支持

- 通过 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions) 提交反馈或 bug 报告。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。
- 欢迎加入 DeepSeek Harness 企微群！扫描下方二维码填写入群问卷，小助手会定期发送入群邀请。

<table>
  <thead>
    <tr>
      <th align="center">入群问卷</th>
      <th align="center">微信公众号</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><a href="https://trtgsjkv6r.feishu.cn/share/base/form/shrcnIt5twSVdLGD52KJBckGCgg"><img src="https://cdn.deepseek.com/harness/readme/community-wecom-survey.png" alt="DeepSeek Harness 入群问卷二维码" width="180" height="180"></a></td>
      <td align="center"><img src="https://cdn.deepseek.com/harness/readme/community-wechat-official-account.png" alt="DeepSeek Harness 团队微信公众号二维码" width="180" height="180"></td>
    </tr>
  </tbody>
</table>

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 引用

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
