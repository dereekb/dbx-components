#!/usr/bin/env node

/**
 * Extracts Firebase model metadata from @dereekb/firebase source files and
 * emits packages/dbx-cli/generated/firebase-models.generated.ts.
 *
 * Run from the workspace root (that's what `nx run dbx-components-mcp:generate-firebase-models`
 * guarantees). Scans every `.ts` file under packages/firebase/src/lib/model/
 * (skipping spec/test files) and pulls these patterns out of each file:
 *
 *   1. `export const <name>Identity = firestoreModelIdentity(...)` — model type + collection prefix
 *   2. `export interface <Name> { ... }` carrying the `@dbxModel` JSDoc tag — TS types + per-field tags
 *   3. `export const <name>Converter = snapshotConverterFunctions<<Name>>({ fields: { ... } })` — canonical persisted field list
 *   4. `export enum <Name> { ... }` — numeric enum values + descriptions
 *   5. `export abstract class <Name>FirestoreCollections { ... }` (or interface) carrying `@dbxModelGroup` — model-group container
 *
 * Detection is **tag-driven**: only `@dbxModel`-tagged interfaces become models in the registry.
 * Identities and converters are still linked by naming convention (`notificationBox` → `NotificationBox` →
 * `notificationBoxConverter`) since they aren't interfaces. Per-field long names are read from
 * `@dbxModelVariable <longName>` JSDoc tags on each property.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'oxfmt';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(SCRIPT_DIR, '..', '..', '..');
const MODEL_ROOT = join(WORKSPACE_ROOT, 'packages/firebase/src/lib/model');
const OUTPUT_FILE = join(WORKSPACE_ROOT, 'packages/dbx-cli/generated/firebase-models.generated.ts');

/** Canonical source package name embedded on every entry produced by this script. */
const UPSTREAM_PACKAGE_NAME = '@dereekb/firebase';

/** Common short field names that appear on many models and are poor detection signals. */
const COMMON_FIELDS = new Set(['cat', 'o', 'u', 's', 'fi', 'uid', 'mat', 'd']);

/** Marker-interface name for documents whose Firestore id IS a Firebase Auth user uid. */
const USER_KEYED_BY_ID_MARKER = 'UserRelatedById';

/** Marker-interface name for documents that carry an explicit `uid` field. */
const USER_RELATED_MARKER = 'UserRelated';

/** Marker-interface name for documents whose id IS a region key. */
const REGION_KEYED_BY_ID_MARKER = 'RegionRelatedById';

/** Marker-interface name for documents whose id IS a district key. */
const DISTRICT_KEYED_BY_ID_MARKER = 'DistrictRelatedById';

/**
 * Marker-interface name for documents whose Firestore id IS an external
 * vendor's id, regardless of which vendor. Models extend
 * `ExternalRelatedById<TId>` from `@dereekb/firebase`.
 */
const EXTERNAL_ID_KEYED_BY_ID_MARKER = 'ExternalRelatedById';

/**
 * Marker-interface name suffixes for documents keyed by a temporal bucket
 * code (year-week, year-month, …). Matched as suffixes so per-bucket markers
 * like `YearWeekRelatedById` and `WeekRelatedById` are picked up.
 */
const BUCKET_KEYED_BY_ID_SUFFIXES = ['YearWeekRelatedById', 'YearMonthRelatedById', 'WeekRelatedById', 'MonthRelatedById', 'BucketKeyRelatedById'];

/** Shape of an identifier acceptable as a `@dbxModelVariable` long name. */
const LONG_NAME_RE = /^[a-z][a-zA-Z0-9]*$/;

async function main() {
  const files = findTsFiles(MODEL_ROOT).filter((p) => !p.endsWith('.spec.ts') && !p.endsWith('.test.ts') && !p.endsWith('.id.ts'));
  const models = [];
  const modelGroups = [];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    if (!content.includes('firestoreModelIdentity(') && !content.includes('@dbxModelGroup')) continue;
    const extracted = extractFromFile(file, content);
    for (const m of extracted.models) models.push(m);
    for (const g of extracted.modelGroups) modelGroups.push(g);
  }

  applyCrossFileModelGroups(models, modelGroups);
  applyArchetypePostPass(models);

  // Sort for stable output: root collections first, then subcollections; alphabetical within.
  models.sort((a, b) => {
    const aRoot = a.parentIdentityConst ? 1 : 0;
    const bRoot = b.parentIdentityConst ? 1 : 0;
    if (aRoot !== bRoot) return aRoot - bRoot;
    return a.name.localeCompare(b.name);
  });
  modelGroups.sort((a, b) => a.name.localeCompare(b.name));

  const raw = emit(models, modelGroups);
  const formatted = await formatWithOxfmt(raw);
  writeFileSync(OUTPUT_FILE, formatted);
  console.log(`Wrote ${models.length} Firebase models and ${modelGroups.length} model groups to ${relative(WORKSPACE_ROOT, OUTPUT_FILE)}`);
}

/**
 * Runs the workspace's oxfmt config against the generated source so the
 * output matches what `oxfmt --write` would produce on the committed file.
 * Without this step the script's serializer and oxfmt disagree on quote
 * style and short-array formatting, which dirties the working tree on every run.
 *
 * oxfmt's programmatic `format` does not discover config files the way the CLI
 * does, so the workspace `.oxfmtrc.json` is loaded explicitly.
 */
