/**
 * DSH 0.4.x plugin entry for Paper2Poster (@sci-workbench/dsh-ai4s-paper2poster).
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

export const name = "ai4s-paper2poster"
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
    description: "Inspect metadata, upstream license (MIT), compliance tier (commercial-safe), and BYOD fetch recipe for Paper2Poster.",
    deferLoading: true,
    parameters: INFO_TOOL_SCHEMA,
    output: {
      schema: INFO_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderInfoText(value) }],
    },
    presentCall: () => ({
      card: 'generic',
      title: "Inspect Paper2Poster",
      kind: 'read',
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? "Paper2Poster inspection failed" : "Paper2Poster metadata",
      content,
    }),
    async execute(args) {
      return executeInfo(args)
    },
  })

  ctx.tools.register({
    name: RUN_TOOL_NAME,
    description: "[Commercial-Safe | Tier B Catalog+BYOD | MIT] Paper2Poster (Literature & Knowledge Graphs - 海报一代). Supports plan, run, and byod_fetch modes with parameter validation and license compliance gates.",
    deferLoading: true,
    timeoutMs: 600000,
    parameters: RUN_TOOL_SCHEMA,
    output: {
      schema: RUN_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderRunText(value) }],
    },
    presentCall: args => ({
      card: 'generic',
      title: `${args?.action === 'byod_fetch' ? 'Fetch' : args?.action === 'run' ? 'Run' : 'Plan'} Paper2Poster`,
      kind: args?.action === 'run' || args?.action === 'byod_fetch' ? 'execute' : 'read',
      rawInput: args,
    }),
    presentResult: (_args, { content, isError }) => ({
      card: 'generic',
      title: isError ? "Paper2Poster execution failed" : "Paper2Poster completed",
      content,
    }),
    async execute(args, exec) {
      return executeAdapter(args, { signal: exec?.signal })
    },
  })
}

export { PROJECT_METADATA, executeAdapter, executeInfo }
