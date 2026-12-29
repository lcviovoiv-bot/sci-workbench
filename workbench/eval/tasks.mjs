/**
 * 12 representative cross-discipline scientific tasks for evaluating real LLM
 * tool calling against SciWorkbench core bundles and Tier A executable plugins.
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'

const SAMPLE_FASTA = [
  '>TP53_human',
  'ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGACCTATGGAAACTACTTCCTGAAAACAACGTTCTGTCCCCCTTGCCGTCCCAAGCAATGGATGATTTGATGCTGTCCCCGGACGATATTGAACAATGGTTCACTGAAGACCCAGGTCCAGATGAAGCTCCCAGAATGCCAGAGGCTGCTCCCCCCGTGGCCCCTGCACCAGCAGCTCCTACACCGGCGGCCCCTGCACCAGCCCCCTCCTGGCCCCTGTCATCTTCTGTCCCTTCCCAGAAAACCTACCAGGGCAGCTACGGTTTCCGTCTGGGCTTCTTGCATTCTGGGACAGCCAAGTCTGTGACTTGCACGTACTCCCCTGCCCTCAACAAGATGTTTTGCCAACTGGCCAAGACCTGCCCTGTGCAGCTGTGGGTTGATTCCACACCCCCGCCCGGCACCCGCGTCCGCGCCATGGCCATCTACAAGCAGTCACAGCACATGACGGAGGTTGTGAGGCGCTGCCCCCACCATGAGCGCTGCTCAGATAGCGATGGTCTGGCCCCTCCTCAGCATCTTATCCGAGTGGAAGGAAATTTGCGTGTGGAGTATTTGGATGACAGAAACACTTTTCGACATAGTGTGGTGGTGCCCTATGAGCCGCCTGAGGTTGGCTCTGACTGTACCACCATCCACTACAACTACATGTGTAACAGTTCCTGCATGGGCGGCATGAACCGGAGGCCCATCCTCACCATCATCACACTGGAAGACTCCAGTGGTAATCTACTGGGACGGAACAGCTTTGAGGTGCGTGTTTGTGCCTGTCCTGGGAGAGACCGGCGCACAGAGGAAGAGAATCTCCGCAAGAAAGGGGAGCCTCACCACGAGCTGCCCCCA',
  '>BRCA1_frag',
  'ATGGATTTATCTGCTCTTCGCGTTGAAGAAGTACAAAATGTCATTAATGCTATGCAGAAAATCTTAGAGTGTCCCATCTGTCTGGAGTTGATCAAGGAACCTGTCTCCACAAAGTGTGACCACATATTTTGCAAATTTTGCATGCTGAAACTTCTCAACCAGAAGAAAGGGCCTTCACAGTGTCCTTTATGTAAGAATGATATAACCAAAAGGAGCCTACAAGAAAGTACGAGATTTAGTCAACTTGTTGAAGAGCTATTGAAAATCATTTGTGCTTTTCAGCTTGACACAGGTTTGGAGTATGCAAACAGCTATAATTTTGCAAAAAAGGAAAATAACTCTCCTGAACATCTAAAAGATGAAGTTTCTATCATCCAAAGTATGGGCTACAGAAACCGTGCCAAAAGACTTCTACAGAGTGAACCCGAAAATCCTTCCTTGCAGGAAACCAGTCTCAGTGTCCAACTCTCTAACCTTGGAACTGTGAGAACTCTGAGGACAAAGCAGCGGATACAACCTCAAAAGACGTCTGTCTACATTGAATTGGGATCTGATTCTTCTGAAGATACCGTTAATAAGGCAACTTATTGCAGTGTGGGAGATCAAGAATTGTTACAAATCACCCCTCAAGGAACCAGGGATGAAATCAGTTTGGATTCTGCAAAAAAGGCTGCTTGTGAATTTTCTGAGACGGATGTAACAAATACTGAACATCATCAACCCAGTAATAATGATTTGAACACCACTGAGAAGCGTGCAGCTGAGAGGCATCCAGAAAAGTATCAGGGTAGTTCTGTTTCAAACTTGCATGTGGAGCCATGTGGCACAAATACTCATGCCAGCTCATTACAGCATGAGAACAGCAGTTTATTACTCACTAAAGACAGAATGAATGTAGAAAAGGCTGAATTCTGTAATAAAAGCAAACAGCCTGGCTTAGCAAGGAGCCAACATAACAGATGGGCTGGAAGTAAGGAAACATGTAATGATAGGCGGACTCCCAGCACAGAAAAAAAGGTAGATCTGAATGCTGATCCCCTGTGTGAGAGAAAAGAATGGAATAAGCAGAAACTGCCATGCTCAGAGAATCCTAGAGATACTGAAGATGTTCCTTGGATAACACTAAATAGCAGCATTCAGAAAGTTAATGAGTGGTTTTCCAGAAGTGATGAACTGTTAGGTTCTGATGACTCACATGATGGGGAGTCTGAATCAAATGCCAAAGTAGCTGATGTATTGGACGTTCTAAATGAGGTAGATGAATATTCTGGTTCTTCAGAGAAAATAGACTTACTGGCCAGTGATCCTCATGAGGCTTTAATATGTAAAAGTGAAAGAGTTCACTCCAAATCAGTAGAGAGTAATATTGAAGACAAAATATTTGGGAAAACCTATCGGAAGAAGGCAAGCCTCCCCAACTTAAGCCATGTAACTGAAAATCTAATTATAGGAGCATTTGTTACTGAGCCACAGATAATACAAGAGCGTCCCCTCACAAATAAATTAAAGCGTAAAAGGAGACCTACATCAGGCCTTCATCCTGAGGATTTTATCAAGAAAGCAGATTTGGCAGTTCAAAAGACTCCTGAAATGATAAATCAGGGAACTAACCAAACGGAGCAGAATGGTCAAGTGATGAATATTACTAATAGTGGTCATGAGAATAAAACAAAAGGTGATTCTATTCAGAATGAGAAAAATCCTAACCCAATAGAATCACTCGAAAAAGAATCTGCTTTCAAAACGAAAGCTGAACCTATAAGCAGCAGTATAAGCAATATGGAACTCGAATTAAATATCCACAATTCAAAAGCACCTAAAAAGAATAGGCTGAGGAGGAAGTCTTCTACCAGGCATATTCATGCGCTTGAACTAGTAGTCAGTAGAAATCTAAGCCCACCTAATTGTACTGAATTGCAAATTGATAGTTGTTCTAGCAGTGAAGAGATAAAGAAAAAAAAGTACAACCAAATGCCAGTCAGGCACAGCAGAAACCTACAACTCATGGAAGGTAAAGAACCTGCAACTGGAGCCAAGAAGAGTAACAAGCCAAATGAACAGACAAGTAAAAGACATGACAGCGATACTTTCCCAGAGCTGAAGTTAACAAATGCACCTGGTTCTTTTACTAAGTGTTCAAATACCAGTGAACTTAAAGAATTTGTCAATCCTAGCCTTCCAAGAGAAGAAAAAGAAGAGAAACTAGAAACAGTTAAAGTGTCTAATAATGCTGAAGACCCCAAAGATCTCATGTTAAGTGGAGAAAGGGTTTTGCAAACTGAAAGATCTGTAGAGAGTAGCAGTATTTCATTGGTACCTGGTACTGATTATGGCACTCAGGAAAGTATCTCGTTACTGGAAGTTAGCACTCTAGGGAAGGCAAAAACAGAACCAAATAAATGTGTGAGTCAGTGTGCAGCATTTGAAAACCCCAAGGGACTAATTCATGGTTGTTCCAAAGATAATAGAAATGACACAGAAGGCTTTAAGTATCCATTGGGACATGAAGTTAACCACAGTCGGGAAACAAGCATAGAAATGGAAGAAAGTGAACTTGATGCTCAGTATTTGCAGAATACATTCAAGGTTTCAAAGCGCCAGTCATTTGCTCCGTTTTCAAATCCAGGAAATGCAGAAGAGGAATGTGCAACATTCTCTGCCCACTCTGGGTCCTTAAAGAAACAAAGTCCAAAAGTCACTTTTGAATGTGAACAAAAGGAAGAAAATCAAGGAAAGAATGAGTCTAATATCAAGCCTGTACAGACAGTTAATATCACTGCAGGCTTTCCTGTGGTTGGTCAGAAAGATAAGCCAGTTGATAATGCCAAATGTAGTATCAAAGGAGGCTCTAGGTTTTGTCTATCATCTCAGTTCAGAGGCAACGAAACTGGACTCATTACTCCAAATAAACATGGACTTTTACAAAACCCATATCGTATACCACCACTTTTTCCCATCAAGTCATTTGTTAAAACTAAATGTAAGAAAAATCTGCTAGAGGAAAACTTTGAGGAACATTCAATGTCACCTGAAAGAGAAATGGGAAATGAGAACATTCCAAGTACAGTGAGCACAATTAGCCGTAATAACATTAGAGAAAATGTTTTTAAAGAAGCCAGCTCAAGCAATATTAATGAAGTAGGTTCCAGTACTAATGAAGTGGGCTCCAGTATTAATGAAATAGGTTCCAGTGATGAAAACATTCAAGCAGAACTAGGTAGAAACAGAGGGCCAAAATTGAATGCTATGCTTAGATTAGGGGTTTTGCAACCTGAGGTCTATAAACAAAGTCTTCCTGGAAGTAATTGTAAGCATCCTGAAATAAAAAAGCAAGAATATGAAGAAGTAGTTCAGACTGTTAATACAGATTTCTCTCCATATCTGATTTCAGATAACTTAGAACAGCCTATGGGAAGTAGTCATGCATCTCAGGTTTGTTCTGAGACACCTGATGACCTGTTAGATGATGGTGAAATAAAGGAAGATACTAGTTTTGCTGAAAATGACATTAAGGAAAGTTCTGCTGTTTTTAGCAAAAGCGTCCAGAAAGGAGAGCTTAGCAGGAGTCCTAGCCCTTTCACCCATACACATTTGGCTCAGGGTTACCGAAGAGGGGCCAAGAAATTAGAGTCCTCAGAAGAGAACTTATCTAGTGAGGATGAAGAGCTTCCCTGCTTCCAACACTTGTTATTTGGTAAAGTAAACAATATACCTTCTCAGTCTACTAGGCATAGCACCGTTGCTACCGAGTGTCTGTCTAAGAACACAGAGGAGAATTTATTATCATTGAAGAATAGCTTAAATGACTGCAGTAACCAGGTAATATTGGCAAAGGCATCTCAGGAACATCACCTTAGTGAGGAAACAAAATGTTCTGCTAGCTTGTTTTCTTCACAGTGCAGTGAATTGGAAGACTTGACTGCAAATACAAACACCCAGGATCCTTTCTTGATTGGTTCTTCCAAACAAATGAGGCATCAGTCTGAAAGCCAGGGAGTTGGTCTGAGTGACAAGGAATTGGTTTCAGATGATGAAGAAAGAGGAACGGGCTTGGAAGAAAATAATCAAGAAGAGCAAAGCATGGATTCAAACTTAGGTGAAGCAGCATCTGGGTGTGAGAGTGAAACAAGCGTCTCTGAAGACTGCTCAGGGCTATCCTCTCAGAGTGACATTTTAACCACTCAGCAGAGGGATACCATGCAACATAACCTGATAAAGCTCCAGCAGGAAATGGCTGAACTAGAAGCTGTGTTAGAACAGCATGGGAGCCAGCCTTCTAACAGCTACCCTTCCATCATAAGTGACTCTTCTGCCCTTGAGGACCTGCGAAATCCAGAACAAAGCACATCAGAAAAAGTATTAACTTCACAGAAAAGTAGTGAATACCCTATAAGCCAGAATCCAGAAGGCCTTTCTGCTGACAAGTTTGAGGTGTCTGCAGATAGTTCTACCAGTAAAAATAAAGAACCAGGAGTGGAAAGGTCATCCCCTTCTAAATGCCCATCATTAGATGATAGGTGGTACATGCACAGTTGCTCTGGGAGTCTTCAGAATAGAAACTACCCATCTCAAGAGGAGCTCATTAAGGTTGTTGATGTGGAGGAGCAACAGCTGGAAGAGTCTGGGCCACACGATTTGACGGAAACATCTTACTTGCCAAGGCAAGATCTAGAGGGAACCCCTTACCTGGAATCTGGAATCAGCCTCTTCTCTGATGACCCTGAATCTGATCCTTCTGAAGACAGAGCCCCAGAGTCAGCTCGTGTTGGCAACATACCATCTTCAACCTCTGCATTGAAAGTTCCCCAATTGAAAGTTGCAGAATCTGCCCAGAGTCCAGCTGCTGCTCATACTACTGATACTGCTGGGTATAATGCAATGGAAGAAAGTGTGAGCAGGGAGAAGCCAGAATTGACAGCTTCAACAGAAAGGGTCAACAAAAGAATGTCCATGGTGGTGTCTGGCCTGACCCCAGAAGAATTTATGCTCGTGTACAAGTTTGCCAGAAAACACCACATCACTTTAACTAATCTAATTACTGAAGAGACTACTCATGTTGTTATGAAAACAGATGCTGAGTTTGTGTGTGAACGGACACTGAAATATTTTCTAGGAATTGCGGGAGGAAAATGGGTAGTTAGCTATTTCTGGGTGACCCAGTCTATTAAAGAAAGAAAAATGCTGAATGAGCATGATTTTGAAGTCAGAGGAGATGTGGTCAATGGAAGAAACCACCAAGGTCCAAAGCGAGCAAGAGAATCCCAGGACAGAAAGATCTTCAGGGGGCTAGAAATCTGTTGCTATGGGCCCTTCACCAACATGCCCACAGATCAACTGGAATGGATGGTACAGCTGTGTGGTGCTTCTGTGGTGAAGGAGCTTTCATCATTCACCCTTGGCACAGGTGTCCACCCAATTGTGGTTGTGCAGCCAGATGCCTGGACAGAGGACAATGGCTTCCATGCAATTGGGCAGATGTGTGAGGCACCTGTGGTGACCCGAGAGTGGGTGTTGGACAGTGTAGCACTCTACCAGTGCCAGGAGCTGGACACCTACCTGATACCCCAGATCCCCCACAGCCACTACTGA',
].join('\n')

const SAMPLE_MATRIX_CSV = [
  'cell_id,TP53,GAPDH,MT-CO1',
  'C1,12,45,3',
  'C2,0,30,15',
  'C3,8,40,2',
].join('\n')

const SAMPLE_POSCAR = [
  'Cu FCC',
  '1.0',
  '3.61 0.0 0.0',
  '0.0 3.61 0.0',
  '0.0 0.0 3.61',
  'Cu',
  '4',
  'Direct',
  '0 0 0',
].join('\n')

const SAMPLE_CIF = [
  'data_Cu',
  '_chemical_formula_sum Cu4',
  '_cell_length_a 3.61',
  '_cell_length_b 3.61',
  '_cell_length_c 3.61',
  '_cell_angle_alpha 90',
  '_cell_angle_beta 90',
  '_cell_angle_gamma 90',
  '_symmetry_space_group_name_H-M "Fm-3m"',
].join('\n')

export const EVAL_TASKS = [
  {
    id: 'volcano-nature-plot',
    discipline: 'Bioinformatics & Plotting',
    prompt: '请先准备内置的 nature-volcano-plot 差异表达示例数据到目录 demo_volcano，然后使用 sci_plot_generate 绘制 Nature 期刊风格的火山图（x_col=log2fc, y_col=pvalue），输出到 demo_volcano。',
    allowedTools: ['sci_starter_list', 'sci_starter_prepare', 'sci_plot_presets', 'sci_plot_generate'],
    mockPlan: (workDir) => [
      {
        name: 'sci_starter_prepare',
        args: { template_id: 'nature-volcano-plot', output_dir: 'demo_volcano' },
      },
      {
        name: 'sci_plot_generate',
        args: {
          data_path: join(workDir, 'demo_volcano', 'volcano_deg.csv'),
          chart_type: 'volcano',
          journal_style: 'nature',
          x_col: 'log2fc',
          y_col: 'pvalue',
          output_dir: join(workDir, 'demo_volcano'),
          prefer_matplotlib: false,
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const prep = toolCalls.find(c => c.name === 'sci_starter_prepare' && c.ok)
      const plot = toolCalls.find(c => c.name === 'sci_plot_generate' && c.ok)
      const passed = Boolean(
        prep && plot && plot.result?.svgPath && existsSync(plot.result.svgPath) && existsSync(plot.result.provenancePath),
      )
      return { passed, reason: passed ? 'starter prepared & Nature volcano SVG + provenance verified' : 'missing starter or SVG output' }
    },
  },
  {
    id: 'fasta-qc-biopython',
    discipline: 'Bioinformatics',
    prompt: '请调用 biopython_run 对两段 DNA 序列做 fasta_stats 统计（包含长度和 GC 含量）。',
    allowedTools: ['biopython_info', 'biopython_run'],
    mockPlan: (workDir) => [
      {
        name: 'biopython_run',
        args: { action: 'run', output_dir: workDir, params: { task: 'fasta_stats', fasta: SAMPLE_FASTA } },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'biopython_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call)
      return { passed, reason: passed ? 'biopython fasta_stats executed' : 'biopython_run did not execute cleanly' }
    },
  },
  {
    id: 'lipinski-screen-rdkit',
    discipline: 'Cheminformatics',
    prompt: '请调用 rdkit_run 对 Aspirin (CC(=O)OC1=CC=CC=C1C(=O)O) 与 Caffeine (CN1C=NC2=C1C(=O)N(C(=O)N2C)C) 执行 lipinski_filter 筛选。',
    allowedTools: ['rdkit_info', 'rdkit_run'],
    mockPlan: (workDir) => [
      {
        name: 'rdkit_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: {
            task: 'lipinski_filter',
            smiles: ['CC(=O)OC1=CC=CC=C1C(=O)O', 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C'],
          },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'rdkit_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call)
      return { passed, reason: passed ? 'rdkit lipinski_filter executed' : 'rdkit_run did not execute cleanly' }
    },
  },
  {
    id: 'single-cell-qc-scanpy',
    discipline: 'Single-Cell Genomics',
    prompt: '请调用 scanpy_run 执行 expression_qc 对单细胞表达矩阵进行质控分析。',
    allowedTools: ['scanpy_info', 'scanpy_run'],
    mockPlan: (workDir) => [
      {
        name: 'scanpy_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: {
            task: 'expression_qc',
            matrix_csv: SAMPLE_MATRIX_CSV,
          },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'scanpy_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call)
      return { passed, reason: passed ? 'scanpy expression_qc executed' : 'scanpy_run did not execute cleanly' }
    },
  },
  {
    id: 'crystal-poscar-ase',
    discipline: 'Materials & Atomistic',
    prompt: '请调用 ase_run 的 analyze_poscar_xyz 任务解析 FCC 铜 POSCAR 结构并计算原子总数与理论密度。',
    allowedTools: ['ase_info', 'ase_run'],
    mockPlan: (workDir) => [
      {
        name: 'ase_run',
        args: { action: 'run', output_dir: workDir, params: { task: 'analyze_poscar_xyz', poscar_text: SAMPLE_POSCAR } },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'ase_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call && call.result?.remoteResult?.totalAtoms === 4)
      return { passed, reason: passed ? 'ASE POSCAR totalAtoms=4 verified' : 'ASE POSCAR check failed' }
    },
  },
  {
    id: 'dft-scf-pyscf',
    discipline: 'Quantum Chemistry',
    prompt: '请调用 pyscf_run 的 parse_scf_summary 解析日志 "converged SCF energy = -76.38472915" 并换算为 eV。',
    allowedTools: ['pyscf_info', 'pyscf_run'],
    mockPlan: (workDir) => [
      {
        name: 'pyscf_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: { task: 'parse_scf_summary', log_text: 'converged SCF energy = -76.38472915' },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'pyscf_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call && call.result?.remoteResult?.converged === true && call.result?.remoteResult?.energyEv < -2000)
      return { passed, reason: passed ? 'PySCF SCF convergence & eV conversion verified' : 'PySCF check failed' }
    },
  },
  {
    id: 'md-trajectory-mda',
    discipline: 'Molecular Dynamics',
    prompt: '请调用 mdanalysis_run 的 analyze_trajectory_metrics 分析 6 帧蛋白质 RMSD 与回转半径轨迹是否收敛。',
    allowedTools: ['mdanalysis_info', 'mdanalysis_run'],
    mockPlan: (workDir) => [
      {
        name: 'mdanalysis_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: {
            task: 'analyze_trajectory_metrics',
            frames: [
              { rmsd_A: 0.2, rg_A: 14.1 },
              { rmsd_A: 1.1, rg_A: 14.2 },
              { rmsd_A: 1.45, rg_A: 14.25 },
              { rmsd_A: 1.48, rg_A: 14.24 },
              { rmsd_A: 1.46, rg_A: 14.26 },
              { rmsd_A: 1.47, rg_A: 14.25 },
            ],
          },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'mdanalysis_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call && call.result?.remoteResult?.converged === true)
      return { passed, reason: passed ? 'MDAnalysis trajectory convergence verified' : 'MDAnalysis check failed' }
    },
  },
  {
    id: 'literature-synthesis-paperqa2',
    discipline: 'Literature Research',
    prompt: '请调用 paperqa2_run 对两篇科研文献摘要进行证据抽取与综述总结。',
    allowedTools: ['paperqa2_info', 'paperqa2_run'],
    mockPlan: (workDir) => [
      {
        name: 'paperqa2_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: {
            task: 'extract_evidence_matrix',
            question: 'What improves solid-state Li-ion conductivity?',
            papers: [
              { id: 'doc1', title: 'Sulfide Electrolytes', abstract: 'Li10GeP2S12 achieves 12 mS/cm ionic conductivity at room temperature.' },
              { id: 'doc2', title: 'Garnet LLZO', abstract: 'Ta-doped LLZO stabilizes the cubic phase with 1 mS/cm conductivity.' },
            ],
          },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'paperqa2_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call)
      return { passed, reason: passed ? 'PaperQA2 evidence matrix executed' : 'PaperQA2 check failed' }
    },
  },
  {
    id: 'materials-cif-pymatgen',
    discipline: 'Materials Science',
    prompt: '请调用 pymatgen_run 的 parse_cif_structure 解析 FCC Cu 的 CIF 文本。',
    allowedTools: ['pymatgen_info', 'pymatgen_run'],
    mockPlan: (workDir) => [
      {
        name: 'pymatgen_run',
        args: { action: 'run', output_dir: workDir, params: { task: 'parse_cif_structure', cif_text: SAMPLE_CIF } },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'pymatgen_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call && String(call.result?.notes || '').includes('Parsed CIF'))
      return { passed, reason: passed ? 'Pymatgen CIF parse executed' : 'Pymatgen check failed' }
    },
  },
  {
    id: 'stats-analysis-scipy',
    discipline: 'Statistics & Mathematics',
    prompt: '请调用 scipy_run 的 analyze_statistics 对两组实验测量值 [10.2, 10.5, 10.1, 10.4] 与 [12.1, 12.4, 12.0, 12.3] 做统计检验。',
    allowedTools: ['scipy_info', 'scipy_run'],
    mockPlan: (workDir) => [
      {
        name: 'scipy_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: {
            task: 'analyze_statistics',
            group_a: [10.2, 10.5, 10.1, 10.4],
            group_b: [12.1, 12.4, 12.0, 12.3],
          },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'scipy_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call && String(call.result?.notes || '').includes('welch_t_test'))
      return { passed, reason: passed ? 'SciPy statistical analysis executed' : 'SciPy check failed' }
    },
  },
  {
    id: 'astro-coords-astropy',
    discipline: 'Astronomy & Astrophysics',
    prompt: '请调用 astropy_run 的 icrs_to_galactic 将银心赤道坐标 RA=266.41683, Dec=-29.00781 转换为银道坐标。',
    allowedTools: ['astropy_info', 'astropy_run'],
    mockPlan: (workDir) => [
      {
        name: 'astropy_run',
        args: {
          action: 'run',
          output_dir: workDir,
          params: { task: 'icrs_to_galactic', ra_deg: 266.41683, dec_deg: -29.00781 },
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const call = toolCalls.find(c => c.name === 'astropy_run' && c.ok && c.result?.status === 'executed')
      const passed = Boolean(call && String(call.result?.notes || '').includes('Galactic'))
      return { passed, reason: passed ? 'Astropy ICRS-to-Galactic conversion executed' : 'Astropy check failed' }
    },
  },
  {
    id: 'multi-step-bio-to-plot',
    discipline: 'Multi-Tool Workflow',
    prompt: '请依次完成：1）使用 sci_starter_prepare 准备 bio-fasta-qc 示例数据；2）用 biopython_run 做 fasta_stats；3）用 sci_plot_generate 绘制 Science 风格的柱状图对比各序列 GC 含量。',
    allowedTools: ['sci_starter_prepare', 'biopython_run', 'sci_plot_generate'],
    mockPlan: (workDir) => [
      {
        name: 'sci_starter_prepare',
        args: { template_id: 'bio-fasta-qc', output_dir: 'bio_chain' },
      },
      {
        name: 'biopython_run',
        args: { action: 'run', output_dir: join(workDir, 'bio_chain'), params: { task: 'fasta_stats', fasta: SAMPLE_FASTA } },
      },
      {
        name: 'sci_plot_generate',
        args: {
          chart_type: 'bar',
          journal_style: 'science',
          data: [
            { sequence: 'TP53_human', gc_pct: 56.8 },
            { sequence: 'BRCA1_frag', gc_pct: 42.1 },
          ],
          x_col: 'sequence',
          y_col: 'gc_pct',
          title: 'GC Content Comparison',
          output_dir: join(workDir, 'bio_chain'),
          prefer_matplotlib: false,
        },
      },
    ],
    grade: ({ toolCalls }) => {
      const hasPrep = toolCalls.some(c => c.name === 'sci_starter_prepare' && c.ok)
      const hasBio = toolCalls.some(c => c.name === 'biopython_run' && c.ok && c.result?.status === 'executed')
      const plot = toolCalls.find(c => c.name === 'sci_plot_generate' && c.ok)
      const passed = Boolean(hasPrep && hasBio && plot && existsSync(plot.result.svgPath))
      return { passed, reason: passed ? '3-step bio-to-Science-plot chain verified' : 'multi-step chain incomplete' }
    },
  },
]
