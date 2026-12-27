import { type Maybe, type ReadableError } from '@dereekb/util';
import { type LoadingState } from '@dereekb/rxjs';
import { type Observable } from 'rxjs';

// MARK: Address
/**
 * The id of a document. Two editors on one screen have two.
 */
export type DbxEditorDocumentId = string;

/**
 * Names one thing in a document, such as `item-3/part-12`. The app decides the format. The editor only compares addresses, and asks {@link DbxEditorDocumentSource.nodeOf} about them.
 *
 * An address must stay the same for as long as the thing exists. Make it of ids and never of list positions, so that it survives a move and a reload, and so that a click, a key press, a command and an agent all name the thing the same way.
 */
export type DbxEditorAddress = string;

/**
 * Counts the saved edits of a document. It never goes down, and every saved edit raises it.
 *
 * It may stay the same when something other than an edit changed the document, so the editor never uses it to decide whether a document changed.
 */
export type DbxEditorRevision = number;

/**
 * Who made an edit: `person`, or the name of an agent. For display only. A server decides who may do what from the sign-in, never from this.
 */
export type DbxEditorAuthor = string;

/**
 * The author of an edit that does not name one.
 */
export const DEFAULT_DBX_EDITOR_AUTHOR: DbxEditorAuthor = 'person';

/**
 * One thing in a document that can be selected.
 */
export interface DbxEditorNode {
  readonly address: DbxEditorAddress;
  /**
   * What it is, in the app's own words. A tool says which kinds it takes.
   */
  readonly kind: string;
  /**
   * What a person reads, such as "Part 12".
   */
  readonly label: string;
  /**
   * What holds it. Escape goes there. None = it lies directly in the document.
   */
  readonly parent?: Maybe<DbxEditorAddress>;
}

// MARK: Snapshot
/**
 * A document as it is saved.
 */
export interface DbxEditorSnapshot<D> {
  readonly document: D;
  readonly revision: DbxEditorRevision;
  /**
   * When it was last saved. The bar shows it, and a change that replaced a newer save names it.
   */
  readonly savedAt?: Maybe<Date>;
  /**
   * Who saved it last, when the app knows.
   */
  readonly savedBy?: Maybe<DbxEditorAuthor>;
}

// MARK: Entry
/**
 * The state of a {@link DbxEditorEntry}.
 *
 * - `pending`: a proposal that waits for a person.
 * - `applied`: it is in the document.
 * - `declined`: a person closed the proposal, and it never ran.
 * - `undone`: it was in the document, and was taken back.
 */
export type DbxEditorEntryState = 'pending' | 'applied' | 'declined' | 'undone';

/**
 * The id of a {@link DbxEditorEntry}.
 */
export type DbxEditorEntryId = string;

/**
 * One edit the app keeps beside the document: a proposal that waits, or an edit that was made.
 *
 * `E` is one edit, and `U` what the app needs to take edits back.
 */
export interface DbxEditorEntry<E, U = unknown> {
  readonly id: DbxEditorEntryId;
  readonly state: DbxEditorEntryState;
  readonly by: DbxEditorAuthor;
  readonly at?: Maybe<Date>;
  readonly label?: Maybe<string>;
  readonly edits: readonly E[];
  /**
   * What the app needs to take it back. The editor keeps it and never reads it.
   */
  readonly undo?: Maybe<U>;
}

/**
 * What a change went over: a newer save of the same place.
 *
 * The current user goes first, so nobody is asked. Undo shows that save.
 */
export interface DbxEditorReplaced {
  readonly at: readonly DbxEditorAddress[];
  readonly savedAt?: Maybe<Date>;
  readonly savedBy?: Maybe<DbxEditorAuthor>;
}

/**
 * An entry with what the editor knows about it. An app never sets these two values.
 */
export interface DbxEditorListedEntry<E, U = unknown> extends DbxEditorEntry<E, U> {
  /**
   * What it went over when it was saved in this editor, if anything.
   */
  readonly replaced?: Maybe<DbxEditorReplaced>;
  /**
   * Whether an unsaved change already accepts it or takes it back. There is nothing to decide about it until that is saved.
   */
  readonly isWaiting?: Maybe<boolean>;
}

