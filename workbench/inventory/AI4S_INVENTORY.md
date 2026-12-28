# Global AI for Science (AI4S) Unified Inventory

Generated: `2026-12-28T01:39:15.211Z` | Total Unique Projects: **704**

## 1. Local Disk Discovery & Authoritative Sources Audit

- **Local Disk Search (`/Users/flunent`, `*.xlsx`, `*.xls`, `*.csv`)**: Confirmed **no standalone local AI4S Excel/CSV catalog file** exists on disk (only unrelated lab files such as `实验记录表.xlsx` and the test fixture `workbench/fixtures/sample-expression.csv`).
- **Authoritative Prior Catalog (Notion, snapshotted in `workbench/inventory/seed-notion.json`)**:
  - `AI for Science 项目总表` (`425bfeee-e491-8130-a3a3-000b1e9ee9ab`): **673** raw rows
  - `AI for Science 科研智能体` (`425bfeee-e491-8178-aa19-000b6db83fa0`): **54** raw rows
- **Cross-Table Merge, URL Verification & Global Web Research**: Deduplicated Notion rows (including resolving `GraphCast`/`GenCast`/`WeatherNext` monorepo overlaps, dead/404 GitHub links such as `google-deepmind/alphaproteo` and `google-deepmind/alphaqubit`, and results-only `google-deepmind/alphaproof-nexus-results`), merged **27** curated 2025–2026 global additions, and verified GitHub SPDX licenses via `gh api graphql` (`workbench/inventory/github-licenses-cache.json`).

## 2. Summary Statistics

### By Release Status
| Release Status | Count | Plugin Generation Policy |
|---|---:|---|
| `open-source` | 659 | 1:1 `dsh` plugin package in `workbench/packages/ai4s-<slug>/` |
| `closed-source` | 24 | Inventory only (0 plugins) |
| `technical-proposal/paper-only` | 21 | Inventory only (0 plugins) |
| **Total** | **704** | |

### By Compliance Tier (Open-Source Most-Restrictive-Wins)
| Compliance Tier | Gate Type | Count |
|---|---|---:|
| `commercial-safe` | `none` | 506 |
| `academic-byod` | `non-commercial` | 26 |
| `academic-byod` | `copyleft-review` | 38 |
| `academic-byod` | `license-verification` | 89 |
| `not-applicable` | `none` (closed / paper-only) | 45 |

### By Discipline
| Discipline | Total | Open-Source | Closed-Source | Technical-Proposal / Paper-Only |
|---|---:|---:|---:|---:|
| `bioinformatics` (生命科学与医学) | 235 | 223 | 7 | 5 |
| `chemistry` (化学与分子科学) | 26 | 21 | 3 | 2 |
| `materials` (材料科学) | 25 | 24 | 1 | 0 |
| `physics-astronomy` (物理与天文) | 23 | 22 | 0 | 1 |
| `earth-climate` (地球与气候) | 42 | 42 | 0 | 0 |
| `sciml-compute` (科学机器学习与计算) | 95 | 92 | 1 | 2 |
| `scientific-agents` (科研智能体) | 113 | 100 | 7 | 6 |
| `literature-knowledge` (文献解析与知识图谱) | 46 | 44 | 0 | 2 |
| `general-science` (泛科研工作台与工具) | 79 | 71 | 5 | 3 |
| `benchmarks-data` (基准与开放数据集) | 20 | 20 | 0 | 0 |

## 3. Technical-Proposal / Paper-Only Systems (21)

> Systems with published papers, technical reports, or results-only artifacts and **no official open-source code release** — including Google DeepMind / Google Research systems (**Research NMR**, **DeepReview**, **AI Co-Scientist**, **AlphaEvolve**, **Aletheia**, **AlphaProof**, **AlphaProteo**, **AlphaQubit**, **Minerva**, **Tx-LLM**, **Med-PaLM 2**, **AMIE**).

| Project | Discipline | Organization | Status / License | URL | Summary |
|---|---|---|---|---|---|
| AlphaProteo | `bioinformatics` | Google DeepMind | Paper-Only | https://deepmind.google/blog/alphaproteo-generates-novel-proteins-for-biology-and-health-research | 用于高亲和力蛋白质结合剂从头设计的深度学习系统 |
| EcoNet | `bioinformatics` | Microsoft | Unavailable-Repo (404) | https://github.com/microsoft/econet | 生态建模和保护人工智能 |
| Google AMIE | `bioinformatics` | Google Research & Google DeepMind | Paper-Only | https://research.google/blog/amie-a-research-ai-system-for-diagnostic-medical-reasoning-and-conversations | Articulate Medical Intelligence Explorer（AMIE），基于自博弈模拟环境训练的临床诊断对话与医学推理智能体（Nature/Lancet 论文方案，未开源）。 |
| Google Tx-LLM | `bioinformatics` | Google Research & Google DeepMind | Paper-Only | https://arxiv.org/abs/2406.06316 | 面向全流程药物发现（66 项治疗学任务、709 个数据集）的通用大语言模型（arXiv:2406.06316，基于 PaLM-2 微调），未公开发布模型权重与独立代码仓库。 |
| Med-PaLM 2 | `bioinformatics` | Google Research & Google DeepMind | Paper-Only | https://sites.research.google/med-palm | Google 医学专家级大语言模型（Med-PaLM 2），在 USMLE 医学执照考试基准达到 86.5%，仅发表技术报告与受控 MedLM 企业接入，未开源代码与权重。 |
| Google Research NMR | `chemistry` | Google Research | Paper-Only | https://arxiv.org/abs/2612.28288 | Google Research 提出的化学接地多智能体实验核磁共振（1D/2D NMR）分子结构自动阐明系统（arXiv:2612.28288），结合 Gemini 协作代理与 RDKit/Uni-Mol 局部物理验证器，在 20 种复杂分子基准上达到 95% Top-1 精准匹配，暂无官方开源代码。 |
| MDtrajNet | `chemistry` | 厦门大学研究团队参与开发。归档列出 Fuchun Ge 为数据整理者，厦门大学与尼古拉·哥白尼大学的 Pavlo Dral 为项目负责人。 | Paper-Only | https://arxiv.org/abs/2505.16301 | 神经网络基础模型可绕过力计算直接生成 MD 轨迹，利用等效 Transformer 架构将模拟速度提高高达 100 倍 |
| AutoR | `general-science` | GitHub 公开维护方 AutoX-AI-Labs（机构归属未核验）。复查未能取得项目原页面或足以核实团队的官方替代资料。 | Unavailable-Repo (404) | https://github.com/autox-ai-labs/autor | 以人为本的研究操作系统，具有终端优先的工具和本地浏览器 Studio，通过具有人工审批门、恢复/回滚控制的 9 阶段工作流程，将研究工作转变为可重复的工件支持的运行 |
| ResearchCodeAgent | `general-science` | Shubham Gandhi、Dhruv Shah、Manasi Patwardhan、Lovekesh Vig、Gautam Shroff 联合署名。机构或合作关系仍待核实。 | Paper-Only | https://arxiv.org/abs/2504.20117 | 用于研究方法自动编纂的多智能体系统 |
| SciAgent-Skills | `general-science` | GitHub 公开维护方 jaechang-hits（机构归属未核验）。尚无足够公开证据确认开发机构或合作方。 | Unavailable-Repo (404) | https://github.com/jaechang-hits/sciagent-skills | Claude Code 和 AI 智能体的 197 项生物信息学和生命科学技能 |
| Google DeepReview | `literature-knowledge` | Google Research | Paper-Only (Web/API Service) | https://research.google/deepreview | Google Research 推出的多阶段智能体长篇科研论文自动评审系统（Deep Review），可分章节并行核查数学推导、实验证据与逻辑漏洞（提供限额 Web/API 试用，未开源代码）。 |
| Scholarly KGQA | `literature-knowledge` | 汉堡大学 Semantic Systems 团队的 Tilahun Abedissa Taffa 与 Ricardo Usbeck 共同署名。 | Paper-Only | https://arxiv.org/abs/2311.09841 | 基于 LLM 的学术知识图问答 |
| AlphaQubit | `physics-astronomy` | Google DeepMind & Google Quantum AI | Paper-Only | https://blog.google/innovation-and-ai/models-and-research/google-deepmind/alphaqubit-quantum-error-correction | Google DeepMind 和 Google Quantum AI 的基于 Transformer 的神经网络解码器，用于量子纠错 |
| AI Co-Scientist | `scientific-agents` | Google DeepMind & Google Research | Paper-Only | https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research | 根据科学家提出的目标生成多个假设，再由不同智能体评议、排序和修订，交给研究者验证。 |
| Aletheia | `scientific-agents` | Google DeepMind | Paper-Only | https://arxiv.org/abs/2602.10177 | Google DeepMind 的自主数学科研智能体由 Gemini Deep Think 提供支持，可自主解决 700 个 Erdős 猜想中的 4 个开放问题，并在无需人工干预的情况下生成完整的研究论文 |
| AlphaEvolve | `scientific-agents` | Google DeepMind | Paper-Only | https://deepmind.google/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms | 让语言模型提出候选程序，再用自动评估器验证和打分，逐轮改进数学和计算问题的解法。 |
| AlphaProof Nexus | `scientific-agents` | Google DeepMind | Paper-Only (Results-Only Repo) | https://github.com/google-deepmind/alphaproof-nexus-results | LLM 驱动的形式证明搜索系统，将大型语言模型与精益验证相结合，以解决开放数学问题 |
| Coscientist | `scientific-agents` | Carnegie Mellon University | Paper-Only | https://www.nature.com/articles/s41586-023-06792-0 | 自主化学实验规划和执行 |
| SciTrust | `scientific-agents` | Oak Ridge National Laboratory | Paper-Only | https://impact.ornl.gov/en/publications/scitrust-evaluating-the-trustworthiness-of-large-language-models- | 科学法学硕士的可信度评估框架 |
| Lang-PINN | `sciml-compute` | 新加坡科技研究局（A*STAR）等研究人员开发。香港浸会大学的官方科研门户收录了该 ICLR 论文及作者记录。 | Paper-Only | https://openreview.net/forum?id=ONEyVpgK34 | LLM 驱动的多智能体系统，根据自然语言任务描述构建可训练的 PINN |
| MinervaAI | `sciml-compute` | Google Research | Paper-Only | https://arxiv.org/abs/2206.14858 | 数学推理 |

## 4. Closed-Source / Commercial / Gated Systems (24)

