/**
 * Discovers the directories the `*.api.ts` walker should crawl when
 * validating a firebase-component package against its paired API app.
 *
 * Some CRUD declarations live outside the component itself — e.g. the
 * notification, OIDC, and storage-file model groups are declared in
 * `@dereekb/firebase` (`packages/firebase/src/lib/model/...`) and pulled
 * into a downstream component through its `functions.ts` aggregator. To
 * reconcile them against the app's handler map we need to follow the
 * component's `@dereekb/*` dependencies and walk those packages too.
 *
 * In this workspace those packages resolve to source through the
 * `tsconfig.base.json` `paths` map. A downstream project has no such
 * entries, so there they resolve to the installed copy in `node_modules`.
 */

import type { Maybe } from '@dereekb/util';
import { readFile, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const TSCONFIG_BASE = 'tsconfig.base.json';
const COMPONENT_PACKAGE_JSON = 'package.json';
const COMPONENT_FUNCTIONS_FILE = 'src/lib/functions.ts';
const NODE_MODULES = 'node_modules';
const SRC_LIB_SUBPATH = 'src/lib';
const DBX_COMPONENTS_BASE_SCOPE = '@dereekb/';
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'] as const;
const DBX_COMPONENTS_MODULE_IMPORT = /\bfrom\s+['"](@dereekb\/[^'"]+)['"]/g;

export interface ApiSourceRoot {
  /**
   * Absolute directory to walk for `*.api.ts` files, or `*.api.d.ts` files when {@link installed} (typically `<pkg>/src/lib`).
   */
  readonly absDir: string;
  /**
   * Human-readable label identifying the contributing package (used for diagnostics).
   */
  readonly packageLabel: string;
  /**
   * Whether the root is a published package in `node_modules`, which ships `*.api.d.ts` files, rather than workspace source.
   */
  readonly installed: boolean;
}

export interface ResolveSourceRootsInput {
  readonly componentAbs: string;
  readonly workspaceRoot: string | undefined;
}

export interface ResolveSourceRootsResult {
  readonly roots: readonly ApiSourceRoot[];
  readonly workspaceRoot: string | undefined;
}

/**
 * Resolves the absolute directories the declaration walker should crawl.
 *
 * Always includes the component's own `src/lib`. When a workspace root is
 * resolvable (via `tsconfig.base.json`), additionally includes the
 * `src/lib` of each upstream `@dereekb/*` module the component's
 * `package.json` depends on or its `src/lib/functions.ts` imports, so
 * their `*.api.ts` files contribute declarations.
 *
 * @param input - The component path and (optional) cached workspace root.
 * @returns The resolved source roots and detected workspace root.
 */
export async function resolveApiSourceRoots(input: ResolveSourceRootsInput): Promise<ResolveSourceRootsResult> {
  const workspaceRoot = input.workspaceRoot ?? (await findWorkspaceRoot(input.componentAbs));
  const componentLib = join(input.componentAbs, SRC_LIB_SUBPATH);
  const seen = new Set<string>();
  const roots: ApiSourceRoot[] = [];

  if (await isDirectory(componentLib)) {
    seen.add(componentLib);
    roots.push({ absDir: componentLib, packageLabel: workspaceRoot ? toWorkspaceRel(workspaceRoot, input.componentAbs) : input.componentAbs, installed: false });
  }

  if (workspaceRoot) {
    const upstream = await resolveUpstreamRoots({ componentAbs: input.componentAbs, workspaceRoot });
    for (const root of upstream) {
      if (seen.has(root.absDir)) continue;
      seen.add(root.absDir);
      roots.push(root);
    }
  }

  return { roots, workspaceRoot };
}

/**
 * Walks upward from `startAbs` looking for the workspace root, identified by a `tsconfig.base.json` file.
 *
 * @param startAbs - Absolute directory to start the search from.
 * @returns The workspace root absolute path, or `undefined` when no `tsconfig.base.json` is found.
 */
export async function findWorkspaceRoot(startAbs: string): Promise<string | undefined> {
  let current = resolve(startAbs);
  for (;;) {
    const candidate = join(current, TSCONFIG_BASE);
    try {
      const s = await stat(candidate);
      if (s.isFile()) return current;
    } catch {
      /* not here */
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

interface ResolveUpstreamInput {
  readonly componentAbs: string;
  readonly workspaceRoot: string;
}

/**
 * Resolves the `src/lib` of every upstream `@dereekb/*` module the component uses.
 *
 * A module mapped in `tsconfig.base.json` resolves to its workspace source; any other module resolves to its
 * installed copy in the workspace's `node_modules`. Modules found in neither place are skipped.
 *
 * @param input - The component path and workspace root.
 * @returns The upstream source roots, one per distinct directory.
 */
async function resolveUpstreamRoots(input: ResolveUpstreamInput): Promise<readonly ApiSourceRoot[]> {
  const { componentAbs, workspaceRoot } = input;
  const modules = new Set([...(await readComponentDereekbDeps(componentAbs)), ...(await readFunctionsFileDereekbImports(componentAbs))]);
  const paths = await readTsconfigPaths(workspaceRoot);
  const seen = new Set<string>();
  const out: ApiSourceRoot[] = [];

  for (const packageName of modules) {
    const mappedRoot = paths ? resolvePackageRoot({ packageName, paths, workspaceRoot }) : undefined;
    const libDir = join(mappedRoot ?? join(workspaceRoot, NODE_MODULES, packageName), SRC_LIB_SUBPATH);

    if (!seen.has(libDir) && (await isDirectory(libDir))) {
      seen.add(libDir);
      out.push({ absDir: libDir, packageLabel: packageName, installed: mappedRoot == null });
    }
  }

  return out;
}

/**
 * Reads the `@dereekb/*` modules the component's `src/lib/functions.ts` imports.
 *
 * The functions file names every model group the app calls, so its imports find packages the component's
 * `package.json` does not list, and entry points such as `@dereekb/openrouter/firebase`.
 *
 * @param componentAbs - Absolute path of the component package.
 * @returns The imported module specifiers, or an empty array when the file is missing.
 */
async function readFunctionsFileDereekbImports(componentAbs: string): Promise<readonly string[]> {
  let text: string;

  try {
    text = await readFile(join(componentAbs, COMPONENT_FUNCTIONS_FILE), 'utf8');
  } catch {
    text = '';
  }

  return Array.from(text.matchAll(DBX_COMPONENTS_MODULE_IMPORT), (x) => x[1]);
}

async function readComponentDereekbDeps(componentAbs: string): Promise<readonly string[]> {
  const json = await readJsonFileSafe(join(componentAbs, COMPONENT_PACKAGE_JSON));
  const out = new Set<string>();
  if (isRecord(json)) {
    for (const field of DEPENDENCY_FIELDS) {
      addScopedDependencyNames(json[field], out);
    }
  }
  return Array.from(out);
}

/**
 * Adds every `@dereekb/*`-scoped key of one `package.json` dependency map
 * to `out`. Non-object fields are ignored.
 *
 * @param field - The raw value of a `dependencies`/`devDependencies`/`peerDependencies` entry.
 * @param out - The accumulating set of scoped dependency names.
 */
function addScopedDependencyNames(field: unknown, out: Set<string>): void {
  if (isRecord(field)) {
    for (const name of Object.keys(field)) {
      if (name.startsWith(DBX_COMPONENTS_BASE_SCOPE)) out.add(name);
    }
  }
}

/**
 * Reads and parses a JSON file, returning `undefined` on any read or parse
 * failure rather than throwing. An optional `preprocess` step transforms the
 * raw text before parsing (e.g. stripping comments from JSON-with-comments).
 *
 * @param path - Absolute path of the JSON file.
 * @param preprocess - Optional transform applied to the raw text before `JSON.parse`.
 * @returns The parsed value, or `undefined` when the file is missing or malformed.
 */
async function readJsonFileSafe(path: string, preprocess?: (raw: string) => string): Promise<unknown> {
  let raw: string | undefined;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    raw = undefined;
  }
  let json: unknown;
  if (raw !== undefined) {
    try {
      json = JSON.parse(preprocess ? preprocess(raw) : raw);
    } catch {
      json = undefined;
    }
  }
  return json;
}

interface PackagePathsMap {
  readonly entries: ReadonlyMap<string, string>;
}

async function readTsconfigPaths(workspaceRoot: string): Promise<PackagePathsMap | undefined> {
  const tsconfigPath = join(workspaceRoot, TSCONFIG_BASE);
  const json = await readJsonFileSafe(tsconfigPath, stripJsonComments);
  let result: PackagePathsMap | undefined;
  if (isRecord(json) && isRecord(json['compilerOptions']) && isRecord(json['compilerOptions']['paths'])) {
    const entries = new Map<string, string>();
    for (const [alias, target] of Object.entries(json['compilerOptions']['paths'])) {
      if (!Array.isArray(target) || target.length === 0) continue;
      const first = target[0];
      if (typeof first !== 'string') continue;
      entries.set(alias, first);
    }
    result = { entries };
  }
  return result;
}

interface ResolvePackageRootInput {
  readonly packageName: string;
  readonly paths: PackagePathsMap;
  readonly workspaceRoot: string;
}

/**
 * Resolves a `@dereekb/*` package name to its absolute root directory.
 *
 * Uses the workspace's `tsconfig.base.json` `paths` mapping for the bare
 * package name and treats the package root as the directory two segments
 * above the resolved `src/index.ts` target.
 *
 * @param input - Package name, parsed paths map, and workspace root.
 * @returns The absolute package root, or `undefined` when no mapping is found.
 */
function resolvePackageRoot(input: ResolvePackageRootInput): string | undefined {
  const target = input.paths.entries.get(input.packageName);
  if (!target) return undefined;
  const targetAbs = isAbsolute(target) ? target : resolve(input.workspaceRoot, target);
  // Path mappings point at `<pkg>/src/index.ts`; the package root is two segments up.
  return dirname(dirname(targetAbs));
}

async function isDirectory(path: string): Promise<boolean> {
  let result = false;
  try {
    const s = await stat(path);
    result = s.isDirectory();
  } catch {
    result = false;
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toWorkspaceRel(workspaceRoot: string, abs: string): string {
  const rel = relative(workspaceRoot, abs);
  return rel.split(sep).join('/');
}

/**
 * Strips `//` line comments and `/* *\/` block comments from a JSON-with-comments string.
 *
 * Necessary because some workspaces' `tsconfig.base.json` files contain
 * comments that would otherwise break `JSON.parse`.
 *
 * @param value - The JSON-with-comments source.
 * @returns The same source with comments replaced by whitespace.
 */
function stripJsonComments(value: string): string {
  const state: StripJsonState = { value, out: '', i: 0, inString: null };
  while (state.i < value.length) {
    if (state.inString) {
      consumeStringChar(state);
      continue;
    }
    if (tryEnterString(state)) continue;
    if (tryConsumeLineComment(state)) continue;
    if (tryConsumeBlockComment(state)) continue;
    state.out += value[state.i];
    state.i += 1;
  }
  return state.out;
}

interface StripJsonState {
  readonly value: string;
  out: string;
  i: number;
  inString: Maybe<'"' | "'">;
}

function consumeStringChar(state: StripJsonState): void {
  const { value, i } = state;
  const ch = value[i];
  state.out += ch;
  if (ch === '\\' && i + 1 < value.length) {
    state.out += value[i + 1];
    state.i = i + 2;
    return;
  }
  if (ch === state.inString) state.inString = null;
  state.i = i + 1;
}

function tryEnterString(state: StripJsonState): boolean {
  const ch = state.value[state.i];
  if (ch !== '"' && ch !== "'") return false;
  state.inString = ch;
  state.out += ch;
  state.i += 1;
  return true;
}

function tryConsumeLineComment(state: StripJsonState): boolean {
  const { value, i } = state;
  if (value[i] !== '/' || value[i + 1] !== '/') return false;
  let j = i;
  while (j < value.length && value[j] !== '\n') j += 1;
  state.i = j;
  return true;
}

function tryConsumeBlockComment(state: StripJsonState): boolean {
  const { value, i } = state;
  if (value[i] !== '/' || value[i + 1] !== '*') return false;
  let j = i + 2;
  while (j < value.length && !(value[j] === '*' && value[j + 1] === '/')) j += 1;
  state.i = j + 2;
  return true;
}
