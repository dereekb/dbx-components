/**
 * `dbx_model_archetype_recommend` tool.
 *
 * Primary entry point for the model-archetype recommender. Takes a filled
 * questionnaire describing a proposed Firestore model and returns the ranked
 * archetype match, the resolved axes, the implied `collectionKind`, peer
 * models in scope that already use the matched archetype, and the alternatives
 * considered.
 *
 * Pure scoring lives in `./archetype/score.ts`; this file owns input parsing,
 * downstream-catalog plumbing, and markdown assembly.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { FIREBASE_MODELS, getDownstreamCatalog, resolveModelArchetype, type DownstreamCatalog, type FirebaseModel, type ModelArchetypeInfo } from '@dereekb/dbx-cli';
import { ensurePathInsideCwd } from '@dereekb/dbx-cli/validate';
import { toolError, type DbxTool, type ToolResult } from './types.js';
import { scoreCatalog, type ScoredArchetype } from './archetype/score.js';
import { deriveAddons, deriveAxes, deriveAxisAlternatives, type ResolvedAxes } from './archetype/axes.js';
import { formatRecommendation } from './archetype/format.js';
import type { ArchetypeQuestionnaire } from './archetype/types.js';

type RecommendScope = 'all' | 'upstream' | 'downstream';

const DEFAULT_PEER_COUNT = 5;
const DEFAULT_MAX_RESULTS = 3;

const QuestionnaireType = type({
  'candidateName?': 'string',
  'candidateGroup?': 'string',
  'domainDescription?': 'string',
  'docIdSource?': "'auto' | 'parent-id' | 'user-uid' | 'external-vendor-id' | 'geo-key' | 'bucket-code' | 'composite-flat-key' | 'numeric-short-id' | 'fixed'",
  'parentRelation?': "'none' | 'one-parent' | 'many-parents' | 'user-uid' | 'external-vendor-id' | 'region-key' | 'district-key' | 'composite-key'",
  'parentModelType?': 'string',
  'instancesPerParent?': "'one' | 'many'",
  'userRelation?': "'none' | 'owned-by-uid' | 'uid-is-doc-id' | 'references-user-key' | 'external-vendor-id-is-doc-id'",
  'isDenormalization?': 'boolean',
  'denormalizesFrom?': 'string[]',
  'aggregatesFrom?': 'string[]',
  'isSiblingAggregate?': 'boolean',
  'hasInheritance?': 'boolean',
  'isExternalMirror?': 'boolean',
  'externalSystemName?': 'string',
  'isEventLog?': 'boolean',
  'syncMode?': "'always-in-sync' | 'trigger-eventual' | 'flag-eventual' | 'scheduled-rebuild' | 'append-only' | 'pull-on-demand' | 'external-bidirectional'",
  'hasSyncFlag?': 'boolean',
  'hasLifecycleStates?': 'boolean',
  'lifecycleStateExamples?': 'string[]',
  'mutability?': "'mutable' | 'immutable'",
  'hasArchiveCounterpart?': 'boolean',
  'archiveCounterpartName?': 'string',
  'actors?': 'string[]',
  'hasSensitiveFields?': 'boolean',
  'needsFineGrainedPermissions?': 'boolean',
  'isGroupRoot?': 'boolean',
  'hasMembers?': 'boolean',
  'needsMemberSummary?': 'boolean',
  'isTreeNode?': 'boolean',
  'involvesFileUpload?': 'boolean',
  'sendsMessageToUser?': 'boolean',
  'isMultiCheckpointWorkflow?': 'boolean',
  'isSubsystemSingleton?': 'boolean',
  'estimatedItemsPerParent?': "'0-50' | '50-500' | '500+' | 'unknown'",
  'alwaysReadWithParent?': 'boolean'
});

/**
 * Accepted questionnaire keys, read from {@link QuestionnaireType} so the schema and the
 * unrecognized-key report share one source of truth.
 */
const ACCEPTED_QUESTIONNAIRE_KEYS: ReadonlySet<string> = new Set(QuestionnaireType.props.map((x) => String(x.key)));

/**
 * JSON-schema `properties` for the questionnaire, derived from {@link QuestionnaireType}.
 */
const QUESTIONNAIRE_JSON_SCHEMA_PROPERTIES = (QuestionnaireType.toJsonSchema() as { readonly properties?: Record<string, object> }).properties ?? {};

const RecommendArgsType = type({
  questionnaire: QuestionnaireType,
  'archetypeHint?': 'string',
  'scope?': "'all' | 'upstream' | 'downstream'",
  'componentDirs?': 'string[]',
  'maxResults?': 'number',
  'peerCount?': 'number',
  'includeFieldLevelAddons?': 'boolean'
});

