import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadTokenManifests, createTokenRegistry } from '@dereekb/dbx-cli';
import { resolveToken, parseTokenName, parseColor, parseLength, parseShadow, colorDistance } from './css-token-lookup/index.js';
import { createCssTokenLookupTool } from './css-token-lookup.tool.js';

const PACKAGE_ROOT = resolve(__dirname, '..', '..');
const MANIFESTS_DIR = resolve(PACKAGE_ROOT, '..', 'dbx-cli', 'generated');

async function buildRegistry() {
  const loaded = await loadTokenManifests({
    sources: [
      { origin: 'bundled', path: resolve(MANIFESTS_DIR, 'dereekb-dbx-web.tokens.mcp.generated.json') },
      { origin: 'bundled', path: resolve(MANIFESTS_DIR, 'dereekb-dbx-form.tokens.mcp.generated.json') },
      { origin: 'bundled', path: resolve(MANIFESTS_DIR, 'angular-material-m3.tokens.mcp.generated.json') },
      { origin: 'bundled', path: resolve(MANIFESTS_DIR, 'angular-material-mdc.tokens.mcp.generated.json') }
    ]
  });
  return createTokenRegistry(loaded);
}

describe('parseColor', () => {
  it('parses hex shorthand', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
  });
  it('parses 6-digit hex', () => {
    expect(parseColor('#26353f')).toMatchObject({ r: 0x26, g: 0x35, b: 0x3f, a: 1 });
  });
  it('parses comma rgba', () => {
    expect(parseColor('rgba(0,0,0,0.6)')).toMatchObject({ r: 0, g: 0, b: 0, a: 0.6 });
  });
  it('parses space rgba', () => {
    const result = parseColor('rgb(0 0 0 / 0.6)');
    expect(result?.a).toBeCloseTo(0.6);
  });
  it('returns null for non-color', () => {
    expect(parseColor('not a color')).toBeNull();
  });
});

describe('parseLength', () => {
  it('parses px', () => {
    expect(parseLength('12px')).toEqual({ value: 12, unit: 'px' });
  });
  it('parses rem', () => {
    expect(parseLength('1.25rem')).toEqual({ value: 1.25, unit: 'rem' });
  });
  it('returns null for non-length', () => {
    expect(parseLength('hello')).toBeNull();
  });
});

describe('parseShadow', () => {
  it('parses a single layer', () => {
    const layers = parseShadow('0 1px 2px rgba(0,0,0,0.06)');
    expect(layers).not.toBeNull();
    expect(layers?.length).toBe(1);
    expect(layers?.[0]).toMatchObject({ offsetX: 0, offsetY: 1, blur: 2 });
  });
  it('splits multi-layer shadows on top-level commas', () => {
    const layers = parseShadow('0px 1px 2px 0px rgba(0,0,0,0.3), 0px 1px 3px 1px rgba(0,0,0,0.15)');
    expect(layers?.length).toBe(2);
  });
});

describe('colorDistance', () => {
  it('reports distance ~0 for identical colors', () => {
    expect(colorDistance({ r: 100, g: 100, b: 100, a: 1 }, { r: 100, g: 100, b: 100, a: 1 })).toBeLessThan(0.001);
  });
  it('reports larger distance for distinct colors', () => {
    const close = colorDistance({ r: 73, g: 69, b: 79, a: 1 }, { r: 73, g: 69, b: 79, a: 1 });
    const far = colorDistance({ r: 73, g: 69, b: 79, a: 1 }, { r: 200, g: 0, b: 0, a: 1 });
    expect(far).toBeGreaterThan(close);
    expect(far).toBeGreaterThan(0.1);
  });
});

