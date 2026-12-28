import { describe, expect, it } from 'vitest';
import { extractCssUtilityEntries, type CompiledCssRule } from './css-utilities-extract.js';

describe('extractCssUtilityEntries', () => {
  it('extracts a single annotated utility class', () => {
    const source = ['@mixin core() {', '  /// @dbx-utility flex-fill-0', '  /// @intent fill remaining flex space and allow children to truncate', '  /// @role flex', '  /// @see-also dbx-flex-fill, dbx-text-truncate', '  .dbx-flex-fill-0 {', '    flex: 1;', '    min-width: 0;', '  }', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'flex.scss', source });
    expect(result.warnings).toEqual([]);
    expect(result.entries.length).toBe(1);
    const entry = result.entries[0];
    expect(entry.slug).toBe('flex-fill-0');
    expect(entry.selector).toBe('.dbx-flex-fill-0');
    expect(entry.role).toBe('flex');
    expect(entry.intent).toBe('fill remaining flex space and allow children to truncate');
    expect(entry.seeAlso).toEqual(['dbx-flex-fill', 'dbx-text-truncate']);
    expect(entry.declarations).toEqual([
      { property: 'flex', value: '1' },
      { property: 'min-width', value: '0' }
    ]);
  });

  it('skips unannotated rules (curation gate)', () => {
    const source = ['@mixin core() {', '  .dbx-pdf-merge-entry-row {', '    display: flex;', '    align-items: center;', '    gap: 8px;', '  }', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'pdf.scss', source });
    expect(result.entries).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('picks the .dbx-* canonical selector from a comma list', () => {
    const source = ['@mixin core() {', '  /// @dbx-utility text-center', '  /// @intent horizontally centered text', '  /// @role text', '  .text-center,', '  .dbx-text-center {', '    text-align: center;', '  }', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'text.scss', source });
    expect(result.warnings).toEqual([]);
    expect(result.entries.length).toBe(1);
    expect(result.entries[0].selector).toBe('.dbx-text-center');
    expect(result.entries[0].slug).toBe('text-center');
  });

  it('warns on unknown roles', () => {
    const source = ['/// @dbx-utility nope', '/// @role bogus', '.dbx-nope { display: block; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries.length).toBe(1);
    expect(result.entries[0].role).toBeUndefined();
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0]).toMatchObject({ kind: 'unknown-role', role: 'bogus' });
  });

  it('skips nested rules when collecting declarations', () => {
    const source = ['/// @dbx-utility outer', '.dbx-outer {', '  display: block;', '  .dbx-inner {', '    color: red;', '  }', '  padding: 8px;', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries.length).toBe(1);
    expect(result.entries[0].declarations).toEqual([
      { property: 'display', value: 'block' },
      { property: 'padding', value: '8px' }
    ]);
  });

  it('parses @parent into the entry', () => {
    const source = ['/// @dbx-utility list-two-line-item-icon', '/// @parent dbx-list-two-line-item', '/// @intent leading-icon slot', '/// @role layout', '.dbx-list-two-line-item-icon { padding: 0 16px; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'list.scss', source });
    expect(result.warnings).toEqual([]);
    expect(result.entries.length).toBe(1);
    expect(result.entries[0].parent).toBe('dbx-list-two-line-item');
  });

  it('strips a leading dot from @parent', () => {
    const source = ['/// @dbx-utility child', '/// @parent .dbx-parent', '.dbx-child { color: red; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries[0].parent).toBe('dbx-parent');
  });

  it('omits parent when no @parent annotation is present', () => {
    const source = ['/// @dbx-utility solo', '.dbx-solo { display: block; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries[0].parent).toBeUndefined();
  });

  it('captures a compound descendant selector with the first class as the host', () => {
    const source = ['/// @dbx-utility list-no-item-padding', '/// @intent zero inner padding on every nav-list row', '/// @role spacing', '.dbx-list-no-item-padding .dbx-list > .dbx-list-content .mat-mdc-list-item-content {', '  padding: 0;', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'list.scss', source });
    expect(result.warnings).toEqual([]);
    expect(result.entries.length).toBe(1);
    const entry = result.entries[0];
    expect(entry.selector).toBe('.dbx-list-no-item-padding');
    expect(entry.slug).toBe('list-no-item-padding');
    expect(entry.selectorContext).toBe('.dbx-list-no-item-padding .dbx-list > .dbx-list-content .mat-mdc-list-item-content');
    expect(entry.declarations).toEqual([{ property: 'padding', value: '0' }]);
  });

  it('omits selectorContext for flat single-class selectors', () => {
    const source = ['/// @dbx-utility solo', '.dbx-solo { display: block; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries[0].selectorContext).toBeUndefined();
  });

  it('parses @component and @scope into the entry', () => {
    const source = ['/// @dbx-utility icon-tile', '/// @intent rounded padded icon container', '/// @role layout', '/// @component DbxIconTileComponent', '/// @scope component-class', '.dbx-icon-tile { padding: 8px; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'text.scss', source });
    expect(result.warnings).toEqual([]);
    expect(result.entries.length).toBe(1);
    const entry = result.entries[0];
    expect(entry.component).toBe('DbxIconTileComponent');
    expect(entry.scope).toBe('component-class');
  });

  it('omits component and scope when the annotations are absent', () => {
    const source = ['/// @dbx-utility solo', '.dbx-solo { display: block; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries[0].component).toBeUndefined();
    expect(result.entries[0].scope).toBeUndefined();
  });

  it('warns on unknown @scope values without dropping the entry', () => {
    const source = ['/// @dbx-utility weird', '/// @scope wonky', '.dbx-weird { display: block; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries.length).toBe(1);
    expect(result.entries[0].scope).toBeUndefined();
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0]).toMatchObject({ kind: 'unknown-scope', scope: 'wonky' });
  });

  it('captures tokensSet from --custom-property declarations', () => {
    const source = [
      '/// @dbx-utility step-block-badge',
      '.dbx-step-block-badge {',
      '  --dbx-icon-tile-padding: 0;',
      '  --dbx-icon-tile-border-radius: 50%;',
      '  --dbx-icon-tile-padding: 0;', // duplicate — should dedupe
      '}',
      ''
    ].join('\n');
    const result = extractCssUtilityEntries({ file: 'text.scss', source });
    const entry = result.entries[0];
    expect(entry.tokensSet).toEqual(['--dbx-icon-tile-border-radius', '--dbx-icon-tile-padding']);
  });

  it('captures tokensRead from var() references in declaration values', () => {
    const source = ['/// @dbx-utility icon-tile', '.dbx-icon-tile {', '  border-radius: var(--dbx-icon-tile-border-radius, 12px);', '  padding: var(--dbx-icon-tile-padding, 8px);', '  width: var(--dbx-icon-tile-width);', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'text.scss', source });
    const entry = result.entries[0];
    expect(entry.tokensRead).toEqual(['--dbx-icon-tile-border-radius', '--dbx-icon-tile-padding', '--dbx-icon-tile-width']);
  });

  it('captures tokensRead from var() references inside nested rules', () => {
    const source = ['/// @dbx-utility icon-tile', '.dbx-icon-tile {', '  padding: var(--dbx-icon-tile-padding, 8px);', '  .mat-icon {', '    font-size: var(--dbx-icon-tile-icon-size, 24px);', '  }', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'text.scss', source });
    const entry = result.entries[0];
    expect(entry.tokensRead).toEqual(['--dbx-icon-tile-icon-size', '--dbx-icon-tile-padding']);
  });

  it('captures tokensRead from nested var() fallbacks', () => {
    const source = ['/// @dbx-utility nested', '.dbx-nested {', '  width: var(--outer, var(--inner, 8px));', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'text.scss', source });
    const entry = result.entries[0];
    expect(entry.tokensRead).toEqual(['--inner', '--outer']);
  });

  it('omits tokensRead/tokensSet when the rule references no custom properties', () => {
    const source = ['/// @dbx-utility solo', '.dbx-solo { display: block; padding: 8px; }', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    const entry = result.entries[0];
    expect(entry.tokensRead).toBeUndefined();
    expect(entry.tokensSet).toBeUndefined();
  });

  it('rejects compound hosts (`.foo.bar …`) as unsupported', () => {
    const source = ['/// @dbx-utility nope', '.dbx-foo.dbx-bar .dbx-baz {', '  color: red;', '}', ''].join('\n');
    const result = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(result.entries).toEqual([]);
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0]).toMatchObject({ kind: 'unsupported-selector' });
  });
});