async function formatWithOxfmt(source) {
  const config = JSON.parse(readFileSync(join(WORKSPACE_ROOT, '.oxfmtrc.json'), 'utf8'));
  delete config['$schema'];
  delete config.ignorePatterns;

  const { code, errors } = await format(OUTPUT_FILE, source, config);

  if (errors.length > 0) {
    throw new Error(`oxfmt failed to format ${relative(WORKSPACE_ROOT, OUTPUT_FILE)}: ${errors.map((x) => x.message).join(', ')}`);
  }

  return code;
}

function findTsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const stat = statSync(p);
    if (stat.isDirectory()) {
      out.push(...findTsFiles(p));
    } else if (entry.endsWith('.ts')) {
      out.push(p);
    }
  }
  return out;
}

function extractFromFile(file, content) {
  const relativePath = relative(WORKSPACE_ROOT, file).replaceAll('\\', '/');
  const identities = findIdentities(content);
  const interfaces = findInterfaces(content);
  const converters = findConverters(content);
  const enums = findEnums(content);
  const modelGroups = findModelGroups(content, relativePath);
  const collectionFactoryCalls = findCollectionFactoryCalls(content);

  const interfaceByName = new Map();
  for (const iface of interfaces) interfaceByName.set(iface.name, iface);
  const converterByInterface = new Map();
  for (const c of converters) converterByInterface.set(c.interfaceName, c);
  const enumNames = new Set(enums.map((e) => e.name));

  // Map model interface name → group name. A model belongs to whichever group references its
  // `<Model>FirestoreCollection*` types.
  const groupByModelName = new Map();
  for (const group of modelGroups) {
    for (const modelName of group.modelNames) {
      groupByModelName.set(modelName, group.name);
    }
  }

  const models = [];
  for (const id of identities) {
    const modelName = capitalize(id.modelType);
    const iface = interfaceByName.get(modelName);
    if (!iface?.tags.dbxModel) continue; // detection requires the @dbxModel tag
    const converter = converterByInterface.get(modelName);
    if (!converter) {
      console.warn(`[extract-firebase-models] ${relativePath}: @dbxModel '${modelName}' has no matching ${modelName[0].toLowerCase()}${modelName.slice(1)}Converter; skipping`);
      continue;
    }

    const ifaceProps = collectInheritedProps(iface, interfaceByName);

    const fields = converter.fields.map((f) => {
      const prop = ifaceProps.get(f.key);
      const enumFromType = prop?.tsType ? findEnumInType(prop.tsType, enumNames) : undefined;
      const enumFromConverter = findEnumInConverter(f.converter, enumNames);
      const enumRef = enumFromType ?? enumFromConverter;
      const optional = prop?.optional ?? f.converter.startsWith('optionalFirestore');
      const longName = resolveLongName({
        fieldName: f.key,
        propLongName: prop?.longName,
        modelName,
        relativePath
      });
      const field = {
        name: f.key,
        longName,
        converter: f.converter
      };
      if (prop?.tsType) field.tsType = prop.tsType;
      field.optional = optional;
      if (prop?.description) field.description = prop.description;
      if (enumRef) field.enumRef = enumRef;
      if (prop?.syncFlag) field.syncFlag = prop.syncFlag;
      return field;
    });

    const referencedEnums = new Set();
    for (const f of fields) if (f.enumRef) referencedEnums.add(f.enumRef);
    const relevantEnums = enums.filter((e) => referencedEnums.has(e.name));

    const detectionHints = fields.map((f) => f.name).filter((n) => !COMMON_FIELDS.has(n));

    const entry = {
      name: modelName,
      identityConst: id.identityConst,
      modelType: id.modelType,
      collectionPrefix: id.collectionPrefix,
      sourcePackage: UPSTREAM_PACKAGE_NAME,
      sourceFile: relativePath,
      fields,
      enums: relevantEnums,
      detectionHints
    };
    if (iface.description) entry.description = iface.description;
    if (id.parentIdentityConst) entry.parentIdentityConst = id.parentIdentityConst;
    const groupName = groupByModelName.get(modelName);
    if (groupName) entry.modelGroup = groupName;
    const factoryFnName = id.parentIdentityConst ? `${id.modelType}FirestoreCollectionFactory` : `${id.modelType}FirestoreCollection`;
    const collectionKind = collectionFactoryCalls.get(factoryFnName);
    if (collectionKind) entry.collectionKind = collectionKind;
    else console.warn(`[extract-firebase-models] ${relativePath}: ${modelName} could not detect collectionKind from factory \`${factoryFnName}\``);
    const extendedNames = collectExtendedNames(iface, interfaceByName);
    if (extendedNames.has(USER_KEYED_BY_ID_MARKER)) entry.userKeyedById = true;
    if (extendedNames.has(USER_RELATED_MARKER)) entry.hasUserUidField = true;
    if (extendedNames.has(REGION_KEYED_BY_ID_MARKER)) entry.regionKeyedById = true;
    if (extendedNames.has(DISTRICT_KEYED_BY_ID_MARKER)) entry.districtKeyedById = true;
    if (extendedNames.has(EXTERNAL_ID_KEYED_BY_ID_MARKER)) entry.externalIdKeyedById = true;
    if (BUCKET_KEYED_BY_ID_SUFFIXES.some((s) => hasNameWithSuffix(extendedNames, s))) entry.bucketKeyedById = true;
    if (iface.tags.dbxModelOrganizationalGroupRoot) entry.organizationalGroupRoot = true;
    if (iface.tags.dbxModelCompositeKey) entry.compositeKey = iface.tags.dbxModelCompositeKey;
    const aggregatesFrom = Array.isArray(iface.tags.dbxModelAggregatesFrom) ? iface.tags.dbxModelAggregatesFrom : [];
    if (aggregatesFrom.length > 0) entry.aggregatesFrom = aggregatesFrom;
    const archetypeOverrides = Array.isArray(iface.tags.dbxModelArchetypes) ? iface.tags.dbxModelArchetypes : [];
    let finalArchetypes;
    if (archetypeOverrides.length > 0) {
      finalArchetypes = archetypeOverrides.map((t) => ({ slug: t.slug, axes: t.axes }));
    } else {
      finalArchetypes = inferArchetype(entry);
    }
    if (finalArchetypes.length > 0) {
      entry.archetypes = finalArchetypes.map((a) => a.slug);
      const axesEntries = finalArchetypes.filter((a) => Object.keys(a.axes).length > 0).map((a) => [a.slug, a.axes]);
      if (axesEntries.length > 0) entry.archetypeAxesBySlug = Object.fromEntries(axesEntries);
    }
    models.push(entry);
  }

  const groups = modelGroups.map((g) => {
    const out = { name: g.name, containerName: g.containerName, sourcePackage: UPSTREAM_PACKAGE_NAME, sourceFile: relativePath };
    if (g.description) out.description = g.description;
    out.modelNames = g.modelNames;
    return out;
  });

  return { models, modelGroups: groups };
}

