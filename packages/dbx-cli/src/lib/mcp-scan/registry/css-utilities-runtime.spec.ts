import { describe, expect, it } from 'vitest';
import type { CssUtilityEntry } from '../manifest/css-utilities-schema.js';
import { createCssUtilityRegistryFromEntries, parseDeclarations } from './css-utilities-runtime.js';

const ENTRIES: readonly CssUtilityEntry[] = [
  {
    slug: 'flex-bar',
    selector: '.dbx-flex-bar',
    source: '@dereekb/dbx-web',
    module: '@dereekb/dbx-web',
    file: 'src/lib/layout/flex/_flex.scss',
    line: 9,
    declarations: [
      { property: 'display', value: 'flex' },
      { property: 'align-items', value: 'center' },
      { property: 'overflow-x', value: 'auto' },
      { property: 'overflow-y', value: 'hidden' }
    ],
    role: 'flex',
    intent: 'horizontal action bar'
  },
  {
    slug: 'flex-center',
    selector: '.dbx-flex-center',
    source: '@dereekb/dbx-web',
    module: '@dereekb/dbx-web',
    file: 'src/lib/layout/flex/_flex.scss',
    line: 26,
    declarations: [
      { property: 'display', value: 'flex' },
      { property: 'align-items', value: 'center' },
      { property: 'justify-content', value: 'center' }
    ],
    role: 'flex',
    intent: 'center children both axes'
  },
  {
    slug: 'flex-fill-0',
    selector: '.dbx-flex-fill-0',
    source: '@dereekb/dbx-web',
    module: '@dereekb/dbx-web',
    file: 'src/lib/layout/flex/_flex.scss',
    line: 44,
    declarations: [
      { property: 'flex', value: '1' },
      { property: 'min-width', value: '0' }
    ],
    role: 'flex',
    intent: 'fill remaining space and allow children to truncate'
  },
  {
    slug: 'flex-fill',
    selector: '.dbx-flex-fill',
    source: '@dereekb/dbx-web',
    module: '@dereekb/dbx-web',
    file: 'src/lib/layout/flex/_flex.scss',
    line: 38,
    declarations: [{ property: 'flex', value: '1' }],
    role: 'flex',
    intent: 'fill remaining space inside a flex container'
  },
  {
    slug: 'flex-column',
    selector: '.dbx-flex-column',
    source: '@dereekb/dbx-web',
    module: '@dereekb/dbx-web',
    file: 'src/lib/layout/flex/_flex.scss',
    line: 32,
    declarations: [
      { property: 'display', value: 'flex' },
      { property: 'flex-direction', value: 'column' }
    ],
    role: 'flex',
    intent: 'vertical flex stack'
  }
];

describe('parseDeclarations', () => {
  it('parses semi-colon separated declarations into a property→value map', () => {
    const map = parseDeclarations('display: flex; align-items: center; gap: 8px');
    expect(map.size).toBe(3);
    expect(map.get('display')).toBe('flex');
    expect(map.get('align-items')).toBe('center');
    expect(map.get('gap')).toBe('8px');
  });

  it('lowercases property names and collapses whitespace in values', () => {
    const map = parseDeclarations('  Display:   FLEX ; Min-Width:  0  ;');
    expect(map.get('display')).toBe('flex');
    expect(map.get('min-width')).toBe('0');
  });

  it('should drop !important from values', () => {
    expect(parseDeclarations('margin: 0 !important; padding: 0!important').get('margin')).toBe('0');
    expect(parseDeclarations('margin: 0 !important; padding: 0!important').get('padding')).toBe('0');
  });
});

