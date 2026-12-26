import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, linkedSignal, model, output, Renderer2, type Signal, signal, untracked, viewChildren } from '@angular/core';
import { DbxColorDirective, type DbxColorInput } from '@dereekb/dbx-web';
import { type CssClassesArray, type Maybe, spaceSeparatedCssClasses } from '@dereekb/util';
import { type DbxLayoutBox, type DbxLayoutBoxCorner, type DbxLayoutBoxesCanvasSize, type DbxLayoutBoxesItemStyleFunction, type DbxLayoutBoxesValue, type DbxLayoutBoxItem, type DbxLayoutBoxItemId, DBX_LAYOUT_BOX_CORNERS, DEFAULT_DBX_LAYOUT_BOXES_CANVAS_SIZE } from './layoutboxes';
import { dbxLayoutBoxesCanvasAspectRatio, isSameDbxLayoutBox, moveDbxLayoutBox, nudgeDbxLayoutBox, resizeDbxLayoutBox } from './layoutboxes.geometry';

/**
 * Configuration for {@link DbxLayoutBoxesCanvasComponent}.
 */
export interface DbxLayoutBoxesCanvasComponentConfig<T = unknown> {
  /**
   * The canvas the boxes are drawn on. Only its aspect ratio is used. Defaults to a square.
   */
  readonly canvas?: Maybe<DbxLayoutBoxesCanvasSize>;
  /**
   * A picture drawn under the boxes, stretched to the canvas.
   */
  readonly imageUrl?: Maybe<string>;
  /**
   * Returns the CSS classes and color for each box.
   */
  readonly itemStyle?: Maybe<DbxLayoutBoxesItemStyleFunction<T>>;
  /**
   * Draws the boxes with no handles, no dragging and no keyboard editing.
   */
  readonly readonly?: Maybe<boolean>;
}

/**
 * Names one box in an event of {@link DbxLayoutBoxesCanvasComponent}.
 */
export interface DbxLayoutBoxesBoxRef {
  /**
   * The index of the box in the current items.
   */
  readonly index: number;
  /**
   * The id of the box. Only set when its item has one.
   */
  readonly id?: Maybe<DbxLayoutBoxItemId>;
}

/**
 * A box change emitted by {@link DbxLayoutBoxesCanvasComponent}: on each step of a drag, when a box is dropped after a
 * move or resize, and when it is nudged with the keyboard.
 */
export interface DbxLayoutBoxesBoxChange extends DbxLayoutBoxesBoxRef {
  /**
   * The box's new rectangle.
   */
  readonly box: DbxLayoutBox;
}

/**
 * A box that is drawn somewhere else than its item says.
 */
export interface DbxLayoutBoxesPlacedBox {
  readonly id?: Maybe<DbxLayoutBoxItemId>;
  readonly box: DbxLayoutBox;
}

/**
 * What something around a {@link DbxLayoutBoxesCanvasComponent} draws on it, such as an editor. See `setOverlay()`.
 *
 * Boxes are named by id, so a box with none is left alone.
 */
export interface DbxLayoutBoxesCanvasOverlay {
  /**
   * A box that is ahead of its item, such as one that was dropped while its change is still on the way. A drag and the arrow keys go on from here.
   */
  readonly placedBox?: Maybe<DbxLayoutBoxesPlacedBox>;
  /**
   * CSS classes for some of the boxes, beside the ones of the item style. They must not change the size or the place of a box.
   */
  readonly cssClasses?: Maybe<ReadonlyMap<DbxLayoutBoxItemId, CssClassesArray>>;
  /**
   * Whether the boxes can be edited, when neither the input nor the config says so.
   */
  readonly readonly?: Maybe<boolean>;
}

/**
 * The drag in flight: the pointer that drags, the box's start, the pointer's start, the canvas rect, and the box as it moves.
 */
