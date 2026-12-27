import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, map, of, Subject, throwError } from 'rxjs';
import { beginLoading, errorResult, isLoadingStateLoading, type LoadingState, successResult } from '@dereekb/rxjs';
import { type DbxEditorMove, dbxEditorRefused, type DbxEditorSnapshot } from './editor';
import { type DbxEditorCommitResult, type DbxEditorSaveMode } from './editor.session';
import { addTestText, editTestPage, setTestText, TEST_PAGE, type TestEdit, testEditsForMove, type TestPage } from '../test/page';
import { TestBackupKeeper, type TestEntry, TestServer, waitMs } from '../test/server';
import { openTestEditor as openEditor, type OpenTestEditorInput, type TestEditor } from '../test/editor';

const START_LAYOUT = 'a b row(c d) e';

function refusalOf(result: DbxEditorCommitResult) {
  return result.ok ? undefined : result.refusal;
}

function isSaved(result: DbxEditorCommitResult): boolean {
  return result.ok && result.isSaved;
}

describe('DbxEditorStore', () => {
  const opened: TestEditor[] = [];

  async function open(saveMode: DbxEditorSaveMode, input?: OpenTestEditorInput): Promise<TestEditor> {
    const editor = await openEditor(saveMode, input);
    opened.push(editor);
    return editor;
  }

  afterEach(() => {
    opened.splice(0).forEach((x) => x.close());
  });

  describe.each<DbxEditorSaveMode>(['manual', 'each'])('in %s mode', (mode) => {
    // MARK: Changes
    it('should change nothing for a refused edit', async () => {
      const x = await open(mode);
      const result = await x.store.commit({ edits: [setTestText('nope', 'x')] });

      expect(refusalOf(result)?.code).toBe('unknown-section');
      expect(refusalOf(result)?.at).toBe('nope');
      expect([x.unsavedCount, x.undoCount, x.server.writes, x.status.problems.length]).toEqual([0, 0, 0, 0]);
    });

    it('should run all edits of a change or none', async () => {
      const x = await open(mode);
      const result = await x.store.commit({ edits: [setTestText('a', 'A1'), setTestText('nope', 'x')] });

      expect(result.ok).toBe(false);
      expect(x.text('a')).toBe('A');
    });

    // MARK: The three traps
    it('trap: its own save comes back as news', async () => {
      const x = await open(mode);
      await x.store.commit({ edits: [addTestText('new', 'a')] });
      await x.store.save();

      expect(x.layout).toBe('new a b row(c d) e');
      expect([x.status.replaced, x.status.problems]).toEqual([[], []]);

      // also when it comes once more after the answer
      x.server.snapshot$.next(x.server.snapshot$.value);
      await waitMs(1);

      expect(x.layout).toBe('new a b row(c d) e');
      expect(x.store.state().saved?.revision).toBe(2);
    });

    it("trap: its own edit is not taken for somebody else's", async () => {
      const x = await open(mode);
      await Promise.all([x.store.commit({ edits: [setTestText('a', 'A1')] }), x.store.commit({ edits: [setTestText('a', 'A2')] })]);
      await x.store.save();

      expect(x.serverText('a')).toBe('A2');
      expect([x.status.replaced, x.replacedByEntry, x.status.problems]).toEqual([[], {}, []]);
    });

    it('trap: a save whose answer was lost runs once', async () => {
      const x = await open(mode);
      x.server.troubles.push('fail-after', 'fail-after');
      await x.store.commit({ edits: [addTestText('new', 'a')] });
      await x.store.save();

      x.server.editByOther([setTestText('b', 'theirs')]);
      await waitMs(1);
      expect(x.layout).toBe('new a b row(c d) e'); // the news waits, so nothing shows twice

      await x.store.commit({ edits: [setTestText('a', 'A1')] });
      await x.store.save();
      await x.store.save();

      expect(x.serverLayout).toBe('new a b row(c d) e');
      expect(x.layout).toBe('new a b row(c d) e');
      expect([x.serverText('a'), x.text('b')]).toEqual(['A1', 'theirs']);
      expect([x.unsavedCount, x.status.problems.length, x.status.save]).toEqual([0, 0, 'idle']);
    });

    it('should make a save that never arrived with the retry', async () => {
      const x = await open(mode);
      x.server.troubles.push('fail-before', 'fail-before');
      await x.store.commit({ edits: [setTestText('a', 'A1')] });
      await x.store.save();

      expect([x.status.save, x.status.error?.message, x.unsavedCount]).toEqual(['failed', 'offline', 1]);

      x.server.troubles.length = 0;
      expect(isSaved(await x.store.save())).toBe(true);
      expect([x.serverText('a'), x.unsavedCount, x.status.save, x.status.error]).toEqual(['A1', 0, 'idle', undefined]);
    });

    it('should send the same changeset again after a save with no answer', async () => {
      const x = await open(mode);
      x.server.troubles.push('fail-after');
      await x.store.commit({ edits: [setTestText('a', 'A1')] });
      await x.store.save();
      await x.store.save();

      expect(new Set(x.server.changesets.map((y) => y.id)).size).toBe(1);
      expect(x.server.writes).toBe(1);
    });

    // MARK: Undo
    it("undoing everything ends at the database's document, with everybody else's edits", async () => {
      const x = await open(mode);
      await x.store.commit({ edits: [setTestText('a', 'mine')] });
      await x.store.save();
      x.server.editByOther([setTestText('b', 'theirs')]);
      await waitMs(1);
      await x.store.commit({ edits: [{ op: 'section.move', section: 'e', container: 'row', before: 'd' }] });
      await x.store.save();
      x.server.editByOther([addTestText('ana', 'a')]);
      await waitMs(1);
      await x.store.commit({ edits: [setTestText('d', 'mine')] });

      while (x.undoCount > 0) {
        await x.store.undo();
      }

      await x.store.save();

      expect(x.layout).toBe('ana a b row(c d) e');
      expect(['a', 'b', 'd'].map((y) => x.text(y))).toEqual(['A', 'theirs', 'D']);
      expect(x.page).toEqual(x.server.page);
      expect([x.unsavedCount, x.status.problems.length, x.status.undo]).toEqual([0, 0, undefined]);
    });

    it('a place somebody changed since stays, is told, and does not block the change before it', async () => {
      const x = await open(mode);
      await x.store.commit({ edits: [setTestText('b', 'mine 1')] });
      await x.store.commit({ edits: [setTestText('a', 'mine 2')] });
      await x.store.save();
      x.server.editByOther([setTestText('a', 'theirs')]);
      await waitMs(1);

      const first = await x.store.undo();
      expect(refusalOf(first)?.message).toBe('Somebody changed it since, so it stays as it is.');
      expect(x.text('a')).toBe('theirs');

      const second = await x.store.undo();
      await x.store.save();
      expect(second.ok).toBe(true);
      expect([x.text('b'), x.serverText('b'), x.serverText('a'), x.undoCount]).toEqual(['B', 'B', 'theirs', 0]);
    });

    it("should not take back somebody else's edit that put the same value back", async () => {
      const x = await open(mode);
      await x.store.commit({ edits: [{ op: 'section.hide', section: 'a', hidden: true }] });
      await x.store.save();
      x.server.editByOther([{ op: 'section.hide', section: 'a', hidden: false }]);
      x.server.editByOther([{ op: 'section.hide', section: 'a', hidden: true }]);
      await waitMs(1);

      const result = await x.store.undo(); // the value is what this editor left, so the app alone would not see it
      expect(refusalOf(result)?.code).toBe('EDITOR_CHANGED_SINCE');
      expect(x.page.sections.find((y) => y.id === 'a')?.hidden).toBe(true);
    });

    it('should undo a change that may be stored', async () => {
      const x = await open(mode);
      x.server.troubles.push('fail-after');
      await x.store.commit({ edits: [addTestText('new')] });

      if (mode === 'manual') {
        await x.store.save();
      }

      expect([x.status.save, x.layout, x.unsavedCount, x.server.writes]).toEqual(['failed', 'a b row(c d) e new', 1, 1]);

      await x.store.undo();
      expect(x.layout).toBe(START_LAYOUT);

      await x.store.save();
      expect([x.serverLayout, x.layout, x.unsavedCount, x.status.problems.length]).toEqual([START_LAYOUT, START_LAYOUT, 0, 0]);
    });

    it('should not save anything for a change that was undone and never arrived', async () => {
      const x = await open(mode);
      x.server.troubles.push('fail-before');
      await x.store.commit({ edits: [addTestText('new')] });

      if (mode === 'manual') {
        await x.store.save();
      }

      await x.store.undo();
      x.server.beforeSave = () => x.server.editByOther([setTestText('b', 'theirs')]); // so the retry is a conflict
      await x.store.save();

      expect([x.serverLayout, x.layout, x.text('b')]).toEqual([START_LAYOUT, START_LAYOUT, 'theirs']);
      expect([x.unsavedCount, x.status.problems.length]).toEqual([0, 0]);
    });

    it('should answer when there is nothing to undo or redo', async () => {
      const x = await open(mode);
      expect(refusalOf(await x.store.undo())?.code).toBe('EDITOR_NOTHING_TO_UNDO');
      expect(refusalOf(await x.store.redo())?.code).toBe('EDITOR_NOTHING_TO_REDO');
    });

    it('should forget what could be redone once something else is changed', async () => {
      const x = await open(mode);
      await x.store.commit({ edits: [setTestText('a', '1')], label: 'One' });
      await x.store.undo();
      expect([x.status.undo, x.status.redo]).toEqual([undefined, 'One']);

      await x.store.commit({ edits: [setTestText('a', '2')], label: 'Two' });
      expect([x.status.undo, x.status.redo]).toEqual(['Two', undefined]);
    });

    // MARK: The current user goes first
    it('the same place: mine stays, is saved without a question, and says what it went over', async () => {
      const x = await open(mode);
      x.server.beforeSave = () => x.server.editByOther([setTestText('a', 'theirs')], 'ana');
      const made = await x.store.commit({ edits: [setTestText('a', 'mine')] });
      const saved = mode === 'manual' ? await x.store.save() : made;

      expect(isSaved(saved)).toBe(true);
      expect([x.serverText('a'), x.status.problems.length]).toEqual(['mine', 0]);
      expect(x.status.replaced).toEqual([{ at: ['a/text'], savedAt: new Date(2000), savedBy: 'ana' }]);
      expect(Object.values(x.replacedByEntry)).toEqual(x.status.replaced);
    });

    it('the same place: undo goes back to that save', async () => {
      const x = await open(mode);
      x.server.beforeSave = () => x.server.editByOther([setTestText('a', 'theirs')], 'ana');
      await x.store.commit({ edits: [setTestText('a', 'mine')] });
      await x.store.save();
      await x.store.undo();
      await x.store.save();

      expect([x.text('a'), x.serverText('a')]).toEqual(['theirs', 'theirs']);
    });

    it('another place: both stand and nothing is marked', async () => {
      const x = await open(mode);
      x.server.beforeSave = () => x.server.editByOther([setTestText('b', 'theirs')]);
      await x.store.commit({ edits: [setTestText('a', 'mine')] });
      await x.store.save();

      expect([x.serverText('a'), x.serverText('b'), x.status.replaced]).toEqual(['mine', 'theirs', []]);
    });

    it('should keep what no longer fits as a problem with its text, and save the rest', async () => {
      const x = await open(mode);
      x.server.beforeSave = () => x.server.editByOther([{ op: 'section.remove', section: 'a' }]);
      await Promise.all([x.store.commit({ edits: [setTestText('a', 'typed')] }), x.store.commit({ edits: [setTestText('b', 'B1')] })]);
      await x.store.save();

      expect(x.status.problems.map((y) => [y.refusal.code, y.change])).toEqual([['unknown-section', { type: 'edit', by: 'person', label: undefined, edits: [setTestText('a', 'typed')] }]]);
      expect([x.serverText('b'), x.unsavedCount]).toEqual(['B1', 0]);
      expect(x.store.hasUnsavedSignal()).toBe(true); // the text is only here

      await x.store.discard(x.status.problems[0].id);
      expect(x.store.hasUnsavedSignal()).toBe(false);
    });

    it('should stop after three more tries and say so, and work when it is saved again', async () => {
      const x = await open(mode);
      let count = 0;
      const again = () => {
        count += 1;
        x.server.editByOther([setTestText('b', `t${count}`)]);

        if (count < 4) {
          x.server.beforeSave = again;
        }
      };

      x.server.beforeSave = again;
      const made = await x.store.commit({ edits: [setTestText('a', 'mine')] });
      const saved = mode === 'manual' ? await x.store.save() : made;

      expect([count, saved.ok, isSaved(saved)]).toEqual([4, true, false]);
      expect([x.status.save, x.status.error?.code, x.unsavedCount]).toEqual(['failed', 'EDITOR_CONFLICT', 1]);

      await x.store.save();
      expect([x.serverText('a'), x.status.save, x.unsavedCount]).toEqual(['mine', 'idle', 0]);
    });

    // MARK: Drafts
    it('should show a draft, keep it through news, and drop it', async () => {
      const x = await open(mode);
      const draft = x.store.beginDraft({ label: 'Type' });
      draft.update([setTestText('a', 'S')]);
      draft.update([setTestText('a', 'Sa')]);
      await waitMs(1);

      expect([x.text('a'), x.unsavedCount, x.undoCount, x.server.writes]).toEqual(['Sa', 0, 0, 0]);
      expect([x.status.isDrafting, x.store.hasUnsavedSignal()]).toEqual([true, true]);

      x.server.editByOther([setTestText('b', 'theirs')]);
      await waitMs(2);
      expect([x.text('a'), x.text('b')]).toEqual(['Sa', 'theirs']);

      draft.cancel();
      expect([x.text('a'), x.status.isDrafting]).toEqual(['A', false]);
      expect(refusalOf(await draft.commit())?.code).toBe('EDITOR_DRAFT_IS_OVER');
    });

    it('should make one change of a draft', async () => {
      const x = await open(mode);
      const draft = x.store.beginDraft({ label: 'Type', by: 'claude' });
      draft.update([setTestText('a', 'x')]);
      draft.update([setTestText('a', 'xy')]);
      await draft.commit();
      await x.store.save();

      expect([x.serverText('a'), x.undoCount, x.changes.length]).toEqual(['xy', 1, 1]);
      expect(x.changes[0]).toEqual({ type: 'edit', by: 'claude', label: 'Type', edits: [setTestText('a', 'xy')] });
    });

    it('should commit the open draft when another one begins, and never show the page without it', async () => {
      const x = await open(mode, { applyMs: 5 });
      const first = x.store.beginDraft();
      first.update([setTestText('a', '1')]);
      await waitMs(15);
      const from = x.shown.length;

      const second = x.store.beginDraft();
      second.update([setTestText('b', '2')]);
      await waitMs(40);

      expect([x.text('a'), x.text('b'), x.undoCount, x.status.isDrafting]).toEqual(['1', '2', 1, true]);
      expect(x.shown.slice(from).every((y) => y.sections[0].slots['text'] === '1')).toBe(true);
    });

    it('should make no change of a draft that never moved', async () => {
      const x = await open(mode);
      const result = await x.store.beginDraft().commit();
      expect([result.ok, x.undoCount, x.status.isDrafting]).toEqual([true, 0, false]);
    });

    // MARK: Proposals and entries
    it('should let a proposal wait and change nothing', async () => {
      const x = await open(mode);
      const result = await x.store.commit({ edits: [setTestText('a', 'maybe')], propose: true, by: 'claude' });

      expect(isSaved(result)).toBe(true);
      expect([x.text('a'), x.server.writes, x.undoCount]).toEqual(['A', 0, 0]);
      expect(x.store.entriesSignal().map((y) => [y.state, y.by])).toEqual([['pending', 'claude']]);
    });

    it('should accept a proposal as a change that can be undone and redone', async () => {
      const x = await open(mode);
      x.server.editByOther([{ op: 'section.move', section: 'e', container: 'row', before: 'c' }], 'claude', true);
      await x.store.accept(x.server.pending[0]);
      await x.store.save();
      expect([x.serverLayout, x.server.pending.length]).toEqual(['a b row(e c d)', 0]);

      await x.store.undo();
      await x.store.save();
      expect(x.serverLayout).toBe(START_LAYOUT);

      await x.store.redo();
      await x.store.save();
      expect(x.serverLayout).toBe('a b row(e c d)');
    });

    it("should take back anybody's entry, and undo that too", async () => {
      const x = await open(mode);
      x.server.editByOther([setTestText('b', 'by claude')], 'claude');
      await waitMs(1);
      await x.store.revert(x.store.entriesSignal()[0]);
      await x.store.save();
      expect(x.serverText('b')).toBe('B');

      await x.store.undo();
      await x.store.save();
      expect(x.serverText('b')).toBe('by claude');
    });

    it('should decline a proposal without running it', async () => {
      const x = await open(mode);
      x.server.editByOther([setTestText('b', 'by claude')], 'claude', true);
      const result = await x.store.decline(x.store.entriesSignal()[0]);

      expect(result.ok).toBe(true);
      expect(x.store.entriesSignal()[0].state).toBe('declined');
      expect(x.text('b')).toBe('B');
    });

    it('should not call a proposal with no answer saved, and make one entry with the retry', async () => {
      const x = await open(mode);
      x.server.troubles.push('fail-after');
      const result = await x.store.commit({ edits: [setTestText('a', 'maybe')], propose: true });
      expect([result.ok, isSaved(result), x.status.save]).toEqual([true, false, 'failed']);

      await x.store.save();
      expect([x.server.entries$.value.length, x.status.save, x.text('a')]).toEqual([1, 'idle', 'A']);
    });

    // MARK: Backup
    it('should offer a backup and never apply it by itself', async () => {
      const backupKeeper = new TestBackupKeeper();
      const server = new TestServer(TEST_PAGE);
      const one = await open(mode, { server, backupKeeper });
      server.troubles.push('fail-before', 'fail-before', 'fail-before');
      await one.store.commit({ edits: [setTestText('a', 'kept')] });
      await one.store.commit({ edits: [addTestText('new', 'a')] });
      one.close();
      server.troubles.length = 0;

      const two = await open(mode, { server, backupKeeper });
      expect(two.status.backup?.changes.length).toBe(2);
      expect([two.text('a'), two.unsavedCount]).toEqual(['A', 0]);

      expect((await two.store.restoreBackup()).ok).toBe(true);
      await two.store.save();
      expect([two.serverText('a'), two.serverLayout, two.status.backup, backupKeeper.texts]).toEqual(['kept', 'new a b row(c d) e', undefined, []]);
    });

    it('should not make a change twice when the tab closed during a save that worked', async () => {
      const backupKeeper = new TestBackupKeeper();
      const server = new TestServer(TEST_PAGE);
      server.saveMs = 10;
      const one = await open(mode, { server, backupKeeper });
      void one.store.commit({ edits: [addTestText('new', 'a')] }).then(() => (mode === 'manual' ? one.store.save() : undefined));
      await waitMs(5);
      const texts = backupKeeper.texts; // what is there when the browser takes the tab away
      one.close();
      await waitMs(40);
      expect(server.writes).toBe(1);
      expect(backupKeeper.texts).toEqual([]); // the save finished without its page, and tidied up

      backupKeeper.texts = texts;
      const two = await open(mode, { server, backupKeeper });
      expect(two.status.backup?.changes.length).toBe(1);
      await two.store.restoreBackup();
      await two.store.save();

      expect([two.serverLayout, two.layout]).toEqual(['new a b row(c d) e', 'new a b row(c d) e']);
      expect([two.status.problems.length, two.unsavedCount, server.writes]).toEqual([0, 0, 1]);
    });

    it('should keep the offer when it cannot be found out whether a backup was stored', async () => {
      const backupKeeper = new TestBackupKeeper();
      const server = new TestServer(TEST_PAGE);
      backupKeeper.write('page-1', { visit: 'earlier', baseRevision: 1, at: new Date(), changes: [{ type: 'edit', by: 'person', edits: [setTestText('a', 'kept')] }], sent: { id: 'sent-1', baseRevision: 1, count: 1 } });
      server.editByOther([setTestText('b', 'theirs')]);
      const x = await open(mode, { server, backupKeeper });
      server.troubles.push('fail-before');

      expect(refusalOf(await x.store.restoreBackup())?.code).toBe('EDITOR_BACKUP_NOT_CHECKED');
      expect([x.status.backup?.visits, x.text('a')]).toEqual([1, 'A']);

      expect((await x.store.restoreBackup()).ok).toBe(true);
      expect([x.status.backup, x.text('a')]).toEqual([undefined, 'kept']);
    });

    // MARK: What is on show
    it('the page never shows a state between two others', async () => {
      const x = await open(mode, { applyMs: 4 });
      const one = x.store.commit({ edits: [setTestText('a', '1')] });
      const two = x.store.commit({ edits: [setTestText('b', '2')] });
      await Promise.all([one, two]);
      await x.store.save();
      await x.store.save();
      x.server.editByOther([setTestText('e', 'x')]);
      await waitMs(20);
      await x.store.undo();
      await x.store.save();
      await waitMs(10);

      const seen = x.shown.map((y) => `${y.sections[0].slots['text']}${y.sections[1].slots['text']}`).filter((y, i, all) => y !== all[i - 1]);
      expect(seen).toEqual(['AB', '1B', '12', '1B']);
    });

    it('should draw the page once for each change, also while it is saved', async () => {
      const x = await open(mode);
      const from = x.shown.length;
      await x.store.commit({ edits: [setTestText('a', '1')] });
      await x.store.save();
      await waitMs(5);

      expect(x.shown.length - from).toBe(1); // the answer and the news hold the same document
    });

    it('should end at the same document as the server, and at only the edits of others after undoing everything, for any order of events', async () => {
      const seeds = Array.from({ length: 100 }, (_, i) => i + 1);
      const wrong = (await Promise.all(seeds.map((seed) => runAtRandom(mode, seed)))).filter((x) => x != null);
      expect(wrong).toEqual([]);
    });
  });

  // MARK: Manual
  describe('collecting changes', () => {
    it('should show a change at once and store nothing until it is saved', async () => {
      const x = await open('manual');
      const result = await x.store.commit({ edits: [setTestText('a', 'A1')] });
      await x.store.commit({ edits: [setTestText('b', 'B1')] });
      expect([isSaved(result), x.text('a'), x.serverText('a'), x.unsavedCount]).toEqual([false, 'A1', 'A', 2]);

      const saved = await x.store.save();
      expect([isSaved(saved), x.server.writes, x.serverText('b'), x.unsavedCount, x.status.save]).toEqual([true, 1, 'B1', 0, 'idle']);
      expect(x.server.changesets[0].changes.length).toBe(2);
    });

    it('should take an unsaved change out, and revert a saved one', async () => {
      const x = await open('manual');
      await x.store.commit({ edits: [setTestText('a', 'A1')] });
      await x.store.commit({ edits: [setTestText('b', 'B1')] });
      await x.store.undo();
      expect([x.text('a'), x.text('b'), x.unsavedCount]).toEqual(['A1', 'B', 1]);

      await x.store.redo();
      expect([x.text('b'), x.unsavedCount, x.status.redo]).toEqual(['B1', 2, undefined]);

      await x.store.save();
      const undone = await x.store.undo();
      expect([isSaved(undone), x.text('b'), x.serverText('b')]).toEqual([false, 'B', 'B1']);
      expect(x.status.unsaved.map((y) => y.type)).toEqual(['revert']);

      await x.store.save();
      expect([x.serverText('b'), x.server.writes, x.unsavedCount]).toEqual(['B', 2, 0]);
    });

    it('should put news under an unsaved change', async () => {
      const x = await open('manual');
      await x.store.commit({ edits: [setTestText('a', 'mine')] });
      x.server.editByOther([setTestText('a', 'theirs')], 'ana');
      await waitMs(1);
      expect([x.text('a'), x.status.replaced.length, x.status.problems.length]).toEqual(['mine', 1, 0]);

      await x.store.undo();
      expect([x.text('a'), x.unsavedCount, x.status.replaced.length]).toEqual(['theirs', 0, 0]);
    });

    it('should leave an edit made during a save unsaved', async () => {
      const x = await open('manual');
      x.server.saveMs = 20;
      await x.store.commit({ edits: [setTestText('a', 'A1')] });
      const saving = x.store.save();
      await waitMs(5);
      expect(x.status.save).toBe('saving');
      await x.store.commit({ edits: [setTestText('b', 'B1')] });

      expect(isSaved(await saving)).toBe(true);
      expect([x.serverText('a'), x.serverText('b'), x.text('b'), x.unsavedCount]).toEqual(['A1', 'B', 'B1', 1]);
    });

    it('should save nothing when one change is refused, and keep the others', async () => {
      const x = await open('manual');
      await x.store.commit({ edits: [setTestText('b', 'B1')] });
      await x.store.commit({ edits: [setTestText('d', 'D1')] });
      x.server.troubles.push('refuse');
      const result = await x.store.save();

      expect(refusalOf(result)?.code).toBe('not-allowed');
      expect([x.server.writes, x.status.problems.length, x.unsavedCount, x.text('b'), x.text('d')]).toEqual([0, 1, 1, 'B', 'D1']);
    });

    it('should not save what is unsaved together with a proposal', async () => {
      const x = await open('manual');
      await x.store.commit({ edits: [setTestText('a', 'not yet')] });
      await x.store.commit({ edits: [setTestText('b', 'maybe')], propose: true, by: 'claude' });

      expect([x.serverText('a'), x.unsavedCount, x.server.writes, x.server.pending.length]).toEqual(['A', 1, 0, 1]);
    });

    it('should save what is unsaved when it begins to save each change', async () => {
      const x = await open('manual');
      await x.store.commit({ edits: [setTestText('a', '1')] });
      await x.store.commit({ edits: [setTestText('b', '2')] });
      x.store.setSaveMode('each');
      await waitMs(40);

      expect([x.status.saveMode, x.server.writes, x.unsavedCount]).toEqual(['each', 2, 0]);
    });

    it('should mark an entry that an unsaved change already decides', async () => {
      const x = await open('manual');
      x.server.editByOther([setTestText('b', 'by claude')], 'claude', true);
      const [entry] = x.store.entriesSignal();
      expect(entry.isWaiting).toBe(false);

      await x.store.accept(entry);
      expect(x.store.entriesSignal()[0].isWaiting).toBe(true);
      expect(x.changes[0]).toEqual({ type: 'accept', by: 'person', label: entry.label, entry: x.server.entries$.value[0] }); // nothing the editor added is sent
    });
  });

  // MARK: Each
  describe('saving each change', () => {
    it('should store every change alone and in order', async () => {
      const x = await open('each');
      const [one, two] = await Promise.all([x.store.commit({ edits: [setTestText('a', 'A1')] }), x.store.commit({ edits: [setTestText('a', 'A2')] })]);
      expect([isSaved(one), isSaved(two), x.server.writes, x.serverText('a')]).toEqual([true, true, 2, 'A2']);
      expect(x.server.changesets.map((y) => y.changes.length)).toEqual([1, 1]);
    });

    it('should answer the control of a refused save and keep what was typed', async () => {
      const x = await open('each');
      x.server.troubles.push('refuse');
      const result = await x.store.commit({ edits: [setTestText('a', 'typed text')] });

      expect(refusalOf(result)?.message).toBe('You may not change this.');
      expect([x.text('a'), x.undoCount]).toEqual(['A', 0]);
      expect(x.status.problems.map((y) => y.change.type === 'edit' && y.change.edits)).toEqual([[setTestText('a', 'typed text')]]);
    });

    it('should show an undo during the save of its change at once', async () => {
      const x = await open('each');
      x.server.saveMs = 40;
      const saving = x.store.commit({ edits: [setTestText('a', 'A1')] });
      await waitMs(10);
      const undoing = x.store.undo();
      await waitMs(5);
      expect([x.text('a'), x.status.save]).toEqual(['A', 'saving']);

      await Promise.all([saving, undoing]);
      await x.store.save();
      expect([x.serverText('a'), x.server.writes, x.unsavedCount, x.undoCount, x.status.problems.length]).toEqual(['A', 2, 0, 0, 0]);

      await x.store.redo();
      await x.store.save();
      expect([x.serverText('a'), x.unsavedCount]).toEqual(['A1', 0]);
    });

    it('should count every press of undo during a slow save', async () => {
      const x = await open('each');
      x.server.saveMs = 15;
      ['1', '2', '3'].forEach((y) => void x.store.commit({ edits: [setTestText('a', y)] }));
      await waitMs(2);
      void x.store.undo();
      void x.store.undo();
      await waitMs(2);
      expect(x.text('a')).toBe('1');

      await x.store.save();
      expect([x.serverText('a'), x.unsavedCount, x.undoCount]).toEqual(['1', 0, 1]);
    });

    it('should answer undo and moves when they are shown, not when they are saved', async () => {
      const x = await open('each');
      await x.store.commit({ edits: [setTestText('a', '1')] });
      await x.store.commit({ edits: [setTestText('b', '2')] });
      x.server.saveMs = 60;

      const one = await x.store.undo();
      const two = await x.store.undo();
      const move = await x.store.move({ address: 'e', before: 'a' }, 'shown');
      expect([one, two, move].map((y) => [y.ok, isSaved(y)])).toEqual([
        [true, false],
        [true, false],
        [true, false]
      ]);
      expect([x.text('a'), x.text('b'), x.layout, x.unsavedCount]).toEqual(['A', 'B', 'e a b row(c d)', 3]);

      await x.store.save();
      expect([x.serverLayout, x.serverText('a'), x.serverText('b'), x.unsavedCount]).toEqual(['e a b row(c d)', 'A', 'B', 0]);
    });

    it('should bring back an own entry that was taken back from the list, and go on to the change before it', async () => {
      const x = await open('each');
      await x.store.commit({ edits: [setTestText('a', '1')] });
      await x.store.commit({ edits: [setTestText('b', '2')] });
      await x.store.revert(x.store.entriesSignal().at(-1) as TestEntry);

      const one = await x.store.undo();
      await x.store.save();
      expect([one.ok, x.serverText('b')]).toEqual([true, '2']);

      const two = await x.store.undo();
      await x.store.save();
      expect([two.ok, x.serverText('a'), x.serverText('b')]).toEqual([true, 'A', '2']);
    });

    it('should tell the named edits of everything that is made', async () => {
      const x = await open('each');
      await x.store.commit({ edits: [setTestText('a', '1')] });
      await x.store.undo();
      await x.store.move({ address: 'e', before: 'a' });

      expect(x.changes.map((y) => (y.type === 'edit' ? y.edits[0] : y.type))).toEqual([setTestText('a', '1'), 'revert', { op: 'section.move', section: 'e', container: undefined, before: 'a' }]);
    });

    it('should pass on the notes of the edit and of the save', async () => {
      const x = await open('each');
      const source = x.server.source();
      x.store.setSource({
        ...source,
        apply: async (input) => ({ ...(await source.apply(input)), notes: ['The text is long.'] }),
        save: async (changeset) => ({ ...(await source.save(changeset)), notes: ['Shared with everybody.'] })
      });
      await waitMs(1);
      const result = await x.store.commit({ edits: [setTestText('a', '1')] });

      expect(result.ok && result.notes).toEqual(['The text is long.', 'Shared with everybody.']);
    });

    it("should not take what only the save can finish for somebody else's", async () => {
      const x = await open('each');
      const source = x.server.source();
      // the server works the text out as it stores it, so the news and the answer both hold it
      const finished = (snapshot: DbxEditorSnapshot<TestPage>): DbxEditorSnapshot<TestPage> => ({ ...snapshot, document: { sections: snapshot.document.sections.map((y) => (y.slots['text'] === '...' ? { ...y, slots: { text: 'worked out' } } : y)) } });
      x.store.setSource({
        ...source,
        snapshot$: x.server.snapshot$.pipe(map((y) => successResult(finished(y)))),
        apply: async (input) => ({ ...(await source.apply(input)), isFinishedBySave: true }),
        save: async (changeset) => {
          const result = await source.save(changeset);
          return result.ok ? { ...result, snapshot: finished(result.snapshot) } : result;
        }
      });
      await waitMs(1);
      await x.store.commit({ edits: [setTestText('a', '...')] });

      expect([x.text('a'), x.status.replaced, x.store.state().past[0].isOvertaken]).toEqual(['worked out', [], undefined]);
    });
  });

  // MARK: Slow edits
  describe('a slow apply', () => {
    it('should ask for few previews of many moves, and keep the last one', async () => {
      const x = await open('manual');
      const source = x.server.source({ applyMs: 30 });
      const apply = vi.fn(source.apply);
      x.store.setSource({ ...source, apply });
      await waitMs(1);

      const draft = x.store.beginDraft();

      for (let i = 1; i <= 100; i += 1) {
        draft.update([setTestText('a', `${i}`)]);
        await waitMs(2);
      }

      expect(apply.mock.calls.length).toBeLessThan(20);

      const from = x.shown.length;
      await draft.commit();
      expect(x.shown.slice(from).map((y) => y.sections[0].slots['text'])).toEqual(['100']); // nothing older shows after the release
    });

    it('should keep the last edits of a draft that fit, and say why the newest do not', async () => {
      const x = await open('manual');
      const draft = x.store.beginDraft();
      const refusals: (string | undefined)[] = [];
      draft.refusal$.subscribe((y) => refusals.push(y?.code));
      draft.update([setTestText('a', 'ok')]);
      await waitMs(1);
      draft.update([setTestText('nope', 'x')]);
      await waitMs(1);
      expect([x.text('a'), refusals.at(-1)]).toEqual(['ok', 'unknown-section']);

      const result = await draft.commit();
      expect([result.ok, x.text('a'), x.status.isDrafting]).toEqual([false, 'A', false]);
    });
  });

  describe('a draft that something else ends', () => {
    /**
     * Begins a draft and writes down what its owner hears.
     *
     * @param x - The editor.
     * @returns The draft, and what it told: a code, `ok`, or `over` and the text on show then.
     */
    function beginHeardDraft(x: TestEditor) {
      const draft = x.store.beginDraft();
      const heard: string[] = [];
      draft.refusal$.subscribe({ next: (y) => heard.push(y?.code ?? 'ok'), complete: () => heard.push('over', x.text('a') ?? '') });
      return { draft, heard };
    }

    it('should say that it is over as soon as its change is on show, also when the save is slow', async () => {
      const x = await open('each');
      x.server.saveMs = 50;
      const { draft, heard } = beginHeardDraft(x);
      expect(draft.update([setTestText('a', 'one')])).toBe(true);
      const saving = x.store.save();
      expect(draft.update([setTestText('a', 'two')])).toBe(false); // the save works on it
      await waitMs(5);
      expect([heard.slice(-2), x.serverText('a')]).toEqual([['over', 'one'], 'A']);
      await saving;
      expect(x.serverText('a')).toBe('one');
    });

    it('should say that it is over when an Undo drops it, once the document is as it was', async () => {
      const x = await open('manual');
      const { draft, heard } = beginHeardDraft(x);
      draft.update([setTestText('a', 'one')]);
      await waitMs(1);
      const undoing = x.store.undo();
      expect(heard.slice(-3)).toEqual(['ok', 'over', 'A']);
      expect(draft.update([setTestText('a', 'two')])).toBe(false);
      await undoing;
      expect(x.text('a')).toBe('A');
    });

    it('should say last why its change was refused', async () => {
      const x = await open('manual');
      const { draft, heard } = beginHeardDraft(x);
      draft.update([setTestText('nope', 'x')]);
      await x.store.save();
      expect(heard.slice(-3)).toEqual(['unknown-section', 'over', 'A']);
    });

    it('should make a change of it when the document is closed, so it is in the backup', async () => {
      const backupKeeper = new TestBackupKeeper();
      const x = await open('manual', { backupKeeper });
      const { draft, heard } = beginHeardDraft(x);
      draft.update([setTestText('a', 'one')]);
      x.store.setSource(undefined);
      await waitMs(5);
      expect([backupKeeper.backups.map((y) => y.changes.length), heard.includes('over')]).toEqual([[1], true]);
    });
  });

  // MARK: Broken sources
  describe('a source that breaks', () => {
    it('should keep a draft open when its edits could not be run, and make it with the next try', async () => {
      const x = await open('each');
      const source = x.server.source();
      let isBroken = false;
      x.store.setSource({ ...source, apply: (input) => (isBroken ? Promise.reject(new Error('no connection')) : source.apply(input)) });
      await waitMs(1);
      const draft = x.store.beginDraft();
      draft.update([setTestText('a', 'typed')]);
      await waitMs(1);

      isBroken = true;
      expect(refusalOf(await draft.commit())?.message).toBe('no connection');
      expect([x.text('a'), x.status.isDrafting]).toEqual(['typed', true]);

      isBroken = false;
      expect(isSaved(await draft.commit())).toBe(true);
      expect(x.serverText('a')).toBe('typed');
    });

    it('should not use up a step of undo that could not be run', async () => {
      const x = await open('each');
      const source = x.server.source();
      let isBroken = false;
      x.store.setSource({ ...source, apply: (input) => (isBroken ? Promise.reject(new Error('no connection')) : source.apply(input)) });
      await waitMs(1);
      await x.store.commit({ edits: [setTestText('a', '1')] });

      isBroken = true;
      expect((await x.store.undo()).ok).toBe(false);
      isBroken = false;
      expect((await x.store.undo()).ok).toBe(true);
      expect(x.text('a')).toBe('A');
    });

    it('should not send a changeset forever whose refusal names no change', async () => {
      const x = await open('each');
      const save = vi.fn(async () => ({ ok: false as const, index: 7, refusal: { code: 'no', message: 'No.' } }));
      x.store.setSource({ ...x.server.source(), save });
      await waitMs(1);

      expect(refusalOf(await x.store.commit({ edits: [setTestText('a', '1')] }))?.code).toBe('no');
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('should work without a diff, and mark nothing', async () => {
      const x = await open('manual');
      x.store.setSource({ ...x.server.source(), diff: undefined as never });
      await waitMs(1);
      await x.store.commit({ edits: [setTestText('a', 'mine')] });
      x.server.editByOther([setTestText('a', 'theirs')]);
      await waitMs(1);

      expect([x.text('a'), x.status.replaced]).toEqual(['mine', []]);
    });
  });

  // MARK: Loading
  describe('loading', () => {
    it('should show how the first load is doing, and refuse edits until then', async () => {
      const snapshot$ = new Subject<LoadingState<DbxEditorSnapshot<TestPage>>>();
      const x = await open('manual', { snapshot$ });
      expect(isLoadingStateLoading(x.store.loadingStateSignal())).toBe(true);
      expect(refusalOf(await x.store.commit({ edits: [setTestText('a', '1')] }))?.code).toBe('EDITOR_NOT_LOADED');
      expect(x.shown).toEqual([]);

      snapshot$.next(errorResult({ code: 'DENIED', message: 'You may not see this.' }));
      expect(x.store.loadingStateSignal().error?.message).toBe('You may not see this.');

      snapshot$.next(successResult({ document: TEST_PAGE, revision: 1 }));
      await waitMs(1);
      expect(x.store.loadingStateSignal().value?.document).toBe(TEST_PAGE);
      expect(await firstValueFrom(x.store.document$)).toBe(TEST_PAGE);
    });

    it('should subscribe again to load it again', async () => {
      let count = 0;
      const server = new TestServer(TEST_PAGE);
      const source = server.source();
      const x = await open('manual', { server });
      x.store.setSource({
        ...source,
        get snapshot$() {
          count += 1;
          return count === 1 ? throwError(() => new Error('offline')) : of(successResult({ document: TEST_PAGE, revision: 1 }));
        }
      });
      await waitMs(1);
      expect(x.store.loadingStateSignal().error?.message).toBe('offline');

      x.store.reload();
      await waitMs(1);
      expect(x.store.loadingStateSignal().value?.document).toBe(TEST_PAGE);
    });

    it('should keep the page when a later load fails, and tell about it', async () => {
      const snapshot$ = new Subject<LoadingState<DbxEditorSnapshot<TestPage>>>();
      const x = await open('manual', { snapshot$ });
      snapshot$.next(successResult({ document: TEST_PAGE, revision: 1 }));
      await waitMs(1);
      snapshot$.next(beginLoading());
      snapshot$.next(errorResult({ code: 'OFFLINE', message: 'No connection.' }));

      expect([x.page, x.status.error?.message, x.status.save]).toEqual([TEST_PAGE, 'No connection.', 'idle']);

      snapshot$.next(successResult({ document: TEST_PAGE, revision: 1 }));
      expect(x.status.error).toBeUndefined();
    });

    it('should ignore an older document', async () => {
      const x = await open('manual');
      const older = x.server.snapshot$.value;
      x.server.editByOther([setTestText('a', 'newer')]);
      await waitMs(1);
      x.server.snapshot$.next(older);
      await waitMs(1);

      expect(x.text('a')).toBe('newer');
    });
  });

  // MARK: Another document
  describe('setSource()', () => {
    it('should begin with nothing for another document, and keep the answers of the last one off the page', async () => {
      const x = await open('each');
      const other = new TestServer({ sections: [{ id: 'z', kind: 'text', order: 1, slots: { text: 'Z' } }] });
      x.server.saveMs = 20;
      x.store.setSelection(['a']);
      const saving = x.store.commit({ edits: [setTestText('a', 'A1')] });
      await waitMs(5);
      x.store.setSource(other.source({ id: 'page-2' }));
      await waitMs(1);
      expect([x.store.id, x.layout, x.undoCount, x.selected, x.status.save]).toEqual(['page-2', 'z', 0, [], 'idle']);

      expect(isSaved(await saving)).toBe(true);
      expect([x.serverText('a'), x.layout]).toEqual(['A1', 'z']);
    });

    it('should refuse everything without a document', async () => {
      const x = await open('each');
      x.store.setSource(undefined);

      expect([x.store.id, x.store.documentSignal(), x.store.canMove({ address: 'a' }), x.store.setSelection(['a'])]).toEqual([undefined, undefined, false, ['a']]);
      expect(refusalOf(await x.store.commit({ edits: [setTestText('a', '1')] }))?.code).toBe('EDITOR_NOT_LOADED');
      expect(() => x.store.beginDraft()).toThrow();
    });
  });

  // MARK: Backup
  describe('the backup', () => {
    function earlierBackup(visit: string, edits: readonly TestEdit[][]) {
      return { visit, baseRevision: 1, at: new Date(), changes: edits.map((x) => ({ type: 'edit' as const, by: 'person', edits: x })) };
    }

    it('should make a problem of what no longer fits, and restore the rest', async () => {
      const backupKeeper = new TestBackupKeeper();
      backupKeeper.write('page-1', earlierBackup('earlier', [[setTestText('gone', 'typed before')], [setTestText('a', 'fits')]]));
      const x = await open('manual', { backupKeeper });
      await x.store.restoreBackup();
      expect([x.status.problems.length, x.text('a'), x.unsavedCount]).toEqual([1, 'fits', 1]);

      await x.store.undo();
      expect([x.text('a'), x.unsavedCount]).toEqual(['A', 0]);
      expect(backupKeeper.backups[0].changes.length).toBe(1); // the text of the problem is still only here

      await x.store.discard(x.status.problems[0].id);
      expect(backupKeeper.texts).toEqual([]);
    });

    it('should keep a new change beside the one on offer, and only the new one after Discard', async () => {
      const backupKeeper = new TestBackupKeeper();
      backupKeeper.write('page-1', earlierBackup('earlier', [[setTestText('a', 'old')]]));
      const x = await open('manual', { backupKeeper });
      await x.store.commit({ edits: [setTestText('b', 'newer')] });
      expect(backupKeeper.backups.map((y) => y.changes[0].type === 'edit' && y.changes[0].edits)).toEqual([[setTestText('a', 'old')], [setTestText('b', 'newer')]]);

      x.store.discardBackup();
      expect(x.status.backup).toBeUndefined();
      expect(backupKeeper.backups.map((y) => y.changes[0].type === 'edit' && y.changes[0].edits)).toEqual([[setTestText('b', 'newer')]]);
    });

    it('should offer what several visits left at once, and let the later one win at the same place', async () => {
      const backupKeeper = new TestBackupKeeper();
      backupKeeper.write('page-1', { ...earlierBackup('one', [[setTestText('a', '1')], [setTestText('b', '1')]]), at: new Date(1000) });
      backupKeeper.write('page-1', { ...earlierBackup('two', [[setTestText('b', '2')]]), at: new Date(2000) });
      const x = await open('manual', { backupKeeper });
      expect([x.status.backup?.visits, x.status.backup?.at, x.status.backup?.changes.length]).toEqual([2, new Date(2000), 3]);

      expect((await x.store.restoreBackup()).ok).toBe(true);
      expect([x.status.backup, x.text('a'), x.text('b'), x.unsavedCount]).toEqual([undefined, '1', '2', 3]);
      expect(backupKeeper.backups.map((y) => y.changes.length)).toEqual([3]); // this visit keeps them now
      expect(refusalOf(await x.store.restoreBackup())?.code).toBe('EDITOR_NO_BACKUP');

      await x.store.undo();
      expect(x.text('b')).toBe('1');
    });

    it('should run the changes of a backup once when it is restored twice at the same time', async () => {
      const backupKeeper = new TestBackupKeeper();
      backupKeeper.write('page-1', earlierBackup('one', [[addTestText('new', 'a')], [setTestText('a', '1')]]));
      const x = await open('manual', { backupKeeper });
      await Promise.all([x.store.restoreBackup(), x.store.restoreBackup()]);
      expect([x.unsavedCount, x.undoCount, x.status.problems.length, x.layout]).toEqual([2, 2, 0, 'new a b row(c d) e']);
      expect(backupKeeper.backups.map((y) => y.changes.length)).toEqual([2]);
    });

    it('should drop what every visit left when it is discarded', async () => {
      const backupKeeper = new TestBackupKeeper();
      backupKeeper.write('page-1', earlierBackup('one', [[setTestText('a', '1')]]));
      backupKeeper.write('page-1', earlierBackup('two', [[setTestText('b', '2')]]));
      const x = await open('manual', { backupKeeper });
      x.store.discardBackup();
      expect([x.status.backup, backupKeeper.texts, x.text('a')]).toEqual([undefined, [], 'A']);
    });

    it('should keep the later visits on offer when it cannot be found out whether one of them was stored', async () => {
      const backupKeeper = new TestBackupKeeper();
      const server = new TestServer(TEST_PAGE);
      backupKeeper.write('page-1', earlierBackup('one', [[setTestText('a', '1')]]));
      backupKeeper.write('page-1', { ...earlierBackup('two', [[setTestText('b', '2')]]), sent: { id: 'sent-2', baseRevision: 1, count: 1 } });
      server.editByOther([setTestText('d', 'theirs')]);
      const x = await open('manual', { server, backupKeeper });
      server.troubles.push('fail-before');

      expect(refusalOf(await x.store.restoreBackup())?.code).toBe('EDITOR_BACKUP_NOT_CHECKED');
      expect([x.status.backup?.visits, x.text('a'), x.text('b')]).toEqual([1, '1', 'B']);
      expect((await x.store.restoreBackup()).ok).toBe(true);
      expect([x.status.backup, x.text('b')]).toEqual([undefined, '2']);
    });

    it('should leave no problem and no step of Undo for what changes nothing any more', async () => {
      const backupKeeper = new TestBackupKeeper();
      const server = new TestServer(TEST_PAGE);
      backupKeeper.write('page-1', earlierBackup('earlier', [[setTestText('a', 'same')]]));
      server.editByOther([setTestText('a', 'same')]);
      const x = await open('manual', { server, backupKeeper });
      expect((await x.store.restoreBackup()).ok).toBe(true);
      expect([x.status.backup, x.status.problems, x.unsavedCount, x.undoCount, backupKeeper.texts]).toEqual([undefined, [], 0, 0, []]);
    });
  });

  // MARK: Selection and moving
  describe('the selection', () => {
    it('should change nothing for an address that names nothing, and say which', async () => {
      const x = await open('manual');
      expect(x.store.setSelection(['b'])).toEqual([]);
      expect(x.store.setSelection(['a', 'nope'])).toEqual(['nope']);
      expect(x.selected).toEqual(['b']);
    });

    it('should lose what is gone, and keep the rest with its place in the document', async () => {
      const x = await open('manual');
      x.store.setSelection(['a', 'd/text', 'd', 'd']);
      x.server.editByOther([{ op: 'section.remove', section: 'a' }]);
      await waitMs(1);

      expect(x.store.selectionSignal()).toEqual([
        { address: 'd/text', kind: 'text.text', label: 'text', parent: 'd' },
        { address: 'd', kind: 'text', label: 'text d', parent: 'row' }
      ]);
    });

    it('should not tell about a selection that stays the same while the document changes', async () => {
      const x = await open('manual');
      x.store.setSelection(['a']);
      const before = x.store.selectionSignal();
      await x.store.commit({ edits: [setTestText('a', '1')] });
      expect(x.store.selectionSignal()).toBe(before);
    });
  });

  describe('move()', () => {
    it('should move within and between containers, with one step of undo each', async () => {
      const x = await open('manual');
      x.store.setSelection(['d']);
      expect((await x.store.move({ address: 'd', before: 'b' })).ok).toBe(true);
      expect([x.layout, x.selected, x.status.undo]).toEqual(['a d b row(c) e', ['d'], 'Move text d']);

      await x.store.move({ address: 'b', container: 'row' });
      expect(x.layout).toBe('a d row(c b) e');

      const refused = await x.store.move({ address: 'row', container: 'row' });
      expect([refusalOf(refused)?.code, refusalOf(refused)?.at]).toEqual(['EDITOR_CANNOT_MOVE', 'row']);

      await x.store.undo();
      await x.store.undo();
      expect(x.layout).toBe(START_LAYOUT);
    });

    it('should be called what the source says, also in the lists', async () => {
      const x = await open('manual', { labelForMove: (_page, { address, container }) => (container == null ? undefined : `Place ${address} in ${container}`) });
      await x.store.move({ address: 'b', container: 'row' });
      expect([x.status.undo, x.status.unsaved.at(-1)?.label]).toEqual(['Place b in row', 'Place b in row']);

      await x.store.move({ address: 'b', before: 'a' }); // it says nothing about this one
      expect(x.status.undo).toBe('Move text b');
    });

    it('should say why a place does not take a thing, with what the move would answer', async () => {
      const x = await open('manual', { editsForMove: (page, move) => (move.container === 'row' ? dbxEditorRefused({ code: 'full', message: 'There is no room.' }) : testEditsForMove(page, move)) });
      const moves: readonly DbxEditorMove[] = [
        { address: 'a', container: 'row' },
        { address: 'a', container: 'b' }
      ];

      for (const move of moves) {
        const before = x.store.refusalOfMove(move);
        expect(before).toBeDefined();
        expect(before).toEqual(refusalOf(await x.store.move(move)));
      }

      expect(x.store.refusalOfMove({ address: 'a', before: 'e' })).toBeUndefined();
      expect([x.layout, x.status.undo]).toEqual([START_LAYOUT, undefined]);
    });

    it('should say whether a thing may go to a place', async () => {
      const x = await open('manual');
      expect([x.store.canMove({ address: 'a', container: 'row' }), x.store.canMove({ address: 'row', container: 'row' }), x.store.canMove({ address: 'a', container: 'b' })]).toEqual([true, false, false]);
    });

    it('should answer why the source does not take it there', async () => {
      const x = await open('manual', { editsForMove: () => dbxEditorRefused({ code: 'full', message: 'There is no room.', at: 'row' }) });
      expect(x.store.canMove({ address: 'a', container: 'row' })).toBe(false);
      expect(refusalOf(await x.store.move({ address: 'a', container: 'row' }))).toEqual({ code: 'full', message: 'There is no room.', at: 'row' });
      expect([x.layout, x.status.undo]).toEqual([START_LAYOUT, undefined]);
    });

    it('should say that it is there already when the source answers nothing for that', async () => {
      const x = await open('manual', { editsForMove: () => [] });
      const moveTo = async (container?: string, before?: string) => {
        const refusal = refusalOf(await x.store.move({ address: 'c', container, before }));
        return [refusal?.isAlreadyDone === true, refusal?.message];
      };
      expect(x.store.canMove({ address: 'c', container: 'row' })).toBe(false);
      expect([await moveTo('row', 'd'), await moveTo('row', 'c'), await moveTo('row'), await moveTo(undefined, 'd')]).toEqual([
        [true, 'It is there already.'],
        [true, 'It is there already.'],
        [false, 'It cannot go there.'],
        [false, 'It cannot go there.']
      ]);
    });

    it('should arrange nothing when the source cannot', async () => {
      const x = await open('manual');
      x.store.setSource({ ...x.server.source(), editsForMove: undefined as never });
      await waitMs(1);
      expect(x.store.canMove({ address: 'a', container: 'row' })).toBe(false);
      expect(refusalOf(await x.store.move({ address: 'a', container: 'row' }))?.code).toBe('EDITOR_CANNOT_MOVE');
    });
  });
});

// MARK: At random
/**
 * Another person writes, saves fail before and after they are stored, and answers are slow. It ends with undoing everything.
 *
 * @returns What is wrong, with everything that happened. None = it ended as it should.
 */
async function runAtRandom(mode: DbxEditorSaveMode, seed: number): Promise<string | undefined> {
  let x = seed * 7919 + 17;
  const random = (below: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return Math.floor((x / 2147483648) * below);
  };

  const editor = await openEditor(mode);
  const { store, server } = editor;
  server.saveMs = 0;

  const ids = ['a', 'b', 'd', 'e'];
  const log: string[] = [];
  const jobs: Promise<unknown>[] = [];
  const hiddenByThem = new Set<string>();
  let onlyOthers: TestPage = TEST_PAGE;

  const contentOf = (page: TestPage) => JSON.stringify(page.sections.map((y) => [y.id, y.slots, y.hidden === true]));
  const randomEdit = (who: string, i: number): TestEdit => (random(5) === 0 ? { op: 'section.hide', section: ids[random(4)], hidden: random(2) === 0 } : setTestText(ids[random(4)], `${who}${i}`));
  const settle = async () => {
    for (let i = 0; i < 6 && (editor.unsavedCount > 0 || editor.status.save !== 'idle'); i += 1) {
      await store.save();
    }

    await waitMs(3);
  };

  const steps: (() => void | Promise<void>)[] = [
    ...Array.from({ length: 4 }, () => () => {
      const edit = randomEdit('m', log.length);
      log.push(`me ${JSON.stringify(edit)}`);
      jobs.push(store.commit({ edits: [edit] }));
    }),
    ...Array.from({ length: 2 }, () => () => {
      const edit = randomEdit('t', log.length);
      const run = editTestPage(server.page, [edit]);
      const isTwice = edit.op === 'section.hide' && hiddenByThem.has(edit.section);
      log.push(`they ${JSON.stringify(edit)}`);

      if (run.ok && run.undo.length > 0 && !isTwice) {
        const others = editTestPage(onlyOthers, [edit]);
        onlyOthers = others.ok ? others.page : onlyOthers;

        if (edit.op === 'section.hide') {
          hiddenByThem.add(edit.section);
        }

        server.editByOther([edit]);
      }
    }),
    () => {
      log.push('undo');
      jobs.push(store.undo());
    },
    () => {
      log.push('redo');
      jobs.push(store.redo());
    },
    () => {
      log.push('save');
      jobs.push(store.save());
    },
    () => {
      const trouble = random(2) === 0 ? 'fail-before' : 'fail-after';
      log.push(trouble);
      server.troubles.push(trouble);
    },
    async () => {
      const draft = store.beginDraft();
      draft.update([randomEdit('d', log.length)]);
      await waitMs(random(2));

      if (random(2) === 0) {
        log.push('draft dropped');
        draft.cancel();
      } else {
        log.push('draft');
        jobs.push(draft.commit());
      }
    },
    () => waitMs(random(6))
  ];

  for (let i = 0; i < 40; i += 1) {
    const step = steps[random(steps.length)];
    server.saveMs = random(3);
    await step();
  }

  await Promise.all(jobs);
  server.troubles.length = 0;
  await waitMs(3);
  await settle();

  const wrong: string[] = [];
  const kept = editor.status.problems.filter((y) => !(y.change.type === 'revert' && y.refusal.code === 'changed-since'));

  if (contentOf(editor.page) !== contentOf(server.page)) {
    wrong.push(`not the server's document: ${contentOf(editor.page)} / ${contentOf(server.page)}`);
  }

  if (editor.unsavedCount > 0) {
    wrong.push('something is still unsaved');
  }

  if (kept.length > 0) {
    wrong.push(`problems ${JSON.stringify(kept)}`);
  }

  for (let i = 0; i < 200 && editor.undoCount > 0; i += 1) {
    await store.undo();
  }

  await settle();

  if (contentOf(server.page) !== contentOf(onlyOthers)) {
    wrong.push(`after undoing everything: ${contentOf(server.page)}, and only the others: ${contentOf(onlyOthers)}`);
  }

  if (contentOf(editor.page) !== contentOf(server.page)) {
    wrong.push('the page and the server differ after undoing everything');
  }

  editor.close();
  return wrong.length > 0 ? `${mode} seed ${seed}: ${wrong.join('; ')}\n${log.join(' | ')}` : undefined;
}
