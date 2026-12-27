/**
 * `dbx_model_lookup` tool.
 *
 * Firebase-model-domain lookup. Accepts a topic (model interface name,
 * identity const, modelType, collection prefix, or the literal `'models'`)
 * and a depth and returns markdown documentation for `@dereekb/firebase`
 * models — plus any downstream `<x>-firebase` packages discovered under
 * the caller's workspace.
 *
 * Registered via the low-level `server.setRequestHandler('tools/call', ...)`
 * API rather than `McpServer.registerTool` — see the schema-strategy note in
 * `tools/index.ts`. Input validation happens in {@link parseLookupModelArgs}
 * using arktype.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { FIREBASE_MODELS, getDownstreamCatalog, getFirebaseModel, getFirebaseModelByPrefix, type DownstreamCatalog, type FirebaseModel } from '@dereekb/dbx-cli';
import { formatFirebaseModelCatalog, formatFirebaseModelEntry, formatFirebaseStoreShapeTaxonomy } from './firebase-lookup.formatter.js';
import { ensurePathInsideCwd } from '@dereekb/dbx-cli/validate';
import { createCatalogEntry, type DbxCatalog } from './_catalog/catalog.js';
import { catalogEntryId } from './_catalog/catalog-entry.js';
import { lookupCatalogOutcome, type LookupMatch } from './_lookup.factory.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';

// MARK: Tool registry
const DBX_MODEL_LOOKUP_TOOL: Tool = {
  name: 'dbx_model_lookup',
  description: [
    'Look up Firebase Firestore models — `@dereekb/firebase` upstream catalog plus any `components/<x>-firebase` downstream packages discovered under the caller workspace.',
    '',
    'The `topic` accepts:',
    '  • a Firebase model name (`"StorageFile"`, `"Guestbook"`);',
    '  • an identity const (`"storageFileIdentity"`, `"guestbookIdentity"`);',
    '  • a modelType (`"storageFile"`, `"guestbook"`);',
    '  • a collection prefix (`"sf"`, `"gb"`);',
    '  • the literal `"models"` / `"firebase-models"` for the Firebase-model catalog;',
    '  • the literal `"shapes"` / `"store-shapes"` for the consumer-side store-shape taxonomy (root, root-singleton, sub-collection, singleton-sub, system-state).',
    '',
    'Optional inputs:',
    '  • `scope`: `"all"` (default), `"upstream"` (only `@dereekb/firebase`), or `"downstream"` (only component packages).',
    '  • `componentDirs`: explicit downstream package directories — overrides the default `components/*-firebase` discovery.',
    '  • `fields`: when the topic resolves to a single model, restrict the rendered fields table to those whose persisted name (e.g. `"fs"`) or longName (e.g. `"fileState"`) appears in the list (case-insensitive). Filters also match against `@dbxModelSubObject` field names / longNames reachable through a parent field\'s `firestoreSubObject<T>` / `firestoreObjectArray<T>` / `firestoreMap<T>` converter — the parent field is kept whenever any of its nested sub-object fields match. Enums prune to only those referenced by the kept fields. Ignored on catalog/shapes/not-found responses.'
  ].join('\n'),
  inputSchema: {
    type: 'object',
    properties: {
      topic: {
        type: 'string',
        description: 'Model name, identity const, modelType, prefix, or "models".'
      },
      depth: {
        type: 'string',
        enum: ['brief', 'full'],
        description: "Detail level for single-entry hits. Defaults to 'full'.",
        default: 'full'
      },
      scope: {
        type: 'string',
        enum: ['all', 'upstream', 'downstream'],
        description: 'Restrict the lookup to upstream-only or downstream-only models. Defaults to all.',
        default: 'all'
      },
      componentDirs: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional explicit downstream component directories (workspace-relative).'
      },
      fields: {
        type: 'array',
        items: { type: 'string' },
        description: 'Restrict single-entry output to fields whose persisted name or longName matches an entry in this list (case-insensitive). Enums prune to only those referenced by the kept fields.'
      }
    },
    required: ['topic']
  }
};

// MARK: Input validation
const LookupModelArgsType = type({
  topic: 'string',
  'depth?': "'brief' | 'full'",
  'scope?': "'all' | 'upstream' | 'downstream'",
  'componentDirs?': 'string[]',
  'fields?': 'string[]'
});

type LookupScope = 'all' | 'upstream' | 'downstream';

interface ParsedLookupModelArgs {
  readonly topic: string;
  readonly depth: 'brief' | 'full';
  readonly scope: LookupScope;
  readonly componentDirs: readonly string[] | undefined;
  readonly fields: readonly string[] | undefined;
}

function normalizeFieldsFilter(raw: readonly string[] | undefined): readonly string[] | undefined {
  let result: readonly string[] | undefined;
  if (raw !== undefined) {
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const entry of raw) {
      const trimmed = entry.trim().toLowerCase();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        cleaned.push(trimmed);
      }
    }
    if (cleaned.length > 0) {
      result = cleaned;
    }
  }
  return result;
}

function parseLookupModelArgs(raw: unknown): ParsedLookupModelArgs {
  const parsed = LookupModelArgsType(raw);
  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }
  return {
    topic: parsed.topic,
    depth: parsed.depth ?? ('full' as const),
    scope: parsed.scope ?? 'all',
    componentDirs: parsed.componentDirs,
    fields: normalizeFieldsFilter(parsed.fields)
  };
}

// MARK: Resolution
type LookupModelMatch = LookupMatch<FirebaseModel> | { readonly kind: 'shapes' };

const FIREBASE_CATALOG_ALIASES = new Set(['list', 'models', 'firebase-models', 'firebase', 'firestore-models', 'catalog', 'all']);
const FIREBASE_SHAPES_ALIASES = new Set(['shapes', 'store-shapes', 'storeshapes', 'shape', 'store-shape', 'storeshape', 'store-shape-taxonomy', 'store-shape-list']);

interface ResolveTopicInput {
  readonly rawTopic: string;
  readonly scope: LookupScope;
  readonly downstream: DownstreamCatalog;
}

function resolveTopic(input: ResolveTopicInput): LookupModelMatch {
  const lowered = input.rawTopic.trim().toLowerCase();
  let result: LookupModelMatch;
  if (FIREBASE_CATALOG_ALIASES.has(lowered)) {
    result = { kind: 'catalog' };
  } else if (FIREBASE_SHAPES_ALIASES.has(lowered)) {
    result = { kind: 'shapes' };
  } else {
    const upstream = input.scope === 'downstream' ? undefined : (getFirebaseModel(input.rawTopic) ?? getFirebaseModelByPrefix(input.rawTopic));
    const shouldCheckDownstream = !upstream && input.scope !== 'upstream';
    const downstream = shouldCheckDownstream ? findInDownstream(input.downstream.models, lowered) : undefined;
    const hit = upstream ?? downstream;
    if (hit) {
      result = { kind: 'single', entry: hit };
    } else {
      result = { kind: 'not-found', normalized: lowered, candidates: fuzzyCandidates(input.scope, input.downstream.models, lowered) };
    }
  }
  return result;
}

function findInDownstream(models: readonly FirebaseModel[], lowered: string): FirebaseModel | undefined {
  let result: FirebaseModel | undefined;
  for (const m of models) {
    if (m.name.toLowerCase() === lowered || m.identityConst.toLowerCase() === lowered || m.modelType.toLowerCase() === lowered || m.collectionPrefix.toLowerCase() === lowered) {
      result = m;
      break;
    }
  }
  return result;
}

function modelsInScope(scope: LookupScope, downstream: readonly FirebaseModel[]): readonly FirebaseModel[] {
  if (scope === 'upstream') return FIREBASE_MODELS;
  if (scope === 'downstream') return downstream;
  return [...FIREBASE_MODELS, ...downstream];
}

function fuzzyCandidates(scope: LookupScope, downstream: readonly FirebaseModel[], lowered: string): readonly FirebaseModel[] {
  const pool = modelsInScope(scope, downstream);
  const scored: { readonly model: FirebaseModel; readonly score: number }[] = [];
  for (const model of pool) {
    let score = 0;
    if (model.name.toLowerCase().includes(lowered)) score += 3;
    if (model.identityConst.toLowerCase().includes(lowered)) score += 2;
    if (model.modelType.toLowerCase().includes(lowered)) score += 2;
    if (model.collectionPrefix.toLowerCase().includes(lowered)) score += 1;
    if (score > 0) scored.push({ model, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5).map((s) => s.model);
}

// MARK: Formatting
function formatNotFound(normalized: string, candidates: readonly FirebaseModel[]): string {
  const lines: string[] = [`No Firebase model matched \`${normalized}\`.`];
  if (candidates.length > 0) {
    lines.push('', 'Did you mean:');
    for (const candidate of candidates) {
      lines.push(`- **${candidate.name}** \`[${candidate.sourcePackage}]\` (prefix \`${candidate.collectionPrefix}\`)`);
    }
  }
  lines.push('', 'Try `dbx_model_lookup topic="models"` to browse the catalog.');
  return lines.join('\n');
}

// MARK: Handler
const EMPTY_DOWNSTREAM_CATALOG: DownstreamCatalog = {
  models: [],
  modelGroups: [],
  packages: [],
  errors: [],
  discoveryUsed: false
};

/**
 * Tool handler for `dbx_model_lookup`. Resolves the requested model topic
 * against the upstream registry and the runtime downstream catalog and
 * renders the matching catalog, store-shape taxonomy, single entry, or
 * not-found suggestion list.
 *
 * @param rawArgs - the unvalidated tool arguments from the MCP runtime
 * @returns the rendered match, or an error result when args fail validation
 */
