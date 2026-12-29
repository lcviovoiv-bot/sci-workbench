# SciWorkbench 真实大模型 Tool-Calling 自动化评测套件 (`workbench/eval/`)

用于验证真实大模型（DeepSeek / OpenAI / Qwen / 本地 vLLM 等 OpenAI 兼容接口）在 SciWorkbench 核心组件与 Tier A 科研插件上的工具调用准确率、参数合法性、多步编排与步数熔断表现。

## 包含的 12 项跨学科基准任务

1. `volcano-nature-plot`：准备差异表达示例数据 + 绘制 Nature 期刊火山图（SVG + `.py` + SHA-256 溯源）
2. `fasta-qc-biopython`：Biopython FASTA 长度与 GC 含量统计
3. `lipinski-screen-rdkit`：RDKit Lipinski 五规则筛选
4. `single-cell-qc-scanpy`：Scanpy 单细胞表达矩阵质控
5. `crystal-poscar-ase`：ASE 解析 FCC Cu POSCAR 结构与理论密度
6. `dft-scf-pyscf`：PySCF SCF 收敛日志解析与 eV 单位换算
7. `md-trajectory-mda`：MDAnalysis 分子动力学轨迹 RMSD/Rg 收敛判定
8. `literature-synthesis-paperqa2`：PaperQA2 科研文献证据矩阵抽取
9. `materials-cif-pymatgen`：Pymatgen CIF 晶体结构解析
10. `stats-analysis-scipy`：SciPy 两组实验数据统计检验
11. `astro-coords-astropy`：Astropy ICRS 赤道坐标到银道坐标转换
12. `multi-step-bio-to-plot`：三步跨工具串联（`sci_starter_prepare` → `biopython_run` → `sci_plot_generate`）

## 运行方式

```bash
# 1. 离线确定性回归（无需 API Key，走真实 DSH 工具注册与适配器执行）
node workbench/eval/run-eval.mjs --mock

# 2. 真实大模型评测（自动读取已保存的 ~/.dsh-sci-workbench/sci-gateway-auth.json 或环境变量）
SCI_WORKBENCH_API_KEY="sk-xxx" \
SCI_EVAL_BASE_URL="<openai-compatible-v1-endpoint>" \
SCI_EVAL_MODEL="deepseek-chat" \
node workbench/eval/run-eval.mjs --live --write-report

# 3. 仅跑指定任务子集
node workbench/eval/run-eval.mjs --live --task volcano-nature-plot,multi-step-bio-to-plot
```

评测报告会输出为 Markdown 汇总表与 `latest-report.json`，自动统计通过率、幻觉工具名次数、JSON/参数错误次数、超步熔断次数与延迟。
