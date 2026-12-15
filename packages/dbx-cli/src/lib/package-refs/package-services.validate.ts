import { type Maybe } from '@dereekb/util';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findPackageAssetEntry, isPlainObject, readPackageJsonFile } from './package-files';
import { DBX_CLAUDE_PACKAGE_JSON_KEY } from './package-refs';
import {
  DEFAULT_PACKAGE_ENV_KEY_CONSTANT_NAME_REGEX,
  PACKAGE_SERVICE_ANY_ENVIRONMENT,
  PACKAGE_SERVICE_DOT_PATH_REGEX,
  PACKAGE_SERVICE_ENV_KEY_REGEX,
  PACKAGE_SERVICE_ENVIRONMENTS,
  PACKAGE_SERVICE_ID_REGEX,
  PACKAGE_SERVICE_ITEM_SURFACES,
  PACKAGE_SERVICE_KINDS,
  PACKAGE_SERVICE_REQUIREMENT_LEVELS,
  PACKAGE_SERVICES_DIR,
  type PackageServicesModule
} from './package-services';

/**
 * The globs a services asset entry may use.
 */
const PACKAGE_SERVICES_ASSET_GLOB_REGEX = /^(?:\*\*\/)?\*\.json$/;

/**
 * Codes of the findings {@link validatePackageServices} reports.
 */
export type PackageServicesFindingCode =
  | 'PACKAGE_JSON_UNREADABLE'
  | 'DECLARATION_INVALID'
  | 'SERVICE_ID_INVALID'
  | 'SERVICE_ID_DUPLICATE'
  | 'SERVICE_FILE_MISSING'
  | 'SERVICE_JSON_INVALID'
  | 'SERVICE_ID_MISMATCH'
  | 'SERVICE_DEFINITION_INVALID'
  | 'ITEM_KEY_DUPLICATE'
  | 'SERVICE_FILE_INVALID'
  | 'SERVICE_FILE_UNDECLARED'
  | 'SERVICES_ASSET_MISSING'
  | 'ENV_KEY_UNDECLARED'
  | 'IGNORE_CONSTANT_INVALID';

/**
 * One problem with a package's shipped service definitions.
 */
export interface PackageServicesFinding {
  readonly code: PackageServicesFindingCode;
  readonly message: string;
  /**
   * The file or folder at fault, relative to the package root.
   */
  readonly path?: string;
}

/**
 * Configuration for {@link validatePackageServices}.
 */
export interface ValidatePackageServicesConfig {
  /**
   * The npm package's source folder: the one holding its `package.json`, `services/` and `rollup.config.cjs` or
   * `ng-package.json`. Never a sub-entry folder.
   */
  readonly packageRoot: string;
  /**
   * Modules whose env-key constants must each be declared: usually the entry barrel (`import * as entry from '../index'`),
   * plus any module with env-key constants the barrel does not re-export.
   */
  readonly modules?: Maybe<readonly PackageServicesModule[]>;
  /**
   * Constants to skip, by exported name, each with its reason (a suffix fragment the code prefixes at runtime, a label
   * nothing reads).
   */
  readonly ignoreConstants?: Maybe<Readonly<Record<string, string>>>;
  /**
   * Which exported names are env-key constants. Defaults to {@link DEFAULT_PACKAGE_ENV_KEY_CONSTANT_NAME_REGEX}.
   */
  readonly constantNameRegex?: Maybe<RegExp>;
}

/**
 * The keys one service file declares, collected even when the file has other findings.
 */
interface PackageServiceFileKeys {
  readonly path: string;
  /**
   * Every item key, of any surface.
   */
  readonly itemKeys: readonly string[];
  /**
   * The env keys the file declares: its `env`-surface item keys and its `alsoReads` entries.
   */
  readonly envKeys: readonly string[];
}

