import { isPlainObject } from '@dereekb/util';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { DBX_CLAUDE_PACKAGE_JSON_KEY, type EmbeddedPackageRefs, PACKAGE_REF_ROOT_FILENAME, PACKAGE_REF_SUBDOC_DIR, PACKAGE_REFS_DIR } from './package-refs';
import { type PackageRefsFiles, type PackageRefsFinding, readDeclaredRefNames, readPackageJson, readRefFiles } from './package-refs.read';

export type { PackageRefsFinding, PackageRefsFindingCode } from './package-refs.read';

/**
 * The rollup config file the refs asset entry is looked for in.
 */
export const PACKAGE_REFS_ROLLUP_CONFIG_FILENAME = 'rollup.config.cjs';

/**
 * The ng-packagr config file the refs asset entry is looked for in. When a package has one, it is checked instead of the rollup config.
 */
export const PACKAGE_REFS_NG_PACKAGE_CONFIG_FILENAME = 'ng-package.json';

/**
 * Configuration for {@link validatePackageRefs}.
 */
export interface ValidatePackageRefsConfig {
  /**
   * The package's source folder, holding its `package.json`, `refs/` and `rollup.config.cjs` or `ng-package.json`.
   */
  readonly packageRoot: string;
  /**
   * The refs the package's CLI embeds. When given, they must match the files on disk exactly.
   */
  readonly embedded?: EmbeddedPackageRefs | undefined;
}

/**
 * Checks that a package's declared dbx-claude refs are shipped and parse.
 *
 * 1. `package.json` `dbxClaude` is an object whose `refs` is an array of `{ name, triggers? }` entries with valid,
 *    unique names, no rejected keys (`id`, `path`, `source`, `delivery`, `tone`, …) and non-empty trigger objects.
 * 2. Each `refs/<name>/REF.md` exists, and its frontmatter `name` equals `<name>` and `description` is set.
 * 3. Every folder under `refs/` is declared, and each `references/` folder holds only flat `<doc>.md` files.
 * 4. REF.md mentions every sub-doc key.
 * 5. The build copies the refs into the published package: `ng-package.json` copies `refs` to `refs` when the package has
 *    one, otherwise `rollup.config.cjs` copies `packages/<pkg>/refs` to `refs`. Both report `ROLLUP_ASSET_MISSING`.
 * 6. When `embedded` is given, its package name, refs, sub-doc keys and contents equal the files on disk.
 *
 * Trigger contents are not checked here: dbx-claude owns that schema and its doctor reports on it.
 *
 * @param config - The package root and, for a CLI, its embedded refs.
 * @returns The findings; empty when the package is clean or declares no refs.
 */
export function validatePackageRefs(config: ValidatePackageRefsConfig): PackageRefsFinding[] {
  const packageRoot = resolve(config.packageRoot);
  const findings: PackageRefsFinding[] = [];
  const packageJson = readPackageJson(packageRoot, findings);
  const names = packageJson == null ? [] : readDeclaredRefNames(packageJson, findings);
  const files = new Map<string, PackageRefsFiles>();

  names.forEach((name) => {
    const refFiles = readRefFiles(packageRoot, name, findings);

    if (refFiles != null) {
      files.set(name, refFiles);
    }
  });

  findUndeclaredRefDirs(packageRoot, new Set(names), findings);

  if (names.length > 0) {
    checkBuildAsset(packageRoot, findings);
  }

  if (config.embedded != null && packageJson != null) {
    checkEmbedded({ embedded: config.embedded, packageJson, packageRoot, files }, findings);
  }

  return findings;
}

