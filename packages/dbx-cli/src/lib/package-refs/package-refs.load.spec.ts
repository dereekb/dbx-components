import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadPackageRefs, type LoadPackageRefsConfig } from './package-refs.load';

describe('loadPackageRefs()', () => {
  let root: string;

  function write(path: string, content: string): void {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  /**
   * Writes a package with one ref, whose REF.md holds only the given text.
   */
  function writePackage(folder: string, input: { readonly name: string; readonly ref: string; readonly text?: string }): void {
    write(`${folder}/package.json`, JSON.stringify({ name: input.name, version: '1.2.3', dbxClaude: { refs: [{ name: input.ref }] } }));
    if (input.text != null) {
      write(`${folder}/refs/${input.ref}/REF.md`, input.text);
    }
  }

  async function load(config?: Partial<LoadPackageRefsConfig>) {
    const { refs, warnings } = await loadPackageRefs({ cwd: root, ...config });
    return { refs, warnings, found: refs.map((x) => `${x.packageName} ${x.name}: ${x.content}`), codes: warnings.map((x) => x.code) };
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dbx-cli-load-package-refs-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('should read the refs of the installed packages with their sub-docs', async () => {
    writePackage('node_modules/@dereekb/beta', { name: '@dereekb/beta', ref: 'beta', text: 'Beta' });
    writePackage('node_modules/@dereekb/alpha', { name: '@dereekb/alpha', ref: 'alpha', text: 'Alpha' });
    write('node_modules/@dereekb/alpha/refs/alpha/references/setup.md', 'Setup');

    const { refs, warnings } = await load();
    expect(warnings).toEqual([]);
    expect(refs).toEqual([
      { name: 'alpha', content: 'Alpha', docs: { setup: 'Setup' }, packageName: '@dereekb/alpha', packageVersion: '1.2.3' },
      { name: 'beta', content: 'Beta', docs: {}, packageName: '@dereekb/beta', packageVersion: '1.2.3' }
    ]);
  });

  it('should find the installed packages from a subfolder', async () => {
    writePackage('node_modules/@dereekb/alpha', { name: '@dereekb/alpha', ref: 'alpha', text: 'Alpha' });
    write('apps/web/src/main.ts', '');
    write('apps/node_modules/other/package.json', '{}');
    expect((await load({ cwd: join(root, 'apps/web/src') })).found).toEqual(['@dereekb/alpha alpha: Alpha']);
  });

  it('should ignore packages of another scope', async () => {
    writePackage('node_modules/@acme/alpha', { name: '@acme/alpha', ref: 'alpha', text: 'Alpha' });
    writePackage('node_modules/alpha', { name: 'alpha', ref: 'alpha', text: 'Alpha' });
    expect(await load()).toEqual({ refs: [], warnings: [], found: [], codes: [] });
  });

  it('should read the packages of the workspace, relative to its root', async () => {
    writePackage('packages/alpha', { name: '@dereekb/alpha', ref: 'alpha', text: 'Alpha' });
    writePackage('other/beta', { name: '@dereekb/beta', ref: 'beta', text: 'Beta' });
    write('packages/README.md', 'Not a package.');
    write('packages/empty/README.md', 'Not a package.');

    const { found, warnings } = await load({ cwd: join(root, 'packages'), workspaceRoot: root, workspace: ['packages/*'] });
    expect(found).toEqual(['@dereekb/alpha alpha: Alpha']);
    expect(warnings).toEqual([]);
  });

  it('should prefer the package of the workspace to the installed one', async () => {
    writePackage('node_modules/@dereekb/alpha', { name: '@dereekb/alpha', ref: 'alpha', text: 'Installed' });
    writePackage('packages/alpha', { name: '@dereekb/alpha', ref: 'alpha', text: 'Workspace' });
    const { found, warnings } = await load({ workspace: ['packages/*'] });
    expect(found).toEqual(['@dereekb/alpha alpha: Workspace']);
    expect(warnings).toEqual([]);
  });

  it('should keep the ref of the first package when two have the same name', async () => {
    writePackage('node_modules/@dereekb/beta', { name: '@dereekb/beta', ref: 'shared', text: 'Beta' });
    writePackage('node_modules/@dereekb/alpha', { name: '@dereekb/alpha', ref: 'shared', text: 'Alpha' });
    const { found, warnings } = await load();
    expect(found).toEqual(['@dereekb/alpha shared: Alpha']);
    expect(warnings).toEqual([{ code: 'REF_NAME_TAKEN', packageName: '@dereekb/beta', message: 'Ref "shared" is left out: @dereekb/alpha has one with the same name.' }]);
  });

  it('should warn about a declared ref without a REF.md and read the others', async () => {
    writePackage('node_modules/@dereekb/alpha', { name: '@dereekb/alpha', ref: 'alpha' });
    writePackage('node_modules/@dereekb/beta', { name: '@dereekb/beta', ref: 'beta', text: 'Beta' });
    const { found, codes } = await load();
    expect(found).toEqual(['@dereekb/beta beta: Beta']);
    expect(codes).toEqual(['REF_DOC_MISSING']);
  });

  it.each([
    ['{ "name": ', 'PACKAGE_JSON_UNREADABLE'],
    ['{ "name": "@dereekb/alpha", "dbxClaude": [] }', 'DECLARATION_INVALID'],
    ['{ "name": "@dereekb/alpha", "dbxClaude": { "refs": {} } }', 'DECLARATION_INVALID'],
    ['{ "name": "@dereekb/alpha", "dbxClaude": { "refs": ["alpha"] } }', 'REF_ENTRY_INVALID'],
    ['{ "name": "@dereekb/alpha", "dbxClaude": { "refs": [{ "name": "../alpha" }] } }', 'REF_NAME_INVALID']
  ])('should warn about the package.json %s', async (packageJson, code) => {
    write('node_modules/@dereekb/alpha/package.json', packageJson);
    const { refs, codes } = await load();
    expect(refs).toEqual([]);
    expect(codes).toEqual([code]);
  });

  it('should leave what only the author can fix to the validator', async () => {
    // No frontmatter, and a key this version does not know.
    write('node_modules/@dereekb/alpha/package.json', JSON.stringify({ name: '@dereekb/alpha', dbxClaude: { refs: [{ name: 'alpha', audience: 'all' }] } }));
    write('node_modules/@dereekb/alpha/refs/alpha/REF.md', 'Alpha');
    const { found, warnings } = await load();
    expect(found).toEqual(['@dereekb/alpha alpha: Alpha']);
    expect(warnings).toEqual([]);
  });
});
