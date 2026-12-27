import { describe, expect, it } from 'vitest';
import { catalogEntryId, catalogOutcome } from './catalog-entry.js';

describe('catalogOutcome()', () => {
  it('should drop repeated ids and keep the order', () => {
    const a = catalogEntryId('util', 'a');
    const b = catalogEntryId('util', 'b');
    expect(catalogOutcome([b, a, b], 'query')).toEqual({ served: [b, a] });
  });

  it('should be a miss when nothing was served', () => {
    expect(catalogOutcome([], ' muted text ')).toEqual({ missed: 'muted text' });
  });

  it('should put a missed query with line breaks on one line', () => {
    expect(catalogOutcome([], 'display: flex;\n\n  gap:\t8px;\n')).toEqual({ missed: 'display: flex; gap: 8px;' });
  });

  it('should cut a missed query at 120 characters', () => {
    expect(catalogOutcome([], 'x'.repeat(500))).toEqual({ missed: 'x'.repeat(120) });
  });

  it('should have no outcome when nothing was served and nothing was asked for', () => {
    expect(catalogOutcome([], undefined)).toBeUndefined();
    expect(catalogOutcome([], '  ')).toBeUndefined();
  });
});