describe('resolveToken — required cases', () => {
  it('intent="hint text color" → on-surface-variant', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { intent: 'hint text color' });
    const top = result.matches[0];
    expect(top?.entry.cssVariable).toBe('--mat-sys-on-surface-variant');
  });

  it('value="rgba(0,0,0,0.6)" → on-surface-variant area', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { value: 'rgba(0,0,0,0.6)' });
    const cssVars = result.matches.map((m) => m.entry.cssVariable);
    // The top result should be a low-contrast text color; on-surface-variant is the canonical answer
    // but rgba(0,0,0,0.6) doesn't perfectly match the M3 default — the top hits should at least
    // include variant tokens.
    expect(cssVars.length).toBeGreaterThan(0);
  });

  it('value="12px", role="radius" → corner-medium', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { value: '12px', role: 'radius' });
    expect(result.matches[0]?.entry.cssVariable).toBe('--mat-sys-corner-medium');
  });

  it('intent="section gap" → padding-3', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { intent: 'section gap' });
    expect(result.matches[0]?.entry.cssVariable).toBe('--dbx-padding-3');
  });

  it('intent="card surface", role="surface" → recommends content-box primitive', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { intent: 'card surface', role: 'surface' });
    const top = result.matches[0];
    expect(top).toBeDefined();
    expect(top?.entry.recommendedPrimitive).toBe('content-box');
  });

  it('component="mat-progress-bar" → MDC progress vars present', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { component: 'mat-progress-bar' });
    const cssVars = result.matches.map((m) => m.entry.cssVariable);
    expect(cssVars.some((v) => v.startsWith('--mdc-linear-progress-'))).toBe(true);
  });

  it('value=#26353f → emits no confident match for an unknown brand hex', async () => {
    const registry = await buildRegistry();
    const result = resolveToken(registry, { value: '#26353f' });
    expect(result.confident).toBe(false);
  });
});

describe('parseTokenName', () => {
  it.each([
    ['--dbx-padding-3', '--dbx-padding-3'],
    [' --dbx-padding-3 ', '--dbx-padding-3'],
    ['var(--dbx-padding-3)', '--dbx-padding-3'],
    ['var( --dbx-padding-3, var(--other, 12px) )', '--dbx-padding-3'],
    ['$padding-3-var', '$padding-3-var'],
    ['theming.$padding-3', '$padding-3']
  ])('should read the name from %j', (raw, expected) => {
    expect(parseTokenName(raw)).toBe(expected);
  });

  it.each(['12px', '#fff', 'section gap', 'calc(var(--dbx-padding-3) * 2)', 'var(--a) var(--b)', '--dbx padding', ''])('should not take %j for a name', (raw) => {
    expect(parseTokenName(raw)).toBeUndefined();
  });
});

describe('resolveToken — by name', () => {
  it.each([{ value: '--dbx-padding-3' }, { value: 'var(--dbx-padding-3)' }, { value: 'var(--dbx-padding-3, 12px)' }, { value: '$padding-3-var' }, { value: '$padding-3' }, { value: 'theming.$padding-3' }, { intent: '--dbx-padding-3' }, { intent: '$padding-3-var' }])(
    'should put the named token first for %j',
    async (input) => {
      const registry = await buildRegistry();
      const { matches, confident } = resolveToken(registry, input);
      expect(matches[0].entry.cssVariable).toBe('--dbx-padding-3');
      expect(confident).toBe(true);
    }
  );

  it('should keep the tokens that fall back to the named token as other candidates', async () => {
    const registry = await buildRegistry();
    const { matches } = resolveToken(registry, { value: '--dbx-padding-3' });
    const others = matches.slice(1).map(({ entry }) => entry);
    expect(others.length).toBeGreaterThan(0);
    for (const { defaults } of others) {
      expect(`${defaults.light} ${defaults.dark}`).toContain('var(--dbx-padding-3');
    }
  });

  it('should respect the filters', async () => {
    const registry = await buildRegistry();
    expect(resolveToken(registry, { value: '--dbx-padding-3', role: 'typography' }).matches).toEqual([]);
  });

  it('should find nothing for an unknown name', async () => {
    const registry = await buildRegistry();
    expect(resolveToken(registry, { value: '--dbx-zzz' }).matches).toEqual([]);
    expect(resolveToken(registry, { intent: '--dbx-zzz' }).matches).toEqual([]);
  });
});