const DBX_MODEL_ARCHETYPE_RECOMMEND_TOOL: Tool = {
  name: 'dbx_model_archetype_recommend',
  description: [
    'Given a structured questionnaire describing a proposed Firestore model, returns the best-matching archetype, its derived axis values, the implied `collectionKind`, peer models that already use the archetype, and the alternatives considered.',
    '',
    'Use while designing the model (see the `dbx-design-models` guide), BEFORE scaffolding the model files. Answer a no with `false` instead of leaving it out: unanswered dimensions rule nothing out. Pair with `dbx_model_archetype_lookup` to browse the catalog and `dbx_model_archetype_search` to find more peers.',
    '',
    'Optional inputs:',
    '  • `scope`: `"all"` (default), `"upstream"`, or `"downstream"` for the peer-model search.',
    '  • `componentDirs`: explicit downstream component directories — overrides the default `components/*-firebase` discovery.',
    '  • `archetypeHint`: free-form override (any archetype slug). Scoring still runs; the recommender compares the hint against the data-driven answer.',
    '  • `peerCount`: max peer models to surface (default 5).',
    '  • `maxResults`: max alternatives to surface (default 3).',
    '  • `includeFieldLevelAddons`: emit the `Field-level add-ons` line (default true).'
  ].join('\n'),
  inputSchema: {
    type: 'object',
    properties: {
      questionnaire: {
        type: 'object',
        description: 'Filled questionnaire describing the proposed model. Only the listed dimensions are scored; unrecognized keys are ignored and reported in the output.',
        properties: QUESTIONNAIRE_JSON_SCHEMA_PROPERTIES,
        additionalProperties: true
      },
      archetypeHint: {
        type: 'string',
        description: 'Optional override (any archetype slug) to bias toward a known answer.'
      },
      scope: {
        type: 'string',
        enum: ['all', 'upstream', 'downstream'],
        default: 'all'
      },
      componentDirs: {
        type: 'array',
        items: { type: 'string' }
      },
      maxResults: { type: 'integer', default: DEFAULT_MAX_RESULTS },
      peerCount: { type: 'integer', default: DEFAULT_PEER_COUNT },
      includeFieldLevelAddons: { type: 'boolean', default: true }
    },
    required: ['questionnaire']
  }
};

interface ParsedRecommendArgs {
  readonly questionnaire: ArchetypeQuestionnaire;
  readonly archetypeHint: string | undefined;
  readonly scope: RecommendScope;
  readonly componentDirs: readonly string[] | undefined;
  readonly maxResults: number;
  readonly peerCount: number;
  readonly includeFieldLevelAddons: boolean;
  /**
   * Keys of the raw questionnaire that are not accepted dimensions. They are ignored by
   * the scorer and reported in the output.
   */
  readonly unrecognizedKeys: readonly string[];
}

function parseArgs(raw: unknown): ParsedRecommendArgs {
  const parsed = RecommendArgsType(raw);
  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }
  const result: ParsedRecommendArgs = {
    questionnaire: parsed.questionnaire,
    archetypeHint: parsed.archetypeHint,
    scope: parsed.scope ?? 'all',
    componentDirs: parsed.componentDirs,
    maxResults: parsed.maxResults ?? DEFAULT_MAX_RESULTS,
    peerCount: parsed.peerCount ?? DEFAULT_PEER_COUNT,
    includeFieldLevelAddons: parsed.includeFieldLevelAddons ?? true,
    unrecognizedKeys: readUnrecognizedQuestionnaireKeys(raw)
  };
  return result;
}

function readUnrecognizedQuestionnaireKeys(raw: unknown): readonly string[] {
  const rawQuestionnaire = (raw as { readonly questionnaire?: unknown } | undefined)?.questionnaire;
  let result: readonly string[] = [];
  if (rawQuestionnaire != null && typeof rawQuestionnaire === 'object') {
    result = Object.keys(rawQuestionnaire).filter((key) => !ACCEPTED_QUESTIONNAIRE_KEYS.has(key));
  }
  return result;
}

/**
 * Picks the alternatives to surface: the top `maxResults` runners-up, plus every archetype
 * whose expected `docIdSource` contains the answered one — "considered" must mean visible.
 *
 * @param ranked - Every scored archetype, ranked.
 * @param top - The archetype being recommended.
 * @param questionnaire - The caller's questionnaire.
 * @param maxResults - Max ranked runners-up to surface.
 * @returns The alternatives, in rank order.
 */
function pickAlternatives(ranked: readonly ScoredArchetype[], top: ScoredArchetype, questionnaire: ArchetypeQuestionnaire, maxResults: number): ScoredArchetype[] {
  const docIdSource = questionnaire.docIdSource;
  const runnersUp = ranked.filter((r) => r.archetype.slug !== top.archetype.slug);
  return runnersUp.filter((r, i) => i < maxResults || (docIdSource !== undefined && r.archetype.expected.docIdSource?.includes(docIdSource) === true));
}