function findUndeclaredRefDirs(packageRoot: string, declared: ReadonlySet<string>, findings: PackageRefsFinding[]): void {
  const refsDir = join(packageRoot, PACKAGE_REFS_DIR);

  if (existsSync(refsDir)) {
    readdirSync(refsDir, { withFileTypes: true })
      .filter((x) => !declared.has(x.name))
      .forEach((entry) => {
        const entryPath = `${PACKAGE_REFS_DIR}/${entry.name}`;
        findings.push({ code: 'REF_DIR_UNDECLARED', message: `${entryPath} is not declared in package.json "${DBX_CLAUDE_PACKAGE_JSON_KEY}.refs".`, path: entryPath });
      });
  }
}

interface BuildAssetCheck {
  /**
   * Whether the build config copies the refs.
   */
  readonly found: boolean;
  /**
   * The build config file that was checked.
   */
  readonly configFile: string;
  /**
   * The asset entry that config file needs.
   */
  readonly expectedEntry: string;
}

function checkBuildAsset(packageRoot: string, findings: PackageRefsFinding[]): void {
  const ngPackageFile = join(packageRoot, PACKAGE_REFS_NG_PACKAGE_CONFIG_FILENAME);
  const { found, configFile, expectedEntry } = existsSync(ngPackageFile) ? checkNgPackageAsset(ngPackageFile) : checkRollupAsset(packageRoot);

  if (!found) {
    findings.push({ code: 'ROLLUP_ASSET_MISSING', message: `${configFile} does not copy the refs into the published package. Add to its assets: ${expectedEntry}`, path: configFile });
  }
}

function checkRollupAsset(packageRoot: string): BuildAssetCheck {
  const rollupFile = join(packageRoot, PACKAGE_REFS_ROLLUP_CONFIG_FILENAME);
  const workspaceRoot = findWorkspaceRoot(packageRoot);
  const packagePath = workspaceRoot == null ? undefined : relative(workspaceRoot, packageRoot).split(sep).join('/');
  const expectedInput = `${packagePath ?? '<pkg>'}/${PACKAGE_REFS_DIR}`;
  let found = false;

  if (packagePath != null && existsSync(rollupFile)) {
    const text = readFileSync(rollupFile, 'utf8');
    const objects = text.match(/\{[^{}]*\}/g) ?? [];
    const inputRegex = new RegExp(String.raw`input\s*:\s*['"\x60]${escapeRegex(expectedInput)}/?['"\x60]`);
    const outputRegex = new RegExp(String.raw`output\s*:\s*['"\x60]\.?/?${PACKAGE_REFS_DIR}/?['"\x60]`);
    found = objects.some((x) => inputRegex.test(x) && outputRegex.test(x));
  }

  return { found, configFile: PACKAGE_REFS_ROLLUP_CONFIG_FILENAME, expectedEntry: `{ glob: '**/*.md', input: '${expectedInput}', output: '${PACKAGE_REFS_DIR}' }` };
}

function checkNgPackageAsset(ngPackageFile: string): BuildAssetCheck {
  let assets: unknown;

  try {
    const parsed: unknown = JSON.parse(readFileSync(ngPackageFile, 'utf8'));
    assets = isPlainObject(parsed) ? parsed['assets'] : undefined;
  } catch {
    assets = undefined;
  }

  return {
    found: Array.isArray(assets) && assets.some(isNgPackageRefsAssetEntry),
    configFile: PACKAGE_REFS_NG_PACKAGE_CONFIG_FILENAME,
    expectedEntry: `{ "glob": "**/*.md", "input": "${PACKAGE_REFS_DIR}", "output": "${PACKAGE_REFS_DIR}" }`
  };
}

function isNgPackageRefsAssetEntry(entry: unknown): boolean {
  let result = false;

  if (typeof entry === 'string') {
    const path = normalizeAssetPath(entry);
    result = path === PACKAGE_REFS_DIR || path.startsWith(`${PACKAGE_REFS_DIR}/`);
  } else if (isPlainObject(entry)) {
    const { input, output } = entry;
    result = typeof input === 'string' && typeof output === 'string' && normalizeAssetPath(input) === PACKAGE_REFS_DIR && normalizeAssetPath(output) === PACKAGE_REFS_DIR;
  }

  return result;
}

