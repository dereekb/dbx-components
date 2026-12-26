import { type Maybe, readErrorMessage, type ReadableError, toReadableError, unique } from '@dereekb/util';
import { beginLoading, errorResult, isLoadingStateFinishedLoadingWithDefinedValue, isLoadingStateWithError, type LoadingState, SubscriptionObject } from '@dereekb/rxjs';
import { BehaviorSubject, catchError, EMPTY, type Observable, of } from 'rxjs';
import {
  DEFAULT_DBX_EDITOR_AUTHOR,
  type DbxEditorAddress,
  type DbxEditorApplied,
  type DbxEditorApplyResult,
  type DbxEditorChange,
  type DbxEditorChangeset,
  type DbxEditorConflict,
  type DbxEditorDeclineResult,
  type DbxEditorDocumentSource,
  type DbxEditorEditChange,
  type DbxEditorEntry,
  type DbxEditorEntryId,
  type DbxEditorListedEntry,
  type DbxEditorMove,
  type DbxEditorNode,
  type DbxEditorRefusal,
  type DbxEditorRefused,
  type DbxEditorSaved,
  type DbxEditorSaveRefused,
  type DbxEditorSaveResult,
  type DbxEditorSnapshot,
  dbxEditorRefused
} from './editor';
import { type DbxEditorAnswerWhen, type DbxEditorBackupKeeper, type DbxEditorCommitInput, type DbxEditorCommitResult, type DbxEditorDraft, type DbxEditorDraftInput, type DbxEditorProblem, type DbxEditorProblemId, type DbxEditorSaveMode, type DbxEditorVisitId } from './editor.session';
import {
  type DbxEditorEngineDocumentState,
  type DbxEditorEngineDraft,
  type DbxEditorEngineKnownEntry,
  type DbxEditorEngineOutbox,
  type DbxEditorEnginePast,
  type DbxEditorEngineState,
  type DbxEditorEngineStep,
  type DbxEditorEngineStepId,
  dbxEditorEngineShownDocument,
  dbxEditorEngineWorkingDocument,
  initialDbxEditorEngineState,
  isSameDbxEditorDocument,
  newestDbxEditorSnapshot
} from './editor.engine.state';

/**
 * How many times a save that was answered with a conflict goes out again by itself.
 */
export const DBX_EDITOR_MAX_CONFLICT_RETRIES = 3;

/**
 * The code of the refusal that stands for an `apply` that broke.
 */
export const DBX_EDITOR_APPLY_FAILED_CODE = 'EDITOR_APPLY_FAILED';

/**
 * The refusal of everything that needs a document while there is none.
 *
 * @returns The answer.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function dbxEditorNotLoaded(): DbxEditorRefused {
  return dbxEditorRefused({ code: 'EDITOR_NOT_LOADED', message: 'The document is not loaded yet.' });
}

/**
 * The refusal of taking back something whose place somebody else changed since.
 *
 * @returns The answer.
 *
 * @__NO_SIDE_EFFECTS__
 */
function dbxEditorChangedSince(): DbxEditorRefused {
  return dbxEditorRefused({ code: 'EDITOR_CHANGED_SINCE', message: 'Somebody changed it since, so it stays as it is.' });
}

/**
 * Makes an id that no other person, tab or visit makes.
 *
 * `crypto.randomUUID` is missing on a page that is not served over https.
 *
 * @returns The id.
 */