describe('createCssUtilityRegistryFromEntries', () => {
  it('looks up entries by selector and slug', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    expect(registry.findByName('.dbx-flex-fill-0')?.slug).toBe('flex-fill-0');
    expect(registry.findByName('dbx-flex-fill-0')?.slug).toBe('flex-fill-0');
    expect(registry.findByName('flex-fill-0')?.slug).toBe('flex-fill-0');
  });

  it('returns dbx-flex-fill-0 as the top match for "flex: 1; min-width: 0;"', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.searchByDeclarations('flex: 1; min-width: 0;');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].entry.slug).toBe('flex-fill-0');
  });

  it('returns dbx-flex-bar as a strong candidate for the bar pattern', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.searchByDeclarations('display: flex; align-items: center; overflow-x: auto; overflow-y: hidden;');
    const top = matches[0];
    expect(top.entry.slug).toBe('flex-bar');
  });

  it('finds candidates by intent substring', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.findByIntent('vertical flex stack');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].entry.slug).toBe('flex-column');
  });

  it('returns empty array when raw declarations are empty', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    expect(registry.searchByDeclarations('')).toEqual([]);
  });
});

describe('createCssUtilityRegistryFromEntries — parent grouping', () => {
  const PARENT_ENTRIES: readonly CssUtilityEntry[] = [
    {
      slug: 'list-two-line-item',
      selector: '.dbx-list-two-line-item',
      source: '@dereekb/dbx-web',
      module: '@dereekb/dbx-web',
      file: 'src/lib/layout/list/_list.scss',
      line: 10,
      declarations: [
        { property: 'display', value: 'flex' },
        { property: 'flex-direction', value: 'row' },
        { property: 'align-items', value: 'center' }
      ],
      role: 'layout',
      intent: 'two-line list row'
    },
    {
      slug: 'list-two-line-item-icon',
      selector: '.dbx-list-two-line-item-icon',
      source: '@dereekb/dbx-web',
      module: '@dereekb/dbx-web',
      file: 'src/lib/layout/list/_list.scss',
      line: 20,
      declarations: [{ property: 'padding', value: '0 16px' }],
      role: 'layout',
      intent: 'leading-icon slot for two-line list rows',
      parent: 'list-two-line-item'
    },
    {
      slug: 'list-two-line-item-title',
      selector: '.dbx-list-two-line-item-title',
      source: '@dereekb/dbx-web',
      module: '@dereekb/dbx-web',
      file: 'src/lib/layout/list/_list.scss',
      line: 30,
      declarations: [{ property: 'font-weight', value: 'bold' }],
      role: 'text',
      intent: 'title slot for two-line list rows',
      parent: 'list-two-line-item'
    }
  ];

  it('builds a byParent index keyed by parent slug', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const children = registry.byParent.get('list-two-line-item');
    expect(children?.length).toBe(2);
    expect(children?.map((c) => c.slug)).toEqual(['list-two-line-item-icon', 'list-two-line-item-title']);
  });

  it('findChildrenOf returns children sorted by slug', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const children = registry.findChildrenOf('list-two-line-item');
    expect(children.map((c) => c.slug)).toEqual(['list-two-line-item-icon', 'list-two-line-item-title']);
  });

  it('findChildrenOf returns empty for an unknown parent', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    expect(registry.findChildrenOf('does-not-exist')).toEqual([]);
  });

  it('findByIntent excludes children by default', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.findByIntent('two-line list');
    expect(matches.map((m) => m.entry.slug)).toEqual(['list-two-line-item']);
  });

  it('findByIntent re-includes children when includeChildren is true', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.findByIntent('two-line list', { includeChildren: true });
    const slugs = matches.map((m) => m.entry.slug).sort((a, b) => a.localeCompare(b));
    expect(slugs).toEqual(['list-two-line-item', 'list-two-line-item-icon', 'list-two-line-item-title']);
  });

  it("findByIntent scoped to parent returns only that parent's children", () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.findByIntent('list', { parent: 'list-two-line-item' });
    expect(matches.map((m) => m.entry.slug).sort((a, b) => a.localeCompare(b))).toEqual(['list-two-line-item-icon', 'list-two-line-item-title']);
  });

  it('searchByDeclarations excludes children by default', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.searchByDeclarations('padding: 0 16px;');
    expect(matches.every((m) => m.entry.parent === undefined)).toBe(true);
  });

  it("searchByDeclarations scoped to a parent returns only that parent's children", () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    const matches = registry.searchByDeclarations('padding: 0 16px;', { parent: 'list-two-line-item' });
    const slugs = matches.map((m) => m.entry.slug);
    expect(slugs).toContain('list-two-line-item-icon');
    expect(slugs).not.toContain('list-two-line-item');
  });

  it('findByName resolves a child entry directly', () => {
    const registry = createCssUtilityRegistryFromEntries({ entries: PARENT_ENTRIES, loadedSources: ['@dereekb/dbx-web'] });
    expect(registry.findByName('dbx-list-two-line-item-icon')?.parent).toBe('list-two-line-item');
  });
});

