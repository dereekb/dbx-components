import { afterEach, describe, expect, it } from 'vitest';
import { filter } from 'rxjs';
import { type ArrayOrValue, asArray } from '@dereekb/util';
import { openTestListEditor, type OpenTestListEditorConfig, TEST_LIST, type TestJournalServerConfig, type TestJournalTrouble, type TestListEdit, type TestListEditor, type TestListUndo } from '../test/journal';
import { TestBackupKeeper, waitMs } from '../test/server';
import { type DbxEditorReplaced } from './editor';
import { type DbxEditorBackup, type DbxEditorSaveMode } from './editor.session';

/**
 * How many random orders of events each case runs.
 */
const SEEDS = 60;

function contentOf(rows: Readonly<Record<string, string>>): string {
  return JSON.stringify(Object.entries(rows).sort(([a], [b]) => a.localeCompare(b)));
}

describe.each<DbxEditorSaveMode>(['manual', 'each'])('redo and news in %s mode', (mode) => {
  const opened: TestListEditor[] = [];

  async function open(config?: OpenTestListEditorConfig): Promise<TestListEditor> {
    const editor = await openTestListEditor(mode, config);
    opened.push(editor);
    return editor;
  }

  /**
   * Makes a change and begins to save it.
   *
   * @param x - The editor.
   * @param ids - The rows it sets.
   * @param text - Their new text.
   */
  async function setAndSend(x: TestListEditor, ids: ArrayOrValue<string>, text: string): Promise<void> {
    const made = x.store.commit({ edits: asArray(ids).map((id) => ({ op: 'set', id, text })) });

    if (mode === 'manual') {
      await made;
      void x.store.save();
    }
  }

  afterEach(() => {
    opened.splice(0).forEach((x) => x.store.ngOnDestroy());
  });

  // MARK: Redo
  it.each([false, true])('should redo later steps that name what an earlier one made, with its id (undo saved: %s)', async (isUndoSaved) => {
    const x = await open({ canRedo: true });
    await x.store.commit({ edits: [{ op: 'add', text: 'new' }], label: 'Add' });
    await x.store.commit({ edits: [{ op: 'set', id: 'r-3', text: 'typed' }], label: 'Type' });
    await x.settle();
    await x.press('undo');

    if (isUndoSaved) {
      await x.settle();
    }

    expect(x.rows).toEqual(TEST_LIST.rows);
    expect(x.status.redo).toBe('Add');
    expect(await x.press('redo')).toEqual({ count: 2, refused: [] });

    await x.settle();
    expect(x.rows['r-3']).toBe('typed');
    expect(x.server.rows).toEqual(x.rows);

    // and once more from there
    await x.press('undo');
    await x.settle();
    expect(x.server.rows).toEqual(TEST_LIST.rows);
    await x.press('redo');
    await x.settle();
    expect(x.server.rows['r-3']).toBe('typed');
    expect([x.server.wrong, x.status.problems]).toEqual([[], []]);
  });

  it('should run the edits again when the app has no answer for redo', async () => {
    const x = await open();
    await x.store.commit({ edits: [{ op: 'set', id: 'r-1', text: 'mine' }] });
    await x.settle();
    await x.press('undo');
    await x.settle();
    expect(await x.press('redo')).toEqual({ count: 1, refused: [] });
    await x.settle();
    expect(x.server.rows['r-1']).toBe('mine');
    expect(x.server.entries$.value.map((y) => y.state)).toEqual(['undone', 'applied']);
  });

  it('should not take the same entry back twice: revert, undo, redo, all of them saved', async () => {
    const x = await open();
    x.server.editByOther([{ op: 'set', id: 'r-1', text: 'theirs' }]);
    await waitMs(1);
    await x.store.revert(x.store.entriesSignal()[0]);
    await x.settle();
    expect(x.server.rows['r-1']).toBe('one');

    await x.store.undo();
    await x.settle();
    expect(x.server.rows['r-1']).toBe('theirs');

    expect((await x.store.redo()).ok).toBe(true);
    await x.settle();
    expect(x.server.rows['r-1']).toBe('one');
    expect(x.server.entries$.value.map((y) => y.state)).toEqual(['undone', 'undone']); // theirs, and what the undo made again

    await x.store.undo();
    await x.settle();
    expect(x.server.rows['r-1']).toBe('theirs');
    expect([x.server.wrong, x.status.problems]).toEqual([[], []]);
  });

  it('should refuse to take an entry back that is taken back already', async () => {
    const x = await open();
    x.server.editByOther([{ op: 'set', id: 'r-1', text: 'theirs' }]);
    await waitMs(1);
    const [entry] = x.store.entriesSignal();
    const [first, second] = await Promise.all([x.store.revert(entry), x.store.revert(entry)]);
    expect([first.ok, second.ok ? undefined : second.refusal.code]).toEqual([true, 'EDITOR_TAKEN_BACK_ALREADY']);
    await x.settle();
    expect((await x.store.revert(entry)).ok).toBe(false);
    expect(x.server.wrong).toEqual([]);
  });

  // MARK: An entry that is listed before its save is answered
  async function openWithListedEntry(): Promise<TestListEditor> {
    const x = await open();
    x.server.troubles.push('after');
    await setAndSend(x, 'r-1', 'mine');
    await waitMs(5);
    expect(x.store.entriesSignal().map((y) => y.state)).toEqual(['applied']);
    expect(x.status.unsaved).toHaveLength(1);
    return x;
  }

  it('should take an entry back once when Undo and the list both do it before its save is answered', async () => {
    const x = await openWithListedEntry();
    const [entry] = x.store.entriesSignal();
    void x.store.undo();
    void x.store.commit({ edits: [{ op: 'set', id: 'r-2', text: 'later' }] });
    void x.store.revert(entry);
    await waitMs();
    await x.settle();

    expect(x.server.rows).toEqual({ ...TEST_LIST.rows, 'r-2': 'later' });
    expect([x.server.wrong, x.status.problems]).toEqual([[], []]);
    expect(await x.press('undo')).toEqual({ count: 1, refused: [] }); // only what was made later
    await x.settle();
    expect(x.server.rows).toEqual(TEST_LIST.rows);
  });

  it('should take an entry back in the list before its save is answered, with what the answer says leads back from it', async () => {
    const x = await openWithListedEntry();
    void x.store.revert(x.store.entriesSignal()[0]);
    await x.settle();
    expect(x.server.rows).toEqual(TEST_LIST.rows);

    // it can be made again, and then there is nothing before it
    expect(await x.press('undo')).toEqual({ count: 1, refused: [] });
    await x.settle();
    expect(x.server.rows['r-1']).toBe('mine');
    expect(x.server.wrong).toEqual([]);
  });

  // MARK: What a save went over
  it('should say what a save went over that was accepted on a newer document, and undo to that', async () => {
    const x = await open({ isMerging: true });
    const news: DbxEditorReplaced[] = [];
    x.store.news$.subscribe((y) => news.push(y));
    x.server.saveMs = 15;
    await setAndSend(x, 'r-1', 'mine');
    await waitMs(5);
    x.server.editByOther([
      { op: 'set', id: 'r-1', text: 'theirs' },
      { op: 'set', id: 'r-2', text: 'theirs' }
    ]);
    await waitMs(30);

    expect(x.rows).toEqual({ 'r-0': 'zero', 'r-1': 'mine', 'r-2': 'theirs' });
    expect(x.status.replaced).toEqual([{ at: ['r-1'], savedBy: 'ana', savedAt: new Date(1000) }]);
    expect(news).toEqual([{ at: ['r-2'], savedBy: 'ana', savedAt: new Date(1000) }]); // the page shows only that
    await x.store.undo();
    await x.settle();
    expect(x.server.rows['r-1']).toBe('theirs');
  });

  it.each([false, true])('should undo a save that went over another part of the same thing (only the server tells: %s)', async (isNewsLate) => {
    const x = await open({ isMerging: true });
    const source = x.server.source();
    const news: DbxEditorReplaced[] = [];
    const replaced: DbxEditorReplaced = { at: ['list'], savedBy: 'ana', savedAt: new Date(1000) };
    let isHeld = false;

    // the whole list is one thing here, whatever row of it is changed
    x.store.setSource({
      ...source,
      snapshot$: source.snapshot$.pipe(filter(() => !isHeld)),
      apply: async (input) => {
        const answer = await source.apply(input);
        return answer.ok ? { ...answer, touched: answer.touched.length > 0 ? ['list'] : [] } : answer;
      },
      diff: async (input) => ((await source.diff?.(input)) ?? []).map((y) => ({ ...y, at: 'list' })),
      save: async (changeset) => {
        const result = await source.save(changeset);
        return result.ok && isNewsLate ? { ...result, replaced: [replaced] } : result;
      }
    });
    x.store.news$.subscribe((y) => news.push(y));
    await waitMs(1);

    x.server.saveMs = 15;
    await setAndSend(x, 'r-1', 'mine');
    await waitMs(5);
    isHeld = isNewsLate;
    x.server.editByOther([{ op: 'set', id: 'r-2', text: 'theirs' }]);
    await waitMs(30);
    expect(x.rows).toEqual({ 'r-0': 'zero', 'r-1': 'mine', 'r-2': 'theirs' });
    expect(x.status.replaced).toEqual([replaced]);
    expect(news).toEqual([]);

    expect((await x.store.undo()).ok).toBe(true);
    await x.settle();
    expect(x.server.rows).toEqual({ 'r-0': 'zero', 'r-1': 'one', 'r-2': 'theirs' });
  });

  it.each([false, true])('should not take an edit for one it went over that came after its save (the news skips the save itself: %s)', async (isSaveSkipped) => {
    const x = await open({ isMerging: true });
    const source = x.server.source();
    let isHeld = false;
    x.store.setSource({ ...source, snapshot$: source.snapshot$.pipe(filter(() => !isHeld)) });
    await waitMs(1);
    x.server.troubles.push('after');
    isHeld = isSaveSkipped;
    await setAndSend(x, 'r-1', 'mine');
    await waitMs(5);
    isHeld = false;
    x.server.editByOther([{ op: 'set', id: 'r-1', text: 'after mine' }]);
    isHeld = true; // the answer of the save knows more than the news
    x.server.editByOther([{ op: 'set', id: 'r-2', text: 'theirs' }]);
    await x.settle();
    expect(x.rows).toEqual({ 'r-0': 'zero', 'r-1': 'after mine', 'r-2': 'theirs' });
    expect(x.status.replaced).toEqual([]);
  });

  it('should tell what a save went over from what came after it, while its answer is lost', async () => {
    const x = await open({ isMerging: true });
    x.server.troubles.push('after');
    x.server.saveMs = 15;
    await setAndSend(x, ['r-1', 'r-2'], 'mine');
    await waitMs(5);
    x.server.editByOther([{ op: 'set', id: 'r-1', text: 'before mine' }]);
    await waitMs(25);
    x.server.editByOther([{ op: 'set', id: 'r-2', text: 'after mine' }]);
    await waitMs(2);
    await x.settle();
    expect(x.rows).toEqual({ 'r-0': 'zero', 'r-1': 'mine', 'r-2': 'after mine' });
    expect(x.status.replaced.map((y) => y.at)).toEqual([['r-1']]);
  });

  it('should take the word of the server for what a save went over', async () => {
    const x = await open();
    const replaced: DbxEditorReplaced = { at: ['r-1'], savedBy: 'ana', savedAt: new Date(7000) };
    const source = x.server.source();
    x.store.setSource({
      ...source,
      save: async (changeset) => {
        const result = await source.save(changeset);
        return result.ok ? { ...result, replaced: [replaced] } : result;
      }
    });
    await waitMs(1);
    await x.store.commit({ edits: [{ op: 'set', id: 'r-1', text: 'mine' }] });
    await x.settle();
    expect(x.status.replaced).toEqual([replaced]);
    expect(x.store.entriesSignal()[0].replaced).toEqual(replaced);
  });

  // MARK: News
  it('should tell what somebody else changed, and nothing of its own', async () => {
    const x = await open();
    const news: DbxEditorReplaced[] = [];
    x.store.news$.subscribe((y) => news.push(y));
    await x.store.commit({ edits: [{ op: 'set', id: 'r-0', text: 'mine' }] });
    await x.settle();
    await x.press('undo');
    await x.settle();
    expect(news).toEqual([]);

    x.server.editByOther([{ op: 'set', id: 'r-2', text: 'theirs' }]);
    await waitMs(2);
    expect(news).toEqual([{ at: ['r-2'], savedBy: 'ana', savedAt: new Date(x.server.snapshot$.value.savedAt as Date) }]);
  });

  it('should drop a change without a word when somebody else did the same meanwhile', async () => {
    const x = await open();
    x.server.saveMs = 10;
    const made = Promise.all([x.store.commit({ edits: [{ op: 'remove', id: 'r-1' }] }), x.store.commit({ edits: [{ op: 'set', id: 'r-2', text: 'same' }] })]);
    await waitMs(2);
    x.server.editByOther([
      { op: 'remove', id: 'r-1' },
      { op: 'set', id: 'r-2', text: 'same' }
    ]);
    await made;
    await x.settle();
    expect(x.server.rows).toEqual({ 'r-0': 'zero', 'r-2': 'same' });
    expect([x.status.problems, x.status.unsaved, x.status.undo]).toEqual([[], [], undefined]);
    expect(x.server.entries$.value).toHaveLength(1);
  });

  // MARK: A tab that closed during a save
  interface ClosedTabInput {
    readonly trouble: TestJournalTrouble;
    readonly config?: TestJournalServerConfig;
    /**
     * What is saved before that.
     */
    readonly before?: (x: TestListEditor) => Promise<unknown>;
    /**
     * Begins the save that gets no answer, and what is done while it is out.
     */
    readonly during: (x: TestListEditor) => Promise<unknown>;
    /**
     * Changes what the first tab kept.
     */
    readonly change?: (backup: DbxEditorBackup<TestListEdit, TestListUndo>) => DbxEditorBackup<TestListEdit, TestListUndo>;
  }

  /**
   * Closes a tab during a save, and opens the list in another one.
   *
   * @param input - What was done in the first tab.
   * @returns The editor in the second tab, which offers what the first one left.
   */
  async function openAfterClosedTab(input: ClosedTabInput): Promise<TestListEditor> {
    const { trouble, config, before, during, change } = input;
    const backupKeeper = new TestBackupKeeper<TestListEdit, TestListUndo>();
    const closed = await open({ ...config, backupKeeper });
    await before?.(closed);
    await closed.settle();

    closed.server.troubles.push(trouble);
    await during(closed);
    closed.store.ngOnDestroy();
    await waitMs(5);

    if (change != null) {
      backupKeeper.texts = backupKeeper.backups.map((x) => JSON.stringify(change(x)));
    }

    const x = await open({ ...config, backupKeeper, server: closed.server });
    expect(x.status.backup?.visits).toBe(1);
    return x;
  }

  describe.each<TestJournalTrouble>(['closed-after', 'closed-before'])('restoring what a closed tab left during a save (%s)', (trouble) => {
    const isStored = trouble === 'closed-after';

    async function restore(x: TestListEditor): Promise<void> {
      expect((await x.store.restoreBackup()).ok).toBe(true);
      await x.settle();
      expect([x.server.wrong, x.status.problems, x.status.unsaved]).toEqual([[], [], []]);
      expect(x.rows).toEqual(x.server.rows);
    }

    async function undoSent(x: TestListEditor): Promise<void> {
      await setAndSend(x, 'r-1', 'mine');
      await waitMs(5);
      expect((await x.store.undo()).ok).toBe(true);
    }

    it.each([false, true])('should take back the change that was sent (somebody else saved since: %s)', async (isChangedSince) => {
      const x = await openAfterClosedTab({ trouble, during: undoSent });

      if (isChangedSince) {
        x.server.editByOther([{ op: 'set', id: 'r-2', text: 'theirs' }]);
        await waitMs(1);
      }

      await restore(x);
      expect(x.server.rows).toEqual(isChangedSince ? { ...TEST_LIST.rows, 'r-2': 'theirs' } : TEST_LIST.rows);
      expect(x.server.entries$.value.filter((y) => y.by === 'person').map((y) => y.state)).toEqual(isStored ? ['undone'] : []);
    });

    it('should keep what was made after the change that was taken back', async () => {
      const x = await openAfterClosedTab({
        trouble,
        during: async (y) => {
          await undoSent(y);
          void y.store.commit({ edits: [{ op: 'set', id: 'r-2', text: 'later' }] });
          await waitMs(1);
        }
      });
      await restore(x);
      expect(x.server.rows).toEqual({ ...TEST_LIST.rows, 'r-2': 'later' });
    });

    it.each([false, true])('should make again what the sent change took back (the app answers redo: %s)', async (canRedo) => {
      const x = await openAfterClosedTab({
        trouble,
        config: { canRedo },
        before: (y) => y.store.commit({ edits: [{ op: 'set', id: 'r-1', text: 'mine' }] }),
        during: async (y) => {
          void y.store.undo().then(() => (mode === 'manual' ? y.store.save() : undefined));
          await waitMs(5);
          expect((await y.store.redo()).ok).toBe(true);
        }
      });
      await restore(x);
      expect(x.server.rows).toEqual({ ...TEST_LIST.rows, 'r-1': 'mine' });
    });

    it('should restore a backup that does not say what was taken back as before', async () => {
      const x = await openAfterClosedTab({
        trouble,
        during: undoSent,
        change: ({ sent, ...backup }) => ({ ...backup, sent: sent == null ? undefined : { id: sent.id, baseRevision: sent.baseRevision, count: sent.count } })
      });
      expect((await x.store.restoreBackup()).ok).toBe(true);
      await x.settle();
      expect(x.status.problems.map((y) => y.refusal.message)).toEqual(['There is no entry step-1.']);
      expect(x.rows).toEqual({ ...TEST_LIST.rows, 'r-1': 'mine' });
    });

    if (mode === 'manual') {
      it('should take back only what was taken back of several changes in one save', async () => {
        const x = await openAfterClosedTab({
          trouble,
          during: async (y) => {
            await y.store.commit({ edits: [{ op: 'set', id: 'r-0', text: 'kept' }] });
            await y.store.commit({ edits: [{ op: 'set', id: 'r-1', text: 'mine' }] });
            await y.store.commit({ edits: [{ op: 'add', text: 'new' }] });
            void y.store.save();
            await waitMs(5);
            expect(await y.press('undo', 2)).toEqual({ count: 2, refused: [] });
          }
        });
        expect(x.status.backup?.changes).toHaveLength(5);
        await restore(x);
        expect(x.server.rows).toEqual({ ...TEST_LIST.rows, 'r-0': 'kept' });
        expect(x.server.entries$.value.map((y) => y.state)).toEqual(isStored ? ['applied', 'undone', 'undone'] : ['applied']);
      });
    }
  });

  // MARK: At random
  it.each([
    [true, false],
    [true, true],
    [false, false],
    [false, true]
  ])('should end at the document of the server for any order of events (the app answers redo: %s, the server takes saves on an older document: %s)', async (canRedo, isMerging) => {
    const wrong = await Promise.all(Array.from({ length: SEEDS }, (_, i) => runAtRandom(mode, i + 1, { canRedo, isMerging })));
    expect(wrong.filter((x) => x != null)).toEqual([]);
  });
});

