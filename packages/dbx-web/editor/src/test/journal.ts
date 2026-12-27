import { TestBed } from '@angular/core/testing';
import { successResult } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { BehaviorSubject, map } from 'rxjs';
import { type DbxEditorApplied, type DbxEditorApplyResult, type DbxEditorChange, type DbxEditorChangeset, type DbxEditorChangesetId, type DbxEditorDocumentSource, type DbxEditorEntry, type DbxEditorRefused, dbxEditorRefused, type DbxEditorSaveResult, type DbxEditorSnapshot } from '../lib/editor';
import { type DbxEditorSaveMode, type DbxEditorStatus } from '../lib/editor.session';
import { DbxEditorStore } from '../lib/editor.store';
import { type TestBackupKeeper, waitMs } from './server';

// MARK: Document
/**
 * A list of texts that names its rows itself, and gives no id twice.
 */
export interface TestList {
  readonly nextId: number;
  readonly rows: Readonly<Record<string, string>>;
}

export type TestListEdit = { readonly op: 'add'; readonly text: string } | { readonly op: 'set'; readonly id: string; readonly text: string } | { readonly op: 'remove'; readonly id: string };

/**
 * What each row held before a change, and what it must still hold for the change to be taken back. None = there was no such row.
 */
export type TestListUndo = readonly { readonly at: string; readonly before?: Maybe<string>; readonly after?: Maybe<string> }[];

export type TestListEntry = DbxEditorEntry<TestListEdit, TestListUndo>;
export type TestListChange = DbxEditorChange<TestListEdit, TestListUndo>;

export const TEST_LIST: TestList = { nextId: 3, rows: { 'r-0': 'zero', 'r-1': 'one', 'r-2': 'two' } };

function testListDifferences(before: TestList, after: TestList): TestListUndo {
  const ids = Array.from(new Set([...Object.keys(before.rows), ...Object.keys(after.rows)]));
  return ids.filter((x) => before.rows[x] !== after.rows[x]).map((x) => ({ at: x, before: before.rows[x], after: after.rows[x] }));
}

function testListChanged(before: TestList, after: TestList): DbxEditorApplied<TestList, TestListUndo> {
  const undo = testListDifferences(before, after);
  return { ok: true, document: after, undo, touched: undo.map((x) => x.at) };
}

function withTestRow(rows: TestList['rows'], id: string, text: Maybe<string>): TestList['rows'] {
  return Object.fromEntries([...Object.entries(rows).filter(([x]) => x !== id), ...(text == null ? [] : [[id, text]])]);
}

function editTestList(list: TestList, edits: readonly TestListEdit[]): DbxEditorApplyResult<TestList, TestListUndo> {
  let working = list;
  let refused: Maybe<DbxEditorRefused>;

  edits.forEach((edit) => {
    if (edit.op === 'add') {
      working = { nextId: working.nextId + 1, rows: withTestRow(working.rows, `r-${working.nextId}`, edit.text) };
    } else if (working.rows[edit.id] == null) {
      refused ??= dbxEditorRefused({ code: 'unknown', message: `There is no ${edit.id}.`, at: edit.id, isAlreadyDone: edit.op === 'remove' });
    } else {
      working = { ...working, rows: withTestRow(working.rows, edit.id, edit.op === 'set' ? edit.text : undefined) };
    }
  });

  return refused ?? testListChanged(list, working);
}

function putBackInTestList(list: TestList, undo: TestListUndo): DbxEditorApplyResult<TestList, TestListUndo> {
  const moved = undo.find((x) => list.rows[x.at] !== x.after);
  const rows = undo.reduce((working, x) => withTestRow(working, x.at, x.before), list.rows);
  return moved == null ? testListChanged(list, { ...list, rows }) : dbxEditorRefused({ code: 'moved-on', message: 'It moved on.', at: moved.at });
}

function runTestListChange(list: TestList, change: TestListChange): DbxEditorApplyResult<TestList, TestListUndo> {
  let result: DbxEditorApplyResult<TestList, TestListUndo>;

  if (change.type === 'revert') {
    result = putBackInTestList(list, change.entry.undo ?? []);
  } else {
    result = editTestList(list, change.type === 'edit' ? change.edits : change.entry.edits);
  }

  return result;
}

// MARK: Server
/**
 * What goes wrong with a save.
 *
 * - `before`: it never arrives.
 * - `after`: it is stored, and the answer is lost.
 * - `closed-before`: it never arrives, and the tab is closed before it can tell. So the editor hears nothing at all.
 * - `closed-after`: it is stored, and the tab is closed before the answer.
 */