| Project | Discipline | Organization | License | URL | Summary |
|---|---|---|---|---|---|
| AlphaFold Server | `bioinformatics` | Google DeepMind 与 Isomorphic Labs 共同开发 AlphaFold 3，Google DeepMind 提供 AlphaFold Server。 | Proprietary | https://alphafoldserver.com | Google DeepMind 和 Isomorphic Labs 提供的免费、易于使用的网络平台，用于运行 AlphaFold 3 预测生物分子结构和相互作用 |
| Chai-2 | `bioinformatics` | Chai Discovery | Proprietary | https://www.chaidiscovery.com | Chai Discovery 发布的闭源抗体与小蛋白从头设计多模态基础模型（与开源 Chai-1 区分）。 |
| Insilico Pharma.AI | `bioinformatics` | Insilico Medicine | Proprietary | https://insilico.com/platform | 英矽智能商业化生成式 AI 制药平台（PandaOmics / Chemistry42 / InClinico），覆盖靶点发现到临床试验预测。 |
| Isomorphic Labs | `bioinformatics` | Isomorphic Labs (Alphabet) | Proprietary | https://www.isomorphiclabs.com | Alphabet 旗下 AI 药物研发公司，联合 Google DeepMind 研发 AlphaFold 3 及下一代闭源药物设计引擎 IsoDDE。 |
| NVIDIA BioNeMo Cloud | `bioinformatics` | NVIDIA | Proprietary | https://www.nvidia.com/en-us/clara/bionemo | NVIDIA 托管式生物分子基础模型云端 NIM 与平台服务（与开源 bionemo-framework 区分）。 |
| PathChat | `bioinformatics` | Mahmood Lab / Modella AI | Proprietary | https://www.modella.ai | 用于计算病理学的多模态生成人工智能助手，可通过组织病理学图像进行交互式视觉语言对话，以进行诊断推理、病例讨论和教育 |
| Recursion OS | `bioinformatics` | Recursion Pharmaceuticals | Proprietary | https://www.recursion.com | Recursion 闭源工业级生物医学实验自动化与表型组学多模态基础模型平台（Phenom / BioHive）。 |
| Gaussian | `chemistry` | Gaussian, Inc. | Proprietary | https://gaussian.com | 经典商业闭源量子化学与 DFT 电子结构计算软件。 |
| ORCA | `chemistry` | Max Planck Institute for Kohlenforschung | Academic-Binary-Only | https://orcaforum.kofo.mpg.de | 广泛使用的现代电子结构量子化学程序（学术免费但仅发布闭源二进制文件，未公开源码）。 |
| Schrödinger | `chemistry` | Schrödinger, Inc. | Proprietary | https://www.schrodinger.com | 商业计算化学与药物设计工业标准软件套件（Maestro / FEP+ / Glide / Jaguar）。 |
| Connected Papers | `general-science` | Connected Papers 创始团队开发和运营。 | Proprietary | https://www.connectedpapers.com | 人工智能驱动的视觉图，用于探索学术论文并通过引文网络和语义相似性发现关联研究 |
| Google Colab AI Features | `general-science` | Google Colab 团队开发。 | Proprietary | https://colab.research.google.com | 数据科学和研究笔记本的集成人工智能辅助 |
| Notion AI | `general-science` | Notion Labs 的 Notion AI 团队开发和运营。 | Proprietary | https://www.notion.so/product/ai | 人工智能驱动的研究笔记和知识管理 |
| PlotlyAI | `general-science` | Plotly 公司团队开发并发布。 | Proprietary | https://plotly.com/ai | 人工智能驱动的数据可视化和仪表板创建 |
| Research Rabbit | `general-science` | ResearchRabbit 产品团队开发并运营。 | Proprietary | https://www.researchrabbit.ai | 人工智能驱动的文献发现和研究网络映射 |
| VASP | `materials` | VASP Software GmbH / University of Vienna | Proprietary | https://www.vasp.at | Vienna Ab initio Simulation Package，材料科学第一性原理平面波赝势 DFT 商业/学术授权闭源软件。 |
| Biomni Lab | `scientific-agents` | Phylo 团队研发并运营。公司源自斯坦福大学开源科研项目 Biomni，官方发布介绍了创始团队。 | Proprietary | https://biomni.phylo.bio | 使用专业工具、数据库和计算资源的生物医学与生命科学工作流 |
| Hyra | `scientific-agents` | 腾讯混元研究团队研发。 | Proprietary | https://hy.tencent.com/research/hyra | 混源科研智能体，用于 AI4 科学、数学和工程领域的自主开放式发现 |
| Kosmos | `scientific-agents` | Edison Scientific 发布和开发。项目承接 FutureHouse 的科研智能体工作，官方发布将 Robin 列为前代系统。 | Proprietary | https://advances.edisonscientific.com/research/announcing-kosmos | 同时检索文献和分析数据，生成研究报告，并将结论关联到相应的文献段落或分析代码。 |
| omicOS | `scientific-agents` | 北京源境解码科技有限公司为官方服务协议列明的运营主体。产品文档说明平台基于 OmicVerse。 | Proprietary | https://omicos.cn/omicos | 面向单细胞与空间组学分析的自然语言工作流 |
| PromptBio | `scientific-agents` | PromptBio 产品和论文团队共同发布，官方站点与原始论文相互对应。机构或合作关系仍待核实。 | Proprietary | https://www.promptbio.ai | 生物信息学数据管理、分析、AutoML 与生物标志物发现 |
| ScienceOne | `scientific-agents` | 中国科学院自动化研究所牵头，联合计算机网络信息中心、文献情报中心、数学与系统科学研究院、高能物理研究所，以及中科闻歌、中科紫东太初。 | Proprietary | https://www.scienceone.ai/portal | 多智能体研究、科学计算、工具编排与实验辅助 |
| SciSpace | `scientific-agents` | SciSpace 的产品和研究团队开发并运营。 | Proprietary | https://scispace.com | 论文检索、文献综述、PDF 对话与科研成果起草 |
| PaLM-2 | `sciml-compute` | Google 的 PaLM 研究团队研发。 | Proprietary | https://ai.google/discover/palm2 | 科学推理能力 |

## 5. Open-Source Projects & Mapped DSH Plugins (659)

