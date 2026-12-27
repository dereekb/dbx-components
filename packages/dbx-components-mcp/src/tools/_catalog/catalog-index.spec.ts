import { describe, expect, it, vi } from 'vitest';
import { isCatalogInArea, listCatalogAreas } from './catalog-areas.js';
import { createCatalogIndex, type CatalogIndex, type CatalogSearchGroup } from './catalog-index.js';
import { type CatalogName } from './catalog-entry.js';
import { createCatalogEntry, type CreateCatalogEntryInput, type DbxCatalog } from './catalog.js';

type TestEntry = Omit<CreateCatalogEntryInput, 'catalog' | 'render'>;

function testCatalog(name: CatalogName, entries: readonly TestEntry[], options: Partial<DbxCatalog> = {}): DbxCatalog {
  return { name, title: name, tool: `dbx_${name}`, load: async () => entries.map((entry) => createCatalogEntry({ ...entry, catalog: name, render: () => entry.key })), ...options };
}

function searchAll(index: CatalogIndex, query: string, limits: { readonly limitPerCatalog?: number; readonly limit?: number } = {}): Promise<readonly CatalogSearchGroup[]> {
  return index.search({ query, catalogs: index.catalogs, limitPerCatalog: 3, limit: 15, ...limits });
}

function idsOf(groups: readonly CatalogSearchGroup[]): readonly string[] {
  return groups.flatMap((group) => group.hits.map((hit) => hit.entry.id));
}

describe('createCatalogEntry()', () => {
  it('should put the first paragraph of the description on one line', () => {
    const { summary } = createCatalogEntry({ catalog: 'util', key: 'a', description: 'Reads the\nvalue.\n\nMore about it.', render: () => '' });
    expect(summary).toBe('Reads the value.');
  });

  it('should leave out missing aliases and tags', () => {
    const { aliases, tags, name } = createCatalogEntry({ catalog: 'util', key: 'a', description: '', aliases: [undefined, 'b', ''], tags: [null, 'c'], render: () => '' });
    expect(aliases).toEqual(['a', 'b']);
    expect(tags).toEqual(['c']);
    expect(name).toBe('a');
  });
});

describe('catalog areas', () => {
  it('should cover the catalog and those that start with the area', () => {
    expect(isCatalogInArea('model', 'model')).toBe(true);
    expect(isCatalogInArea('model', 'model-archetype')).toBe(true);
    expect(isCatalogInArea('css', 'css-token')).toBe(true);
    expect(isCatalogInArea('util', 'css-utility')).toBe(false);
    expect(isCatalogInArea('for', 'form')).toBe(false);
  });

  it('should list a group only when it has more than one catalog', () => {
    expect(listCatalogAreas(['css-token', 'css-utility', 'semantic-type', 'pipe'])).toEqual(['css', 'css-token', 'css-utility', 'pipe', 'semantic-type']);
  });
});

