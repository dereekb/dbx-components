import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadServerContext } from '../server.js';
import { callDbxTool, createDbxTools } from './index.js';
import { type DbxTool } from './types.js';

describe('dbx_css_class_lookup — bundled registry', () => {
  let cwd: string;
  let tools: readonly DbxTool[];

  beforeAll(async () => {
    // An empty folder: only the bundled registries load, with no app config.
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-css-class-'));
    tools = createDbxTools((await loadServerContext({ cwd, quiet: true })).tools);
  });

  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  async function lookup(args: object): Promise<{ readonly text: string; readonly served?: readonly string[]; readonly missed?: string }> {
    const { content, catalog } = await callDbxTool(tools, 'dbx_css_class_lookup', args);
    return { text: content[0].text, ...catalog };
  }

  describe('a class made in an SCSS loop', () => {
    it('should be found by its name, with its family', async () => {
      const { text, served } = await lookup({ name: 'dbx-pt2' });
      expect(text).toContain('# `.dbx-pt2`');
      expect(text).toContain('padding-top: var(--dbx-padding-2) !important;');
      expect(text).toContain('**Family:** `.dbx-pt0`, `.dbx-pt1`, `.dbx-pt2`, `.dbx-pt3`, `.dbx-pt4`, `.dbx-pt5`');
      expect(served).toEqual(['css-utility/dbx-pt2', 'css-utility/dbx-pt0', 'css-utility/dbx-pt1', 'css-utility/dbx-pt3', 'css-utility/dbx-pt4', 'css-utility/dbx-pt5']);
    });

    it('should be found by its declaration', async () => {
      const { text } = await lookup({ declarations: 'padding-top: var(--dbx-padding-2)' });
      expect(text).toContain('# `.dbx-pt2`');
    });

    it('should name the rule it works inside', async () => {
      const { text } = await lookup({ name: '.dbx-flex-3' });
      expect(text).toContain('**Use inside:** `.dbx-flex-group .dbx-flex-3`');
    });
  });

  describe('intent', () => {
    it.each([
      ['horizontal flex bar', '.dbx-flex-bar'],
      ['vertical stack with gap', '.dbx-flex-column'],
      ['muted text', '.dbx-hint'],
      ['top padding', '.dbx-pt0'],
      ['warn text color', '.dbx-warn'],
      ['truncate text', '.dbx-text-truncate']
    ])('should answer "%s" with %s first', async (intent, selector) => {
      const { text, served } = await lookup({ intent });
      expect(/^- `([^`]+)`/m.exec(text)?.[1]).toBe(selector);
      expect(served?.[0]).toBe(`css-utility/${selector.slice(1)}`);
    });

    it('should list a family in one row, and serve each of its classes', async () => {
      const { text, served } = await lookup({ intent: 'top padding' });
      const rows = text.split('\n').filter((row) => row.startsWith('- '));
      expect(rows).toHaveLength(5);
      expect(rows[0]).toMatch(/^- `\.dbx-pt0`, `\.dbx-pt1`, .*`\.dbx-pt5` \(spacing\) — top padding/);
      expect(served?.slice(0, 3)).toEqual(['css-utility/dbx-pt0', 'css-utility/dbx-pt1', 'css-utility/dbx-pt2']);
    });

    it('should show the class in full when one utility matches', async () => {
      const { text } = await lookup({ intent: 'hide element' });
      expect(text).toContain('# `.dbx-hide`');
    });

    it('should miss when no class is about it', async () => {
      const { missed } = await lookup({ intent: 'brand purple gradient' });
      expect(missed).toBe('brand purple gradient');
    });
  });

  describe('browse', () => {
    it('should have one row per family and count every class', async () => {
      const { text, served } = await lookup({ role: 'text-color' });
      const rows = text.split('\n').filter((row) => row.startsWith('- '));
      const colorRows = rows.filter((row) => row.includes('`.dbx-warn`'));
      expect(colorRows).toHaveLength(1);
      expect(colorRows[0]).toContain('`.dbx-ok`');
      expect(text).toContain(`# CSS utilities (${served?.length} top-level)`);
    });
  });

  it('should say that a class can exist without an entry', async () => {
    const { text, missed } = await lookup({ name: 'dbx-zzz' });
    expect(text).toContain('documented classes only');
    expect(missed).toBe('dbx-zzz');
  });
});
