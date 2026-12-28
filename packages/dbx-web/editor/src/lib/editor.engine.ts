import { areEqualPOJOValues, type Maybe, readErrorMessage, type ReadableError, toReadableError, unique } from '@dereekb/util';
import { beginLoading, errorResult, isLoadingStateFinishedLoadingWithDefinedValue, isLoadingStateWithError, type LoadingState, SubscriptionObject } from '@dereekb/rxjs';
import { BehaviorSubject, catchError, EMPTY, type Observable, of } from 'rxjs';
import {
  DEFAULT_DBX_EDITOR_AUTHOR,
  type DbxEditorAddress,
  type DbxEditorApplyResult,
  type DbxEditorChange,
  type DbxEditorChangeset,
  type DbxEditorConflict,
  type DbxEditorDeclineResult,
  type DbxEditorDifference,
  type DbxEditorDocumentSource,
  type DbxEditorEditChange,
  type DbxEditorEntry,
  type DbxEditorEntryId,
  type DbxEditorListedDifference,
  type DbxEditorListedEntry,
  type DbxEditorMove,
  type DbxEditorNode,
  type DbxEditorReplaced,
  type DbxEditorRefusal,
  type DbxEditorRefused,
  type DbxEditorSaved,
  type DbxEditorSaveRefused,
  type DbxEditorSaveResult,
  type DbxEditorSnapshot,
  type DbxEditorUndone,
  dbxEditorRefused
} from './editor';
import {
  type DbxEditorAnswerWhen,
  type DbxEditorBackup,
  type DbxEditorBackupKeeper,
  type DbxEditorBackupSent,
  type DbxEditorCommitInput,
  type DbxEditorCommitResult,
  type DbxEditorDraft,
  type DbxEditorDraftInput,
  type DbxEditorProblem,
  type DbxEditorProblemId,
  type DbxEditorSaveMode,
  type DbxEditorVisitId
} from './editor.session';
import {
  type DbxEditorEngineDocumentState,
  type DbxEditorEngineDraft,
  type DbxEditorEngineFuture,
  type DbxEditorEngineKnownEntry,
  type DbxEditorEngineOutbox,
  type DbxEditorEnginePast,
  type DbxEditorEngineRecords,
  type DbxEditorEngineState,
  type DbxEditorEngineStep,
  type DbxEditorEngineStepId,
  dbxEditorEnginePendingEntries,
  dbxEditorEngineShownDocument,
  dbxEditorEngineWorkingDocument,
  mapDbxEditorEngineRecords,
  initialDbxEditorEngineState,
  isSameDbxEditorDocument,
  newestDbxEditorSnapshot,
  withoutClosedDbxEditorEngineTrials
} from './editor.engine.state';
import { dbxEditorLandingsOf } from './editor.landing';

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
 * The refusal of taking back something that is taken back already.
 *
 * @returns The answer.
 *
 * @__NO_SIDE_EFFECTS__
 */
function dbxEditorTakenBackAlready(): DbxEditorRefused {
  return dbxEditorRefused({ code: 'EDITOR_TAKEN_BACK_ALREADY', message: 'It was taken back already.' });
}

/**
 * What is left of a backup when nothing of what was sent is stored. A sent change and the one that takes it back cancel out then, as in an open editor.
 *
 * @param backup - The backup.
 * @returns The changes to run again, in order.
 */
function dbxEditorBackupChangesNotStored<E, U>(backup: DbxEditorBackup<E, U>): readonly DbxEditorChange<E, U>[] {
  const cancelled = new Set(backup.sent?.takenBack?.flatMap((x) => [x.index, x.sentIndex]));
  return backup.changes.filter((_, i) => !cancelled.has(i));
}

/**
 * What is left of a backup when everything that was sent is stored. A change that takes a stored one back named a step of the closed editor, and now names the entry that the step became.
 *
 * @param backup - The backup.
 * @param sent - What was sent.
 * @param answer - What the save of it came to.
 * @returns The changes to run again, in order.
 */
function dbxEditorBackupChangesAfterSave<D, E, U>(backup: DbxEditorBackup<E, U>, sent: DbxEditorBackupSent, answer: DbxEditorSaved<D, E, U>): readonly DbxEditorChange<E, U>[] {
  // what makes something again took back an entry that was known before, so it names the right one already
  const sentIndexes = new Map(sent.takenBack?.flatMap((x) => (x.isRemake ? [] : [[x.index, x.sentIndex] as const])));

  return backup.changes.slice(sent.count).map((change, i) => {
    const sentIndex = sentIndexes.get(sent.count + i);
    let result = change;

    if (sentIndex != null && change.type === 'revert') {
      const entry = answer.entries?.[sentIndex] ?? { ...change.entry, id: `${sent.id}/${sentIndex}`, at: answer.snapshot.savedAt };
      result = { ...change, entry: { ...entry, undo: entry.undo ?? change.entry.undo } };
    }

    return result;
  });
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
  /**
   * Called with what somebody else changed, right after it shows.
   */
  readonly onNews: (news: DbxEditorReplaced) => void;
}

/**
 * What the state is with another document below the unsaved changes, and what somebody else changed in it.
 */
interface DbxEditorEngineRebased<D, E, U> {
  readonly state: DbxEditorEngineDocumentState<D, E, U>;
  readonly news: readonly DbxEditorReplaced[];
}

/**
 * What came of the unsaved steps when they ran again.
 */
interface DbxEditorEngineRerun<D, E, U> {
  readonly steps: readonly DbxEditorEngineStep<D, E, U>[];
  /**
   * Those that no longer fit.
   */
  readonly lost: readonly DbxEditorProblem<E, U>[];
  /**
   * Those that had nothing left to do.
   */
  readonly done: readonly DbxEditorEngineStepId[];
}

/**
 * The change that leads back from a step.
 */
interface DbxEditorEngineBack<E, U> {
  readonly ok: true;
  readonly change: DbxEditorChange<E, U>;
  /**
   * What it does, for the step after it. It differs from `change` when the app answered its own change for making something again.
   */
  readonly meaning: DbxEditorChange<E, U>;
  readonly isRemake: boolean;
}