/**
 * Walks an interface's `extends` chain (within the same file) and merges every
 * ancestor's props into a single name → prop map. Closer ancestors win on conflict.
 */
function collectInheritedProps(iface, interfaceByName) {
  const out = new Map();
  const visited = new Set();
  const walk = (current) => {
    if (!current || visited.has(current.name)) return;
    visited.add(current.name);
    // Walk parents first so own props override.
    for (const parentName of current.extendsNames) {
      const parent = interfaceByName.get(parentName);
      if (parent) walk(parent);
    }
    for (const p of current.props) out.set(p.name, p);
  };
  walk(iface);
  return out;
}

/**
 * Collects every interface name reachable from `iface` via `extends`, walking
 * through same-file ancestors. Names whose declarations live in other files
 * (e.g. `UserRelatedById`, `UserRelated` from `@dereekb/firebase`'s `user.ts`)
 * are still recorded — they appear in some descendant's `extendsNames` list,
 * which is what we need for marker-name detection.
 */
function collectExtendedNames(iface, interfaceByName) {
  const out = new Set();
  const visited = new Set();
  const stack = [iface];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current.name)) continue;
    visited.add(current.name);
    for (const parentName of current.extendsNames) {
      out.add(parentName);
      const parent = interfaceByName.get(parentName);
      if (parent) stack.push(parent);
    }
  }
  return out;
}

/**
 * Returns `true` when at least one entry in `names` ends with `suffix`. Used
 * to match per-bucket `*YearWeekRelatedById` markers without requiring an
 * exact name match.
 */
function hasNameWithSuffix(names, suffix) {
  let result = false;
  for (const name of names) {
    if (name.endsWith(suffix)) {
      result = true;
      break;
    }
  }
  return result;
}

/**
 * Heuristic that derives an archetype slug from the partially-built model entry.
 *
 * Signals consulted (in priority order):
 *   1. Doc-id keying / parent fields (`userKeyedById`, `regionKeyedById`,
 *      `districtKeyedById`, `externalIdKeyedById`, `bucketKeyedById`).
 *   2. Collection kind (`root-singleton` → `system-state-singleton` /
 *      `root-singleton-aggregate`; `singleton-sub` → `single-item-sub`;
 *      `sub-collection` → `sub-collection-entity` baseline).
 *   3. Whether the model is a root collection vs. subcollection.
 *
 * Returns `{ slug, axes }` when the heuristic finds a high-confidence
 * archetype, or `undefined` when it cannot tag — at which point the model is
 * emitted without an `archetype` field and a maintainer is expected to add
 * `@dbxModelArchetype <slug>` to the interface JSDoc.
 */
function inferArchetype(entry) {
  let result = [];
  const isRoot = !entry.parentIdentityConst;
  const isSubcollection = Boolean(entry.parentIdentityConst);
  const kind = entry.collectionKind;
  const aggregatesFromNonEmpty = Array.isArray(entry.aggregatesFrom) && entry.aggregatesFrom.length > 0;
  if (entry.bucketKeyedById && isRoot) {
    result = [{ slug: 'denormalised-aggregate', axes: { keying: 'bucket-code' } }];
  } else if (entry.userKeyedById && isRoot) {
    result = [{ slug: 'user-keyed-entity-root', axes: {} }];
  } else if (entry.externalIdKeyedById && isRoot) {
    result = [{ slug: 'external-id-keyed-entity-root', axes: {} }];
  } else if ((entry.regionKeyedById || entry.districtKeyedById) && isRoot) {
    result = [
      { slug: 'geo-key-entity-root', axes: {} },
      { slug: 'model-tree-node', axes: {} }
    ];
  } else if (kind === 'root-singleton' && aggregatesFromNonEmpty) {
    result = [{ slug: 'root-singleton-aggregate', axes: {} }];
  } else if (kind === 'root-singleton') {
    result = [{ slug: 'system-state-singleton', axes: {} }];
  } else if (kind === 'singleton-sub') {
    result = [{ slug: 'single-item-sub', axes: {} }];
  } else if (kind === 'sub-collection' && isSubcollection) {
    result = [{ slug: 'sub-collection-entity', axes: {} }];
  } else if (isRoot && entry.organizationalGroupRoot) {
    result = [{ slug: 'group-root', axes: {} }];
  } else if (kind === 'root' && isRoot) {
    result = [{ slug: 'root-entity', axes: {} }];
  }
  return result;
}

