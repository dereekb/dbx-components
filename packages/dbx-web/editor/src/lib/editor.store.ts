import { Injectable, type OnDestroy, type Signal } from '@angular/core';
import { ComponentStore } from '@ngrx/component-store';
import { areEqualPOJOValues, isMaybeSo, type Maybe } from '@dereekb/util';
import { filterMaybe, type LoadingState, successResult } from '@dereekb/rxjs';
import { type Observable, Subject } from 'rxjs';
import {
  type DbxEditorAddress,
  type DbxEditorChange,
  type DbxEditorDeclineResult,
  type DbxEditorDocumentId,
  type DbxEditorDocumentSource,
  type DbxEditorEntry,
  type DbxEditorEntryId,
  type DbxEditorListedDifference,
  type DbxEditorListedEntry,
  type DbxEditorMove,
  type DbxEditorNode,
  type DbxEditorRefusal,
  type DbxEditorProposal,
  type DbxEditorReplaced,
  type DbxEditorSnapshot
} from './editor';
import {
  DEFAULT_DBX_EDITOR_SAVE_MODE,
  type DbxEditorAnswerWhen,
  type DbxEditorBackup,
  type DbxEditorBackupKeeper,
  type DbxEditorCommitInput,
  type DbxEditorCommitResult,
  type DbxEditorDraft,
  type DbxEditorDraftInput,
  type DbxEditorProblemId,
  type DbxEditorSaveMode,
  type DbxEditorSaveState,
  type DbxEditorSession,
  type DbxEditorStatus
} from './editor.session';
import { DbxEditorEngine, dbxEditorNotLoaded } from './editor.engine';
import { dbxEditorEnginePendingEntries, type DbxEditorEngineState, dbxEditorEngineShownDocument, dbxEditorEngineWaitingEntries, initialDbxEditorEngineState } from './editor.engine.state';

/**
 * What Undo and Redo call a change that has no label.
 */
export const DEFAULT_DBX_EDITOR_CHANGE_LABEL = 'change';

/**
 * Makes a projector that works its value out again only when one of its inputs is another one.
 *
 * The state is replaced with every move of a drag. Without this each part would be drawn again each time.
 *
 * @param inputs - The parts of the state the value is made from.
 * @param make - Makes the value. It gets the last one, so that it can keep it.
 * @returns The projector.
 */
function dbxEditorProjector<S, T>(inputs: (state: S) => readonly unknown[], make: (state: S, last: Maybe<T>) => T): (state: S) => T {
  let last: Maybe<{ readonly inputs: readonly unknown[]; readonly value: T }>;

  return (state) => {
    const next = inputs(state);

    if (last?.inputs.every((x, i) => x === next[i]) !== true) {
      last = { inputs: next, value: make(state, last?.value) };
    }

    return (last as { readonly value: T }).value;
  };
}

/**
 * The session of one editor: the saved document, the unsaved changes, the open draft, the selection, and Undo.
 *
 * `[dbxEditor]` provides one for each editor. It is never a root service. Everything around the editor injects `DbxEditorSession`, which is this.
 *
 * The rules it follows when the document changes underneath:
 *
 * - The new document goes below the unsaved changes, and they run again on it.
 * - The current user goes first. A change in a place that somebody else saved meanwhile stays, is saved without a question, and is marked with what it went over. Undo then goes back to that save.
 * - A change that no longer fits leaves the document and becomes a problem with its reason.
 * - Undo only takes back what was done in this editor. With everything undone, the document is the one that is saved now, with everybody else's edits in it.
 *
 * @example
 * ```ts
 * const store = inject(DbxEditorStore) as DbxEditorStore<Page, PageEdit, PageUndo>;
 * store.setSaveMode('manual');
 * store.setSource(pageSource);
 *
 * await store.commit({ label: 'Edit heading', edits: [{ op: 'section.set', section: 's-1', slot: 'text', value: 'Hello' }] });
 * await store.save();
 * ```
 */
