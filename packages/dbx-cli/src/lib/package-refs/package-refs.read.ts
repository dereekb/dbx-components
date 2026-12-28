/**
 * Reads a package's declared refs from disk. Shared by the validator and the loader; not part of the public API.
 */

import { isPlainObject } from '@dereekb/util';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocsFrontmatter } from '../docs/docs-frontmatter';
import { DBX_CLAUDE_PACKAGE_JSON_KEY, PACKAGE_REF_NAME_REGEX, PACKAGE_REF_REJECTED_KEYS, PACKAGE_REF_ROOT_FILENAME, PACKAGE_REF_SUBDOC_DIR, PACKAGE_REFS_DIR } from './package-refs';

/**
 * The keys a `dbxClaude.refs` entry may set.
 */
const PACKAGE_REF_ALLOWED_KEYS = new Set(['name', 'triggers']);

/**
 * Codes of the findings {@link validatePackageRefs} reports.
 */
export type PackageRefsFindingCode =
  | 'PACKAGE_JSON_UNREADABLE'
  | 'DECLARATION_INVALID'
  | 'REF_ENTRY_INVALID'
  | 'REF_NAME_INVALID'
  | 'REF_NAME_DUPLICATE'
  | 'REF_KEY_REJECTED'
  | 'REF_KEY_UNKNOWN'
  | 'REF_TRIGGERS_INVALID'
  | 'REF_DOC_MISSING'
  | 'REF_FRONTMATTER_NAME_MISMATCH'
  | 'REF_DESCRIPTION_MISSING'
  | 'REF_DIR_UNDECLARED'
  | 'SUBDOC_INVALID'
  | 'SUBDOC_NOT_LISTED'
  | 'ROLLUP_ASSET_MISSING'
  | 'EMBEDDED_PACKAGE_NAME_MISMATCH'
  | 'EMBEDDED_REF_MISMATCH'
  | 'EMBEDDED_DOC_MISMATCH'
  | 'EMBEDDED_CONTENT_MISMATCH';

/**
 * One problem with a package's shipped refs.
 */
export interface PackageRefsFinding {
  readonly code: PackageRefsFindingCode;
  readonly message: string;
  /**
   * The file or folder at fault, relative to the package root.
   */
  readonly path?: string;
}

/**
 * The files of one ref.
 */
export interface PackageRefsFiles {
  readonly content: string;
  readonly docs: ReadonlyMap<string, string>;
}

/**
 * Reads a package's `package.json`.
 *
 * @param packageRoot - The package folder.
 * @param findings - Receives a finding when the file cannot be used.
 * @returns The parsed object, or `undefined`.
 */
export function readPackageJson(packageRoot: string, findings: PackageRefsFinding[]): Record<string, unknown> | undefined {
  let result: Record<string, unknown> | undefined;

  try {
    const parsed: unknown = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));

    if (isPlainObject(parsed)) {
      result = parsed;
    } else {
      findings.push({ code: 'PACKAGE_JSON_UNREADABLE', message: 'package.json is not a JSON object.', path: 'package.json' });
    }
  } catch (e) {
    findings.push({ code: 'PACKAGE_JSON_UNREADABLE', message: `package.json could not be read: ${(e as Error).message}`, path: 'package.json' });
  }

  return result;
}

/**
 * Reads the names under `dbxClaude.refs`.
 *
 * @param packageJson - The parsed `package.json`.
 * @param findings - Receives a finding per invalid entry.
 * @returns The valid names, without repeats, in declaration order.
 */
export function readDeclaredRefNames(packageJson: Record<string, unknown>, findings: PackageRefsFinding[]): string[] {
  const declaration = packageJson[DBX_CLAUDE_PACKAGE_JSON_KEY];
  const names: string[] = [];

  if (declaration == null) {
    // nothing declared
  } else if (!isPlainObject(declaration)) {
    findings.push({ code: 'DECLARATION_INVALID', message: `package.json "${DBX_CLAUDE_PACKAGE_JSON_KEY}" must be an object.`, path: 'package.json' });
  } else if (declaration['refs'] != null && !Array.isArray(declaration['refs'])) {
    findings.push({ code: 'DECLARATION_INVALID', message: `package.json "${DBX_CLAUDE_PACKAGE_JSON_KEY}.refs" must be an array.`, path: 'package.json' });
  } else {
    ((declaration['refs'] as unknown[] | undefined) ?? []).forEach((entry, i) => {
      const name = readDeclaredRef(entry, i, findings);

      if (name == null) {
        // already reported
      } else if (names.includes(name)) {
        findings.push({ code: 'REF_NAME_DUPLICATE', message: `Ref "${name}" is declared more than once.`, path: 'package.json' });
      } else {
        names.push(name);
      }
    });
  }

  return names;
}

