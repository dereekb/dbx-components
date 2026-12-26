import { afterRenderEffect, computed, Directive, effect, ElementRef, inject, input, NgZone, untracked } from '@angular/core';
import { DbxLayoutBoxesCanvasComponent, type DbxLayoutBoxesBoxChange, type DbxLayoutBoxItemId } from '@dereekb/dbx-web/layout-boxes';
import { clean } from '@dereekb/dbx-core';
import { areEqualPOJOValues, type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { DbxEditorCanvas, type DbxEditorCanvasRefusal } from './editor.canvas';
import { dbxEditorDragDraft, type DbxEditorDragDraftConfig } from './editor.drag.draft';
import { DbxEditorOwnSelectionDirective } from './editor.own.selection.directive';
import { DbxEditorSession } from './editor.session';

/**
 * Input of {@link DbxEditorBoxesDirective}. Keep the object, since it does not change while the page is open.
 */
export interface DbxEditorBoxesConfig<D, E> extends Pick<DbxEditorDragDraftConfig<D, E, DbxLayoutBoxesBoxChange>, 'editsOf' | 'labelOf'> {
  /**
   * What a box stands for in the document. None = nothing, and pressing it selects nothing. Defaults to the id itself.
   */
  readonly addressOf?: Maybe<(id: DbxLayoutBoxItemId) => Maybe<DbxEditorAddress>>;
}

/**
 * Joins the boxes of `dbx-layout-boxes-canvas` with the editor around it.
 *
 * - What is pressed on the canvas is selected in the editor, and the other way around.
 * - Moving and resizing a box is a draft that ends as one change. So is a key that is held down.
 * - Why a box cannot be where it is shows below it.
 * - The canvas is `nested` and takes `multiple` boxes, unless it says otherwise itself. A press takes the smallest box, a press on the selected one goes one level in, and Escape goes out again. Shift, Cmd or Ctrl adds a box.
 * - A box gets the classes that `[dbxEditorSelectable]` gives to other things: `dbx-editor-selectable-selected` (when it is not the main one), `-hovered`, `-touched`, `-news` and `-proposed`.
 *
 * Every item needs an `id`. A box with none can be neither selected nor moved in the editor.
 *
 * With no `[dbxEditor]` around it, the canvas only shows the boxes, as with `readonly`. So the same template draws the picture for its readers and in the editor.
 *
 * For boxes in boxes, give the items a `parentId`, and the nodes of the document the matching `parent`.
 *
 * Do not bind `selectedId`, `selectedIds` or `selectedIndex` beside it, and do not add `dbxEditorOwnSelection`, which it brings itself.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-boxes
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-own-selection, editor-selectable, layout-boxes-canvas
 * @dbxWebMinimalExample ```html
 * <dbx-layout-boxes-canvas [items]="boxes()" [dbxEditorBoxes]="boxesConfig"></dbx-layout-boxes-canvas>
 * ```
 *
 * @example
 * ```ts
 * readonly boxesConfig: DbxEditorBoxesConfig<Picture, PictureEdit> = {
 *   editsOf: (_picture, { id, box }) => [{ op: 'box.place', id, box }],
 *   labelOf: () => 'Move box'
 * };
 * ```
 */
@Directive({
  selector: 'dbx-layout-boxes-canvas[dbxEditorBoxes]',
  exportAs: 'dbxEditorBoxes',
  hostDirectives: [DbxEditorOwnSelectionDirective]
})
export class DbxEditorBoxesDirective<D = unknown, E = unknown> {
  private readonly _boxes = inject(DbxLayoutBoxesCanvasComponent, { self: true });
  private readonly _session = inject(DbxEditorSession, { optional: true }) as Maybe<DbxEditorSession<D, E>>;

  readonly config = input.required<DbxEditorBoxesConfig<D, E>>({ alias: 'dbxEditorBoxes' });

  /**
   * The box that is being moved, and why it cannot be where it is.
   */
  readonly drag = dbxEditorDragDraft<D, E, DbxLayoutBoxesBoxChange>({
    session: this._session,
    editsOf: (document, change) => this.config().editsOf(document, change),
    labelOf: (document, id) => this.config().labelOf(document, id)
  });

  private readonly _idsByAddressSignal = computed<ReadonlyMap<DbxEditorAddress, DbxLayoutBoxItemId>>(
    () =>
      new Map(
        this._boxes.itemsSignal().flatMap(({ id }) => {
          const address = this._addressOf(id);
          return id == null || address == null ? [] : [[address, id]];
        })
      )
  );

  constructor() {
    const canvas = inject(DbxEditorCanvas, { optional: true });

    if (this._session != null && canvas != null) {
      this._connect(this._session, canvas);
    } else {
      this._boxes.setOverlay(computed(() => ({ readonly: true })));
    }
  }

  private _addressOf(id: Maybe<DbxLayoutBoxItemId>): Maybe<DbxEditorAddress> {
    const { addressOf } = this.config();
    return id == null || addressOf == null ? id : addressOf(id);
  }

  private _connect(session: DbxEditorSession<D, E>, canvas: DbxEditorCanvas): void {
    const boxes = this._boxes;
    const mainIdSignal = computed(() => this._idsByAddressSignal().get(session.selectionSignal().at(-1)?.address ?? ''));
    // none of them is the main one when something else on the page is
    const selectedIdsSignal = computed<readonly DbxLayoutBoxItemId[]>(() => (mainIdSignal() == null ? [] : session.selectionSignal().flatMap((x) => this._idsByAddressSignal().get(x.address) ?? [])), { equal: areEqualPOJOValues });

    const cssClassesSignal = computed<ReadonlyMap<DbxLayoutBoxItemId, string[]>>(() => {
      const mainId = mainIdSignal();
      const selected = new Set(session.selectionSignal().map((x) => x.address));
      const hovered = canvas.hoveredSignal();
      const touched = canvas.touchedSignal();
      const news = canvas.newsSignal();
      const proposed = canvas.proposedSignal();

      return new Map(
        Array.from(this._idsByAddressSignal()).map(([address, id]) => {
          const marks: readonly (readonly [string, boolean])[] = [
            ['selected', selected.has(address) && id !== mainId],
            ['hovered', hovered === address],
            ['touched', touched.has(address)],
            ['news', news.has(address)],
            ['proposed', proposed.has(address)]
          ];

          return [id, marks.filter(([, isSet]) => isSet).map(([name]) => `dbx-editor-selectable-${name}`)];
        })
      );
    });

    boxes.setOverlay(computed(() => ({ placedBox: this.drag.movingSignal(), cssClasses: cssClassesSignal(), nested: true, multiple: true })));

    const refusalSignal = computed<Maybe<DbxEditorCanvasRefusal>>(() => {
      const error = this.drag.refusalSignal();
      const address = session.selectionSignal().at(-1)?.address; // pressing a box selects it
      const element = boxes.boxElementsSignal().get(mainIdSignal() ?? '');
      this.drag.movingSignal(); // the reason goes along with the box
      return error == null || address == null ? undefined : { address, error, element };
    });

    clean(canvas.registerRefusal(refusalSignal));

    // it also tells about what is set below, which is selected already
    boxes.selectedIds.subscribe((value) => {
      const ids = value ?? [];
      const selectedIds = selectedIdsSignal();

      if (!areEqualPOJOValues(ids, selectedIds)) {
        const others = boxes.isAddingToSelection ? session.selectionSignal().filter((x) => !this._idsByAddressSignal().has(x.address)) : [];
        this.drag.clearRefusal();
        session.setSelection([...others.map((x) => x.address), ...ids.flatMap((id) => this._addressOf(id) ?? [])]);
        const taken = selectedIdsSignal();

        // a box that stands for nothing is not selected on the canvas either
        if (!areEqualPOJOValues(ids, taken)) {
          boxes.selectBoxes(taken);
        }
      }
    });

    effect(() => {
      const ids = selectedIdsSignal();
      untracked(() => boxes.selectBoxes(ids));
    });

    // a press takes a box by its place, so what the pointer marks must not be only what lies on top there
    const onPointerMove = (event: PointerEvent) => {
      if (event.buttons === 0) {
        const id = boxes.boxAt(event)?.id;
        const address = this._addressOf(id);
        const part = address == null ? canvas.partAround(event.target) : undefined;
        canvas.setHovered(address ?? part?.addressSignal(), part?.element ?? boxes.boxElementsSignal().get(id ?? ''));
      }
    };
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    inject(NgZone).runOutsideAngular(() => element.addEventListener('pointermove', onPointerMove, { passive: true }));
    clean(() => element.removeEventListener('pointermove', onPointerMove));

    boxes.boxMove.subscribe((x) => this.drag.move(x));
    boxes.boxChange.subscribe((x) => this.drag.drop(x));
    boxes.boxCancel.subscribe(() => this.drag.cancel());

    // each box is a part of the page like any other, so that the pointer over it, and a change inside of it, find it
    afterRenderEffect((onCleanup) => {
      const elements = boxes.boxElementsSignal();
      const unregister = untracked(() =>
        Array.from(elements).map(([id, element]) =>
          canvas.register({
            element,
            addressSignal: computed(() => {
              session.documentSignal(); // what an address names depends on the document
              const address = this._addressOf(id);
              return address == null ? undefined : session.nodeOf(address)?.address;
            })
          })
        )
      );
      onCleanup(() => unregister.forEach((x) => x()));
    });
  }
}