/**
 * Checks that a package's declared dbx-claude service definitions are shipped, load, and cover the env-key constants it exports.
 *
 * 1. `package.json` reads as a JSON object.
 * 2. `dbxClaude` is an object when set, and its `services` is an array when set.
 * 3. Every declared id is a string matching {@link PACKAGE_SERVICE_ID_REGEX}, declared once.
 * 4. Each declared id has `services/<id>.json`, which parses as a JSON object whose `id` equals `<id>`.
 * 5. Each file has the shape dbx-claude needs to load it: non-empty `title` and `purpose`, a known `kind`, and `items`
 *    whose entries have a known `surface`, a `key` valid for it, a non-empty `description` and a valid `required`, plus
 *    dbx-claude's names-only refusals (no `secret` on an `environment` item, no `default` on a secret). `alsoReads` lists env keys.
 * 6. No item key appears twice in one file or in two of the package's files (one service owns a key; others list it in `alsoReads`).
 * 7. Every entry under `services/` is a flat, declared `<id>.json`.
 * 8. When an id is declared, `rollup.config.cjs` (or `ng-package.json`) copies `services/` into the published package.
 * 9. Given `modules`, every exported string constant whose name matches `constantNameRegex` and is not in `ignoreConstants`
 *    is declared: an `env`-surface item key or an `alsoReads` entry of one of the package's services.
 * 10. Every `ignoreConstants` entry has a reason and names a matched constant.
 *
 * Definition contents beyond these are not checked here: dbx-claude owns that schema; run `dbx-claude services check`
 * (its doctor's services row reports a package's broken file). Only names are read: never `process.env`, and no value but
 * a constant's own (an env-var name) is echoed.
 *
 * @param config - The package root and the modules whose constants must be declared.
 * @returns The findings; empty when the package is clean, or declares no services and is given no constants.
 */
export function validatePackageServices(config: ValidatePackageServicesConfig): PackageServicesFinding[] {
  const packageRoot = resolve(config.packageRoot);
  const findings: PackageServicesFinding[] = [];
  const { value: packageJson, error } = readPackageJsonFile(packageRoot);

  if (error != null) {
    findings.push({ code: 'PACKAGE_JSON_UNREADABLE', message: error, path: 'package.json' });
  }

  const ids = packageJson == null ? [] : readDeclaredServiceIds(packageJson, findings);
  const files: PackageServiceFileKeys[] = [];

  ids.forEach((id) => {
    const fileKeys = readServiceFile(packageRoot, id, findings);

    if (fileKeys != null) {
      files.push(fileKeys);
    }
  });

  checkDuplicateItemKeys(files, findings);
  checkServicesDir(packageRoot, new Set(ids), findings);

  if (ids.length > 0) {
    checkServicesAsset(packageRoot, findings);
  }

  const matched = config.modules == null ? new Set<string>() : checkConstants({ config, packageName: String(packageJson?.['name'] ?? packageRoot), ids, files }, findings);

  if (config.ignoreConstants != null) {
    checkIgnoreConstants(config.ignoreConstants, matched, findings);
  }

  return findings;
}

function readDeclaredServiceIds(packageJson: Record<string, unknown>, findings: PackageServicesFinding[]): string[] {
  const declaration = packageJson[DBX_CLAUDE_PACKAGE_JSON_KEY];
  const ids: string[] = [];

  if (declaration == null) {
    // nothing declared
  } else if (!isPlainObject(declaration)) {
    findings.push({ code: 'DECLARATION_INVALID', message: `package.json "${DBX_CLAUDE_PACKAGE_JSON_KEY}" must be an object.`, path: 'package.json' });
  } else if (declaration['services'] != null && !Array.isArray(declaration['services'])) {
    findings.push({ code: 'DECLARATION_INVALID', message: `package.json "${DBX_CLAUDE_PACKAGE_JSON_KEY}.services" must be an array of service ids.`, path: 'package.json' });
  } else {
    ((declaration['services'] as unknown[] | undefined) ?? []).forEach((entry, i) => {
      if (typeof entry !== 'string' || !PACKAGE_SERVICE_ID_REGEX.test(entry)) {
        findings.push({ code: 'SERVICE_ID_INVALID', message: `${DBX_CLAUDE_PACKAGE_JSON_KEY}.services[${i}] must be a string matching ${PACKAGE_SERVICE_ID_REGEX.source}.`, path: 'package.json' });
      } else if (ids.includes(entry)) {
        findings.push({ code: 'SERVICE_ID_DUPLICATE', message: `Service "${entry}" is declared more than once.`, path: 'package.json' });
      } else {
        ids.push(entry);
      }
    });
  }

  return ids;
}