// MARK: Move
/**
 * Where one thing goes. By address and never by position, so that a drop, a key press and an agent all say the same.
 */
export interface DbxEditorMove {
  readonly address: DbxEditorAddress;
  /**
   * What holds it afterwards. None = it lies directly in the document.
   */
  readonly container?: Maybe<DbxEditorAddress>;
  /**
   * What comes right after it. None = it goes last.
   */
  readonly before?: Maybe<DbxEditorAddress>;
}

/**
 * Where a thing is or goes, without the thing.
 */
export type DbxEditorPlace = Omit<DbxEditorMove, 'address'>;

// MARK: Change
/**
 * What every {@link DbxEditorChange} has.
 */
export interface DbxEditorChangeInfo {
  readonly by: DbxEditorAuthor;
  /**
   * What a person reads in Undo and in the lists, such as "Move part 12".
   */
  readonly label?: Maybe<string>;
}

/**
 * Run these edits, in order.
 */
export interface DbxEditorEditChange<E> extends DbxEditorChangeInfo {
  readonly type: 'edit';
  readonly edits: readonly E[];
}

/**
 * Run the edits of a pending entry, and close it.
 */
export interface DbxEditorAcceptChange<E, U = unknown> extends DbxEditorChangeInfo {
  readonly type: 'accept';
  readonly entry: DbxEditorEntry<E, U>;
}

/**
 * Take an applied entry back, with the `undo` of the entry.
 */
export interface DbxEditorRevertChange<E, U = unknown> extends DbxEditorChangeInfo {
  readonly type: 'revert';
  readonly entry: DbxEditorEntry<E, U>;
}

/**
 * One change of the document, and one step of Undo. All of its edits run, or none do.
 */
export type DbxEditorChange<E, U = unknown> = DbxEditorEditChange<E> | DbxEditorAcceptChange<E, U> | DbxEditorRevertChange<E, U>;

// MARK: Refusal
/**
 * Why something was refused. It is an answer, and not a thrown error.
 *
 * `code` is for code, and `message` is a sentence for a person. `dbx-error` can show it as it is.
 */
export interface DbxEditorRefusal extends ReadableError {
  readonly code: string;
  readonly message: string;
  /**
   * The thing the refusal is about.
   */
  readonly at?: Maybe<DbxEditorAddress>;
  /**
   * Set when it was refused only because the document is already as the change would make it.
   *
   * A change that runs again, after news or out of a backup, is then dropped without a word, since nothing is lost.
   */
  readonly isAlreadyDone?: Maybe<boolean>;
}

/**
 * The answer of something that was refused. Nothing has changed.
 */
export interface DbxEditorRefused {
  readonly ok: false;
  readonly refusal: DbxEditorRefusal;
}

/**
 * Makes the answer of something that was refused.
 *
 * @param refusal - Why it was refused.
 * @returns The answer.
 *
 * @example
 * ```ts
 * return dbxEditorRefused({ code: 'NO_SUCH_SECTION', message: 'That section is not on the page any more.', at: address });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function dbxEditorRefused(refusal: DbxEditorRefusal): DbxEditorRefused {
  return { ok: false, refusal };
}

// MARK: Apply
/**
 * Input of {@link DbxEditorDocumentSource.apply}.
 */
export interface DbxEditorApplyInput<D, E, U = unknown> {
  readonly document: D;
  readonly change: DbxEditorChange<E, U>;
}

/**
 * What a document is after a change that fits.
 */
