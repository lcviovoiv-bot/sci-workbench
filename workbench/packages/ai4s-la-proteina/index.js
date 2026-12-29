/**
 * DSH 0.4.x plugin entry for La-Proteina (@sci-workbench/dsh-ai4s-la-proteina).
 */

import { executeAdapter, executeInfo, PROJECT_METADATA } from './src/adapter.js'
import {
  INFO_OUTPUT_SCHEMA,
  INFO_TOOL_NAME,
  INFO_TOOL_SCHEMA,
  RUN_OUTPUT_SCHEMA,
  RUN_TOOL_NAME,
  RUN_TOOL_SCHEMA,
} from './src/schema.js'

export const name = "ai4s-la-proteina"
export const inject = ['tools']

function renderInfoText(value) {
  const complianceHint = value.requiredComplianceFlag
    ? `Requires ${value.requiredComplianceFlag}=true (${value.byodGateType})`
    : 'Commercial-safe direct integration'
  return [
    `${value.name} [${value.discipline} / ${value.subDiscipline}]`,
    `License: ${value.license} | Tier: ${value.complianceTier} (${complianceHint})`,
    `Upstream: ${value.url}`,
    ...value.fetchRecipe.commands.map(cmd => `Fetch: ${cmd}`),
  ].join('\n')
}

function renderRunText(value) {
  return [
    `[${value.status}] ${value.projectName} (action=${value.action}, tier=${value.complianceTier}, complianceVerified=${value.complianceVerified})`,
    `Notes: ${value.notes}`,
    ...value.planSteps.map(step => `- ${step}`),
  ].join('\n')
}

export function apply(ctx) {
  ctx.tools.register({
    name: INFO_TOOL_NAME,
    description: "Inspect metadata, upstream license (Unspecified), compliance tier (academic-byod), and BYOD fetch recipe for La-Proteina.",
    deferLoading: true,
    parameters: INFO_TOOL_SCHEMA,
    output: {
      schema: INFO_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderInfoText(value) }],
    },
    presentCall: () => ({
      card: 'generic',
      title: "Inspect La-Proteina",
      kind: 'read',
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? "La-Proteina inspection failed" : "La-Proteina metadata",
      content,
    }),
    async execute(args) {
      return executeInfo(args)
    },
  })

  ctx.tools.register({
    name: RUN_TOOL_NAME,
    description: "[Academic BYOD | Tier B Catalog+BYOD | Unspecified] La-Proteina (Bioinformatics & Life Sciences - 蛋白质与药物发现). Supports plan, run, and byod_fetch modes with parameter validation and license compliance gates.",
    deferLoading: true,
    timeoutMs: 600000,
    parameters: RUN_TOOL_SCHEMA,
    output: {
      schema: RUN_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderRunText(value) }],
    },
    presentCall: args => ({
      card: 'generic',
      title: `${args?.action === 'byod_fetch' ? 'Fetch' : args?.action === 'run' ? 'Run' : 'Plan'} La-Proteina`,
      kind: args?.action === 'run' || args?.action === 'byod_fetch' ? 'execute' : 'read',
      rawInput: args,
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? "La-Proteina execution failed" : "La-Proteina completed",
      content,
    }),
    async execute(args, exec) {
      return executeAdapter(args, { signal: exec?.signal })
    },
  })
}

export { PROJECT_METADATA, executeAdapter, executeInfo }
