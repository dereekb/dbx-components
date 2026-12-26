import { afterRenderEffect, booleanAttribute, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, linkedSignal, model, output, Renderer2, type Signal, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { DbxColorDirective, type DbxColorInput } from '@dereekb/dbx-web';
import { type CssClassesArray, type Maybe, type PercentDecimal, spaceSeparatedCssClasses, type Vector } from '@dereekb/util';
import {
  type DbxLayoutBox,
  type DbxLayoutBoxCorner,
  type DbxLayoutBoxesCanvasSize,
  type DbxLayoutBoxesItemStyleFunction,
  type DbxLayoutBoxesValue,
  type DbxLayoutBoxItem,
  type DbxLayoutBoxItemId,
  type DbxLayoutBoxesZoom,
  DBX_LAYOUT_BOX_CORNERS,
  DBX_LAYOUT_BOXES_ZOOM_STEP,
  DEFAULT_DBX_LAYOUT_BOXES_CANVAS_SIZE
} from './layoutboxes';
import { DbxLayoutBoxesCanvasZoom, type DbxLayoutBoxesScreenPoint } from './layoutboxes.canvas.zoom';
import { boundDbxLayoutBoxesZoom, dbxLayoutBoxAt, dbxLayoutBoxesCanvasAspectRatio, dbxLayoutBoxesReached, dbxLayoutBoxInside, isSameDbxLayoutBox, moveDbxLayoutBox, nudgeDbxLayoutBox, resizeDbxLayoutBox } from './layoutboxes.geometry';

/**
 * How long a finger has to rest on a box, in milliseconds, before it takes the box along instead of scrolling the page.
 */
const HOLD_TO_DRAG_TIME = 300;

/**
 * How far a finger that waits can move, in pixels, and still be meant as a tap or a hold.
 */
const TOUCH_SLOP = 10;

/**
 * How far the pointer has to move, in pixels, before a press that can also select something else is a drag.
 */
const PRESS_SLOP = 3;

/**
 * How large a box counts at least for a press, in pixels.
 */
const MIN_PRESS_SIZE = 12;
const MIN_TOUCH_PRESS_SIZE = 24;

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
  /**
   * Whether boxes lie in boxes. A press then takes the smallest box that it reaches, and a press on the selected box goes one level in.
   */
  readonly nested?: Maybe<boolean>;
  /**
   * Whether several boxes can be selected.
   */
  readonly multiple?: Maybe<boolean>;
  /**
   * Whether the picture can be zoomed and moved around.
   */
  readonly zoomable?: Maybe<boolean>;
  /**
   * The smallest side a resize leaves on a box, as a fraction of the canvas. Defaults to {@link DBX_LAYOUT_BOX_MIN_SIDE}.
   */
  readonly minSide?: Maybe<PercentDecimal>;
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
  /**
   * Whether boxes lie in boxes, when neither the input nor the config says so.
   */
  readonly nested?: Maybe<boolean>;
  /**
   * Whether several boxes can be selected, when neither the input nor the config says so.
   */
  readonly multiple?: Maybe<boolean>;
}

/**
 * Where a pointer is.
 */
type DbxLayoutBoxesCanvasPointer = DbxLayoutBoxesScreenPoint & Pick<PointerEvent, 'pointerId'>;

/**
 * A press on the canvas.
 */
interface DbxLayoutBoxesCanvasPress extends DbxLayoutBoxesCanvasPointer {
  /**
   * The index of the box that is pressed. None = beside all boxes.
   */
  readonly index?: Maybe<number>;
  readonly corner?: Maybe<DbxLayoutBoxCorner>;
  /**
   * Whether the press adds a box to the selected ones, or takes it out.
   */
  readonly isAdding: boolean;
  readonly isTouch: boolean;
}

/**
 * What a press does when it is let go without a move. `in` goes one level in, and `out` takes the box out of the selected ones.
 */
type DbxLayoutBoxesCanvasRelease = 'in' | 'out';

/**
 * A finger that was put down, and is not known to scroll, tap or drag yet.
 */
interface DbxLayoutBoxesCanvasTouch extends DbxLayoutBoxesCanvasPointer {
  readonly stop: () => void;
}

/**
 * The drag in flight: the pointer that drags, the box's start, the pointer's start, and the box as it moves.
 */