/**
 * Mirrors `applyCrossFileModelGroupPostPass` in `src/scan/extract-models/index.ts`.
 * Assigns `modelGroup` in place to models whose `@dbxModelGroup` container lives in
 * a different file (e.g. `notification.taskbot.ts` models referenced by the container
 * in `notification.ts`); `extractFromFile` only sees containers in the model's own file.
 */
function applyCrossFileModelGroups(models, modelGroups) {
  const groupByModelName = new Map();
  for (const group of modelGroups) {
    for (const modelName of group.modelNames) groupByModelName.set(modelName, group.name);
  }
  for (const m of models) {
    if (m.modelGroup) continue;
    const groupName = groupByModelName.get(m.name);
    if (groupName) m.modelGroup = groupName;
  }
}

/**
 * Mirrors `applyArchetypePostPass` in `src/scan/extract-models/index.ts`.
 * Mutates each entry in place to add `treeRole` axis values for tree nodes
 * and the `siblingAggregatesFrom` flag when every aggregated peer lives in
 * the same model group.
 */
function applyArchetypePostPass(models) {
  const modelsByName = new Map(models.map((m) => [m.name, m]));
  const referencedAsParent = new Set();
  for (const m of models) {
    if (m.parentIdentityConst) referencedAsParent.add(m.parentIdentityConst);
  }
  for (const m of models) {
    const isTreeNode = Array.isArray(m.archetypes) && m.archetypes.includes('model-tree-node');
    if (isTreeNode) {
      let role;
      if (m.parentIdentityConst) {
        role = referencedAsParent.has(m.identityConst) ? 'intermediate' : 'leaf';
      } else {
        role = 'root';
      }
      const existing = m.archetypeAxesBySlug?.['model-tree-node'] || {};
      const nextSlugAxes = { ...existing, treeRole: role };
      m.archetypeAxesBySlug = { ...m.archetypeAxesBySlug, 'model-tree-node': nextSlugAxes };
    }
    if (Array.isArray(m.aggregatesFrom) && m.aggregatesFrom.length > 0 && m.modelGroup) {
      let allSibling = true;
      for (const name of m.aggregatesFrom) {
        const peer = modelsByName.get(name);
        if (!peer || peer.modelGroup !== m.modelGroup) {
          allSibling = false;
          break;
        }
      }
      if (allSibling) m.siblingAggregatesFrom = true;
    }
  }
}

/**
 * Picks the long name for a converter field. Order: explicit `@dbxModelVariable`,
 * then the field name itself (camelCase only). Warns and falls back to `name` when
 * neither produces a valid identifier — the registry spec test then surfaces the gap.
 */
function resolveLongName({ fieldName, propLongName, modelName, relativePath }) {
  if (propLongName && LONG_NAME_RE.test(propLongName)) return propLongName;
  if (propLongName) {
    console.warn(`[extract-firebase-models] ${relativePath}: ${modelName}.${fieldName} @dbxModelVariable '${propLongName}' is not a camelCase identifier; ignoring`);
  } else if (COMMON_FIELDS.has(fieldName) || fieldName.length < 4) {
    console.warn(`[extract-firebase-models] ${relativePath}: ${modelName}.${fieldName} is missing @dbxModelVariable`);
  } else if (!LONG_NAME_RE.test(fieldName)) {
    console.warn(`[extract-firebase-models] ${relativePath}: ${modelName}.${fieldName} is missing @dbxModelVariable and the field name is not a camelCase identifier`);
  }
  return fieldName;
}

function findIdentities(content) {
  const out = [];
  // The call can have a `/* @__PURE__ */` marker before it.
  const re = /export const (\w+Identity)\s*=\s*(?:\/\*[^*]*\*\/\s*)?firestoreModelIdentity\(/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const openParen = m.index + m[0].length - 1;
    const endParen = findMatching(content, openParen, '(', ')');
    if (endParen < 0) continue;
    const args = splitTopLevel(content.slice(openParen + 1, endParen));
    const quoted = /^['"]([^'"]+)['"]$/;
    let parentIdentityConst;
    let modelType;
    let collectionPrefix;
    if (args.length === 1) {
      const q = args[0].match(quoted);
      modelType = q ? q[1] : undefined;
    } else if (args.length === 2) {
      const q0 = args[0].match(quoted);
      if (q0) {
        modelType = q0[1];
        const q1 = args[1].match(quoted);
        collectionPrefix = q1 ? q1[1] : undefined;
      } else {
        parentIdentityConst = args[0];
        const q1 = args[1].match(quoted);
        modelType = q1 ? q1[1] : undefined;
      }
    } else if (args.length >= 3) {
      parentIdentityConst = args[0];
      const q1 = args[1].match(quoted);
      modelType = q1 ? q1[1] : undefined;
      const q2 = args[2].match(quoted);
      collectionPrefix = q2 ? q2[1] : undefined;
    }
    if (modelType) {
      out.push({ identityConst: m[1], modelType, collectionPrefix, parentIdentityConst });
    }
  }
  return out;
}

