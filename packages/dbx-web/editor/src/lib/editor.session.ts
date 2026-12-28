import { type Signal } from '@angular/core';
import { type Maybe, type ReadableError } from '@dereekb/util';
import { type LoadingState } from '@dereekb/rxjs';
import { type Observable } from 'rxjs';
import {
  type DbxEditorAddress,
  type DbxEditorAuthor,
  type DbxEditorChange,
  type DbxEditorChangesetId,
  type DbxEditorDeclineResult,
  type DbxEditorDocumentId,
  type DbxEditorEntry,
  type DbxEditorEntryId,
  type DbxEditorListedDifference,
  type DbxEditorListedEntry,
  type DbxEditorMove,
  type DbxEditorNode,
  type DbxEditorProposal,
  type DbxEditorRefusal,
  type DbxEditorRefused,
  type DbxEditorReplaced,
  type DbxEditorRevision,
  type DbxEditorSnapshot
} from './editor';

/**
 * When an editor saves.
 *
 * - `each`: every change is saved at once, as a changeset of its own.
 * - `manual`: changes collect until somebody saves. They are one changeset.
 */
export type DbxEditorSaveMode = 'each' | 'manual';

/**
 * The save mode of an editor that does not name one.
 */
export const DEFAULT_DBX_EDITOR_SAVE_MODE: DbxEditorSaveMode = 'each';

// MARK: Commit
/**
 * When a change answers.
 *
 * - `shown`: it is on the page. In `each` mode it may still be on its way to the server.
 * - `saved`: the save has been tried too. In `manual` mode that is the same as `shown`.
 */
export type DbxEditorAnswerWhen = 'shown' | 'saved';

/**
 * Input of {@link DbxEditorSession.commit}.
 */
export interface DbxEditorCommitInput<E> {
  readonly edits: readonly E[];
  readonly label?: Maybe<string>;
  /**
   * Defaults to `person`.
   */
  readonly by?: Maybe<DbxEditorAuthor>;
  /**
   * Put it on the pending list instead of running it.
   */
  readonly propose?: Maybe<boolean>;
  /**
   * Defaults to `saved`. A proposal always answers when it is saved.
   */
  readonly answerWhen?: Maybe<DbxEditorAnswerWhen>;
}

/**
 * The answer of a change that worked.
 */
export interface DbxEditorCommitted {
  readonly ok: true;
  readonly touched: readonly DbxEditorAddress[];
  /**
   * `false` = it shows in the editor and is not stored yet: the mode is `manual`, or the save has not got through.
   */
  readonly isSaved: boolean;
  readonly notes?: Maybe<readonly string[]>;
}

/**
 * The answer of everything that changes the document.
 */
export type DbxEditorCommitResult = DbxEditorCommitted | DbxEditorRefused;

// MARK: Draft
/**
 * Input of {@link DbxEditorSession.beginDraft}.
 */
export type DbxEditorDraftInput<E> = Pick<DbxEditorCommitInput<E>, 'label' | 'by'>;

/**
 * A continuous edit, such as a drag or typing in place: it shows, and is not a change yet.
 */