describe('extractCssUtilityEntries — selector lists and elements', () => {
  it('should skip the parts of a list that have no clear host class', () => {
    const source = ['/// @dbx-utility card-accent', '.dbx-card-accent,', 'mat-card.dbx-card-accent {', '  border-left: 4px solid red;', '}', ''].join('\n');
    const { entries, warnings } = extractCssUtilityEntries({ file: 'card.scss', source });
    expect(warnings).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ selector: '.dbx-card-accent', selectorContext: undefined });
  });

  it('should accept a class on an element when no part starts with a class', () => {
    const source = ['/// @dbx-utility mat-card-dbx-color', 'mat-card.dbx-color:where(:not(.a, .b)) {', '  color: red;', '}', ''].join('\n');
    const { entries, warnings } = extractCssUtilityEntries({ file: 'card.scss', source });
    expect(warnings).toEqual([]);
    expect(entries[0]).toMatchObject({ slug: 'mat-card-dbx-color', selector: '.dbx-color', selectorContext: 'mat-card.dbx-color:where(:not(.a, .b))' });
  });

  it.each(['.dbx-foo.dbx-bar', '.dbx-foo:hover', '[dbxFoo]', 'mat-card'])('should reject %s', (selector) => {
    const { entries, warnings } = extractCssUtilityEntries({ file: 'x.scss', source: `/// @dbx-utility nope\n${selector} {\n  color: red;\n}\n` });
    expect(entries).toEqual([]);
    expect(warnings).toMatchObject([{ kind: 'unsupported-selector', selector }]);
  });
});