function findInterfaces(content) {
  const out = [];
  const re = /export interface (\w+)(?:<[^{]+>)?(?:\s+extends\s+([^{]+))?\s*\{/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const openIdx = content.indexOf('{', m.index + m[0].length - 1);
    if (openIdx < 0) continue;
    const endIdx = findMatching(content, openIdx, '{', '}');
    if (endIdx < 0) continue;
    const body = content.slice(openIdx + 1, endIdx);
    const props = parseInterfaceBody(body);
    const jsdoc = readPrecedingJsdoc(content, m.index);
    const extendsNames = parseExtendsClause(m[2]);
    out.push({
      name: m[1],
      description: jsdoc.description,
      tags: jsdoc.tags,
      extendsNames,
      props
    });
  }
  return out;
}

function parseInterfaceBody(body) {
  const out = [];
  const re = /(\/\*\*[\s\S]*?\*\/\s*)?(readonly\s+)?([A-Za-z_$][\w$]*)(\?)?:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const tsType = m[5].replaceAll(/\s+/g, ' ').trim();
    const isOptional = Boolean(m[4]) || tsType.startsWith('Maybe<');
    const rawJsdoc = m[1];
    const innerJsdoc = rawJsdoc ? rawJsdoc.replace(/^\/\*\*/, '').replace(/\*\/\s*$/, '') : undefined;
    const jsdoc = parseJsdocBlock(innerJsdoc);
    out.push({
      name: m[3],
      tsType,
      optional: isOptional,
      description: jsdoc.description,
      longName: jsdoc.tags.dbxModelVariable,
      syncFlag: jsdoc.tags.dbxModelVariableSyncFlag
    });
  }
  return out;
}

/**
 * Finds `<Name>FirestoreCollections` containers carrying the `@dbxModelGroup` tag,
 * matching either `export abstract class` or `export interface` declarations.
 *
 * The tag accepts an optional explicit name (`@dbxModelGroup Notification`). When
 * the bare marker is used, the group name defaults to the container name with the
 * `FirestoreCollections` suffix stripped — and the scanner warns so the gap
 * surfaces in the build log without failing the run.
 *
 * Extracts referenced model names by walking the body for `<Model>FirestoreCollection`,
 * `<Model>FirestoreCollectionFactory`, and `<Model>FirestoreCollectionGroup` type references.
 */
function findModelGroups(content, relativePath) {
  const out = [];
  const re = /export\s+(?:abstract\s+class|interface)\s+(\w+FirestoreCollections)\b[^{]*\{/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const openIdx = content.indexOf('{', m.index + m[0].length - 1);
    if (openIdx < 0) continue;
    const endIdx = findMatching(content, openIdx, '{', '}');
    if (endIdx < 0) continue;
    const jsdoc = readPrecedingJsdoc(content, m.index);
    const tagValue = jsdoc.tags.dbxModelGroup;
    if (!tagValue) continue;
    const containerName = m[1];
    const explicitName = typeof tagValue === 'string' ? tagValue : undefined;
    const name = resolveModelGroupName({ explicitName, containerName, relativePath });
    const body = content.slice(openIdx + 1, endIdx);
    const modelNames = extractGroupModelNames(body);
    const entry = { name, containerName, modelNames };
    if (jsdoc.description) entry.description = jsdoc.description;
    out.push(entry);
  }
  return out;
}

/**
 * Picks a group name. Order: explicit `@dbxModelGroup <name>` value, then the
 * container name with `FirestoreCollections` stripped. Warns when defaulting so
 * the missing argument shows up in the build log.
 */
function resolveModelGroupName({ explicitName, containerName, relativePath }) {
  if (explicitName) return explicitName;
  const stripped = containerName.replace(/FirestoreCollections$/, '');
  console.warn(`[extract-firebase-models] ${relativePath}: ${containerName} @dbxModelGroup is missing a name; defaulting to '${stripped}'`);
  return stripped;
}

function extractGroupModelNames(body) {
  const seen = new Set();
  const re = /\b([A-Z][A-Za-z0-9]*)FirestoreCollection(?:Factory|Group)?\b/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    seen.add(m[1]);
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

function parseExtendsClause(text) {
  if (!text) return [];
  return text
    .split(',')
    .map((s) => s.trim())
    .map((s) => s.replaceAll(/<[^>]*>/g, '').trim())
    .filter((s) => /^[A-Z][A-Za-z0-9_$]*$/.test(s));
}

function findConverters(content) {
  const out = [];
  const re = /export const (\w+Converter)\s*=\s*snapshotConverterFunctions<([^>]+)>\(/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const openParen = m.index + m[0].length - 1;
    const endParen = findMatching(content, openParen, '(', ')');
    if (endParen < 0) continue;
    const inner = content.slice(openParen + 1, endParen);
    const fieldsIdx = inner.indexOf('fields:');
    if (fieldsIdx < 0) continue;
    const openBrace = inner.indexOf('{', fieldsIdx);
    if (openBrace < 0) continue;
    const endBrace = findMatching(inner, openBrace, '{', '}');
    if (endBrace < 0) continue;
    const fields = parseFieldsBody(inner.slice(openBrace + 1, endBrace));
    out.push({ converterConst: m[1], interfaceName: m[2].trim(), fields });
  }
  return out;
}

function parseFieldsBody(body) {
  const out = [];
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /[\s,]/.test(body[i])) i++;
    if (i >= body.length) break;
    const rest = body.slice(i);
    const km = rest.match(/^([A-Za-z_$][\w$]*)\s*:\s*/);
    if (!km) {
      i++;
      continue;
    }
    const key = km[1];
    i += km[0].length;
    const exprStart = i;
    let depth = 0;
    /**
     * Depth of open type-argument lists (`<...>`), tracked separately from bracket
     * depth so that a comma *inside* a generic argument list does not end the field
     * expression. Without this, `e: firestoreObjectMap<A, FirestoreModelData<A>, B>({ ... })`
     * truncates at the first type-argument comma and the remainder of the fields
     * object is re-parsed as bogus additional fields.
     *
     * A `<` only opens a level when it directly follows an identifier character or a
     * closing `>`, and a `>` only closes one when a level is open and the previous
     * character is not `=`. That keeps `a < b` comparisons and the `>` in `=>`
     * (e.g. `firestoreNumber({ default: () => yearWeekCode(new Date()) })`) from
     * being mistaken for type arguments.
     */
    let angleDepth = 0;
    let inString = null;
    while (i < body.length) {
      const c = body[i];
      const prev = body[i - 1] ?? '';
      if (inString) {
        if (c === inString && prev !== '\\') inString = null;
        i++;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        inString = c;
        i++;
        continue;
      }
      if (c === '{' || c === '(' || c === '[') depth++;
      else if (c === '}' || c === ')' || c === ']') depth--;
      else if (c === '<' && /[\w$>]/.test(prev)) angleDepth++;
      else if (c === '>' && angleDepth > 0 && prev !== '=') angleDepth--;
      else if (c === ',' && depth === 0 && angleDepth === 0) break;
      i++;
    }
    const expr = body.slice(exprStart, i).replaceAll(/\s+/g, ' ').trim();
    out.push({ key, converter: expr });
  }
  return out;
}

/**
 * Walks every `export function <name>(...): <ReturnType> { ... }` declaration
 * and records the first `firestoreContext.*` collection-factory call inside
 * its body. The return value maps function name → {@link FirestoreCollectionKind}
 * for the four canonical shapes (`firestoreCollection`,
 * `rootSingleItemFirestoreCollection`, `firestoreCollectionWithParent`,
 * `singleItemFirestoreCollection`). Functions that don't make a recognised
 * call are omitted.
 */
function findCollectionFactoryCalls(content) {
  const out = new Map();
  const re = /export\s+function\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const fnName = m[1];
    const openParen = content.indexOf('(', m.index + m[0].length - 1);
    const closeParen = findMatching(content, openParen, '(', ')');
    if (closeParen < 0) continue;
    const openBrace = content.indexOf('{', closeParen);
    if (openBrace < 0) continue;
    const closeBrace = findMatching(content, openBrace, '{', '}');
    if (closeBrace < 0) continue;
    const body = content.slice(openBrace + 1, closeBrace);
    const kind = detectCollectionKindInBody(body);
    if (kind) out.set(fnName, kind);
  }
  return out;
}