/**
 * Renders one resolved lookup match to its markdown body (catalog, store
 * shape taxonomy, single-entry detail, or not-found suggestion list).
 *
 * @param match - The resolved topic to render.
 * @param args - The parsed lookup arguments (scope, depth, fields)
 * @param downstream - The resolved downstream catalog (may be empty)
 * @returns The markdown body to surface to the caller.
 */
function renderMatch(match: LookupModelMatch, args: ParsedLookupModelArgs, downstream: DownstreamCatalog): string {
  let result: string;
  switch (match.kind) {
    case 'catalog':
      result = formatFirebaseModelCatalog(args.scope === 'downstream' ? [] : FIREBASE_MODELS, args.scope === 'upstream' ? [] : downstream.models);
      break;
    case 'shapes':
      result = formatFirebaseStoreShapeTaxonomy();
      break;
    case 'single':
      result = formatFirebaseModelEntry(match.entry, args.depth, { fields: args.fields });
      break;
    case 'not-found':
      result = formatNotFound(match.normalized, match.candidates);
      break;
  }
  return result;
}

/**
 * Tool handler for `dbx_model_lookup`. Resolves the requested model topic
 * against the upstream registry and the runtime downstream catalog and
 * renders the matching catalog, store-shape taxonomy, single entry, or
 * not-found suggestion list.
 *
 * @param rawArgs - The unvalidated tool arguments from the MCP runtime.
 * @returns The rendered match, or an error result when args fail validation.
 */
