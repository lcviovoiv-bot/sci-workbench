# 子领域代表性项目覆盖矩阵（2026-12-31）

> 依据 `workbench/inventory/ai4s-projects.json` 704 项目录与 `workbench/packages/*/src/tier-a.js` 自动统计。
> 当前 **80 个 Tier A 可执行项目**，覆盖 **全部 10 个一级学科**；按 `(discipline, subDiscipline)` 口径覆盖 56 / 105 个小领域。

## 一级学科覆盖

| Discipline | Tier A | Inventory | Coverage |
| --- | ---: | ---: | ---: |
| benchmarks-data | 5 | 20 | 25.0% |
| bioinformatics | 25 | 235 | 10.6% |
| chemistry | 7 | 26 | 26.9% |
| earth-climate | 3 | 42 | 7.1% |
| general-science | 10 | 79 | 12.7% |
| literature-knowledge | 4 | 46 | 8.7% |
| materials | 5 | 25 | 20.0% |
| physics-astronomy | 2 | 23 | 8.7% |
| scientific-agents | 5 | 113 | 4.4% |
| sciml-compute | 14 | 95 | 14.7% |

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

## Batch 13（智能体、交互式研究与科学计算代表）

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

## Batch 14（领域知识、基准与科研合成代表）

| 小领域 | 项目 | 已实现的确定性能力 |
| --- | --- | --- |
| sciml-compute / 特定领域模型 | `biogpt` | 生物医学缩写—全称抽取、出现频次统计与 CSV 导出 |
| general-science / 自动代码生成 | `paper2code` | 论文标题、代码块、表格、仓库链接与可复现蓝图提取 |
| general-science / 研究工作台和插件 | `scientific-agent-skills` | 技能注册表审计：重复名、缺失描述、分类与标签过滤 |
| sciml-compute / 科学机器学习框架 | `modelingtoolkit-jl` | Lotka-Volterra RK4 积分、守恒量 H 漂移监测 |
| benchmarks-data / 物理学 | `particle-data-group` | 粒子四动量求和、不变量质量与 m² 误差 |
| literature-knowledge / 知识图谱构建 | `itext2kg` | 文本实体共现图、节点/边与权重 |
| general-science / 社会科学研究与模拟 | `edsl` | 问卷交叉表、加权、占比与边际分布 |
| earth-climate / 地球物理学与地震学 | `seisbench` | P/S 震相拾取 MAE/RMSE/bias 与容差命中率（含 GPL 许可门禁） |
| chemistry / 化学合成 | `aizynthfinder` | 逆合成反应网络 AND-OR 最低成本路线规划 |

## Batch 15（科研工作台、数据与工程落地）

| 小领域 | 项目 | 已实现的确定性能力 |
| --- | --- | --- |
| general-science / 文献管理插件 | `better-bibtex-for-zotero` | 引文键生成（作者-年份-题名）、冲突后缀与 CSV |
| general-science / 图表到代码和再现性 | `structeval` | SVG 结构直方图、宽高比/文本相似度 0-100 评分 |
| chemistry / 实验室自动化与机器人 | `pylabrobot` | 移液协议模拟、最小体积校验与体积守恒 |
| chemistry / 化学 LLM | `chemmcp` | 递归化学式解析、原子计数、摩尔质量 |
| scientific-agents / 学术评审与评估 | `agentreview` | 论文审稿均分、标准差与阈值判定 |
| scientific-agents / 端到端科研工作台 | `runcell-science` | artifact 清单 diff、SHA-256 与脏工作树 |
| sciml-compute / 机械、航空航天和工业工程 | `agentfem` | 1D 杆 FEM 组装、有限元求解与解析解误差 |
| sciml-compute / 机器学习 | `jax` | 梯度下降线性回归、MSE/收敛与 JAX 脚本 |
| chemistry / 实验室自动化与机器人 | `baybe` | 拉丁超立方实验设计、种子与边界 |

## 下一批优先方向（尚未有 Tier A 代表的小领域）

- `scientific-agents / 商业化科研 Agent 平台`（5 项，均为闭源目录，无法生成开源插件）
- `scientific-agents / 领域、平台与工程专项项目`（3 项）：`claude-science-for-windows`、`motif`、`open-engineer`
- 其余 1–2 项小领域（共 49 项）：按“科研价值 × 可确定性实现”优先级逐批选择

选择原则：每次按“尚未有 Tier A 的小领域 + 领域规模 + 实际可采用”的三元组挑选一个旗舰项目代表；重型模型以**规格描述 + 输出解析 + 可复现脚本**的 Tier A 路径实现，确保无 GPU 也能跑确定性单测。
