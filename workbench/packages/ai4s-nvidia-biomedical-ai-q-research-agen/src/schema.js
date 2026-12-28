/**
 * Strict DSH JSON Schema subset definitions for @sci-workbench/dsh-ai4s-nvidia-biomedical-ai-q-research-agen.
 * Only uses DSH-supported keywords: type, oneOf, properties, required,
 * additionalProperties, items, enum, const, description, title, default, examples.
 */

export const INFO_TOOL_NAME = "ai4s_nvidia_biomedical_ai_q_research_agen_info"
export const RUN_TOOL_NAME = "ai4s_nvidia_biomedical_ai_q_research_agen_run"

export const INFO_TOOL_SCHEMA = {
  type: 'object',
  properties: {},
  additionalProperties: false,
}

export const INFO_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    packageName: { type: 'string' },
    discipline: { type: 'string' },
    subDiscipline: { type: 'string' },
    releaseStatus: { type: 'string' },
    codeLicense: { type: 'string' },
    weightsLicense: { type: 'string' },
    license: { type: 'string' },
    complianceTier: { type: 'string' },
    byodGateType: { type: 'string' },
    url: { type: 'string' },
    homepage: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    organization: { type: 'string' },
    summaryZh: { type: 'string' },
    summaryEn: { type: 'string' },
    requiredComplianceFlag: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    fetchRecipe: {
      type: 'object',
      properties: {
        cloneUrl: { oneOf: [{ type: 'string' }, { type: 'null' }] },
        portalUrl: { type: 'string' },
        commands: { type: 'array', items: { type: 'string' } },
      },
      required: ['cloneUrl', 'portalUrl', 'commands'],
      additionalProperties: false,
    },
    allowedCommands: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'id',
    'name',
    'packageName',
    'discipline',
    'subDiscipline',
    'releaseStatus',
    'codeLicense',
    'weightsLicense',
    'license',
    'complianceTier',
    'byodGateType',
    'url',
    'homepage',
    'organization',
    'summaryZh',
    'summaryEn',
    'requiredComplianceFlag',
    'fetchRecipe',
    'allowedCommands',
  ],
  additionalProperties: false,
}

export const RUN_TOOL_SCHEMA = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['plan', 'run', 'byod_fetch'],
      default: 'plan',
      description: 'Execution mode: plan (dry reproducible recipe), run (execute adapter/endpoint), or byod_fetch (on-demand fetch recipe/clone).',
    },
    input_path: {
      type: 'string',
      description: 'Optional local input file or dataset path.',
    },
    output_dir: {
      type: 'string',
      description: 'Target output or BYOD workspace directory.',
    },
    params: {
      type: 'object',
      additionalProperties: true,
      description: 'Tool-specific parameters forwarded to the upstream adapter.',
    },
    endpoint_url: {
      type: 'string',
      description: 'Optional remote HTTP(S) inference/service endpoint URL.',
    },
    timeout_ms: {
      type: 'integer',
      description: 'Execution timeout in milliseconds (1000..600000).',
    },
    confirm_non_commercial: {
      type: 'boolean',
      description: 'Explicit non-commercial research attestation required for academic-byod non-commercial/gated projects.',
    },
    acknowledge_license: {
      type: 'boolean',
      description: 'Explicit license acknowledgement for copyleft/ShareAlike/unspecified academic-byod projects.',
    },
    command_override: {
      type: 'string',
      description: 'Optional allowlisted executable binary name or non-shell executable path.',
    },
    command_args: {
      type: 'array',
      items: { type: 'string' },
      description: 'Optional argument array passed safely to execFile (shell: false).',
    },
    dry_run: {
      type: 'boolean',
      description: 'When true, skip process execution and return the validated execution plan.',
    },
    execute_fetch: {
      type: 'boolean',
      description: 'When true in byod_fetch mode, clone the declared repository into output_dir.',
    },
  },
  additionalProperties: false,
}

export const RUN_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    status: {
      type: 'string',
      enum: ['planned', 'fetched', 'executed', 'remote_executed', 'byod_setup_required'],
    },
    action: {
      type: 'string',
      enum: ['plan', 'run', 'byod_fetch'],
    },
    projectId: { type: 'string' },
    projectName: { type: 'string' },
    complianceTier: { type: 'string' },
    byodGateType: { type: 'string' },
    complianceVerified: { type: 'boolean' },
    license: { type: 'string' },
    dryRun: { type: 'boolean' },
    inputPath: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    inputSha256: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    outputDir: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    endpointUrl: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    command: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    commandArgs: { type: 'array', items: { type: 'string' } },
    exitCode: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
    stdout: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    stderr: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    remoteStatus: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
    remoteResult: {
      description: 'Lossless JSON result from remote endpoint or null.',
    },
    planSteps: { type: 'array', items: { type: 'string' } },
    fetchRecipe: {
      type: 'object',
      properties: {
        cloneUrl: { oneOf: [{ type: 'string' }, { type: 'null' }] },
        portalUrl: { type: 'string' },
        targetDir: { oneOf: [{ type: 'string' }, { type: 'null' }] },
        commands: { type: 'array', items: { type: 'string' } },
      },
      required: ['cloneUrl', 'portalUrl', 'targetDir', 'commands'],
      additionalProperties: false,
    },
    notes: { type: 'string' },
  },
  required: [
    'status',
    'action',
    'projectId',
    'projectName',
    'complianceTier',
    'byodGateType',
    'complianceVerified',
    'license',
    'dryRun',
    'inputPath',
    'inputSha256',
    'outputDir',
    'endpointUrl',
    'command',
    'commandArgs',
    'exitCode',
    'stdout',
    'stderr',
    'remoteStatus',
    'remoteResult',
    'planSteps',
    'fetchRecipe',
    'notes',
  ],
  additionalProperties: false,
}
