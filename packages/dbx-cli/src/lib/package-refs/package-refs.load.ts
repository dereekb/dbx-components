/**
 * Reads the docs ("refs") that packages ship, from the installed packages and from the workspace's own.
 */

import { type Maybe } from '@dereekb/util';
import { existsSync, readdirSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { type EmbeddedPackageRef } from './package-refs';
import { type PackageRefsFinding, type PackageRefsFindingCode, readDeclaredRefNames, readPackageJson, readRefFiles } from './package-refs.read';

/**
 * The npm scope whose installed packages are read. dbx-claude reads the same one.
 */
export const PACKAGE_REFS_SCOPE = '@dereekb';

/**
 * One ref with the package it was read from.
 */
export interface LoadedPackageRef extends EmbeddedPackageRef {
  /**
   * The `name` of the package, e.g. `@dereekb/firebase`.
   */
  readonly packageName: string;
  /**
   * The `version` of the package.
   */
  readonly packageVersion?: Maybe<string>;
}

/**
 * Something that keeps a ref from being read.
 */
export interface PackageRefsLoadWarning {
  /**
   * The finding's code, or `REF_NAME_TAKEN` when another package has a ref with the same name.
   */
  readonly code: PackageRefsFindingCode | 'REF_NAME_TAKEN';
  readonly packageName: string;
  readonly message: string;
}

/**
 * Configuration for {@link loadPackageRefs}.
 */
export interface LoadPackageRefsConfig {
  /**
   * Where to start looking for `node_modules`. The first folder upwards with `node_modules/@dereekb` is read.
   */
  readonly cwd: string;
  /**
   * Globs of package folders whose refs are read from source, e.g. `packages/*`. They win over installed packages of the same name.
   */
  readonly workspace?: Maybe<readonly string[]>;
  /**
   * The folder the `workspace` globs are relative to. Defaults to `cwd`.
   */
  readonly workspaceRoot?: Maybe<string>;
}

/**
 * Result of {@link loadPackageRefs}.
 */
export interface LoadPackageRefsResult {
  /**
   * The refs, sorted by package name, then in declaration order. Each name occurs once.
   */
  readonly refs: readonly LoadedPackageRef[];
  readonly warnings: readonly PackageRefsLoadWarning[];
}

/**
 * The findings that mean a doc is missing from the result. The others are for the author of the package, who gets them from
 * `validatePackageRefs`.
 */
const LOAD_WARNING_CODES: ReadonlySet<PackageRefsFindingCode> = new Set(['PACKAGE_JSON_UNREADABLE', 'DECLARATION_INVALID', 'REF_ENTRY_INVALID', 'REF_NAME_INVALID', 'REF_DOC_MISSING']);

interface ReadPackageResult {
  readonly packageName: string;
  readonly refs: readonly LoadedPackageRef[];
  readonly findings: readonly PackageRefsFinding[];
}

/**
 * Reads every ref the installed `@dereekb/*` packages and the given workspace packages declare in `package.json` under
 * `dbxClaude.refs`.
 *
 * A broken declaration or a missing file is a warning and never an error. When two packages have a ref of the same name, the
 * one whose package name sorts first is kept.
 *
 * @param config - Where to look.
 * @returns The refs and the warnings.
 * @example
 * ```ts
 * const { refs } = await loadPackageRefs({ cwd: process.cwd() });
 * refs.map((x) => x.name); // ['trello-cli', …]
 * ```
 */
export async function loadPackageRefs(config: LoadPackageRefsConfig): Promise<LoadPackageRefsResult> {
  const packages = new Map<string, ReadPackageResult>();
  // Workspace packages last, so that they replace the installed ones.
  const packageRoots = [...findInstalledPackages(config.cwd), ...(await findWorkspacePackages(config))];

  for (const packageRoot of packageRoots.filter((x) => existsSync(join(x, 'package.json')))) {
    const read = readPackage(packageRoot);
    packages.set(read.packageName, read);
  }

  const refs = new Map<string, LoadedPackageRef>();
  const warnings: PackageRefsLoadWarning[] = [];

  for (const { packageName, refs: packageRefs, findings } of Array.from(packages.values()).sort((a, b) => a.packageName.localeCompare(b.packageName))) {
    warnings.push(...findings.filter((x) => LOAD_WARNING_CODES.has(x.code)).map(({ code, message }) => ({ code, packageName, message })));

    for (const ref of packageRefs) {
      const other = refs.get(ref.name);

      if (other == null) {
        refs.set(ref.name, ref);
      } else {
        warnings.push({ code: 'REF_NAME_TAKEN', packageName, message: `Ref "${ref.name}" is left out: ${other.packageName} has one with the same name.` });
      }
    }
  }

  return { refs: Array.from(refs.values()), warnings };
}

function readPackage(packageRoot: string): ReadPackageResult {
  const findings: PackageRefsFinding[] = [];
  const packageJson = readPackageJson(packageRoot, findings);
  const packageName = typeof packageJson?.['name'] === 'string' ? packageJson['name'] : basename(packageRoot);
  const packageVersion = typeof packageJson?.['version'] === 'string' ? packageJson['version'] : undefined;
  const refs: LoadedPackageRef[] = [];

  for (const name of packageJson == null ? [] : readDeclaredRefNames(packageJson, findings)) {
    const files = readRefFiles(packageRoot, name, findings);

    if (files != null) {
      refs.push({ name, content: files.content, docs: Object.fromEntries(files.docs), packageName, packageVersion });
    }
  }

  return { packageName, refs, findings };
}

function findInstalledPackages(cwd: string): readonly string[] {
  let folder = resolve(cwd);
  let scopeFolder = join(folder, 'node_modules', PACKAGE_REFS_SCOPE);

  while (!existsSync(scopeFolder) && dirname(folder) !== folder) {
    folder = dirname(folder);
    scopeFolder = join(folder, 'node_modules', PACKAGE_REFS_SCOPE);
  }

  return existsSync(scopeFolder) ? readdirSync(scopeFolder).map((x) => join(scopeFolder, x)) : [];
}

async function findWorkspacePackages({ cwd, workspace, workspaceRoot }: LoadPackageRefsConfig): Promise<readonly string[]> {
  const root = resolve(workspaceRoot ?? cwd);
  const found: string[] = [];

  for await (const match of glob([...(workspace ?? [])], { cwd: root })) {
    found.push(join(root, match));
  }

  return found;
}
