import { describe, expect, it } from 'vitest';
import { ColorSmellCode } from '../../dbx-color-smell-check/index.js';
import { UI_SMELLS, UiSmellCode } from '../../ui-smell-check/index.js';
import { findRule, searchRules } from './find.js';
import { RULE_CATALOG } from './index.js';

describe('findRule', () => {
  it.each(['FOLDER_NOT_FOUND', 'folder_not_found', 'folder-not-found', ' FOLDER_NOT_FOUND '])('should find a rule by %j', (code) => {
    expect(findRule(code)?.code).toBe('FOLDER_NOT_FOUND');
  });

  it.each(['hardcoded-radius', 'HARDCODED_RADIUS', 'hardcoded_radius'])('should find a smell by %j', (code) => {
    expect(findRule(code)).toMatchObject({ code: 'hardcoded-radius', source: 'dbx_ui_smell_check', severity: 'warning' });
  });

  it('should return undefined for an unknown code', () => {
    expect(findRule('zzz-nothing')).toBeUndefined();
  });

  it('should have one rule for each code', () => {
    // A second rule whose code differs only in case, `-` or `_` could not be found.
    expect(RULE_CATALOG.filter((entry) => findRule(entry.code) !== entry)).toEqual([]);
  });
});

describe('searchRules', () => {
  it.each(['radius', 'hardcoded-corner-radius', 'HARDCODED_RADIUS_VALUE'])('should suggest a smell for %j', (query) => {
    expect(searchRules(query).map(({ code }) => code)).toContain('hardcoded-radius');
  });
});

describe('smell ids in the catalog', () => {
  it('should have a rule for each UI smell', () => {
    expect(UI_SMELLS.map(({ id }) => id).filter((id) => findRule(id)?.source !== 'dbx_ui_smell_check')).toEqual([]);
  });

  it('should have a detector for each UI smell code', () => {
    const ids: ReadonlySet<string> = new Set(UI_SMELLS.map(({ id }) => id));
    expect(Object.values(UiSmellCode).filter((code) => !ids.has(code))).toEqual([]);
  });

  it('should have a rule for each color smell', () => {
    expect(Object.values(ColorSmellCode).filter((code) => findRule(code)?.source !== 'dbx_color_smell_check')).toEqual([]);
  });
});
