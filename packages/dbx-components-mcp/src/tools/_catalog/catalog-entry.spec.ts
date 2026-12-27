import { describe, expect, it } from 'vitest';
import { catalogEntryId, catalogOutcome, formatCatalogOutcome, type CatalogEntryId } from './catalog-entry.js';

function utilIds(count: number): readonly CatalogEntryId[] {
  return Array.from({ length: count }, (_, i) => catalogEntryId('util', `entry-${i}`));
}

describe('catalogOutcome()', () => {
  it('should drop repeated ids and keep the order', () => {
    const a = catalogEntryId('util', 'a');
    const b = catalogEntryId('util', 'b');
    expect(catalogOutcome([b, a, b], 'query')).toEqual({ served: [b, a] });
  });

  it('should be a miss when nothing was served', () => {
    expect(catalogOutcome([], ' muted text ')).toEqual({ missed: 'muted text' });
  });

  it('should have no outcome when nothing was served and nothing was asked for', () => {
    expect(catalogOutcome([], undefined)).toBeUndefined();
    expect(catalogOutcome([], '  ')).toBeUndefined();
  });
});

describe('formatCatalogOutcome()', () => {
  it('should render the agreed served line', () => {
    const line = formatCatalogOutcome({ served: [catalogEntryId('css-token', '--dbx-primary-color'), catalogEntryId('css-utility', 'dbx-flex-fill-0')] });
    expect(line).toBe('served: css-token/--dbx-primary-color, css-utility/dbx-flex-fill-0');
  });

  it('should list 50 ids without a count', () => {
    const line = formatCatalogOutcome({ served: utilIds(50) });
    expect(line.split(', ')).toHaveLength(50);
    expect(line.endsWith('util/entry-49')).toBe(true);
  });

  it('should count the ids after the first 50', () => {
    const line = formatCatalogOutcome({ served: utilIds(51) });
    expect(line.split(', ')).toHaveLength(51);
    expect(line.endsWith('util/entry-49, +1')).toBe(true);
  });

  it('should put a missed query with line breaks on one line', () => {
    expect(formatCatalogOutcome({ missed: 'display: flex;\n\n  gap:\t8px;\n' })).toBe('missed: display: flex; gap: 8px;');
  });

  it('should cut a missed query at 120 characters', () => {
    expect(formatCatalogOutcome({ missed: 'x'.repeat(500) })).toBe(`missed: ${'x'.repeat(120)}`);
  });
});