@Injectable()
export class DbxEditorStore<D = unknown, E = unknown, U = unknown> extends ComponentStore<DbxEditorEngineState<D, E, U>> implements DbxEditorSession<D, E, U>, OnDestroy {
  private readonly _changes = new Subject<DbxEditorChange<E, U>>();
  private readonly _touched = new Subject<readonly DbxEditorAddress[]>();
  private readonly _news = new Subject<DbxEditorReplaced>();
  private _engine: Maybe<DbxEditorEngine<D, E, U>>;
  private _saveMode: DbxEditorSaveMode = DEFAULT_DBX_EDITOR_SAVE_MODE;
  private _backupKeeper: Maybe<DbxEditorBackupKeeper<E, U>>;

  // MARK: Projectors
  private readonly _loadingStateOf = dbxEditorProjector<DbxEditorEngineState<D, E, U>, LoadingState<DbxEditorSnapshot<D>>>(
    (x) => [x.saved, x.loadingState],
    (x) => (x.saved == null ? x.loadingState : successResult(x.saved))
  );

  private readonly _selectionOf = dbxEditorProjector<DbxEditorEngineState<D, E, U>, readonly DbxEditorNode[]>(
    (x) => [dbxEditorEngineShownDocument(x), x.selection],
    (x, last) => {
      const document = dbxEditorEngineShownDocument(x);
      const source = this._engine?.source;
      const nodes = document != null && source != null ? x.selection.map((y) => source.nodeOf(document, y)).filter(isMaybeSo) : [];
      return last != null && areEqualPOJOValues(nodes, last) ? last : nodes;
    }
  );

  private readonly _entriesOf = dbxEditorProjector<DbxEditorEngineState<D, E, U>, readonly DbxEditorListedEntry<E, U>[]>(
    (x) => [x.sourceEntries, x.known, x.steps],
    ({ sourceEntries, known, steps }) => {
      const waiting = dbxEditorEngineWaitingEntries({ steps });
      return sourceEntries.map((x) => ({ ...x, undo: x.undo ?? known[x.id]?.undo, replaced: known[x.id]?.replaced, isWaiting: waiting.has(x.id) }));
    }
  );

  private readonly _proposalsOf = dbxEditorProjector<DbxEditorEngineState<D, E, U>, readonly DbxEditorProposal<D, E, U>[]>(
    (x) => [this._entriesOf(x), x.trials, x.shownProposal],
    (x) => {
      const listed = new Map(this._entriesOf(x).map((y) => [y.id, y]));

      return dbxEditorEnginePendingEntries(x).flatMap(({ id }) => {
        const trial = x.trials[id];
        const entry = listed.get(id);
        return trial == null || entry == null ? [] : [{ entry, result: trial.result, landings: trial.landings, isShown: x.shownProposal === id }];
      });
    }
  );

  private readonly _statusOf = dbxEditorProjector<DbxEditorEngineState<D, E, U>, DbxEditorStatus<E, U>>(
    (x) => [x.saveMode, x.saved, x.steps, x.problems, x.replacedBySave, x.backups, x.past, x.future, x.isSending, x.saveError, x.loadError, x.draft != null],
    (x) => {
      const undo = x.past.at(-1);
      const redo = x.future.at(-1);
      const failedState: DbxEditorSaveState = x.saveError == null ? 'idle' : 'failed';

      return {
        saveMode: x.saveMode,
        save: x.isSending ? 'saving' : failedState,
        error: x.saveError ?? x.loadError,
        savedAt: x.saved?.savedAt,
        savedBy: x.saved?.savedBy,
        unsaved: x.steps.map((y) => y.change),
        problems: x.problems,
        replaced: [...x.steps.flatMap((y) => (y.replaced ? [y.replaced] : [])), ...x.replacedBySave],
        backup: x.backups.length === 0 ? undefined : { at: (x.backups.at(-1) as DbxEditorBackup<E, U>).at, visits: x.backups.length, changes: x.backups.flatMap((y) => y.changes) },
        isDrafting: x.draft != null,
        undo: undo == null ? undefined : undo.change.label || DEFAULT_DBX_EDITOR_CHANGE_LABEL,
        redo: redo == null ? undefined : redo.undone.change.label || DEFAULT_DBX_EDITOR_CHANGE_LABEL
      };
    }
  );