interface DbxEditorEngineGoBackInput<D, E, U> {
  /**
   * The step to go back from. None = it was never sent, so there is only something to make again.
   */
  readonly from: Maybe<DbxEditorEnginePast<E, U>>;
  readonly back: DbxEditorEngineBack<E, U> | DbxEditorRefused;
  /**
   * What the state is when it was refused. The step is used up then, so that the next press goes on.
   */
  readonly usedUp: Partial<DbxEditorEngineState<D, E, U>>;
  /**
   * What the state is with the new step in it.
   */
  readonly made: (record: DbxEditorEnginePast<E, U>) => Partial<DbxEditorEngineState<D, E, U>>;
}

interface DbxEditorEngineOverNewsInput<D, E, U> {
  /**
   * What was saved.
   */
  readonly sent: readonly DbxEditorEngineStep<D, E, U>[];
  /**
   * The document that the save should have led to.
   */
  readonly expected: D;
  /**
   * The document that came back.
   */
  readonly next: DbxEditorSnapshot<D>;
}

/**
 * What a save came to on the document that it went over.
 */
interface DbxEditorEngineOverNews<D, E, U> {
  /**
   * The steps that were sent, with what they went over.
   */
  readonly steps: readonly DbxEditorEngineStep<D, E, U>[];
  /**
   * The document with them in it, on that of somebody else.
   */
  readonly expected: D;
  readonly news: readonly DbxEditorReplaced[];
}

/**
 * What the answer of a save says about each step that was sent.
 */
