import { describe, expect, it } from 'vitest';
import { yearWeekCodeFactory } from '@dereekb/date';
import { applyNoteTreePeriodSubjectCountChange, decodeNoteTreePackedSubjects, encodeNoteTreePackedSubjects, expandNoteTreePeriod, noteTreePeriodCodeFactory, noteTreePeriodCodesForDates, noteTreePeriodSubjectsForType, noteTreeSubjectKeyParts, noteTreeSubjectNoteCount } from './notetree.period';

describe('noteTreePeriodCodeFactory()', () => {
  describe('month', () => {
    const instant = new Date('2026-12-01T03:30:00Z');

    it('should use UTC by default', () => {
      expect(noteTreePeriodCodeFactory({ unit: 'month' })(instant)).toBe('2026-12');
    });

    it('should use the configured timezone at a month boundary', () => {
      expect(noteTreePeriodCodeFactory({ unit: 'month', timezone: 'America/Chicago' })(instant)).toBe('2026-11');
      expect(noteTreePeriodCodeFactory({ unit: 'month', timezone: 'Asia/Tokyo' })(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12');
    });

    it('should zero-pad the month', () => {
      expect(noteTreePeriodCodeFactory({ unit: 'month' })(new Date('2026-01-15T12:00:00Z'))).toBe('2026-01');
    });
  });

  describe('week', () => {
    it('should return the year-week code as a string', () => {
      const date = new Date('2026-06-15T12:00:00Z');
      const expected = String(yearWeekCodeFactory({ timezone: 'UTC' })(date));
      const result = noteTreePeriodCodeFactory({ unit: 'week' })(date);
      expect(result).toBe(expected);
      expect(result).toMatch(/^2026\d{2}$/);
    });

    it('should use the configured timezone', () => {
      const date = new Date('2026-06-15T12:00:00Z');
      expect(noteTreePeriodCodeFactory({ unit: 'week', timezone: 'America/Chicago' })(date)).toBe(String(yearWeekCodeFactory({ timezone: 'America/Chicago' })(date)));
    });
  });
});

describe('noteTreePeriodCodesForDates()', () => {
  it('should return the unique codes in first-seen order', () => {
    const dates = [new Date('2026-03-02T00:00:00Z'), new Date('2026-01-10T00:00:00Z'), new Date('2026-03-20T00:00:00Z')];
    expect(noteTreePeriodCodesForDates({ unit: 'month' }, dates)).toEqual(['2026-03', '2026-01']);
  });
});

describe('noteTreeSubjectKeyParts()', () => {
  it('should split the prefix and id', () => {
    expect(noteTreeSubjectKeyParts('gb/abc/gbe/xyz')).toEqual({ prefix: 'gb/abc/gbe', id: 'xyz' });
    expect(noteTreeSubjectKeyParts('pr/abc')).toEqual({ prefix: 'pr', id: 'abc' });
  });

  it('should throw on an invalid key', () => {
    expect(() => noteTreeSubjectKeyParts('gb/abc/gbe')).toThrow();
    expect(() => noteTreeSubjectKeyParts('gb/abc/gbe/x.y')).toThrow();
    expect(() => noteTreeSubjectKeyParts('abc')).toThrow();
  });
});

describe('packed subjects codec', () => {
  it('should round trip and omit a count of 1', () => {
    const entries = [
      { prefixIndex: 0, id: 'a', count: 1 },
      { prefixIndex: 1, id: 'b', count: 3 },
      { prefixIndex: 10, id: 'c_d', count: 12 }
    ];
    const packed = encodeNoteTreePackedSubjects(entries);
    expect(packed).toBe('0:a,1:b.3,10:c_d.12');
    expect(decodeNoteTreePackedSubjects(packed)).toEqual(entries);
  });

  it('should skip malformed entries', () => {
    expect(decodeNoteTreePackedSubjects('0:a,x:b,:c,1:,2:d.x,3:e.0,4:f.2,garbage,5:g:h')).toEqual([
      { prefixIndex: 0, id: 'a', count: 1 },
      { prefixIndex: 4, id: 'f', count: 2 }
    ]);
  });

  it('should decode nothing from an empty value', () => {
    expect(decodeNoteTreePackedSubjects('')).toEqual([]);
    expect(decodeNoteTreePackedSubjects(undefined)).toEqual([]);
  });

  it('should encode no entries as an empty string', () => {
    expect(encodeNoteTreePackedSubjects([])).toBe('');
  });
});

describe('applyNoteTreePeriodSubjectCountChange()', () => {
  it('should create the index for a new period', () => {
    const result = applyNoteTreePeriodSubjectCountChange({ period: undefined, type: 'm', subjectKey: 'gb/abc/gbe/u1', change: 1 });
    expect(result.k).toEqual(['gb/abc/gbe']);
    expect(result.g).toEqual({ m: '0:u1' });
    expect(result.count).toBe(1);
    expect(result.packedLength).toBe('gb/abc/gbe'.length + 'm'.length + '0:u1'.length);
  });

  it('should append new subjects at the end and rewrite counts in place', () => {
    let period = applyNoteTreePeriodSubjectCountChange({ period: undefined, type: 'c', subjectKey: 'gb/abc/gbe/u1', change: 1 });
    period = applyNoteTreePeriodSubjectCountChange({ period, type: 'c', subjectKey: 'gb/abc/gbe/u2', change: 1 });
    period = applyNoteTreePeriodSubjectCountChange({ period, type: 'c', subjectKey: 'gb/abc/gbe/u1', change: 2 });
    expect(period.g).toEqual({ c: '0:u1.3,0:u2' });
    expect(period.count).toBe(3);
  });

  it('should keep k append-only so stored indexes stay stable', () => {
    let period = applyNoteTreePeriodSubjectCountChange({ period: undefined, type: 'm', subjectKey: 'gb/abc/gbe/u1', change: 1 });
    period = applyNoteTreePeriodSubjectCountChange({ period, type: 'm', subjectKey: 'gb/abc/x/y', change: 1 });
    period = applyNoteTreePeriodSubjectCountChange({ period, type: 'm', subjectKey: 'gb/abc/gbe/u1', change: -1 });
    expect(period.k).toEqual(['gb/abc/gbe', 'gb/abc/x']);
    expect(period.g).toEqual({ m: '1:y' });

    period = applyNoteTreePeriodSubjectCountChange({ period, type: 'm', subjectKey: 'gb/abc/a/b', change: 1 });
    expect(period.k).toEqual(['gb/abc/gbe', 'gb/abc/x', 'gb/abc/a']);
    expect(period.g).toEqual({ m: '1:y,2:b' });
  });

  it('should decrement, then remove an entry and drop an emptied type', () => {
    let period = applyNoteTreePeriodSubjectCountChange({ period: { k: [], g: { c: '' } }, type: 'c', subjectKey: 'gb/abc/gbe/u1', change: 2 });
    period = applyNoteTreePeriodSubjectCountChange({ period: { ...period, g: { ...period.g, m: '0:u9' } }, type: 'c', subjectKey: 'gb/abc/gbe/u1', change: -1 });
    expect(period.g).toEqual({ c: '0:u1', m: '0:u9' });
    expect(period.count).toBe(1);

    period = applyNoteTreePeriodSubjectCountChange({ period, type: 'c', subjectKey: 'gb/abc/gbe/u1', change: -1 });
    expect(period.g).toEqual({ m: '0:u9' });
    expect(period.count).toBe(0);
  });

  it('should not add a prefix for a decrement of a missing subject', () => {
    const period = applyNoteTreePeriodSubjectCountChange({ period: { k: ['gb/abc/gbe'], g: { m: '0:u1' } }, type: 'm', subjectKey: 'gb/abc/x/u1', change: -1 });
    expect(period.k).toEqual(['gb/abc/gbe']);
    expect(period.g).toEqual({ m: '0:u1' });
    expect(period.count).toBe(0);
  });
});

describe('expandNoteTreePeriod()', () => {
  const period = { p: '2026-01', k: ['gb/abc/gbe', 'gb/abc/x'], g: { m: '0:u1,1:y,7:bad', c: '0:u1.3' } };

  it('should expand every type and skip out-of-range prefixes', () => {
    const expansion = expandNoteTreePeriod(period);
    expect(expansion.periodCode).toBe('2026-01');
    expect(Array.from(expansion.types.keys())).toEqual(['m', 'c']);
    expect(Array.from(expansion.types.get('m')?.values() ?? [])).toEqual([
      { subjectKey: 'gb/abc/gbe/u1', count: 1 },
      { subjectKey: 'gb/abc/x/y', count: 1 }
    ]);
    expect(expansion.types.get('c')?.get('gb/abc/gbe/u1')?.count).toBe(3);
  });

  it('should decode one type only', () => {
    const subjects = noteTreePeriodSubjectsForType(period, 'c');
    expect(subjects.size).toBe(1);
    expect(noteTreePeriodSubjectsForType(period, 'z').size).toBe(0);
  });

  it('should count a subject across multiple periods', () => {
    const other = expandNoteTreePeriod({ p: '2026-02', k: ['gb/abc/gbe'], g: { c: '0:u1.2' } });
    const expansions = [expandNoteTreePeriod(period), other];
    expect(noteTreeSubjectNoteCount(expansions, 'gb/abc/gbe/u1')).toBe(6);
    expect(noteTreeSubjectNoteCount(expansions, 'gb/abc/gbe/u1', 'c')).toBe(5);
    expect(noteTreeSubjectNoteCount(expansions[0], 'gb/abc/gbe/u1', 'm')).toBe(1);
    expect(noteTreeSubjectNoteCount(expansions, 'gb/abc/gbe/none')).toBe(0);
  });
});