  private readonly _hasUnsavedOf = (x: DbxEditorEngineState<D, E, U>) => x.steps.length > 0 || x.problems.length > 0 || x.draft != null;

  // MARK: Accessors
  readonly loadingState$: Observable<LoadingState<DbxEditorSnapshot<D>>> = this.select(this._loadingStateOf);
  readonly document$: Observable<D> = this.select((x) => dbxEditorEngineShownDocument(x)).pipe(filterMaybe());
  readonly selection$: Observable<readonly DbxEditorNode[]> = this.select(this._selectionOf);
  readonly entries$: Observable<readonly DbxEditorListedEntry<E, U>[]> = this.select(this._entriesOf);
  readonly proposals$: Observable<readonly DbxEditorProposal<D, E, U>[]> = this.select(this._proposalsOf);
  readonly differences$: Observable<readonly DbxEditorListedDifference[]> = this.select((x) => x.differences);
  readonly status$: Observable<DbxEditorStatus<E, U>> = this.select(this._statusOf);
  readonly hasUnsaved$: Observable<boolean> = this.select(this._hasUnsavedOf);
  readonly changes$: Observable<DbxEditorChange<E, U>> = this._changes.asObservable();
  readonly touched$: Observable<readonly DbxEditorAddress[]> = this._touched.asObservable();
  readonly news$: Observable<DbxEditorReplaced> = this._news.asObservable();

  readonly loadingStateSignal: Signal<LoadingState<DbxEditorSnapshot<D>>> = this.selectSignal(this._loadingStateOf);
  readonly documentSignal: Signal<Maybe<D>> = this.selectSignal((x) => dbxEditorEngineShownDocument(x));
  readonly selectionSignal: Signal<readonly DbxEditorNode[]> = this.selectSignal(this._selectionOf);
  readonly entriesSignal: Signal<readonly DbxEditorListedEntry<E, U>[]> = this.selectSignal(this._entriesOf);
  readonly proposalsSignal: Signal<readonly DbxEditorProposal<D, E, U>[]> = this.selectSignal(this._proposalsOf);
  readonly differencesSignal: Signal<readonly DbxEditorListedDifference[]> = this.selectSignal((x) => x.differences);
  readonly statusSignal: Signal<DbxEditorStatus<E, U>> = this.selectSignal(this._statusOf);
  readonly hasUnsavedSignal: Signal<boolean> = this.selectSignal(this._hasUnsavedOf);

  constructor() {
    super(initialDbxEditorEngineState<D, E, U>(DEFAULT_DBX_EDITOR_SAVE_MODE));
  }

  override ngOnDestroy(): void {
    const engine = this._engine;
    this._engine = undefined;
    engine?.close();
    this._changes.complete();
    this._touched.complete();
    this._news.complete();
    super.ngOnDestroy();
  }

  get id(): Maybe<DbxEditorDocumentId> {
    return this._engine?.source.id;
  }

  // MARK: Setup
  /**
   * Opens a document in place of the one that is open. Undo, the selection and everything else start from nothing.
   *
   * A save that is out for the last document still finishes, but it no longer reaches the page. What was unsaved in it is in its backup.
   *
   * @param source - The document. None = close the one that is open.
   */
  setSource(source: Maybe<DbxEditorDocumentSource<D, E, U>>): void {
    this._engine?.close();

    const engine: Maybe<DbxEditorEngine<D, E, U>> =
      source == null
        ? undefined
        : new DbxEditorEngine<D, E, U>({
            source,
            saveMode: this._saveMode,
            backupKeeper: this._backupKeeper,
            onState: (state) => {
              if (this._engine === engine) {
                this.setState(state);
              }
            },
            onChange: (change) => {
              if (this._engine === engine) {
                this._changes.next(change);
              }
            },
            onTouch: (touched) => {
              if (this._engine === engine) {
                this._touched.next(touched);
              }
            },
            onNews: (news) => {
              if (this._engine === engine) {
                this._news.next(news);
              }
            }
          });

    this._engine = engine;
    this.setState(engine?.state ?? initialDbxEditorEngineState<D, E, U>(this._saveMode));
    engine?.open();
  }