function readServiceFile(packageRoot: string, id: string, findings: PackageServicesFinding[]): PackageServiceFileKeys | undefined {
  const path = `${PACKAGE_SERVICES_DIR}/${id}.json`;
  const file = join(packageRoot, path);
  let result: PackageServiceFileKeys | undefined;

  if (existsSync(file)) {
    let parsed: unknown;
    let parseError: string | undefined;

    try {
      parsed = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      parseError = (e as Error).message;
    }

    if (parseError != null || !isPlainObject(parsed)) {
      const problem = parseError == null ? 'is not a JSON object' : `does not parse: ${parseError}`;
      findings.push({ code: 'SERVICE_JSON_INVALID', message: `${path} ${problem}.`, path });
    } else {
      if (parsed['id'] !== id) {
        findings.push({ code: 'SERVICE_ID_MISMATCH', message: `${path} must set "id": "${id}" to match its file name.`, path });
      }

      checkDefinitionShape(parsed, path, findings);
      result = collectServiceFileKeys(parsed, path);
    }
  } else {
    findings.push({ code: 'SERVICE_FILE_MISSING', message: `Declared service "${id}" has no ${path}.`, path });
  }

  return result;
}

function checkDefinitionShape(definition: Record<string, unknown>, path: string, findings: PackageServicesFinding[]): void {
  const invalid = (field: string, problem: string) => findings.push({ code: 'SERVICE_DEFINITION_INVALID', message: `${path} ${field} ${problem}; dbx-claude rejects the whole definition.`, path });
  const { items, alsoReads } = definition;

  ['title', 'purpose'].forEach((field) => {
    if (!isNonEmptyString(definition[field])) {
      invalid(field, 'must be a non-empty string');
    }
  });

  if (!isOneOf(definition['kind'], PACKAGE_SERVICE_KINDS)) {
    invalid('kind', `must be one of ${PACKAGE_SERVICE_KINDS.join(', ')}`);
  }

  if (Array.isArray(items)) {
    items.forEach((item, i) => checkItemShape(item, `items[${i}]`, invalid));
  } else {
    invalid('items', 'must be an array');
  }

  if (alsoReads != null && !(Array.isArray(alsoReads) && alsoReads.every((x) => isEnvKey(x)))) {
    invalid('alsoReads', `must be an array of env keys matching ${PACKAGE_SERVICE_ENV_KEY_REGEX.source}`);
  }
}

