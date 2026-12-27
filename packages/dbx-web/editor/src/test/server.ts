import { type Maybe } from '@dereekb/util';
import { type LoadingState, successResult } from '@dereekb/rxjs';
import { BehaviorSubject, map, type Observable } from 'rxjs';
import { type DbxEditorChangeset, type DbxEditorChangesetId, type DbxEditorDocumentId, type DbxEditorDocumentSource, type DbxEditorEntry, type DbxEditorSaveResult, type DbxEditorSnapshot, dbxEditorRefused } from '../lib/editor';
import { type DbxEditorBackup, type DbxEditorBackupKeeper } from '../lib/editor.session';
import { editTestPage, runTestChange, type TestEdit, testEditsForMove, type TestPage, testPageDifferences, testPageNodeOf, type TestPageRunResult, testPlaceOf, type TestUndo } from './page';

export type TestEntry = DbxEditorEntry<TestEdit, TestUndo>;
export type TestSource = DbxEditorDocumentSource<TestPage, TestEdit, TestUndo>;

/**
 * What goes wrong with a save.
 *
 * - `fail-before`: it never arrives.
 * - `fail-after`: it is stored, and the answer is lost.
 * - `refuse`: the server does not allow it.
 */
export type TestSaveTrouble = 'fail-before' | 'fail-after' | 'refuse';

/**
 * Waits.
 *
 * @param ms - How long.
 * @returns Resolves after it.
 */
export function waitMs(ms = 0): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface TestSourceInput {
  readonly id?: Maybe<DbxEditorDocumentId>;
  /**
   * How long `apply` takes.
   */
  readonly applyMs?: Maybe<number>;
  /**
   * Whether the source cannot say where a section is.
   */
  readonly hasNoPlaces?: Maybe<boolean>;
  /**
   * Which edits move a section. Defaults to {@link testEditsForMove}.
   */
  readonly editsForMove?: TestSource['editsForMove'];
  readonly labelForMove?: TestSource['labelForMove'];
  /**
   * What an address names. Defaults to {@link testPageNodeOf}.
   */
  readonly nodeOf?: Maybe<TestSource['nodeOf']>;
  readonly snapshot$?: Maybe<Observable<LoadingState<DbxEditorSnapshot<TestPage>>>>;
}

/**
 * A server in memory. It makes one write for each changeset, keeps a journal beside the page, knows the changesets it has stored, and tells its listeners about a write BEFORE the save is answered, as a live database does.
 */
export class TestServer {
  readonly snapshot$: BehaviorSubject<DbxEditorSnapshot<TestPage>>;
  readonly entries$ = new BehaviorSubject<readonly TestEntry[]>([]);

  /**
   * How long a save takes.
   */
  saveMs = 5;
  /**
   * What goes wrong with the next saves, in order.
   */
  readonly troubles: TestSaveTrouble[] = [];
  /**
   * Runs once, when the next save arrives.
   */
  beforeSave: Maybe<() => void>;
  writes = 0;
  readonly changesets: DbxEditorChangeset<TestEdit, TestUndo>[] = [];

  private readonly _stored = new Map<DbxEditorChangesetId, readonly TestEntry[]>();
  private _entryCounter = 0;
  private _clock = 1000;

  constructor(page: TestPage) {
    this.snapshot$ = new BehaviorSubject<DbxEditorSnapshot<TestPage>>({ document: page, revision: 1, savedAt: new Date(this._clock) });
  }

  get page(): TestPage {
    return this.snapshot$.value.document;
  }

  get revision(): number {
    return this.snapshot$.value.revision;
  }

  get pending(): readonly TestEntry[] {
    return this.entries$.value.filter((x) => x.state === 'pending');
  }

  /**
   * Somebody else edits the page, or proposes to.
   *
   * @param edits - The edits.
   * @param by - Who it is.
   * @param propose - Whether it is only proposed.
   * @returns What came of it.
   */
  editByOther(edits: readonly TestEdit[], by = 'ana', propose = false): TestPageRunResult {
    const run = editTestPage(this.page, edits);

    if (run.ok) {
      const entry: TestEntry = { id: this._nextEntryId(), state: propose ? 'pending' : 'applied', by, at: new Date(this._clock), label: edits[0].op, edits, undo: propose ? undefined : run.undo };

      if (!propose) {
        this._store(run.page, by);
      }

      this.entries$.next([...this.entries$.value, entry]);
    }

    return run;
  }

