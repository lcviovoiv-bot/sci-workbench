# 子领域代表性项目覆盖矩阵（2026-12-31）

> 依据 `workbench/inventory/ai4s-projects.json` 704 项目录与 `workbench/packages/*/src/tier-a.js` 自动统计。
> 当前 **62 个 Tier A 可执行项目**，覆盖 **全部 10 个一级学科**；按 `(discipline, subDiscipline)` 口径覆盖 39 / 105 个小领域。

## 一级学科覆盖

| Discipline | Tier A | Inventory | Coverage |
| --- | ---: | ---: | ---: |
| benchmarks-data | 4 | 20 | 20.0% |
| bioinformatics | 25 | 235 | 10.6% |
| chemistry | 3 | 26 | 11.5% |
| earth-climate | 2 | 42 | 4.8% |
| general-science | 5 | 79 | 6.3% |
| literature-knowledge | 3 | 46 | 6.5% |
| materials | 5 | 25 | 20.0% |
| physics-astronomy | 2 | 23 | 8.7% |
| scientific-agents | 3 | 113 | 2.7% |
| sciml-compute | 10 | 95 | 10.5% |

## Batch 12（跨领域代表性项目）

| 小领域 | 项目 | 已实现的确定性能力 |
| --- | --- | --- |
| earth-climate / 气候建模 | `anemoi` | 预报 RMSE / MAE / bias / Pearson correlation + NumPy 验证脚本 |
| earth-climate / 遥感与地理空间人工智能 | `torchgeo` | WGS84 BoundingBox 与面积估算 + NDVI / 植被分类 |
| sciml-compute / 物理信息神经网络 | `deepxde` | 1D Poisson 有限差分基准对照 + DeepXDE 脚本生成 |
| sciml-compute / 神经算子和模型发现 | `phiflow` | 1D 周期迎风对流体积守恒 + 质心漂移 |
| literature-knowledge / 高性能文档处理 | `docling` | Markdown 大纲、表格、代码块、DOI 引用结构化恢复 |
| general-science / 数据分析与可视化 | `autoviz` | CSV 类型分析、缺失、IQR 离群与 Pearson 相关性 |
| bioinformatics / 计算病理学与数字病理学 | `prov-gigapath` | 全图 tile 肿瘤占比、阳性率、tissue 加权汇总 |
| bioinformatics / 农业人工智能 | `plantcv` | RGB 像素 ExG / 归一化 ExG 植被分割与覆盖率 |
| scientific-agents / 领域科研智能体 | `biomni` | 差异表达表 log2FC / p 值筛选与候选基因排序 |

## Batch 13（智能体、交互式研究与科学计算代表性项目）

| 小领域 | 项目 | 已实现的确定性能力 |
| --- | --- | --- |
| scientific-agents / 自主研究系统 | `ai-researcher` | 研究任务 DAG 校验、执行顺序、关键路径与总时长 |
| general-science / 交互式研究环境 | `jupyter-ai` | .ipynb 单元格分类、已执行单元、导入模块与输出统计 |
| physics-astronomy / 物理机器学习 | `deepqmc` | 氢原子在 exp(-αr) 试探波函数下的变分能量与精确基态基线 |
| sciml-compute / 一般科学模型 | `chronos` | 时间序列 holdout 朴素 MAE 基线、Chronos 可复现脚本生成 |
| scientific-agents / 评估与基准测试 | `mle-bench` | 竞赛提交评分：accuracy、F1、RMSE、MAE、R² |
| bioinformatics / 生态建模 | `birdnet-analyzer` | 置信度阈值筛选、按物种活跃时长统计与物种名录 |
| general-science / 科学写作与协作 | `scholarcopilot` | CSV → BibTeX 导出、重复键与非法记录 |
| literature-knowledge / 幻灯片和演示文稿生成 | `pptagent` | Markdown 大纲 → 幻灯片/要点提纲与结构预览 |
| sciml-compute / 神经微分方程 | `torchdiffeq` | RK4 线性 ODE 求解、解析解误差与收敛报告 |

## 下一批优先方向（尚未有 Tier A 代表的小领域，按目录规模）

- `sciml-compute / 特定领域模型`（8 项）：`biogpt`、`bionemo-framework` 等
- `general-science / 自动代码生成`（6 项）：`paper2code`、`celsus` 等
- `general-science / 研究工作台和插件`（6 项）：`scientific-agent-skills`、`bioskills` 等
- `sciml-compute / 科学机器学习框架`（6 项）：`flux-jl`、`modelingtoolkit-jl` 等
- `benchmarks-data / 物理学`（5 项）：`particle-data-group`、`the-well` 等
- `literature-knowledge / 知识图谱构建`（5 项）：`itext2kg`、`graphgen` 等
- `scientific-agents / 商业化科研 Agent 平台`（5 项）
- `general-science / 社会科学研究与模拟`（4 项）：`edsl`、`agentsociety` 等
- `general-science / 文献管理插件`（4 项）：`better-bibtex-for-zotero` 等
- `general-science / 图表到代码和再现性`（4 项）：`chartcoder` 等
- `chemistry / 化学合成`（3 项）：`aizynthfinder`、`synthemol` 等
- `earth-climate / 地球物理学与地震学`（3 项）：`seisbench`、`phasenet` 等

选择原则：每次按“尚未有 Tier A 的小领域 + 领域规模 + 实际可采用”的三元组挑选一个旗舰项目代表；重型模型以**规格描述 + 输出解析 + 可复现脚本**的 Tier A 路径实现，确保无 GPU 也能跑确定性单测。
