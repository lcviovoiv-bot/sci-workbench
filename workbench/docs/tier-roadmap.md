# AI4S 插件分级路线图（Tier A / Tier B / Tier C）

本文档将 `workbench/inventory/ai4s-projects.json` 中的 704 项 AI4S 项目按可交付能力分为三级，明确首批 20 个真实可执行科研工具（Tier A）的改造范围与验收标准。

## 分级定义

- **Tier A（真实可执行，首批 20 项）**：替换通用同构模板，提供领域专属参数 Schema、输入文件校验、真实本地 Python/CLI 或远程服务编排、结构化输出与合成数据端到端测试。
- **Tier B（Catalog + BYOD 适配器，其余开源项目）**：保留目录索引、许可证与合规门禁、`plan` / `byod_fetch` / 受限命令与 SSRF 防护后的 `endpoint_url` 适配。
- **Tier C（仅目录，45 项：24 闭源 + 21 仅论文方案）**：仅保留在 `inventory/` 清单中供检索与对比，不生成可安装插件包。

## 首批 Tier A（Top 20 真实可执行清单）

所有 `packageSlug` 均与 `workbench/inventory/ai4s-projects.json` 一一对应：

| # | Package Slug | 领域 | 合规分级 | 状态 | 优先实现的能力 | 运行方式 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `ai4s-biopython` | 生信基础 | `commercial-safe` | **已实现** | FASTA 序列统计（GC%/N50）、翻译、反向互补、PDB 解析 | 内置确定性引擎 + SHA-256 产物 |
| 2 | `ai4s-scanpy` | 单细胞组学 | `commercial-safe` | **已实现** | 表达矩阵质控（`pct_counts_mt` 过滤）、log1p-CPM HVG 筛选、`.h5ad` 探查 | 内置矩阵引擎 / 本地 Python (`anndata`) |
| 3 | `ai4s-rdkit` | 化学信息学 | `commercial-safe` | **已实现** | SMILES 校验与分子描述符（MW/分子式/环数/HBD/HBA）、Lipinski 过滤、子结构筛选 | 本地 Python (`rdkit`) + 内置确定性回退 |
| 4 | `ai4s-boltz-2` | 结构与亲和力 | `commercial-safe` | **已实现** | Boltz-2 v1 YAML 复合物/亲和力规格生成、置信度与亲和力（IC50/ΔG）解析 | 内置确定性引擎 + CLI/远程端点 |
| 5 | `ai4s-chai-1` | 生物分子结构 | `commercial-safe` | **已实现** | 多模态类型化 FASTA（蛋白/配体/核酸/聚糖）与 `chai-lab` 编排、模型综合分与冲突排序 | 内置确定性引擎 + CLI/远程端点 |
| 6 | `ai4s-openfold3` | 生物分子结构 | `commercial-safe` | **已实现** | OpenFold3 `query.json` 生成与 PDB/JSON pLDDT/pTM/ipTM 质量提取 | 内置确定性引擎 + CLI/远程端点 |
| 7 | `ai4s-alphafold` | 蛋白质结构 | `commercial-safe` | **已实现** | AlphaFold2 单/多聚体 FASTA 与 CLI 编排、`ranking_debug.json` 自动排序分级 | 内置确定性引擎 + CLI/远程端点 |
| 8 | `ai4s-alphafold3` | 复合物结构 | `academic-byod` | **已实现** | 强制 `confirm_non_commercial` 后生成 AF3 JSON 输入并解析 `summary_confidences.json` | BYOD 门禁 + 内置规格/置信度解析 |
| 9 | `ai4s-colabfold` | 蛋白质结构 | `commercial-safe` | **已实现** | `colabfold_batch` 单/多聚体 FASTA 与 CLI 编排、pLDDT/pTM/ipTM/PAE 评分解析 | 内置确定性引擎 + CLI/远程端点 |
| 10 | `ai4s-esmfold` | 蛋白质结构 | `commercial-safe` | **已实现** | 单序列 CLI 编排、PDB pLDDT 自动归一解析与 SSRF 防护的 ESM Atlas API 折叠 | 内置引擎 + HTTPS API |
| 11 | `ai4s-proteinmpnn` | 蛋白质设计 | `commercial-safe` | **已实现** | 链锁定/固定位点 JSONL 与 CLI 规格生成、设计 FASTA 得分与序列恢复率排序 | 内置确定性引擎 + CLI/远程端点 |
| 12 | `ai4s-diffdock` | 分子对接 | `commercial-safe` | **已实现** | 蛋白-配体输入 CSV 编排与校准 Top-K 构象置信度排序解析 | 内置确定性引擎 + CLI/远程端点 |
| 13 | `ai4s-chemprop` | 分子性质预测 | `commercial-safe` | **已实现** | SMILES 批量推理 CSV/CLI 编排、预测结果统计与 ADMET 阈值筛选排序 | 内置确定性引擎 + CLI (`chemprop`) |
| 14 | `ai4s-deepchem` | 化学机器学习 | `commercial-safe` | **已实现** | 确定性哈希子结构指纹特征化与无泄漏骨架分组（Scaffold Split）划分 | 内置确定性引擎 + SHA-256 产物 |
| 15 | `ai4s-uni-mol` | 3D 分子建模 | `commercial-safe` | **已实现** | Uni-Mol 3D 推理配置编排与 XYZ 3D 构象几何/回转半径/原子碰撞检测 | 内置 3D 几何引擎 + CLI |
| 16 | `ai4s-cellpose` | 生物显微成像 | `commercial-safe` | **已实现** | Cellpose 分割参数与 CLI 校验、2D 实例掩模形态学定量（面积/周长/圆度/汇合度） | 内置形态学引擎 + CLI (`cellpose`) |
| 17 | `ai4s-scvi-tools` | 单细胞深度建模 | `commercial-safe` | **已实现** | SCVI/SCANVI/TOTALVI 配置与可复现 Python 脚本生成、ELBO 收敛与过拟合诊断 | 内置诊断引擎 + Python 代码生成 |
| 18 | `ai4s-cleanlab` | 数据质量质控 | `commercial-safe` | **已实现** | Confident Learning 疑似错误标签检测、数据集健康分与混淆对分析 | 内置确定性引擎 + SHA-256 产物 |
| 19 | `ai4s-protein-data-bank` | 结构数据库 | `commercial-safe` | **已实现** | 按 PDB ID 查询结构元信息、分辨率与配体摘要（只读 API + SSRF 防护） | HTTPS API |
| 20 | `ai4s-materials-project` | 材料数据库 | `commercial-safe` | **已实现** | 化学式计量与摩尔质量解析 + Materials Project Summary API（BYOD `MP_API_KEY`） | 内置公式解析 / HTTPS API |

## 单个 Tier A 插件验收门禁

1. 参数 Schema 符合 DSH JSON Schema 子集（通过 `ai4s-plugins.test.mjs` 校验）。
2. 至少 1 个合成数据端到端用例在无 GPU 的 CI 环境下通过（本地轻量工具直接运行；重型 GPU 模型验证输入构建 + Mock 端点 + 输出解析）。
3. 任何 `academic-byod` 工具在 `run` / `byod_fetch` 前强制合规门禁且 fail-closed。
4. 所有输出文件附带 SHA-256 校验值，可直接衔接 `sci-plot` 绘图与报告生成。