export interface DbxEditorApplied<D, U = unknown> {
  readonly ok: true;
  /**
   * The new document. The input document must be left as it was.
   */
  readonly document: D;
  /**
   * What the change reached. The editor marks these places, and compares them with what somebody else changed.
   *
   * They must name places as finely as {@link DbxEditorDocumentSource.diff} does. When one says `item-3` and the other `item-3/title`, the editor cannot see that they are the same place.
   */
  readonly touched: readonly DbxEditorAddress[];
  /**
   * What takes the change back. It comes back as the `undo` of the entry of a `revert`.
   */
  readonly undo?: Maybe<U>;
  /**
   * Sentences to show beside a change that worked, such as "The text is longer than its place."
   */
  readonly notes?: Maybe<readonly string[]>;
  /**
   * Set when only the save can finish the change, such as an edit that a server has to work out. What comes back at `touched` is then the change's own work, and is not taken for the edit of somebody else.
   */
  readonly isFinishedBySave?: Maybe<boolean>;
}

/**
 * The answer of {@link DbxEditorDocumentSource.apply}.
 */
export type DbxEditorApplyResult<D, U = unknown> = DbxEditorApplied<D, U> | DbxEditorRefused;

// MARK: Save
/**
 * The id of a {@link DbxEditorChangeset}. It is unique across people, tabs and visits.
 */
export type DbxEditorChangesetId = string;

/**
 * What is sent to be saved: all of it or none of it.
 */
export interface DbxEditorChangeset<E, U = unknown> {
  /**
   * Made by the editor. When a save fails with no answer, the editor sends the same changeset again. A changeset that is already saved must answer as saved, and must not run twice.
   */
  readonly id: DbxEditorChangesetId;
  /**
   * The revision the changes were made on.
   */
  readonly baseRevision: DbxEditorRevision;
  /**
   * In order. Exactly one when the editor saves each change, and when `propose` is set.
   */
  readonly changes: readonly DbxEditorChange<E, U>[];
  /**
   * Do not change the document. Keep the edits as a pending entry.
   */
  readonly propose?: Maybe<boolean>;
}

/**
 * The answer of a save that worked.
 */
export interface DbxEditorSaved<D, E, U = unknown> {
  readonly ok: true;
  /**
   * The document as it is now. It may hold more than the changes.
   */
  readonly snapshot: DbxEditorSnapshot<D>;
  /**
   * The entry each change became, in order. None = the app keeps none.
   *
   * The editor adds the `undo` that `apply` answered to an entry that has none. A server that accepts a save made on an older revision has to answer each entry's `undo` itself, since what the editor holds was worked out on the older document.
   */
  readonly entries?: Maybe<readonly DbxEditorEntry<E, U>[]>;
  /**
   * What each change went over, in order: a newer save of the same place.
   *
   * A server that accepts a save made on an older revision should say it. Without it the editor marks only what reached it through `snapshot$` before the answer.
   */
  readonly replaced?: Maybe<readonly Maybe<DbxEditorReplaced>[]>;
  readonly notes?: Maybe<readonly string[]>;
}

/**
 * The document moved on since `baseRevision`, and nothing was saved. The editor runs the changes again on `conflict`, and sends them again by itself.
 */
export interface DbxEditorConflict<D> {
  readonly ok: false;
  readonly conflict: DbxEditorSnapshot<D>;
}

/**
 * One change was refused, and nothing was saved.
 */
export interface DbxEditorSaveRefused extends DbxEditorRefused {
  /**
   * Which change of the changeset.
   */
  readonly index: number;
}

/**
 * The answer of {@link DbxEditorDocumentSource.save}.
 */
export type DbxEditorSaveResult<D, E, U = unknown> = DbxEditorSaved<D, E, U> | DbxEditorConflict<D> | DbxEditorSaveRefused;

// MARK: Diff
/**
 * Input of {@link DbxEditorDocumentSource.diff}.
 */
export interface DbxEditorDiffInput<D> {
  readonly before: D;
  readonly after: D;
}

/**
 * One place where two states of a document differ.
 */
export interface DbxEditorDifference {
  readonly at: DbxEditorAddress;
  /**
   * What a person reads, such as "Text".
   */
  readonly label?: Maybe<string>;
  readonly before?: unknown;
  readonly after?: unknown;
}

/**
 * Whether the thing at a difference is new, gone, or there in both states.
 */