interface DbxLayoutBoxesCanvasDrag extends DbxLayoutBoxesBoxRef {
  readonly pointerId: number;
  readonly corner?: Maybe<DbxLayoutBoxCorner>;
  readonly rect: DOMRect;
  readonly startX: number;
  readonly startY: number;
  readonly origin: DbxLayoutBox;
  readonly box: DbxLayoutBox;
  /**
   * Whether a `boxMove` was emitted, so the drag's end has to be emitted too.
   */
  readonly hasMoved: boolean;
}

/**
 * What the selection is resolved from.
 */
interface DbxLayoutBoxesCanvasSelectionSource<T> {
  readonly index: Maybe<number>;
  readonly id: Maybe<DbxLayoutBoxItemId>;
  readonly items: DbxLayoutBoxesValue<T>;
}

/**
 * The selected box. It has an id and no index while the items hold no box with that id.
 */
interface DbxLayoutBoxesCanvasSelection {
  readonly index?: Maybe<number>;
  readonly id?: Maybe<DbxLayoutBoxItemId>;
}

/**
 * One box as drawn.
 */
interface DbxLayoutBoxesCanvasBox {
  /**
   * Keeps the box's element when the list is reordered.
   */
  readonly key: DbxLayoutBoxItemId | number;
  readonly box: DbxLayoutBox;
  readonly cssClasses: string;
  readonly color: Maybe<DbxColorInput>;
}

/**
 * Draws a list of layout boxes over a canvas of a given aspect, optionally over a picture.
 *
 * When editable, a box is moved by dragging it, resized by dragging a corner handle of the selected box, and nudged with
 * the arrow keys (Shift steps 5 times as far, Alt resizes from the bottom-right corner). Each finished change is
 * emitted as a {@link DbxLayoutBoxesBoxChange}; the component holds no layout of its own beyond the drag in flight.
 *
 * To show a drag elsewhere while it runs, listen to `boxMove`. A drag that emitted a `boxMove` always ends in exactly one
 * `boxChange` (the box was dropped somewhere else) or `boxCancel` (the box is back where it was). Escape cancels a drag,
 * and so does anything that takes the pointer away before it is released.
 *
 * Give the items an `id` when the list can change while the canvas is open: the selection and a drag then stay on their box
 * instead of on its place in the list.
 *
 * When something else selects another box while one has the focus, the focus goes along. So the arrow keys always move the
 * selected box. With none selected, the canvas itself has the focus.
 *
 * With `readonly` it works on its own as an overlay viewer.
 *
 * In an editor for documents, `[dbxEditorBoxes]` of `@dereekb/dbx-web/editor` makes a drag one change and keeps the selections alike.
 *
 * @dbxWebComponent
 * @dbxWebSlug layout-boxes-canvas
 * @dbxWebCategory misc
 * @dbxWebMinimalExample ```html
 * <dbx-layout-boxes-canvas [items]="boxes()" [canvas]="{ width: 16, height: 9 }"></dbx-layout-boxes-canvas>
 * ```
 *
 * @example
 * ```html
 * <dbx-layout-boxes-canvas [items]="boxes()" [canvas]="{ width: 16, height: 9 }" [imageUrl]="pictureUrl" [readonly]="true"></dbx-layout-boxes-canvas>
 * ```
 *
 * @example
 * ```html
 * <!-- shows a drag while it runs, and keeps the selection by id -->
 * <dbx-layout-boxes-canvas [items]="boxes()" [(selectedId)]="selectedId" (boxMove)="preview($event)" (boxChange)="store($event)" (boxCancel)="dropPreview()"></dbx-layout-boxes-canvas>
 * ```
 */
@Component({
  selector: 'dbx-layout-boxes-canvas',
  templateUrl: './layoutboxes.canvas.component.html',
  imports: [DbxColorDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dbx-layout-boxes-canvas',
    role: 'group',
    'aria-label': 'Layout boxes',
    '[class.dbx-layout-boxes-canvas-readonly]': 'readonlySignal()',
    '[style.--dbx-layout-boxes-canvas-ratio-current]': 'aspectRatioSignal()',
    '[style.cursor]': 'dragCursorSignal()',
    '(pointerdown)': 'onCanvasPointerDown()'
  }
})
export class DbxLayoutBoxesCanvasComponent<T = unknown> {
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _renderer = inject(Renderer2);
  private readonly _boxElements = viewChildren<ElementRef<HTMLElement>>('boxElement');
  private readonly _overlaySource = signal<Maybe<Signal<DbxLayoutBoxesCanvasOverlay>>>(undefined);
  private readonly _overlaySignal = computed<Maybe<DbxLayoutBoxesCanvasOverlay>>(() => this._overlaySource()?.());

