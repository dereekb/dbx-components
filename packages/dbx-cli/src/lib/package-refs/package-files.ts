import { type Maybe } from '@dereekb/util';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

/**
 * The rollup config file a rollup-built package lists its assets in.
 */
export const PACKAGE_ROLLUP_CONFIG_FILENAME = 'rollup.config.cjs';

/**
 * The ng-packagr config file an Angular package lists its assets in. When present, it is checked instead of the rollup config.
 */
export const PACKAGE_NG_PACKAGE_CONFIG_FILENAME = 'ng-package.json';

/**
 * The result of {@link readPackageJsonFile}: the parsed object, or why it could not be read.
 */
export interface ReadPackageJsonFileResult {
  readonly value?: Record<string, unknown>;
  readonly error?: string;
}

/**
 * Reads and parses a package's `package.json`.
 *
 * @param packageRoot - The folder holding the `package.json`.
 * @returns The parsed object, or an error message when the file is missing, does not parse or is not a JSON object.
 */
export function readPackageJsonFile(packageRoot: string): ReadPackageJsonFileResult {
  let result: ReadPackageJsonFileResult;

  try {
    const parsed: unknown = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
    result = isPlainObject(parsed) ? { value: parsed } : { error: 'package.json is not a JSON object.' };
  } catch (e) {
    result = { error: `package.json could not be read: ${(e as Error).message}` };
  }

  return result;
}

/**
 * Input for {@link findPackageAssetEntry}.
 */
export interface FindPackageAssetEntryInput {
  /**
   * The package's source folder.
   */
  readonly packageRoot: string;
  /**
   * The package-relative folder that must be copied to the same folder of the published package, e.g. `refs`.
   */
  readonly dir: string;
  /**
   * The glob the expected entry shows, e.g. `**\/*.md`.
   */
  readonly glob: string;
  /**
   * When set, the found entry's glob must match it.
   */
  readonly globRegex?: Maybe<RegExp>;
}

/**
 * The result of {@link findPackageAssetEntry}.
 */
export interface PackageAssetEntryResult {
  /**
   * Whether the build config copies the folder.
   */
  readonly found: boolean;
  /**
   * The build config file checked: `ng-package.json` when present, otherwise `rollup.config.cjs`.
   */
  readonly configFile: string;
  /**
   * The canonical asset entry for the checked config file.
   */
  readonly expectedEntry: string;
}

/**
 * Checks that a package's build config copies a package folder into the published package.
 *
 * - `ng-package.json` (checked when present): a top-level `assets` entry that is an object whose `input` and `output` are the
 *   folder (a leading `./` and a trailing `/` are ignored), or a string `<dir>/<glob>`.
 * - `rollup.config.cjs`: an object literal whose `input` is the workspace-relative `packages/<pkg>/<dir>` and whose `output` is `<dir>`.
 *
 * @param input - The package root, the folder, the expected glob and an optional glob filter.
 * @returns Whether the entry was found, the config file checked and the canonical entry for it.
 */
export function findPackageAssetEntry(input: FindPackageAssetEntryInput): PackageAssetEntryResult {
  const { packageRoot, dir, glob, globRegex } = input;
  const ngPackageFile = join(packageRoot, PACKAGE_NG_PACKAGE_CONFIG_FILENAME);
  let result: PackageAssetEntryResult;

  if (existsSync(ngPackageFile)) {
    result = {
      found: findNgPackageAssetEntry(ngPackageFile, dir, globRegex),
      configFile: PACKAGE_NG_PACKAGE_CONFIG_FILENAME,
      expectedEntry: `{ "glob": "${glob}", "input": "${dir}", "output": "${dir}" }`
    };
  } else {
    const workspaceRoot = findWorkspaceRoot(packageRoot);
    const packagePath = workspaceRoot == null ? undefined : relative(workspaceRoot, packageRoot).split(sep).join('/');
    const expectedInput = `${packagePath ?? '<pkg>'}/${dir}`;
    const rollupFile = join(packageRoot, PACKAGE_ROLLUP_CONFIG_FILENAME);

    result = {
      found: packagePath != null && existsSync(rollupFile) && findRollupAssetEntry(readFileSync(rollupFile, 'utf8'), { expectedInput, dir, globRegex }),
      configFile: PACKAGE_ROLLUP_CONFIG_FILENAME,
      expectedEntry: `{ glob: '${glob}', input: '${expectedInput}', output: '${dir}' }`
    };
  }

  return result;
}

function findNgPackageAssetEntry(file: string, dir: string, globRegex: Maybe<RegExp>): boolean {
  let assets: unknown;

  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    assets = isPlainObject(parsed) ? parsed['assets'] : undefined;
  } catch {
    assets = undefined;
  }

  return Array.isArray(assets) && assets.some((x) => isNgPackageAssetEntryFor(x, dir, globRegex));
}

function isNgPackageAssetEntryFor(entry: unknown, dir: string, globRegex: Maybe<RegExp>): boolean {
  let result = false;

  if (typeof entry === 'string') {
    const normalized = normalizeAssetPath(entry);
    const prefix = `${dir}/`;
    result = normalized.startsWith(prefix) && matchesGlob(normalized.slice(prefix.length), globRegex);
  } else if (isPlainObject(entry)) {
    const { input, output, glob } = entry;
    result = typeof input === 'string' && typeof output === 'string' && normalizeAssetPath(input) === dir && normalizeAssetPath(output) === dir && (globRegex == null || (typeof glob === 'string' && globRegex.test(glob)));
  }

  return result;
}

interface FindRollupAssetEntryInput {
  readonly expectedInput: string;
  readonly dir: string;
  readonly globRegex: Maybe<RegExp>;
}

function findRollupAssetEntry(text: string, input: FindRollupAssetEntryInput): boolean {
  const { expectedInput, dir, globRegex } = input;
  const objects = text.match(/\{[^{}]*\}/g) ?? [];
  const inputRegex = new RegExp(String.raw`input\s*:\s*['"\x60]${escapeRegex(expectedInput)}/?['"\x60]`);
  const outputRegex = new RegExp(String.raw`output\s*:\s*['"\x60]\.?/?${escapeRegex(dir)}/?['"\x60]`);
  const globValueRegex = /glob\s*:\s*['"\x60]([^'"\x60]*)['"\x60]/;

  return objects.some((x) => inputRegex.test(x) && outputRegex.test(x) && (globRegex == null || matchesGlob(globValueRegex.exec(x)?.[1], globRegex)));
}

function matchesGlob(glob: Maybe<string>, globRegex: Maybe<RegExp>): boolean {
  return globRegex == null || (glob != null && globRegex.test(glob));
}

function normalizeAssetPath(path: string): string {
  return path.replace(/^\.\//, '').replace(/\/+$/, '');
}

/**
 * Finds the Nx workspace root (the nearest folder holding `nx.json`) at or above a folder.
 *
 * @param from - The folder to start at.
 * @returns The workspace root, or undefined when none is found.
 */
export function findWorkspaceRoot(from: string): string | undefined {
  let current = from;
  let result: string | undefined;

  while (result == null) {
    if (existsSync(join(current, 'nx.json'))) {
      result = current;
    } else {
      const parent = dirname(current);

      if (parent === current) {
        break;
      }

      current = parent;
    }
  }

  return result;
}

/**
 * Escapes a string for literal use in a regular expression.
 *
 * @param text - The text to escape.
 * @returns The escaped text.
 */
export function escapeRegex(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/**
 * Whether a value is a non-null, non-array object.
 *
 * @param value - The value to test.
 * @returns True for a plain object.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}
