import { describe, expect, it } from 'vitest';
import { type DbxEditorTabChange, type DbxEditorTabEditor, dbxEditorTabRefused, type DbxEditorTabReport } from './tab';
import { dbxEditorTabReplyText } from './tab.text';

function makeEditor(input?: Partial<DbxEditorTabEditor>): DbxEditorTabEditor {
  return { document: 'menu', label: 'Weekly menu', isActive: true, state: 'ready', revision: 4, savedAt: '2026-01-01T09:00:00.000Z', savedBy: 'Ana', saveMode: 'manual', save: 'idle', selection: [], unsaved: [], isDrafting: false, problems: [], proposals: [], ...input };
}

function makeReport(input?: Partial<DbxEditorTabReport>): DbxEditorTabReport {
  return { tab: 'a1b2c3', title: 'Editor', at: '2026-01-01T10:00:00.000Z', usedAt: '2026-01-01T09:59:00.000Z', isVisible: true, editors: [makeEditor()], ...input };
}

const makeChange = (text: string): DbxEditorTabChange => ({ type: 'edit', by: 'person', label: 'Change the text', edits: [{ set: 's1', text }] });

describe('dbxEditorTabReplyText()', () => {
  it('should say that nothing is selected or unsaved', () => {
    expect(dbxEditorTabReplyText({ ok: true, reports: [makeReport()], silent: [] })).toBe(
      ['menu “Weekly menu”: revision 4, saved 2026-01-01T09:00:00.000Z by Ana, saves when somebody says so', '  Selected: nothing', '  Unsaved: nothing', 'Page a1b2c3 “Editor”, on the screen, used 2026-01-01T09:59:00.000Z', 'Made 2026-01-01T10:00:00.000Z'].join('\n')
    );
  });

  it('should list what is selected, unsaved, proposed, refused and waiting', () => {
    const editor = makeEditor({
      save: 'failed',
      error: 'No connection.',
      selection: [
        { address: 's1', kind: 'heading', label: 'Monday' },
        { address: 's1/text', kind: 'text', label: 'Soup', parent: 's1' }
      ],
      unsaved: [makeChange('Stew'), { type: 'accept', by: 'agent', entry: 'e5', edits: [{ remove: 's2' }] }],
      isDrafting: true,
      problems: [{ change: { type: 'revert', by: 'person', entry: 'e2', edits: [] }, reason: 'The section is gone.' }],
      proposals: [
        { id: 'p1', by: 'agent', label: 'Shorter', isShown: true },
        { id: 'p2', by: 'agent', isShown: false, reason: 'The section is gone.' }
      ],
      backup: { at: '2026-01-01T08:00:00.000Z', changes: 1 }
    });

    expect(dbxEditorTabReplyText({ ok: true, reports: [makeReport({ editors: [editor] })], silent: [] }).split('\n')).toEqual([
      'menu “Weekly menu”: revision 4, saved 2026-01-01T09:00:00.000Z by Ana, saves when somebody says so, the last save did not get through, No connection.',
      '  Selected, the main one last:',
      '    s1 (heading) “Monday”',
      '    s1/text (text) “Soup” in s1',
      '  Unsaved, 2 changes:',
      '    1. edit by person “Change the text”: [{"set":"s1","text":"Stew"}]',
      '    2. accept e5 by agent: [{"remove":"s2"}]',
      '  Something is being typed or dragged right now. It is not in the list yet.',
      '  Changes that no longer fit, and are not in the document:',
      '    The section is gone. take back e2 by person: []',
      '  The page shows the proposal p1 “Shorter”, and not the document.',
      '  Pending proposals:',
      '    p1 by agent “Shorter”',
      '    p2 by agent, which does not fit: The section is gone.',
      '  1 change of an earlier visit (2026-01-01T08:00:00.000Z) wait for Restore, and are not in the document.',
      'Page a1b2c3 “Editor”, on the screen, used 2026-01-01T09:59:00.000Z',
      'Made 2026-01-01T10:00:00.000Z'
    ]);
  });

  it('should say which tools hold a text that is not applied yet', () => {
    const linesOf = (unapplied?: readonly string[]) => dbxEditorTabReplyText({ ok: true, reports: [makeReport({ editors: [makeEditor({ unapplied })] })], silent: [] }).split('\n');

    expect(linesOf(['Text'])[3]).toBe('  Typed in “Text” and not applied yet. It is not in the list, and nothing else can be selected until it is.');
    expect(linesOf(['Text', 'Photo'])[3]).toContain('  Typed in “Text” and “Photo” and not');
    expect(linesOf([])).toHaveLength(5);
    expect(linesOf([])).toEqual(linesOf()); // an older page does not tell it
  });

  it('should tell two editors, other pages and silent pages apart', () => {
    const editors = [makeEditor(), makeEditor({ document: 'photo', label: undefined, isActive: false, state: 'loading' })];
    const other = makeReport({ tab: 'd4e5f6', title: 'Other', usedAt: undefined, isVisible: false, editors: [makeEditor({ unsaved: [makeChange('x')] })] });
    const lines = dbxEditorTabReplyText({
      ok: true,
      reports: [makeReport({ editors }), other],
      silent: [
        { tab: 'g7h8i9', title: 'Asleep' },
        { tab: 'j1k2l3', title: '', reason: 'The answer did not get through.' }
      ]
    }).split('\n');

    expect(lines[0]).toContain('(used last)');
    expect(lines).toContain('photo: still loading');
    expect(lines).toContain('Also open (--tab d4e5f6): d4e5f6 “Other”, in the background, not used yet, with menu (1 unsaved)');
    expect(lines).toContain('No answer from g7h8i9 “Asleep”: the browser may have put it to sleep.');
    expect(lines).toContain('No answer from j1k2l3: The answer did not get through.');
  });

  it('should cut long lines and lists, and say so, unless everything was asked for', () => {
    const reports = [makeReport({ editors: [makeEditor({ unsaved: Array.from({ length: 12 }, (_, i) => makeChange(`${i} ${'long '.repeat(60)}end`)) })] })];

    const short = dbxEditorTabReplyText({ ok: true, reports, silent: [] });
    const full = dbxEditorTabReplyText({ ok: true, reports, silent: [] }, { isFull: true });

    expect(short).toContain('    … 2 more (--full)');
    expect(short).toContain('…\n');
    expect(short).not.toContain('end"');
    expect(full).not.toContain('…');
    expect(full.match(/end"/g)).toHaveLength(12);
  });

  it('should keep text of a page on its line, with no code that a terminal follows', () => {
    const text = dbxEditorTabReplyText({ ok: true, reports: [makeReport({ title: 'One\nTwo\u001B[31m', editors: [] })], silent: [] });

    expect(text.split('\n')[0]).toBe('No document is open on this page.');
    expect(text.split('\n')[1]).toContain('“One Two [31m”');
  });

  it('should say why something was refused', () => {
    expect(dbxEditorTabReplyText(dbxEditorTabRefused({ code: 'EDITOR_TAB_BUSY', message: 'Somebody is typing.' }))).toBe('Somebody is typing. (EDITOR_TAB_BUSY)');
  });
});
