import { computed, inject, signal, type Signal } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { areEqualPOJOValues, type Maybe, type Milliseconds } from '@dereekb/util';
import { type DbxEditorRefusal } from './editor';
import { type DbxEditorDraft, DbxEditorSession } from './editor.session';

/**
 * How long the arrow keys rest before their steps become one change.
 */
export const DEFAULT_DBX_EDITOR_KEYS_REST: Milliseconds = 400;

/**
 * The id of a dragged thing, as the part that draws it knows it.
 */
export type DbxEditorDragId = string;

/**
 * Where a dragged thing is now. An app adds what it needs to say so, such as a box.
 */
export interface DbxEditorDragChange {
  /**
   * What is dragged. A change that names nothing is left out.
   */
  readonly id?: Maybe<DbxEditorDragId>;
}

/**
 * A change that names what is dragged.
 */
export type DbxEditorNamedDragChange<C extends DbxEditorDragChange> = C & { readonly id: DbxEditorDragId };

/**
 * Input of {@link dbxEditorDragDraft}.
 */
export interface DbxEditorDragDraftConfig<D, E, C extends DbxEditorDragChange> {
  /**
   * Defaults to the one of the `[dbxEditor]` around the caller. When there is none, nothing can be dragged and every call does nothing.
   */
  readonly session?: Maybe<DbxEditorSession<D, E>>;
  /**
   * The edits that put the thing where it is now. All of them, not only the last step.
   *
   * @param document - The document as it was when the drag began. The one on show has the drag in it already.
   * @param change - The thing, and where it is now.
   */
  readonly editsOf: (document: D, change: DbxEditorNamedDragChange<C>) => readonly E[];
  /**
   * What the change is called.
   */
  readonly labelOf: (document: D, id: DbxEditorDragId) => string;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_KEYS_REST}.
   */
  readonly keysRest?: Maybe<Milliseconds>;
}

/**
 * What a part that lets things be dragged calls.
 */
export interface DbxEditorDragDraft<C extends DbxEditorDragChange> {
  /**
   * What is being moved, and where it is. Draw it there: the document follows only once the edits have been run.
   */
  readonly movingSignal: Signal<Maybe<C>>;
  /**
   * Why it cannot be where it is. After a drop that was refused it stays until the next step.
   */
  readonly refusalSignal: Signal<Maybe<DbxEditorRefusal>>;
  /**
   * One step of a drag.
   *
   * @param change - Where the thing is now.
   */
  move(change: C): void;
  /**
   * The end of a drag. With no {@link move} before it, it is one step of a key.
   *
   * @param change - Where the thing is now.
   */
  drop(change: C): void;
  /**
   * The drag was given up. Nothing happened.
   */
  cancel(): void;
  /**
   * Forgets the refusal.
   */
  clearRefusal(): void;
}

interface DbxEditorMovingThing<D, E, C extends DbxEditorDragChange> {
  readonly change: DbxEditorNamedDragChange<C>;
  readonly draft: DbxEditorDraft<E>;
  /**
   * The document when the draft began.
   */
  readonly document: D;
}

/**
 * Makes a drag one change of the editor: each step is an update of one draft, the drop commits it, and giving up drops it.
 *
 * It names nothing that is dragged, so it serves a box on a picture as well as the edge of a column. For the boxes of `dbx-layout-boxes-canvas`, `[dbxEditorBoxes]` does it all.
 *
 * - A key that is held down is many steps with no end of their own. They are one change, once the keys rest.
 * - Something else can end the draft, such as a save or an Undo. The next step then begins another one.
 *
 * Call it in an injection context. What is still being moved when that is destroyed is committed.
 *
 * @param config - What a dragged thing asks for.
 * @returns What to call for each step.
 *
 * @example
 * ```ts
 * readonly drag = dbxEditorDragDraft<Page, PageEdit, { readonly id: string; readonly width: number }>({
 *   editsOf: (_page, { id, width }) => [{ op: 'column.width', column: id, width }],
 *   labelOf: () => 'Resize column'
 * });
 * ```
 */
