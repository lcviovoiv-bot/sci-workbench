# AI4S 插件分级路线图（Tier A / Tier B / Tier C）

本文档将 `workbench/inventory/ai4s-projects.json` 中的 704 项 AI4S 项目按可交付能力分为三级，当前已完成 **80 个真实可执行科研工具（Tier A）** 的领域化引擎改造与端到端单测覆盖，全部 659 个开源插件均采用原项目命名（无 `ai4s-` 前缀）。

## 分级定义

- **Tier A（真实可执行，已完成 80 项）**：替换通用同构模板，提供领域专属参数 Schema、输入文件校验、真实本地 Python/CLI 或远程服务编排、结构化输出与合成数据端到端测试。
- **Tier B（Catalog + BYOD 适配器，其余开源项目）**：保留目录索引、许可证与合规门禁、`plan` / `byod_fetch` / 受限命令与 SSRF 防护后的 `endpoint_url` 适配。
- **Tier C（仅目录，45 项：24 闭源 + 21 仅论文方案）**：仅保留在 `inventory/` 清单中供检索与对比，不生成可安装插件包。

## 已实现 Tier A 清单（80 项真实可执行）

所有 `packageSlug` 均与 `workbench/inventory/ai4s-projects.json` 一一对应：

| # | Package Slug | 领域 | 合规分级 | 状态 | 优先实现的能力 | 运行方式 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `biopython` | 生信基础 | `commercial-safe` | **已实现** | FASTA 序列统计（GC%/N50）、翻译、反向互补、PDB 解析 | 内置确定性引擎 + SHA-256 产物 |
| 2 | `scanpy` | 单细胞组学 | `commercial-safe` | **已实现** | 表达矩阵质控（`pct_counts_mt` 过滤）、log1p-CPM HVG 筛选、`.h5ad` 探查 | 内置矩阵引擎 / 本地 Python (`anndata`) |
| 3 | `rdkit` | 化学信息学 | `commercial-safe` | **已实现** | SMILES 校验与分子描述符（MW/分子式/环数/HBD/HBA）、Lipinski 过滤、子结构筛选 | 本地 Python (`rdkit`) + 内置确定性回退 |
| 4 | `boltz-2` | 结构与亲和力 | `commercial-safe` | **已实现** | Boltz-2 v1 YAML 复合物/亲和力规格生成、置信度与亲和力（IC50/ΔG）解析 | 内置确定性引擎 + CLI/远程端点 |
| 5 | `chai-1` | 生物分子结构 | `commercial-safe` | **已实现** | 多模态类型化 FASTA（蛋白/配体/核酸/聚糖）与 `chai-lab` 编排、模型综合分与冲突排序 | 内置确定性引擎 + CLI/远程端点 |
| 6 | `openfold3` | 生物分子结构 | `commercial-safe` | **已实现** | OpenFold3 `query.json` 生成与 PDB/JSON pLDDT/pTM/ipTM 质量提取 | 内置确定性引擎 + CLI/远程端点 |
| 7 | `alphafold` | 蛋白质结构 | `commercial-safe` | **已实现** | AlphaFold2 单/多聚体 FASTA 与 CLI 编排、`ranking_debug.json` 自动排序分级 | 内置确定性引擎 + CLI/远程端点 |
| 8 | `alphafold3` | 复合物结构 | `academic-byod` | **已实现** | 强制 `confirm_non_commercial` 后生成 AF3 JSON 输入并解析 `summary_confidences.json` | BYOD 门禁 + 内置规格/置信度解析 |
| 9 | `colabfold` | 蛋白质结构 | `commercial-safe` | **已实现** | `colabfold_batch` 单/多聚体 FASTA 与 CLI 编排、pLDDT/pTM/ipTM/PAE 评分解析 | 内置确定性引擎 + CLI/远程端点 |
| 10 | `esmfold` | 蛋白质结构 | `commercial-safe` | **已实现** | 单序列 CLI 编排、PDB pLDDT 自动归一解析与 SSRF 防护的 ESM Atlas API 折叠 | 内置引擎 + HTTPS API |
| 11 | `proteinmpnn` | 蛋白质设计 | `commercial-safe` | **已实现** | 链锁定/固定位点 JSONL 与 CLI 规格生成、设计 FASTA 得分与序列恢复率排序 | 内置确定性引擎 + CLI/远程端点 |
| 12 | `diffdock` | 分子对接 | `commercial-safe` | **已实现** | 蛋白-配体输入 CSV 编排与校准 Top-K 构象置信度排序解析 | 内置确定性引擎 + CLI/远程端点 |
| 13 | `chemprop` | 分子性质预测 | `commercial-safe` | **已实现** | SMILES 批量推理 CSV/CLI 编排、预测结果统计与 ADMET 阈值筛选排序 | 内置确定性引擎 + CLI (`chemprop`) |
| 14 | `deepchem` | 化学机器学习 | `commercial-safe` | **已实现** | 确定性哈希子结构指纹特征化与无泄漏骨架分组（Scaffold Split）划分 | 内置确定性引擎 + SHA-256 产物 |
| 15 | `uni-mol` | 3D 分子建模 | `commercial-safe` | **已实现** | Uni-Mol 3D 推理配置编排与 XYZ 3D 构象几何/回转半径/原子碰撞检测 | 内置 3D 几何引擎 + CLI |
| 16 | `cellpose` | 生物显微成像 | `commercial-safe` | **已实现** | Cellpose 分割参数与 CLI 校验、2D 实例掩模形态学定量（面积/周长/圆度/汇合度） | 内置形态学引擎 + CLI (`cellpose`) |
| 17 | `scvi-tools` | 单细胞深度建模 | `commercial-safe` | **已实现** | SCVI/SCANVI/TOTALVI 配置与可复现 Python 脚本生成、ELBO 收敛与过拟合诊断 | 内置诊断引擎 + Python 代码生成 |
| 18 | `cleanlab` | 数据质量质控 | `commercial-safe` | **已实现** | Confident Learning 疑似错误标签检测、数据集健康分与混淆对分析 | 内置确定性引擎 + SHA-256 产物 |
| 19 | `protein-data-bank` | 结构数据库 | `commercial-safe` | **已实现** | 按 PDB ID 查询结构元信息、分辨率与配体摘要（只读 API + SSRF 防护） | HTTPS API |
| 20 | `materials-project` | 材料数据库 | `commercial-safe` | **已实现** | 化学式计量与摩尔质量解析 + Materials Project Summary API（BYOD `MP_API_KEY`） | 内置公式解析 / HTTPS API |
| 21 | `ase` | 材料建模 | `commercial-safe` | **已实现** | 可复现 ASE bulk + EMT + BFGS 结构弛豫脚本生成与 VASP POSCAR 晶格/密度解析 | 内置晶体学引擎 + Python 代码生成 |
| 22 | `pyscf` | 量子化学 | `commercial-safe` | **已实现** | RHF/UHF/RKS/UKS/MP2/CCSD 脚本生成与 SCF 能量（Ha/eV/kcal/mol）/HOMO-LUMO 能隙解析 | 内置解析引擎 + Python 代码生成 |
| 23 | `mdanalysis` | 分子轨迹分析 | `commercial-safe` | **已实现** | RMSD / $R_g$ 轨迹分析脚本生成与平衡平台均值/标准差/线性漂移收敛判定 | 内置统计引擎 + Python 代码生成 |
| 24 | `paperqa2` | 科研文献综述 | `commercial-safe` | **已实现** | `pqa` CLI 编排与去重文献证据矩阵导出（Markdown/CSV/JSON + DOI 覆盖率审计） | 内置文献引擎 + CLI |
| 25 | `openmm` | 分子动力学 | `commercial-safe` | **已实现** | 可复现 NVT/NPT OpenMM 脚本生成与 StateDataReporter CSV 能量漂移/温度稳定性诊断 | 内置诊断引擎 + Python 代码生成 |
| 26 | `lammps` | 材料分子动力学 | `academic-byod` | **已实现** | 强制 `acknowledge_license` 后生成 LAMMPS 输入脚本（含 MACE/DeepMD）与 `log.lammps` 热力学解析 | BYOD 门禁 + 内置解析引擎 |
| 27 | `celltypist` | 单细胞注释 | `commercial-safe` | **已实现** | CellTypist 标准化+注释脚本生成与细胞类型占比、置信度、多数投票一致率及 Shannon 指数汇总 | 内置统计引擎 + Python 代码生成 |
| 28 | `semantic-scholar` | 学术文献检索 | `commercial-safe` | **已实现** | Semantic Scholar Graph API 论文检索（主域名白名单）与离线引文 h-index/引文速率/BibTeX 导出 | HTTPS API + 内置文献计量引擎 |
| 29 | `arxiv` | 预印本检索 | `commercial-safe` | **已实现** | arXiv Atom API 预印本检索（官方域名）与离线 Atom XML 解析/去重/BibTeX 导出 | HTTPS API + 内置解析引擎 |
| 30 | `chembl` | 生物活性数据库 | `academic-byod` | **已实现** | 强制 `acknowledge_license` 后对接 EBI ChEMBL API 与离线 IC50/Ki→pChEMBL 效价分级 SAR 汇总 | BYOD 门禁 + HTTPS API / 内置引擎 |
| 31 | `pymatgen` | 材料晶体分析 | `commercial-safe` | **已实现** | Spacegroup/XRD 可复现 Python 脚本生成与确定性 CIF 晶胞体积/化学式/密度解析 | 内置晶体学引擎 + Python 代码生成 |
| 32 | `mace` | 机器学习势函数 | `commercial-safe` | **已实现** | MACE-MP/MACE-OFF 弛豫脚本生成与 MLIP-DFT 能量/力 MAE、RMSE、$R^2$ 精度基准评估 | 内置评估引擎 + Python 代码生成 |
| 33 | `gnina` | 分子对接 | `commercial-safe` | **已实现** | GNINA CNN 分子对接 CLI 编排与 Vina/CNNscore/CNNaffinity 构象排序及估算 $K_d$ | 内置打分排序引擎 + CLI |
| 34 | `quantum-espresso` | 第一性原理 DFT | `academic-byod` | **已实现** | 可复现 `pw.x` SCF/relax/vc-relax 输入脚本生成与输出能量（Ry/eV）/受力/收敛性解析 | BYOD 门禁 + 内置解析引擎 |
| 35 | `esm3` | 蛋白质多模态设计 | `academic-byod` | **已实现** | ESM3 序列/结构/功能生成脚本编排与设计序列 GRAVY、净电荷、半胱氨酸及一致性 QC | BYOD 门禁 + 内置序列引擎 |
| 36 | `scipy` | 科学计算与统计 | `commercial-safe` | **已实现** | 确定性 Welch t 检验/OLS 线性回归与可复现 4PL 曲线拟合/ODE/统计检验 Python 脚本生成 | 内置统计引擎 + Python 代码生成 |
| 37 | `deepmd-kit` | 机器学习势训练 | `commercial-safe` | **已实现** | DeePMD-kit `input.json` 训练配置生成与 `lcurve.out` 收敛改善/过拟合比诊断 | 内置诊断引擎 + 配置生成 |
| 38 | `scgpt` | 单细胞基础模型 | `commercial-safe` | **已实现** | scGPT 细胞嵌入抽取脚本生成与多分类准确率、Macro/Weighted F1 评估 | 内置评估引擎 + Python 代码生成 |
| 39 | `chgnet` | 磁性材料势函数 | `commercial-safe` | **已实现** | CHGNet 结构弛豫与磁矩预测脚本生成及铁磁/反铁磁/亚铁磁序自动判别 | 内置磁性分析引擎 + Python 代码生成 |
| 40 | `astropy` | 天体物理计算 | `commercial-safe` | **已实现** | FlatLambdaCDM 宇宙学光度/角直径距离数值积分与 ICRS→银道坐标精确转换 | 内置数值与天球坐标引擎 |
| 41 | `scikit-learn` | 科学计算与统计 | `commercial-safe` | **已实现** | OLS 回归评估（slope/intercept/R²/RMSE）与分类指标（precision/recall/F1/accuracy）与可复现 Python 脚本生成 | 内置统计评估引擎 + Python 代码生成 |
| 42 | `qiskit` | 量子计算 | `commercial-safe` | **已实现** | 两量子比特量子门电路确定性模拟、概率分布与可复现 Qiskit Python 脚本生成 | 内置量子电路模拟引擎 + Python 代码生成 |
| 43 | `pennylane` | 量子机器学习 | `commercial-safe` | **已实现** | 单比特 VQE（RY 参数化）解析梯度优化与可复现 PennyLane Python 脚本生成 | 内置变分优化引擎 + Python 代码生成 |
| 44 | `nilearn` | 神经影像学 | `commercial-safe` | **已实现** | fMRI ROI 功能连接 Pearson 相关矩阵、Fisher-Z 强连接对提取与可复现 Nilearn Python 脚本生成 | 内置相关算法引擎 + Python 代码生成 |
| 45 | `anemoi` | 气候建模 | `commercial-safe` | **已实现** | 天气预报回归验证：RMSE / MAE / bias / Pearson 相关性与可复现 NumPy 生成脚本 | 内置验证引擎 + NumPy 脚本编译 |
| 46 | `torchgeo` | 遥感与地理空间人工智能 | `commercial-safe` | **已实现** | WGS84 坐标点集 BoundingBox、中心与面积估算，以及 NDVI 统计与植被分类 | 内置地理空间引擎 + Python 脚本生成 |
| 47 | `deepxde` | 物理信息神经网络 | `commercial-safe` | **已实现** | 一维 Poisson 方程求解精度基准与 DeepXDE PINN 可复现脚本生成 | 内置有限差分求解器 + Python 脚本生成 |
| 48 | `phiflow` | 神经算子和模型发现 | `commercial-safe` | **已实现** | 一维周期对流方程迎风有限体积模拟、质量守恒与质心漂移 | 内置数值仿真引擎 + Python 脚本生成 |
| 49 | `docling` | 高性能文档处理 | `commercial-safe` | **已实现** | Markdown 标题层级、表格、代码块、DOI 引用与结构化 JSON 解析 | 内置结构化解析引擎 |
| 50 | `autoviz` | 数据分析与可视化 | `commercial-safe` | **已实现** | CSV 字段类型推理、缺失/重复计数、IQR 离群、Describe 统计、相关系数 | 内置数据剖面引擎 |
| 51 | `plantcv` | 农业人工智能 | `commercial-safe` | **已实现** | RGB 像素 ExG / 归一化 ExG 植被分割与植被覆盖率统计 | 内置 RGB 表型引擎 |
| 52 | `prov-gigapath` | 计算病理学与数字病理学 | `commercial-safe` | **已实现** | 切片 tile 肿瘤占比、阳性率、tissue 加权汇总与 tile 清单 | 内置病理 tile 引擎 |
| 53 | `biomni` | 领域科研智能体 | `commercial-safe` | **已实现** | 差异表达证据分诊：log2FC/p 值筛选、上调/下调候选基因排序与显著基因清单 | 内置生物医学分诊引擎 |
| 54 | `ai-researcher` | 自主研究系统 | `commercial-safe` | **已实现** | 研究任务 DAG、拓扑执行顺序、关键路径与总时长 | 内置 DAG 编排引擎 |
| 55 | `jupyter-ai` | 交互式研究环境 | `commercial-safe` | **已实现** | .ipynb 单元格分类、已执行单元、输出与导入模块统计 | 内置 Notebook 静态分析引擎 |
| 56 | `deepqmc` | 物理机器学习 | `commercial-safe` | **已实现** | exp(-αr) 氢原子变分能量、精确基态基线与 JAX/DeepQMC 脚本生成 | 内置变分解析引擎 + 脚本生成 |
| 57 | `chronos` | 一般科学模型 | `commercial-safe` | **已实现** | 时间序列 holdout 朴素基线 RMSE/MAE/MAPE 与 Chronos 可复现脚本 | 内置回测基线 + Python 脚本生成 |
| 58 | `mle-bench` | 评估与基准测试 | `commercial-safe` | **已实现** | 竞赛提交评分：accuracy、F1、RMSE、MAE、R² | 内置评分引擎 |
| 59 | `birdnet-analyzer` | 生态建模 | `commercial-safe` | **已实现** | 置信度阈值过滤、物种计数与活跃时长汇总 | 内置声学统计引擎 |
| 60 | `scholarcopilot` | 科学写作与协作 | `commercial-safe` | **已实现** | CSV→BibTeX 导出、重复键检测与字段完整性校验 | 内置文献导出引擎 |
| 61 | `pptagent` | 幻灯片和演示文稿生成 | `commercial-safe` | **已实现** | Markdown 大纲→幻灯片标题与要点/结构 JSON 生成 | 内置大纲解析引擎 |
| 62 | `torchdiffeq` | 神经微分方程 | `commercial-safe` | **已实现** | RK4 线性 ODE 求解、解析解误差与 torchdiffeq 脚本生成 | 内置数值求解引擎 + Python 脚本生成 |
| 63 | `biogpt` | 特定领域模型 | `commercial-safe` | **已实现** | 生物医学缩写-全称抽取、出现频次统计与 CSV 导出 | 内置文本抽取引擎 |
| 64 | `paper2code` | 自动代码生成 | `commercial-safe` | **已实现** | 论文标题/代码块/表格/仓库链接提取与可复现蓝图 | 内置论文蓝图抽取引擎 |
| 65 | `scientific-agent-skills` | 研究工作台和插件 | `commercial-safe` | **已实现** | 技能注册表校验：重复名、缺失描述、分类与标签过滤 | 内置技能注册审计引擎 |
| 66 | `modelingtoolkit-jl` | 科学机器学习框架 | `commercial-safe` | **已实现** | Lotka-Volterra RK4 积分、守恒量 H 漂移 | 内置 RK4 求解引擎 |
| 67 | `particle-data-group` | 物理学 | `commercial-safe` | **已实现** | 粒子四动量矢量求和、不变量质量与 m² 误差 | 内置四动量代数引擎 |
| 68 | `itext2kg` | 知识图谱构建 | `commercial-safe` | **已实现** | 文本实体句子共现图、节点/边与权重 | 内置共现图 |
| 69 | `edsl` | 社会科学研究与模拟 | `commercial-safe` | **已实现** | 问卷交叉表、加权、占比与边际分布 | 内置调查统计引擎 |
| 70 | `seisbench` | 地球物理学与地震学 | `academic-byod` | **已实现** | P/S 震相拾取 MAE/RMSE/bias 与容差命中率 | 内置拾取评估引擎 |
| 71 | `aizynthfinder` | 化学合成 | `commercial-safe` | **已实现** | 逆合成反应网络 AND-OR 最低成本规划、可用反应路线 | 内置路线规划引擎 |
| 72 | `better-bibtex-for-zotero` | 文献管理插件 | `commercial-safe` | **已实现** | 作者-年份-题名规范化引文键、冲突后缀与导出 CSV | 内置引文键引擎 |
| 73 | `structeval` | 图表到代码和再现性 | `commercial-safe` | **已实现** | SVG 元素直方图、宽高比与文本 Dice 的结构一致性 0–100 评分 | 内置 SVG 结构评分引擎 |
| 74 | `pylabrobot` | 实验室自动化与机器人 | `commercial-safe` | **已实现** | 命名孔位液体转移模拟、最小体积校验、体积守恒账本 | 内置移液协议引擎 |
| 75 | `chemmcp` | 化学 LLM | `commercial-safe` | **已实现** | 化学式递归解析（嵌套括号/方括号）、原子计数与摩尔质量 | 内置化学式解析引擎 |
| 76 | `agentreview` | 学术评审与评估 | `commercial-safe` | **已实现** | 按论文汇总审稿均分、标准差、阈值与重复审稿人检测 | 内置评审汇总引擎 |
| 77 | `runcell-science` | 端到端科研工作台 | `commercial-safe` | **已实现** | 两次 artifact 清单 diff：新增/删除/修改/未变更与 SHA-256 对比 | 内置 artifact diff 引擎 |
| 78 | `agentfem` | 机械、航空航天和工业工程 | `commercial-safe` | **已实现** | 1D 线性杆单元刚度矩阵组装、高斯消元与解析解误差校验 | 内置 FEM 求解引擎 |
| 79 | `jax` | 机器学习 | `commercial-safe` | **已实现** | 线性回归梯度下降解析梯度校验、MSE 收敛记录与 JAX 脚本 | 内置梯度下降引擎 |
| 80 | `baybe` | 实验室自动化与机器人 | `commercial-safe` | **已实现** | 可复现拉丁超立方实验设计、参数化边界与种子生成 | 内置空间填充设计引擎 |

## 单个 Tier A 插件验收门禁

1. 参数 Schema 符合 DSH JSON Schema 子集（通过 `ai4s-plugins.test.mjs` 校验）。
2. 至少 1 个合成数据端到端用例在无 GPU 的 CI 环境下通过（本地轻量工具直接运行；重型 GPU 模型验证输入构建 + Mock 端点 + 输出解析）。
3. 任何 `academic-byod` 工具在 `run` / `byod_fetch` 前强制合规门禁且 fail-closed。
4. 所有输出文件附带 SHA-256 校验值，可直接衔接 `sci-plot` 绘图与报告生成。
