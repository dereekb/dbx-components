import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { transpileModule, ScriptTarget, ModuleKind } from 'typescript';
import { describe, expect, it } from 'vitest';
import { makeDbxEditorTabId, readDbxEditorTabAsk, readDbxEditorTabMessage, readDbxEditorTabRequest } from './tab';

describe('makeDbxEditorTabId()', () => {
  it('should make six characters that differ each time', () => {
    const ids = Array.from({ length: 200 }, () => makeDbxEditorTabId());

    expect(ids.every((x) => /^[0-9a-v]{6}$/.test(x))).toBe(true);
    expect(new Set(ids).size).toBe(200);
  });
});

describe('readDbxEditorTabRequest()', () => {
  it.each([[{ type: 'read' }], [{ type: 'read', document: 'd1' }], [{ type: 'select', addresses: [] }], [{ type: 'select', addresses: ['a', 'b'], document: 'd1' }], [{ type: 'show' }], [{ type: 'show', proposal: 'p1' }]])('should read %j', (input) => {
    expect(readDbxEditorTabRequest(input)).toEqual(input);
  });

  it.each([[undefined], [null], [1], ['read'], [{}], [{ type: 'edit' }], [{ type: 'read', document: 1 }], [{ type: 'select' }], [{ type: 'select', addresses: 'a' }], [{ type: 'select', addresses: [1] }], [{ type: 'select', addresses: [''] }], [{ type: 'show', proposal: 1 }]])('should not read %j', (input) => {
    expect(readDbxEditorTabRequest(input)).toBeUndefined();
  });

  it('should leave out what it does not know', () => {
    expect(readDbxEditorTabRequest({ type: 'read', edits: [1] })).toEqual({ type: 'read' });
  });
});

describe('readDbxEditorTabAsk()', () => {
  it('should read the page with the request', () => {
    expect(readDbxEditorTabAsk({ request: { type: 'read' }, tab: 'a' })).toEqual({ request: { type: 'read' }, tab: 'a' });
  });

  it.each([[undefined], [{ type: 'read' }], [{ request: { type: 'read' }, tab: 1 }]])('should not read %j', (input) => {
    expect(readDbxEditorTabAsk(input)).toBeUndefined();
  });
});

describe('readDbxEditorTabMessage()', () => {
  const report = { tab: 'a', title: 'A', at: '2026-01-01T10:00:00.000Z', isVisible: true, editors: [] };

  it.each([[{ type: 'hello', tab: 'a', title: 'A' }], [{ type: 'bye', tab: 'a', isOff: true }], [{ type: 'answer', tab: 'a', question: 'q', answer: { ok: true, report } }], [{ type: 'answer', tab: 'a', question: 'q', answer: { ok: false, refusal: { code: 'X', message: 'No.' } } }]])('should read %j', (input) => {
    expect(readDbxEditorTabMessage(input)).toEqual(input);
  });

  it.each([[undefined], [1], [{}], [{ type: 'hello' }], [{ type: 'x', tab: 'a' }], [{ type: 'answer', tab: 'a' }], [{ type: 'answer', tab: 'a', question: 'q' }], [{ type: 'answer', tab: 'a', question: 'q', answer: { ok: true } }], [{ type: 'answer', tab: 'a', question: 'q', answer: { ok: false } }]])(
    'should not read %j',
    (input) => {
      expect(readDbxEditorTabMessage(input)).toBeUndefined();
    }
  );
});

describe('the entry', () => {
  it('should import nothing at runtime, so that a host, a CLI and a page can all load it', () => {
    const files = readdirSync(import.meta.dirname).filter((x) => x.endsWith('.ts') && !x.endsWith('.spec.ts'));

    const imports = files.flatMap((x) => {
      const { outputText } = transpileModule(readFileSync(join(import.meta.dirname, x), 'utf8'), { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ESNext, removeComments: true } });
      return Array.from(outputText.matchAll(/(?:from|import|require)\s*\(?\s*['"]([^'"]+)['"]/g), (y) => y[1]);
    });

    expect(files.length).toBeGreaterThan(2);
    expect(imports.filter((x) => !x.startsWith('./'))).toEqual([]);
  });
});