function normalizeAssetPath(path: string): string {
  return path.replace(/^\.\//, '').replace(/\/$/, '');
}

interface CheckEmbeddedInput {
  readonly embedded: EmbeddedPackageRefs;
  readonly packageJson: Record<string, unknown>;
  readonly packageRoot: string;
  readonly files: ReadonlyMap<string, PackageRefsFiles>;
}

function checkEmbedded(input: CheckEmbeddedInput, findings: PackageRefsFinding[]): void {
  const { embedded, packageJson, packageRoot, files } = input;
  const refsDir = join(packageRoot, PACKAGE_REFS_DIR);
  const onDisk = existsSync(refsDir) ? new Set(readdirSync(refsDir, { withFileTypes: true }).map((x) => x.name)) : new Set<string>();
  const embeddedNames = new Set(embedded.refs.map((x) => x.name));

  if (embedded.packageName !== packageJson['name']) {
    findings.push({ code: 'EMBEDDED_PACKAGE_NAME_MISMATCH', message: `The embedded refs name package "${embedded.packageName}", but package.json is "${String(packageJson['name'])}".`, path: 'package.json' });
  }

  Array.from(onDisk)
    .filter((x) => !embeddedNames.has(x))
    .forEach((name) => findings.push({ code: 'EMBEDDED_REF_MISMATCH', message: `Ref "${name}" is on disk but not embedded. Import its REF.md with ?raw.`, path: `${PACKAGE_REFS_DIR}/${name}` }));
  Array.from(embeddedNames)
    .filter((x) => !onDisk.has(x))
    .forEach((name) => findings.push({ code: 'EMBEDDED_REF_MISMATCH', message: `Ref "${name}" is embedded but has no folder under ${PACKAGE_REFS_DIR}/.`, path: `${PACKAGE_REFS_DIR}/${name}` }));

  embedded.refs.forEach((ref) => {
    const refFiles = files.get(ref.name);
    const refDirPath = `${PACKAGE_REFS_DIR}/${ref.name}`;

    if (refFiles != null) {
      if (refFiles.content !== ref.content) {
        findings.push({ code: 'EMBEDDED_CONTENT_MISMATCH', message: `The embedded ${refDirPath}/${PACKAGE_REF_ROOT_FILENAME} differs from the file.`, path: `${refDirPath}/${PACKAGE_REF_ROOT_FILENAME}` });
      }

      const embeddedDocs = ref.docs ?? {};
      const diskKeys = Array.from(refFiles.docs.keys());
      const embeddedKeys = Object.keys(embeddedDocs);

      diskKeys.filter((x) => embeddedDocs[x] == null).forEach((doc) => findings.push({ code: 'EMBEDDED_DOC_MISMATCH', message: `Sub-doc "${ref.name}/${doc}" is on disk but not embedded. Import it with ?raw.`, path: `${refDirPath}/${PACKAGE_REF_SUBDOC_DIR}/${doc}.md` }));
      embeddedKeys.filter((x) => !refFiles.docs.has(x)).forEach((doc) => findings.push({ code: 'EMBEDDED_DOC_MISMATCH', message: `Sub-doc "${ref.name}/${doc}" is embedded but has no file.`, path: `${refDirPath}/${PACKAGE_REF_SUBDOC_DIR}/${doc}.md` }));
      embeddedKeys.filter((x) => refFiles.docs.has(x) && refFiles.docs.get(x) !== embeddedDocs[x]).forEach((doc) => findings.push({ code: 'EMBEDDED_CONTENT_MISMATCH', message: `The embedded sub-doc "${ref.name}/${doc}" differs from the file.`, path: `${refDirPath}/${PACKAGE_REF_SUBDOC_DIR}/${doc}.md` }));
    }
  });
}

function findWorkspaceRoot(from: string): string | undefined {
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

function escapeRegex(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}