export async function runLookupModel(rawArgs: unknown): Promise<ToolResult> {
  let result: ToolResult;
  try {
    const args = parseLookupModelArgs(rawArgs);
    const cwd = process.cwd();
    const componentDirs = args.componentDirs;
    let pathError: string | undefined;
    if (componentDirs) {
      try {
        for (const dir of componentDirs) ensurePathInsideCwd(dir, cwd);
      } catch (error) {
        pathError = error instanceof Error ? error.message : String(error);
      }
    }

    if (pathError === undefined) {
      const downstream = args.scope === 'upstream' ? EMPTY_DOWNSTREAM_CATALOG : await getDownstreamCatalog({ workspaceRoot: cwd, componentDirs });
      const match = resolveTopic({ rawTopic: args.topic, scope: args.scope, downstream });
      const text = renderMatch(match, args, downstream);
      // The store-shape taxonomy is a guide, not a catalog entry, so it reports no outcome.
      const catalog = match.kind === 'shapes' ? undefined : lookupCatalogOutcome({ match, entries: modelsInScope(args.scope, downstream.models), entryId: (model) => catalogEntryId('model', model.name), topic: args.topic });
      result = { content: [{ type: 'text', text }], catalog };
    } else {
      result = toolError(pathError);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    result = toolError(message);
  }
  return result;
}

export const LOOKUP_MODEL_TOOL: DbxTool = {
  definition: DBX_MODEL_LOOKUP_TOOL,
  run: runLookupModel
};

// MARK: Catalog
/**
 * Lists the Firebase models for `dbx_search` and `dbx_get`: the models of the
 * `@dereekb` packages, and those of the app in the working directory.
 *
 * @param cwd - The root of the workspace whose `*-firebase` components are read.
 * @returns The `model` catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createModelCatalog(cwd: string): DbxCatalog {
  return {
    name: 'model',
    title: 'Models',
    tool: 'dbx_model_search',
    load: async () => {
      const { models } = await getDownstreamCatalog({ workspaceRoot: cwd });
      return [...FIREBASE_MODELS, ...models].map((model) =>
        createCatalogEntry({ catalog: 'model', key: model.name, description: model.description ?? '', aliases: [model.modelType, model.identityConst, model.collectionPrefix], tags: [model.modelGroup, ...(model.archetypes ?? [])], origin: model.sourcePackage, render: () => formatFirebaseModelEntry(model, 'full') })
      );
    }
  };
}