function checkItemShape(item: unknown, label: string, invalid: (field: string, problem: string) => void): void {
  if (isPlainObject(item)) {
    const { surface, key, secret } = item;
    const surfaceValid = surface == null || isOneOf(surface, PACKAGE_SERVICE_ITEM_SURFACES);
    const isEnvironment = surface === 'environment';

    if (!surfaceValid) {
      invalid(`${label}.surface`, `must be one of ${PACKAGE_SERVICE_ITEM_SURFACES.join(', ')}`);
    } else if (isEnvironment && !(typeof key === 'string' && PACKAGE_SERVICE_DOT_PATH_REGEX.test(key.trim()))) {
      invalid(`${label}.key`, `must be a dot path matching ${PACKAGE_SERVICE_DOT_PATH_REGEX.source} on the environment surface`);
    } else if (!isEnvironment && !isEnvKey(key)) {
      invalid(`${label}.key`, `must match ${PACKAGE_SERVICE_ENV_KEY_REGEX.source} on the env surface`);
    }

    if (!isNonEmptyString(item['description'])) {
      invalid(`${label}.description`, 'must be a non-empty string');
    }

    if (!isValidRequired(item['required'])) {
      invalid(`${label}.required`, `must be one of ${PACKAGE_SERVICE_REQUIREMENT_LEVELS.join(', ')}, or a non-empty map of ${[...PACKAGE_SERVICE_ENVIRONMENTS, PACKAGE_SERVICE_ANY_ENVIRONMENT].join(' | ')} to one`);
    }

    if (secret != null && typeof secret !== 'boolean') {
      invalid(`${label}.secret`, 'must be a boolean');
    }

    if (secret === true && isEnvironment) {
      invalid(`${label}.secret`, 'must not be true on an environment item (an app environment file is not a secret store)');
    }

    if (secret === true && item['default'] !== undefined) {
      invalid(`${label}.default`, 'must not be set on a secret item');
    }
  } else {
    invalid(label, 'must be an object');
  }
}

function isValidRequired(required: unknown): boolean {
  const environments: ReadonlySet<string> = new Set([...PACKAGE_SERVICE_ENVIRONMENTS, PACKAGE_SERVICE_ANY_ENVIRONMENT]);
  let result = isOneOf(required, PACKAGE_SERVICE_REQUIREMENT_LEVELS);

  if (!result && isPlainObject(required)) {
    const entries = Object.entries(required);
    result = entries.length > 0 && entries.every(([environment, level]) => environments.has(environment) && isOneOf(level, PACKAGE_SERVICE_REQUIREMENT_LEVELS));
  }

  return result;
}

function collectServiceFileKeys(definition: Record<string, unknown>, path: string): PackageServiceFileKeys {
  const itemKeys: string[] = [];
  const envKeys: string[] = [];
  const { items, alsoReads } = definition;

  if (Array.isArray(items)) {
    items.filter(isPlainObject).forEach((item) => {
      const { key, surface } = item;

      if (typeof key === 'string') {
        const trimmed = key.trim();
        itemKeys.push(trimmed);

        if (surface == null || surface === 'env') {
          envKeys.push(trimmed);
        }
      }
    });
  }

  if (Array.isArray(alsoReads)) {
    alsoReads.filter((x): x is string => typeof x === 'string').forEach((x) => envKeys.push(x.trim()));
  }

  return { path, itemKeys, envKeys };
}

function checkDuplicateItemKeys(files: readonly PackageServiceFileKeys[], findings: PackageServicesFinding[]): void {
  const owners = new Map<string, string>();

  files.forEach(({ path, itemKeys }) => {
    const seen = new Set<string>();

    itemKeys.forEach((key) => {
      const owner = owners.get(key);

      if (seen.has(key)) {
        findings.push({ code: 'ITEM_KEY_DUPLICATE', message: `${path} declares item "${key}" more than once.`, path });
      } else if (owner == null) {
        owners.set(key, path);
      } else {
        findings.push({ code: 'ITEM_KEY_DUPLICATE', message: `${path} declares item "${key}", which ${owner} already declares. One service owns a key; list it in the other's "alsoReads".`, path });
      }

      seen.add(key);
    });
  });
}

function checkServicesDir(packageRoot: string, declared: ReadonlySet<string>, findings: PackageServicesFinding[]): void {
  const servicesDir = join(packageRoot, PACKAGE_SERVICES_DIR);

  if (existsSync(servicesDir)) {
    readdirSync(servicesDir, { withFileTypes: true }).forEach((entry) => {
      const entryPath = `${PACKAGE_SERVICES_DIR}/${entry.name}`;
      const id = entry.name.endsWith('.json') ? entry.name.slice(0, -'.json'.length) : undefined;

      if (!entry.isFile() || id == null || !PACKAGE_SERVICE_ID_REGEX.test(id)) {
        findings.push({ code: 'SERVICE_FILE_INVALID', message: `${entryPath} is not a service definition. ${PACKAGE_SERVICES_DIR}/ holds only flat <id>.json files whose <id> matches ${PACKAGE_SERVICE_ID_REGEX.source}.`, path: entryPath });
      } else if (!declared.has(id)) {
        findings.push({ code: 'SERVICE_FILE_UNDECLARED', message: `${entryPath} is not declared in package.json "${DBX_CLAUDE_PACKAGE_JSON_KEY}.services".`, path: entryPath });
      }
    });
  }
}

