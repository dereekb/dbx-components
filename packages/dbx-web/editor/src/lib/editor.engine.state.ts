import { areEqualPOJOValues, type Maybe, type ReadableError } from '@dereekb/util';
import { beginLoading, type LoadingState } from '@dereekb/rxjs';
import { type BehaviorSubject } from 'rxjs';
import { type DbxEditorAddress, type DbxEditorApplied, type DbxEditorAuthor, type DbxEditorChange, type DbxEditorChangeset, type DbxEditorEntry, type DbxEditorEntryId, type DbxEditorRefusal, type DbxEditorReplaced, type DbxEditorSnapshot } from './editor';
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
   * The step this one takes back. Set when it was made while that one was sent and had no answer.
   */
  readonly takesBack?: Maybe<DbxEditorEngineStepId>;
  readonly replaced?: Maybe<DbxEditorReplaced>;
}

/**
 * One step of Undo.
 */
export interface DbxEditorEnginePast<E, U> {
  readonly stepId: DbxEditorEngineStepId;
  readonly change: DbxEditorChange<E, U>;
  readonly touched: readonly DbxEditorAddress[];
  /**
   * What a revert takes back. Set once the step is saved.
   */
  readonly entry?: Maybe<DbxEditorEntry<E, U>>;
  /**
   * Somebody else changed its place since it was saved, so it stays as it is.
   */
  readonly isOvertaken?: Maybe<boolean>;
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
 * Everything a document's engine knows. It is replaced as a whole, once for each thing that happens.
 */
export interface DbxEditorEngineState<D, E, U> {
  readonly saveMode: DbxEditorSaveMode;

  // changed only inside the lane for edits
  readonly saved: Maybe<DbxEditorSnapshot<D>>;
  readonly steps: readonly DbxEditorEngineStep<D, E, U>[];
  readonly past: readonly DbxEditorEnginePast<E, U>[];
  readonly future: readonly DbxEditorChange<E, U>[];
  readonly problems: readonly DbxEditorProblem<E, U>[];
  readonly outbox: Maybe<DbxEditorEngineOutbox<E, U>>;
  /**
   * The newest document that arrived while something was sent. It waits for the answer.
   */
  readonly news: Maybe<DbxEditorSnapshot<D>>;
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
   * What earlier visits left, the oldest first. The first one is on offer.
   */
  readonly backups: readonly DbxEditorBackup<E, U>[];
  readonly isSending: boolean;
  readonly saveError: Maybe<ReadableError>;
  readonly sourceEntries: readonly DbxEditorEntry<E, U>[];
}

/**
 * The part of the state that a newer document below the unsaved changes can change.
 */
export type DbxEditorEngineDocumentState<D, E, U> = Pick<DbxEditorEngineState<D, E, U>, 'saved' | 'steps' | 'past' | 'problems'>;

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
    replacedBySave: [],
    known: {},
    loadingState: beginLoading(),
    loadError: undefined,
    draft: undefined,
    selection: [],
    backups: [],
    isSending: false,
    saveError: undefined,
    sourceEntries: []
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
 * The document that is on show: with the unsaved changes and the open draft.
 *
 * @param state - The state.
 * @returns The document. None = it has not loaded.
 */
export function dbxEditorEngineShownDocument<D, E, U>(state: Pick<DbxEditorEngineState<D, E, U>, 'saved' | 'steps' | 'draft'>): Maybe<D> {
  return state.draft?.document ?? dbxEditorEngineWorkingDocument(state);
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