describe('extractCssUtilityEntries — nested annotations', () => {
  const source = ['/// @dbx-utility outer', '.dbx-outer {', '  display: flex;', '', '  /// @dbx-utility inner', '  /// @role flex', '  .dbx-inner {', '    flex: 1;', '  }', '}', '', '/// @dbx-utility next', '.dbx-next {', '  color: red;', '}', ''].join('\n');

  it('should catalog an annotated rule inside an annotated rule', () => {
    const { entries, warnings } = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(warnings).toEqual([]);
    expect(entries.map(({ slug, line, declarations }) => ({ slug, line, declarations }))).toEqual([
      { slug: 'outer', line: 2, declarations: [{ property: 'display', value: 'flex' }] },
      { slug: 'inner', line: 7, declarations: [{ property: 'flex', value: '1' }] },
      { slug: 'next', line: 13, declarations: [{ property: 'color', value: 'red' }] }
    ]);
  });
});

describe('extractCssUtilityEntries — compiled rules', () => {
  const LOOP_SOURCE = ['@each $i, $padding in $map {', '  /// @dbx-utility pt#{$i}', '  /// @intent top padding', '  /// @see-also p#{$i}, no-padding', '  .dbx-pt#{$i} {', '    padding-top: $padding !important;', '  }', '}', '', '/// @dbx-utility after', '.dbx-after { color: red; }', ''].join('\n');
  const LOOP_RULES: readonly CompiledCssRule[] = [
    { line: 5, selector: '.dbx-pt0', declarations: [{ property: 'padding-top', value: 'var(--dbx-padding-0) !important' }] },
    { line: 5, selector: '.dbx-pt1', declarations: [{ property: 'padding-top', value: 'var(--dbx-padding-1) !important' }] }
  ];

  it('should give one entry per class of a loop', () => {
    const { entries, warnings } = extractCssUtilityEntries({ file: 'style.scss', source: LOOP_SOURCE, compiledRules: LOOP_RULES });
    expect(warnings).toEqual([]);
    expect(entries.map((entry) => entry.slug)).toEqual(['pt0', 'pt1', 'after']);
    expect(entries[1]).toMatchObject({
      selector: '.dbx-pt1',
      line: 5,
      intent: 'top padding',
      seeAlso: ['p1', 'no-padding'],
      declarations: [{ property: 'padding-top', value: 'var(--dbx-padding-1) !important' }],
      tokensRead: ['--dbx-padding-1']
    });
    expect(entries[1].selectorContext).toBeUndefined();
  });

  it('should warn about the selector of a loop without compiled rules', () => {
    const { entries, warnings } = extractCssUtilityEntries({ file: 'style.scss', source: LOOP_SOURCE });
    expect(entries.map((entry) => entry.slug)).toEqual(['after']);
    expect(warnings).toEqual([{ kind: 'unresolved-selector', file: 'style.scss', line: 5, selector: '.dbx-pt#{$i}' }]);
  });

  it('should read the classes of a mixin with a fixed ending', () => {
    const source = ['@mixin define-color($name) {', '  /// @dbx-utility #{$name}-bg', '  .dbx-#{$name}-bg {', '    #{$color-var}: red;', '  }', '}', ''].join('\n');
    const compiledRules: readonly CompiledCssRule[] = ['ok', 'warn'].map((name) => ({ line: 3, selector: `.dbx-${name}-bg`, declarations: [{ property: '--dbx-color-current', value: `var(--dbx-${name}-color)` }] }));
    const { entries } = extractCssUtilityEntries({ file: 'style.scss', source, compiledRules });
    expect(entries.map(({ slug, selector, tokensRead, tokensSet }) => ({ slug, selector, tokensRead, tokensSet }))).toEqual([
      { slug: 'ok-bg', selector: '.dbx-ok-bg', tokensRead: ['--dbx-ok-color'], tokensSet: ['--dbx-color-current'] },
      { slug: 'warn-bg', selector: '.dbx-warn-bg', tokensRead: ['--dbx-warn-color'], tokensSet: ['--dbx-color-current'] }
    ]);
  });

  it('should take the last class of a nested loop, and keep the full selector as its context', () => {
    const source = ['/// @dbx-utility flex-group', '.dbx-flex-group {', '  margin: 0 #{-$gap} 0 0;', '', '  @for $i from 1 through 2 {', '    /// @dbx-utility flex-#{$i}', '    .dbx-flex-#{$i} {', '      flex: $i;', '    }', '  }', '}', ''].join('\n');
    const compiledRules: readonly CompiledCssRule[] = [
      { line: 2, selector: '.dbx-flex-group', declarations: [{ property: 'margin', value: '0 -8px 0 0' }] },
      { line: 7, selector: '.dbx-flex-group .dbx-flex-1', declarations: [{ property: 'flex', value: '1' }] },
      { line: 7, selector: '.dbx-flex-group .dbx-flex-2', declarations: [{ property: 'flex', value: '2' }] }
    ];
    const { entries } = extractCssUtilityEntries({ file: 'flex.scss', source, compiledRules });
    expect(entries.map(({ slug, selector, selectorContext, declarations }) => ({ slug, selector, selectorContext, value: declarations[0].value }))).toEqual([
      { slug: 'flex-group', selector: '.dbx-flex-group', selectorContext: undefined, value: '0 -8px 0 0' },
      { slug: 'flex-1', selector: '.dbx-flex-1', selectorContext: '.dbx-flex-group .dbx-flex-1', value: '1' },
      { slug: 'flex-2', selector: '.dbx-flex-2', selectorContext: '.dbx-flex-group .dbx-flex-2', value: '2' }
    ]);
  });

  it('should find the tokens that nested rules read through SCSS variables', () => {
    const source = ['/// @dbx-utility tile', '.dbx-tile {', '  display: flex;', '', '  .mat-icon {', '    width: $icon-size;', '  }', '}', '', '.dbx-tile-other {', '  width: $other;', '}', ''].join('\n');
    const compiledRules: readonly CompiledCssRule[] = [
      { line: 2, selector: '.dbx-tile', declarations: [{ property: 'display', value: 'flex' }] },
      { line: 5, selector: '.dbx-tile .mat-icon', declarations: [{ property: 'width', value: 'var(--dbx-tile-icon-size, 24px)' }] },
      { line: 10, selector: '.dbx-tile-other', declarations: [{ property: 'width', value: 'var(--dbx-other)' }] }
    ];
    const { entries } = extractCssUtilityEntries({ file: 'tile.scss', source, compiledRules });
    expect(entries[0].tokensRead).toEqual(['--dbx-tile-icon-size']);
    expect(entries[0].declarations).toEqual([{ property: 'display', value: 'flex' }]);
  });

  it('should keep the SCSS text of a value when there are no compiled rules', () => {
    const source = ['/// @dbx-utility group', '.dbx-group {', '  display: flex;', '  margin: 0 #{-$gap} 0 0;', '  #{$var}: 1px;', '  color: red;', '}', ''].join('\n');
    const { entries } = extractCssUtilityEntries({ file: 'x.scss', source });
    expect(entries[0].declarations).toEqual([
      { property: 'display', value: 'flex' },
      { property: 'margin', value: '0 #{-$gap} 0 0' },
      { property: 'color', value: 'red' }
    ]);
  });
});