function checkServicesAsset(packageRoot: string, findings: PackageServicesFinding[]): void {
  const { found, configFile, expectedEntry } = findPackageAssetEntry({ packageRoot, dir: PACKAGE_SERVICES_DIR, glob: '*.json', globRegex: PACKAGE_SERVICES_ASSET_GLOB_REGEX });

  if (!found) {
    findings.push({ code: 'SERVICES_ASSET_MISSING', message: `${configFile} does not copy the service definitions into the published package. Add to its assets: ${expectedEntry}`, path: configFile });
  }
}

interface CheckConstantsInput {
  readonly config: ValidatePackageServicesConfig;
  readonly packageName: string;
  readonly ids: readonly string[];
  readonly files: readonly PackageServiceFileKeys[];
}

/**
 * Checks the env-key constants of the configured modules.
 *
 * @param input - The config, the package name, its declared ids and the keys its files declare.
 * @param findings - The findings to add to.
 * @returns The names of every matched string constant, ignored or not.
 */
function checkConstants(input: CheckConstantsInput, findings: PackageServicesFinding[]): Set<string> {
  const { config, packageName, ids, files } = input;
  const nameRegex = config.constantNameRegex ?? DEFAULT_PACKAGE_ENV_KEY_CONSTANT_NAME_REGEX;
  const ignore = config.ignoreConstants ?? {};
  const declaredKeys = new Set(files.flatMap((x) => x.envKeys));
  const matched = new Set<string>();
  const checked = new Set<string>();
  const servicesLabel = ids.length > 0 ? ids.join(', ') : 'none';

  (config.modules ?? []).forEach((module) => {
    Object.keys(module).forEach((name) => {
      nameRegex.lastIndex = 0;
      const value: unknown = (module as Record<string, unknown>)[name];

      if (typeof value === 'string' && nameRegex.test(name)) {
        const pairKey = `${name}\u0000${value}`;
        matched.add(name);

        if (!checked.has(pairKey) && ignore[name] == null && !declaredKeys.has(value)) {
          findings.push({
            code: 'ENV_KEY_UNDECLARED',
            message: `${name} ("${value}") is declared by no service of ${packageName} (services: ${servicesLabel}). Add an item with key "${value}" to the ${PACKAGE_SERVICES_DIR}/<id>.json of the service that reads it, list it in that service's "alsoReads" when another package's service declares it, or add the constant to ignoreConstants with a reason when its value is not a whole env-var name.`,
            path: PACKAGE_SERVICES_DIR
          });
        }

        checked.add(pairKey);
      }
    });
  });

  return matched;
}

function checkIgnoreConstants(ignoreConstants: Readonly<Record<string, string>>, matched: ReadonlySet<string>, findings: PackageServicesFinding[]): void {
  Object.entries(ignoreConstants).forEach(([name, reason]) => {
    if (!isNonEmptyString(reason)) {
      findings.push({ code: 'IGNORE_CONSTANT_INVALID', message: `ignoreConstants["${name}"] needs a non-empty reason.` });
    }

    if (!matched.has(name)) {
      findings.push({ code: 'IGNORE_CONSTANT_INVALID', message: `ignoreConstants["${name}"] names no exported env-key constant of the given modules. Remove the stale entry.` });
    }
  });
}

function isEnvKey(value: unknown): boolean {
  return typeof value === 'string' && PACKAGE_SERVICE_ENV_KEY_REGEX.test(value.trim());
}

function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value.trim());
}