export interface DbxEditorDraft<E> {
  /**
   * Why the newest edits do not fit, if they do not. The last ones that fit stay on show.
   *
   * It completes when the draft is over, also when something else ended it, such as a save or an Undo. By then the document on show has its change, or is as it was before it. The last value says why its change was refused, if it was.
   */
  readonly refusal$: Observable<Maybe<DbxEditorRefusal>>;
  /**
   * Sets the edits as they would be if the draft ended now: all of them, not what was added.
   *
   * It returns at once and may be called as often as the pointer moves. The editor asks for one preview at a time and skips to the newest edits.
   *
   * @param edits - All edits of the draft.
   * @returns Whether the draft took them. `false` = something else ended it, or is saving it right now. Another draft can take them, and shows on top of this one.
   */
  update(edits: readonly E[]): boolean;
  /**
   * Makes it ONE change. The preview stays on show until the answer is here.
   *
   * @param answerWhen - When to answer. Defaults to `saved`.
   */
  commit(answerWhen?: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult>;
  /**
   * Drops it. Nothing happened. It does nothing once the draft has been committed.
   */
  cancel(): void;
  /**
   * Commits it for somebody who cannot show a refusal any more, such as a field that goes.
   *
   * When its change is refused, or was already, it is listed in the problems of the status, so that nothing somebody typed is lost. It does nothing once the draft was dropped or its change was made.
   */
  letGo(): void;
}

// MARK: Problem
/**
 * The id of a {@link DbxEditorProblem}.
 */
export type DbxEditorProblemId = string;

/**
 * An unsaved change that no longer fits, because the document changed underneath it or because the save refused it. A draft that was refused is one too, once it was let go. It is out of the document, and kept so that nothing somebody typed is lost.
 */
export interface DbxEditorProblem<E, U = unknown> {
  readonly id: DbxEditorProblemId;
  readonly change: DbxEditorChange<E, U>;
  readonly refusal: DbxEditorRefusal;
}

// MARK: Backup
/**
 * Names the visit that left a {@link DbxEditorBackup}: one editor, from the moment it opened a document until it closed it.
 */
export type DbxEditorVisitId = string;

/**
 * A change of a {@link DbxEditorBackup} that takes back one of those that were sent. That one had no entry yet, since only the answer of its save tells it.
 */
export interface DbxEditorBackupTakenBack {
  /**
   * The index of the change that takes it back, in the backup's changes.
   */
  readonly index: number;
  /**
   * The index of the sent change that is taken back.
   */
  readonly sentIndex: number;
  /**
   * Whether it makes something again that the sent change took out of the document.
   */
  readonly isRemake?: Maybe<boolean>;
}

/**
 * A changeset that was sent and had no answer when its visit ended, so it may have been stored.
 */
export interface DbxEditorBackupSent {
  readonly id: DbxEditorChangesetId;
  readonly baseRevision: DbxEditorRevision;
  /**
   * How many of the backup's changes it holds. They are the first ones.
   */
  readonly count: number;
  /**
   * Those of its changes that were taken back while it was out. None = nothing was, or an older version of the editor kept the backup.
   */
  readonly takenBack?: Maybe<readonly DbxEditorBackupTakenBack[]>;
}

/**
 * Unsaved changes an earlier visit left in this browser.
 */
export interface DbxEditorBackup<E, U = unknown> {
  readonly visit: DbxEditorVisitId;
  readonly baseRevision: DbxEditorRevision;
  readonly at: Date;
  /**
   * In order. The changes that had become a problem come last.
   */
  readonly changes: readonly DbxEditorChange<E, U>[];
  readonly sent?: Maybe<DbxEditorBackupSent>;
}

/**
 * What earlier visits left in this browser, as one offer.
 */
export interface DbxEditorBackupOffer<E, U = unknown> {
  /**
   * When the last of them was kept.
   */
  readonly at: Date;
  /**
   * How many visits left something.
   */
  readonly visits: number;
  /**
   * The changes of all of them, the oldest visit first.
   */
  readonly changes: readonly DbxEditorChange<E, U>[];
}

/**
 * Keeps the unsaved changes of each visit of a document.
 *
 * It must never throw. An editor whose backups cannot be kept works as one without any.
 */
export interface DbxEditorBackupKeeper<E = unknown, U = unknown> {
  /**
   * Reads what earlier visits left, the oldest first.
   *
   * @param documentId - The document.
   */
  read(documentId: DbxEditorDocumentId): Promise<readonly DbxEditorBackup<E, U>[]>;
  /**
   * Keeps the unsaved changes of a visit in place of what that visit kept before. It may wait a moment, since it is called for every change.
   *
   * @param documentId - The document.
   * @param backup - What to keep.
   */
  write(documentId: DbxEditorDocumentId, backup: DbxEditorBackup<E, U>): void;
  /**
   * Removes what a visit left. It does nothing when there is nothing.
   *
   * @param documentId - The document.
   * @param visit - The visit.
   */
  remove(documentId: DbxEditorDocumentId, visit: DbxEditorVisitId): void;
}

// MARK: Status
/**
 * What the saving is at.
 *
 * - `idle`: nothing is on its way.
 * - `saving`: a save is out.
 * - `failed`: the last save did not get through. `save()` sends the same changeset again.
 */
export type DbxEditorSaveState = 'idle' | 'saving' | 'failed';

/**
 * How an editor is doing, for the parts that show it.
 */
export interface DbxEditorStatus<E, U = unknown> {
  readonly saveMode: DbxEditorSaveMode;
  readonly save: DbxEditorSaveState;
  /**
   * Why the last save, or the last load after the first one, did not get through.
   */
  readonly error?: Maybe<ReadableError>;
  /**
   * When the document was last saved, by whomever.
   */
  readonly savedAt?: Maybe<Date>;
  readonly savedBy?: Maybe<DbxEditorAuthor>;
  readonly unsaved: readonly DbxEditorChange<E, U>[];
  readonly problems: readonly DbxEditorProblem<E, U>[];
  /**
   * What the unsaved changes, and those of the last save, went over.
   */
  readonly replaced: readonly DbxEditorReplaced[];
  /**
   * Set while what earlier visits left waits for Restore or Discard.
   */
  readonly backup?: Maybe<DbxEditorBackupOffer<E, U>>;
  readonly isDrafting: boolean;
  /**
   * The label of what Undo would do. None = there is nothing to undo.
   */
  readonly undo?: Maybe<string>;
  /**
   * The label of what Redo would do. None = there is nothing to redo.
   */
  readonly redo?: Maybe<string>;
}

// MARK: Session
/**
 * One open document in one editor. A canvas, a tool, a list and anything outside the page that connects to an editor use this and nothing else.
 *
 * It is a class so that it is also the injection token. `DbxEditorStore` is the implementation.
 *
 * @example
 * ```ts
 * readonly session = inject(DbxEditorSession) as DbxEditorSession<Page, PageEdit, PageUndo>;
 *
 * hide(section: DbxEditorAddress) {
 *   return this.session.commit({ label: 'Hide section', edits: [{ op: 'section.hide', section, hidden: true }] });
 * }
 * ```
 */
export abstract class DbxEditorSession<D = unknown, E = unknown, U = unknown> {
  /**
   * The id of its document. None = it has no document source yet.
   */
  abstract readonly id: Maybe<DbxEditorDocumentId>;

