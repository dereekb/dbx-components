import { describe, expect, it } from 'vitest';
import { editorTabAskConverter, editorTabUserConverter } from './editortab';
import { editorTabAskIdForQuestion } from './editortab.id';

describe('editorTabAskIdForQuestion()', () => {
  it('should cut off the count', () => {
    expect(editorTabAskIdForQuestion('Zb3kP0-2')).toBe('Zb3kP0');
    expect(editorTabAskIdForQuestion('Zb3kP0-12')).toBe('Zb3kP0');
  });

  it('should return nothing for an id that no server made', () => {
    expect(['', '-1', 'Zb3kP0', 'Zb3kP0-', 'Zb3kP0-x', 'etu/someone-1', '../x-1', 'a-b-1'].map((x) => editorTabAskIdForQuestion(x)).filter((x) => x != null)).toEqual([]);
  });
});

describe('editorTabUserConverter', () => {
  it('should keep pages and questions, and leave out what is not set', () => {
    const at = new Date('2026-12-26T12:00:00.123Z');
    const user = { uid: 'u1', p: [{ t: 'aaaaaa', n: 'Weekly menu', e: at }], q: [{ i: 'x-1', r: '{"type":"read"}', at, ms: 8000 }], e: at };
    const stored = editorTabUserConverter.mapFunctions.to(user);

    expect(stored.q).toEqual([{ i: 'x-1', r: '{"type":"read"}', at: at.toISOString(), ms: 8000 }]);
    expect(editorTabUserConverter.mapFunctions.from(stored)).toMatchObject(user);
  });
});

describe('editorTabAskConverter', () => {
  it('should keep an answer as the text it is', () => {
    const ask = { uid: 'u1', a: ['{"type":"answer","tab":"aaaaaa","question":"x-1","answer":{"ok":true}}'], e: new Date('2026-12-26T12:00:00.123Z') };
    const stored = editorTabAskConverter.mapFunctions.to(ask);

    expect(stored.a).toEqual(ask.a); // the server adds an answer without the converter
    expect(editorTabAskConverter.mapFunctions.from(stored)).toMatchObject(ask);
  });
});
