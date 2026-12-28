import { areEqualPOJOValues, type Maybe, type ReadableError } from '@dereekb/util';
import { beginLoading, type LoadingState } from '@dereekb/rxjs';
import { type BehaviorSubject } from 'rxjs';
import {
  type DbxEditorAddress,
  type DbxEditorApplied,
  type DbxEditorApplyResult,
  type DbxEditorAuthor,
  type DbxEditorChange,
  type DbxEditorChangeset,
  type DbxEditorEntry,
  type DbxEditorEntryId,
  type DbxEditorLanding,
  type DbxEditorListedDifference,
  type DbxEditorRefusal,
  type DbxEditorReplaced,
  type DbxEditorSnapshot
} from './editor';
import { type DbxEditorBackup, type DbxEditorCommitResult, type DbxEditorProblem, type DbxEditorSaveMode } from './editor.session';

/**
 * Names one unsaved change inside the engine. It stays the same while the change runs again on newer documents.
 */
export type DbxEditorEngineStepId = string;

/**
 * One unsaved change, with the answer of its LAST run. Its `undo` is therefore the one that leads back to the last save.
 */
export interface DbxEditorEngineStep<D, E, U> {
  readonly id: DbxEditorEngineStepId;
  readonly change: DbxEditorChange<E, U>;
  readonly applied: DbxEditorApplied<D, U>;
  /**
   * The step this one takes back.
   */
  readonly takesBack?: Maybe<DbxEditorEngineStepId>;
  /**
   * Whether it makes something again that `takesBack` took out of the document.
   */
  readonly isRemake?: Maybe<boolean>;
  readonly replaced?: Maybe<DbxEditorReplaced>;
}

/**
 * One step of Undo or of Redo: a change that was made here, and what leads back from it.
 */
export interface DbxEditorEnginePast<E, U> {
  readonly stepId: DbxEditorEngineStepId;
  /**
   * What the step did. A `revert` took its entry back, and everything else put its edits into the document.
   *
   * It is not always what was sent: an app may answer a `revert` for making a step again.
   */
  readonly change: DbxEditorChange<E, U>;
  readonly touched: readonly DbxEditorAddress[];
  /**
   * The entry the step became. Set once the step is saved.
   */
  readonly entry?: Maybe<DbxEditorEntry<E, U>>;
  /**
   * What `apply` answered as the `undo` of the step, by its last run. Set once the step is saved.
   */
  readonly undo?: Maybe<U>;
  /**
   * Somebody else changed its place since it was saved, so it stays as it is.
   */
  readonly isOvertaken?: Maybe<boolean>;
  /**
   * The step of Redo that made it. While this one was not sent, Undo only goes back to that.
   */
  readonly redoOf?: Maybe<DbxEditorEngineFuture<E, U>>;
}

/**
 * One step of Redo.
 */
export interface DbxEditorEngineFuture<E, U> {
  /**
   * What Undo took back.
   */
  readonly undone: DbxEditorEnginePast<E, U>;
  /**
   * The step that Undo made for it. None = the change was never sent, so it was only taken out.
   */
  readonly by?: Maybe<DbxEditorEnginePast<E, U>>;
}

/**
 * The steps of Undo and of Redo, the last one next.
 */
export interface DbxEditorEngineRecords<E, U> {
  readonly past: readonly DbxEditorEnginePast<E, U>[];
  readonly future: readonly DbxEditorEngineFuture<E, U>[];
}

/**
 * What was sent and has no answer. None of its steps may be taken out, and no news goes below them.
 */
export interface DbxEditorEngineOutbox<E, U> {
  readonly changeset: DbxEditorChangeset<E, U>;
  /**
   * They are always the first steps. Empty for a proposal.
   */
  readonly stepIds: readonly DbxEditorEngineStepId[];
}

/**
 * The open draft. It changes with every move of the pointer, so it is not part of the state. Its preview is.
 */
export interface DbxEditorEngineDraft<E> {
  readonly label?: Maybe<string>;
  readonly by: DbxEditorAuthor;
  readonly refusal$: BehaviorSubject<Maybe<DbxEditorRefusal>>;
  edits?: Maybe<readonly E[]>;
  /**
   * The edits changed, or the document below them did, since the preview that is on show was asked for.
   */
  isDirty: boolean;
  /**
   * A preview is being worked out. There is one at a time.
   */
  isRunning: boolean;
  /**
   * Set once it is being committed. It takes no more edits then.
   */
  answer?: Maybe<Promise<DbxEditorCommitResult>>;
  /**
   * Why its change was refused, once that ended it.
   */
  refused?: Maybe<DbxEditorRefusal>;
  /**
   * Whoever began it is gone, so that a refusal is a problem to list.
   */
  isLetGo?: boolean;
}