  /**
   * The saved document, or how its first load is doing. Once a document is here it stays, and a load that fails later shows in `status$`.
   */
  abstract readonly loadingState$: Observable<LoadingState<DbxEditorSnapshot<D>>>;
  /**
   * The document to draw: saved, plus unsaved changes, plus the open draft. While a proposal is on show, it is the document of that. It emits nothing until the document is here.
   */
  abstract readonly document$: Observable<D>;
  /**
   * What is selected, in the order it was selected. The last one is the main one.
   */
  abstract readonly selection$: Observable<readonly DbxEditorNode[]>;
  /**
   * The entries of the source, with what this editor knows about them.
   */
  abstract readonly entries$: Observable<readonly DbxEditorListedEntry<E, U>[]>;
  /**
   * What accepting each pending entry now would come to, in the order of the entries. They are worked out one at a time, and again when the document changes, but not for each step of a draft. One that was not worked out yet is not in it.
   *
   * An entry that an unsaved change accepts already is not in it either.
   */
  abstract readonly proposals$: Observable<readonly DbxEditorProposal<D, E, U>[]>;
  /**
   * What the unsaved changes make different from the saved document, without the open draft. It needs the source's `diff`.
   */
  abstract readonly differences$: Observable<readonly DbxEditorListedDifference[]>;
  abstract readonly status$: Observable<DbxEditorStatus<E, U>>;
  /**
   * Whether something would be lost if the editor closed now: an unsaved change, an open draft or a problem.
   */
  abstract readonly hasUnsaved$: Observable<boolean>;
  /**
   * Every change that is made in this editor, once, at the moment it is shown. Its edits are what an agent would send to do the same.
   */
  abstract readonly changes$: Observable<DbxEditorChange<E, U>>;
  /**
   * What each change and each step of Undo reached, at the moment it is shown. The page marks these places for a moment.
   */
  abstract readonly touched$: Observable<readonly DbxEditorAddress[]>;
  /**
   * What somebody else changed, at the moment it is shown, with who and when. The page marks these places for a moment too, in another color.
   *
   * A place that an unsaved change went over is not in it, since nothing changes there on the page. `status.replaced` has it. It needs the source's `diff`.
   */
  abstract readonly news$: Observable<DbxEditorReplaced>;

  abstract readonly loadingStateSignal: Signal<LoadingState<DbxEditorSnapshot<D>>>;
  abstract readonly documentSignal: Signal<Maybe<D>>;
  abstract readonly selectionSignal: Signal<readonly DbxEditorNode[]>;
  abstract readonly entriesSignal: Signal<readonly DbxEditorListedEntry<E, U>[]>;
  abstract readonly proposalsSignal: Signal<readonly DbxEditorProposal<D, E, U>[]>;
  abstract readonly differencesSignal: Signal<readonly DbxEditorListedDifference[]>;
  abstract readonly statusSignal: Signal<DbxEditorStatus<E, U>>;
  abstract readonly hasUnsavedSignal: Signal<boolean>;

