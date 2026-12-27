import {
  DEFAULT_DBX_EDITOR_AUTHOR,
  type DbxEditorAddress,
  type DbxEditorAuthor,
  type DbxEditorChange,
  type DbxEditorChangeset,
  type DbxEditorChangesetId,
  type DbxEditorDocumentSource,
  type DbxEditorEntry,
  type DbxEditorMove,
  type DbxEditorNode,
  type DbxEditorPlace,
  type DbxEditorRefused,
  dbxEditorRefused,
  type DbxEditorReplaced,
  type DbxEditorSaveResult,
  type DbxEditorSnapshot
} from '@dereekb/dbx-web/editor';
import { successResult } from '@dereekb/rxjs';
import { areEqualPOJOValues, type Maybe, type Milliseconds } from '@dereekb/util';
import { BehaviorSubject, map } from 'rxjs';

// MARK: Model
/**
 * Every place of a document with what it holds. What comes before a `#` is the address of the place, so a section can have several.
 */
export type DocExtensionEditorExampleCells = Record<string, unknown>;

/**
 * What one place held before a change, and what it must still hold for the change to be taken back.
 */
export interface DocExtensionEditorExampleUndoCell {
  readonly at: string;
  readonly before?: unknown;
  readonly after?: unknown;
}

export type DocExtensionEditorExampleUndo = readonly DocExtensionEditorExampleUndoCell[];

/**
 * The app's own edit code for one kind of document. It is plain code, so a server can run it too.
 */
export interface DocExtensionEditorExampleModel<D, E> {
  readonly edit: (document: D, edit: E) => D | DbxEditorRefused;
  readonly cellsOf: (document: D) => DocExtensionEditorExampleCells;
  /**
   * Makes a document of its places. What is no place, and so no part of an Undo, comes from the document as it is.
   */
  readonly documentOf: (cells: DocExtensionEditorExampleCells, document: D) => D;
  readonly nodeOf: (document: D, address: DbxEditorAddress) => Maybe<DbxEditorNode>;
  /**
   * The edits that move a thing, or why it cannot go there.
   */
  readonly editsForMove?: Maybe<(document: D, move: DbxEditorMove) => Maybe<readonly E[] | DbxEditorRefused>>;
  /**
   * What moving a thing is called, when it is not "Move" and its label.
   */
  readonly labelForMove?: Maybe<(document: D, move: DbxEditorMove) => Maybe<string>>;
  /**
   * Where a thing is. With it, a proposal is marked where it would put something.
   */
  readonly placeOf?: Maybe<(document: D, address: DbxEditorAddress) => Maybe<DbxEditorPlace>>;
  /**
   * Whether the document names what an edit adds. Running the edit again would then give it another name, so Redo puts the edit back that was undone.
   */
  readonly namesNewThings?: Maybe<boolean>;
}

interface DocExtensionEditorExampleRun<D> {
  readonly ok: true;
  readonly document: D;
  readonly undo: DocExtensionEditorExampleUndo;
  readonly touched: readonly DbxEditorAddress[];
}

type DocExtensionEditorExampleRunResult<D> = DocExtensionEditorExampleRun<D> | DbxEditorRefused;

function isDocExtensionEditorExampleRefused(result: unknown): result is DbxEditorRefused {
  return (result as Partial<DbxEditorRefused>).ok === false;
}

function addressOfDocExtensionEditorExampleCell(cell: string): DbxEditorAddress {
  return cell.split('#')[0];
}

/**
 * What a person calls a place that belongs to the thing itself, such as "Photo" for `row-photo#photo`.
 *
 * @param cell - The place.
 * @returns The label. None = the address says it all.
 */