type DbxEditorEngineSavedSteps<E, U> = ReadonlyMap<DbxEditorEngineStepId, DbxEditorUndone<E, U>>;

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
  private _trialCounter = 0;
  private _hasBackup = false;
  private _isClosed = false;
  private _isTrying = false;
  private _isComparing = false;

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
   * Stops listening. An open draft is made a change first. A save that is out still finishes, and the backup is written or removed after it.
   */
  close(): void {
    void this.commitDraft(); // what somebody types or drags right now is unsaved work like the rest
    this._isClosed = true;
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

    const isPendingChanged = next.steps !== before.steps || next.sourceEntries !== before.sourceEntries;

    if (isPendingChanged || next.trials !== before.trials) {
      next = withoutClosedDbxEditorEngineTrials(next);
    }

    if (next.steps.length === 0 && next.differences.length > 0) {
      next = { ...next, differences: [] };
    }

    this._state = next;

    if (next.steps !== before.steps || next.problems !== before.problems || next.outbox !== before.outbox) {
      this._writeBackup();
    }

    this._config.onState(next);

    if (isDocumentChanged) {
      this._refreshDraft();
    }

    if (isDocumentChanged || isPendingChanged) {
      void this._tryProposals();
    }

    if (isDocumentChanged || next.saved !== before.saved) {
      void this._compareWithSaved();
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
    return (await this._diff(before, after)).map((x) => x.at);
  }

  private async _diff(before: D, after: D): Promise<readonly DbxEditorDifference[]> {
    let result: readonly DbxEditorDifference[] = [];

    try {
      result = (await this.source.diff?.({ before, after })) ?? [];
    } catch (e) {
      console.error('DbxEditor: the document source could not compare two documents.', e);
    }

    return result;
  }

  // MARK: Comparing with the saved document
  /**
   * Finds out what the unsaved changes make different. While it does, newer documents may come, so it goes on until it is up to date.
   */
  private async _compareWithSaved(): Promise<void> {
    if (!this._isComparing && this.source.diff != null) {
      this._isComparing = true;

      try {
        let compared: Maybe<{ readonly before: D; readonly after: D }>;
        const next = () => {
          const { saved, steps } = this._state;
          const after = this._workingDocument();
          const isUpToDate = saved == null || after == null || steps.length === 0 || (saved.document === compared?.before && after === compared.after);
          return this._isClosed || isUpToDate ? undefined : { before: saved.document, after };
        };
        let comparison = next();

        while (comparison != null) {
          const { before, after } = comparison;
          const differences = (await this._diff(before, after)).map((x) => this._listedDifference(x, before, after));
          compared = comparison;
          comparison = next();

          if (comparison == null && this._state.steps.length > 0) {
            this._patch({ differences });
          }
        }
      } finally {
        this._isComparing = false;
      }
    }
  }

  private _listedDifference(difference: DbxEditorDifference, before: D, after: D): DbxEditorListedDifference {
    const { source } = this;
    const nodeNow = source.nodeOf(after, difference.at);
    const nodeSaved = source.nodeOf(before, difference.at);
    const node = nodeNow ?? nodeSaved;
    const stateNow = nodeSaved == null && nodeNow != null ? 'added' : 'changed';

    return {
      ...difference,
      state: nodeSaved != null && nodeNow == null ? 'removed' : stateNow,
      node,
      parent: node?.parent == null ? undefined : source.nodeOf(nodeNow == null ? before : after, node.parent)
    };
  }

  // MARK: Proposals
  /**
   * Finds out what accepting each pending entry would come to, one after the other. Those that were never tried go first, then the oldest trial.
   */
  private async _tryProposals(): Promise<void> {
    if (!this._isTrying) {
      this._isTrying = true;

      try {
        let entry = this._nextToTry();

        while (entry != null) {
          await this._try(entry);
          entry = this._nextToTry();
        }
      } finally {
        this._isTrying = false;
      }
    }
  }

  private _nextToTry(): Maybe<DbxEditorEntry<E, U>> {
    const { trials } = this._state;
    const numberOf = (x: DbxEditorEntry<E, U>) => trials[x.id]?.number ?? 0;
    const old = this._isClosed || this._workingDocument() == null ? [] : dbxEditorEnginePendingEntries(this._state).filter((x) => !this._isTried(x));
    return old.reduce<Maybe<DbxEditorEntry<E, U>>>((a, b) => (a == null || numberOf(b) < numberOf(a) ? b : a), undefined);
  }

  /**
   * Whether the trial of an entry is one of the entry and the document as they are now.
   *
   * @param entry - The entry.
   * @returns True when it is.
   */
  private _isTried(entry: DbxEditorEntry<E, U>): boolean {
    const trial = this._state.trials[entry.id];
    return trial != null && trial.on === this._workingDocument() && (trial.edits === entry.edits || areEqualPOJOValues(trial.edits, entry.edits));
  }

  private async _try(entry: DbxEditorEntry<E, U>): Promise<void> {
    const document = this._workingDocument();

    if (document != null) {
      const result = await this._apply(document, this._acceptChange(entry));
      const landings = result.ok ? dbxEditorLandingsOf({ source: this.source, document, proposed: result.document, touched: result.touched }) : [];
      this._trialCounter += 1;
      this._patch({ trials: { ...this._state.trials, [entry.id]: { on: document, edits: entry.edits, result, landings, number: this._trialCounter } } });
    }
  }

  async showProposal(entryId?: Maybe<DbxEditorEntryId>): Promise<boolean> {
    let result = false;

    if (entryId == null) {
      this._hideProposal();
    } else {
      await this.commitDraft();

      // in the lane, so that no change that is on its way ends it right after it began
      result = await this._edits.run(async () => {
        const entry = dbxEditorEnginePendingEntries(this._state).find((x) => x.id === entryId);

        if (entry != null && !this._isTried(entry)) {
          await this._try(entry);
        }

        const isFitting = this._state.trials[entryId]?.result.ok === true;

        if (isFitting) {
          this._patch({ shownProposal: entryId });
        }

        return isFitting;
      });
    }

    return result;
  }

  private _hideProposal(): void {
    if (this._state.shownProposal != null) {
      this._patch({ shownProposal: undefined });
    }
  }

  // MARK: News
  private _receive(snapshot: DbxEditorSnapshot<D>): Promise<void> {
    return this._edits.run(async () => {
      const { saved, outbox, news, below } = this._state;

      if (saved == null) {
        this._patch({ saved: snapshot });
      } else if (outbox != null) {
        const isSentStored = this._state.isSentStored || (await this._isSentIn(outbox, snapshot));
        this._patch({ isSentStored, below: isSentStored ? below : newestDbxEditorSnapshot(below, snapshot), news: newestDbxEditorSnapshot(news, snapshot) });
      } else if (snapshot.revision >= saved.revision) {
        this._publish(await this._rebase({ next: snapshot, expected: saved.document }));
      }
    });
  }

  /**
   * Whether what was sent is in a document that arrived during the save, so that running it again has nothing left to do. The answer of the save may still be on its way, or lost.
   *
   * @param outbox - What was sent.
   * @param snapshot - The document.
   * @returns True when it is.
   */
  private async _isSentIn(outbox: DbxEditorEngineOutbox<E, U>, snapshot: DbxEditorSnapshot<D>): Promise<boolean> {
    const sent = this._state.steps.filter((x) => outbox.stepIds.includes(x.id));
    const { steps } = await this._runAgain(sent, snapshot.document, { at: [] });
    return steps.length === 0;
  }

  /**
   * Publishes the state on another document, and then tells what somebody else changed in it.
   *
   * @param rebased - The state.
   * @param change - What else is different.
   */
  private _publish(rebased: DbxEditorEngineRebased<D, E, U>, change?: Partial<DbxEditorEngineState<D, E, U>>): void {
    this._patch({ ...rebased.state, ...change });
    rebased.news.forEach((x) => this._config.onNews(x));
  }

  /**
   * Works out what the state is with a document below the unsaved changes, which run again on it. It only computes: the caller publishes the answer.
   *
   * @param input - The document, and what to compare it with.
   * @returns The new state.
   */
  private async _rebase(input: DbxEditorEngineRebaseInput<D, E, U>): Promise<DbxEditorEngineRebased<D, E, U>> {
    const { next, expected } = input;
    const from: DbxEditorEngineDocumentState<D, E, U> = { ...this._state, ...input.from };
    const isExpected = isSameDbxEditorDocument(next.document, expected);

    // keep the object that is here when it holds the same, so nothing is drawn again
    const saved: DbxEditorSnapshot<D> = isExpected && next.document !== expected ? { ...next, document: expected } : next;
    let result: DbxEditorEngineRebased<D, E, U>;

    if (isExpected && input.from == null && expected === from.saved?.document) {
      result = { state: { saved, steps: from.steps, past: from.past, future: from.future, problems: from.problems }, news: [] };
    } else {
      const own = new Set(input.own);
      const outside = new Set(isExpected ? [] : (await this._differences(expected, next.document)).filter((x) => !own.has(x)));
      const by = { savedAt: next.savedAt, savedBy: next.savedBy };
      const rerun = await this._runAgain(from.steps, saved.document, { at: Array.from(outside), ...by });
      result = { state: { saved, steps: rerun.steps, ...this._recordsAfter(from, rerun, outside), problems: [...from.problems, ...rerun.lost] }, news: this._newsBeside([{ at: Array.from(outside), ...by }], rerun.steps) };
    }

    return result;
  }

  /**
   * The news without the places that unsaved steps went over, since nothing changes there on the page.
   *
   * @param news - The news.
   * @param steps - The steps.
   * @returns What is left to tell.
   */
  private _newsBeside(news: readonly DbxEditorReplaced[], steps: readonly DbxEditorEngineStep<D, E, U>[]): readonly DbxEditorReplaced[] {
    const covered = new Set(steps.flatMap((x) => x.applied.touched));
    return news.map((x) => ({ ...x, at: x.at.filter((y) => !covered.has(y)) })).filter((x) => x.at.length > 0);
  }

  /**
   * Runs the unsaved steps on another document.
   *
   * @param steps - The steps.
   * @param document - The document.
   * @param news - What somebody else changed in it. A step in one of these places goes over it.
   * @returns What came of them.
   */
  private async _runAgain(steps: readonly DbxEditorEngineStep<D, E, U>[], document: D, news: DbxEditorReplaced): Promise<DbxEditorEngineRerun<D, E, U>> {
    const outside = new Set(news.at);
    const kept: DbxEditorEngineStep<D, E, U>[] = [];
    const lost: DbxEditorProblem<E, U>[] = [];
    const done: DbxEditorEngineStepId[] = [];
    let working = document;

    for (const step of steps) {
      const answer = await this._apply(working, step.change);

      if (this._isAlreadyDone(step.change, answer, working)) {
        done.push(step.id);
      } else if (answer.ok) {
        const at = unique(answer.touched.filter((x) => outside.has(x)));
        kept.push({ ...step, applied: answer, replaced: at.length > 0 ? { ...news, at } : step.replaced });
        working = answer.document;
      } else {
        lost.push({ id: step.id, change: step.change, refusal: answer.refusal });
      }
    }

    return { steps: kept, lost, done };
  }

  /**
   * Whether nothing is left to do for a change that runs again, since the document is already as it would make it.
   *
   * @param change - The change.
   * @param answer - What came of it.
   * @param document - The document it ran on.
   * @returns True when it can be dropped with nothing lost.
   */
  private _isAlreadyDone(change: DbxEditorChange<E, U>, answer: DbxEditorApplyResult<D, U>, document: D): boolean {
    let result: boolean;

    if (answer.ok) {
      // accepting or taking back an entry still changes the entry
      result = change.type === 'edit' && answer.isFinishedBySave !== true && answer.touched.length === 0 && isSameDbxEditorDocument(answer.document, document);
    } else {
      result = answer.refusal.isAlreadyDone === true;
    }

    return result;
  }

  /**
   * Undo and Redo after the unsaved steps ran again. A saved step whose place somebody else changed is overtaken, and a step that is gone has nothing to undo.
   *
   * @param from - Undo and Redo before it.
   * @param rerun - What came of the steps.
   * @param outside - The places that somebody else changed.
   * @returns Undo and Redo.
   */
  private _recordsAfter(from: DbxEditorEngineRecords<E, U>, rerun: DbxEditorEngineRerun<D, E, U>, outside: ReadonlySet<DbxEditorAddress>): DbxEditorEngineRecords<E, U> {
    const touchedByStep = new Map(rerun.steps.map((x) => [x.id, x.applied.touched]));
    const lostIds = rerun.lost.map((x) => x.id);
    const lost = new Set(lostIds);
    const gone = new Set([...lostIds, ...rerun.done]);
    const change = (record: DbxEditorEnginePast<E, U>): DbxEditorEnginePast<E, U> => {
      const touched = touchedByStep.get(record.stepId);
      let result = record;

      if (touched != null) {
        result = { ...record, touched };
      } else if (record.entry != null && !record.isOvertaken && record.touched.some((x) => outside.has(x))) {
        result = { ...record, isOvertaken: true };
      }

      return result;
    };

    return mapDbxEditorEngineRecords({ past: from.past.filter((x) => !gone.has(x.stepId)), future: from.future.filter((x) => x.by == null || !lost.has(x.by.stepId)) }, change);
  }

  // MARK: Changes
  async commit(input: DbxEditorCommitInput<E>): Promise<DbxEditorCommitResult> {
    if (!input.propose) {
      this._hideProposal();
    }

    const change: DbxEditorEditChange<E> = { type: 'edit', edits: input.edits, by: input.by ?? DEFAULT_DBX_EDITOR_AUTHOR, label: input.label };
    return input.propose ? this._propose(change) : this._run({ makeChange: () => change, answerWhen: input.answerWhen });
  }

  accept(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult> {
    const change = this._acceptChange(entry);
    return this._run({ makeChange: () => change });
  }

  private _acceptChange(entry: DbxEditorEntry<E, U>): DbxEditorChange<E, U> {
    return { type: 'accept', entry: this._plainEntry(entry), by: DEFAULT_DBX_EDITOR_AUTHOR, label: entry.label };
  }

  revert(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult> {
    this._hideProposal();
    const change: DbxEditorChange<E, U> = { type: 'revert', entry: this._plainEntry(entry), by: DEFAULT_DBX_EDITOR_AUTHOR, label: entry.label };
    return this._run({
      makeChange: () => {
        let result: DbxEditorChange<E, U> | DbxEditorRefused = change;

        if (this._isTakenBack(entry.id)) {
          result = dbxEditorTakenBackAlready();
        } else if (this._state.past.some((x) => x.isOvertaken && x.entry?.id === entry.id)) {
          result = dbxEditorChangedSince();
        }

        return result;
      },
      forgetEntry: entry.id
    });
  }

  /**
   * Whether an entry is out of the document already, by an unsaved step or by what the source lists. Two quick calls must not take it back twice.
   *
   * @param entryId - The entry.
   * @returns True when it is.
   */
  private _isTakenBack(entryId: DbxEditorEntryId): boolean {
    const { steps, sourceEntries } = this._state;
    const last = steps.findLast((x) => x.change.type !== 'edit' && x.change.entry.id === entryId);
    return last == null ? sourceEntries.some((x) => x.id === entryId && x.state === 'undone') : last.change.type === 'revert' && last.isRemake !== true;
  }

  async decline(entry: DbxEditorEntry<E, U>): Promise<DbxEditorDeclineResult> {
    return (await this.source.decline?.(this._plainEntry(entry))) ?? dbxEditorRefused({ code: 'EDITOR_CANNOT_DECLINE', message: 'Proposals cannot be declined here.' });
  }

  canMove(move: DbxEditorMove): boolean {
    const document = this._workingDocument();
    const answer = document == null ? undefined : this.source.editsForMove?.(document, move);
    return answer != null && !('ok' in answer) && answer.length > 0;
  }

  refusalOfMove(move: DbxEditorMove): Maybe<DbxEditorRefusal> {
    const document = this._workingDocument();
    const change = document == null ? dbxEditorNotLoaded() : this._changeForMove(document, move);
    return 'ok' in change ? change.refusal : undefined;
  }

  async move(move: DbxEditorMove, answerWhen?: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult> {
    this._hideProposal();
    await this.commitDraft();

    return this._run({
      answerWhen,
      makeChange: () => {
        const document = this._workingDocument();
        return document == null ? dbxEditorNotLoaded() : this._changeForMove(document, move);
      }
    });
  }

  private _changeForMove(document: D, move: DbxEditorMove): DbxEditorChange<E, U> | DbxEditorRefused {
    const { address, container, before } = move;
    const answer = this.source.editsForMove?.(document, move);
    let result: DbxEditorChange<E, U> | DbxEditorRefused;

    if (answer != null && 'ok' in answer) {
      result = answer;
    } else if (answer?.length) {
      const nodeLabel = this.source.nodeOf(document, address)?.label;
      const label = this.source.labelForMove?.(document, move) || (nodeLabel ? `Move ${nodeLabel}` : 'Move');
      result = { type: 'edit', edits: answer, by: DEFAULT_DBX_EDITOR_AUTHOR, label };
    } else {
      const place = this.source.placeOf?.(document, address);
      const isThere = place != null && (place.container ?? undefined) === (container ?? undefined) && (before === address || (place.before ?? undefined) === (before ?? undefined));
      result = dbxEditorRefused({ code: 'EDITOR_CANNOT_MOVE', message: isThere ? 'It is there already.' : 'It cannot go there.', at: address, isAlreadyDone: isThere });
    }

    return result;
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

      if ('ok' in change || !answer.ok) {
        result = answer as DbxEditorRefused;

        // a draft that broke stays open, since what was typed is only there
        if (input.draft != null && result.refusal.code !== DBX_EDITOR_APPLY_FAILED_CODE) {
          if (isDraftOver) {
            this._patch({ draft: undefined });
          }

          input.draft.refused = result.refusal;
          this._endDraft(input.draft, result.refusal);

          if (input.draft.isLetGo) {
            this._listRefusedDraft(input.draft);
          }
        }
      } else {
        const step: DbxEditorEngineStep<D, E, U> = { id: this._nextStepId(), change, applied: answer };
        const past = this._state.past.filter((x) => input.forgetEntry == null || x.entry?.id !== input.forgetEntry);
        this._showStep(step, { ...(isDraftOver ? { draft: undefined } : undefined), past: [...past, { stepId: step.id, change, touched: answer.touched }], future: [] });

        if (input.draft != null) {
          this._endDraft(input.draft);
        }

        result = step;
      }
    }

    return result;
  }

  private _showStep(step: DbxEditorEngineStep<D, E, U>, change: Partial<DbxEditorEngineState<D, E, U>>): void {
    // together with the step, so that nothing moves when it accepts the proposal that is on show
    this._patch({ ...change, shownProposal: undefined, steps: [...this._state.steps, step], replacedBySave: [] });
    this._config.onChange(step.change);
    this._config.onTouch(step.applied.touched);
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
    this._hideProposal();
    this.cancelDraft();
    const made = await this._edits.run(() => this._undoLast());
    return 'ok' in made ? made : this._answerForStep(made, 'shown');
  }

  async redo(): Promise<DbxEditorCommitResult> {
    this._hideProposal();
    this.cancelDraft();
    const made = await this._edits.run(() => this._redoLast());
    return 'ok' in made ? made : this._answerForStep(made, 'shown');
  }

  private async _undoLast(): Promise<DbxEditorCommitResult | DbxEditorEngineStep<D, E, U>> {
    const { past: allPast, future } = this._state;
    const last = allPast.at(-1);
    const past = allPast.slice(0, -1);
    let result: DbxEditorCommitResult | DbxEditorEngineStep<D, E, U>;

    if (last == null) {
      result = dbxEditorRefused({ code: 'EDITOR_NOTHING_TO_UNDO', message: 'There is nothing to undo.' });
    } else if (this._isUnsent(last.stepId)) {
      result = await this._takeOut(last.stepId, { past, future: [...future, last.redoOf ?? { undone: last }] });
    } else {
      const back = last.isOvertaken ? dbxEditorChangedSince() : this._backFrom(last);
      result = await this._goBack({ from: last, back, usedUp: { past }, made: (by) => ({ past, future: [...future, { undone: last, by }] }) });
    }

    return result;
  }

  /**
   * Takes back what Undo did. So everything is as it was, and something that was created has the id that it had.
   *
   * @returns The answer, or the step it made.
   */
  private async _redoLast(): Promise<DbxEditorCommitResult | DbxEditorEngineStep<D, E, U>> {
    const { past, future: allFuture } = this._state;
    const last = allFuture.at(-1);
    const future = allFuture.slice(0, -1);
    let result: DbxEditorCommitResult | DbxEditorEngineStep<D, E, U>;

    if (last == null) {
      result = dbxEditorRefused({ code: 'EDITOR_NOTHING_TO_REDO', message: 'There is nothing to redo.' });
    } else if (last.by != null && this._isUnsent(last.by.stepId)) {
      result = await this._takeOut(last.by.stepId, { past: [...past, last.undone], future });
    } else {
      const { by } = last;
      result = await this._goBack({ from: by, back: this._againFrom(last), usedUp: { future }, made: (record) => ({ past: [...past, { ...record, redoOf: by == null ? undefined : last }], future }) });
    }

    return result;
  }

  /**
   * The change that makes a step again.
   *
   * @param step - The step of Redo.
   * @returns The change, or why there is none.
   */
  private _againFrom(step: DbxEditorEngineFuture<E, U>): DbxEditorEngineBack<E, U> | DbxEditorRefused {
    const { by } = step;
    const { change } = step.undone;
    let result: DbxEditorEngineBack<E, U> | DbxEditorRefused;

    if (by != null) {
      // to make something again goes over what somebody else did there since, as every change of the current user does
      result = by.isOvertaken && by.change.type !== 'revert' ? dbxEditorChangedSince() : this._backFrom(by);
    } else if (change.type === 'revert' && this._isTakenBack(change.entry.id)) {
      result = dbxEditorTakenBackAlready();
    } else {
      result = { ok: true, change, meaning: change, isRemake: false };
    }

    return result;
  }

  /**
   * Whether a step can still be taken out, since nothing of it left this browser.
   *
   * @param stepId - The step.
   * @returns True when it is unsaved and was not sent.
   */
  private _isUnsent(stepId: DbxEditorEngineStepId): boolean {
    const { steps, outbox } = this._state;
    return steps.some((x) => x.id === stepId) && !outbox?.stepIds.includes(stepId);
  }

  /**
   * Takes a step out that was never sent, and runs the later ones again.
   *
   * @param stepId - The step.
   * @param records - Undo and Redo after it.
   * @returns The answer.
   */
  private async _takeOut(stepId: DbxEditorEngineStepId, records: DbxEditorEngineRecords<E, U>): Promise<DbxEditorCommitResult> {
    const saved = this._state.saved as DbxEditorSnapshot<D>;
    const step = this._state.steps.find((x) => x.id === stepId) as DbxEditorEngineStep<D, E, U>;
    this._publish(await this._rebase({ next: saved, expected: saved.document, from: { ...records, steps: this._state.steps.filter((x) => x !== step) } }));
    this._config.onTouch(step.applied.touched);
    return { ok: true, touched: step.applied.touched, isSaved: this._state.steps.length === 0 };
  }

  /**
   * The change that leads back from a step that is stored, or was sent and may be.
   *
   * @param record - The step.
   * @returns The change, or why there is none.
   */
  private _backFrom(record: DbxEditorEnginePast<E, U>): DbxEditorEngineBack<E, U> | DbxEditorRefused {
    const { change } = record;
    const step = this._state.steps.find((x) => x.id === record.stepId);
    const entry = record.entry ?? (step == null ? undefined : this._entryForStep(step));
    let result: DbxEditorEngineBack<E, U> | DbxEditorRefused;

    if (change.type === 'revert') {
      result = this._remakeOf({ entry: record.entry ?? change.entry, undo: record.undo ?? step?.applied.undo }, change.label);
    } else if (entry == null) {
      result = dbxEditorNotLoaded();
    } else {
      const revert: DbxEditorChange<E, U> = { type: 'revert', entry, by: DEFAULT_DBX_EDITOR_AUTHOR, label: change.label };
      result = { ok: true, change: revert, meaning: revert, isRemake: false };
    }

    return result;
  }

  /**
   * The change that puts an entry back that was taken out. An app may keep one row for each entry, which cannot be taken back twice. So without an answer of the app its edits run again.
   *
   * @param undone - The entry, and what leads back to it.
   * @param label - The label of the step.
   * @returns The change.
   */
  private _remakeOf(undone: DbxEditorUndone<E, U>, label: Maybe<string>): DbxEditorEngineBack<E, U> {
    const meaning: DbxEditorChange<E, U> = { type: 'edit', edits: undone.entry.edits, by: DEFAULT_DBX_EDITOR_AUTHOR, label };
    const answered = this.source.changeForRedo?.(undone);
    return { ok: true, change: answered == null ? meaning : { ...answered, label: answered.label ?? label }, meaning, isRemake: true };
  }

  /**
   * Makes the step that leads back from another one.
   *
   * @param input - Where to go back from, and Undo and Redo after it.
   * @returns The new step, or why there is none.
   */
  private async _goBack(input: DbxEditorEngineGoBackInput<D, E, U>): Promise<DbxEditorRefused | DbxEditorEngineStep<D, E, U>> {
    const { from, back, usedUp, made } = input;
    const document = this._workingDocument();
    let result: DbxEditorRefused | DbxEditorEngineStep<D, E, U>;

    if (document == null) {
      result = dbxEditorNotLoaded();
    } else if (back.ok) {
      const answer = await this._apply(document, back.change);
      result = answer.ok ? { id: this._nextStepId(), change: back.change, applied: answer, takesBack: from?.stepId, isRemake: back.isRemake } : answer;

      if (!('ok' in result)) {
        this._showStep(result, made({ stepId: result.id, change: back.meaning, touched: result.applied.touched }));
      }
    } else {
      result = back;
    }

    // one that only broke can be tried again
    if ('ok' in result && result.refusal.code !== DBX_EDITOR_APPLY_FAILED_CODE) {
      this._patch(usedUp);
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
        this._patch({ outbox: { changeset, stepIds: steps.map((x) => x.id) }, isSentStored: false });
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
    const { steps, known } = this._state;
    const saved = this._state.saved as DbxEditorSnapshot<D>;
    const next = newestDbxEditorSnapshot(saved, answer.snapshot);
    const sentAsMade = steps.filter((x) => outbox.stepIds.includes(x.id));
    // compare with the document that was expected, not with the one before the save. Otherwise the editor's own edit looks like somebody else's
    const over = await this._sentOverNews({ sent: sentAsMade, expected: sentAsMade.at(-1)?.applied.document ?? saved.document, next });
    const sent = over.steps.map((x, i) => ({ ...x, replaced: answer.replaced?.[i] ?? x.replaced })); // the server knows better

    const savedSteps: DbxEditorEngineSavedSteps<E, U> = new Map(
      sent.map((step, i) => {
        const entry: DbxEditorEntry<E, U> = answer.entries?.[i] ?? { ...this._entryForStep(step), id: `${outbox.changeset.id}/${i}`, at: answer.snapshot.savedAt };
        return [step.id, { entry: { ...entry, undo: entry.undo ?? step.applied.undo }, undo: step.applied.undo }];
      })
    );

    const nowKnown: Record<DbxEditorEntryId, DbxEditorEngineKnownEntry<U>> = { ...known };
    sent.forEach((x) => {
      const { entry } = savedSteps.get(x.id) as DbxEditorUndone<E, U>;
      nowKnown[entry.id] = { undo: entry.undo, replaced: x.replaced };
    });

    // what the server says a change went over was there before it, so nobody changed the place since
    const own = [...sent.filter((x) => x.applied.isFinishedBySave).flatMap((x) => x.applied.touched), ...(answer.replaced?.flatMap((x) => x?.at ?? []) ?? [])];
    const rebased = await this._withNews(await this._rebase({ next, expected: over.expected, own, from: this._stateAfterSave(sent, savedSteps) }));
    const news = [...this._newsBeside(over.news, rebased.state.steps), ...rebased.news];
    this._publish({ ...rebased, news }, { outbox: undefined, news: undefined, below: undefined, known: nowKnown, replacedBySave: sent.flatMap((x) => (x.replaced ? [x.replaced] : [])) });
  }

  /**
   * Finds out what a save went over that was accepted on a newer document than the editor had. The changes run again on that one, so that their `undo` leads back to it.
   *
   * @param input - What was saved, and the documents to compare.
   * @returns What it came to. It is as it was sent when it went over nothing, or when that cannot be told.
   */
  private async _sentOverNews(input: DbxEditorEngineOverNewsInput<D, E, U>): Promise<DbxEditorEngineOverNews<D, E, U>> {
    const { sent, expected, next } = input;
    const { below } = this._state;
    const saved = this._state.saved as DbxEditorSnapshot<D>;
    let result: DbxEditorEngineOverNews<D, E, U> = { steps: sent, expected, news: [] };

    if (below != null && below.revision < next.revision) {
      const { state, news } = await this._rebase({ next: below, expected: saved.document, from: { steps: sent, past: [], future: [] } });
      const document = state.steps.at(-1)?.applied.document;

      // a change that has nothing left to do was in that document already, so it is newer than the save
      if (document != null && state.steps.length === sent.length) {
        const newer = new Set(await this._differences(document, next.document)); // somebody changed those after the save
        const isOver = state.steps.some((x) => x.replaced?.at.some((y) => !newer.has(y)));
        result = isOver ? { steps: state.steps, expected: document, news } : result;
      }
    }

    return result;
  }

  /**
   * The steps that are still unsaved after a save, and Undo and Redo. What named a step that was sent now names its entry.
   *
   * The source may list an entry before the save that made it is answered. So a person can take it back in the list while a step of Undo already waits to do that, and only the answer tells that both mean the same. An entry cannot be taken back twice, so the first one stays.
   *
   * @param sent - What was saved.
   * @param savedSteps - The entries it became.
   * @returns The state to run the unsaved steps in.
   */
  private _stateAfterSave(sent: readonly DbxEditorEngineStep<D, E, U>[], savedSteps: DbxEditorEngineSavedSteps<E, U>): Pick<DbxEditorEngineDocumentState<D, E, U>, 'steps' | 'past' | 'future'> {
    const named = this._state.steps.filter((x) => !savedSteps.has(x.id)).map((x) => this._withSavedEntry(x, savedSteps));
    const { past, future } = mapDbxEditorEngineRecords(this._state, (x) => (savedSteps.has(x.stepId) ? { ...x, ...savedSteps.get(x.stepId), redoOf: undefined } : x));

    const takenBack = new Set<DbxEditorEntryId>();
    const again = new Set<DbxEditorEngineStepId>();

    [...sent, ...named].forEach(({ id, change, isRemake }) => {
      if (change.type === 'revert' && isRemake !== true) {
        if (takenBack.has(change.entry.id)) {
          again.add(id);
        }

        takenBack.add(change.entry.id);
      } else if (change.type !== 'edit') {
        takenBack.delete(change.entry.id);
      }
    });

    // what was taken back in the list has no step of its own any more, as with every other entry
    const isTakenBackLater = (record: DbxEditorEnginePast<E, U>, index: number) => savedSteps.has(record.stepId) && past.slice(index + 1).some((x) => x.change.type === 'revert' && x.change.entry.id === record.entry?.id);

    return { steps: named.filter((x) => !again.has(x.id)), past: past.filter((x, i) => !again.has(x.stepId) && !isTakenBackLater(x, i)), future };
  }

  /**
   * Gives a step that was made before the answer of a save the entry it takes back, or makes again.
   *
   * @param step - The step.
   * @param savedSteps - What the save made.
   * @returns The step.
   */
  private _withSavedEntry(step: DbxEditorEngineStep<D, E, U>, savedSteps: DbxEditorEngineSavedSteps<E, U>): DbxEditorEngineStep<D, E, U> {
    const { change, takesBack } = step;
    const taken = takesBack == null ? undefined : savedSteps.get(takesBack);
    let result = step;

    if (step.isRemake) {
      result = taken == null ? step : { ...step, change: this._remakeOf(taken, change.label).change };
    } else if (change.type === 'revert') {
      // one from the list knows the entry already, but maybe not what leads back from it
      const entry = (taken ?? Array.from(savedSteps.values()).find((x) => x.entry.id === change.entry.id))?.entry;
      result = entry == null ? step : { ...step, change: { ...change, entry } };
    }

    return result;
  }

  private async _settleNotSaved(outbox: DbxEditorEngineOutbox<E, U>, answer: DbxEditorConflict<D> | DbxEditorSaveRefused): Promise<void> {
    const { steps, past, future, problems } = this._state;
    const saved = this._state.saved as DbxEditorSnapshot<D>;

    // nothing was stored, so a step and the one that takes it back cancel out
    const cancelled = new Set(steps.flatMap((x) => (x.takesBack != null && outbox.stepIds.includes(x.takesBack) ? [x.id, x.takesBack] : [])));
    const rest = steps.filter((x) => !cancelled.has(x.id));
    const records: DbxEditorEngineRecords<E, U> = {
      past: past.map((x) => (cancelled.has(x.stepId) && x.redoOf != null ? x.redoOf.undone : x)),
      future: future.map((x) => (x.by != null && cancelled.has(x.by.stepId) ? { undone: x.undone } : x))
    };
    let rebased: DbxEditorEngineRebased<D, E, U>;

    if ('conflict' in answer) {
      rebased = await this._rebase({ next: newestDbxEditorSnapshot(saved, answer.conflict), expected: saved.document, from: { ...records, steps: rest } });
    } else {
      const badId = outbox.stepIds[answer.index] ?? outbox.stepIds[0]; // a wrong index must not send the same changes forever
      const bad = rest.find((x) => x.id === badId);
      const from: Partial<DbxEditorEngineDocumentState<D, E, U>> =
        bad == null ? { ...records, steps: rest } : { steps: rest.filter((x) => x !== bad), past: records.past.filter((x) => x.stepId !== badId), future: records.future.filter((x) => x.by?.stepId !== badId), problems: [...problems, { id: bad.id, change: bad.change, refusal: answer.refusal }] };
      rebased = await this._rebase({ next: saved, expected: saved.document, from });
    }

    this._publish(await this._withNews(rebased), { outbox: undefined, news: undefined, below: undefined });
  }

  /**
   * Adds the document that waited for the answer of a save.
   *
   * @param rebased - The state after the answer.
   * @returns The state with that document below it. The same one when there is none, or an older one.
   */
  private async _withNews(rebased: DbxEditorEngineRebased<D, E, U>): Promise<DbxEditorEngineRebased<D, E, U>> {
    const { news } = this._state;
    const { saved } = rebased.state;
    let result = rebased;

    if (news != null && saved != null && news.revision >= saved.revision) {
      const next = await this._rebase({ next: news, expected: saved.document, from: rebased.state });
      result = { state: next.state, news: [...rebased.news, ...next.news] };
    }

    return result;
  }

  // MARK: Draft
  beginDraft(input?: Maybe<DbxEditorDraftInput<E>>): DbxEditorDraft<E> {
    const previous = this._state.draft;
    this._hideProposal();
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
        const isOpen = this._isOpen(draft);

        if (isOpen) {
          draft.edits = edits;
          draft.isDirty = true;
          this._previewDraft(draft);
        }

        return isOpen;
      },
      commit: (answerWhen) => this._commitDraft(draft, answerWhen),
      cancel: () => {
        if (this._state.draft?.draft === draft) {
          this.cancelDraft();
        }
      },
      letGo: () => this._letGoDraft(draft)
    };
  }

  cancelDraft(): boolean {
    const draft = this._state.draft?.draft;
    const isOpen = draft != null && draft.answer == null;

    if (isOpen) {
      this._patch({ draft: undefined });
      this._endDraft(draft);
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
            this._endDraft(draft, x.ok ? undefined : x.refusal);
          }

          return x;
        });
      } else {
        answer = Promise.resolve<DbxEditorCommitResult>({ ok: true, touched: [], isSaved: this._state.steps.length === 0 });
        this._patch({ draft: undefined });
        this._endDraft(draft);
      }

      draft.answer = answer;
    }

    return answer;
  }

  /**
   * Tells whoever began a draft that it is over. It does nothing the second time.
   *
   * @param draft - The draft. It is out of the document on show already.
   * @param refusal - Why its change was refused, if it was.
   */
  private _endDraft(draft: DbxEditorEngineDraft<E>, refusal?: Maybe<DbxEditorRefusal>): void {
    draft.refusal$.next(refusal);
    draft.refusal$.complete();
  }

  private _letGoDraft(draft: DbxEditorEngineDraft<E>): void {
    if (!draft.isLetGo) {
      draft.isLetGo = true;

      if (draft.refused == null) {
        void this._commitDraft(draft, 'shown'); // one that is being committed right now is listed when that is refused
      } else {
        void this._edits.run(() => this._listRefusedDraft(draft));
      }
    }
  }

  /**
   * Lists what a refused draft holds. Call it in the lane of the edits, and once.
   *
   * @param draft - The draft. It is over.
   */
  private _listRefusedDraft(draft: DbxEditorEngineDraft<E>): void {
    const { refused: refusal, edits, by, label } = draft;

    if (refusal != null && refusal.isAlreadyDone !== true && edits?.length) {
      this._patch({ problems: [...this._state.problems, { id: this._nextStepId(), change: { type: 'edit', edits, by, label }, refusal }] });
    }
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
        const sentIds = outbox?.stepIds ?? [];
        const takenBack = steps.flatMap(({ takesBack, isRemake }, index) => (takesBack != null && sentIds.includes(takesBack) ? [{ index, sentIndex: sentIds.indexOf(takesBack), isRemake }] : []));
        const sent: Maybe<DbxEditorBackupSent> = outbox != null && sentIds.length > 0 ? { id: outbox.changeset.id, baseRevision: outbox.changeset.baseRevision, count: sentIds.length, takenBack } : undefined;

        this._hasBackup = true;
        backupKeeper.write(this.source.id, { visit: this.visit, baseRevision: saved.revision, at: new Date(), changes, sent });
      } else if (this._hasBackup) {
        this._hasBackup = false;
        backupKeeper.remove(this.source.id, this.visit);
      }
    }
  }

  discardBackup(): void {
    const { backups } = this._state;

    if (backups.length > 0) {
      this._patch({ backups: [] });
      backups.forEach((x) => this._config.backupKeeper?.remove(this.source.id, x.visit));
    }
  }

  async restoreBackup(): Promise<DbxEditorCommitResult> {
    this._hideProposal();

    const { saved, backups } = this._state;
    const touched: DbxEditorAddress[] = [];
    let result: Maybe<DbxEditorCommitResult>;

    if (saved == null) {
      result = dbxEditorNotLoaded();
    } else if (backups.length === 0) {
      result = dbxEditorRefused({ code: 'EDITOR_NO_BACKUP', message: 'There is nothing to restore.' });
    }

    for (const backup of backups) {
      if (result == null) {
        const left = await this._unstoredChangesOf(backup);

        if ('ok' in left) {
          result = left; // the offer stays, with what is left of it
        } else {
          touched.push(...(await this._restore(backup.visit, left)));
        }
      }
    }

    if (this._state.saveMode === 'each' && touched.length > 0) {
      await this._send();
    }

    return result ?? { ok: true, touched: unique(touched), isSaved: this._state.steps.length === 0 };
  }

  /**
   * The changes of a backup without those that were stored after all, and with nothing that names a step of its visit. What was sent when the visit ended is asked for with the same id.
   *
   * @param backup - The backup.
   * @returns The changes, or why it could not be found out.
   */
  private async _unstoredChangesOf(backup: DbxEditorBackup<E, U>): Promise<readonly DbxEditorChange<E, U>[] | DbxEditorRefused> {
    const { sent, changes } = backup;
    let result: readonly DbxEditorChange<E, U>[] | DbxEditorRefused = dbxEditorBackupChangesNotStored(backup);

    if (sent != null && this._state.saved?.revision !== sent.baseRevision) {
      try {
        const answer = await this._saves.run(() => this.source.save({ id: sent.id, baseRevision: sent.baseRevision, changes: changes.slice(0, sent.count) }));

        if (answer.ok) {
          await this._receive(answer.snapshot);
          result = dbxEditorBackupChangesAfterSave(backup, sent, answer);
        }
      } catch (e) {
        result = dbxEditorRefused({ code: 'EDITOR_BACKUP_NOT_CHECKED', message: readErrorMessage(e) });
      }
    }

    return result;
  }

  /**
   * Makes the changes of an earlier visit those of this one. It does nothing for a backup that is not on offer any more, so that two quick calls do not run its changes twice.
   *
   * @param visit - The visit.
   * @param changes - Its changes that were not stored.
   * @returns What they reached.
   */
  private _restore(visit: DbxEditorVisitId, changes: readonly DbxEditorChange<E, U>[]): Promise<readonly DbxEditorAddress[]> {
    return this._edits.run(async () => {
      const wanted = this._state.backups.some((x) => x.visit === visit) ? changes : [];
      const touched: DbxEditorAddress[] = [];
      const steps = [...this._state.steps];
      const past = [...this._state.past];
      const problems = [...this._state.problems];
      let working = this._workingDocument() as D;

      for (const change of wanted) {
        const id = this._nextStepId();
        const answer = await this._apply(working, change);
        const isDone = this._isAlreadyDone(change, answer, working);

        if (answer.ok && !isDone) {
          steps.push({ id, change, applied: answer });
          past.push({ stepId: id, change, touched: answer.touched });
          touched.push(...answer.touched);
          working = answer.document;
        } else if (!answer.ok && !isDone) {
          problems.push({ id, change, refusal: answer.refusal });
        }
      }

      this._patch({ ...(wanted.length > 0 ? { steps, past, problems, future: [], replacedBySave: [] } : undefined), backups: this._state.backups.filter((x) => x.visit !== visit) });
      this._config.backupKeeper?.remove(this.source.id, visit); // after this visit kept them itself
      return touched;
    });
  }
}