  readonly corners = DBX_LAYOUT_BOX_CORNERS;

  /**
   * The boxes to draw.
   */
  readonly items = input<Maybe<DbxLayoutBoxesValue<T>>>();
  readonly config = input<Maybe<DbxLayoutBoxesCanvasComponentConfig<T>>>();

  /**
   * Overrides the config's canvas.
   */
  readonly canvas = input<Maybe<DbxLayoutBoxesCanvasSize>>();
  /**
   * Overrides the config's image url.
   */
  readonly imageUrl = input<Maybe<string>>();
  /**
   * Overrides the config's item style function.
   */
  readonly itemStyle = input<Maybe<DbxLayoutBoxesItemStyleFunction<T>>>();
  /**
   * Overrides the config's readonly flag.
   */
  readonly readonly = input<Maybe<boolean>>();

  /**
   * The selected box index.
   *
   * When the items have ids it follows the selected box to its new index, and is cleared when that box is gone.
   */
  readonly selectedIndex = model<Maybe<number>>();
  /**
   * The id of the selected box. Bind this or {@link selectedIndex}. The one that was set last counts, and the id when both were set.
   *
   * An id that is not in the items selects nothing until a box with that id is there.
   */
  readonly selectedId = model<Maybe<DbxLayoutBoxItemId>>();

  /**
   * Emitted for each step of a drag that changed the box. It is a preview: nothing was dropped yet.
   */
  readonly boxMove = output<DbxLayoutBoxesBoxChange>();
  /**
   * Emitted when a box is dropped after it changed, and on each keyboard nudge.
   */
  readonly boxChange = output<DbxLayoutBoxesBoxChange>();
  /**
   * Emitted when a drag that emitted a {@link boxMove} ended with the box where it was: it was cancelled or interrupted, its box was
   * removed from the items, or it was dropped where it began.
   */
  readonly boxCancel = output<DbxLayoutBoxesBoxRef>();

  private readonly _drag = signal<Maybe<DbxLayoutBoxesCanvasDrag>>(undefined);
  private _stopListeningToDrag: Maybe<() => void>;

  readonly canvasSignal = computed<DbxLayoutBoxesCanvasSize>(() => {
    const config = this.config();
    return this.canvas() ?? config?.canvas ?? DEFAULT_DBX_LAYOUT_BOXES_CANVAS_SIZE;
  });
  readonly imageUrlSignal = computed<Maybe<string>>(() => {
    const config = this.config();
    return this.imageUrl() ?? config?.imageUrl;
  });
  readonly itemStyleSignal = computed<Maybe<DbxLayoutBoxesItemStyleFunction<T>>>(() => {
    const config = this.config();
    return this.itemStyle() ?? config?.itemStyle;
  });
  readonly readonlySignal = computed<boolean>(() => {
    const config = this.config();
    const overlay = this._overlaySignal();
    return this.readonly() ?? config?.readonly ?? overlay?.readonly ?? false;
  });
  readonly aspectRatioSignal = computed<number>(() => dbxLayoutBoxesCanvasAspectRatio(this.canvasSignal()));

