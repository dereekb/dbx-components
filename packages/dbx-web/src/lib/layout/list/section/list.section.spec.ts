import { describe, expect, it } from 'vitest';
import { Component } from '@angular/core';
import { dbxListSectionsFactory, type DbxListSectionContentContext } from './list.section';
import { DbxListSectionExpansionState } from './list.section.expansion';
import { DbxListSectionItemComponent, dbxListSectionViewValueListConfig } from './list.section.view.component';

@Component({ template: '' })
class TestSectionContentComponent {}

interface TestValue {
  readonly name: string;
  readonly tags?: string[];
}

describe('dbxListSectionsFactory()', () => {
  function makeFactory(otherSectionKey?: string) {
    return dbxListSectionsFactory<TestValue, string>({
      sectionKeysForValue: (x) => x.tags,
      otherSectionKey,
      sectionInfoForKey: (key, values) => ({ title: key, detail: `${values.length}` }),
      contentConfigForSection: () => ({ componentClass: TestSectionContentComponent }),
      sortSections: (a, b) => a.key.localeCompare(b.key)
    });
  }

  it('should group values into sorted sections', () => {
    const factory = makeFactory();
    const sections = factory([
      { name: 'a', tags: ['b'] },
      { name: 'b', tags: ['a'] },
      { name: 'c', tags: ['a', 'b'] }
    ]);

    expect(sections.map((x) => x.id)).toEqual(['a', 'b']);
    expect(sections[0].detail).toBe('2');
    expect(sections[1].detail).toBe('2');
  });

  it('should leave out values with no key when no other section key is set', () => {
    const factory = makeFactory();
    const sections = factory([{ name: 'a' }, { name: 'b', tags: ['x'] }]);
    expect(sections.map((x) => x.id)).toEqual(['x']);
  });

  it('should put values with no key in the other section', () => {
    const factory = makeFactory('other');
    const sections = factory([{ name: 'a' }, { name: 'b', tags: ['x'] }]);
    expect(sections.map((x) => x.id)).toEqual(['other', 'x']);
  });

  it('should keep the same content config across updates and update the values in place', () => {
    const factory = makeFactory();
    const first = factory([{ name: 'a', tags: ['x'] }]);
    const second = factory([
      { name: 'a', tags: ['x'] },
      { name: 'b', tags: ['x'] }
    ]);

    expect(second[0].contentConfig).toBe(first[0].contentConfig);

    const context = second[0].contentConfig.data as DbxListSectionContentContext<TestValue, string>;
    expect(context.key).toBe('x');
    expect(context.valuesSignal().map((x) => x.name)).toEqual(['a', 'b']);
  });
});

describe('DbxListSectionExpansionState', () => {
  it('should expand sections that start expanded only the first time they are registered', () => {
    const state = new DbxListSectionExpansionState();
    state.registerSection({ id: 'a', expanded: true });
    expect(state.isExpanded('a')).toBe(true);

    state.toggle('a');
    state.registerSection({ id: 'a', expanded: true });
    expect(state.isExpanded('a')).toBe(false);
  });

  it('should allow multiple open sections by default', () => {
    const state = new DbxListSectionExpansionState();
    state.setExpanded('a', true);
    state.setExpanded('b', true);
    expect(state.isExpanded('a')).toBe(true);
    expect(state.isExpanded('b')).toBe(true);
  });

  it('should only allow one open section in single mode', () => {
    const state = new DbxListSectionExpansionState();
    state.setMulti(false);
    state.registerSection({ id: 'a', expanded: true });
    state.registerSection({ id: 'b', expanded: true });
    expect(state.isExpanded('a')).toBe(true);
    expect(state.isExpanded('b')).toBe(false);

    state.setExpanded('b', true);
    expect(state.isExpanded('a')).toBe(false);
    expect(state.isExpanded('b')).toBe(true);
  });

  it('should keep only the first open section when switching to single mode', () => {
    const state = new DbxListSectionExpansionState();
    state.setExpanded('a', true);
    state.setExpanded('b', true);
    state.setMulti(false);
    expect(state.isExpanded('a')).toBe(true);
    expect(state.isExpanded('b')).toBe(false);
  });
});

describe('dbxListSectionViewValueListConfig()', () => {
  it('should pass the appearance and multi values through', () => {
    const config = dbxListSectionViewValueListConfig({ multi: false, appearance: 'outlined' });
    expect(config.appearance).toBe('outlined');
    expect(config.multi).toBe(false);
    expect(config.componentClass).toBe(DbxListSectionItemComponent);
  });

  it('should leave the appearance unset by default', () => {
    const config = dbxListSectionViewValueListConfig({});
    expect(config.appearance).toBeUndefined();
    expect(config.multi).toBeUndefined();
  });
});