export type TestJournalTrouble = 'before' | 'after' | 'closed-before' | 'closed-after';

/**
 * What a save comes to whose tab is closed.
 */
const NEVER_ANSWERED = new Promise<never>(() => undefined);

export interface TestJournalServerConfig {
  /**
   * Whether an entry that was taken back can be put back, and the source says so with `changeForRedo`.
   */
  readonly canRedo?: Maybe<boolean>;
  /**
   * Whether it accepts a save that was made on an older document.
   */
  readonly isMerging?: Maybe<boolean>;
}

/**
 * A server that keeps ONE entry for each edit, as a journal does. An entry is taken back once, and only then it can be put back.
 *
 * It lists an entry with no `undo`, and before the save that made it is answered.
 */
export class TestJournalServer {
  readonly snapshot$ = new BehaviorSubject<DbxEditorSnapshot<TestList>>({ document: TEST_LIST, revision: 1 });
  readonly entries$ = new BehaviorSubject<readonly TestListEntry[]>([]);

  /**
   * What the editor asked for that a journal cannot do.
   */
  readonly wrong: string[] = [];
  /**
   * What goes wrong with the next saves, in order.
   */
  readonly troubles: TestJournalTrouble[] = [];
  saveMs = 1;

  private readonly _stored = new Map<DbxEditorChangesetId, readonly TestListEntry[]>();

  constructor(private readonly _config: TestJournalServerConfig) {}

  get rows(): TestList['rows'] {
    return this.snapshot$.value.document.rows;
  }

  /**
   * Somebody else edits the list.
   *
   * @param edits - The edits.
   */
  editByOther(edits: readonly TestListEdit[]): void {
    const answer = editTestList(this.snapshot$.value.document, edits);

    if (answer.ok) {
      const entries = this.entries$.value;
      this._store(answer.document, 'ana');
      this.entries$.next([...entries, { id: `e-${entries.length}`, state: 'applied', by: 'ana', edits, undo: answer.undo }]);
    }
  }

  source(): DbxEditorDocumentSource<TestList, TestListEdit, TestListUndo> {
    return {
      id: 'list-1',
      snapshot$: this.snapshot$.pipe(map((x) => successResult(x))),
      entries$: this.entries$,
      nodeOf: (list, address) => (list.rows[address] == null ? undefined : { address, kind: 'row', label: address }),
      apply: async ({ document, change }) => runTestListChange(document, change),
      diff: async ({ before, after }) => testListDifferences(before, after),
      save: (changeset) => this._save(changeset),
      ...(this._config.canRedo ? { changeForRedo: ({ entry, undo }) => ({ type: 'revert', by: 'person', entry: { ...entry, undo } }) } : undefined)
    };
  }

  private async _save(changeset: DbxEditorChangeset<TestListEdit, TestListUndo>): Promise<DbxEditorSaveResult<TestList, TestListEdit, TestListUndo>> {
    await waitMs(this.saveMs);
    const trouble = this.troubles.shift();

    if (trouble === 'before') {
      throw new Error('offline');
    } else if (trouble === 'closed-before') {
      await NEVER_ANSWERED;
    }

    const refused = this._stored.has(changeset.id) ? undefined : this._run(changeset);
    await waitMs(1);

    if (trouble === 'after') {
      throw new Error('offline');
    } else if (trouble === 'closed-after') {
      await NEVER_ANSWERED;
    }

    return refused ?? { ok: true, snapshot: this.snapshot$.value, entries: this._stored.get(changeset.id) };
  }

  /**
   * Stores all changes or none.
   *
   * @param changeset - The changes.
   * @returns Why not. None = they are stored.
   */
  private _run(changeset: DbxEditorChangeset<TestListEdit, TestListUndo>): Maybe<DbxEditorSaveResult<TestList, TestListEdit, TestListUndo>> {
    const { id, baseRevision, changes } = changeset;
    const entries = [...this.entries$.value];
    const changed: TestListEntry[] = [];
    let document = this.snapshot$.value.document;
    let refused: Maybe<DbxEditorSaveResult<TestList, TestListEdit, TestListUndo>>;

    if (!this._config.isMerging && baseRevision !== this.snapshot$.value.revision) {
      refused = { ok: false, conflict: this.snapshot$.value };
    }

    changes.forEach((change, index) => {
      if (refused == null) {
        const answer = this._refusalOf(entries, change) ?? runTestListChange(document, change);

        if (answer.ok) {
          const entry = this._entryAfter(entries, change);
          const at = entries.findIndex((x) => x.id === entry.id);
          entries.splice(at < 0 ? entries.length : at, 1, entry);
          changed.push(entry);
          document = answer.document;
        } else {
          refused = { ...answer, index };
        }
      }
    });

    if (refused == null) {
      this._stored.set(id, changed);
      this._store(document, 'person');
      this.entries$.next(entries);
    }

    return refused;
  }