  /**
   * Sets when it saves. Changing to `each` saves what is unsaved.
   *
   * @param saveMode - The mode.
   */
  setSaveMode(saveMode: DbxEditorSaveMode): void {
    this._saveMode = saveMode;

    if (this._engine == null) {
      this.patchState({ saveMode });
    } else {
      this._engine.setSaveMode(saveMode);
    }
  }

  /**
   * Sets what keeps the unsaved changes in the browser. It counts for the documents that are opened after it.
   *
   * @param backupKeeper - The keeper. None = they are not kept.
   */
  setBackupKeeper(backupKeeper: Maybe<DbxEditorBackupKeeper<E, U>>): void {
    this._backupKeeper = backupKeeper;
  }

  // MARK: DbxEditorSession
  nodeOf(address: DbxEditorAddress): Maybe<DbxEditorNode> {
    return this._engine?.nodeOf(address);
  }

  reload(): void {
    this._engine?.reload();
  }

  setSelection(addresses: readonly DbxEditorAddress[]): readonly DbxEditorAddress[] {
    return this._engine?.setSelection(addresses) ?? addresses;
  }

  async commit(input: DbxEditorCommitInput<E>): Promise<DbxEditorCommitResult> {
    return this._engine?.commit(input) ?? dbxEditorNotLoaded();
  }

  /**
   * Begins a continuous edit. See `DbxEditorSession.beginDraft`.
   *
   * @param input - Its label and author.
   * @returns The draft.
   * @throws {Error} When there is no document source, since there is nothing to edit.
   */
  beginDraft(input?: Maybe<DbxEditorDraftInput<E>>): DbxEditorDraft<E> {
    if (this._engine == null) {
      throw new Error('DbxEditorStore.beginDraft(): there is no document source.');
    }

    return this._engine.beginDraft(input);
  }

  cancelDraft(): boolean {
    return this._engine?.cancelDraft() ?? false;
  }

  canMove(move: DbxEditorMove): boolean {
    return this._engine?.canMove(move) ?? false;
  }

  refusalOfMove(move: DbxEditorMove): Maybe<DbxEditorRefusal> {
    return this._engine == null ? dbxEditorNotLoaded().refusal : this._engine.refusalOfMove(move);
  }

  async move(move: DbxEditorMove, answerWhen?: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult> {
    return this._engine?.move(move, answerWhen) ?? dbxEditorNotLoaded();
  }

  async undo(): Promise<DbxEditorCommitResult> {
    return this._engine?.undo() ?? dbxEditorNotLoaded();
  }

  async redo(): Promise<DbxEditorCommitResult> {
    return this._engine?.redo() ?? dbxEditorNotLoaded();
  }

  async save(): Promise<DbxEditorCommitResult> {
    return this._engine?.save() ?? dbxEditorNotLoaded();
  }

  async discard(problemId: DbxEditorProblemId): Promise<void> {
    await this._engine?.discard(problemId);
  }

  async restoreBackup(): Promise<DbxEditorCommitResult> {
    return this._engine?.restoreBackup() ?? dbxEditorNotLoaded();
  }

  discardBackup(): void {
    this._engine?.discardBackup();
  }

  async showProposal(entryId?: Maybe<DbxEditorEntryId>): Promise<boolean> {
    return this._engine?.showProposal(entryId) ?? false;
  }

  async accept(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult> {
    return this._engine?.accept(entry) ?? dbxEditorNotLoaded();
  }

  async decline(entry: DbxEditorEntry<E, U>): Promise<DbxEditorDeclineResult> {
    return this._engine?.decline(entry) ?? dbxEditorNotLoaded();
  }

  async revert(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult> {
    return this._engine?.revert(entry) ?? dbxEditorNotLoaded();
  }
}