  readonly itemsSignal = computed<DbxLayoutBoxesValue<T>>(() => {
    const items = this.items();
    return Array.isArray(items) ? items : [];
  });
  /**
   * The items, with the one that is ahead of its item where it is.
   */
  private readonly _placedItemsSignal = computed<DbxLayoutBoxesValue<T>>(() => {
    const items = this.itemsSignal();
    const placed = this._overlaySignal()?.placedBox;
    return placed?.id == null ? items : items.map((x) => (x.id === placed.id ? { ...x, box: placed.box } : x));
  });
  /**
   * The element of each box that has an id. It is right once the canvas is rendered, so read it in `afterRenderEffect` or `afterNextRender`.
   */
  readonly boxElementsSignal = computed<ReadonlyMap<DbxLayoutBoxItemId, HTMLElement>>(
    () => {
      const elements = this._boxElements();
      return new Map(this.itemsSignal().flatMap(({ id }, index) => (id == null || elements[index] == null ? [] : [[id, elements[index].nativeElement]])));
    },
    { equal: (a, b) => a.size === b.size && Array.from(a).every(([id, element]) => b.get(id) === element) }
  );

  private readonly _selection = linkedSignal<DbxLayoutBoxesCanvasSelectionSource<T>, DbxLayoutBoxesCanvasSelection>({
    source: () => ({ index: this.selectedIndex(), id: this.selectedId(), items: this.itemsSignal() }),
    computation: ({ index, id, items }, previous) => {
      // a value that only repeats the current selection is not a new choice
      const isNewIndex = previous == null ? index != null : !isSameMaybe(index, previous.source.index) && !isSameMaybe(index, previous.value.index);
      const isNewId = previous == null ? id != null : !isSameMaybe(id, previous.source.id) && !isSameMaybe(id, previous.value.id);
      let result: DbxLayoutBoxesCanvasSelection;

      if (isNewId && (id != null || !isNewIndex)) {
        result = { index: indexOfDbxLayoutBoxItemId(items, id), id };
      } else if (isNewIndex) {
        result = { index, id: index == null ? undefined : items[index]?.id };
      } else if (previous?.value.id == null) {
        result = { index: previous?.value.index };
      } else {
        result = { index: indexOfDbxLayoutBoxItemId(items, previous.value.id), id: previous.value.id };
      }

      return result;
    },
    equal: (a, b) => isSameMaybe(a.index, b.index) && isSameMaybe(a.id, b.id)
  });

  /**
   * The index of the selected box in the current items.
   */
  readonly selectedIndexSignal = computed<Maybe<number>>(() => this._selection().index);

  /**
   * The drag in flight with the box's index in the current items, or nothing when its box is gone.
   */
  private readonly _currentDragSignal = computed<Maybe<DbxLayoutBoxesCanvasDrag>>(() => {
    const drag = this._drag();
    const items = this.itemsSignal();
    const index = drag?.id == null ? drag?.index : indexOfDbxLayoutBoxItemId(items, drag.id);
    return drag != null && index != null && items[index] != null ? { ...drag, index } : undefined;
  });

  /**
   * The pointer is captured by the canvas during a drag, so the canvas has to show the cursor of what is dragged.
   */
  readonly dragCursorSignal = computed<Maybe<string>>(() => {
    const drag = this._drag();
    const corner = drag?.corner;
    let cursor: Maybe<string>;

    if (corner != null) {
      cursor = corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize';
    } else if (drag != null) {
      cursor = 'move';
    }

    return cursor;
  });

  /**
   * The boxes as drawn. The box being dragged shows its live position.
   */
  readonly boxesSignal = computed<DbxLayoutBoxesCanvasBox[]>(() => {
    const drag = this._currentDragSignal();
    const itemStyle = this.itemStyleSignal();
    const overlayCssClasses = this._overlaySignal()?.cssClasses;

    return this._placedItemsSignal().map((item, index) => {
      const style = itemStyle?.(item, index);
      const itemCssClasses = item.id == null ? undefined : overlayCssClasses?.get(item.id);

      return {
        key: item.id ?? index,
        box: drag?.index === index ? drag.box : item.box,
        cssClasses: spaceSeparatedCssClasses([spaceSeparatedCssClasses(style?.cssClasses), spaceSeparatedCssClasses(itemCssClasses)]),
        color: style?.color
      };
    });
  });