/**
 * Looks for the first recognised `firestoreContext.<method>(` call expression
 * inside a function body and maps it to a {@link FirestoreCollectionKind}.
 * Pattern matches `<expr>.<method>(` so it works with intermediate locals
 * (e.g. `return (parent) => firestoreContext.singleItemFirestoreCollection({...})`).
 */
function detectCollectionKindInBody(body) {
  const re = /\.(firestoreCollection|rootSingleItemFirestoreCollection|firestoreCollectionWithParent|singleItemFirestoreCollection)\s*\(/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    switch (m[1]) {
      case 'firestoreCollection':
        return 'root';
      case 'rootSingleItemFirestoreCollection':
        return 'root-singleton';
      case 'firestoreCollectionWithParent':
        return 'sub-collection';
      case 'singleItemFirestoreCollection':
        return 'singleton-sub';
    }
  }
  return undefined;
}

function findEnums(content) {
  const out = [];
  const re = /export enum (\w+)\s*\{/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const openIdx = content.indexOf('{', m.index + m[0].length - 1);
    if (openIdx < 0) continue;
    const endIdx = findMatching(content, openIdx, '{', '}');
    if (endIdx < 0) continue;
    const body = content.slice(openIdx + 1, endIdx);
    const entry = {
      name: m[1],
      values: parseEnumBody(body)
    };
    const description = extractPrecedingJsdoc(content, m.index);
    if (description) entry.description = description;
    out.push(entry);
  }
  return out;
}

/**
 * Finds the JSDoc block immediately preceding `pos` — i.e. a `/** ... *\/`
 * separated from the declaration by only whitespace. Returns the first
 * paragraph of the description, or undefined when no immediately-preceding
 * JSDoc exists.
 */
function extractPrecedingJsdoc(content, pos) {
  return readPrecedingJsdoc(content, pos).description;
}

/**
 * Like {@link extractPrecedingJsdoc}, but returns the parsed JSDoc record
 * (description plus structured tag values) so callers can inspect `@dbxModel`,
 * `@dbxModelGroup`, and other custom tags.
 */
function readPrecedingJsdoc(content, pos) {
  let i = pos - 1;
  while (i >= 0 && /\s/.test(content[i])) i--;
  if (i < 2) return { description: undefined, tags: {} };
  if (content[i] !== '/' || content[i - 1] !== '*') return { description: undefined, tags: {} };
  const commentEnd = i - 1;
  const commentStart = content.lastIndexOf('/**', commentEnd - 1);
  if (commentStart < 0) return { description: undefined, tags: {} };
  const body = content.slice(commentStart + 3, commentEnd);
  return parseJsdocBlock(body);
}

/**
 * Parses a JSDoc block body (the text between `/**` and `*\/`) into its
 * leading description paragraph plus a record of recognized custom tag values.
 *
 * Returns `{ description, tags }` where `tags` carries:
 *   - `dbxModel: true` if the block contains `@dbxModel`
 *   - `dbxModelGroup: <name> | true` if the block contains `@dbxModelGroup [name]`
 *      — the value is the explicit group name when supplied, otherwise `true`
 *      to signal the bare marker so the caller can derive a default + warn.
 *   - `dbxModelVariable: <identifier>` if the block contains `@dbxModelVariable <name>`
 *
 * Other tags are ignored. Description text after a tag line is dropped — this
 * matches the existing first-paragraph behaviour.
 */