/**
 * The open draft as the state knows it.
 */
export interface DbxEditorEngineDraftPreview<D, E> {
  readonly draft: DbxEditorEngineDraft<E>;
  /**
   * The document with the newest edits that fit. None = none did yet.
   */
  readonly document?: Maybe<D>;
}

/**
 * What the editor knows about an entry that was saved in it.
 */
export interface DbxEditorEngineKnownEntry<U> {
  readonly undo?: Maybe<U>;
  readonly replaced?: Maybe<DbxEditorReplaced>;
}

/**
 * What came of running a pending entry, without making a change of it.
 */
export interface DbxEditorEngineTrial<D, E, U> {
  /**
   * The document it ran on.
   */
  readonly on: D;
  readonly edits: readonly E[];
  readonly result: DbxEditorApplyResult<D, U>;
  readonly landings: readonly DbxEditorLanding[];
  /**
   * Counts the trials, so that the oldest one is made again first.
   */
  readonly number: number;
}

/**
 * Everything a document's engine knows. It is replaced as a whole, once for each thing that happens.
 */
export interface DbxEditorEngineState<D, E, U> extends DbxEditorEngineRecords<E, U> {
  readonly saveMode: DbxEditorSaveMode;

  // changed only inside the lane for edits
  readonly saved: Maybe<DbxEditorSnapshot<D>>;
  readonly steps: readonly DbxEditorEngineStep<D, E, U>[];
  readonly problems: readonly DbxEditorProblem<E, U>[];
  readonly outbox: Maybe<DbxEditorEngineOutbox<E, U>>;
  /**
   * The newest document that arrived while something was sent. It waits for the answer.
   */
  readonly news: Maybe<DbxEditorSnapshot<D>>;
  /**
   * The newest document that arrived while something was sent, and before one that has it in it. A save that is accepted on it goes over it.
   */
  readonly below: Maybe<DbxEditorSnapshot<D>>;
  /**
   * Whether a document arrived that has in it what was sent. Whatever arrives after that is newer than the save.
   */
  readonly isSentStored: boolean;
  /**
   * What the changes of the last save went over. It stays until the next change.
   */
  readonly replacedBySave: readonly DbxEditorReplaced[];
  readonly known: Readonly<Record<DbxEditorEntryId, DbxEditorEngineKnownEntry<U>>>;

  // changed at any time
  /**
   * How the first load is doing. It means nothing once `saved` is set.
   */
  readonly loadingState: LoadingState<DbxEditorSnapshot<D>>;
  readonly loadError: Maybe<ReadableError>;
  readonly draft: Maybe<DbxEditorEngineDraftPreview<D, E>>;
  readonly selection: readonly DbxEditorAddress[];
  /**
   * What earlier visits left, the oldest first. All of them are one offer.
   */
  readonly backups: readonly DbxEditorBackup<E, U>[];
  readonly isSending: boolean;
  readonly saveError: Maybe<ReadableError>;
  readonly sourceEntries: readonly DbxEditorEntry<E, U>[];
  /**
   * What accepting each pending entry would come to, by its id.
   */
  readonly trials: Readonly<Record<DbxEditorEntryId, DbxEditorEngineTrial<D, E, U>>>;
  /**
   * The pending entry whose document is on show. It always has a trial that fits.
   */
  readonly shownProposal: Maybe<DbxEditorEntryId>;
  /**
   * What the unsaved steps make different from the saved document.
   */
  readonly differences: readonly DbxEditorListedDifference[];
}

/**
 * The part of the state that a newer document below the unsaved changes can change.
 */
export type DbxEditorEngineDocumentState<D, E, U> = Pick<DbxEditorEngineState<D, E, U>, 'saved' | 'steps' | 'past' | 'future' | 'problems'>;

/**
 * The state of an editor that has not loaded anything.
 *
 * @param saveMode - When it saves.
 * @returns The state.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function initialDbxEditorEngineState<D, E, U>(saveMode: DbxEditorSaveMode): DbxEditorEngineState<D, E, U> {
  return {
    saveMode,
    saved: undefined,
    steps: [],
    past: [],
    future: [],
    problems: [],
    outbox: undefined,
    news: undefined,
    below: undefined,
    isSentStored: false,
    replacedBySave: [],
    known: {},
    loadingState: beginLoading(),
    loadError: undefined,
    draft: undefined,
    selection: [],
    backups: [],
    isSending: false,
    saveError: undefined,
    sourceEntries: [],
    trials: {},
    shownProposal: undefined,
    differences: []
  };
}

/**
 * The document with the unsaved changes, and without the open draft.
 *
 * @param state - The state.
 * @returns The document. None = it has not loaded.
 */