/**
 * Changes, Undo, Redo and the button in the list in any order, while saves are slow. In every second run somebody else writes too, and in the others saves fail. Those end with undoing and redoing everything.
 *
 * @param mode - When it saves.
 * @param seed - Decides the order.
 * @param config - What the server can do.
 * @returns What is wrong, with everything that happened. None = it ended as it should.
 */
async function runAtRandom(mode: DbxEditorSaveMode, seed: number, config: TestJournalServerConfig): Promise<string | undefined> {
  let state = seed * 7919 + 17;
  const random = (below: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * below);
  };

  const x = await openTestListEditor(mode, config);
  const { store, server } = x;
  const isAlone = seed % 2 === 0;
  const log: string[] = [];
  const jobs: Promise<unknown>[] = [];
  const randomRow = (rows: Readonly<Record<string, string>>) => Object.keys(rows)[random(Object.keys(rows).length)] ?? 'r-0';
  const set = (i: number) => {
    const id = randomRow(x.rows);
    log.push(`set ${id}`);
    jobs.push(store.commit({ edits: [{ op: 'set', id, text: `mine ${i}` }] }));
  };

  const steps: ((i: number) => void | Promise<void>)[] = [
    set,
    set,
    (i) => {
      log.push('add');
      jobs.push(store.commit({ edits: [{ op: 'add', text: `new ${i}` }] }));
    },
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
      const entry = store.entriesSignal().find((y) => y.state === 'applied' && !y.isWaiting);

      if (entry != null) {
        log.push(`take back ${entry.id}`);
        jobs.push(store.revert(entry));
      }
    },
    (i) => {
      if (isAlone) {
        const trouble = random(2) === 0 ? 'before' : 'after';
        log.push(trouble);
        server.troubles.push(trouble);
      } else {
        const id = randomRow(server.rows);
        log.push(`they set ${id}`);
        server.editByOther([{ op: 'set', id, text: `theirs ${i}` }]);
      }
    },
    () => waitMs(random(5))
  ];

  for (let i = 0; i < 30; i += 1) {
    server.saveMs = random(3);
    await steps[random(steps.length)](i);
  }

  await Promise.all(jobs);
  server.troubles.length = 0;
  await x.settle();

  const wrong: string[] = [];

  if (contentOf(x.rows) !== contentOf(server.rows)) {
    wrong.push(`not the document of the server: ${contentOf(x.rows)} / ${contentOf(server.rows)}`);
  }

  if (x.status.unsaved.length > 0) {
    wrong.push('something is still unsaved');
  }

  if (isAlone && config.canRedo) {
    const before = contentOf(x.rows);
    const undone = await x.press('undo');

    if (seed % 4 === 0) {
      await x.settle();
    }

    // an Undo that is refused uses up its step, so there is nothing to redo for it
    const redone = await x.press('redo', undone.count);
    await x.settle();

    if (redone.refused.length > 0) {
      wrong.push(`redo was refused: ${redone.refused.join(' ')}`);
    } else if (contentOf(x.rows) !== before || contentOf(server.rows) !== before) {
      wrong.push(`undoing and redoing everything ends at something else: ${before} / ${contentOf(x.rows)} / ${contentOf(server.rows)}`);
    }
  }

  wrong.push(...server.wrong);
  store.ngOnDestroy();
  return wrong.length > 0 ? `${mode} seed ${seed}: ${wrong.join('; ')}\n${log.join(' | ')}` : undefined;
}