function parseJsdocBlock(body) {
  const tags = { dbxModelArchetypes: [], dbxModelAggregatesFrom: [] };
  if (!body) return { description: undefined, tags };
  const stripped = body.split('\n').map((l) => l.replace(/^\s*\*\s?/, '').trim());
  // Description paragraph: lines until the first blank or first @-tag.
  const descLines = [];
  for (const line of stripped) {
    if (line.startsWith('@')) break;
    if (line.length === 0) {
      if (descLines.length > 0) break;
      continue;
    }
    descLines.push(line);
  }
  const description = descLines.length > 0 ? descLines.join(' ').trim() : undefined;
  // Tag scan across the whole block.
  for (const line of stripped) {
    if (!line.startsWith('@')) continue;
    const match = /^@(\w+)\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, tag, rest] = match;
    const value = rest.trim();
    if (tag === 'dbxModel') {
      tags.dbxModel = true;
    } else if (tag === 'dbxModelGroup') {
      tags.dbxModelGroup = value.length > 0 ? value : true;
    } else if (tag === 'dbxModelVariable') {
      tags.dbxModelVariable = value || '';
    } else if (tag === 'dbxModelVariableSyncFlag') {
      // Captures the rest-of-line text describing what this flag synchronizes.
      // Multi-line continuations are dropped to match the existing first-paragraph contract.
      if (value.length > 0) {
        tags.dbxModelVariableSyncFlag = value;
      }
    } else if (tag === 'dbxModelOrganizationalGroupRoot') {
      tags.dbxModelOrganizationalGroupRoot = true;
    } else if (tag === 'dbxModelCompositeKey') {
      // `@dbxModelCompositeKey from=<ModelA>[,<ModelB>...] encoding=<two-way|one-way>` — only a
      // well-formed declaration (both parts present) is published; the ts-morph extractor's
      // validators own the malformed-tag findings.
      const parsed = parseCompositeKeyTagValue(value);
      if (parsed) tags.dbxModelCompositeKey = parsed;
    } else if (tag === 'dbxModelArchetype') {
      // `@dbxModelArchetype <slug>[ axisKey=val,axisKey=val,...]` — explicit override
      // for the heuristic-driven archetype tag. Repeatable; one occurrence per slug.
      const parsed = parseArchetypeTagValue(value);
      if (parsed) tags.dbxModelArchetypes.push(parsed);
    } else // `@dbxModelAggregatesFrom <ModelName>` — repeatable. Captures the upstream
    // model names whose data this model aggregates from.
    if (tag === 'dbxModelAggregatesFrom' && value.length > 0) {
      const name = value.split(/\s+/)[0];
      if (/^[A-Z][A-Za-z0-9_$]*$/.test(name)) tags.dbxModelAggregatesFrom.push(name);
    }
  }
  return { description: description && description.length > 0 ? description : undefined, tags };
}

/**
 * Parses a `@dbxModelCompositeKey from=<ModelA>[,<ModelB>...] encoding=<two-way|one-way>` tag value
 * (or the wildcard `from=*`) into `{ from, encoding }`. Returns `undefined` when either part is
 * missing or the encoding is not `two-way` / `one-way`.
 *
 * @param value - raw tag value text (everything after `@dbxModelCompositeKey`)
 * @returns parsed declaration, or `undefined` when malformed
 */
function parseCompositeKeyTagValue(value) {
  let from;
  let encoding;
  for (const token of value.trim().split(/\s+/)) {
    const eq = token.indexOf('=');
    if (eq <= 0) continue;
    const key = token.slice(0, eq);
    const v = token.slice(eq + 1);
    if (key === 'from' && v === '*') {
      from = '*';
    } else if (key === 'from') {
      const names = v
        .split(',')
        .map((x) => x.trim())
        .filter((x) => /^[A-Za-z][A-Za-z0-9_$]*$/.test(x));
      if (names.length > 0) from = names;
    } else if (key === 'encoding' && (v === 'two-way' || v === 'one-way')) {
      encoding = v;
    }
  }
  return from !== undefined && encoding !== undefined ? { from, encoding } : undefined;
}

/**
 * Parses a `@dbxModelArchetype <slug>[ axisKey=val,axisKey=val,...]` tag value
 * into `{ slug, axes }`. Slug must be hyphen-lowercase identifier; axes are
 * pulled from a comma-separated `key=value` list following an optional space.
 * Returns `undefined` when the tag has no slug.
 *
 * @param value - raw tag value text (everything after `@dbxModelArchetype`)
 * @returns parsed override, or `undefined` when the slug is missing
 */
function parseArchetypeTagValue(value) {
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  const spaceIdx = trimmed.indexOf(' ');
  const slug = spaceIdx >= 0 ? trimmed.slice(0, spaceIdx).trim() : trimmed;
  if (!/^[a-z][a-z0-9-]*$/.test(slug)) return undefined;
  const axes = {};
  if (spaceIdx >= 0) {
    const rest = trimmed.slice(spaceIdx + 1).trim();
    for (const pair of rest.split(',')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const key = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (key.length > 0 && v.length > 0) axes[key] = v;
    }
  }
  return { slug, axes };
}

function parseEnumValue(raw) {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const first = trimmed.charAt(0);
  if (first === "'" || first === '"') {
    return trimmed.slice(1, -1);
  }
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  return Number(trimmed);
}