  constructor() {
    // both models always name the box that is selected, whichever of them was set
    effect(() => {
      const { index, id } = this._selection();
      untracked(() => this._setSelection(index, id));
    });

    effect(() => {
      const isWithoutBox = this._drag() != null && this._currentDragSignal() == null;

      if (isWithoutBox) {
        untracked(() => this.dragCancel());
      }
    });

    afterRenderEffect(() => {
      const selected = this.selectedIndexSignal();
      const elements = this._boxElements().map((x) => x.nativeElement);
      this._moveFocus(elements, selected);
    });

    inject(DestroyRef).onDestroy(() => this._stopListeningToDrag?.());
  }

  /**
   * Lets something around the canvas draw on it, such as an editor. There is one overlay at a time.
   *
   * It is a signal and not an input, so a directive on the canvas can set it, and a change shows with the next render.
   *
   * @param overlay - What to draw. None = nothing.
   */
  setOverlay(overlay: Maybe<Signal<DbxLayoutBoxesCanvasOverlay>>): void {
    this._overlaySource.set(overlay);
  }

  onCanvasPointerDown(): void {
    if (!this.readonlySignal() && this._drag() == null) {
      this._setSelection(undefined, undefined);
    }
  }

  onBoxFocus(index: number): void {
    if (!this.readonlySignal()) {
      this._selectBox(index);
    }
  }

  dragStart(event: PointerEvent, index: number, corner?: Maybe<DbxLayoutBoxCorner>): void {
    const item = this._placedItemsSignal()[index];

    if (!this.readonlySignal() && item != null) {
      const drag = this._drag();

      // stop here so a handle does not start a move and the canvas does not clear the selection
      event.stopPropagation();
      event.preventDefault();

      // a second finger does not take over a running drag
      if (drag == null || drag.pointerId === event.pointerId) {
        const canvasElement = this._element.nativeElement;
        const boxElement = (event.currentTarget as HTMLElement).closest<HTMLElement>('.dbx-layout-boxes-box');
        const rect = canvasElement.getBoundingClientRect();

        this.dragCancel();
        boxElement?.focus?.({ preventScroll: true });
        this._selectBox(index);

        if (rect.width > 0 && rect.height > 0) {
          // the canvas captures, not the box: moving the box's element when the list is reordered would lose the pointer
          canvasElement.setPointerCapture?.(event.pointerId);
          this._drag.set({ ...boxRefOf(item, index), pointerId: event.pointerId, corner, rect, startX: event.clientX, startY: event.clientY, origin: item.box, box: item.box, hasMoved: false });
          this._listenToDrag();
        }
      }
    }
  }

  dragMove(event: PointerEvent): void {
    const drag = this._currentDragSignal();

    if (drag?.pointerId === event.pointerId) {
      const delta = { x: (event.clientX - drag.startX) / drag.rect.width, y: (event.clientY - drag.startY) / drag.rect.height };
      const box = drag.corner == null ? moveDbxLayoutBox(drag.origin, delta) : resizeDbxLayoutBox(drag.origin, { corner: drag.corner, delta });

      if (!isSameDbxLayoutBox(box, drag.box)) {
        this._drag.set({ ...drag, box, hasMoved: true });
        this.boxMove.emit({ ...boxRefOf(drag, drag.index), box });
      }
    }
  }

  /**
   * Ends the drag where the box is now.
   *
   * @param event - The release. Only the pointer that began the drag ends it.
   */
  dragEnd(event: PointerEvent): void {
    const drag = this._currentDragSignal();

    if (drag?.pointerId === event.pointerId) {
      if (isSameDbxLayoutBox(drag.box, drag.origin)) {
        this.dragCancel();
      } else {
        this._clearDrag();
        this.boxChange.emit({ ...boxRefOf(drag, drag.index), box: drag.box });
      }
    }
  }

  /**
   * Drops the drag in flight, if there is one. The box goes back to where it was.
   */
  dragCancel(): void {
    const drag = this._currentDragSignal() ?? this._drag();

    if (drag != null) {
      this._clearDrag();

      if (drag.hasMoved) {
        this.boxCancel.emit(boxRefOf(drag, drag.index));
      }
    }
  }