export function dbxEditorEngineWorkingDocument<D, E, U>(state: Pick<DbxEditorEngineState<D, E, U>, 'saved' | 'steps'>): Maybe<D> {
  return state.steps.at(-1)?.applied.document ?? state.saved?.document;
}

/**
 * The entries that an unsaved step accepts or takes back. There is nothing to decide about them until that is saved.
 *
 * @param state - The state.
 * @returns Their ids.
 */
export function dbxEditorEngineWaitingEntries<D, E, U>(state: Pick<DbxEditorEngineState<D, E, U>, 'steps'>): ReadonlySet<DbxEditorEntryId> {
  return new Set(state.steps.flatMap(({ change }) => (change.type === 'edit' ? [] : [change.entry.id])));
}

/**
 * The entries that wait for a person.
 *
 * @param state - The state.
 * @returns The entries, in the order of the source.
 */
export function dbxEditorEnginePendingEntries<D, E, U>(state: Pick<DbxEditorEngineState<D, E, U>, 'sourceEntries' | 'steps'>): readonly DbxEditorEntry<E, U>[] {
  const waiting = dbxEditorEngineWaitingEntries(state);
  return state.sourceEntries.filter((x) => x.state === 'pending' && !waiting.has(x.id));
}

/**
 * Takes out the trials of the entries that are not pending any more, and ends the show of a proposal that cannot be accepted now.
 *
 * @param state - The state.
 * @returns The state, or the same one when there is nothing to take out.
 */
export function withoutClosedDbxEditorEngineTrials<D, E, U>(state: DbxEditorEngineState<D, E, U>): DbxEditorEngineState<D, E, U> {
  const pending = new Set(dbxEditorEnginePendingEntries(state).map((x) => x.id));
  const kept = Object.entries(state.trials).filter(([id]) => pending.has(id));
  const trials = kept.length === Object.keys(state.trials).length ? state.trials : Object.fromEntries(kept);
  const shownProposal = state.shownProposal != null && trials[state.shownProposal]?.result.ok ? state.shownProposal : undefined;

  return trials === state.trials && shownProposal === state.shownProposal ? state : { ...state, trials, shownProposal };
}

/**
 * The document that is on show: with the unsaved changes and the open draft, or as a proposal would make it.
 *
 * @param state - The state.
 * @returns The document. None = it has not loaded.
 */
export function dbxEditorEngineShownDocument<D, E, U>(state: Pick<DbxEditorEngineState<D, E, U>, 'saved' | 'steps' | 'draft' | 'trials' | 'shownProposal'>): Maybe<D> {
  const proposed = state.shownProposal == null ? undefined : state.trials[state.shownProposal]?.result;
  return state.draft?.document ?? (proposed?.ok ? proposed.document : dbxEditorEngineWorkingDocument(state));
}

/**
 * Picks the newer of two snapshots: the higher revision, or the later one when they are equal.
 *
 * @param current - The one that came first.
 * @param next - The one that came later.
 * @returns The newer one.
 */
export function newestDbxEditorSnapshot<D>(current: Maybe<DbxEditorSnapshot<D>>, next: DbxEditorSnapshot<D>): DbxEditorSnapshot<D> {
  return current == null || next.revision >= current.revision ? next : current;
}

/**
 * Whether two documents hold the same. The editor never looks into them otherwise.
 *
 * @param a - One document.
 * @param b - The other.
 * @returns Whether they are equal.
 */
export function isSameDbxEditorDocument<D>(a: D, b: D): boolean {
  return a === b || areEqualPOJOValues(a, b);
}

/**
 * Changes every step of Undo and of Redo, those too that another one keeps.
 *
 * @param records - Undo and Redo.
 * @param change - Changes one step.
 * @returns Undo and Redo after it.
 */
export function mapDbxEditorEngineRecords<E, U>(records: DbxEditorEngineRecords<E, U>, change: (record: DbxEditorEnginePast<E, U>) => DbxEditorEnginePast<E, U>): DbxEditorEngineRecords<E, U> {
  const changePast = (x: DbxEditorEnginePast<E, U>): DbxEditorEnginePast<E, U> => change(x.redoOf == null ? x : { ...x, redoOf: changeFuture(x.redoOf) });
  const changeFuture = (x: DbxEditorEngineFuture<E, U>): DbxEditorEngineFuture<E, U> => ({ undone: changePast(x.undone), by: x.by == null ? undefined : changePast(x.by) });
  return { past: records.past.map(changePast), future: records.future.map(changeFuture) };
}