export function dbxEditorDragDraft<D, E, C extends DbxEditorDragChange>(config: DbxEditorDragDraftConfig<D, E, C>): DbxEditorDragDraft<C> {
  const session = config.session ?? (inject(DbxEditorSession, { optional: true }) as Maybe<DbxEditorSession<D, E>>);
  const keysRest = config.keysRest ?? DEFAULT_DBX_EDITOR_KEYS_REST;
  const movingSignal = signal<Maybe<DbxEditorMovingThing<D, E, C>>>(undefined);
  const refusalSignal = signal<Maybe<DbxEditorRefusal>>(undefined);

  /**
   * The newest draft. Its refusal is on show, also after it ended.
   */
  let newest: Maybe<DbxEditorDraft<E>>;
  let restTimer: Maybe<ReturnType<typeof setTimeout>>;
  let isDragging = false;
  /**
   * Where a thing was when something else ended the draft of its drag. Letting go right there is no change.
   */
  let endedAt: Maybe<C>;

  const isNamed = (change: C): change is DbxEditorNamedDragChange<C> => change.id != null;

  const stopResting = (): void => {
    clearTimeout(restTimer ?? undefined);
    restTimer = undefined;
  };

  const showRefusal = (draft: DbxEditorDraft<E>, refusal: Maybe<DbxEditorRefusal>): void => {
    if (newest === draft) {
      refusalSignal.set(refusal);
    }
  };

  const onDraftOver = (draft: DbxEditorDraft<E>): void => {
    const moving = movingSignal();

    if (moving?.draft === draft) {
      endedAt = isDragging ? moving.change : undefined;
      stopResting();
      movingSignal.set(undefined);
    }
  };

  const begin = (session: DbxEditorSession<D, E>, document: D, change: DbxEditorNamedDragChange<C>): void => {
    const draft = session.beginDraft({ label: config.labelOf(document, change.id) });
    newest = draft;
    movingSignal.set({ change, draft, document });
    draft.refusal$.subscribe({ next: (x) => showRefusal(draft, x), complete: () => onDraftOver(draft) });
    draft.update(config.editsOf(document, change));
  };

  const step = (change: C): void => {
    const moving = movingSignal();

    if (moving == null) {
      void session?.showProposal(); // the edits are made of the document, and not of a proposal that is on show
    }

    const document = session?.documentSignal();

    if (session != null && document != null && isNamed(change)) {
      const isTaken = moving?.change.id === change.id && moving.draft.update(config.editsOf(moving.document, change));

      if (isTaken) {
        movingSignal.set({ ...moving, change });
      } else {
        begin(session, document, change);
      }
    }
  };

  const commit = (): void => {
    const draft = movingSignal()?.draft;
    stopResting();

    // it ends before it answers. When its edits could not be run it stays open, and the answer says why
    void draft?.commit('shown').then((x) => {
      if (!x.ok) {
        showRefusal(draft, x.refusal);
      }
    });
  };

  clean(commit);

  return {
    movingSignal: computed(() => movingSignal()?.change),
    refusalSignal: refusalSignal.asReadonly(),
    move(change) {
      stopResting();
      isDragging = true;
      endedAt = undefined;
      step(change);
    },
    drop(change) {
      const isDrop = isDragging;
      const isNothingNew = isDrop && endedAt != null && areEqualPOJOValues(endedAt, change);
      isDragging = false;
      endedAt = undefined;

      if (!isNothingNew) {
        step(change);

        if (isDrop) {
          commit();
        } else {
          stopResting();
          restTimer = setTimeout(commit, keysRest);
        }
      }
    },
    cancel() {
      const draft = movingSignal()?.draft;
      isDragging = false;
      stopResting();
      draft?.cancel();
      endedAt = undefined;
      movingSignal.set(undefined);
      refusalSignal.set(undefined);
    },
    clearRefusal: () => refusalSignal.set(undefined)
  };
}