  onBoxKeydown(event: KeyboardEvent, index: number): void {
    const item = this._placedItemsSignal()[index];
    const box = item == null || this.readonlySignal() || this._drag() != null ? undefined : nudgeDbxLayoutBox(item.box, event);

    if (box != null) {
      event.preventDefault();
      this._selectBox(index);
      this.boxChange.emit({ ...boxRefOf(item, index), box });
    }
  }

  /**
   * Takes the focus off a box that is not selected any more. When none of the boxes has it, it stays where it is.
   *
   * @param elements - The boxes.
   * @param selected - The index of the selected one.
   */
  private _moveFocus(elements: readonly HTMLElement[], selected: Maybe<number>): void {
    const canvasElement = this._element.nativeElement;
    const focused = elements.indexOf(canvasElement.ownerDocument.activeElement as HTMLElement);

    if (focused >= 0 && focused !== selected) {
      const next = selected == null ? undefined : elements[selected];

      if (next == null && !canvasElement.hasAttribute('tabindex')) {
        this._renderer.setAttribute(canvasElement, 'tabindex', '-1');
      }

      (next ?? canvasElement).focus({ preventScroll: true });
    }
  }

  private _selectBox(index: number): void {
    this._setSelection(index, this.itemsSignal()[index]?.id);
  }

  private _setSelection(index: Maybe<number>, id: Maybe<DbxLayoutBoxItemId>): void {
    if (!isSameMaybe(this.selectedIndex(), index)) {
      this.selectedIndex.set(index);
    }

    if (!isSameMaybe(this.selectedId(), id)) {
      this.selectedId.set(id);
    }
  }

  private _clearDrag(): void {
    this._stopListeningToDrag?.();
    this._stopListeningToDrag = undefined;
    this._drag.set(undefined);
  }

  /**
   * Listens to the pointer and to Escape, only while a drag runs.
   */
  private _listenToDrag(): void {
    const canvasElement = this._element.nativeElement;
    const cancelIfDragPointer = (event: PointerEvent) => {
      if (this._drag()?.pointerId === event.pointerId) {
        this.dragCancel();
      }
    };

    const stopListening = [
      this._renderer.listen(canvasElement, 'pointermove', (event: PointerEvent) => this.dragMove(event)),
      this._renderer.listen(canvasElement, 'pointerup', (event: PointerEvent) => this.dragEnd(event)),
      this._renderer.listen(canvasElement, 'pointercancel', cancelIfDragPointer),
      // follows every pointerup too, but the drag has ended by then
      this._renderer.listen(canvasElement, 'lostpointercapture', cancelIfDragPointer),
      // in the capture phase, so that a dialog or an editor around the canvas does not also act on this Escape
      this._renderer.listen(
        'document',
        'keydown',
        (event: KeyboardEvent) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.dragCancel();
          }
        },
        { capture: true }
      )
    ];

    this._stopListeningToDrag = () => stopListening.forEach((stop) => stop());
  }
}

/**
 * Compares two optional values. `null` and `undefined` are the same.
 *
 * @param a - The first value.
 * @param b - The second value.
 * @returns Whether both are the same value, or both are missing.
 */
function isSameMaybe<V>(a: Maybe<V>, b: Maybe<V>): boolean {
  return (a ?? undefined) === (b ?? undefined);
}

/**
 * Finds a box by its id.
 *
 * @param items - The items to look in.
 * @param id - The id to find.
 * @returns The index of the box, or `undefined` when there is none with that id.
 */
function indexOfDbxLayoutBoxItemId<T>(items: DbxLayoutBoxesValue<T>, id: Maybe<DbxLayoutBoxItemId>): Maybe<number> {
  const index = id == null ? -1 : items.findIndex((x) => x.id === id);
  return index >= 0 ? index : undefined;
}

/**
 * Names a box for an event. The id is left out when the box has none.
 *
 * @param item - The box's item, or anything else that has its id.
 * @param index - The index of the box.
 * @returns The reference to the box.
 */
function boxRefOf(item: Pick<DbxLayoutBoxItem, 'id'>, index: number): DbxLayoutBoxesBoxRef {
  return item.id == null ? { index } : { index, id: item.id };
}
