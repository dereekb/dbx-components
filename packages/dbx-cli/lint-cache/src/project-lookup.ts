import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Maybe } from '@dereekb/util';
import { join, relative } from 'node:path';

import { DEFAULT_LINT_CACHE_LINTER, LINT_CACHE_LINTER_TARGET_NAMES } from './types';

/**
 * The Nx target consulted when a caller does not name one.
 */
const DEFAULT_TARGET_NAME = LINT_CACHE_LINTER_TARGET_NAMES[DEFAULT_LINT_CACHE_LINTER];

/**
 * Directory names that are never descended into during project discovery:
 * dependency installs, build output, and tool caches. Any directory whose name
 * starts with `.` (hidden, e.g. `.git`, `.nx`, `.angular`, `.next`) is skipped
 * too. Applied both when picking top-level dirs to scan and at every level of
 * the recursive walk.
 */
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', 'coverage', '.nx', '.angular', '.next']);

export interface ProjectInfo {
  readonly name: string;
  readonly projectRoot: string;
  readonly absoluteRoot: string;
  readonly hasLintTarget: boolean;
}

/**
 * Project names that have a given target in the Nx *project graph*, cached per
 * `(workspaceRoot, targetName)` for the life of the process.
 *
 * Needed because an **inferred** target — the kind `@nx/eslint/plugin` and `@nx/oxlint`
 * produce — may exist only in the graph, with no key in `project.json`, so the disk scan
 * below cannot see it. Reading the graph costs a subprocess that takes seconds, so it is
 * consulted lazily (see {@link resolveInferredTargets}).
 */
const graphTargetCache = new Map<string, ReadonlySet<string>>();

/**
 * Asks Nx which projects have a given target, including targets contributed by
 * inference plugins rather than declared in `project.json`.
 *
 * Failure is non-fatal and yields an empty set, so callers fall back to the targets
 * declared in `project.json`. It is reported on stderr, because a project whose target
 * is only inferred is then skipped.
 *
 * @param workspaceRoot - Absolute path to the Nx workspace root.
 * @param targetName - The target to look for, e.g. `oxlint`.
 * @returns The set of project names Nx reports as having that target.
 */