describe('createCssUtilityRegistryFromEntries — families', () => {
  const PADDING_ENTRIES: readonly CssUtilityEntry[] = [0, 1, 2].map((step) => ({
    slug: `pt${step}`,
    selector: `.dbx-pt${step}`,
    source: '@dereekb/dbx-web',
    module: '@dereekb/dbx-web',
    file: 'src/lib/layout/style/_style.scss',
    line: 63,
    declarations: [{ property: 'padding-top', value: `var(--dbx-padding-${step}) !important` }],
    role: 'spacing',
    intent: 'top padding from the spacing scale'
  }));
  const registry = createCssUtilityRegistryFromEntries({ entries: [...ENTRIES, ...PADDING_ENTRIES], loadedSources: ['@dereekb/dbx-web'] });

  it('should find the classes of one SCSS rule', () => {
    expect(registry.findFamilyOf(PADDING_ENTRIES[1]).map((entry) => entry.slug)).toEqual(['pt0', 'pt1', 'pt2']);
  });

  it('should have only itself in the family of a plain class', () => {
    expect(registry.findFamilyOf(ENTRIES[0])).toEqual([ENTRIES[0]]);
  });

  it('should find the step by its declaration without !important', () => {
    expect(registry.searchByDeclarations('padding-top: var(--dbx-padding-2)').map((match) => match.entry.slug)).toEqual(['pt2']);
  });
});

describe('findByIntent', () => {
  function entryOf(slug: string, intent: string): CssUtilityEntry {
    return { slug, selector: `.dbx-${slug}`, source: 'x', module: 'x', file: 'x.scss', line: slug.length, declarations: [], intent };
  }

  function search(entries: readonly CssUtilityEntry[], query: string): readonly string[] {
    return createCssUtilityRegistryFromEntries({ entries, loadedSources: ['x'] })
      .findByIntent(query)
      .map((match) => match.entry.slug);
  }

  it('should match words in any order, and drop stop words', () => {
    expect(search(ENTRIES, 'a stack that is vertical')).toEqual(['flex-column']);
  });

  it('should match the start of a word without its ending', () => {
    expect(search([entryOf('one', 'truncated text')], 'truncates text')).toEqual(['one']);
  });

  it('should keep only entries with more than half of the words', () => {
    const entries = [entryOf('one', 'red box'), entryOf('two', 'red round box')];
    expect(search(entries, 'red round')).toEqual(['two']);
    expect(search(entries, 'red round box')).toEqual(['two', 'one']);
    expect(search(entries, 'blue')).toEqual([]);
  });

  it('should put a word of the class name before a word of the intent', () => {
    expect(search([entryOf('a', 'a bar'), entryOf('bar', 'something else')], 'bar')).toEqual(['bar', 'a']);
  });

  it('should put the whole intent first, then a phrase at its start, then a phrase inside it', () => {
    const entries = [entryOf('a', 'text with top padding'), entryOf('bb', 'padding at the top'), entryOf('ccc', 'top padding of a box'), entryOf('dddd', 'top padding')];
    expect(search(entries, 'top padding')).toEqual(['dddd', 'ccc', 'a', 'bb']);
  });

  it.each(['', '   ', 'the', 'class for the'])('should find nothing for "%s"', (query) => {
    expect(search(ENTRIES, query)).toEqual([]);
  });
});