interface DbxLayoutBoxesCanvasDrag extends DbxLayoutBoxesBoxRef {
  readonly pointerId: number;
  readonly corner?: Maybe<DbxLayoutBoxCorner>;
  /**
   * Where the pointer began, as fractions of the canvas. The canvas may be scrolled while the drag runs.
   */
  readonly start: Vector;
  /**
   * Where the pointer is.
   */
  readonly pointer: DbxLayoutBoxesCanvasPointer;
  readonly origin: DbxLayoutBox;
  readonly box: DbxLayoutBox;
  readonly release?: Maybe<DbxLayoutBoxesCanvasRelease>;
  /**
   * How far the pointer has to move, in pixels, before the box moves. None = it did, or it does not have to.
   */
  readonly slop?: Maybe<number>;
  /**
   * Whether a finger was held to begin the drag.
   */
  readonly isHeld: boolean;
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
  readonly ids: Maybe<readonly DbxLayoutBoxItemId[]>;
  readonly items: DbxLayoutBoxesValue<T>;
  readonly isMultiple: boolean;
}

/**
 * The selected box. It has an id and no index while the items hold no box with that id.
 */
interface DbxLayoutBoxesCanvasSelection {
  readonly index?: Maybe<number>;
  readonly id?: Maybe<DbxLayoutBoxItemId>;
  /**
   * The ids of the boxes that are selected beside it.
   */
  readonly besideIds: readonly DbxLayoutBoxItemId[];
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
  /**
   * Whether it is selected, and is not the main one.
   */
  readonly isAlsoSelected: boolean;
  /**
   * Whether a press cannot take it before the box around it is selected.
   */
  readonly isClosed: boolean;
  /**
   * Whether a finger holds it.
   */
  readonly isHeld: boolean;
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
 * A finger that moves at once scrolls the page, also when it starts on a box. A tap selects a box, and a finger that rests on a box for
 * a moment takes it along. A handle is dragged at once.
 *
 * With `readonly` it works on its own as an overlay viewer.
 *
 * ## Boxes in boxes
 *
 * With `nested`, a press takes the smallest box that it reaches. It reaches the boxes on the way to the selected one, and those beside
 * each of them. A press on the selected box drags it from any point. Let go without a move, it goes one level in: to the smallest
 * box inside of it at that point, or with none there to the next one beside it at that point. Enter goes one level in too. Give an item
 * a `parentId` to say which box it lies in. With no `parentId` at all, a press takes the smallest box of all.
 *
 * What a press cannot take yet has the class `dbx-layout-boxes-box-closed`. Tab reaches every box.
 *
 * ## Several boxes
 *
 * With `multiple`, a press with Shift, Cmd or Ctrl adds a box to the selected ones or takes it out. Bind `selectedIds` to get them. The
 * last one is the main one: it has the handles, and the arrow keys move it. A drag moves only the box that is pressed. Each item needs an `id`.
 *
 * ## Zoom
 *
 * With `zoomable`, Ctrl or Cmd with the wheel, a pinch, and the keys `+`, `-` and `0` zoom the picture inside of the canvas, which keeps its size.
 * Boxes keep the width of their border and the size of their handles. When it is zoomed it scrolls like any other element. Put
 * `dbx-layout-boxes-zoom-buttons` anywhere for a person with neither a wheel nor a trackpad.
 *
 * In an editor for documents, `[dbxEditorBoxes]` of `@dereekb/dbx-web/editor` makes a drag one change and keeps the selections alike.
 *
 * @dbxWebComponent
 * @dbxWebSlug layout-boxes-canvas
 * @dbxWebCategory misc
 * @dbxWebRelated layout-boxes-zoom-buttons, editor-boxes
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
 *
 * @example
 * ```html
 * <!-- boxes in boxes, several of them selected, and a zoom -->
 * <dbx-layout-boxes-canvas #boxes [items]="boxes()" nested multiple zoomable [(selectedIds)]="selectedIds"></dbx-layout-boxes-canvas>
 * <dbx-layout-boxes-zoom-buttons [canvas]="boxes"></dbx-layout-boxes-zoom-buttons>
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
    '[class.dbx-layout-boxes-canvas-zoomable]': 'zoomableSignal()',
    '[class.dbx-layout-boxes-canvas-zoomed]': 'zoomSignal() > 1',
    '[style.--dbx-layout-boxes-canvas-ratio-current]': 'aspectRatioSignal()',
    '[style.--dbx-layout-boxes-canvas-zoom-current]': 'zoomableSignal() ? zoomSignal() : null',
    '[style.cursor]': 'dragCursorSignal()',
    '(pointerdown)': 'onCanvasPointerDown($event)',
    '(contextmenu)': 'onContextMenu($event)',
    '(keydown)': 'onCanvasKeydown($event)'
  }
})
export class DbxLayoutBoxesCanvasComponent<T = unknown> {
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _renderer = inject(Renderer2);
  private readonly _viewElement = viewChild<ElementRef<HTMLElement>>('view');
  private readonly _stageElement = viewChild<ElementRef<HTMLElement>>('stage');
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
   * Overrides the config's nested flag.
   */
  readonly nested = input<Maybe<boolean>, Maybe<boolean | string>>(undefined, { transform: maybeBooleanAttribute });
  /**
   * Overrides the config's multiple flag.
   */
  readonly multiple = input<Maybe<boolean>, Maybe<boolean | string>>(undefined, { transform: maybeBooleanAttribute });
  /**
   * Overrides the config's zoomable flag.
   */
  readonly zoomable = input<Maybe<boolean>, Maybe<boolean | string>>(undefined, { transform: maybeBooleanAttribute });
  /**
   * Overrides the config's smallest side.
   */
  readonly minSide = input<Maybe<PercentDecimal>>();

  /**
   * How large the picture is drawn, from 1 to {@link DBX_LAYOUT_BOXES_MAX_ZOOM}. It counts only when the canvas is `zoomable`.
   */
  readonly zoom = model<DbxLayoutBoxesZoom>(1);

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
   * The ids of all selected boxes, the main one last. Bind this one alone when the canvas takes `multiple`. Without it, only the last id counts.
   */
  readonly selectedIds = model<Maybe<readonly DbxLayoutBoxItemId[]>>();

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
  private _touch: Maybe<DbxLayoutBoxesCanvasTouch>;
  private _isAddingToSelection = false;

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
  readonly nestedSignal = computed<boolean>(() => {
    const config = this.config();
    const overlay = this._overlaySignal();
    return this.nested() ?? config?.nested ?? overlay?.nested ?? false;
  });
  readonly multipleSignal = computed<boolean>(() => {
    const config = this.config();
    const overlay = this._overlaySignal();
    return this.multiple() ?? config?.multiple ?? overlay?.multiple ?? false;
  });
  readonly zoomableSignal = computed<boolean>(() => {
    const config = this.config();
    return this.zoomable() ?? config?.zoomable ?? false;
  });
  readonly minSideSignal = computed<Maybe<PercentDecimal>>(() => {
    const config = this.config();
    return this.minSide() ?? config?.minSide;
  });
  /**
   * The zoom the picture is drawn at. It is 1 when the canvas is not `zoomable`.
   */
  readonly zoomSignal = computed<DbxLayoutBoxesZoom>(() => {
    const zoom = this.zoom();
    return this.zoomableSignal() ? boundDbxLayoutBoxesZoom(zoom) : 1;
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
    source: () => ({ index: this.selectedIndex(), id: this.selectedId(), ids: this.selectedIds(), items: this.itemsSignal(), isMultiple: this.multipleSignal() }),
    computation: ({ index, id, ids, items, isMultiple }, previous) => {
      // a value that only repeats the current selection is not a new choice
      const isNewIndex = previous == null ? index != null : !isSameMaybe(index, previous.source.index) && !isSameMaybe(index, previous.value.index);
      const isNewId = previous == null ? id != null : !isSameMaybe(id, previous.source.id) && !isSameMaybe(id, previous.value.id);
      const isNewIds = previous == null ? ids != null : !isSameIds(ids, previous.source.ids) && !isSameIds(ids, selectedIdsOf(previous.value));
      const isNewIndexOrId = isNewIndex || isNewId;
      let result: DbxLayoutBoxesCanvasSelection;

      if (isNewIds && (!isNewIndexOrId || ids?.length)) {
        const mainId = ids?.at(-1);
        result = { index: indexOfDbxLayoutBoxItemId(items, mainId), id: mainId, besideIds: ids?.slice(0, -1) ?? [] };
      } else if (isNewId && (id != null || !isNewIndex)) {
        result = { index: indexOfDbxLayoutBoxItemId(items, id), id, besideIds: [] };
      } else if (isNewIndex) {
        result = { index, id: index == null ? undefined : items[index]?.id, besideIds: [] };
      } else if (previous?.value.id == null) {
        result = { index: previous?.value.index, besideIds: previous?.value.besideIds ?? [] };
      } else {
        result = { index: indexOfDbxLayoutBoxItemId(items, previous.value.id), id: previous.value.id, besideIds: previous.value.besideIds };
      }

      return isMultiple ? result : { ...result, besideIds: [] };
    },
    equal: (a, b) => isSameMaybe(a.index, b.index) && isSameMaybe(a.id, b.id) && isSameIds(a.besideIds, b.besideIds)
  });

  /**
   * The index of the selected box in the current items.
   */
  readonly selectedIndexSignal = computed<Maybe<number>>(() => this._selection().index);

  /**
   * What a press reaches. None = the canvas is not nested, so each press takes the box it is on.
   */
  private readonly _reachedSignal = computed<Maybe<ReadonlySet<DbxLayoutBoxItem<T>>>>(() => {
    const items = this._placedItemsSignal();
    const selected = items[this.selectedIndexSignal() ?? -1] as Maybe<DbxLayoutBoxItem<T>>;
    const isNested = this.nestedSignal();
    const isReadonly = this.readonlySignal();
    return isNested && !isReadonly ? dbxLayoutBoxesReached(items, selected) : undefined;
  });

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
    const reached = this._reachedSignal();
    const { index: selectedIndex, besideIds } = this._selection();

    return this._placedItemsSignal().map((item, index) => {
      const style = itemStyle?.(item, index);
      const itemCssClasses = item.id == null ? undefined : overlayCssClasses?.get(item.id);

      return {
        key: item.id ?? index,
        box: drag?.index === index ? drag.box : item.box,
        cssClasses: spaceSeparatedCssClasses([spaceSeparatedCssClasses(style?.cssClasses), spaceSeparatedCssClasses(itemCssClasses)]),
        color: style?.color,
        isAlsoSelected: index !== selectedIndex && item.id != null && besideIds.includes(item.id),
        isClosed: reached != null && !reached.has(item),
        isHeld: drag?.index === index && drag.isHeld
      };
    });
  });

  /**
   * The selected box as drawn, so that something that moves it out of view can be followed.
   */
  private readonly _mainBoxSignal = computed<Maybe<DbxLayoutBox>>(
    () => {
      const items = this._placedItemsSignal();
      return items[this.selectedIndexSignal() ?? -1]?.box;
    },
    { equal: isSameDbxLayoutBox }
  );

  private readonly _zoom = new DbxLayoutBoxesCanvasZoom({
    canvasElement: this._element.nativeElement,
    viewElement: () => this._viewElement()?.nativeElement,
    stageElement: () => this._stageElement()?.nativeElement,
    zoom: () => this.zoomSignal(),
    setZoom: (zoom) => this.zoom.set(zoom),
    center: () => {
      const box = this._mainBoxSignal();
      return box == null ? undefined : centerOf(box);
    }
  });

  constructor() {
    // the models always name the box that is selected, whichever of them was set
    effect(() => {
      const selection = this._selection();
      untracked(() => this._setSelection(selection));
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

    effect(() => {
      this.zoomSignal();
      untracked(() => this._zoom.beforeRender());
    });

    afterRenderEffect(() => {
      this.zoomSignal();
      untracked(() => this._zoom.onRendered());
    });

    // what is selected elsewhere, or moved by a key, may be out of sight in a zoomed picture. What is pressed is in sight already
    afterRenderEffect(() => {
      const box = this._mainBoxSignal();

      if (box != null && untracked(() => this._drag()) == null) {
        untracked(() => this._zoom.show(centerOf(box), { x: box.w, y: box.h }));
      }
    });

    this._listenToGestures();

    inject(DestroyRef).onDestroy(() => {
      this._stopListeningToDrag?.();
      this._touch?.stop();
    });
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

  // MARK: Selection
  /**
   * Whether a box is being added to the selected ones, or taken out. Something that has more selected than the boxes here can keep the rest then.
   *
   * It is right only while a change of {@link selectedIds} is told.
   *
   * @returns Whether it is. A press that selects one box alone is not.
   */
  get isAddingToSelection(): boolean {
    return this._isAddingToSelection;
  }

  /**
   * Selects these boxes and no others. Unlike setting {@link selectedIds}, it also works while a change of the selection is told, such as to take it back.
   *
   * @param ids - The ids, the main one last.
   */
  selectBoxes(ids: readonly DbxLayoutBoxItemId[]): void {
    const id = ids.at(-1);
    this._setSelection({ index: indexOfDbxLayoutBoxItemId(this.itemsSignal(), id), id, besideIds: ids.slice(0, -1) });
  }

  // MARK: Zoom
  /**
   * Zooms the picture. The point at the pointer stays where it is. It does nothing when the canvas is not `zoomable`.
   *
   * @param zoom - The zoom. It is bounded to what the canvas can show.
   * @param at - The place on the screen that stays, such as a mouse event. None = the selected box when it is in view, else the middle.
   */
  zoomTo(zoom: DbxLayoutBoxesZoom, at?: Maybe<DbxLayoutBoxesScreenPoint>): void {
    if (this.zoomableSignal()) {
      this._zoom.zoomTo(zoom, at);
    }
  }

  zoomIn(): void {
    this.zoomTo(this.zoomSignal() * DBX_LAYOUT_BOXES_ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoomTo(this.zoomSignal() / DBX_LAYOUT_BOXES_ZOOM_STEP);
  }

  /**
   * Shows the whole picture again.
   */
  resetZoom(): void {
    this.zoomTo(1);
  }

  // MARK: Press
  /**
   * Finds the box that a press takes, by its place and not by what lies on top there: the selected one, else the smallest that is reached.
   *
   * @param at - The place on the screen.
   * @param minSize - How large a box counts at least, in pixels.
   * @returns The box, or `undefined` when there is none, the canvas is not `nested`, or it has no size.
   */
  boxAt(at: DbxLayoutBoxesScreenPoint, minSize = MIN_PRESS_SIZE): Maybe<DbxLayoutBoxesBoxRef> {
    const index = this._indexAt(at, minSize);
    return index == null ? undefined : boxRefOf(this._placedItemsSignal()[index], index);
  }

  onCanvasPointerDown(event: PointerEvent): void {
    // the view itself is under the pointer only at its scrollbars
    const isScrollbar = this.zoomSignal() > 1 && event.target === this._viewElement()?.nativeElement;

    if (!this.readonlySignal() && !isScrollbar) {
      this._onPress(event, this._indexAt(event, minPressSizeOf(event)));
    }
  }

  onBoxPointerDown(event: PointerEvent, index: number, corner?: Maybe<DbxLayoutBoxCorner>): void {
    if (!this.readonlySignal() && this._placedItemsSignal()[index] != null) {
      // stop here so a handle does not start a move and the canvas does not clear the selection
      event.stopPropagation();
      this._onPress(event, corner == null ? (this._indexAt(event, minPressSizeOf(event)) ?? index) : index, corner);
    }
  }

  /**
   * A finger that is held would open the menu of the browser.
   *
   * @param event - The event.
   */
  onContextMenu(event: Event): void {
    if (this._touch != null || this._drag()?.isHeld === true) {
      event.preventDefault();
    }
  }

  onBoxFocus(index: number): void {
    // a press selected it already, maybe beside others
    if (!this.readonlySignal() && index !== this.selectedIndexSignal()) {
      this._selectBox(index);
    }
  }

  // MARK: Drag
  dragMove(pointer: DbxLayoutBoxesCanvasPointer): void {
    const drag = this._currentDragSignal();
    const { width, height } = this._zoom.stageRect();
    const point = drag?.pointerId === pointer.pointerId ? this._zoom.pointOf(pointer) : undefined;

    if (drag != null && point != null) {
      const { corner, origin, slop } = drag;
      const delta = { x: point.x - drag.start.x, y: point.y - drag.start.y };
      const hasBegun = slop == null || Math.hypot(delta.x * width, delta.y * height) > slop;
      const box = corner == null ? moveDbxLayoutBox(origin, delta) : resizeDbxLayoutBox(origin, { corner, delta, minSide: this.minSideSignal() });
      const isMoved = hasBegun && !isSameDbxLayoutBox(box, drag.box);

      if (hasBegun && slop != null && drag.release === 'out') {
        this._makeMain(drag.index);
      }

      this._drag.set({ ...drag, pointer, slop: hasBegun ? undefined : slop, box: isMoved ? box : drag.box, hasMoved: drag.hasMoved || isMoved });

      if (isMoved) {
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

        if (drag.slop != null) {
          this._onRelease(drag.release, drag.index, event);
        }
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

  // MARK: Keys
  onBoxKeydown(event: KeyboardEvent, index: number): void {
    const items = this._placedItemsSignal();
    const item = this.readonlySignal() || this._drag() != null ? undefined : items[index];
    const box = item == null ? undefined : nudgeDbxLayoutBox(item.box, event, { zoom: this.zoomSignal(), minSide: this.minSideSignal() });
    const isGoingIn = event.key === 'Enter' && !hasModifier(event) && !event.shiftKey && this.nestedSignal();
    const inside = isGoingIn && item?.id != null ? items.findIndex((x) => x.parentId === item.id) : -1;

    if (item != null && box != null) {
      event.preventDefault();
      this.onBoxFocus(index);
      this.boxChange.emit({ ...boxRefOf(item, index), box });
    } else if (inside >= 0) {
      event.preventDefault();
      this._selectBox(inside); // the focus goes along
    }
  }

  onCanvasKeydown(event: KeyboardEvent): void {
    // Cmd and Ctrl with these keys zoom the whole page
    if (this.zoomableSignal() && !event.defaultPrevented && !hasModifier(event)) {
      let zoom: Maybe<() => void>;

      switch (event.key) {
        case '+':
        case '=':
          zoom = () => this.zoomIn();
          break;
        case '-':
          zoom = () => this.zoomOut();
          break;
        case '0':
          zoom = () => this.resetZoom();
          break;
        default:
          break;
      }

      if (zoom != null) {
        event.preventDefault();
        zoom();
      }
    }
  }

  // MARK: Drawing
  /**
   * How much room there is beside a side of a box, so that a handle outside of a thin box stays on the canvas.
   *
   * @param start - Where the box begins, as a fraction of the canvas.
   * @param size - Its size.
   * @param isBefore - Whether the room before it is asked for, or the one after it.
   * @returns The room as a part of the box's own size.
   */
  roomBeside(start: PercentDecimal, size: PercentDecimal, isBefore: boolean): number {
    return Math.max(0, isBefore ? start : 1 - start - size) / size;
  }

  // MARK: Internal
  private _indexAt(at: DbxLayoutBoxesScreenPoint, minSize: number): Maybe<number> {
    const reached = this._reachedSignal();
    const point = reached == null ? undefined : this._zoom.pointOf(at);
    let result: Maybe<number>;

    if (reached != null && point != null) {
      const items = this._placedItemsSignal();
      const { width, height } = this._zoom.stageRect();
      const params = { point, minSize: { x: minSize / width, y: minSize / height } };
      const main = items[this.selectedIndexSignal() ?? -1] as Maybe<DbxLayoutBoxItem<T>>;
      const item = (main == null ? undefined : dbxLayoutBoxAt([main], params)) ?? dbxLayoutBoxAt(reached, params);
      result = item == null ? undefined : items.indexOf(item);
    }

    return result;
  }

  private _onPress(event: PointerEvent, index: Maybe<number>, corner?: Maybe<DbxLayoutBoxCorner>): void {
    const drag = this._drag();
    const touch = this._touch;
    // the first finger on the screen is never a second one, whatever became of the one before
    const isOther = drag == null ? touch != null && touch.pointerId !== event.pointerId && !event.isPrimary : drag.pointerId !== event.pointerId;

    if (index != null) {
      // the browser would give the focus to what lies on top there. It does not stop a finger from scrolling
      event.preventDefault();
    }

    // a second finger does not take over a running drag, and a finger that waits does not go on beside another
    this._endTouch();

    if (!isOther && !(event.button > 0)) {
      const { pointerId, clientX, clientY, pointerType } = event;
      const isAdding = this.multipleSignal() && corner == null && (event.shiftKey || event.metaKey || event.ctrlKey);
      const press: DbxLayoutBoxesCanvasPress = { pointerId, clientX, clientY, index, corner, isAdding, isTouch: pointerType === 'touch' };

      if (press.isTouch && corner == null) {
        this._waitForTouch(press);
      } else {
        this._beginDrag(press, this._select(press), false);
      }
    }
  }

  /**
   * Waits until it is known what a finger does: it scrolls, it taps, or it is held to drag the box.
   *
   * @param press - The finger that was put down.
   */
  private _waitForTouch(press: DbxLayoutBoxesCanvasPress): void {
    const canvasElement = this._element.nativeElement;
    const { pointerId, clientX, clientY } = press;
    const id = this._placedItemsSignal()[press.index ?? -1]?.id;
    // the list can change meanwhile
    const pressNow = (): DbxLayoutBoxesCanvasPress => ({ ...press, index: id == null ? press.index : indexOfDbxLayoutBoxItemId(this.itemsSignal(), id) });
    const listenTo = (type: string, act: (event: PointerEvent) => void) =>
      this._renderer.listen(canvasElement, type, (event: PointerEvent) => {
        if (event.pointerId === pointerId) {
          act(event);
        }
      });

    const hold = setTimeout(() => {
      const held = pressNow();
      this._endTouch();

      if (held.index != null) {
        this._select(held);
        this._beginDrag(held, undefined, true);
      }
    }, HOLD_TO_DRAG_TIME);

    const stopListening = [
      listenTo('pointermove', (event) => {
        if (Math.hypot(event.clientX - clientX, event.clientY - clientY) > TOUCH_SLOP) {
          this._endTouch();
        }
      }),
      listenTo('pointercancel', () => this._endTouch()),
      listenTo('pointerup', () => {
        const tap = pressNow();
        this._endTouch();
        this._onRelease(this._select(tap), tap.index, press);
      })
    ];

    this._touch = {
      pointerId,
      clientX,
      clientY,
      stop: () => {
        clearTimeout(hold);
        stopListening.forEach((stop) => stop());
      }
    };
  }

  private _endTouch(): void {
    this._touch?.stop();
    this._touch = undefined;
  }

  /**
   * Selects what is pressed.
   *
   * @param press - The press.
   * @returns What is left to do when it is let go without a move.
   */
  private _select(press: DbxLayoutBoxesCanvasPress): Maybe<DbxLayoutBoxesCanvasRelease> {
    const { index, corner } = press;
    const id = this.itemsSignal()[index ?? -1]?.id;
    const { index: mainIndex, besideIds } = this._selection();
    const isMain = index != null && index === mainIndex;
    const isAdding = press.isAdding && (index == null || id != null);
    let release: Maybe<DbxLayoutBoxesCanvasRelease>;

    this.dragCancel();

    if (index == null) {
      // one that missed its box does not lose the others
      if (!isAdding) {
        this._setSelection({ besideIds: [] });
      }
    } else if (isAdding && (isMain || besideIds.includes(id as DbxLayoutBoxItemId))) {
      release = 'out';
    } else if (isAdding) {
      this._setSelection({ index, id, besideIds: selectedIdsOf(this._selection()) }, true);
    } else if (corner == null) {
      release = isMain && besideIds.length === 0 && this.nestedSignal() ? 'in' : undefined;
      this._selectBox(index);
    }

    if (index != null && release !== 'out') {
      this._boxElements()[index]?.nativeElement.focus({ preventScroll: true });
    }

    return release;
  }

  /**
   * A press was let go where it began.
   *
   * @param release - What it does.
   * @param index - The box that was pressed.
   * @param at - Where it was let go.
   */
  private _onRelease(release: Maybe<DbxLayoutBoxesCanvasRelease>, index: Maybe<number>, at: DbxLayoutBoxesScreenPoint): void {
    const items = this._placedItemsSignal();
    const item = items[index ?? -1] as Maybe<DbxLayoutBoxItem<T>>;
    const point = this._zoom.pointOf(at);

    if (release === 'out') {
      const besideIds = selectedIdsOf(this._selection()).filter((x) => x !== item?.id);
      const id = besideIds.pop();
      this._setSelection({ index: indexOfDbxLayoutBoxItemId(items, id), id, besideIds }, true);
    } else if (release === 'in' && item != null && point != null) {
      const { width, height } = this._zoom.stageRect();
      const inside = dbxLayoutBoxInside(items, { item, point, minSize: { x: MIN_PRESS_SIZE / width, y: MIN_PRESS_SIZE / height } });

      if (inside != null) {
        this._selectBox(items.indexOf(inside));
      }
    }
  }

  private _beginDrag(press: DbxLayoutBoxesCanvasPress, release: Maybe<DbxLayoutBoxesCanvasRelease>, isHeld: boolean): void {
    const { index, corner, pointerId, clientX, clientY } = press;
    const item = this._placedItemsSignal()[index ?? -1] as Maybe<DbxLayoutBoxItem<T>>;
    const start = this._zoom.pointOf(press);

    if (index != null && item != null && start != null) {
      const slop = corner == null && !isHeld && (this.nestedSignal() || this.multipleSignal()) ? PRESS_SLOP : undefined;
      // the canvas captures, not the box: moving the box's element when the list is reordered would lose the pointer
      this._element.nativeElement.setPointerCapture?.(pointerId);
      this._drag.set({ ...boxRefOf(item, index), pointerId, corner, start, pointer: { pointerId, clientX, clientY }, origin: item.box, box: item.box, release, slop, isHeld, hasMoved: false });
      this._listenToDrag();
    }
  }

  /**
   * Makes one of the selected boxes the main one.
   *
   * @param index - The box.
   */
  private _makeMain(index: number): void {
    const id = this.itemsSignal()[index]?.id;

    if (index !== this.selectedIndexSignal()) {
      this._setSelection({ index, id, besideIds: selectedIdsOf(this._selection()).filter((x) => x !== id) }, true);
      this._boxElements()[index]?.nativeElement.focus({ preventScroll: true });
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
    this._setSelection({ index, id: this.itemsSignal()[index]?.id, besideIds: [] });
  }

  private _setSelection(selection: DbxLayoutBoxesCanvasSelection, isAdding = false): void {
    const { index, id } = selection;
    const ids = selectedIdsOf(selection);

    if (!isSameMaybe(this.selectedIndex(), index)) {
      this.selectedIndex.set(index);
    }

    if (!isSameMaybe(this.selectedId(), id)) {
      this.selectedId.set(id);
    }

    if (!isSameIds(this.selectedIds(), ids)) {
      this._isAddingToSelection = isAdding;
      this.selectedIds.set(ids);
      this._isAddingToSelection = false;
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
      this._renderer.listen(canvasElement, 'lostpointercapture', (event: PointerEvent) => {
        // a finger is captured by its box first, which loses it to the canvas when the drag begins
        if (canvasElement.hasPointerCapture?.(event.pointerId) !== true) {
          cancelIfDragPointer(event);
        }
      }),
      // what is scrolled under a pointer that rests moves the box as well. In the capture phase, since a scroll does not bubble
      this._renderer.listen(
        'document',
        'scroll',
        () => {
          const drag = this._drag();

          if (drag != null) {
            this.dragMove(drag.pointer);
          }
        },
        { capture: true, passive: true }
      ),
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

  /**
   * Listens to the wheel and to the fingers. These listeners can hold up the scrolling of the page, so they are there only while something needs them.
   */
  private _listenToGestures(): void {
    const canvasElement = this._element.nativeElement;
    const options = { passive: false };

    effect((onCleanup) => {
      const isZoomable = this.zoomableSignal();
      const stopListening: (() => void)[] = [];

      if (isZoomable || !this.readonlySignal()) {
        stopListening.push(
          this._renderer.listen(
            canvasElement,
            'touchmove',
            (event: TouchEvent) => {
              // the finger that drags a box must not scroll the page as well
              if (this._drag() != null && event.cancelable) {
                event.preventDefault();
              } else if (isZoomable) {
                this._zoom.onTouchMove(event);
              }
            },
            options
          )
        );
      }

      if (isZoomable) {
        const onTouches = (event: TouchEvent) => {
          if (this._zoom.onTouches(event)) {
            this._endTouch();
          }
        };

        stopListening.push(
          this._renderer.listen(canvasElement, 'wheel', (event: WheelEvent) => this._zoom.onWheel(event), options),
          ...['touchstart', 'touchend', 'touchcancel'].map((x) => this._renderer.listen(canvasElement, x, onTouches, { passive: true }))
        );
      }

      onCleanup(() => stopListening.forEach((stop) => stop()));
    });
  }
}

/**
 * Reads an input that is a flag and can be left out.
 *
 * @param value - The value. An attribute with no value is `true`.
 * @returns The flag, or `undefined` when it is left out.
 */
function maybeBooleanAttribute(value: Maybe<boolean | string>): Maybe<boolean> {
  return value == null ? undefined : booleanAttribute(value);
}

function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey;
}

function centerOf({ x, y, w, h }: DbxLayoutBox): Vector {
  return { x: x + w / 2, y: y + h / 2 };
}

/**
 * How large a box counts at least for a pointer. A finger is less precise than a mouse.
 *
 * @param event - The press.
 * @returns The size in pixels.
 */
function minPressSizeOf(event: PointerEvent): number {
  return event.pointerType === 'touch' ? MIN_TOUCH_PRESS_SIZE : MIN_PRESS_SIZE;
}

/**
 * Names all selected boxes.
 *
 * @param selection - The selection.
 * @returns The ids, the main one last.
 */
function selectedIdsOf(selection: DbxLayoutBoxesCanvasSelection): DbxLayoutBoxItemId[] {
  const { id, besideIds } = selection;
  return id == null ? [...besideIds] : [...besideIds, id];
}

/**
 * Compares two lists of ids. No list and an empty one are the same.
 *
 * @param a - The first list.
 * @param b - The second list.
 * @returns Whether both have the same ids in the same order.
 */
function isSameIds(a: Maybe<readonly DbxLayoutBoxItemId[]>, b: Maybe<readonly DbxLayoutBoxItemId[]>): boolean {
  return (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((x, i) => x === b?.[i]);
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