function readDeclaredRef(entry: unknown, index: number, findings: PackageRefsFinding[]): string | undefined {
  const label = `${DBX_CLAUDE_PACKAGE_JSON_KEY}.refs[${index}]`;
  let result: string | undefined;

  if (isPlainObject(entry)) {
    const name = entry['name'];

    Object.keys(entry).forEach((key) => {
      if (PACKAGE_REF_REJECTED_KEYS.includes(key)) {
        findings.push({ code: 'REF_KEY_REJECTED', message: `${label} sets "${key}", which a package may not set: dbx-claude delivers package refs as read hints, and a consuming project escalates through its own config.`, path: 'package.json' });
      } else if (!PACKAGE_REF_ALLOWED_KEYS.has(key)) {
        findings.push({ code: 'REF_KEY_UNKNOWN', message: `${label} sets unknown key "${key}". Only "name" and "triggers" are allowed.`, path: 'package.json' });
      }
    });

    const triggers = entry['triggers'];
    const triggersValid = triggers == null || (Array.isArray(triggers) && triggers.every((x) => isPlainObject(x) && Object.keys(x).length > 0));

    if (!triggersValid) {
      findings.push({ code: 'REF_TRIGGERS_INVALID', message: `${label}.triggers must be an array of non-empty objects.`, path: 'package.json' });
    }

    if (typeof name === 'string' && PACKAGE_REF_NAME_REGEX.test(name)) {
      result = name;
    } else {
      findings.push({ code: 'REF_NAME_INVALID', message: `${label}.name must match ${PACKAGE_REF_NAME_REGEX.source}.`, path: 'package.json' });
    }
  } else {
    findings.push({ code: 'REF_ENTRY_INVALID', message: `${label} must be an object.`, path: 'package.json' });
  }

  return result;
}

/**
 * Reads a ref's `REF.md` and its sub-docs.
 *
 * @param packageRoot - The package folder.
 * @param name - The ref name.
 * @param findings - Receives a finding per missing file or incomplete frontmatter.
 * @returns The files, or `undefined` when there is no `REF.md`.
 */
export function readRefFiles(packageRoot: string, name: string, findings: PackageRefsFinding[]): PackageRefsFiles | undefined {
  const refDirPath = `${PACKAGE_REFS_DIR}/${name}`;
  const rootDocPath = `${refDirPath}/${PACKAGE_REF_ROOT_FILENAME}`;
  const rootDocFile = join(packageRoot, rootDocPath);
  let result: PackageRefsFiles | undefined;

  if (existsSync(rootDocFile)) {
    const content = readFileSync(rootDocFile, 'utf8');
    const { values } = parseDocsFrontmatter(content);
    const description = values['description'];

    if (values['name'] !== name) {
      findings.push({ code: 'REF_FRONTMATTER_NAME_MISMATCH', message: `${rootDocPath} frontmatter "name" must be "${name}".`, path: rootDocPath });
    }

    if (typeof description !== 'string' || description.trim().length === 0) {
      findings.push({ code: 'REF_DESCRIPTION_MISSING', message: `${rootDocPath} frontmatter needs a non-empty "description".`, path: rootDocPath });
    }

    const docs = readRefSubDocs(packageRoot, refDirPath, findings);

    docs.forEach((_, doc) => {
      if (!content.includes(doc)) {
        findings.push({ code: 'SUBDOC_NOT_LISTED', message: `${rootDocPath} does not mention its sub-doc "${doc}". List every sub-doc key in REF.md.`, path: rootDocPath });
      }
    });

    result = { content, docs };
  } else {
    findings.push({ code: 'REF_DOC_MISSING', message: `Declared ref "${name}" has no ${rootDocPath}.`, path: rootDocPath });
  }

  return result;
}

function readRefSubDocs(packageRoot: string, refDirPath: string, findings: PackageRefsFinding[]): Map<string, string> {
  const subDocDirPath = `${refDirPath}/${PACKAGE_REF_SUBDOC_DIR}`;
  const subDocDir = join(packageRoot, subDocDirPath);
  const docs = new Map<string, string>();

  if (existsSync(subDocDir)) {
    readdirSync(subDocDir, { withFileTypes: true }).forEach((entry) => {
      const entryPath = `${subDocDirPath}/${entry.name}`;
      const key = entry.name.endsWith('.md') ? entry.name.slice(0, -'.md'.length) : undefined;

      if (!entry.isFile() || key == null || !PACKAGE_REF_NAME_REGEX.test(key)) {
        findings.push({ code: 'SUBDOC_INVALID', message: `${entryPath} is not a sub-doc. ${PACKAGE_REF_SUBDOC_DIR}/ holds only flat <doc>.md files whose <doc> matches ${PACKAGE_REF_NAME_REGEX.source}.`, path: entryPath });
      } else {
        docs.set(key, readFileSync(join(subDocDir, entry.name), 'utf8'));
      }
    });
  }

  return docs;
}