describe('createCatalogIndex()', () => {
  describe('search()', () => {
    it('should put the entry with the most matched words first, across catalogs', async () => {
      const index = createCatalogIndex([testCatalog('form', [{ key: 'array', description: 'A field.' }]), testCatalog('util', [{ key: 'x', description: 'An encoded array field.' }])]);
      expect(idsOf(await searchAll(index, 'encoded array field'))).toEqual(['util/x', 'form/array']);
    });

    it('should leave out what matches less than half of the words', async () => {
      const index = createCatalogIndex([
        testCatalog('util', [
          { key: 'one', description: '' },
          { key: 'one-two', description: '' }
        ])
      ]);
      expect(idsOf(await searchAll(index, 'one two three'))).toEqual(['util/one-two']);
    });

    it('should put the entry that has the word as its name first', async () => {
      const index = createCatalogIndex([testCatalog('util', [{ key: 'phone-number-parser', name: 'phoneNumberParser', description: 'Parses a phone number.', tags: ['phone'] }]), testCatalog('form', [{ key: 'phone', name: 'dbxForgePhoneField', description: 'Phone input.' }])]);
      expect(idsOf(await searchAll(index, 'phone'))).toEqual(['form/phone', 'util/phone-number-parser']);
    });

    it('should rank a typed word above the word the catalog has for it', async () => {
      const entries = [
        { key: 'object-array', description: '' },
        { key: 'encoded-array', description: '' }
      ];
      const index = createCatalogIndex([testCatalog('model-snapshot-field', entries, { aliasOf: (word) => (word === 'encoded' ? 'object' : word) })]);
      const [group] = await searchAll(index, 'encoded array');
      expect(idsOf([group])).toEqual(['model-snapshot-field/encoded-array', 'model-snapshot-field/object-array']);
      expect(group.hits[1].matchedTokens).toEqual(['encoded', 'array']);
    });

    it('should ignore filler words and punctuation, unless nothing else is left', async () => {
      const index = createCatalogIndex([testCatalog('util', [{ key: 'throttle', description: '' }]), testCatalog('pipe', [{ key: 'to', description: '' }])]);
      expect(idsOf(await searchAll(index, 'how do I throttle, please?'))).toEqual(['util/throttle']);
      expect(idsOf(await searchAll(index, 'to'))).toEqual(['pipe/to']);
    });

    it('should cut per catalog and in total, and still count what it cut', async () => {
      const entries = ['a', 'b', 'c', 'd'].map((x) => ({ key: `date-${x}`, description: '' }));
      const index = createCatalogIndex([testCatalog('util', entries), testCatalog('pipe', entries), testCatalog('rule', [{ key: 'x', description: 'Checks a date.' }])]);
      const groups = await searchAll(index, 'date', { limitPerCatalog: 2, limit: 3 });
      expect(groups.map(({ catalog, hits, total }) => [catalog.name, hits.length, total])).toEqual([
        ['util', 2, 4],
        ['pipe', 1, 4],
        ['rule', 0, 1]
      ]);
    });

    it('should give the least weight to the body of an entry', async () => {
      const index = createCatalogIndex([
        testCatalog('guide', [
          { key: 'a', description: '', body: 'date date date' },
          { key: 'b', description: 'A date.' }
        ])
      ]);
      const [{ hits }] = await searchAll(index, 'date');
      expect(hits.map((hit) => [hit.entry.id, hit.score])).toEqual([
        ['guide/b', 3],
        ['guide/a', 1]
      ]);
    });

    it('should show and count only the best part of a document', async () => {
      const index = createCatalogIndex([
        testCatalog('guide', [
          { key: 'a', description: 'About dates.', partOf: 'guide/a' },
          { key: 'a#date', description: 'About dates.', partOf: 'guide/a' },
          { key: 'b#x', description: 'Date.', partOf: 'guide/b' },
          { key: 'c', description: 'Date.' },
          { key: 'd', description: 'Date.' }
        ])
      ]);
      const [{ hits, total }] = await searchAll(index, 'date', { limitPerCatalog: 10 });
      expect(hits.map((hit) => hit.entry.id)).toEqual(['guide/a#date', 'guide/b#x', 'guide/c', 'guide/d']);
      expect(total).toBe(4);
    });

    it('should read a catalog once, and again after it failed', async () => {
      const load = vi.fn<DbxCatalog['load']>().mockRejectedValueOnce(new Error('no disk')).mockResolvedValue([]);
      const index = createCatalogIndex([testCatalog('model', [], { load })]);
      await expect(searchAll(index, 'x')).rejects.toThrow('no disk');
      await searchAll(index, 'x');
      await searchAll(index, 'y');
      expect(load).toHaveBeenCalledTimes(2);
    });
  });

  describe('find()', () => {
    const catalog = testCatalog('util', [
      { key: 'is-date', name: 'isDate', description: '', origin: 'a' },
      { key: 'is-date', name: 'isDate', description: '', origin: 'b' },
      { key: 'IS-DATE', name: 'other', description: '', aliases: ['alias'] }
    ]);
    const index = createCatalogIndex([catalog]);

    it.each([
      ['is-date', ['a', 'b']],
      ['Is-Date', ['a', 'b', undefined]],
      ['ISDATE', ['a', 'b']],
      ['Alias', [undefined]],
      ['nothing', []]
    ])('should find %s', async (key, origins) => {
      expect((await index.find(catalog, key)).map((entry) => entry.origin)).toEqual(origins);
    });
  });
});
