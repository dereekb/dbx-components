import { describe, expect, it } from 'vitest';
import { type NoteTree, type NoteTreeNote, type NoteTreePeriod, noteTreeConverter, noteTreeNoteConverter, noteTreePeriodConverter } from './notetree';

const createdAt = new Date('2026-01-02T03:04:05.000Z');
const updatedAt = new Date('2026-01-03T03:04:05.000Z');
const eventDate = new Date('2026-02-01T00:00:00.000Z');

describe('noteTreeConverter', () => {
  it('should round-trip every field', () => {
    const model: NoteTree = { o: 'gb/abc', gk: 'pr/user', cat: createdAt };
    const result = noteTreeConverter.mapFunctions.from(noteTreeConverter.mapFunctions.to(model));

    expect(result.o).toBe('gb/abc');
    expect(result.gk).toBe('pr/user');
    expect(result.cat).toBeSameSecondAs(createdAt);
  });

  it('should map a missing group key to null', () => {
    const data = noteTreeConverter.mapFunctions.to({ o: 'gb/abc', cat: createdAt });
    expect(data.gk).toBeNull();
  });
});

describe('noteTreePeriodConverter', () => {
  it('should round-trip every field', () => {
    const model: NoteTreePeriod = { o: 'gb/abc', gk: 'pr/user', p: '2026-01', k: ['gb/abc/gbe', 'gb/abc/x'], g: { m: '0:a,1:b', c: '0:a.3' } };
    const result = noteTreePeriodConverter.mapFunctions.from(noteTreePeriodConverter.mapFunctions.to(model));

    expect(result.o).toBe('gb/abc');
    expect(result.gk).toBe('pr/user');
    expect(result.p).toBe('2026-01');
    expect(result.k).toEqual(['gb/abc/gbe', 'gb/abc/x']);
    expect(result.g).toEqual({ m: '0:a,1:b', c: '0:a.3' });
  });

  it('should keep the prefix table order', () => {
    const model: NoteTreePeriod = { o: 'gb/abc', p: '2026-01', k: ['z/1/b', 'a/1/b'], g: {} };
    const result = noteTreePeriodConverter.mapFunctions.from(noteTreePeriodConverter.mapFunctions.to(model));
    expect(result.k).toEqual(['z/1/b', 'a/1/b']);
  });

  it('should drop empty packed strings', () => {
    const data = noteTreePeriodConverter.mapFunctions.to({ o: 'gb/abc', p: '2026-01', k: [], g: { m: '', c: '0:a' } });
    expect(data.g).toEqual({ c: '0:a' });
  });
});

describe('noteTreeNoteConverter', () => {
  it('should round-trip every field', () => {
    const model: NoteTreeNote = { m: 'gb/abc/gbe/u1', t: 'c', p: '2026-01', o: 'gb/abc', gk: 'pr/user', b: 'hello', d: eventDate, cat: createdAt, cby: 'u1', uat: updatedAt, uby: 'u2' };
    const result = noteTreeNoteConverter.mapFunctions.from(noteTreeNoteConverter.mapFunctions.to(model));

    expect(result.m).toBe('gb/abc/gbe/u1');
    expect(result.t).toBe('c');
    expect(result.p).toBe('2026-01');
    expect(result.o).toBe('gb/abc');
    expect(result.gk).toBe('pr/user');
    expect(result.b).toBe('hello');
    expect(result.d).toBeSameSecondAs(eventDate);
    expect(result.cat).toBeSameSecondAs(createdAt);
    expect(result.cby).toBe('u1');
    expect(result.uat).toBeSameSecondAs(updatedAt);
    expect(result.uby).toBe('u2');
  });

  it('should read a missing event date as absent', () => {
    const data = noteTreeNoteConverter.mapFunctions.to({ m: 'gb/abc/gbe/u1', t: 'c', p: '2026-01', o: 'gb/abc', b: 'hello', cat: createdAt, cby: 'u1', uat: createdAt, uby: 'u1' });
    const result = noteTreeNoteConverter.mapFunctions.from(data);
    expect(result.d).toBeUndefined();
    expect(result.gk).toBeUndefined();
  });
});