  source(input?: TestSourceInput): TestSource {
    return {
      id: input?.id ?? 'page-1',
      snapshot$: input?.snapshot$ ?? this.snapshot$.pipe(map((x) => successResult(x))),
      entries$: this.entries$,
      nodeOf: input?.nodeOf ?? testPageNodeOf,
      editsForMove: input?.editsForMove ?? testEditsForMove,
      labelForMove: input?.labelForMove,
      ...(input?.hasNoPlaces ? undefined : { placeOf: testPlaceOf }),
      apply: async ({ document, change }) => {
        if (input?.applyMs) {
          await waitMs(input.applyMs);
        }

        const run = runTestChange(document, change);
        return run.ok ? { ok: true, document: run.page, touched: run.touched, undo: run.undo } : run;
      },
      save: (changeset) => this._save(changeset),
      diff: async ({ before, after }) => testPageDifferences(before, after).map((x) => ({ at: x.address, before: x.before, after: x.after })),
      decline: async (entry) => {
        this.entries$.next(this.entries$.value.map((x) => (x.id === entry.id ? { ...x, state: 'declined' } : x)));
        return { ok: true };
      }
    };
  }

  private async _save(changeset: DbxEditorChangeset<TestEdit, TestUndo>): Promise<DbxEditorSaveResult<TestPage, TestEdit, TestUndo>> {
    await waitMs(this.saveMs);

    const beforeSave = this.beforeSave;
    this.beforeSave = undefined;
    beforeSave?.();

    const trouble = this.troubles.shift();
    let result: DbxEditorSaveResult<TestPage, TestEdit, TestUndo>;

    if (trouble === 'fail-before') {
      throw new Error('offline');
    } else if (trouble === 'refuse') {
      result = { ...dbxEditorRefused({ code: 'not-allowed', message: 'You may not change this.' }), index: 0 };
    } else {
      this.changesets.push(changeset);
      result = this._stored.has(changeset.id) ? this._savedResult(changeset) : this._run(changeset);

      if (result.ok) {
        await waitMs(2);
        result = this._savedResult(changeset);

        if (trouble === 'fail-after') {
          throw new Error('offline');
        }
      }
    }

    return result;
  }

  private _savedResult(changeset: DbxEditorChangeset<TestEdit, TestUndo>): DbxEditorSaveResult<TestPage, TestEdit, TestUndo> {
    return { ok: true, snapshot: this.snapshot$.value, entries: this._stored.get(changeset.id) };
  }

  private _run(changeset: DbxEditorChangeset<TestEdit, TestUndo>): DbxEditorSaveResult<TestPage, TestEdit, TestUndo> {
    const propose = changeset.propose === true;
    const entries: TestEntry[] = [];
    let page = this.page;
    let result: Maybe<DbxEditorSaveResult<TestPage, TestEdit, TestUndo>>;

    if (this.revision !== changeset.baseRevision) {
      result = { ok: false, conflict: this.snapshot$.value };
    }

    changeset.changes.forEach((change, index) => {
      const run = result == null ? runTestChange(page, change) : undefined;

      if (run?.ok === false) {
        result = { ...run, index };
      } else if (run != null) {
        page = propose ? page : run.page;

        if (change.type === 'edit') {
          entries.push({ id: this._nextEntryId(), state: propose ? 'pending' : 'applied', by: change.by, label: change.label, edits: change.edits, undo: propose ? undefined : run.undo });
        } else {
          entries.push({ ...change.entry, state: change.type === 'accept' ? 'applied' : 'undone', undo: change.type === 'accept' ? run.undo : change.entry.undo });
        }
      }
    });

    if (result == null) {
      this._stored.set(changeset.id, entries);

      if (!propose) {
        this._store(page, changeset.changes[0].by);
      }

      this.entries$.next([...this.entries$.value.filter((x) => !entries.some((y) => y.id === x.id)), ...entries]);
      result = this._savedResult(changeset);
    }

    return result;
  }

  private _nextEntryId(): string {
    this._entryCounter += 1;
    return `e-${this._entryCounter}`;
  }

  private _store(page: TestPage, by: string): void {
    this.writes += 1;
    this._clock += 1000;
    this.snapshot$.next({ document: page, revision: this.revision + 1, savedAt: new Date(this._clock), savedBy: by });
  }
}

/**
 * Keeps backups as text, as a browser does.
 */
export class TestBackupKeeper implements DbxEditorBackupKeeper<TestEdit, TestUndo> {
  texts: readonly string[] = [];

  async read(): Promise<readonly DbxEditorBackup<TestEdit, TestUndo>[]> {
    return this.backups;
  }

  write(_documentId: DbxEditorDocumentId, backup: DbxEditorBackup<TestEdit, TestUndo>): void {
    this.texts = [...this._textsWithout(backup.visit), JSON.stringify(backup)];
  }

  remove(_documentId: DbxEditorDocumentId, visit: string): void {
    this.texts = this._textsWithout(visit);
  }

  get backups(): readonly DbxEditorBackup<TestEdit, TestUndo>[] {
    return this.texts.map((x) => {
      const backup = JSON.parse(x) as DbxEditorBackup<TestEdit, TestUndo>;
      return { ...backup, at: new Date(backup.at) };
    });
  }

  private _textsWithout(visit: string): readonly string[] {
    return this.texts.filter((x) => (JSON.parse(x) as DbxEditorBackup<TestEdit, TestUndo>).visit !== visit);
  }
}