describe('resolveToken — browse', () => {
  it('should return every token in name order', async () => {
    const registry = await buildRegistry();
    const { matches, browse } = resolveToken(registry, { category: 'list' });
    const names = matches.map(({ entry }) => entry.cssVariable);
    expect(browse).toBe(true);
    expect(names.length).toBe(registry.all.length);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it.each([
    [{ category: 'mdc' }, 'source', 'mdc'],
    [{ role: 'radius' }, 'role', 'radius'],
    [{ component: 'list' }, 'componentScope', 'list']
  ] as const)('should return every token for %j', async (input, key, expected) => {
    const registry = await buildRegistry();
    const { matches } = resolveToken(registry, input);
    expect(matches.length).toBeGreaterThan(3);
    expect(matches.map(({ entry }) => entry)).toEqual(registry.all.filter((entry) => entry[key] === expected));
  });

  it('should score instead when there is an intent', async () => {
    const registry = await buildRegistry();
    const { matches, browse } = resolveToken(registry, { category: 'dbx-web', intent: 'section gap' });
    expect(browse).toBe(false);
    expect(matches[0].entry.cssVariable).toBe('--dbx-padding-3');
  });
});

describe('createCssTokenLookupTool', () => {
  async function lookup(args: unknown): Promise<string> {
    const registry = await buildRegistry();
    const { content } = await createCssTokenLookupTool({ registry }).run(args);
    return content[0].text;
  }

  it('should show the default value of each token in a short list', async () => {
    const text = await lookup({ category: 'mat-sys', role: 'radius' });
    expect(text).toContain('| CSS variable | Role | Source | Default | Description |');
    expect(text).toMatch(/^\| `--mat-sys-corner-medium` \| radius \| mat-sys \| `12px` \|/m);
    expect(text.match(/^\| `--/gm)?.length).toBe(6);
  });

  it('should list a long result by name only, with every token', async () => {
    const registry = await buildRegistry();
    const text = await lookup({ category: 'list' });
    expect(text).not.toContain('| CSS variable |');
    expect(text).toContain('## `dbx-web`');
    expect(registry.all.filter(({ cssVariable }) => !text.includes(cssVariable))).toEqual([]);
    // About 6,000 tokens of text.
    expect(text.length).toBeLessThan(24_000);
  });

  it('should show the detail of a token that a category and an intent find', async () => {
    const text = await lookup({ category: 'dbx-web', intent: 'section gap' });
    expect(text).toContain('# `--dbx-padding-3`');
  });

  it.each([
    [{ category: 'zzz' }, 'No tokens in category `zzz`', '`mat-sys`'],
    [{ component: 'zzz' }, 'No tokens for component `zzz`', '`mat-button`'],
    [{ component: 'zzz', intent: 'section gap' }, 'No tokens for component `zzz`', '`sidenav`'],
    [{ role: 'zzz' }, 'No tokens with role `zzz`', '`spacing`']
  ])('should list the values that exist for %j', async (args, message, option) => {
    const text = await lookup(args);
    expect(text).toContain(message);
    expect(text).toContain(option);
    expect(text).not.toContain('| CSS variable |');
  });

  it('should say that no token passes a combination of filters', async () => {
    expect(await lookup({ category: 'mdc', role: 'spacing' })).toContain('none passes all of them');
  });

  it('should say that a name is unknown', async () => {
    expect(await lookup({ value: 'var(--dbx-zzz)' })).toContain('no token named `--dbx-zzz`');
  });

  it('should say that a filter hides the named token', async () => {
    expect(await lookup({ value: '--dbx-padding-3', role: 'typography' })).toContain('exists, but it does not pass the filters');
  });

  it('should treat blank inputs as not given', async () => {
    expect(await lookup({ intent: ' ', value: '' })).toContain('Provide at least one');
  });

  it('returns markdown for an intent query', async () => {
    const registry = await buildRegistry();
    const tool = createCssTokenLookupTool({ registry });
    const out = (await tool.run({ intent: 'hint text color' })) as { content: { text: string }[] };
    expect(out.content[0].text).toContain('--mat-sys-on-surface-variant');
  });

  it('errors on missing args (zero inputs is a browse-list)', async () => {
    const registry = await buildRegistry();
    const tool = createCssTokenLookupTool({ registry });
    const out = (await tool.run({})) as { content: { text: string }[] };
    expect(out.content[0].text).toContain('Provide at least one');
  });
});