function makeDbxEditorVisitId(): DbxEditorVisitId {
  const randomPart = () => Math.random().toString(36).slice(2, 12);
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${randomPart()}${randomPart()}`;
}

/**
 * Runs one task after the other. A task that fails does not hold up the next one.
 */
class DbxEditorEngineLane {
  private _last: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T> | T): Promise<T> {
    const next = this._last.then(task);
    this._last = next.catch(() => undefined);
    return next;
  }
}

/**
 * Configuration of a {@link DbxEditorEngine}.
 */
export interface DbxEditorEngineConfig<D, E, U> {
  readonly source: DbxEditorDocumentSource<D, E, U>;
  readonly saveMode: DbxEditorSaveMode;
  /**
   * Keeps the unsaved changes in the browser. None = they are not kept.
   */
  readonly backupKeeper?: Maybe<DbxEditorBackupKeeper<E, U>>;
  /**
   * Called with each new state.
   */
  readonly onState: (state: DbxEditorEngineState<D, E, U>) => void;
  /**
   * Called for each change that is made here, right after it shows.
   */
  readonly onChange: (change: DbxEditorChange<E, U>) => void;
  /**
   * Called with what a change or a step of Undo reached, right after it shows.
   */
  readonly onTouch: (touched: readonly DbxEditorAddress[]) => void;
}

interface DbxEditorEngineRebaseInput<D, E, U> {
  /**
   * The document that goes below the unsaved changes.
   */
  readonly next: DbxEditorSnapshot<D>;
  /**
   * What the document would be if nobody else had changed it. Whatever differs from it is somebody else's.
   */
  readonly expected: D;
  /**
   * Places that may differ from what was expected without being somebody else's.
   */
  readonly own?: Maybe<readonly DbxEditorAddress[]>;
  /**
   * What to start from instead of the current state.
   */
  readonly from?: Maybe<Partial<DbxEditorEngineDocumentState<D, E, U>>>;
}

interface DbxEditorEngineRunInput<E, U> {
  /**
   * Makes the change once it is its turn, on the document as it is then.
   */
  readonly makeChange: () => DbxEditorChange<E, U> | DbxEditorRefused;
  /**
   * The draft it ends.
   */
  readonly draft?: Maybe<DbxEditorEngineDraft<E>>;
  readonly isRedo?: Maybe<boolean>;
  /**
   * The entry it takes back. A step of Undo for the same entry is over then.
   */
  readonly forgetEntry?: Maybe<DbxEditorEntryId>;
  readonly answerWhen?: Maybe<DbxEditorAnswerWhen>;
}

/**
 * What a round of saving came to. No refusal does not mean that everything got through: that shows in what is still unsaved.
 */
interface DbxEditorEngineSendResult {
  readonly refused?: Maybe<DbxEditorRefused>;
  readonly notes: readonly string[];
  /**
   * The proposal is stored nowhere: the save before it still has no answer, or it met too many conflicts.
   */
  readonly isProposalUnsent: boolean;
}

/**
 * The rules of one open document in one editor, with no Angular in it. `DbxEditorStore` makes one for each document source.
 *
 * It works through awaits, so two rules hold everywhere:
 *
 * - There are two lanes. What changes the document runs in one, one at a time, and what talks to the server runs in the other. So editing goes on during a save.
 * - Each thing that happens is published ONCE, with `_patch`. What is worked out before that is never on the page, so nobody sees a state between two others.
 *
 * It outlives its editor for as long as a save is out, so that the backup ends up right.
 */
export class DbxEditorEngine<D, E, U> {
  readonly visit: DbxEditorVisitId = makeDbxEditorVisitId();

  private readonly _edits = new DbxEditorEngineLane();
  private readonly _saves = new DbxEditorEngineLane();
  private readonly _snapshotSub = new SubscriptionObject();
  private readonly _entriesSub = new SubscriptionObject();

  private _state: DbxEditorEngineState<D, E, U>;
  private _idCounter = 0;
  private _hasBackup = false;

  constructor(private readonly _config: DbxEditorEngineConfig<D, E, U>) {
    this._state = initialDbxEditorEngineState<D, E, U>(_config.saveMode);
  }

  get source(): DbxEditorDocumentSource<D, E, U> {
    return this._config.source;
  }

  /**
   * The newest state, also while the store is still telling about an older one.
   *
   * @returns The state.
   */
  get state(): DbxEditorEngineState<D, E, U> {
    return this._state;
  }

  // MARK: Open and close
  /**
   * Begins to load the document and to listen to it.
   */
  open(): void {
    this._subscribeToSnapshots();

    const entries$: Observable<readonly DbxEditorEntry<E, U>[]> = this.source.entries$ ?? of([]);
    this._entriesSub.subscription = entries$.pipe(catchError(() => EMPTY)).subscribe((sourceEntries) => this._patch({ sourceEntries }));

    if (this._config.backupKeeper != null) {
      void this._readBackups(this._config.backupKeeper);
    }
  }

  /**
   * Loads the document again.
   */
  reload(): void {
    this._patch({ loadingState: beginLoading(), loadError: undefined });
    this._subscribeToSnapshots();
  }

  /**
   * Stops listening. A save that is out still finishes, and the backup is written or removed after it.
   */
  close(): void {
    this._snapshotSub.destroy();
    this._entriesSub.destroy();
  }

  setSaveMode(saveMode: DbxEditorSaveMode): void {
    if (saveMode !== this._state.saveMode) {
      this._patch({ saveMode });

      if (saveMode === 'each' && this._state.steps.length > 0) {
        void this._send();
      }
    }
  }

  private _subscribeToSnapshots(): void {
    this._snapshotSub.subscription = this.source.snapshot$.pipe(catchError((error: unknown) => of(errorResult<DbxEditorSnapshot<D>>(toReadableError(error))))).subscribe((x) => this._receiveLoadingState(x));
  }

  private _receiveLoadingState(loadingState: LoadingState<DbxEditorSnapshot<D>>): void {
    if (isLoadingStateFinishedLoadingWithDefinedValue(loadingState) && loadingState.value != null) {
      if (this._state.loadError != null) {
        this._patch({ loadError: undefined });
      }

      void this._receive(loadingState.value);
    } else if (this._state.saved == null) {
      this._patch({ loadingState });
    } else if (isLoadingStateWithError(loadingState)) {
      this._patch({ loadError: loadingState.error }); // the page stays, and the bar tells
    }
  }

  // MARK: State
  /**
   * Publishes what happened. Call it once for each thing that happens, with all of it.
   *
   * @param change - What is different.
   */
  private _patch(change: Partial<DbxEditorEngineState<D, E, U>>): void {
    const before = this._state;
    let next: DbxEditorEngineState<D, E, U> = { ...before, ...change };

    const document = dbxEditorEngineWorkingDocument(next);
    const isDocumentChanged = document !== dbxEditorEngineWorkingDocument(before);

    if (document != null && isDocumentChanged) {
      const selection = next.selection.filter((x) => this.source.nodeOf(document, x) != null);
      next = selection.length === next.selection.length ? next : { ...next, selection };
    }

    if (next.saveError != null && next.outbox == null && next.steps.length === 0) {
      next = { ...next, saveError: undefined }; // there is nothing left to try again
    }

    this._state = next;

    if (next.steps !== before.steps || next.problems !== before.problems || next.outbox !== before.outbox) {
      this._writeBackup();
    }

    this._config.onState(next);

    if (isDocumentChanged) {
      this._refreshDraft();
    }
  }

  private _nextStepId(): DbxEditorEngineStepId {
    this._idCounter += 1;
    return `step-${this._idCounter}`;
  }

  private _workingDocument(): Maybe<D> {
    return dbxEditorEngineWorkingDocument(this._state);
  }

  /**
   * Runs a change. One that breaks counts as refused, so that it can neither stop the lane nor get lost.
   *
   * @param document - The document to run it on.
   * @param change - The change.
   * @returns The answer.
   */
  private async _apply(document: D, change: DbxEditorChange<E, U>): Promise<DbxEditorApplyResult<D, U>> {
    let result: DbxEditorApplyResult<D, U>;

    try {
      result = await this.source.apply({ document, change });
    } catch (e) {
      result = dbxEditorRefused({ code: DBX_EDITOR_APPLY_FAILED_CODE, message: readErrorMessage(e) });
    }

    return result;
  }

  /**
   * The places where two documents differ.
   *
   * @param before - One document.
   * @param after - The other.
   * @returns The places. Empty when the source cannot tell.
   */
  private async _differences(before: D, after: D): Promise<readonly DbxEditorAddress[]> {
    let result: readonly DbxEditorAddress[] = [];

    try {
      const differences = await this.source.diff?.({ before, after });
      result = differences?.map((x) => x.at) ?? [];
    } catch (e) {
      console.error('DbxEditor: the document source could not compare two documents.', e);
    }

    return result;
  }

  // MARK: News
  private _receive(snapshot: DbxEditorSnapshot<D>): Promise<void> {
    return this._edits.run(async () => {
      const { saved, outbox, news } = this._state;

      if (saved == null) {
        this._patch({ saved: snapshot });
      } else if (outbox != null) {
        this._patch({ news: newestDbxEditorSnapshot(news, snapshot) }); // it may be the save that is out
      } else if (snapshot.revision >= saved.revision) {
        this._patch(await this._rebase({ next: snapshot, expected: saved.document }));
      }
    });
  }

  /**
   * Works out what the state is with a document below the unsaved changes, which run again on it. It only computes: the caller publishes the answer.
   *
   * @param input - The document, and what to compare it with.
   * @returns The new state.
   */
  private async _rebase(input: DbxEditorEngineRebaseInput<D, E, U>): Promise<DbxEditorEngineDocumentState<D, E, U>> {
    const { next, expected } = input;
    const from: DbxEditorEngineDocumentState<D, E, U> = { ...this._state, ...input.from };
    const isExpected = isSameDbxEditorDocument(next.document, expected);

    // keep the object that is here when it holds the same, so nothing is drawn again
    const saved: DbxEditorSnapshot<D> = isExpected && next.document !== expected ? { ...next, document: expected } : next;
    let result: DbxEditorEngineDocumentState<D, E, U>;

    if (isExpected && input.from == null && expected === from.saved?.document) {
      result = { saved, steps: from.steps, past: from.past, problems: from.problems };
    } else {
      const isAnythingToCompare = !isExpected && (from.steps.length > 0 || from.past.length > 0);
      const own = new Set(input.own);
      const outside = new Set(isAnythingToCompare ? (await this._differences(expected, next.document)).filter((x) => !own.has(x)) : []);

      const steps: DbxEditorEngineStep<D, E, U>[] = [];
      const lost: DbxEditorProblem<E, U>[] = [];
      let working = saved.document;

      for (const step of from.steps) {
        const answer = await this._apply(working, step.change);

        if (answer.ok) {
          const at = unique(answer.touched.filter((x) => outside.has(x)));
          steps.push({ ...step, applied: answer, replaced: at.length > 0 ? { at, savedAt: next.savedAt, savedBy: next.savedBy } : step.replaced });
          working = answer.document;
        } else {
          lost.push({ id: step.id, change: step.change, refusal: answer.refusal });
        }
      }

      result = { saved, steps, past: this._rebasedPast(from.past, { steps, lost, outside }), problems: [...from.problems, ...lost] };
    }

    return result;
  }

  private _rebasedPast(past: readonly DbxEditorEnginePast<E, U>[], input: { readonly steps: readonly DbxEditorEngineStep<D, E, U>[]; readonly lost: readonly DbxEditorProblem<E, U>[]; readonly outside: ReadonlySet<DbxEditorAddress> }): readonly DbxEditorEnginePast<E, U>[] {
    const touchedBySteps = new Map(input.steps.map((x) => [x.id, x.applied.touched]));
    const lost = new Set(input.lost.map((x) => x.id));

    return past
      .filter((x) => !lost.has(x.stepId))
      .map((x) => {
        const touched = touchedBySteps.get(x.stepId);
        let result = x;

        if (touched != null) {
          result = { ...x, touched };
        } else if (x.entry != null && !x.isOvertaken && x.touched.some((y) => input.outside.has(y))) {
          result = { ...x, isOvertaken: true };
        }

        return result;
      });
  }

  // MARK: Changes
  async commit(input: DbxEditorCommitInput<E>): Promise<DbxEditorCommitResult> {
    const change: DbxEditorEditChange<E> = { type: 'edit', edits: input.edits, by: input.by ?? DEFAULT_DBX_EDITOR_AUTHOR, label: input.label };
    return input.propose ? this._propose(change) : this._run({ makeChange: () => change, answerWhen: input.answerWhen });
  }

  accept(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult> {
    const change: DbxEditorChange<E, U> = { type: 'accept', entry: this._plainEntry(entry), by: DEFAULT_DBX_EDITOR_AUTHOR, label: entry.label };
    return this._run({ makeChange: () => change });
  }

  revert(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult> {
    const change: DbxEditorChange<E, U> = { type: 'revert', entry: this._plainEntry(entry), by: DEFAULT_DBX_EDITOR_AUTHOR, label: entry.label };
    return this._run({ makeChange: () => (this._state.past.some((x) => x.isOvertaken && x.entry?.id === entry.id) ? dbxEditorChangedSince() : change), forgetEntry: entry.id });
  }

  async decline(entry: DbxEditorEntry<E, U>): Promise<DbxEditorDeclineResult> {
    return (await this.source.decline?.(this._plainEntry(entry))) ?? dbxEditorRefused({ code: 'EDITOR_CANNOT_DECLINE', message: 'Proposals cannot be declined here.' });
  }

  canMove(move: DbxEditorMove): boolean {
    const document = this._workingDocument();
    return document != null && (this.source.editsForMove?.(document, move)?.length ?? 0) > 0;
  }

  async move(move: DbxEditorMove, answerWhen?: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult> {
    await this.commitDraft();

    return this._run({
      answerWhen,
      makeChange: () => {
        const document = this._workingDocument();
        const edits = document == null ? undefined : this.source.editsForMove?.(document, move);
        const label = document == null ? undefined : this.source.nodeOf(document, move.address)?.label;
        return edits?.length ? { type: 'edit', edits, by: DEFAULT_DBX_EDITOR_AUTHOR, label: label ? `Move ${label}` : 'Move' } : dbxEditorRefused({ code: 'EDITOR_CANNOT_MOVE', message: 'It cannot go there.', at: move.address });
      }
    });
  }

  nodeOf(address: DbxEditorAddress): Maybe<DbxEditorNode> {
    const document = dbxEditorEngineShownDocument(this._state);
    return document == null ? undefined : this.source.nodeOf(document, address);
  }

  /**
   * An entry without what the editor added for the list.
   *
   * @param entry - The entry, as listed or as the source gave it.
   * @returns The entry.
   */
  private _plainEntry(entry: DbxEditorListedEntry<E, U>): DbxEditorEntry<E, U> {
    const { replaced: _replaced, isWaiting: _isWaiting, ...plain } = entry;
    return plain;
  }

  private async _run(input: DbxEditorEngineRunInput<E, U>): Promise<DbxEditorCommitResult> {
    const made = await this._edits.run(() => this._makeStep(input));
    return 'ok' in made ? made : this._answerForStep(made, input.answerWhen);
  }

  private async _makeStep(input: DbxEditorEngineRunInput<E, U>): Promise<DbxEditorEngineStep<D, E, U> | DbxEditorRefused> {
    const document = this._workingDocument();
    let result: DbxEditorEngineStep<D, E, U> | DbxEditorRefused;

    if (document == null) {
      result = dbxEditorNotLoaded();
    } else {
      const change = input.makeChange();
      const answer = 'ok' in change ? change : await this._apply(document, change);

      // the draft ends together with the change, so nothing jumps back
      const isDraftOver = input.draft != null && this._state.draft?.draft === input.draft;
      const future = input.isRedo ? this._state.future.slice(0, -1) : [];

      if ('ok' in change || !answer.ok) {
        result = answer as DbxEditorRefused;

        // a draft that broke stays open, since what was typed is only there
        if (isDraftOver && result.refusal.code !== DBX_EDITOR_APPLY_FAILED_CODE) {
          this._patch({ draft: undefined });
        } else if (input.isRedo && result.refusal.code !== DBX_EDITOR_APPLY_FAILED_CODE) {
          this._patch({ future });
        }
      } else {
        const step: DbxEditorEngineStep<D, E, U> = { id: this._nextStepId(), change, applied: answer };
        const past = this._state.past.filter((x) => input.forgetEntry == null || x.entry?.id !== input.forgetEntry);

        this._patch({
          ...(isDraftOver ? { draft: undefined } : undefined),
          steps: [...this._state.steps, step],
          past: [...past, { stepId: step.id, change, touched: answer.touched }],
          future,
          replacedBySave: []
        });
        this._config.onChange(change);
        this._config.onTouch(answer.touched);
        result = step;
      }
    }

    return result;
  }

  private async _answerForStep(step: DbxEditorEngineStep<D, E, U>, answerWhen: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult> {
    const sending = this._state.saveMode === 'each' ? this._send() : undefined;
    const sent = answerWhen === 'shown' ? undefined : await sending;
    const problem = this._state.problems.find((x) => x.id === step.id);
    const notes = [...(step.applied.notes ?? []), ...(sent?.notes ?? [])];

    return problem == null ? { ok: true, touched: step.applied.touched, isSaved: !this._state.steps.some((x) => x.id === step.id), ...(notes.length > 0 ? { notes } : undefined) } : { ok: false, refusal: problem.refusal };
  }

  private async _propose(change: DbxEditorEditChange<E>): Promise<DbxEditorCommitResult> {
    const answer = await this._edits.run(() => {
      const document = this._state.saved?.document;
      return document == null ? dbxEditorNotLoaded() : this._apply(document, change);
    });

    let result: DbxEditorCommitResult;

    if (answer.ok) {
      const sent = await this._send(change);

      if (sent.refused != null) {
        result = sent.refused;
      } else if (sent.isProposalUnsent) {
        result = dbxEditorRefused({ code: 'EDITOR_PROPOSAL_NOT_SENT', message: 'The proposal was not sent, since a save did not get through. Propose it again.' });
      } else {
        result = { ok: true, touched: answer.touched, isSaved: this._state.outbox == null, notes: answer.notes };
      }
    } else {
      result = answer;
    }

    return result;
  }

  // MARK: Undo and redo
  async undo(): Promise<DbxEditorCommitResult> {
    this.cancelDraft();
    const made = await this._edits.run(() => this._undoLast());
    return 'ok' in made ? made : this._answerForStep(made, 'shown');
  }

  redo(): Promise<DbxEditorCommitResult> {
    this.cancelDraft();
    return this._run({
      isRedo: true,
      answerWhen: 'shown',
      makeChange: () => this._state.future.at(-1) ?? dbxEditorRefused({ code: 'EDITOR_NOTHING_TO_REDO', message: 'There is nothing to redo.' })
    });
  }

  private async _undoLast(): Promise<DbxEditorCommitResult | DbxEditorEngineStep<D, E, U>> {
    const { steps, saved, outbox } = this._state;
    const last = this._state.past.at(-1);
    const past = this._state.past.slice(0, -1);
    let result: DbxEditorCommitResult | DbxEditorEngineStep<D, E, U>;

    if (last == null || saved == null) {
      result = dbxEditorRefused({ code: 'EDITOR_NOTHING_TO_UNDO', message: 'There is nothing to undo.' });
    } else {
      const step = steps.find((x) => x.id === last.stepId);

      if (step != null && !outbox?.stepIds.includes(step.id)) {
        // it was never sent, so take it out and run the later ones again
        const rebased = await this._rebase({ next: saved, expected: saved.document, from: { past, steps: steps.filter((x) => x !== step) } });
        this._patch({ ...rebased, future: [...this._state.future, last.change] });
        this._config.onTouch(step.applied.touched);
        result = { ok: true, touched: step.applied.touched, isSaved: this._state.steps.length === 0 };
      } else {
        // it is stored, or was sent and may be. Only a revert can take it back
        result = await this._takeBack(last, step);
      }
    }

    return result;
  }

  private async _takeBack(last: DbxEditorEnginePast<E, U>, step: Maybe<DbxEditorEngineStep<D, E, U>>): Promise<DbxEditorRefused | DbxEditorEngineStep<D, E, U>> {
    const { change: lastChange } = last;
    const entry = last.entry ?? (step == null ? undefined : this._entryForStep(step));
    const document = this._workingDocument();
    const past = this._state.past.slice(0, -1);
    let result: DbxEditorRefused | DbxEditorEngineStep<D, E, U>;

    if (document == null || entry == null) {
      result = dbxEditorNotLoaded();
    } else {
      // an app may keep one row for each entry, which cannot be taken back twice. So taking back a revert makes its edits again
      const change: DbxEditorChange<E, U> = lastChange.type === 'revert' ? { type: 'edit', edits: lastChange.entry.edits, by: DEFAULT_DBX_EDITOR_AUTHOR, label: lastChange.label } : { type: 'revert', entry, by: DEFAULT_DBX_EDITOR_AUTHOR, label: lastChange.label };
      const answer = last.isOvertaken ? dbxEditorChangedSince() : await this._apply(document, change);

      if (answer.ok) {
        const revert: DbxEditorEngineStep<D, E, U> = { id: this._nextStepId(), change, applied: answer, takesBack: last.stepId };
        const redo: DbxEditorChange<E, U> = lastChange.type === 'accept' ? { type: 'edit', edits: lastChange.entry.edits, by: DEFAULT_DBX_EDITOR_AUTHOR, label: lastChange.label } : lastChange;

        this._patch({ past, steps: [...this._state.steps, revert], future: [...this._state.future, redo], replacedBySave: [] });
        this._config.onChange(change);
        this._config.onTouch(answer.touched);
        result = revert;
      } else {
        // the step is used up, so the next Undo goes on. One that only broke can be tried again
        if (answer.refusal.code !== DBX_EDITOR_APPLY_FAILED_CODE) {
          this._patch({ past });
        }

        result = answer;
      }
    }

    return result;
  }

  private _entryForStep(step: DbxEditorEngineStep<D, E, U>): DbxEditorEntry<E, U> {
    const { change } = step;
    return { id: step.id, state: 'applied', by: change.by, label: change.label, edits: change.type === 'edit' ? change.edits : change.entry.edits, undo: step.applied.undo };
  }

  // MARK: Saving
  async save(): Promise<DbxEditorCommitResult> {
    await this.commitDraft();
    const before = await this._edits.run(() => this._state.steps);
    const sent = await this._send();
    const unsaved = new Set(this._state.steps.map((x) => x.id));
    let result: DbxEditorCommitResult;

    if (sent.refused == null) {
      result = { ok: true, touched: unique(before.flatMap((x) => x.applied.touched)), isSaved: this._state.outbox == null && !before.some((x) => unsaved.has(x.id)), ...(sent.notes.length > 0 ? { notes: sent.notes } : undefined) };
    } else {
      result = sent.refused;
    }

    return result;
  }

  /**
   * Sends what is unsaved, one changeset at a time. The one that got no answer always goes first, with its own id.
   *
   * What is made meanwhile is left for the next call, which every change in `each` mode makes itself.
   *
   * @param proposal - A change to send as a proposal instead.
   * @returns What came of it.
   */
  private _send(proposal?: Maybe<DbxEditorEditChange<E>>): Promise<DbxEditorEngineSendResult> {
    return this._saves.run(async () => {
      // a proposal goes alone. It must not take along what a person has not saved yet
      const wanted = new Set(proposal == null ? (await this._edits.run(() => this._state.steps)).map((x) => x.id) : []);
      const notes: string[] = [];
      let proposals: readonly DbxEditorEditChange<E>[] = proposal == null ? [] : [proposal];
      let refused: Maybe<DbxEditorRefused>;
      let conflicts = 0;
      let isGoing = true;

      while (isGoing) {
        const outbox = await this._edits.run(() => this._fillOutbox(wanted, proposals[0]));

        if (outbox == null) {
          isGoing = false;
        } else {
          proposals = proposals.filter((x) => x !== outbox.changeset.changes[0]);
          this._patch({ isSending: true, saveError: undefined });
          const answer = await this._save(outbox.changeset);

          if (answer == null) {
            isGoing = false; // the outbox stays, and goes first the next time
          } else {
            await this._edits.run(() => this._settle(outbox, answer));

            if (answer.ok) {
              conflicts = 0;
              notes.push(...(answer.notes ?? []));
            } else if ('conflict' in answer) {
              conflicts += 1;
              proposals = outbox.changeset.propose ? [outbox.changeset.changes[0] as DbxEditorEditChange<E>, ...proposals] : proposals;

              if (conflicts > DBX_EDITOR_MAX_CONFLICT_RETRIES) {
                this._patch({ saveError: { code: 'EDITOR_CONFLICT', message: 'Somebody else keeps saving this document. Save again.' } });
                isGoing = false;
              }
            } else {
              conflicts = 0;
              refused = { ok: false, refusal: answer.refusal };
              isGoing = this._state.saveMode === 'each' && !outbox.changeset.propose;
            }
          }
        }
      }

      if (this._state.isSending) {
        this._patch({ isSending: false });
      }

      return { refused, notes, isProposalUnsent: proposals.length > 0 };
    });
  }

  /**
   * Decides what goes out next, unless something is out already.
   *
   * @param wanted - The steps that may go out.
   * @param proposal - What to send instead of them.
   * @returns What is out now. None = there is nothing to send.
   */
  private _fillOutbox(wanted: ReadonlySet<DbxEditorEngineStepId>, proposal: Maybe<DbxEditorEditChange<E>>): Maybe<DbxEditorEngineOutbox<E, U>> {
    const { outbox, saved, saveMode } = this._state;

    if (outbox == null && saved != null) {
      const unsaved = proposal == null ? this._state.steps.filter((x) => wanted.has(x.id)) : [];
      const steps = saveMode === 'each' ? unsaved.slice(0, 1) : unsaved;
      const changes = proposal == null ? steps.map((x) => x.change) : [proposal];

      if (changes.length > 0) {
        this._idCounter += 1;
        const changeset: DbxEditorChangeset<E, U> = { id: `${this.visit}-${this._idCounter}`, baseRevision: saved.revision, changes, ...(proposal == null ? undefined : { propose: true }) };
        this._patch({ outbox: { changeset, stepIds: steps.map((x) => x.id) } });
      }
    }

    return this._state.outbox;
  }

  private async _save(changeset: DbxEditorChangeset<E, U>): Promise<Maybe<DbxEditorSaveResult<D, E, U>>> {
    let result: Maybe<DbxEditorSaveResult<D, E, U>>;

    try {
      result = await this.source.save(changeset);
    } catch (e) {
      this._patch({ saveError: this._readableError(e) });
    }

    return result;
  }

  private _readableError(e: unknown): ReadableError {
    return { code: 'EDITOR_SAVE_FAILED', ...toReadableError(e), message: readErrorMessage(e) };
  }

  /**
   * Works the answer of a save into the state: the answer first, and then the news that waited for it. Only so is it clear who changed what.
   *
   * @param outbox - What was sent.
   * @param answer - The answer.
   */
  private async _settle(outbox: DbxEditorEngineOutbox<E, U>, answer: DbxEditorSaveResult<D, E, U>): Promise<void> {
    if (answer.ok) {
      await this._settleSaved(outbox, answer);
    } else {
      await this._settleNotSaved(outbox, answer);
    }
  }

  private async _settleSaved(outbox: DbxEditorEngineOutbox<E, U>, answer: DbxEditorSaved<D, E, U>): Promise<void> {
    const { steps, past, known } = this._state;
    const saved = this._state.saved as DbxEditorSnapshot<D>;
    const sent = steps.filter((x) => outbox.stepIds.includes(x.id));
    const entries = new Map<DbxEditorEngineStepId, DbxEditorEntry<E, U>>(
      sent.map((step, i) => {
        const entry: DbxEditorEntry<E, U> = answer.entries?.[i] ?? { ...this._entryForStep(step), id: `${outbox.changeset.id}/${i}`, at: answer.snapshot.savedAt };
        return [step.id, { ...entry, undo: entry.undo ?? step.applied.undo }];
      })
    );

    const nowKnown: Record<DbxEditorEntryId, DbxEditorEngineKnownEntry<U>> = { ...known };
    sent.forEach((x) => {
      const entry = entries.get(x.id) as DbxEditorEntry<E, U>;
      nowKnown[entry.id] = { undo: entry.undo, replaced: x.replaced };
    });

    const from: Partial<DbxEditorEngineDocumentState<D, E, U>> = {
      past: past.map((x) => (entries.has(x.stepId) ? { ...x, entry: entries.get(x.stepId) } : x)),
      // a revert that was made before the answer now names the entry it takes back
      steps: steps
        .filter((x) => !entries.has(x.id))
        .map((x) => {
          const entry = x.takesBack == null ? undefined : entries.get(x.takesBack);
          return entry != null && x.change.type === 'revert' ? { ...x, change: { ...x.change, entry } } : x;
        })
    };

    const rebased = await this._rebase({
      next: newestDbxEditorSnapshot(saved, answer.snapshot),
      // compare with the document that was expected, not with the one before the save. Otherwise the editor's own edit looks like somebody else's
      expected: sent.at(-1)?.applied.document ?? saved.document,
      own: sent.filter((x) => x.applied.isFinishedBySave).flatMap((x) => x.applied.touched),
      from
    });

    this._patch({ ...(await this._withNews(rebased)), outbox: undefined, news: undefined, known: nowKnown, replacedBySave: sent.flatMap((x) => (x.replaced ? [x.replaced] : [])) });
  }

  private async _settleNotSaved(outbox: DbxEditorEngineOutbox<E, U>, answer: DbxEditorConflict<D> | DbxEditorSaveRefused): Promise<void> {
    const { steps, past, problems } = this._state;
    const saved = this._state.saved as DbxEditorSnapshot<D>;

    // nothing was stored, so a change and its own revert cancel out
    const undone = new Set(steps.flatMap((x) => (x.takesBack != null && outbox.stepIds.includes(x.takesBack) ? [x.id, x.takesBack] : [])));
    const rest = steps.filter((x) => !undone.has(x.id));
    let rebased: DbxEditorEngineDocumentState<D, E, U>;

    if ('conflict' in answer) {
      rebased = await this._rebase({ next: newestDbxEditorSnapshot(saved, answer.conflict), expected: saved.document, from: { steps: rest } });
    } else {
      const badId = outbox.stepIds[answer.index] ?? outbox.stepIds[0]; // a wrong index must not send the same changes forever
      const bad = rest.find((x) => x.id === badId);
      const from: Partial<DbxEditorEngineDocumentState<D, E, U>> = bad == null ? { steps: rest } : { steps: rest.filter((x) => x !== bad), past: past.filter((x) => x.stepId !== badId), problems: [...problems, { id: bad.id, change: bad.change, refusal: answer.refusal }] };
      rebased = await this._rebase({ next: saved, expected: saved.document, from });
    }

    this._patch({ ...(await this._withNews(rebased)), outbox: undefined, news: undefined });
  }

  private async _withNews(state: DbxEditorEngineDocumentState<D, E, U>): Promise<DbxEditorEngineDocumentState<D, E, U>> {
    const { news } = this._state;
    const { saved } = state;
    return news != null && saved != null && news.revision >= saved.revision ? this._rebase({ next: news, expected: saved.document, from: state }) : state;
  }

  // MARK: Draft
  beginDraft(input?: Maybe<DbxEditorDraftInput<E>>): DbxEditorDraft<E> {
    const previous = this._state.draft;
    void this.commitDraft();

    const draft: DbxEditorEngineDraft<E> = { label: input?.label, by: input?.by ?? DEFAULT_DBX_EDITOR_AUTHOR, refusal$: new BehaviorSubject<Maybe<DbxEditorRefusal>>(undefined), isDirty: false, isRunning: previous != null };
    this._patch({ draft: { draft, document: previous?.document } });

    if (previous != null) {
      // the preview of the last one stays on show until its change is made, which is before this in the lane
      void this._edits.run(() => {
        draft.isRunning = false;

        if (this._state.draft?.draft === draft) {
          this._patch({ draft: { draft } });
          this._previewDraft(draft);
        }
      });
    }

    return {
      refusal$: draft.refusal$.asObservable(),
      update: (edits) => {
        if (this._isOpen(draft)) {
          draft.edits = edits;
          draft.isDirty = true;
          this._previewDraft(draft);
        }
      },
      commit: (answerWhen) => this._commitDraft(draft, answerWhen),
      cancel: () => {
        if (this._state.draft?.draft === draft) {
          this.cancelDraft();
        }
      }
    };
  }

  cancelDraft(): boolean {
    const draft = this._state.draft?.draft;
    const isOpen = draft != null && draft.answer == null;

    if (isOpen) {
      this._patch({ draft: undefined });
      draft.refusal$.complete();
    }

    return isOpen;
  }

  async commitDraft(): Promise<void> {
    const draft = this._state.draft?.draft;

    if (draft != null) {
      await this._commitDraft(draft);
    }
  }

  private _isOpen(draft: DbxEditorEngineDraft<E>): boolean {
    return this._state.draft?.draft === draft && draft.answer == null;
  }

  private _commitDraft(draft: DbxEditorEngineDraft<E>, answerWhen?: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult> {
    let answer = draft.answer;

    if (answer == null) {
      const { edits, label, by } = draft;

      if (this._state.draft?.draft !== draft) {
        answer = Promise.resolve(dbxEditorRefused({ code: 'EDITOR_DRAFT_IS_OVER', message: 'That edit was dropped.' }));
      } else if (edits?.length) {
        answer = this._run({ makeChange: () => ({ type: 'edit', edits, by, label }), draft, answerWhen }).then((x) => {
          if (this._state.draft?.draft === draft) {
            draft.answer = undefined; // it broke, so it is still open and can be committed again
          } else {
            draft.refusal$.complete();
          }

          return x;
        });
      } else {
        answer = Promise.resolve<DbxEditorCommitResult>({ ok: true, touched: [], isSaved: this._state.steps.length === 0 });
        this._patch({ draft: undefined });
        draft.refusal$.complete();
      }

      draft.answer = answer;
    }

    return answer;
  }

  private _refreshDraft(): void {
    const draft = this._state.draft?.draft;

    if (draft?.edits != null && this._isOpen(draft)) {
      draft.isDirty = true;
      this._previewDraft(draft);
    }
  }

  /**
   * Asks for a preview of the newest edits, unless one is being worked out. That one asks again when it is done.
   *
   * @param draft - The draft.
   */
  private _previewDraft(draft: DbxEditorEngineDraft<E>): void {
    const below = this._workingDocument();

    if (below != null && draft.edits != null && draft.isDirty && !draft.isRunning && this._isOpen(draft)) {
      draft.isDirty = false;
      draft.isRunning = true;

      void this._apply(below, { type: 'edit', edits: draft.edits, by: draft.by, label: draft.label }).then((answer) => {
        draft.isRunning = false;

        if (this._isOpen(draft)) {
          if (below !== this._workingDocument()) {
            draft.isDirty = true; // it is a preview of an older document
          } else if (answer.ok) {
            draft.refusal$.next(undefined);
            this._patch({ draft: { draft, document: answer.document } });
          } else {
            draft.refusal$.next(answer.refusal); // the last ones that fit stay on show
          }

          this._previewDraft(draft);
        }
      });
    }
  }

  // MARK: Selection and problems
  setSelection(addresses: readonly DbxEditorAddress[]): readonly DbxEditorAddress[] {
    const unknown = addresses.filter((x) => this.nodeOf(x) == null);

    if (unknown.length === 0) {
      this._patch({ selection: unique(addresses) });
    }

    return unknown;
  }

  discard(problemId: DbxEditorProblemId): Promise<void> {
    return this._edits.run(() => this._patch({ problems: this._state.problems.filter((x) => x.id !== problemId) }));
  }

  // MARK: Backup
  private async _readBackups(backupKeeper: DbxEditorBackupKeeper<E, U>): Promise<void> {
    const backups = await backupKeeper.read(this.source.id);
    this._patch({ backups: backups.filter((x) => x.visit !== this.visit && x.changes.length > 0) });
  }

  private _writeBackup(): void {
    const { backupKeeper } = this._config;
    const { saved, steps, problems, outbox } = this._state;
    const changes = [...steps, ...problems].map((x) => x.change);

    if (backupKeeper != null && saved != null) {
      if (changes.length > 0) {
        const count = outbox?.stepIds.length ?? 0;
        const sent = outbox != null && count > 0 ? { id: outbox.changeset.id, baseRevision: outbox.changeset.baseRevision, count } : undefined;

        this._hasBackup = true;
        backupKeeper.write(this.source.id, { visit: this.visit, baseRevision: saved.revision, at: new Date(), changes, sent });
      } else if (this._hasBackup) {
        this._hasBackup = false;
        backupKeeper.remove(this.source.id, this.visit);
      }
    }
  }

  discardBackup(): void {
    const [backup, ...backups] = this._state.backups;

    if (backup != null) {
      this._patch({ backups });
      this._config.backupKeeper?.remove(this.source.id, backup.visit);
    }
  }

  async restoreBackup(): Promise<DbxEditorCommitResult> {
    const { saved, backups } = this._state;
    const [backup] = backups;
    let result: DbxEditorCommitResult;

    if (saved == null) {
      result = dbxEditorNotLoaded();
    } else if (backup == null) {
      result = dbxEditorRefused({ code: 'EDITOR_NO_BACKUP', message: 'There is nothing to restore.' });
    } else {
      const { sent } = backup;
      let changes = backup.changes;
      let failure: Maybe<DbxEditorRefused>;

      // it was sent and may have been stored, so ask with the same id before anything else
      if (sent != null && saved.revision !== sent.baseRevision) {
        try {
          const answer = await this._saves.run(() => this.source.save({ id: sent.id, baseRevision: sent.baseRevision, changes: changes.slice(0, sent.count) }));

          if (answer.ok) {
            await this._receive(answer.snapshot);
            changes = changes.slice(sent.count);
          }
        } catch (e) {
          failure = dbxEditorRefused({ code: 'EDITOR_BACKUP_NOT_CHECKED', message: readErrorMessage(e) }); // the offer stays
        }
      }

      result = failure ?? (await this._restore(backup.visit, changes));
    }

    return result;
  }

  private async _restore(visit: DbxEditorVisitId, changes: readonly DbxEditorChange<E, U>[]): Promise<DbxEditorCommitResult> {
    const touched = await this._edits.run(async () => {
      const applied: DbxEditorApplied<D, U>[] = [];
      const steps = [...this._state.steps];
      const past = [...this._state.past];
      const problems = [...this._state.problems];
      let working = this._workingDocument() as D;

      for (const change of changes) {
        const id = this._nextStepId();
        const answer = await this._apply(working, change);

        if (answer.ok) {
          steps.push({ id, change, applied: answer });
          past.push({ stepId: id, change, touched: answer.touched });
          applied.push(answer);
          working = answer.document;
        } else {
          problems.push({ id, change, refusal: answer.refusal });
        }
      }

      this._patch({ steps, past, problems, future: [], replacedBySave: [], backups: this._state.backups.filter((x) => x.visit !== visit) });
      this._config.backupKeeper?.remove(this.source.id, visit); // after this visit kept them itself
      return unique(applied.flatMap((x) => x.touched));
    });

    if (this._state.saveMode === 'each') {
      await this._send();
    }

    return { ok: true, touched, isSaved: this._state.steps.length === 0 };
  }
}
