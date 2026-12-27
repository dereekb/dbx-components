import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type CompiledCssRule, type CssUtilityEntry } from '@dereekb/dbx-cli';
import { beforeAll, describe, expect, it } from 'vitest';
import { compileCssRules } from '../../scripts/compile-css-rules.mjs';

const WORKSPACE_ROOT = resolve(import.meta.dirname, '../../../..');
const DBX_WEB_ROOT = resolve(WORKSPACE_ROOT, 'packages/dbx-web');
const GENERATED_ROOT = resolve(WORKSPACE_ROOT, 'packages/dbx-cli/generated');
const TOKEN_MANIFESTS = ['dereekb-dbx-web', 'dereekb-dbx-form', 'angular-material-m3', 'angular-material-mdc'];

function readManifestEntries<T>(name: string): readonly T[] {
  return (JSON.parse(readFileSync(resolve(GENERATED_ROOT, name), 'utf-8')) as { readonly entries: readonly T[] }).entries;
}

describe('compileCssRules', () => {
  let rulesByFile: ReadonlyMap<string, readonly CompiledCssRule[]>;
  let utilities: readonly CssUtilityEntry[];

  beforeAll(() => {
    rulesByFile = compileCssRules({ coreFile: resolve(DBX_WEB_ROOT, 'src/lib/style/_core.scss'), nodeModules: resolve(WORKSPACE_ROOT, 'node_modules'), projectRoot: DBX_WEB_ROOT });
    utilities = readManifestEntries('dereekb-dbx-web.css-utilities.mcp.generated.json');
  });

  /**
   * The rules whose class is made with `#{…}` in the SCSS.
   *
   * @returns The rules, with the last class of their selector.
   */
  function findGeneratedClasses(): readonly { readonly className: string; readonly place: string }[] {
    return Array.from(rulesByFile).flatMap(([file, rules]) => {
      const lines = readFileSync(resolve(DBX_WEB_ROOT, file), 'utf-8').split('\n');
      return rules.filter((rule) => /\.[\w-]*#\{/.test(lines[rule.line - 1])).map((rule) => ({ className: /\.[\w-]+$/.exec(rule.selector)?.[0] ?? rule.selector, place: `${file}:${rule.line}` }));
    });
  }

  it('should trace a rule to the line of its selector', () => {
    const entry = utilities.find(({ slug }) => slug === 'pt2');
    const rule = rulesByFile.get(entry?.file ?? '')?.find(({ selector }) => selector === '.dbx-pt2');
    expect(rule).toEqual({ line: entry?.line, selector: '.dbx-pt2', declarations: [{ property: 'padding-top', value: 'var(--dbx-padding-2) !important' }] });
  });

  it('should have every class of an SCSS loop in the bundled manifest', () => {
    const cataloged = new Set(utilities.map(({ selector }) => selector));
    const generated = findGeneratedClasses();
    expect(new Set(generated.map(({ className }) => className)).size).toBeGreaterThanOrEqual(82);
    expect(generated.filter(({ className }) => !cataloged.has(className))).toEqual([]);
  });

  it('should leave no SCSS in the declarations of the bundled manifest', () => {
    const values = utilities.flatMap(({ slug, declarations }) => declarations.map(({ property, value }) => `${slug}: ${property}: ${value}`));
    expect(values.filter((text) => text.includes('#{') || text.includes('$'))).toEqual([]);
  });

  // `.dbx-mt3` and `.dbx-text-hint` do not exist. Change this to `it` when the tokens stop recommending them.
  it.fails('should have every class that a token recommends', () => {
    const selectors = Array.from(rulesByFile.values()).flatMap((rules) => rules.map(({ selector }) => selector));
    const classes = new Set(selectors.flatMap((selector) => selector.match(/\.[\w-]+/g) ?? []));
    const recommended = TOKEN_MANIFESTS.flatMap((name) => readManifestEntries<{ readonly utilityClasses?: readonly string[] }>(`${name}.tokens.mcp.generated.json`)).flatMap(({ utilityClasses }) => utilityClasses ?? []);
    expect(Array.from(new Set(recommended)).filter((name) => !classes.has(name))).toEqual([]);
  });
});