function parseEnumBody(body) {
  const out = [];
  const entryRe = /(?:\/\*\*([\s\S]*?)\*\/\s*)?([A-Z][A-Z0-9_]*)(\s*=\s*[^,\n]+)?\s*,?/g;
  let m;
  let autoValue = 0;
  while ((m = entryRe.exec(body)) !== null) {
    if (!m[2]) continue;
    const valueExpr = m[3] ? m[3].replace(/^\s*=\s*/, '') : undefined;
    const parsed = parseEnumValue(valueExpr);
    let value;
    if (parsed === undefined) {
      value = autoValue;
      autoValue++;
    } else if (typeof parsed === 'number') {
      value = parsed;
      autoValue = value + 1;
    } else {
      value = parsed;
    }
    const entry = { name: m[2], value };
    const desc = cleanJsdoc(m[1]);
    if (desc) entry.description = desc;
    out.push(entry);
  }
  return out;
}

function findEnumInType(tsType, enumNames) {
  for (const name of enumNames) {
    const re = new RegExp(String.raw`\b${name}\b`);
    if (re.test(tsType)) return name;
  }
  return undefined;
}

function findEnumInConverter(expr, enumNames) {
  const m = expr.match(/firestoreEnum<(\w+)>|optionalFirestoreEnum<(\w+)>/);
  if (!m) return undefined;
  const name = m[1] ?? m[2];
  return enumNames.has(name) ? name : undefined;
}

function findMatching(content, openIdx, open, close) {
  let depth = 0;
  let inString = null;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = openIdx; i < content.length; i++) {
    const c = content[i];
    const prev = content[i - 1];
    if (inLineComment) {
      if (c === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (prev === '*' && c === '/') inBlockComment = false;
      continue;
    }
    if (inString) {
      if (c === inString && prev !== '\\') inString = null;
      continue;
    }
    if (c === '/' && content[i + 1] === '/') {
      inLineComment = true;
      continue;
    }
    if (c === '/' && content[i + 1] === '*') {
      inBlockComment = true;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      inString = c;
      continue;
    }
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevel(s) {
  const out = [];
  let depth = 0;
  let start = 0;
  let inString = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const prev = s[i - 1];
    if (inString) {
      if (c === inString && prev !== '\\') inString = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      inString = c;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      out.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = s.slice(start).trim();
  if (tail.length > 0) out.push(tail);
  return out;
}

function cleanJsdoc(jsdoc) {
  if (!jsdoc) return undefined;
  const lines = jsdoc
    .split('\n')
    .map((l) => l.trim().replace(/^\*\s?/, ''))
    .filter((l) => l.length > 0 && !l.startsWith('@'));
  if (lines.length === 0) return undefined;
  const firstParagraph = [];
  for (const line of lines) {
    if (line.length === 0) break;
    firstParagraph.push(line);
  }
  const joined = firstParagraph.join(' ').trim();
  return joined.length > 0 ? joined : undefined;
}

function capitalize(s) {
  return s[0].toUpperCase() + s.slice(1);
}

function emit(models, modelGroups) {
  const modelsBody = serializeArray(models, 0);
  const groupsBody = serializeArray(modelGroups, 0);
  return `// THIS FILE IS GENERATED by scripts/extract-firebase-models.mjs.\n// Do not edit by hand. Run \`npx nx generate-firebase-models dbx-components-mcp\`.\n\nimport type { FirebaseModel, FirebaseModelGroup } from '../src/lib/mcp-scan/registry/firebase-models.js';\n\nexport const FIREBASE_MODELS: readonly FirebaseModel[] = ${modelsBody};\n\nexport const FIREBASE_MODEL_GROUPS: readonly FirebaseModelGroup[] = ${groupsBody};\n`;
}

/**
 * Custom serializer that emits JS-style object literals with identifier keys
 * and single-quoted strings — matches the workspace's hand-formatted style so
 * regenerating doesn't dirty the working tree on every run. JSON.stringify
 * would emit double-quoted keys and strings, which fights the codebase style.
 */
function serializeValue(value, indent) {
  if (value === null || value === undefined) return 'undefined';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return serializeString(value);
  if (Array.isArray(value)) return serializeArray(value, indent);
  if (typeof value === 'object') return serializeObject(value, indent);
  throw new Error(`Unsupported value type: ${typeof value}`);
}

function serializeString(s) {
  // Prefer single quotes. Escape backslashes and single quotes; preserve other characters.
  const escaped = s
    .replaceAll('\\', String.raw`\\`)
    .replaceAll("'", String.raw`\'`)
    .replaceAll('\n', String.raw`\n`)
    .replaceAll('\r', String.raw`\r`)
    .replaceAll('\t', String.raw`\t`);
  return `'${escaped}'`;
}

const IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/;

function serializeKey(key) {
  return IDENTIFIER_RE.test(key) ? key : serializeString(key);
}

function serializeArray(arr, indent) {
  if (arr.length === 0) return '[]';
  const pad = '  '.repeat(indent + 1);
  const closePad = '  '.repeat(indent);
  const items = arr.map((item) => `${pad}${serializeValue(item, indent + 1)}`);
  return `[\n${items.join(',\n')}\n${closePad}]`;
}

function serializeObject(obj, indent) {
  const keys = Object.keys(obj);
  if (keys.length === 0) return '{}';
  const pad = '  '.repeat(indent + 1);
  const closePad = '  '.repeat(indent);
  const lines = keys.map((key) => `${pad}${serializeKey(key)}: ${serializeValue(obj[key], indent + 1)}`);
  return `{\n${lines.join(',\n')}\n${closePad}}`;
}

await main();