| Project | Discipline | Code License | Weights License | Compliance Tier | Gate | Package | URL |
|---|---|---|---|---|---|---|---|
| Arc Virtual Cell Atlas | `benchmarks-data` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-arc-virtual-cell-atlas` | https://github.com/arcinstitute/arc-virtual-cell-atlas |
| ChEMBL | `benchmarks-data` | CC-BY-SA-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-chembl` | https://www.ebi.ac.uk/chembl |
| Chinese Medical Dataset | `benchmarks-data` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-chinese-medical-dataset` | https://github.com/mengqi97/chinese-medical-dataset |
| Cleanlab | `benchmarks-data` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-cleanlab` | https://github.com/cleanlab/cleanlab |
| Google Dataset Search | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-google-dataset-search` | https://datasetsearch.research.google.com |
| Hugging Face Datasets | `benchmarks-data` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-hugging-face-datasets` | https://github.com/huggingface/datasets |
| Human Protein Atlas | `benchmarks-data` | CC-BY-SA-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-human-protein-atlas` | https://www.proteinatlas.org |
| LIGO Open Science Center | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-ligo-open-science-center` | https://gwosc.org |
| Materials Project | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-materials-project` | https://next-gen.materialsproject.org |
| MoleculeFinder Everyday Molecules | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-moleculefinder-everyday-molecules` | https://doi.org/10.5281/zenodo.23605767 |
| Open Catalyst Project | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-open-catalyst-project` | https://opencatalystproject.org |
| OpenQuantumMaterials | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-openquantummaterials` | https://www.quantum-materials.org |
| Particle Data Group | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-particle-data-group` | https://pdg.lbl.gov |
| Protein Data Bank | `benchmarks-data` | CC0-1.0 | None | `commercial-safe` | `none` | `ai4s-protein-data-bank` | https://www.rcsb.org |
| ProteinGym | `benchmarks-data` | MIT | None | `commercial-safe` | `none` | `ai4s-proteingym` | https://github.com/oatml-markslab/proteingym |
| ProteinWorkshop | `benchmarks-data` | MIT | None | `commercial-safe` | `none` | `ai4s-proteinworkshop` | https://github.com/a-r-j/proteinworkshop |
| QM9 | `benchmarks-data` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-qm9` | https://quantum-machine.org/datasets |
| RealPDEBench | `benchmarks-data` | CC-BY-NC-4.0 | None | `academic-byod` | `non-commercial` | `ai4s-realpdebench` | https://github.com/ai4science-westlakeu/realpdebench |
| TDC | `benchmarks-data` | MIT | None | `commercial-safe` | `none` | `ai4s-tdc` | https://github.com/mims-harvard/tdc |
| The Well | `benchmarks-data` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-the-well` | https://github.com/polymathicai/the_well |
| AgML | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-agml` | https://github.com/project-agml/agml |
| Agribound | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-agribound` | https://github.com/montimaj/agribound |
| AiCE | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-aice` | https://github.com/scorpiolea/aice |
| AIDO.ModelGenerator | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-aido-modelgenerator` | https://github.com/genbio-ai/modelgenerator |
| AlphaFlow | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-alphaflow` | https://github.com/bjing2016/alphaflow |
| AlphaFold | `bioinformatics` | Apache-2.0 | CC-BY-4.0 | `commercial-safe` | `none` | `ai4s-alphafold` | https://github.com/google-deepmind/alphafold |
| AlphaFold3 | `bioinformatics` | Apache-2.0 | Non-Commercial (AlphaFold 3 Terms) | `academic-byod` | `non-commercial` | `ai4s-alphafold3` | https://github.com/google-deepmind/alphafold3 |
| AlphaGenome | `bioinformatics` | Apache-2.0 | Non-Commercial (AlphaGenome Terms) | `academic-byod` | `non-commercial` | `ai4s-alphagenome` | https://github.com/google-deepmind/alphagenome |
| AlphaMissense | `bioinformatics` | Apache-2.0 | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-alphamissense` | https://github.com/google-deepmind/alphamissense |
| AlphaProtein Novo | `bioinformatics` | Apache-2.0 | CC-BY-4.0 | `commercial-safe` | `none` | `ai4s-alphaprotein-novo` | https://github.com/google-deepmind/alphaprotein-novo |
| AlphaPulldown | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-alphapulldown` | https://github.com/kosinskilab/alphapulldown |
| BiaPy | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-biapy` | https://github.com/biapyx/biapy |
| BindCraft | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-bindcraft` | https://github.com/martinpacesa/bindcraft |
| BioCLIP | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-bioclip` | https://github.com/imageomics/bioclip |
| BioCLIP 2 | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-bioclip-2` | https://github.com/imageomics/bioclip-2 |
| BioEmu | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-bioemu` | https://github.com/microsoft/bioemu |
| BioImage.IO | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-bioimage-io` | https://github.com/bioimage-io/core-bioimage-io-python |
| BiomedParse | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-biomedparse` | https://github.com/microsoft/biomedparse |
| Biopython | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-biopython` | https://github.com/biopython/biopython |
| BioReason | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-bioreason` | https://github.com/bowang-lab/bioreason |
| BioSimulators | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-biosimulators` | https://github.com/biosimulators/biosimulators |
| BirdNET-Analyzer | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-birdnet-analyzer` | https://github.com/birdnet-team/birdnet-analyzer |
| Boltz | `bioinformatics` | MIT | MIT | `commercial-safe` | `none` | `ai4s-boltz` | https://github.com/jwohlwend/boltz |
| Boltz-2 | `bioinformatics` | MIT | MIT | `commercial-safe` | `none` | `ai4s-boltz-2` | https://github.com/jwohlwend/boltz/blob/main/README.md |
| BoltzGen | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-boltzgen` | https://github.com/hannesstark/boltzgen |
| Borzoi | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-borzoi` | https://github.com/calico/borzoi |
| Brain2Qwerty | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-brain2qwerty` | https://github.com/facebookresearch/brain2qwerty |
| braindecode | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-braindecode` | https://github.com/braindecode/braindecode |
| BrainIAC | `bioinformatics` | Non-Commercial | None | `academic-byod` | `non-commercial` | `ai4s-brainiac` | https://github.com/aim-kannlab/brainiac |
| BRAKER3 | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-braker3` | https://github.com/gaius-augustus/braker |
| Caduceus | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-caduceus` | https://github.com/kuleshov-group/caduceus |
| CaImAn | `bioinformatics` | GPL-2.0 | None | `academic-byod` | `copyleft-review` | `ai4s-caiman` | https://github.com/flatironinstitute/caiman |
| Carbon | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-carbon` | https://github.com/huggingface/carbon |
| CAREamics | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-careamics` | https://github.com/careamics/careamics |
| Casanovo | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-casanovo` | https://github.com/noble-lab/casanovo |
| CEBRA | `bioinformatics` | Non-Commercial | None | `academic-byod` | `non-commercial` | `ai4s-cebra` | https://github.com/adaptivemotorcontrollab/cebra |
| Cell2Sentence | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-cell2sentence` | https://github.com/vandijklab/cell2sentence |
| CellFM | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-cellfm` | https://github.com/biomed-ai/cellfm |
| Cellpose | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-cellpose` | https://github.com/mouseland/cellpose |
| CellRank | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-cellrank` | https://github.com/scverse/cellrank |
| cellSAM | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-cellsam` | https://github.com/vanvalenlab/cellsam |
| CellTypist | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-celltypist` | https://github.com/teichlab/celltypist |
| CellWhisperer | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-cellwhisperer` | https://github.com/epigen/cellwhisperer |
| cellxgene | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-cellxgene` | https://github.com/chanzuckerberg/cellxgene |
| Chai-1 | `bioinformatics` | Apache-2.0 | Apache-2.0 | `commercial-safe` | `none` | `ai4s-chai-1` | https://github.com/chaidiscovery/chai-lab |
| ChatSpatial | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-chatspatial` | https://github.com/cafferychen777/chatspatial |
| ChemBERTa | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-chemberta` | https://github.com/seyonechithrananda/bert-loves-chemistry |
| Chemprop | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-chemprop` | https://github.com/chemprop/chemprop |
| Chroma | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-chroma` | https://github.com/generatebio/chroma |
| Clair3 | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-clair3` | https://github.com/hku-bal/clair3 |
| CodonFM | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-codonfm` | https://github.com/nvidia-digital-bio/codonfm |
| ColabDesign | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-colabdesign` | https://github.com/sokrypton/colabdesign |
| ColabFold | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-colabfold` | https://github.com/sokrypton/colabfold |
| CONCH | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-conch` | https://github.com/mahmoodlab/conch |
| CryoDRGN | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-cryodrgn` | https://github.com/ml-struct-bio/cryodrgn |
| DeepChem | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-deepchem` | https://github.com/deepchem/deepchem |
| DeepConsensus | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-deepconsensus` | https://github.com/google/deepconsensus |
| DeepForest | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-deepforest` | https://github.com/weecology/deepforest |
| DeepLabCut | `bioinformatics` | LGPL-3.0 | None | `commercial-safe` | `none` | `ai4s-deeplabcut` | https://github.com/deeplabcut/deeplabcut |
| DeepMol | `bioinformatics` | BSD-2-Clause | None | `commercial-safe` | `none` | `ai4s-deepmol` | https://github.com/biosystemsum/deepmol |
| DeepVariant | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-deepvariant` | https://github.com/google/deepvariant |
| DiffDock | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-diffdock` | https://github.com/gcorso/diffdock |
| DiffSBDD | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-diffsbdd` | https://github.com/arneschneuing/diffsbdd |
| DISCO | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-disco` | https://github.com/disco-design/disco |
| DNA Claude Analysis | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-dna-claude-analysis` | https://github.com/shmlkv/dna-claude-analysis |
| DNABERT | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-dnabert` | https://github.com/jerryji1993/dnabert |
| DNABERT-2 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-dnabert-2` | https://github.com/magics-lab/dnabert_2 |
| Dorado | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-dorado` | https://github.com/nanoporetech/dorado |
| DPLM | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-dplm` | https://github.com/bytedance/dplm |
| DreaMS | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-dreams` | https://github.com/pluskal-lab/dreams |
| DrugAssist | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-drugassist` | https://github.com/blazerye/drugassist |
| DynamicBind | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-dynamicbind` | https://github.com/luwei0917/dynamicbind |
| dynamicPDB | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-dynamicpdb` | https://github.com/fudan-generative-vision/dynamicpdb |
| Enformer | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-enformer` | https://github.com/google-deepmind/deepmind-research/tree/master/enformer |
| ESM Cambrian / ESMC | `bioinformatics` | MIT | EvolutionaryScale Non-Commercial | `academic-byod` | `non-commercial` | `ai4s-esm-cambrian-esmc` | https://github.com/biohub/esm/tree/main/esm/models |
| ESM3 | `bioinformatics` | MIT | EvolutionaryScale Non-Commercial | `academic-byod` | `non-commercial` | `ai4s-esm3` | https://github.com/biohub/esm |
| ESMFold | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-esmfold` | https://github.com/facebookresearch/esm |
| Evo 2 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-evo-2` | https://github.com/arcinstitute/evo2 |
| EvoDiff | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-evodiff` | https://github.com/microsoft/evodiff |
| EVOLVEpro | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-evolvepro` | https://github.com/mat10d/evolvepro |
| FarmVibes.AI | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-farmvibes-ai` | https://github.com/microsoft/farmvibes-ai |
| Feather | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-feather` | https://github.com/mahmoodlab/mil-lab |
| FoldBack | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-foldback` | https://github.com/aiscilab/foldback |
| Foldseek | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-foldseek` | https://github.com/steineggerlab/foldseek |
| GEARS | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-gears` | https://github.com/snap-stanford/gears |
| Geneformer | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-geneformer` | https://github.com/lcrawlab/geneformer |
| GenePT | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-genept` | https://github.com/yiqunchen/genept |
| GENERanno | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-generanno` | https://github.com/generteam/generanno |
| GENERator | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-generator` | https://github.com/generteam/generator |
| Genie 2 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-genie-2` | https://github.com/aqlaboratory/genie2 |
| Genie 3 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-genie-3` | https://github.com/aqlaboratory/genie3 |
| GenMol | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-genmol` | https://github.com/nvidia-digital-bio/genmol |
| geNomad | `bioinformatics` | Non-Commercial | None | `academic-byod` | `non-commercial` | `ai4s-genomad` | https://github.com/apcamargo/genomad |
| GigaTIME | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-gigatime` | https://github.com/prov-gigatime/gigatime |
| GNINA | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-gnina` | https://github.com/gnina/gnina |
| GPN-Star | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-gpn-star` | https://github.com/songlab-cal/gpn |
| Graphormer | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-graphormer` | https://github.com/microsoft/graphormer |
| gReLU | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-grelu` | https://github.com/genentech/grelu |
| gRNAde | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-grnade` | https://github.com/chaitjo/geometric-rna-design |
| H-Optimus | `bioinformatics` | Apache-2.0 | CC-BY-NC-ND-4.0 | `academic-byod` | `non-commercial` | `ai4s-h-optimus` | https://huggingface.co/bioptimus/H-optimus-0 |
| HealthGPT | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-healthgpt` | https://github.com/zju4healthcare/healthgpt |
| Helical | `bioinformatics` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-helical` | https://github.com/helicalai/helical |
| HelixFold3 | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-helixfold3` | https://github.com/paddlepaddle/paddlehelix/tree/dev/apps/helixfold3 |
| HEST | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-hest` | https://github.com/mahmoodlab/hest |
| HyenaDNA | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-hyenadna` | https://github.com/hazyresearch/hyena-dna |
| IgGM | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-iggm` | https://github.com/tencentai4s/iggm |
| ImmunoStruct | `bioinformatics` | Non-Commercial | None | `academic-byod` | `non-commercial` | `ai4s-immunostruct` | https://github.com/krishnaswamylab/immunostruct |
| InstaNovo | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-instanovo` | https://github.com/instadeepai/instanovo |
| InstanSeg | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-instanseg` | https://github.com/instanseg/instanseg |
| IntelliFold | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-intellifold` | https://github.com/intelligen-ai/intellifold |
| InterPLM | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-interplm` | https://github.com/elanapearl/interplm |
| Kilosort | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-kilosort` | https://github.com/mouseland/kilosort |
| La-Proteina | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-la-proteina` | https://github.com/nvidia-digital-bio/la-proteina |
| LaBraM | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-labram` | https://github.com/935963004/labram |
| LigandMPNN | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-ligandmpnn` | https://github.com/dauparas/ligandmpnn |
| LLaVA-Med | `bioinformatics` | Non-Commercial | None | `academic-byod` | `non-commercial` | `ai4s-llava-med` | https://github.com/microsoft/llava-med |
| LucaOne | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-lucaone` | https://github.com/lucaone/lucaone |
| MedAgentGym | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-medagentgym` | https://github.com/wshi83/medagentgym |
| MedAgents | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-medagents` | https://github.com/gersteinlab/medagents |
| Medical SAM3 | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-medical-sam3` | https://github.com/aim-research-lab/medical-sam3 |
| MedRAG | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-medrag` | https://github.com/teddy-xionggz/medrag |
| MedRAX | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-medrax` | https://github.com/bowang-lab/medrax |
| MedSAM | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-medsam` | https://github.com/bowang-lab/medsam |
| MedSAM2 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-medsam2` | https://github.com/bowang-lab/medsam2 |
| MedSegX | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-medsegx` | https://github.com/medsegx/medsegx-code |
| MegaFold | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-megafold` | https://github.com/supercomputing-system-ai-lab/megafold |
| Merlin | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-merlin` | https://github.com/stanfordmimi/merlin |
| Metabuli | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-metabuli` | https://github.com/steineggerlab/metabuli |
| micro-sam | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-micro-sam` | https://github.com/computational-cell-analytics/micro-sam |
| Microsoft Biodiversity | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-microsoft-biodiversity` | https://github.com/microsoft/biodiversity |
| mint | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-mint` | https://github.com/varunullanat/mint |
| MIRA | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-mira` | https://github.com/microsoft/mira |
| mLLMCelltype | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-mllmcelltype` | https://github.com/cafferychen777/mllmcelltype |
| ModelAngelo | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-modelangelo` | https://github.com/3dem/model-angelo |
| Mol-Instructions | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-mol-instructions` | https://github.com/zjunlp/mol-instructions |
| MONAI | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-monai` | https://github.com/project-monai/monai |
| mosaic | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-mosaic` | https://github.com/escalante-bio/mosaic |
| napari | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-napari` | https://github.com/napari/napari |
| NeuralPLexer | `bioinformatics` | BSD-3-Clause-Clear | None | `commercial-safe` | `none` | `ai4s-neuralplexer` | https://github.com/zrqiao/neuralplexer |
| NeuroAI | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-neuroai` | https://github.com/facebookresearch/neuroai |
| Nicheformer | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-nicheformer` | https://github.com/theislab/nicheformer |
| nilearn | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-nilearn` | https://github.com/nilearn/nilearn |
| nnU-Net | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-nnu-net` | https://github.com/mic-dkfz/nnunet |
| Nucleotide Transformer | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-nucleotide-transformer` | https://github.com/instadeepai/nucleotide-transformer |
| NuFold | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-nufold` | https://github.com/kiharalab/nufold |
| NVIDIA Biomedical AI-Q Research Agent | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-nvidia-biomedical-ai-q-research-agen` | https://github.com/nvidia-ai-blueprints/biomedical-aiq-research-agent |
| nvMolKit | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-nvmolkit` | https://github.com/nvidia-bionemo/nvmolkit |
| ODesign | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-odesign` | https://github.com/oteam-ai4s/odesign |
| OmicVerse | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-omicverse` | https://github.com/starlitnightly/omicverse |
| Open Targets | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-open-targets` | https://www.opentargets.org |
| OpenCRISPR | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-opencrispr` | https://github.com/profluent-ai/opencrispr |
| OpenDDE | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-opendde` | https://github.com/aurekaresearch/opendde |
| OpenFold | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openfold` | https://github.com/aqlaboratory/openfold |
| OpenFold3 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openfold3` | https://github.com/aqlaboratory/openfold-3 |
| OpenMed | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openmed` | https://github.com/maziyarpanahi/openmed |
| PLACER | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-placer` | https://github.com/baker-laboratory/placer |
| PlantCV | `bioinformatics` | MPL-2.0 | None | `commercial-safe` | `none` | `ai4s-plantcv` | https://github.com/danforthcenter/plantcv |
| PlantNet | `bioinformatics` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-plantnet` | https://plantnet.org |
| PLIP | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-plip` | https://github.com/pathologyfoundation/plip |
| ProGen3 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-progen3` | https://github.com/profluent-ai/progen3 |
| ProstT5 | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-prostt5` | https://github.com/mheinzinger/prostt5 |
| Proteina | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-proteina` | https://github.com/nvidia-digital-bio/proteina |
| Proteina-Complexa | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-proteina-complexa` | https://github.com/nvidia-digital-bio/proteina-complexa |
| ProteinMPNN | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-proteinmpnn` | https://github.com/dauparas/proteinmpnn |
| Protenix | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-protenix` | https://github.com/bytedance/protenix |
| ProtTrans | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-prottrans` | https://github.com/agemagician/prottrans |
| Prov-GigaPath | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-prov-gigapath` | https://github.com/prov-gigapath/prov-gigapath |
| PXDesign | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pxdesign` | https://github.com/bytedance/pxdesign |
| QuPath | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-qupath` | https://github.com/qupath/qupath |
| RareFold | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-rarefold` | https://github.com/patrickbryant1/rarefold |
| RDKit | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-rdkit` | https://github.com/rdkit/rdkit |
| REINVENT | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-reinvent` | https://github.com/molecularai/reinvent |
| ReQFlow | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-reqflow` | https://github.com/angxiaoyue/reqflow |
| RFantibody | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-rfantibody` | https://github.com/rosettacommons/rfantibody |
| RFdiffusion3 | `bioinformatics` | BSD-3-Clause | Rosetta Commons Academic | `academic-byod` | `non-commercial` | `ai4s-rfdiffusion3` | https://github.com/rosettacommons/rfdiffusion |
| RhoFold+ | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-rhofold` | https://github.com/ml4bio/rhofold |
| RiNALMo | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-rinalmo` | https://github.com/lbcb-sci/rinalmo |
| RNA-FM | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-rna-fm` | https://github.com/ml4bio/rna-fm |
| RNAPro | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-rnapro` | https://github.com/nvidia-digital-bio/rnapro |
| RoseTTAFold-All-Atom | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-rosettafold-all-atom` | https://github.com/baker-laboratory/rosettafold-all-atom |
| Sage | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-sage` | https://github.com/lazear/sage |
| SaProt | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-saprot` | https://github.com/westlake-repl/saprot |
| Scanpy | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-scanpy` | https://github.com/scverse/scanpy |
| scBERT | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-scbert` | https://github.com/tencentailabhealthcare/scbert |
| scDFM | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-scdfm` | https://github.com/ai4science-westlakeu/scdfm |
| scFoundation | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-scfoundation` | https://github.com/biomap-research/scfoundation |
| scGPT | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-scgpt` | https://github.com/bowang-lab/scgpt |
| scPRINT | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-scprint` | https://github.com/cantinilab/scprint |
| scTranslator | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-sctranslator` | https://github.com/tencentailabhealthcare/sctranslator |
| scvi-tools | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-scvi-tools` | https://github.com/scverse/scvi-tools |
| SeFMol | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-sefmol` | https://github.com/ispc-lab/sefmol |
| SimpleFold | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-simplefold` | https://github.com/apple/ml-simplefold |
| SLEAP | `bioinformatics` | BSD-3-Clause-Clear | None | `commercial-safe` | `none` | `ai4s-sleap` | https://github.com/talmolab/sleap |
| SlideChat | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-slidechat` | https://github.com/uni-medical/slidechat |
| snntorch | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-snntorch` | https://github.com/jeshraghian/snntorch |
| SpikeInterface | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-spikeinterface` | https://github.com/spikeinterface/spikeinterface |
| spmind | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-spmind` | https://github.com/tomtommyyuan/spmind |
| Stack | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-stack` | https://github.com/arcinstitute/stack |
| StarDist | `bioinformatics` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-stardist` | https://github.com/stardist/stardist |
| STARLING | `bioinformatics` | LGPL-3.0 | None | `commercial-safe` | `none` | `ai4s-starling` | https://github.com/idptools/starling |
| State | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-state` | https://github.com/arcinstitute/state |
| SwitchCraft | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-switchcraft` | https://github.com/bjing2016/switchcraft |
| Tahoe-x1 | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tahoe-x1` | https://github.com/tahoebio/tahoe-x1 |
| targetdiff | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-targetdiff` | https://github.com/guanjq/targetdiff |
| TITAN | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-titan` | https://github.com/mahmoodlab/titan |
| Topaz | `bioinformatics` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-topaz` | https://github.com/tbepler/topaz |
| TorchDrug | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-torchdrug` | https://github.com/deepgraphlearning/torchdrug |
| TotalSegmentator | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-totalsegmentator` | https://github.com/wasserth/totalsegmentator |
| TranscriptFormer | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-transcriptformer` | https://github.com/czi-ai/transcriptformer |
| TRIBE v2 | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-tribe-v2` | https://github.com/facebookresearch/tribev2 |
| TRIDENT | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-trident` | https://github.com/mahmoodlab/trident |
| TxGemma | `bioinformatics` | Apache-2.0 | Health AI Developer Foundations (Non-Commercial) | `academic-byod` | `non-commercial` | `ai4s-txgemma` | https://huggingface.co/collections/google/txgemma-release-67dd92e931c857d15e4d1e87 |
| UCE | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-uce` | https://github.com/snap-stanford/uce |
| UNI | `bioinformatics` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-uni` | https://github.com/mahmoodlab/uni |
| Uni-Mol | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-uni-mol` | https://github.com/deepmodeling/uni-mol |
| UniBiomed | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-unibiomed` | https://github.com/luffy03/unibiomed |
| VAMB | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-vamb` | https://github.com/rasmussenlab/vamb |
| Virchow | `bioinformatics` | Apache-2.0 | CC-BY-NC-ND-4.0 | `academic-byod` | `non-commercial` | `ai4s-virchow` | https://huggingface.co/paige-ai/Virchow |
| Virdis | `bioinformatics` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-virdis` | https://github.com/thanas-r/virdis |
| VoxTell | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-voxtell` | https://github.com/mic-dkfz/voxtell |
| xfold | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-xfold` | https://github.com/shenggan/xfold |
| Zapbench | `bioinformatics` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-zapbench` | https://github.com/google-research/zapbench |
| ZeroCostDL4Mic | `bioinformatics` | MIT | None | `commercial-safe` | `none` | `ai4s-zerocostdl4mic` | https://github.com/henriqueslab/zerocostdl4mic |
| AiZynthFinder | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-aizynthfinder` | https://github.com/molecularai/aizynthfinder |
| ASE | `chemistry` | LGPL-2.1 | None | `commercial-safe` | `none` | `ai4s-ase` | https://gitlab.com/ase/ase |
| BayBE | `chemistry` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-baybe` | https://github.com/emdgroup/baybe |
| CatGo | `chemistry` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-catgo` | https://github.com/hello-qm/catgo-lrg |
| ChemMCP | `chemistry` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-chemmcp` | https://github.com/osu-nlp-group/chemmcp |
| CP2K | `chemistry` | GPL-2.0 | None | `academic-byod` | `copyleft-review` | `ai4s-cp2k` | https://github.com/cp2k/cp2k |
| DeepMD-kit | `chemistry` | LGPL-3.0 | None | `commercial-safe` | `none` | `ai4s-deepmd-kit` | https://github.com/deepmodeling/deepmd-kit |
| LLM4Chemistry | `chemistry` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-llm4chemistry` | https://github.com/opendfm/llm4chemistry |
| MLatom | `chemistry` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-mlatom` | https://github.com/dralgroup/mlatom |
| MoleCode | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-molecode` | https://github.com/atomflow-ai/molecode |
| Molecular Transformers | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-molecular-transformers` | https://github.com/pschwllr/moleculartransformer |
| NWChem | `chemistry` | Eiffel-2.0 | None | `commercial-safe` | `none` | `ai4s-nwchem` | https://github.com/nwchemgit/nwchem |
| psiflow | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-psiflow` | https://github.com/molmod/psiflow |
| PyLabRobot | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-pylabrobot` | https://github.com/pylabrobot/pylabrobot |
| PySCF | `chemistry` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pyscf` | https://github.com/pyscf/pyscf |
| RoboChem-Flex | `chemistry` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-robochem-flex` | https://github.com/noel-research-group/robochem_flex |
| SchNetPack | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-schnetpack` | https://github.com/atomistic-machine-learning/schnetpack |
| Skala 1.1 | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-skala-1-1` | https://github.com/microsoft/skala |
| SyntheMol | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-synthemol` | https://github.com/swansonk14/synthemol |
| TorchANI | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-torchani` | https://github.com/aiqm/torchani |
| TorchMD-NET | `chemistry` | MIT | None | `commercial-safe` | `none` | `ai4s-torchmd-net` | https://github.com/torchmd/torchmd-net |
| Aardvark Weather | `earth-climate` | CC0-1.0 | None | `commercial-safe` | `none` | `ai4s-aardvark-weather` | https://github.com/anna-allen/aardvark-weather-public |
| AI for Earth | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-ai-for-earth` | https://planetarycomputer.microsoft.com |
| ai-models | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-ai-models` | https://github.com/ecmwf-lab/ai-models |
| Anemoi | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-anemoi` | https://github.com/ecmwf/anemoi-core |
| Aurora | `earth-climate` | MIT | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-aurora` | https://github.com/microsoft/aurora |
| Clay Foundation Model | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-clay-foundation-model` | https://github.com/clay-foundation/model |
| ClimateBench | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-climatebench` | https://github.com/duncanwp/climatebench |
| ClimateKG | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-climatekg` | https://github.com/aayushacharya/climatekg |
| ClimaX | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-climax` | https://github.com/microsoft/climax |
| Earth-Agent | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-earth-agent` | https://github.com/opendatalab/earth-agent |
| Earth-Copilot | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-earth-copilot` | https://github.com/microsoft/planetary-explorer |
| EQTransformer | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-eqtransformer` | https://github.com/smousavi05/eqtransformer |
| FengWu | `earth-climate` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-fengwu` | https://github.com/openearthlab/fengwu |
| FourCastNet | `earth-climate` | BSD-3-Clause | CC-BY-NC-4.0 | `academic-byod` | `non-commercial` | `ai4s-fourcastnet` | https://github.com/nvlabs/fourcastnet |
| FuXi | `earth-climate` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-fuxi` | https://github.com/tpys/fuxi |
| GenCast | `earth-climate` | Apache-2.0 | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-gencast` | https://github.com/google-deepmind/weathernext/tree/main/docs/weathernext1_gen |
| GeoAgent | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-geoagent` | https://github.com/opengeos/geoagent |
| GeoAI | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-geoai` | https://github.com/opengeos/geoai |
| GraphCast | `earth-climate` | Apache-2.0 | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-graphcast` | https://github.com/google-deepmind/weathernext/tree/main/docs/weathernext1_graph |
| NeuralGCM | `earth-climate` | Apache-2.0 | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-neuralgcm` | https://github.com/neuralgcm/neuralgcm |
| NeuralHydrology | `earth-climate` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-neuralhydrology` | https://github.com/neuralhydrology/neuralhydrology |
| NVIDIA Earth-2 | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-nvidia-earth-2` | https://github.com/nvidia/earth2studio |
| OneForecast | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-oneforecast` | https://github.com/yuangao-yg/oneforecast |
| Pangu-Weather | `earth-climate` | Apache-2.0 | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-pangu-weather` | https://github.com/198808xc/pangu-weather |
| PhaseNet | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-phasenet` | https://github.com/ai4eps/phasenet |
| Prithvi WxC | `earth-climate` | Apache-2.0 | Apache-2.0 | `commercial-safe` | `none` | `ai4s-prithvi-wxc` | https://huggingface.co/ibm/prithvi-wxc |
| Prithvi-EO-2.0 | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-prithvi-eo-2-0` | https://github.com/nasa-impact/prithvi-eo-2.0 |
| Satlas | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-satlas` | https://github.com/allenai/satlas |
| segment-geospatial | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-segment-geospatial` | https://github.com/opengeos/segment-geospatial |
| SeisBench | `earth-climate` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-seisbench` | https://github.com/seisbench/seisbench |
| SkySensePlusPlus | `earth-climate` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-skysenseplusplus` | https://github.com/kang-wu/skysenseplusplus |
| Stormer | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-stormer` | https://github.com/tung-nd/stormer |
| TerraMind | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-terramind` | https://github.com/ibm/terramind |
| TerraTorch | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-terratorch` | https://github.com/ibm/terratorch |
| TESSERA | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-tessera` | https://github.com/ucam-eo/tessera |
| TorchGeo | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-torchgeo` | https://github.com/microsoft/torchgeo |
| U-Cast | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-u-cast` | https://github.com/rose-stl-lab/u-cast |
| WeatherBench | `earth-climate` | MIT | None | `commercial-safe` | `none` | `ai4s-weatherbench` | https://github.com/pangeo-data/weatherbench |
| WeatherBench2 | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-weatherbench2` | https://github.com/google-research/weatherbench2 |
| WeatherGenerator | `earth-climate` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-weathergenerator` | https://github.com/ecmwf/weathergenerator |
| WeatherGFT | `earth-climate` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-weathergft` | https://github.com/black-yt/weathergft |
| WeatherNext | `earth-climate` | Apache-2.0 | CC-BY-NC-SA-4.0 | `academic-byod` | `non-commercial` | `ai4s-weathernext` | https://github.com/google-deepmind/weathernext |
| Academic Paper Search | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-academic-paper-search` | https://github.com/wp-a/nature-academic-search |
| Academic Research Skills | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-academic-research-skills` | https://github.com/imbad0202/academic-research-skills |
| AgentSociety | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-agentsociety` | https://github.com/tsinghua-fib-lab/agentsociety |
| Alhazen | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-alhazen` | https://github.com/chanzuckerberg/alhazen |
| arXiv | `general-science` | CC0-1.0 | None | `commercial-safe` | `none` | `ai4s-arxiv` | https://arxiv.org |
| Auto-Empirical-Research-Skills | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-auto-empirical-research-skills` | https://github.com/brycewang-stanford/auto-empirical-research-skills |
| AutoP2C | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-autop2c` | https://github.com/shoushouyu/automated-paper-to-code |
| AutoViz | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-autoviz` | https://github.com/autoviml/autoviz |
| Better BibTeX for Zotero | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-better-bibtex-for-zotero` | https://github.com/retorquere/zotero-better-bibtex |
| BioMCP | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-biomcp` | https://github.com/genomoncology/biomcp |
| BioNeMo Agent Toolkit | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-bionemo-agent-toolkit` | https://github.com/nvidia-bionemo/bionemo-agent-toolkit |
| BioProBench | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-bioprobench` | https://huggingface.co/datasets/GreatCaptainNemo/BioProBench |
| bioSkills | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-bioskills` | https://github.com/gptomics/bioskills |
| BrainPilot | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-brainpilot` | https://github.com/neuroaihub/brainpilot |
| celsus | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-celsus` | https://github.com/0ywfe/celsus |
| Chart-to-Text Datasets | `general-science` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-chart-to-text-datasets` | https://github.com/vis-nlp/chart-to-text |
| ChartAssistant / ChartAst | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-chartassistant-chartast` | https://github.com/opengvlab/chartast |
| ChartCoder | `general-science` | Unspecified | Unspecified | `academic-byod` | `license-verification` | `ai4s-chartcoder` | https://github.com/thunlp/chartcoder |
| Chat2Plot | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-chat2plot` | https://github.com/nyanp/chat2plot |
| Claude Prism | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-claude-prism` | https://github.com/delibae/claude-prism |
| Claude Scholar | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-claude-scholar` | https://github.com/galaxy-dawn/claude-scholar |
| Claude Scientific Skills | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-claude-scientific-skills` | https://github.com/k-dense-ai/claude-scientific-skills |
| CORE | `general-science` | CC-BY-4.0 | None | `commercial-safe` | `none` | `ai4s-core` | https://core.ac.uk |
| DeepAnalyze | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-deepanalyze` | https://github.com/ruc-datalab/deepanalyze |
| Dr. Claw | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-dr-claw` | https://github.com/openlair/dr-claw |
| EDSL | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-edsl` | https://github.com/expectedparrot/edsl |
| Flint | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-flint` | https://github.com/microsoft/flint-chart |
| GABRIEL | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-gabriel` | https://github.com/openai/gabriel |
| GDM Science Skills | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-gdm-science-skills` | https://github.com/google-deepmind/science-skills |
| Jupyter AI | `general-science` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-jupyter-ai` | https://github.com/jupyterlab/jupyter-ai |
| K-Dense BYOK | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-k-dense-byok` | https://github.com/k-dense-ai/k-dense-byok |
| Label Studio | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-label-studio` | https://github.com/heartexlabs/label-studio |
| Lacuna Research MCP | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-lacuna-research-mcp` | https://github.com/tiptreesystems/lacuna-research-mcp |
| llm-for-zotero | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-llm-for-zotero` | https://github.com/yilewang/llm-for-zotero |
| MATLAB Agentic Toolkit | `general-science` | BSD-2-Clause | None | `commercial-safe` | `none` | `ai4s-matlab-agentic-toolkit` | https://github.com/matlab/matlab-agentic-toolkit |
| MedgeClaw | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-medgeclaw` | https://github.com/xjtulyc/medgeclaw |
| Medical Research Skills | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-medical-research-skills` | https://github.com/aipoch/medical-research-skills |
| Notebook Intelligence | `general-science` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-notebook-intelligence` | https://github.com/notebook-intelligence/notebook-intelligence |
| Obsidian Smart Connections | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-obsidian-smart-connections` | https://github.com/brianpetro/obsidian-smart-connections |
| OmicsClaw | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-omicsclaw` | https://github.com/tiangzlab/omicsclaw |
| Open Science | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-open-science-aipoch` | https://github.com/aipoch/open-science |
| open-science | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-open-science` | https://github.com/ai4s-research/open-science |
| OpenAI4S | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-openai4s` | https://github.com/pku-yuangroup/openai4s |
| OpenAlex | `general-science` | CC0-1.0 | None | `commercial-safe` | `none` | `ai4s-openalex` | https://openalex.org |
| OpenBioMed | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-openbiomed` | https://github.com/pharmolix/openbiomed |
| OpenScience | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openscience` | https://github.com/synthetic-sciences/openscience |
| OpenScientist | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openscientist` | https://github.com/openscientist-io/openscientist |
| Orkas | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-orkas` | https://github.com/orkas-ai/orkas |
| PandasAI | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-pandasai` | https://github.com/sinaptik-ai/pandas-ai |
| paper-search-mcp | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-paper-search-mcp` | https://github.com/openags/paper-search-mcp |
| Paper2Agent | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-paper2agent` | https://github.com/jmiao24/paper2agent |
| Paper2Code | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paper2code` | https://github.com/going-doer/paper2code |
| PapersGPT for Zotero | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-papersgpt-for-zotero` | https://github.com/papersgpt/papersgpt-for-zotero |
| PaperSpine | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-paperspine` | https://github.com/wubing2023/paperspine |
| PaSa | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pasa` | https://github.com/bytedance/pasa |
| Qinyan Academic Skills | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-qinyan-academic-skills` | https://github.com/leonchaox/qinyan-academic-skills |
| Research Agent Skills | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-research-agent-skills` | https://github.com/kalarislabs/research-agent-skills |
| ScholarAIO | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-scholaraio` | https://github.com/zimoliao/scholaraio |
| ScholarCopilot | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-scholarcopilot` | https://github.com/tiger-ai-lab/scholarcopilot |
| Science Superpowers | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-science-superpowers` | https://github.com/k-dense-ai/science-superpowers |
| Scientific Agent Skills | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-scientific-agent-skills` | https://github.com/k-dense-ai/scientific-agent-skills |
| SciWrite | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-sciwrite` | https://github.com/labarba/sciwrite |
| Semantic Scholar | `general-science` | ODC-By-1.0 | None | `commercial-safe` | `none` | `ai4s-semantic-scholar` | https://www.semanticscholar.org |
| SixSentences | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-sixsentences` | https://github.com/sixsentences/sixsentences |
| SkillOpt | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-skillopt` | https://github.com/microsoft/skillopt |
| Snorkel | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-snorkel` | https://github.com/snorkel-team/snorkel |
| StructEval | `general-science` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-structeval` | https://github.com/tiger-ai-lab/structeval |
| SummarizePaper | `general-science` | MIT | None | `commercial-safe` | `none` | `ai4s-summarizepaper` | https://github.com/summarizepaper/summarizepaper |
| ToolMaker | `general-science` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-toolmaker` | https://github.com/katherlab/toolmaker |
| Wisp Science | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-wisp-science` | https://github.com/xuzhougeng/wisp-science |
| Zotero-GPT | `general-science` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-zotero-gpt` | https://github.com/muisedestiny/zotero-gpt |
| AI Multi-Agent Presentation Builder | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-ai-multi-agent-presentation-builder` | https://github.com/azure-samples/ai-multi-agent-presentation-builder |
| Auto-Slides | `literature-knowledge` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-auto-slides` | https://github.com/westlake-agi-lab/auto-slides |
| Awesome-LLM-KG | `literature-knowledge` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-awesome-llm-kg` | https://github.com/rmanluo/awesome-llm-kg |
| Chandra OCR 2 | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-chandra-ocr-2` | https://github.com/datalab-to/chandra |
| DeepReviewer-v2 | `literature-knowledge` | MIT | MIT | `commercial-safe` | `none` | `ai4s-deepreviewer-v2` | https://github.com/researai/deepreviewer-v2 |
| Docling | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-docling` | https://github.com/docling-project/docling |
| GraphGen | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-graphgen` | https://github.com/open-sciencelab/graphgen |
| GROBID | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-grobid` | https://github.com/kermitt2/grobid |
| IBM Data Prep Kit: PDF→Parquet | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-ibm-data-prep-kit-pdf-parquet` | https://github.com/data-prep-kit/data-prep-kit |
| iText2KG | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-itext2kg` | https://github.com/auvalab/itext2kg |
| KoPA | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-kopa` | https://github.com/zjukg/kopa |
| Marker | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-marker` | https://github.com/datalab-to/marker |
| MinerU | `literature-knowledge` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-mineru` | https://github.com/opendatalab/mineru |
| MinerU-Diffusion | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-mineru-diffusion` | https://github.com/opendatalab/mineru-diffusion |
| Mozilla document-to-markdown | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-mozilla-document-to-markdown` | https://github.com/mozilla-ai/document-to-markdown |
| mPLUG-PaperOwl | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-mplug-paperowl` | https://github.com/x-plug/mplug-docowl |
| Nougat | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-nougat` | https://github.com/facebookresearch/nougat |
| olmOCR | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-olmocr` | https://github.com/allenai/olmocr |
| OpenAIReview | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-openaireview` | https://github.com/chicagohai/openaireview |
| OpenDataLoader PDF | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-opendataloader-pdf` | https://github.com/opendataloader-project/opendataloader-pdf |
| OpenScholar | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openscholar` | https://github.com/akariasai/openscholar |
| PaddleOCR 3.0 | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paddleocr-3-0` | https://github.com/paddlepaddle/paddleocr |
| paper-reviewer | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paper-reviewer` | https://github.com/deep-diver/paper-reviewer |
| Paper2All | `literature-knowledge` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-paper2all` | https://github.com/yuhangchen1/paper2all |
| Paper2Poster | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-paper2poster` | https://github.com/paper2poster/paper2poster |
| paper2slides | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-paper2slides` | https://github.com/takashiishida/paper2slides |
| Paper2Video | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-paper2video` | https://github.com/showlab/paper2video |
| PaperBanana | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paperbanana` | https://github.com/dwzhu-pku/paperbanana |
| PaperFold | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paperfold` | https://github.com/chenxiachan/paperfold |
| PaperQA2 | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paperqa2` | https://github.com/future-house/paper-qa |
| PaperToSlides | `literature-knowledge` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-papertoslides` | https://github.com/jxtse/papertoslides |
| PDF-Extract-Kit | `literature-knowledge` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-pdf-extract-kit` | https://github.com/opendatalab/pdf-extract-kit |
| pdf2slides | `literature-knowledge` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-pdf2slides` | https://github.com/ha0ranyu/pdf2slides |
| PDFFigures2 | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pdffigures2` | https://github.com/allenai/pdffigures2 |
| PPTAgent | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-pptagent` | https://github.com/icip-cas/pptagent |
| S2ORC doc2json | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-s2orc-doc2json` | https://github.com/allenai/s2orc-doc2json |
| SciAtlas | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-sciatlas` | https://github.com/zjunlp/sciatlas |
| Science-Parse / SPv2 | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-science-parse-spv2` | https://github.com/allenai/science-parse |
| scispacy | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-scispacy` | https://github.com/allenai/scispacy |
| SlideDeck AI | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-slidedeck-ai` | https://github.com/barun-saha/slide-deck-ai |
| STORM | `literature-knowledge` | MIT | None | `commercial-safe` | `none` | `ai4s-storm` | https://github.com/stanford-oval/storm |
| TableBank | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tablebank` | https://github.com/doc-analysis/tablebank |
| Unstructured | `literature-knowledge` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-unstructured` | https://github.com/unstructured-io/unstructured |
| Valsci | `literature-knowledge` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-valsci` | https://github.com/bricee98/valsci |
| All-atom Diffusion Transformers | `materials` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-all-atom-diffusion-transformers` | https://github.com/facebookresearch/all-atom-diffusion-transformer |
| Allegro | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-allegro` | https://github.com/mir-group/allegro |
| CHGNet | `materials` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-chgnet` | https://github.com/cedergrouphub/chgnet |
| Crystal Graph CNNs | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-crystal-graph-cnns` | https://github.com/txie-93/cgcnn |
| FAIRChem | `materials` | MIT | CC-BY-NC-4.0 | `academic-byod` | `non-commercial` | `ai4s-fairchem` | https://github.com/fair-chem/fairchem |
| GNoME | `materials` | Apache-2.0 | CC-BY-NC-4.0 | `academic-byod` | `non-commercial` | `ai4s-gnome` | https://github.com/google-deepmind/materials_discovery |
| graph-pes | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-graph-pes` | https://github.com/vldgroup/graph-pes |
| JARVIS | `materials` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-jarvis` | https://github.com/usnistgov/jarvis |
| LAMMPS | `materials` | GPL-2.0 | None | `academic-byod` | `copyleft-review` | `ai4s-lammps` | https://github.com/lammps/lammps |
| LLaMat | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-llamat` | https://github.com/m3rg-iitd/llamat |
| MACE | `materials` | MIT | MIT | `commercial-safe` | `none` | `ai4s-mace` | https://github.com/acesuit/mace |
| MatBench | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-matbench` | https://github.com/materialsproject/matbench |
| matgl | `materials` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-matgl` | https://github.com/materialyzeai/matgl |
| matminer | `materials` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-matminer` | https://github.com/hackingmaterials/matminer |
| MatterGen | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-mattergen` | https://github.com/microsoft/mattergen |
| MatterSim | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-mattersim` | https://github.com/microsoft/mattersim |
| NequIP | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-nequip` | https://github.com/mir-group/nequip |
| Nequix | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-nequix` | https://github.com/atomicarchitects/nequix |
| NVIDIA ALCHEMI Toolkit | `materials` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-nvidia-alchemi-toolkit` | https://github.com/nvidia/nvalchemi-toolkit |
| ORB | `materials` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-orb` | https://github.com/orbital-materials/orb-models |
| pymatgen | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-pymatgen` | https://github.com/materialsproject/pymatgen |
| Quantum ESPRESSO | `materials` | GPL-2.0 | None | `academic-byod` | `copyleft-review` | `ai4s-quantum-espresso` | https://github.com/qef/q-e |
| SevenNet | `materials` | MIT | None | `commercial-safe` | `none` | `ai4s-sevennet` | https://github.com/mdil-snu/sevennet |
| UMA | `materials` | MIT | FAIR Research License (Non-Commercial) | `academic-byod` | `non-commercial` | `ai4s-uma` | https://huggingface.co/facebook/UMA |
| AION | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-aion` | https://github.com/polymathicai/aion |
| AstroCLIP | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-astroclip` | https://github.com/polymathicai/astroclip |
| AstroPy | `physics-astronomy` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-astropy` | https://github.com/astropy/astropy |
| DeepQMC | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-deepqmc` | https://github.com/deepqmc/deepqmc |
| DeepSphere | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-deepsphere` | https://github.com/deepsphere/deepsphere-pytorch |
| DiffPhysDrone | `physics-astronomy` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-diffphysdrone` | https://github.com/henryhuyu/diffphysdrone |
| DINGO | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-dingo` | https://github.com/dingo-gw/dingo |
| Equiformer | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-equiformer` | https://github.com/atomicarchitects/equiformer |
| EquiformerV2 | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-equiformerv2` | https://github.com/atomicarchitects/equiformer_v2 |
| EquiformerV3 | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-equiformerv3` | https://github.com/atomicarchitects/equiformer_v3 |
| exoplanet | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-exoplanet` | https://github.com/exoplanet-dev/exoplanet |
| FermiNet | `physics-astronomy` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-ferminet` | https://github.com/google-deepmind/ferminet |
| Gaia Archive | `physics-astronomy` | CC-BY-SA-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-gaia-archive` | https://gea.esac.esa.int/archive |
| GeoPT | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-geopt` | https://github.com/physics-scaling/geopt |
| GraphNeT | `physics-astronomy` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-graphnet` | https://github.com/graphnet-team/graphnet |
| JAX-MD | `physics-astronomy` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-jax-md` | https://github.com/jax-md/jax-md |
| ML4GW | `physics-astronomy` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-ml4gw` | https://github.com/ml4gw/ml4gw |
| MuJoCo | `physics-astronomy` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-mujoco` | https://github.com/google-deepmind/mujoco |
| NetKet | `physics-astronomy` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-netket` | https://github.com/netket/netket |
| ParT / Particle Transformer | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-part-particle-transformer` | https://github.com/jet-universe/particle_transformer |
| TORAX | `physics-astronomy` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-torax` | https://github.com/google-deepmind/torax |
| Walrus | `physics-astronomy` | MIT | None | `commercial-safe` | `none` | `ai4s-walrus` | https://github.com/polymathicai/walrus |
| Academic Commercialization Agent | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-academic-commercialization-agent` | https://github.com/shuxiachai/academic-commercialization-agent |
| Agent Laboratory | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-agent-laboratory` | https://github.com/samuelschmidgall/agentlaboratory |
| AgentReview | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-agentreview` | https://github.com/ahren09/agentreview |
| AI CFD Scientist | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-ai-cfd-scientist` | https://github.com/csml-rpi/ai-cfd-scientist |
| AI-Researcher | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-ai-researcher` | https://github.com/hkuds/ai-researcher |
| ai4s-skills | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-ai4s-skills` | https://github.com/ai4s-research/ai4s-skills |
| AIDE | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-aide` | https://github.com/wecoai/aideml |
| AIRS-Bench | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-airs-bench` | https://github.com/facebookresearch/airs-bench |
| AlphaDev | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-alphadev` | https://github.com/google-deepmind/alphadev |
| AlphaGeometry | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-alphageometry` | https://github.com/google-deepmind/alphageometry |
| AlphaResearch | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-alpharesearch` | https://github.com/answers111/alpha-research |
| AlphaTensor | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-alphatensor` | https://github.com/google-deepmind/alphatensor |
| ARA | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-ara` | https://github.com/ara-labs/agent-native-research-artifact |
| Arbor | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-arbor` | https://github.com/ruc-nlpir/arbor |
| ARIS | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-aris` | https://github.com/wanshuiyin/auto-claude-code-research-in-sleep |
| ASI-Arch | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-asi-arch` | https://github.com/gair-nlp/asi-arch |
| ATHENA-R1 | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-athena-r1` | https://github.com/mims-harvard/athena |
| autoresearch | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-autoresearch` | https://github.com/karpathy/autoresearch |
| AutoResearchClaw | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-autoresearchclaw` | https://github.com/aiming-lab/autoresearchclaw |
| AutoScientists | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-autoscientists` | https://github.com/mims-harvard/autoscientists |
| Aviary | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-aviary` | https://github.com/future-house/aviary |
| BioAgents | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-bioagents` | https://github.com/bio-xyz/bioagents |
| BioDiscoveryAgent | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-biodiscoveryagent` | https://github.com/snap-stanford/biodiscoveryagent |
| Biomni | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-biomni` | https://github.com/snap-stanford/biomni |
| BuildArena | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-buildarena` | https://github.com/ai4science-westlakeu/buildarena |
| Camyla | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-camyla` | https://github.com/yifangao112/camyla |
| ChemCrow | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-chemcrow` | https://github.com/ur-whitelab/chemcrow-public |
| Claude Science for Windows | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-claude-science-for-windows` | https://github.com/jwm0203/claude-science-for-win |
| ClawBio | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-clawbio` | https://github.com/clawbio/clawbio |
| CodeScientist | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-codescientist` | https://github.com/allenai/codescientist |
| CORAL | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-coral` | https://github.com/human-agent-society/coral |
| CSSwitch | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-csswitch` | https://github.com/superjj007/csswitch |
| CSSwitch Linux | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-csswitch-linux` | https://github.com/yuntaoovo/csswitch-linux |
| Curie | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-curie` | https://github.com/just-curieous/curie |
| Darwin Gödel Machine | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-darwin-godel-machine` | https://github.com/jennyzzt/dgm |
| DeepScience | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-deepscience` | https://github.com/huang-sh/deepscience |
| DeepScientist | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-deepscientist` | https://github.com/researai/deepscientist |
| DeepSeek-Prover-V2 | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-deepseek-prover-v2` | https://github.com/deepseek-ai/deepseek-prover-v2 |
| Denario | `scientific-agents` | GPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-denario` | https://github.com/astropilot-ai/denario |
| EvoMaster | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-evomaster` | https://github.com/sjtu-sai-agents/evomaster |
| EvoScientist | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-evoscientist` | https://github.com/evoscientist/evoscientist |
| FAROS | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-faros` | https://github.com/opennswm-lab/faros |
| Foam-Agent | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-foam-agent` | https://github.com/csml-rpi/foam-agent |
| freephdlabor | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-freephdlabor` | https://github.com/ltjed/freephdlabor |
| FunSearch | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-funsearch` | https://github.com/google-deepmind/funsearch |
| Get Physics Done | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-get-physics-done` | https://github.com/psi-oss/get-physics-done |
| Goedel-Prover-V2 | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-goedel-prover-v2` | https://github.com/goedel-lm/goedel-prover-v2 |
| Imbue Catalyst | `scientific-agents` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-imbue-catalyst` | https://github.com/imbue-ai/catalyst |
| InternAgent | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-internagent` | https://github.com/alpha-innovator/internagent |
| InternAgentS | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-internagents` | https://github.com/qzzqzzb/openclaudescience |
| Kaimen-Inc / Co-Scientist | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-kaimen-inc-co-scientist` | https://github.com/kaimen-inc/co-scientist |
| LabClaw | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-labclaw` | https://github.com/wu-yc/labclaw |
| Lean Copilot | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-lean-copilot` | https://github.com/lean-dojo/leancopilot |
| LeanDojo | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-leandojo` | https://github.com/lean-dojo/leandojo |
| LLM-Peer-Review | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-llm-peer-review` | https://github.com/vijaygkr/llm-peer-review |
| LLNL Open AI Co-Scientist | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-llnl-open-ai-co-scientist` | https://github.com/llnl/open-ai-co-scientist |
| MathCode | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-mathcode` | https://github.com/math-ai-org/mathcode |
| MLE-Bench | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-mle-bench` | https://github.com/openai/mle-bench |
| MOOSE | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-moose` | https://github.com/zongliny/moose |
| Motif | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-motif` | https://github.com/jvogan/motif |
| NanoResearch | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-nanoresearch` | https://github.com/openraiser/nanoresearch |
| NewtonBench | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-newtonbench` | https://github.com/hkust-knowcomp/newtonbench |
| Open Coscientist Agents (LangGraph) | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-open-coscientist-agents-langgraph` | https://github.com/conradry/open-coscientist-agents |
| Open Engineer | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-open-engineer` | https://github.com/svd-ai-lab/sim-cli |
| OpenEvolve | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openevolve` | https://github.com/algorithmicsuperintelligence/openevolve |
| PantheonOS | `scientific-agents` | BSD-2-Clause | None | `commercial-safe` | `none` | `ai4s-pantheonos` | https://github.com/aristoteleo/pantheonos |
| PaperBench | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-paperbench` | https://github.com/openai/preparedness/tree/main/project/paperbench |
| PaperGuru | `scientific-agents` | Non-Commercial | None | `academic-byod` | `non-commercial` | `ai4s-paperguru` | https://github.com/autotrustai/paperguru-benchmark |
| POPPER | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-popper` | https://github.com/snap-stanford/popper |
| Principia | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-principia` | https://pypi.org/project/principia-ai |
| RD-Agent | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-rd-agent` | https://github.com/microsoft/rd-agent |
| ResearchClawBench | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-researchclawbench` | https://github.com/internscience/researchclawbench |
| ResearchStudio | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-researchstudio` | https://github.com/microsoft/researchstudio |
| Robin | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-robin` | https://github.com/future-house/robin |
| Runcell Science | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-runcell-science` | https://github.com/runcell-ai/runcell-science |
| Scholar Loop | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-scholar-loop` | https://github.com/renee-jia/scholar-loop |
| SciAgents | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-sciagents` | https://github.com/lamm-mit/sciagentsdiscovery |
| SciBench | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-scibench` | https://github.com/mandyyyyii/scibench |
| SciCode | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-scicode` | https://github.com/scicode-bench/scicode |
| Science-Star | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-science-star` | https://github.com/ustc-ai4science/science-star |
| ScienceAgentBench | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-scienceagentbench` | https://github.com/osu-nlp-group/scienceagentbench |
| ScienceBoard | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-scienceboard` | https://github.com/os-copilot/scienceboard |
| ScienceClaw | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-scienceclaw` | https://github.com/beita6969/scienceclaw |
| SkyDiscover | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-skydiscover` | https://github.com/skydiscover-ai/skydiscover |
| SR-Scientist | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-sr-scientist` | https://github.com/gair-nlp/sr-scientist |
| SRAgent | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-sragent` | https://github.com/arcinstitute/sragent |
| STAgent | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-stagent` | https://github.com/liulab-bioelectronics-harvard/stagent |
| Station | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-station` | https://github.com/dualverse-ai/station |
| Swarms AI-CoScientist | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-swarms-ai-coscientist` | https://github.com/the-swarm-corporation/ai-coscientist |
| Ten Proofs | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-ten-proofs` | https://github.com/openai/ten-proofs |
| Terminal-Bench Science | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-terminal-bench-science` | https://github.com/harbor-framework/terminal-bench-science |
| The AI Scientist | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-the-ai-scientist` | https://github.com/sakanaai/ai-scientist |
| The AI Scientist v2 | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-the-ai-scientist-v2` | https://github.com/sakanaai/ai-scientist-v2 |
| ToolUniverse | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tooluniverse` | https://github.com/mims-harvard/tooluniverse |
| TorchLean | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-torchlean` | https://github.com/lean-dojo/torchlean |
| TxAgent | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-txagent` | https://github.com/mims-harvard/txagent |
| UniScientist | `scientific-agents` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-uniscientist` | https://github.com/unipat-ai/uniscientist |
| Virtual Lab | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-virtual-lab` | https://github.com/zou-group/virtual-lab |
| XScientist | `scientific-agents` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-xscientist` | https://github.com/smileformylove/xscientist |
| Zephyrus | `scientific-agents` | MIT | None | `commercial-safe` | `none` | `ai4s-zephyrus` | https://github.com/rose-stl-lab/zephyrus |
| Aedifex | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-aedifex` | https://github.com/tangsy/aedifex |
| AgentFEM | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-agentfem` | https://github.com/haoming-luo/agentfem |
| AI Can Learn Scientific Taste | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-ai-can-learn-scientific-taste` | https://github.com/tongjingqi/ai-can-learn-scientific-taste |
| AI2BMD | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-ai2bmd` | https://github.com/microsoft/ai2bmd |
| Alloy | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-alloy` | https://github.com/argonrobotics-ai/alloy |
| AntAngelMed | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-antangelmed` | https://github.com/medaibase/antangelmed |
| BioGPT | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-biogpt` | https://github.com/microsoft/biogpt |
| BioNeMo Framework | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-bionemo-framework` | https://github.com/nvidia/bionemo-framework |
| BioNeMo Recipes | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-bionemo-recipes` | https://github.com/nvidia-bionemo/bionemo-recipes |
| Catalyst.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-catalyst-jl` | https://github.com/sciml/catalyst.jl |
| ChemGPT | `sciml-compute` | MIT | MIT | `commercial-safe` | `none` | `ai4s-chemgpt` | https://huggingface.co/ncfrey/ChemGPT-1.2B |
| Chronos | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-chronos` | https://github.com/amazon-science/chronos-forecasting |
| Circuit Training / AlphaChip | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-circuit-training-alphachip` | https://github.com/google-research/circuit_training |
| DeepInnovator | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-deepinnovator` | https://github.com/hkuds/deepinnovator |
| DeepInverse | `sciml-compute` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-deepinverse` | https://github.com/deepinv/deepinv |
| DeepONet | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-deeponet` | https://github.com/lululxvi/deeponet |
| DeepXDE | `sciml-compute` | LGPL-2.1 | None | `commercial-safe` | `none` | `ai4s-deepxde` | https://github.com/lululxvi/deepxde |
| DGL | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-dgl` | https://github.com/dmlc/dgl |
| DiffEqFlux.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-diffeqflux-jl` | https://github.com/sciml/diffeqflux.jl |
| DifferentialEquations.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-differentialequations-jl` | https://github.com/sciml/differentialequations.jl |
| diffrax | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-diffrax` | https://github.com/patrick-kidger/diffrax |
| e3nn | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-e3nn` | https://github.com/e3nn/e3nn |
| exponax | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-exponax` | https://github.com/ceyron/exponax |
| Flux.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-flux-jl` | https://github.com/fluxml/flux.jl |
| Fourier Neural Operator | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-fourier-neural-operator` | https://github.com/neuraloperator/neuraloperator |
| Galactica | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-galactica` | https://github.com/paperswithcode/galai |
| GAOT | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-gaot` | https://github.com/camlab-ethz/gaot |
| Genesis World | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-genesis-world` | https://github.com/genesis-embodied-ai/genesis |
| GPUMD | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-gpumd` | https://github.com/brucefan1983/gpumd |
| HuatuoGPT-o1 | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-huatuogpt-o1` | https://github.com/freedomintelligence/huatuogpt-o1 |
| IBM FM4M | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-ibm-fm4m` | https://github.com/ibm/materials |
| Intern-S1 | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-intern-s1` | https://github.com/internlm/intern-s1 |
| Jacobian | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-jacobian` | https://github.com/morluto/jacobian |
| JAX | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-jax` | https://github.com/jax-ml/jax |
| JAX-CFD | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-jax-cfd` | https://github.com/google/jax-cfd |
| JEPA-Anything | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-jepa-anything` | https://github.com/gen-verse/jepa-anything |
| kicad-happy | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-kicad-happy` | https://github.com/aklofas/kicad-happy |
| Llemma | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-llemma` | https://github.com/eleutherai/math-lm |
| LLM-SR | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-llm-sr` | https://github.com/deep-symbolic-mathematics/llm-sr |
| LOGOS | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-logos` | https://github.com/logos-hub/logos |
| MDAnalysis | `sciml-compute` | LGPL-2.1 | None | `commercial-safe` | `none` | `ai4s-mdanalysis` | https://github.com/mdanalysis/mdanalysis |
| Med-Gemma | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-med-gemma` | https://github.com/google-health/medgemma |
| mlcolvar | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-mlcolvar` | https://github.com/luigibonati/mlcolvar |
| ModelingToolkit.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-modelingtoolkit-jl` | https://github.com/sciml/modelingtoolkit.jl |
| Moirai-MoE | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-moirai-moe` | https://github.com/salesforceairesearch/uni2ts |
| Moment | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-moment` | https://github.com/moment-timeseries-foundation-model/moment |
| Nano World Model | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-nano-world-model` | https://github.com/simchowitzlabpublic/nano-world-model |
| NeuralPDE.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-neuralpde-jl` | https://github.com/sciml/neuralpde.jl |
| NeuroMANCER | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-neuromancer` | https://github.com/pnnl/neuromancer |
| Newton | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-newton` | https://github.com/newton-physics/newton |
| Noether | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-noether` | https://github.com/emmi-ai/noether |
| NumPy | `sciml-compute` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-numpy` | https://github.com/numpy/numpy |
| NVIDIA PhysicsNeMo | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-nvidia-physicsnemo` | https://github.com/nvidia/physicsnemo |
| NVIDIA Warp | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-nvidia-warp` | https://github.com/nvidia/warp |
| OpenConstructionERP | `sciml-compute` | AGPL-3.0 | None | `academic-byod` | `copyleft-review` | `ai4s-openconstructionerp` | https://github.com/datadrivenconstruction/openconstructionerp |
| OpenFermion | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-openfermion` | https://github.com/quantumlib/openfermion |
| OpenMM | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-openmm` | https://github.com/openmm/openmm |
| Optimization.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-optimization-jl` | https://github.com/sciml/optimization.jl |
| PaddleScience | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-paddlescience` | https://github.com/paddlepaddle/paddlescience |
| PennyLane | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pennylane` | https://github.com/pennylaneai/pennylane |
| PhiFlow | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-phiflow` | https://github.com/tum-pbs/phiflow |
| PINA | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-pina` | https://github.com/mathlab/pina |
| PINNs | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-pinns` | https://github.com/maziarraissi/pinns |
| Poseidon | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-poseidon` | https://github.com/camlab-ethz/poseidon |
| PSRN | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-psrn` | https://github.com/x66ccff/psrn |
| PyDMD | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-pydmd` | https://github.com/pydmd/pydmd |
| pykan | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-pykan` | https://github.com/kindxiaoming/pykan |
| PyMC | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pymc` | https://github.com/pymc-devs/pymc |
| PySINDy | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-pysindy` | https://github.com/dynamicslab/pysindy |
| PySR | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-pysr` | https://github.com/milescranmer/pysr |
| PyTorch | `sciml-compute` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-pytorch` | https://github.com/pytorch/pytorch |
| PyTorch Geometric | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-pytorch-geometric` | https://github.com/pyg-team/pytorch_geometric |
| Qiskit | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-qiskit` | https://github.com/qiskit/qiskit |
| sbi | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-sbi` | https://github.com/sbi-dev/sbi |
| SciANN | `sciml-compute` | Unspecified | None | `academic-byod` | `license-verification` | `ai4s-sciann` | https://github.com/sciann/sciann |
| Scikit-learn | `sciml-compute` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-scikit-learn` | https://github.com/scikit-learn/scikit-learn |
| SciMLBenchmarks.jl | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-scimlbenchmarks-jl` | https://github.com/sciml/scimlbenchmarks.jl |
| SciPy | `sciml-compute` | BSD-3-Clause | None | `commercial-safe` | `none` | `ai4s-scipy` | https://github.com/scipy/scipy |
| SO3LR | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-so3lr` | https://github.com/general-molecular-simulations/so3lr |
| StructureClaw | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-structureclaw` | https://github.com/structureclaw/structureclaw |
| TabFM | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tabfm` | https://github.com/google-research/tabfm |
| TabPFN | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tabpfn` | https://github.com/priorlabs/tabpfn |
| Tadpole | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tadpole` | https://github.com/tum-pbs/tadpole |
| TensorFlow | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tensorflow` | https://github.com/tensorflow/tensorflow |
| TensorMesh | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tensormesh` | https://github.com/camlab-ethz/tensormesh |
| Tesseract Core | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-tesseract-core` | https://github.com/pasteurlabs/tesseract-core |
| TimesFM | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-timesfm` | https://github.com/google-research/timesfm |
| torchdiffeq | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-torchdiffeq` | https://github.com/rtqichen/torchdiffeq |
| torchdyn | `sciml-compute` | Apache-2.0 | None | `commercial-safe` | `none` | `ai4s-torchdyn` | https://github.com/diffeqml/torchdyn |
| TorchMD | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-torchmd` | https://github.com/torchmd/torchmd |
| TorchQuantum | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-torchquantum` | https://github.com/mit-han-lab/torchquantum |
| TorchSim | `sciml-compute` | MIT | None | `commercial-safe` | `none` | `ai4s-torchsim` | https://github.com/torchsim/torch-sim |