export function projectNamesWithTarget(workspaceRoot: string, targetName: string): ReadonlySet<string> {
  const key = `${workspaceRoot}\u0000${targetName}`;
  let cached = graphTargetCache.get(key);

  if (!cached) {
    let names: readonly string[];
    try {
      const stdout = execFileSync('npx', ['nx', 'show', 'projects', `--with-target=${targetName}`, '--json'], {
        cwd: workspaceRoot,
        encoding: 'utf8',
        env: { ...process.env, FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const parsed = JSON.parse(stdout) as unknown;
      names = Array.isArray(parsed) ? (parsed.filter((n) => typeof n === 'string') as readonly string[]) : [];
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.warn(`[warn] could not ask Nx which projects have a "${targetName}" target, so only projects that declare it in project.json are linted: ${message}`);
      names = [];
    }
    cached = new Set(names);
    graphTargetCache.set(key, cached);
  }

  return cached;
}

/**
 * Enumerates the workspace root's immediate child directories that are eligible
 * to contain Nx projects. Every visible directory is returned except the
 * dependency/build/cache directories in {@link SKIP_DIR_NAMES} and any hidden
 * directory (leading `.`). Replacing a fixed allowlist with this scan makes
 * discovery agnostic to where a workspace keeps its projects — `apps/`,
 * `packages/`, `tools/`, `components/`, `libs/`, or anything else — which honors
 * the "every project with a lint target" contract of `build-many` / `list-projects`.
 *
 * @param workspaceRoot - Absolute path to the Nx workspace root.
 * @returns The scannable top-level directory names, sorted for a deterministic walk order.
 */
function discoverTopLevelDirs(workspaceRoot: string): readonly string[] {
  let dirs: readonly string[];
  try {
    dirs = readdirSync(workspaceRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !SKIP_DIR_NAMES.has(e.name) && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    dirs = [];
  }
  return dirs;
}

/**
 * Locates an Nx project by name. Auto-scans every top-level directory of the
 * workspace (skipping the dependency/build/cache and hidden dirs filtered by
 * {@link discoverTopLevelDirs}), so the project is found regardless of which
 * top-level directory holds it (`apps/`, `packages/`, `tools/`, `components/`,
 * `libs/`, …). Falls back to the workspace-root project.json.
 *
 * `hasLintTarget` reflects `project.json` only: a target that exists only in the
 * Nx graph is reported as `false` here.
 *
 * @param workspaceRoot - Absolute path to the Nx workspace root.
 * @param projectName - The Nx project name to locate (matches against the `name` field in project.json).
 * @param targetName - The lint target to report on via `hasLintTarget`. Defaults to `lint`.
 * @returns The matched project info, or `null` if no project with that name was found.
 */
export function findProject(workspaceRoot: string, projectName: string, targetName: string = DEFAULT_TARGET_NAME): Maybe<ProjectInfo> {
  let result: Maybe<ProjectInfo> = null;

  for (const dir of discoverTopLevelDirs(workspaceRoot)) {
    if (result) break;
    result = walkForProject({ workspaceRoot, dir: join(workspaceRoot, dir), projectName, targetName });
  }

  if (!result) {
    const rootProject = readProjectJson(join(workspaceRoot, 'project.json'));
    if (rootProject?.name === projectName) {
      result = toProjectInfo({ workspaceRoot, projectRoot: workspaceRoot, pj: rootProject, targetName });
    }
  }

  return result;
}

interface WalkForProjectInput {
  readonly workspaceRoot: string;
  readonly dir: string;
  readonly projectName: string;
  readonly targetName: string;
}

function walkForProject(input: WalkForProjectInput): Maybe<ProjectInfo> {
  const { workspaceRoot, dir, projectName, targetName } = input;
  let found: Maybe<ProjectInfo> = null;
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (found) break;
    if (!e.isDirectory()) continue;
    if (SKIP_DIR_NAMES.has(e.name) || e.name.startsWith('.')) continue;
    const childDir = join(dir, e.name);
    const pjPath = join(childDir, 'project.json');
    if (existsSync(pjPath)) {
      const pj = readProjectJson(pjPath);
      if (pj?.name === projectName) {
        found = toProjectInfo({ workspaceRoot, projectRoot: childDir, pj, targetName });
        continue;
      }
    }
    found = walkForProject({ workspaceRoot, dir: childDir, projectName, targetName });
  }
  return found;
}

/**
 * Walks the workspace and returns every project. Auto-scans every top-level
 * directory (skipping the dependency/build/cache and hidden dirs filtered by
 * {@link discoverTopLevelDirs}), so projects are found wherever a workspace
 * keeps them — not just under `apps/`, `packages/`, or `tools/`. Filtering by
 * `hasLintTarget` is left to the caller so this stays useful for future
 * inspection commands that do not care whether `lint` is wired up.
 *
 * An **inferred** target (one contributed by an Nx plugin: `lint` by
 * `@nx/eslint/plugin`, `oxlint` by `@nx/oxlint`) may have no key in `project.json`,
 * and the disk scan alone then reports `hasLintTarget: false`. Pass
 * `options.resolveInferredTargets` to also look those up in the Nx project graph.
 * It is opt-in because the query takes seconds: a caller that filters the projects
 * should filter first and pass the rest to {@link resolveInferredTargets}.
 *
 * @param workspaceRoot - Absolute path to the Nx workspace root.
 * @param targetName - The lint target to report on via `hasLintTarget`. Defaults to `lint`.
 * @param options - Set `resolveInferredTargets` to also find targets that exist only in the Nx project graph.
 * @returns Every discovered project, sorted by name.
 */
export function listProjects(workspaceRoot: string, targetName: string = DEFAULT_TARGET_NAME, options: ListProjectsOptions = {}): readonly ProjectInfo[] {
  const out: ProjectInfo[] = [];

  for (const dir of discoverTopLevelDirs(workspaceRoot)) {
    collectProjects({ workspaceRoot, dir: join(workspaceRoot, dir), out, targetName });
  }

  const rootProject = readProjectJson(join(workspaceRoot, 'project.json'));
  if (rootProject) out.push(toProjectInfo({ workspaceRoot, projectRoot: workspaceRoot, pj: rootProject, targetName }));

  out.sort((a, b) => a.name.localeCompare(b.name));

  return options.resolveInferredTargets ? resolveInferredTargets(workspaceRoot, targetName, out) : out;
}

export interface ListProjectsOptions {
  /**
   * Also set `hasLintTarget` for a target that exists only in the Nx project
   * graph, with no key in `project.json`.
   */
  readonly resolveInferredTargets?: boolean;
}

/**
 * Marks the projects whose target exists only in the Nx project graph.
 *
 * An inferred target may have no key in `project.json`: Nx 24's lint conversion deletes the key when no option is
 * left to keep. Nx is asked only when at least one of `projects` declares no target, because the query takes
 * seconds. A declared target always keeps its flag, so a key that Nx drops still runs and fails loudly instead of
 * being skipped.
 *
 * @param workspaceRoot - Absolute path to the Nx workspace root.
 * @param targetName - The target to look up in the graph.
 * @param projects - The projects to resolve, as read from disk.
 * @returns The same projects in the same order, with `hasLintTarget` also set for inferred targets.
 */
export function resolveInferredTargets(workspaceRoot: string, targetName: string, projects: readonly ProjectInfo[]): readonly ProjectInfo[] {
  let result = projects;
  if (projects.some((p) => !p.hasLintTarget)) {
    const names = projectNamesWithTarget(workspaceRoot, targetName);
    result = projects.map((p) => (p.hasLintTarget || !names.has(p.name) ? p : { ...p, hasLintTarget: true }));
  }
  return result;
}

interface CollectProjectsInput {
  readonly workspaceRoot: string;
  readonly dir: string;
  readonly out: ProjectInfo[];
  readonly targetName: string;
}

function collectProjects(input: CollectProjectsInput): void {
  const { workspaceRoot, dir, out, targetName } = input;
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (SKIP_DIR_NAMES.has(e.name) || e.name.startsWith('.') || e.name === 'src') continue;
    const childDir = join(dir, e.name);
    const pjPath = join(childDir, 'project.json');
    if (existsSync(pjPath)) {
      const pj = readProjectJson(pjPath);
      if (pj) out.push(toProjectInfo({ workspaceRoot, projectRoot: childDir, pj, targetName }));
    }
    // Keep recursing — this workspace nests sub-projects (e.g. packages/dbx-cli/lint-cache).
    collectProjects({ workspaceRoot, dir: childDir, out, targetName });
  }
}

interface RawProjectJson {
  readonly name?: string;
  readonly targets?: Record<string, unknown>;
}

function readProjectJson(path: string): Maybe<RawProjectJson> {
  let parsed: Maybe<RawProjectJson>;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8')) as RawProjectJson;
  } catch {
    parsed = null;
  }
  return parsed;
}

interface ToProjectInfoInput {
  readonly workspaceRoot: string;
  readonly projectRoot: string;
  readonly pj: RawProjectJson;
  readonly targetName: string;
}

function toProjectInfo(input: ToProjectInfoInput): ProjectInfo {
  const { workspaceRoot, projectRoot, pj, targetName } = input;
  return {
    name: pj.name ?? '',
    projectRoot: relative(workspaceRoot, projectRoot) || '.',
    absoluteRoot: projectRoot,
    hasLintTarget: pj.targets?.[targetName] != null
  };
}