  private _refusalOf(entries: readonly TestListEntry[], change: TestListChange): Maybe<DbxEditorRefused> {
    let result: Maybe<DbxEditorRefused>;

    if (change.type === 'revert') {
      const entry = entries.find((x) => x.id === change.entry.id);

      if (entry == null || (entry.state === 'undone' && !this._config.canRedo)) {
        const message = entry == null ? `There is no entry ${change.entry.id}.` : `${entry.id} was taken back already.`;
        this.wrong.push(message);
        result = dbxEditorRefused({ code: 'no-such-entry', message });
      }
    }

    return result;
  }

  private _entryAfter(entries: readonly TestListEntry[], change: TestListChange): TestListEntry {
    let result: TestListEntry;

    if (change.type === 'edit') {
      result = { id: `e-${entries.length}`, state: 'applied', by: change.by, edits: change.edits, label: change.label };
    } else {
      const entry = entries.find((x) => x.id === change.entry.id) as TestListEntry;
      result = { ...entry, undo: undefined, state: change.type === 'revert' && entry.state !== 'undone' ? 'undone' : 'applied' };
    }

    return result;
  }

  private _store(document: TestList, savedBy: string): void {
    const { revision } = this.snapshot$.value;
    this.snapshot$.next({ document, revision: revision + 1, savedBy, savedAt: new Date(revision * 1000) });
  }
}

// MARK: Editor
/**
 * One editor of a list on a {@link TestJournalServer}.
 */
export class TestListEditor {
  constructor(
    readonly store: DbxEditorStore<TestList, TestListEdit, TestListUndo>,
    readonly server: TestJournalServer
  ) {}

  get rows(): TestList['rows'] {
    return (this.store.documentSignal() as TestList).rows;
  }

  get status(): DbxEditorStatus<TestListEdit, TestListUndo> {
    return this.store.statusSignal();
  }

  /**
   * Saves until nothing is left, and waits for the news of it.
   */
  async settle(): Promise<void> {
    for (let i = 0; i < 8 && (this.status.unsaved.length > 0 || this.status.save !== 'idle'); i += 1) {
      await this.store.save();
    }

    await waitMs(2);
  }

  /**
   * Presses Undo or Redo.
   *
   * @param what - Which one.
   * @param max - How often at most. As often as there is something when it is left out.
   * @returns The sentences of what was refused, and how many were not.
   */
  async press(what: 'undo' | 'redo', max = 200): Promise<{ readonly count: number; readonly refused: readonly string[] }> {
    const refused: string[] = [];
    let count = 0;

    for (let i = 0; i < max && this.status[what] != null; i += 1) {
      const result = await this.store[what]();

      if (result.ok) {
        count += 1;
      } else {
        refused.push(result.refusal.message);
      }
    }

    return { count, refused };
  }
}

/**
 * What {@link openTestListEditor} opens, and what its server can do.
 */
export interface OpenTestListEditorConfig extends TestJournalServerConfig {
  /**
   * The server of another editor. None = it gets its own.
   */
  readonly server?: Maybe<TestJournalServer>;
  /**
   * None = nothing is kept.
   */
  readonly backupKeeper?: Maybe<TestBackupKeeper<TestListEdit, TestListUndo>>;
}

/**
 * Opens an editor and waits until the list is on show.
 *
 * @param saveMode - When it saves.
 * @param config - What its server can do, and what it shares with another editor.
 * @returns The editor.
 */
export async function openTestListEditor(saveMode: DbxEditorSaveMode, config?: OpenTestListEditorConfig): Promise<TestListEditor> {
  const server = config?.server ?? new TestJournalServer(config ?? {});
  const store = TestBed.runInInjectionContext(() => new DbxEditorStore<TestList, TestListEdit, TestListUndo>());

  store.setSaveMode(saveMode);
  store.setBackupKeeper(config?.backupKeeper);
  store.setSource(server.source());
  await waitMs(1);

  return new TestListEditor(store, server);
}