export type DbxEditorDifferenceState = 'added' | 'removed' | 'changed';

/**
 * A difference with what the editor knows about it. An app never sets these values.
 */
export interface DbxEditorListedDifference extends DbxEditorDifference {
  readonly state: DbxEditorDifferenceState;
  /**
   * The thing as it is now, or as it was saved when it is gone. None = the address names nothing in either.
   */
  readonly node?: Maybe<DbxEditorNode>;
  /**
   * What holds the thing.
   */
  readonly parent?: Maybe<DbxEditorNode>;
}

// MARK: Proposal
/**
 * A place where a proposal puts something: a thing that is new, or that moves.
 */
export interface DbxEditorLanding {
  /**
   * The thing.
   */
  readonly address: DbxEditorAddress;
  /**
   * What holds it then. None = it lies directly in the document.
   */
  readonly container?: Maybe<DbxEditorAddress>;
  /**
   * What comes after it then and is in the document already, the nearest first. Empty = it goes last.
   *
   * There are several, since the nearest one may not be drawn.
   */
  readonly followers: readonly DbxEditorAddress[];
}

/**
 * A pending entry, and what accepting it now would come to.
 */
export interface DbxEditorProposal<D, E, U = unknown> {
  readonly entry: DbxEditorListedEntry<E, U>;
  /**
   * What `apply` answered for it on the document with the unsaved changes: the document and what it touches, or why it does not fit any more.
   */
  readonly result: DbxEditorApplyResult<D, U>;
  /**
   * Where it puts things. It needs the source's `placeOf`. Empty = it only changes what stays where it is, or it does not fit.
   */
  readonly landings: readonly DbxEditorLanding[];
  /**
   * Whether the page draws the document of this proposal right now. See `DbxEditorSession.showProposal`.
   */
  readonly isShown: boolean;
}

// MARK: Redo
/**
 * An entry that a `revert` took back, and that a person wants again.
 */
export interface DbxEditorUndone<E, U = unknown> {
  /**
   * The entry, as the save of the `revert` answered it.
   */
  readonly entry: DbxEditorEntry<E, U>;
  /**
   * What `apply` answered as the `undo` of the `revert`. It leads back to the document with the entry in it.
   */
  readonly undo?: Maybe<U>;
}

// MARK: Source
/**
 * The answer of {@link DbxEditorDocumentSource.decline}.
 */
export type DbxEditorDeclineResult = { readonly ok: true } | DbxEditorRefused;

/**
 * ONE document, as the editor sees it. The app writes this, and it is the whole of what the editor asks of an app's data.
 *
 * Every call that reads, runs or stores an edit is async, so an app may do it in the browser or on a server. An answer the app can foresee (a refusal, a conflict) is a value. A rejected promise means that something broke.
 *
 * `D` is the document, `E` one edit, and `U` what the app needs to take an edit back. The editor never looks inside any of them. `E` and `U` must be plain JSON, since unsaved changes are backed up in the browser.
 *
 * An edit names things by their address and holds values, and nothing that only a screen knows. Then an agent can make or propose the same edits without a browser.
 *
 * @example
 * ```ts
 * const source: DbxEditorDocumentSource<Page, PageEdit, PageUndo> = {
 *   id: pageId,
 *   snapshot$: pageStore.snapshot$,
 *   nodeOf: (page, address) => findPageNode(page, address),
 *   async apply({ document, change }) {
 *     return change.type === 'revert' ? revertPage(document, change.entry.undo) : editPage(document, change.type === 'edit' ? change.edits : change.entry.edits);
 *   },
 *   save: (changeset) => pageApi.edit(changeset),
 *   async diff({ before, after }) {
 *     return pageDifferences(before, after);
 *   }
 * };
 * ```
 */
