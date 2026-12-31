# 子领域代表性项目覆盖矩阵（2026-12-31）

> 依据 `workbench/inventory/ai4s-projects.json` 704 项目录与 `workbench/packages/*/src/tier-a.js` 自动统计。
> 当前 **53 个 Tier A 可执行项目**，覆盖 **全部 10 个一级学科**；按 `(discipline, subDiscipline)` 口径覆盖 30 / 105 个小领域。

## 一级学科覆盖

| Discipline | Tier A | Inventory | Coverage |
| --- | ---: | ---: | ---: |
| benchmarks-data | 4 | 20 | 20.0% |
| bioinformatics | 24 | 235 | 10.2% |
| chemistry | 3 | 26 | 11.5% |
| earth-climate | 2 | 42 | 4.8% |
| general-science | 3 | 79 | 3.8% |
| literature-knowledge | 2 | 46 | 4.3% |
| materials | 5 | 25 | 20.0% |
| physics-astronomy | 1 | 23 | 4.3% |
| scientific-agents | 1 | 113 | 0.9% |
| sciml-compute | 8 | 95 | 8.4% |

## 本轮新增（跨领域代表性项目，Batch 12）

| 小领域 | 项目 | 已实现的确定性能力 |
| --- | --- | --- |
| earth-climate / 气候建模 | `anemoi` | 预报 RMSE / MAE / bias / Pearson correlation + NumPy 验证脚本 |
| earth-climate / 遥感与地理空间人工智能 | `torchgeo` | WGS84 BoundingBox 与面积估算 + NDVI / 植被分类 |
| sciml-compute / 物理信息神经网络 | `deepxde` | 1D Poisson 有限差分基准对照 + DeepXDE 脚本生成 |
| sciml-compute / 神经算子和模型发现 | `phiflow` | 1D 周期迎风对流体积守恒 + 质心漂移 |
| literature-knowledge / 高性能文档处理 | `docling` | Markdown 大纲、表格、代码块、DOI 引用结构化恢复 |
| general-science / 数据分析与可视化 | `autoviz` | CSV 类型分析、缺失、IQR 离群与 Pearson 相关性 |
| bioinformatics / 计算病理学与数字病理学 | `prov-gigapath` | 全图 tile 肿瘤占比、阳性率、tissue 加权汇总 |
| bioinformatics / 农业人工智能 | `plantcv` | RGB 像素 ExG / ExG-normalized 植被分割与覆盖率 |
| scientific-agents / 领域科研智能体 | `biomni` | 差异表达表 log2FC / p 值筛选与候选基因排序 |

## 下一批优先方向（尚未有 Tier A 代表的小领域，按目录规模）

- `scientific-agents / 自主研究系统`（52 项）：`ai-researcher`、`agent-laboratory` 等
- `general-science / 交互式研究环境`（26 项）：`jupyter-ai` 等
- `physics-astronomy / 物理机器学习`（14 项）：`equiformer` 等
- `sciml-compute / 一般科学模型`（14 项）：`chronos` 等
- `scientific-agents / 评估与基准测试`（13 项）：`mle-bench`、`paperbench` 等
- `sciml-compute / 特定领域模型`（8 项）：`biogpt`、`bionemo-framework` 等
- `bioinformatics / 生态建模`（7 项）：`birdnet-analyzer`、`deepforest` 等
- `general-science / 科学写作与协作`（7 项）：`scholarcopilot` 等
- `literature-knowledge / 幻灯片和演示文稿生成`（7 项）：`pptagent` 等
- `sciml-compute / 神经微分方程`（5 项）：`torchdiffeq` 等

选择原则：每次按“尚未有 Tier A 的小领域 + 领域规模 + 实际可采用”的三元组挑选一个旗舰项目代表；重型模型以**规格描述 + 输出解析 + 可复现脚本**的 Tier A 路径实现，确保无 GPU 也能跑确定性单测。
