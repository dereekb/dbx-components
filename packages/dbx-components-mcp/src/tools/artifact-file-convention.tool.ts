/**
 * `dbx_artifact_file_convention` tool.
 *
 * Returns canonical file paths + required exports + wiring
 * registrations for a given artifact kind. Companion to the
 * cross-file validators (`dbx_validate_app_*`) — they detect missing
 * pieces, this tool says where each piece belongs.
 *
 * Pure data — no AST, no file I/O.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { createCatalogEntry, type DbxCatalog } from './_catalog/catalog.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';
import { FILE_CONVENTIONS, formatSpec, getFileConventionSpec, listArtifactKinds, type ArtifactKind } from './artifact-file-convention/index.js';

const ARTIFACT_KINDS = listArtifactKinds();
const ARTIFACT_KIND_LITERAL_UNION = ARTIFACT_KINDS.map((k) => `'${k}'`).join(' | ');
const ARTIFACT_KIND_BACKTICK_LIST = ARTIFACT_KINDS.map((k) => '`' + k + '`').join(', ');

// MARK: Tool definition
const DBX_ARTIFACT_FILE_CONVENTION_TOOL: Tool = {
  name: 'dbx_artifact_file_convention',
  description: [
    'Return canonical file paths + required exports + wiring registrations for a given artifact kind in a dbx-components project. Companion to the cross-file validators (`dbx_notification_m_validate_app`, `dbx_storagefile_m_validate_app`, `dbx_model_validate`) — those say what is missing, this says where each piece belongs.',
    '',
    `Supported artifact kinds: ${ARTIFACT_KIND_BACKTICK_LIST}.`,
    '',
    'Inputs:',
    '- `artifact`: required — the artifact kind to look up.',
    '- `componentDir` (optional): substitutes `<componentDir>` in path templates with the given relative path.',
    '- `apiDir` (optional): substitutes `<apiDir>` in path templates.',
    '- `name` (optional): substitutes `<name>` (kebab), `<camelName>`, `<Name>` (Pascal), `<NAME>` (SCREAMING_SNAKE) variants in path templates and required-export names. Accepts kebab, camel, Pascal, or screaming-snake input — the tool normalizes via word splitting.',
    '',
    'When optional inputs are omitted, paths render with the literal placeholder tokens (e.g. `<componentDir>/src/lib/model/storagefile/storagefile.<name>.ts`) so the consumer can substitute their own values.'
  ].join('\n'),
  inputSchema: {
    type: 'object',
    properties: {
      artifact: {
        type: 'string',
        enum: [...ARTIFACT_KINDS],
        description: 'The artifact kind to look up.'
      },
      componentDir: { type: 'string', description: 'Optional. Substitutes `<componentDir>` in path templates.' },
      apiDir: { type: 'string', description: 'Optional. Substitutes `<apiDir>` in path templates.' },
      name: { type: 'string', description: 'Optional. Substitutes `<name>`/`<camelName>`/`<Name>`/`<NAME>` in path templates and required-export names.' }
    },
    required: ['artifact']
  }
};

// MARK: Input validation
const FileConventionArgsType = type({
  artifact: ARTIFACT_KIND_LITERAL_UNION,
  'componentDir?': 'string',
  'apiDir?': 'string',
  'name?': 'string'
});

interface ParsedArgs {
  readonly artifact: ArtifactKind;
  readonly componentDir: string | undefined;
  readonly apiDir: string | undefined;
  readonly name: string | undefined;
}

function parseArgs(raw: unknown): ParsedArgs {
  const parsed = FileConventionArgsType(raw);
  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }
  const result: ParsedArgs = {
    artifact: parsed.artifact,
    componentDir: parsed.componentDir,
    apiDir: parsed.apiDir,
    name: parsed.name
  };
  return result;
}

// MARK: Handler
/**
 * Tool handler for `dbx_artifact_file_convention`. Resolves the file naming /
 * placement spec for the requested artifact and renders it for callers about
 * to scaffold or validate one.
 *
 * @param rawArgs - The unvalidated tool arguments object from the MCP runtime.
 * @returns The formatted convention text, or an error result when the artifact is unknown.
 */
export function runArtifactFileConvention(rawArgs: unknown): ToolResult {
  let result: ToolResult;
  try {
    const args = parseArgs(rawArgs);
    const spec = getFileConventionSpec(args.artifact);
    if (spec) {
      const text = formatSpec(spec, { componentDir: args.componentDir, apiDir: args.apiDir, name: args.name });
      result = { content: [{ type: 'text', text }] };
    } else {
      result = toolError(`Unknown artifact kind: \`${args.artifact}\`. Known: ${ARTIFACT_KINDS.join(', ')}.`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result = toolError(message);
  }
  return result;
}

export const ARTIFACT_FILE_CONVENTION_TOOL: DbxTool = {
  definition: DBX_ARTIFACT_FILE_CONVENTION_TOOL,
  run: runArtifactFileConvention
};

// MARK: Catalog
/**
 * Lists the kinds of artifacts for `dbx_search` and `dbx_get`: which files a new
 * one needs. The paths keep their placeholders.
 *
 * @returns The `artifact` catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createArtifactCatalog(): DbxCatalog {
  return {
    name: 'artifact',
    title: 'Artifacts',
    tool: 'dbx_artifact_file_convention',
    load: async () => FILE_CONVENTIONS.map((spec) => createCatalogEntry({ catalog: 'artifact', key: spec.artifact, name: spec.title, description: spec.summary, render: () => formatSpec(spec, { componentDir: undefined, apiDir: undefined, name: undefined }) }))
  };
}