export interface DbxEditorDocumentSource<D, E, U = unknown> {
  /**
   * The document's own id.
   */
  readonly id: DbxEditorDocumentId;
  /**
   * The saved document: first when it loads, then again whenever it changes, whoever changed it. The editor subscribes again to retry a load that failed.
   */
  readonly snapshot$: Observable<LoadingState<DbxEditorSnapshot<D>>>;
  /**
   * The edits kept beside the document: every pending one, and the recent ones. None = there is no pending list, and nobody else's edit can be taken back.
   */
  readonly entries$?: Maybe<Observable<readonly DbxEditorEntry<E, U>[]>>;
  /**
   * What an address names in this document, or nothing when it names nothing.
   *
   * It is synchronous, since it only looks something up in a document that is already here.
   *
   * The node may have another address than the one asked for. An app with the holder in the address answers with the new one for a section that was moved, and the editor goes on with that.
   */
  nodeOf(document: D, address: DbxEditorAddress): Maybe<DbxEditorNode>;
  /**
   * What the document would be after a change. It saves nothing and never changes its input. All edits run, or none do.
   *
   * It runs for a commit, for each step of a drag, for a preview, for each pending entry (to know what accepting it would do), and again when the document changed underneath. A change that is refused then leaves the document and becomes a problem for the person. A promise that rejects counts as a refusal.
   *
   * A `revert` must be refused when its place was changed since. Comparing the value alone is not enough for a value that can come back, such as something that was hidden, shown and hidden again. The editor covers that case itself for the changes made in it, when there is a `diff`.
   */
  apply(input: DbxEditorApplyInput<D, E, U>): Promise<DbxEditorApplyResult<D, U>>;
  /**
   * Stores changes. The editor sends one changeset at a time. An app that keeps entries stores them in the same write.
   *
   * The same changeset may come twice, with the same `id`. The second time it must answer as saved and must not run again.
   */
  save(changeset: DbxEditorChangeset<E, U>): Promise<DbxEditorSaveResult<D, E, U>>;
  /**
   * What differs between two states.
   *
   * None = the editor cannot tell places apart. Everything else works, but no change is marked as having replaced a newer save, and Undo relies on `apply` alone to refuse a `revert` whose place was changed since.
   */
  diff?(input: DbxEditorDiffInput<D>): Promise<readonly DbxEditorDifference[]>;
  /**
   * The edits that move one thing, or nothing when it may not go there. A drop and a key press commit them as one change. None = nothing in this document can be arranged.
   *
   * It may answer a refusal in place of nothing, to say why. A drop there then shows that sentence, and else "It cannot go there."
   *
   * It is synchronous, since a place asks it during a drag whether it takes the thing. It is also the only rule about what goes where, so a person and an agent are held to the same one.
   */
  editsForMove?(document: D, move: DbxEditorMove): Maybe<readonly E[] | DbxEditorRefused>;
  /**
   * What moving a thing to a place is called, in Undo and in the lists. None, or nothing answered = "Move" and the label of the thing.
   *
   * It is needed for a thing from outside of the document, since dropping that adds something, such as "Place Panel 3 of source page 4".
   */
  labelForMove?(document: D, move: DbxEditorMove): Maybe<string>;
  /**
   * Where a thing is: what holds it, and what comes right after it, also when that is not drawn. Nothing for a thing with no place of its own, such as a text in a section. It is the other half of `editsForMove`.
   *
   * With it, a proposal that moves or adds a thing is marked where the thing would land. None = it is marked at the thing itself, or at the page when the thing is new.
   */
  placeOf?(document: D, address: DbxEditorAddress): Maybe<DbxEditorPlace>;
  /**
   * The change that puts an entry back after a `revert` took it out: for Redo, and for the Undo of a `revert`. None, or nothing answered = the edits of the entry run again, as a new change.
   *
   * It is needed when running the edits again is not the same, above all when they create something and the document gives it a new id. The next steps of Redo name the old one, and would be refused.
   *
   * An edit that names the id itself needs nothing of this.
   */
  changeForRedo?(undone: DbxEditorUndone<E, U>): Maybe<DbxEditorChange<E, U>>;
  /**
   * Closes a pending entry without running it. None = proposals cannot be declined.
   */
  decline?(entry: DbxEditorEntry<E, U>): Promise<DbxEditorDeclineResult>;
}