function labelOfDocExtensionEditorExampleCell(cell: string): Maybe<string> {
  const name = cell.split('#')[1];
  return name == null ? undefined : `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/**
 * The places where two documents differ.
 *
 * @param model - The edit code of the document.
 * @param before - One document.
 * @param after - The other.
 * @returns The places, with what each held.
 */
export function docExtensionEditorExampleDifferences<D, E>(model: DocExtensionEditorExampleModel<D, E>, before: D, after: D): DocExtensionEditorExampleUndo {
  const a = model.cellsOf(before);
  const b = model.cellsOf(after);
  return Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
    .filter((x) => !areEqualPOJOValues(a[x], b[x]))
    .map((x) => ({ at: x, before: a[x], after: b[x] }));
}

function runOfDocExtensionEditorExample<D, E>(model: DocExtensionEditorExampleModel<D, E>, before: D, after: D): DocExtensionEditorExampleRun<D> {
  const undo = docExtensionEditorExampleDifferences(model, before, after);
  return { ok: true, document: after, undo, touched: Array.from(new Set(undo.map((x) => addressOfDocExtensionEditorExampleCell(x.at)))) };
}

/**
 * Runs edits on a document: all of them or none.
 *
 * @param model - The edit code of the document.
 * @param document - The document.
 * @param edits - The edits.
 * @returns The new document, or why not.
 */
export function editDocExtensionEditorExample<D, E>(model: DocExtensionEditorExampleModel<D, E>, document: D, edits: readonly E[]): DocExtensionEditorExampleRunResult<D> {
  let working = document;
  let refused: Maybe<DbxEditorRefused>;

  for (const edit of edits) {
    const next = refused ?? model.edit(working, edit);

    if (isDocExtensionEditorExampleRefused(next)) {
      refused = next;
    } else {
      working = next;
    }
  }

  return refused ?? runOfDocExtensionEditorExample(model, document, working);
}

/**
 * Takes a change back, unless one of its places holds something else by now.
 *
 * @param model - The edit code of the document.
 * @param document - The document.
 * @param undo - What the change answered.
 * @returns The new document, or why not.
 */
export function revertDocExtensionEditorExample<D, E>(model: DocExtensionEditorExampleModel<D, E>, document: D, undo: DocExtensionEditorExampleUndo): DocExtensionEditorExampleRunResult<D> {
  const cells = model.cellsOf(document);
  const changed = undo.find((x) => !areEqualPOJOValues(cells[x.at], x.after));
  let result: DocExtensionEditorExampleRunResult<D>;

  if (changed == null) {
    undo.forEach((x) => {
      if (x.before === undefined) {
        delete cells[x.at];
      } else {
        cells[x.at] = x.before;
      }
    });

    result = runOfDocExtensionEditorExample(model, document, model.documentOf(cells, document));
  } else {
    result = dbxEditorRefused({ code: 'CHANGED_SINCE', message: 'Somebody changed it since, so it stays as it is.', at: addressOfDocExtensionEditorExampleCell(changed.at) });
  }

  return result;
}

function runDocExtensionEditorExampleChange<D, E>(model: DocExtensionEditorExampleModel<D, E>, document: D, change: DbxEditorChange<E, DocExtensionEditorExampleUndo>): DocExtensionEditorExampleRunResult<D> {
  let result: DocExtensionEditorExampleRunResult<D>;

  switch (change.type) {
    case 'edit':
      result = editDocExtensionEditorExample(model, document, change.edits);
      break;
    case 'accept':
      result = editDocExtensionEditorExample(model, document, change.entry.edits);
      break;
    case 'revert':
      result = revertDocExtensionEditorExample(model, document, change.entry.undo ?? []);
      break;
  }

  return result;
}

// MARK: Server
/**
 * What goes wrong with the next save.
 *
 * - `offline`: it never arrives.
 * - `lost-answer`: it is stored, and the answer is lost.
 * - `refused`: the server does not allow it.
 */
export type DocExtensionEditorExampleTrouble = 'offline' | 'lost-answer' | 'refused';

type DocExtensionEditorExampleEntry<E> = DbxEditorEntry<E, DocExtensionEditorExampleUndo>;

/**
 * What the server answers for a changeset, also when it is sent again.
 */
interface DocExtensionEditorExampleStored<E> {
  readonly entries: readonly DocExtensionEditorExampleEntry<E>[];
  readonly replaced: readonly Maybe<DbxEditorReplaced>[];
}

/**
 * One write of the document, and the places it changed.
 */
interface DocExtensionEditorExampleWrite extends DbxEditorReplaced {
  readonly revision: number;
}

function waitDocExtensionEditorExample(ms: Milliseconds): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * The time a live database takes to answer a save after it told everybody about it.
 */
const DOC_EXTENSION_EDITOR_EXAMPLE_ANSWER_TIME: Milliseconds = 20;

export interface DocExtensionEditorExampleServerEditInput<E> {
  readonly edits: readonly E[];
  readonly by: DbxEditorAuthor;
  readonly label: string;
  /**
   * Keep them as a proposal.
   */
  readonly propose: boolean;
}

/**
 * A server in memory for one document. It makes one write for each changeset, keeps the edits beside the document, knows the changesets it has stored, and tells about a write BEFORE it answers the save, as a live database does.
 */
export class DocExtensionEditorExampleServer<D, E> {
  readonly snapshot$: BehaviorSubject<DbxEditorSnapshot<D>>;
  readonly entries$ = new BehaviorSubject<readonly DocExtensionEditorExampleEntry<E>[]>([]);

  /**
   * How long a save takes.
   */
  saveTime: Milliseconds = 0;
  /**
   * How long it takes to run an edit.
   */
  applyTime: Milliseconds = 0;
  trouble: Maybe<DocExtensionEditorExampleTrouble>;
  /**
   * Whether it takes a save that was made on an older document, and says what it went over. Otherwise it answers with a conflict, and the editor saves again on the newer one.
   */
  takesOlderSaves = false;

  private readonly _stored = new Map<DbxEditorChangesetId, DocExtensionEditorExampleStored<E>>();
  private readonly _writes: DocExtensionEditorExampleWrite[] = [];
  private _entryCount = 0;

  constructor(
    readonly id: string,
    readonly model: DocExtensionEditorExampleModel<D, E>,
    document: D
  ) {
    this.snapshot$ = new BehaviorSubject<DbxEditorSnapshot<D>>({ document, revision: 1, savedAt: new Date() });
  }

  get document(): D {
    return this.snapshot$.value.document;
  }

  /**
   * What an API function does for somebody who has no browser open: it runs edits, or keeps them as a proposal.
   *
   * @param input - The edits, who sends them, and whether they wait for a person.
   * @returns Why they were refused. None = it worked.
   */
  edit(input: DocExtensionEditorExampleServerEditInput<E>): Maybe<DbxEditorRefused> {
    const { edits, by, label, propose } = input;
    const run = editDocExtensionEditorExample(this.model, this.document, edits);

    if (run.ok) {
      this._addEntries([this._makeEntry({ type: 'edit', by, label, edits }, propose ? undefined : run.undo)]);

      if (!propose) {
        this._store(run.document, by);
      }
    }

    return run.ok ? undefined : run;
  }

  /**
   * The document, as the editor sees it.
   *
   * @returns The source.
   */
  source(): DbxEditorDocumentSource<D, E, DocExtensionEditorExampleUndo> {
    const { model } = this;

    return {
      id: this.id,
      snapshot$: this.snapshot$.pipe(map((x) => successResult(x))),
      entries$: this.entries$,
      nodeOf: model.nodeOf,
      apply: async ({ document, change }) => {
        if (this.applyTime > 0) {
          await waitDocExtensionEditorExample(this.applyTime);
        }

        return runDocExtensionEditorExampleChange(model, document, change);
      },
      save: (changeset) => this._save(changeset),
      diff: async ({ before, after }) => docExtensionEditorExampleDifferences(model, before, after).map((x) => ({ at: addressOfDocExtensionEditorExampleCell(x.at), label: labelOfDocExtensionEditorExampleCell(x.at), before: x.before, after: x.after })),
      decline: async (entry) => {
        this._addEntries([{ ...entry, state: 'declined' }]);
        return { ok: true };
      },
      ...(model.editsForMove == null ? undefined : { editsForMove: model.editsForMove }),
      ...(model.labelForMove == null ? undefined : { labelForMove: model.labelForMove }),
      ...(model.placeOf == null ? undefined : { placeOf: model.placeOf }),
      ...(model.namesNewThings ? { changeForRedo: ({ entry, undo }) => ({ type: 'revert', by: DEFAULT_DBX_EDITOR_AUTHOR, entry: { ...entry, undo } }) } : undefined)
    };
  }

  private async _save(changeset: DbxEditorChangeset<E, DocExtensionEditorExampleUndo>): Promise<DbxEditorSaveResult<D, E, DocExtensionEditorExampleUndo>> {
    await waitDocExtensionEditorExample(this.saveTime);

    const trouble = this.trouble;
    this.trouble = undefined;

    if (trouble === 'offline') {
      throw new Error('The server could not be reached.');
    }

    let result: DbxEditorSaveResult<D, E, DocExtensionEditorExampleUndo>;

    if (trouble === 'refused') {
      result = { ...dbxEditorRefused({ code: 'NOT_ALLOWED', message: 'The server does not allow this change.' }), index: 0 };
    } else {
      result = this._stored.has(changeset.id) ? this._savedResult(changeset.id) : this._run(changeset);
      await waitDocExtensionEditorExample(DOC_EXTENSION_EDITOR_EXAMPLE_ANSWER_TIME);
    }

    if (trouble === 'lost-answer') {
      throw new Error('The connection was lost before the server answered.');
    }

    return result;
  }

  private _run({ id, baseRevision, changes, propose }: DbxEditorChangeset<E, DocExtensionEditorExampleUndo>): DbxEditorSaveResult<D, E, DocExtensionEditorExampleUndo> {
    const entries: DocExtensionEditorExampleEntry<E>[] = [];
    const replaced: Maybe<DbxEditorReplaced>[] = [];
    let document = this.document;
    let result: Maybe<DbxEditorSaveResult<D, E, DocExtensionEditorExampleUndo>>;

    if (baseRevision !== this.snapshot$.value.revision && !this.takesOlderSaves) {
      result = { ok: false, conflict: this.snapshot$.value };
    }

    changes.forEach((change, index) => {
      const run = result == null ? runDocExtensionEditorExampleChange(this.model, document, change) : undefined;

      if (run?.ok) {
        entries.push(this._makeEntry(change, propose ? undefined : run.undo));
        replaced.push(this._replacedSince(baseRevision, run.touched));
        document = propose ? document : run.document;
      } else if (run != null) {
        result = { ...run, index };
      }
    });

    if (result == null) {
      this._stored.set(id, { entries, replaced });
      this._addEntries(entries);

      if (!propose) {
        this._store(document, changes[0].by);
      }

      result = this._savedResult(id);
    }

    return result;
  }

  private _savedResult(id: DbxEditorChangesetId): DbxEditorSaveResult<D, E, DocExtensionEditorExampleUndo> {
    return { ok: true, snapshot: this.snapshot$.value, ...this._stored.get(id) };
  }

  /**
   * The newest write that a change goes over.
   *
   * @param baseRevision - The document that the change was made on.
   * @param touched - What the change reached.
   * @returns The write. None = nobody changed these places since.
   */
  private _replacedSince(baseRevision: number, touched: readonly DbxEditorAddress[]): Maybe<DbxEditorReplaced> {
    const write = this._writes.findLast((x) => x.revision > baseRevision && x.at.some((y) => touched.includes(y)));
    return write == null ? undefined : { at: write.at.filter((x) => touched.includes(x)), savedAt: write.savedAt, savedBy: write.savedBy };
  }

  private _makeEntry(change: DbxEditorChange<E, DocExtensionEditorExampleUndo>, undo: Maybe<DocExtensionEditorExampleUndo>): DocExtensionEditorExampleEntry<E> {
    let result: DocExtensionEditorExampleEntry<E>;

    if (change.type === 'edit') {
      this._entryCount += 1;
      result = { id: `e-${this._entryCount}`, state: undo == null ? 'pending' : 'applied', by: change.by, at: new Date(), label: change.label, edits: change.edits, undo };
    } else if (change.type === 'accept') {
      result = { ...change.entry, state: 'applied', undo };
    } else if (this.entries$.value.find((x) => x.id === change.entry.id)?.state === 'undone') {
      result = { ...change.entry, state: 'applied', undo }; // it is put back
    } else {
      result = { ...change.entry, state: 'undone' };
    }

    return result;
  }

  /**
   * Adds the newest entries on top, and puts a known one in its place.
   *
   * @param entries - The entries.
   */
  private _addEntries(entries: readonly DocExtensionEditorExampleEntry<E>[]): void {
    const current = this.entries$.value;
    const added = entries.filter((x) => !current.some((y) => y.id === x.id));
    this.entries$.next([...added.reverse(), ...current.map((x) => entries.find((y) => y.id === x.id) ?? x)]);
  }

  private _store(document: D, savedBy: DbxEditorAuthor): void {
    const revision = this.snapshot$.value.revision + 1;
    const savedAt = new Date();
    const at = docExtensionEditorExampleDifferences(this.model, this.document, document).map((x) => addressOfDocExtensionEditorExampleCell(x.at));

    this._writes.push({ revision, at: Array.from(new Set(at)), savedAt, savedBy });
    this.snapshot$.next({ document, revision, savedAt, savedBy });
  }
}

// MARK: Example
/**
 * One example document, with what the "somebody else" and "agent" buttons do to it. Each of them only needs an address and values.
 */
export interface DocExtensionEditorExample<D, E> {
  readonly server: DocExtensionEditorExampleServer<D, E>;
  /**
   * What the buttons can work on, for when nothing is selected and for "another place".
   */
  readonly targets: (document: D) => readonly DbxEditorAddress[];
  /**
   * The edits that change what an address names.
   */
  readonly rewrite: (document: D, address: DbxEditorAddress, by: DbxEditorAuthor) => readonly E[];
  /**
   * The edits that move what an address names somewhere else.
   */
  readonly move: (document: D, address: DbxEditorAddress) => Maybe<readonly E[]>;
  /**
   * The edits that add something new beside what an address names.
   */
  readonly add: (document: D, address: DbxEditorAddress) => readonly E[];
  /**
   * The edits that take what an address names out of the document.
   */
  readonly remove: (document: D, address: DbxEditorAddress) => readonly E[];
}
