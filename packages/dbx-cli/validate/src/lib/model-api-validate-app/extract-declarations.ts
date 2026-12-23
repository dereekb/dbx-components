/**
 * Walks one or more source roots looking for `<model>.api.ts` files (or
 * `<model>.api.d.ts` files in an installed package) and emits one
 * {@link DeclaredEntry} per CRUD leaf (standalone entries are skipped —
 * they are not registered through the verb-keyed `<X>ModelMap` constants
 * the validator reconciles against).
 *
 * Each source root is paired with a `relativeBase`: the absolute directory
 * that produced `sourceFile` paths should be relative to. Callers typically
 * pass the workspace root so that emitted paths stay stable across
 * component-internal and upstream-package declarations.
 */

import { readFile } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { extractCrudEntries } from '@dereekb/dbx-cli/manifest-extract';
import { collectFilesWithSuffix } from '../_core/collect-files.js';
import type { DeclaredEntry } from './types.js';

const API_SUFFIX = '.api.ts';
const INSTALLED_API_SUFFIX = '.api.d.ts';

/**
 * Text every file that declares CRUD entries contains: the `callModelFirebaseFunctionMapFactory(...)` call in source, and
 * the `ModelFirebaseFunctionMapFactory<...>` type of its result in an emitted declaration.
 */
const API_FILE_MARKER = 'ModelFirebaseFunctionMapFactory';

export interface DeclaredEntriesSourceRoot {
  /**
   * Absolute directory to walk for `*.api.ts` files, or `*.api.d.ts` files when {@link installed}.
   */
  readonly absDir: string;
  /**
   * Absolute base path that emitted `sourceFile` strings should be relative to.
   */
  readonly relativeBase: string;
  /**
   * Whether the root is a published package, which ships declaration files instead of source.
   */
  readonly installed: boolean;
}

/**
 * Reads one `<model>.api.ts` file and emits the CRUD declarations it
 * contributes. Skips files without the {@link API_FILE_MARKER} so
 * unrelated `.api.ts` files aren't parsed.
 *
 * @param fileAbs - Absolute path to the API source file.
 * @param root - Source root used to compute the relative path string.
 * @returns The declared CRUD entries from this file (empty when none)
 */
async function extractDeclaredEntriesFromFile(fileAbs: string, root: DeclaredEntriesSourceRoot): Promise<readonly DeclaredEntry[]> {
  const text = await readFile(fileAbs, 'utf8');
  if (!text.includes(API_FILE_MARKER)) return [];
  const fileRel = relative(root.relativeBase, fileAbs).split(sep).join('/');
  const extraction = extractCrudEntries({ name: fileRel, text });
  const out: DeclaredEntry[] = [];
  for (const entry of extraction.entries) {
    if (entry.verb === 'standalone') continue;
    out.push({
      model: entry.model,
      verb: entry.verb,
      specifier: entry.specifier,
      paramsTypeName: entry.paramsTypeName,
      resultTypeName: entry.resultTypeName,
      description: entry.description,
      paramsTypeDescription: entry.paramsTypeDescription,
      sourceFile: fileRel,
      line: entry.line
    });
  }
  return out;
}

/**
 * Walks every supplied source root, reads each `<model>.api.ts` file,
 * and emits one {@link DeclaredEntry} per CRUD leaf.
 *
 * @param roots - The source roots to walk; each pairs an absolute walk
 *   directory with the absolute base used to compute relative source paths.
 * @returns The CRUD declarations discovered across all roots.
 */
export async function extractDeclaredEntries(roots: readonly DeclaredEntriesSourceRoot[]): Promise<readonly DeclaredEntry[]> {
  const seen = new Set<string>();
  const out: DeclaredEntry[] = [];
  for (const root of roots) {
    const files = await collectFilesWithSuffix(root.absDir, root.installed ? INSTALLED_API_SUFFIX : API_SUFFIX);
    for (const fileAbs of files) {
      if (seen.has(fileAbs)) continue;
      seen.add(fileAbs);
      const fromFile = await extractDeclaredEntriesFromFile(fileAbs, root);
      out.push(...fromFile);
    }
  }
  return out;
}
