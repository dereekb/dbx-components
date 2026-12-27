import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { loadServerContext, MAX_CLIENT_INSTRUCTIONS_LENGTH, SERVER_INSTRUCTIONS } from './server.js';

describe('SERVER_INSTRUCTIONS', () => {
  it('should fit in what the client passes on', () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(MAX_CLIENT_INSTRUCTIONS_LENGTH);
  });

  it('should start with the search over all catalogs', () => {
    expect(SERVER_INSTRUCTIONS.indexOf('dbx_search')).toBeLessThan(SERVER_INSTRUCTIONS.indexOf('dbx_css_token_lookup'));
  });
});

describe('loadServerContext()', () => {
  let cwd: string;
  let stderr: MockInstance<typeof process.stderr.write>;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-server-'));
    stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  });

  afterEach(() => {
    stderr.mockRestore();
    rmSync(cwd, { recursive: true, force: true });
  });

  function printed(): string {
    return stderr.mock.calls.map(([text]) => String(text)).join('');
  }

  it('should summarize each registry by default', async () => {
    await loadServerContext({ cwd });
    expect(printed()).toContain('css-utilities registry loaded');
    expect(printed()).toContain('auth registry loaded');
    expect(printed()).toContain('guides loaded');
  });

  it('should print nothing when it is quiet and all is well', async () => {
    await loadServerContext({ cwd, quiet: true });
    expect(printed()).toBe('');
  });

  it('should read the guides of the installed packages, and of the workspace packages the config names', async () => {
    const writeGuide = (folder: string, name: string) => {
      mkdirSync(join(cwd, folder, 'refs', name), { recursive: true });
      writeFileSync(join(cwd, folder, 'package.json'), JSON.stringify({ name: `@dereekb/${name}`, dbxClaude: { refs: [{ name }, { name: `${name}-lost` }] } }));
      writeFileSync(join(cwd, folder, 'refs', name, 'REF.md'), `# ${name}`);
    };
    writeGuide('node_modules/@dereekb/alpha', 'alpha');
    writeGuide('packages/beta', 'beta');
    writeFileSync(join(cwd, 'dbx-mcp.config.json'), JSON.stringify({ version: 1, guides: { workspace: ['packages/*'] } }));
    const { tools } = await loadServerContext({ cwd, quiet: true });
    expect(tools.packageRefs?.map((ref) => ref.name)).toEqual(['alpha', 'beta']);
    expect(printed()).toContain('guides-warning: REF_DOC_MISSING @dereekb/alpha: Declared ref "alpha-lost" has no refs/alpha-lost/REF.md.');
  });

  it('should still print the warnings when it is quiet', async () => {
    writeFileSync(join(cwd, 'dbx-mcp.config.json'), '{ not json');
    await loadServerContext({ cwd, quiet: true });
    expect(printed()).toContain('config-warning');
    expect(printed()).not.toContain('registry loaded');
  });
});