interface BuildPeerPoolInput {
  readonly archetype: ModelArchetypeInfo;
  readonly axes: ResolvedAxes;
  readonly scope: RecommendScope;
  readonly downstream: DownstreamCatalog;
  readonly limit: number;
}

function buildPeerPool(input: BuildPeerPoolInput): readonly FirebaseModel[] {
  const pool: FirebaseModel[] = [];
  if (input.scope !== 'downstream') pool.push(...FIREBASE_MODELS);
  if (input.scope !== 'upstream') pool.push(...input.downstream.models);
  const slug = input.archetype.slug;
  const matched = pool.filter((m) => m.archetypes?.includes(slug) === true);
  // Try axis-tightened filter first; fall back to slug-only if the tightened filter is empty.
  const axisFilter = Object.entries(input.axes);
  let final = matched;
  if (axisFilter.length > 0) {
    const tightened = matched.filter((m) => {
      let ok = true;
      const slugAxes = m.archetypeAxesBySlug?.[slug];
      for (const [k, v] of axisFilter) {
        if (slugAxes?.[k] !== v) {
          ok = false;
          break;
        }
      }
      return ok;
    });
    if (tightened.length > 0) final = tightened;
  }
  return final.slice(0, input.limit);
}

const EMPTY_DOWNSTREAM_CATALOG: DownstreamCatalog = {
  models: [],
  modelGroups: [],
  packages: [],
  errors: [],
  discoveryUsed: false
};

/**
 * Handler for `dbx_model_archetype_recommend`.
 *
 * @param rawArgs - The unvalidated tool arguments.
 * @returns The rendered recommendation, or an error result on validation failure.
 */
export async function runArchetypeRecommend(rawArgs: unknown): Promise<ToolResult> {
  let result: ToolResult;
  try {
    const args = parseArgs(rawArgs);
    const cwd = process.cwd();
    const pathCheck = ensureComponentDirsValid(args.componentDirs, cwd);
    if (pathCheck === undefined) {
      const downstream = args.scope === 'upstream' ? EMPTY_DOWNSTREAM_CATALOG : await getDownstreamCatalog({ workspaceRoot: cwd, componentDirs: args.componentDirs });
      const scoreResult = scoreCatalog(args.questionnaire);
      const top = pickTopArchetype(scoreResult, args.archetypeHint);

      const axes = deriveAxes(top.archetype, args.questionnaire);
      const axisAlternatives = deriveAxisAlternatives(top.archetype, args.questionnaire);
      const addons = args.includeFieldLevelAddons ? deriveAddons(args.questionnaire) : [];
      const peers = buildPeerPool({
        archetype: top.archetype,
        axes,
        scope: args.scope,
        downstream,
        limit: args.peerCount
      });

      const alternatives = pickAlternatives(scoreResult.ranked, top, args.questionnaire, args.maxResults);

      const scopeLabel = `scope=${args.scope}`;
      const text = formatRecommendation({
        top,
        tied: scoreResult.tied,
        axes,
        axisAlternatives,
        addons,
        peers,
        alternatives,
        scopeLabel,
        unrecognizedKeys: args.unrecognizedKeys,
        acceptedDimensions: QUESTIONNAIRE_JSON_SCHEMA_PROPERTIES,
        shortCircuited: scoreResult.shortCircuited && top.archetype.slug === scoreResult.top.archetype.slug
      });
      result = { content: [{ type: 'text', text }] };
    } else {
      result = pathCheck;
    }
  } catch (err) {
    result = toolError(err instanceof Error ? err.message : String(err));
  }
  return result;
}

function ensureComponentDirsValid(componentDirs: readonly string[] | undefined, cwd: string): ToolResult | undefined {
  if (componentDirs === undefined) return undefined;
  let result: ToolResult | undefined;
  try {
    for (const dir of componentDirs) ensurePathInsideCwd(dir, cwd);
  } catch (err) {
    result = toolError(err instanceof Error ? err.message : String(err));
  }
  return result;
}

function pickTopArchetype(scoreResult: ReturnType<typeof scoreCatalog>, archetypeHint: string | undefined): ScoredArchetype {
  if (archetypeHint === undefined) return scoreResult.top;
  const resolved = resolveModelArchetype(archetypeHint);
  if (!resolved) return scoreResult.top;
  const hinted = scoreResult.ranked.find((r) => r.archetype.slug === resolved.archetype.slug);
  return hinted ?? scoreResult.top;
}

export const ARCHETYPE_RECOMMEND_TOOL: DbxTool = {
  definition: DBX_MODEL_ARCHETYPE_RECOMMEND_TOOL,
  run: runArchetypeRecommend
};
