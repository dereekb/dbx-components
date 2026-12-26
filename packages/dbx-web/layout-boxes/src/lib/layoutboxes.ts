import { type CssClassesArray, type Maybe, type PercentDecimal } from '@dereekb/util';
import { type DbxColorInput } from '@dereekb/dbx-web';

// MARK: Value
/**
 * A normalized rectangle: fractions of the canvas, measured from its top-left corner.
 *
 * Every value is a fraction of the canvas (0..1), so a box keeps its place whatever size the canvas is drawn at.
 */
export interface DbxLayoutBox {
  /**
   * The left edge, as a fraction of the canvas width.
   */
  readonly x: PercentDecimal;
  /**
   * The top edge, as a fraction of the canvas height.
   */
  readonly y: PercentDecimal;
  /**
   * The width, as a fraction of the canvas width.
   */
  readonly w: PercentDecimal;
  /**
   * The height, as a fraction of the canvas height.
   */
  readonly h: PercentDecimal;
}

/**
 * Names one box in a list, whatever its place in the list is.
 */
export type DbxLayoutBoxItemId = string;

/**
 * One box in a layout: where it is, and the consumer's payload for it.
 */
export interface DbxLayoutBoxItem<T = unknown> {
  /**
   * Names the box, so a selection and a drag stay on it when the list changes. It must be unique in its list.
   *
   * A box with no id is known by its index.
   */
  readonly id?: Maybe<DbxLayoutBoxItemId>;
  /**
   * The id of the box that this one lies in, such as the box of a window in the box of its house. None = it lies on the canvas itself, as does one whose parent is not in the list.
   *
   * It decides what a press reaches when the canvas is `nested`. The place of a box is a fraction of the canvas either way.
   */
  readonly parentId?: Maybe<DbxLayoutBoxItemId>;
  readonly box: DbxLayoutBox;
  readonly data: T;
}

/**
 * The layout boxes value: boxes in display order. Box N is the item at index N - 1.
 */
export type DbxLayoutBoxesValue<T = unknown> = DbxLayoutBoxItem<T>[];

/**
 * The canvas the boxes are drawn on. Only its aspect ratio matters, in any unit.
 */
export interface DbxLayoutBoxesCanvasSize {
  readonly width: number;
  readonly height: number;
}

/**
 * A box corner a resize drags. The opposite corner stays fixed.
 */
export type DbxLayoutBoxCorner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * Every box corner, in the order the resize handles are drawn.
 */
export const DBX_LAYOUT_BOX_CORNERS: readonly DbxLayoutBoxCorner[] = ['nw', 'ne', 'sw', 'se'];

/**
 * The smallest side a resize leaves on a box, as a fraction of the canvas. A box that is thinner already can stay as thin as it is.
 */
export const DBX_LAYOUT_BOX_MIN_SIDE: PercentDecimal = 0.02;

/**
 * The arrow-key nudge step, as a fraction of the canvas.
 */
export const DBX_LAYOUT_BOX_NUDGE_STEP: PercentDecimal = 0.01;

/**
 * The arrow-key nudge step while Shift is held, as a fraction of the canvas.
 */
export const DBX_LAYOUT_BOX_NUDGE_SHIFT_STEP: PercentDecimal = 0.05;

/**
 * The number of decimals each box value is rounded to.
 */
export const DBX_LAYOUT_BOX_PRECISION = 4;

/**
 * The box a newly added item starts with when its add option gives none.
 */
export const DEFAULT_DBX_LAYOUT_BOX_NEW_BOX: DbxLayoutBox = { x: 0.35, y: 0.35, w: 0.3, h: 0.3 };

/**
 * The canvas used when none is configured: a square.
 */
export const DEFAULT_DBX_LAYOUT_BOXES_CANVAS_SIZE: DbxLayoutBoxesCanvasSize = { width: 1, height: 1 };

// MARK: Zoom
/**
 * How large the picture of a canvas is drawn, where 1 shows all of it.
 */
export type DbxLayoutBoxesZoom = number;

/**
 * The largest zoom of a canvas.
 */
export const DBX_LAYOUT_BOXES_MAX_ZOOM: DbxLayoutBoxesZoom = 8;

/**
 * How much larger one press on a zoom button or key makes the picture.
 */
export const DBX_LAYOUT_BOXES_ZOOM_STEP = 1.5;

// MARK: Presentation
/**
 * How one box, and its row in the box list, is styled.
 */
export interface DbxLayoutBoxesItemStyle {
  /**
   * CSS classes applied to the box and to its row.
   *
   * A class can set `--dbx-layout-boxes-box-color` to give the box a custom tone.
   */
  readonly cssClasses?: Maybe<CssClassesArray>;
  /**
   * The color given to `[dbxColor]` on the box and to `[color]` on the row's number chip.
   */
  readonly color?: Maybe<DbxColorInput>;
}

/**
 * Returns the style for one box. Called once per box each time the value changes.
 */
export type DbxLayoutBoxesItemStyleFunction<T = unknown> = (item: DbxLayoutBoxItem<T>, index: number) => Maybe<DbxLayoutBoxesItemStyle>;