  /**
   * What an address names in the document that is on show.
   *
   * @param address - The address.
   */
  abstract nodeOf(address: DbxEditorAddress): Maybe<DbxEditorNode>;
  /**
   * Loads the document again, such as after a load that failed.
   */
  abstract reload(): void;

  // MARK: Selection
  /**
   * Replaces the selection. If any address names nothing, the selection stays as it was.
   *
   * @param addresses - What to select. The last one is the main one. Empty = select nothing.
   * @returns The addresses that name nothing. Empty = it is selected.
   */
  abstract setSelection(addresses: readonly DbxEditorAddress[]): readonly DbxEditorAddress[];

  // MARK: Changes
  /**
   * Makes one change of these edits, or one proposal.
   *
   * @param input - The edits.
   */
  abstract commit(input: DbxEditorCommitInput<E>): Promise<DbxEditorCommitResult>;
  /**
   * Begins a continuous edit. There is one at a time: beginning another commits the one that is open.
   *
   * @param input - Its label and author.
   */
  abstract beginDraft(input?: Maybe<DbxEditorDraftInput<E>>): DbxEditorDraft<E>;
  /**
   * Drops the open draft.
   *
   * @returns Whether there was one to drop.
   */
  abstract cancelDraft(): boolean;
  /**
   * Whether a thing may go to a place.
   *
   * @param move - The thing and the place.
   */
  abstract canMove(move: DbxEditorMove): boolean;
  /**
   * Why a thing may not go to a place: what {@link move} would answer. Nothing when it may.
   *
   * None = this session does not say it before the move. A drag then shows it only after the drop.
   *
   * @param move - The thing and the place.
   */
  refusalOfMove?(move: DbxEditorMove): Maybe<DbxEditorRefusal>;
  /**
   * Moves one thing: commits what the source's `editsForMove` answers, as one change.
   *
   * @param move - The thing and the place.
   * @param answerWhen - When to answer. Defaults to `saved`.
   */
  abstract move(move: DbxEditorMove, answerWhen?: Maybe<DbxEditorAnswerWhen>): Promise<DbxEditorCommitResult>;

  // MARK: Undo
  /**
   * Takes back the last change made in this editor. An open draft is dropped first.
   *
   * It never takes back what somebody else did. When somebody else changed the place since, their edit stays, the answer is a refusal with a sentence, and the next Undo goes on to the change before it.
   *
   * It answers when it is shown.
   */
  abstract undo(): Promise<DbxEditorCommitResult>;
  /**
   * Makes the change that was last undone again. It answers when it is shown.
   */
  abstract redo(): Promise<DbxEditorCommitResult>;

  // MARK: Saving
  /**
   * Saves what is unsaved, or tries the save that failed again. An open draft is committed first.
   */
  abstract save(): Promise<DbxEditorCommitResult>;
  /**
   * Drops a problem for good.
   *
   * @param problemId - The problem.
   */
  abstract discard(problemId: DbxEditorProblemId): Promise<void>;
  /**
   * Runs the changes of all backups on the document as it is now, the oldest visit first. So where two of them changed the same place, the later one stays.
   *
   * A change that no longer fits becomes a problem, and one that changes nothing any more is dropped.
   */
  abstract restoreBackup(): Promise<DbxEditorCommitResult>;
  /**
   * Drops the backups of all earlier visits for good.
   */
  abstract discardBackup(): void;

  // MARK: Entries
  /**
   * Draws the page as it would be with a proposal accepted. Nothing is changed or saved.
   *
   * It ends with the next edit, draft or Undo, with Escape, and when the proposal is accepted, closed, or does not fit any more. Accepting it then moves nothing on the page.
   *
   * @param entryId - The pending entry. None = draw the document again. That happens at once.
   * @returns Whether a proposal is on show now. It is not when the entry is not pending or does not fit.
   */
  abstract showProposal(entryId?: Maybe<DbxEditorEntryId>): Promise<boolean>;
  /**
   * Runs the edits of a pending entry and closes it.
   *
   * @param entry - The entry.
   */
  abstract accept(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult>;
  /**
   * Closes a pending entry without running it.
   *
   * @param entry - The entry.
   */
  abstract decline(entry: DbxEditorEntry<E, U>): Promise<DbxEditorDeclineResult>;
  /**
   * Takes back any applied entry, whoever made it.
   *
   * @param entry - The entry.
   */
  abstract revert(entry: DbxEditorEntry<E, U>): Promise<DbxEditorCommitResult>;
}
