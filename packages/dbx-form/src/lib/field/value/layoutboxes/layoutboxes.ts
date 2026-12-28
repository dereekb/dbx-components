// the canvas, its geometry and its types live in their own entry point. They are exported here again, so that everything stays importable from @dereekb/dbx-form.
export * from '@dereekb/dbx-web/layout-boxes';

import { type FilterFunction, type Getter, type Maybe } from '@dereekb/util';
import { type DbxInjectionComponentConfig } from '@dereekb/dbx-core';
import { type DbxLayoutBox, type DbxLayoutBoxItem } from '@dereekb/dbx-web/layout-boxes';

// MARK: Presentation
/**
 * Returns the row component config for one box, or nothing to show `Box N` for it.
 *
 * Called once per box each time the value changes. Return stable references (such as module constants): a row keeps
 * its component while the returned reference stays the same, and is rebuilt when it changes.
 */
export type DbxLayoutBoxesItemConfigFunction<T = unknown> = (item: DbxLayoutBoxItem<T>, index: number) => Maybe<DbxInjectionComponentConfig>;

/**
 * The row component for the box list: one config for every row, or a {@link DbxLayoutBoxesItemConfigFunction} that
 * picks a config per box.
 */
export type DbxLayoutBoxesItemConfig<T = unknown> = DbxInjectionComponentConfig | DbxLayoutBoxesItemConfigFunction<T>;

/**
 * One "add a box" button.
 */
export interface DbxLayoutBoxesAddOption<T = unknown> {
  /**
   * The button text.
   */
  readonly text: string;
  /**
   * The button icon.
   */
  readonly icon?: Maybe<string>;
  /**
   * The box the new item starts with. Defaults to {@link DEFAULT_DBX_LAYOUT_BOX_NEW_BOX}.
   */
  readonly box?: Maybe<DbxLayoutBox>;
  /**
   * Builds a fresh payload for each added box.
   */
  readonly data: Getter<T>;
}

/**
 * Returns the cap warning text for the current count.
 */
export type DbxLayoutBoxesCapWarningFunction = (count: number, max: number) => string;

/**
 * A soft limit on the number of boxes. Passing it shows a warning, but adding is never blocked.
 *
 * Use the forge `maxLength` validator for a hard limit.
 */
export interface DbxLayoutBoxesCapConfig<T = unknown> {
  /**
   * The most boxes that count toward the cap before the warning shows.
   */
  readonly max: number;
  /**
   * Which boxes count toward the cap. Every box counts by default.
   */
  readonly countFilter?: Maybe<FilterFunction<DbxLayoutBoxItem<T>>>;
  /**
   * The warning text. Defaults to `${count} boxes: past the limit of ${max}.`
   */
  readonly warning?: Maybe<string | DbxLayoutBoxesCapWarningFunction>;
}

/**
 * Where the box list is drawn relative to the canvas.
 *
 * - `'side'`: beside the canvas, wrapping below it when there is not enough room.
 * - `'below'`: always below the canvas.
 */
export type DbxLayoutBoxesListPosition = 'side' | 'below';

/**
 * The default cap warning text.
 *
 * @param count - The number of boxes that count toward the cap.
 * @param max - The cap.
 * @returns The warning text.
 *
 * @example
 * ```ts
 * defaultDbxLayoutBoxesCapWarning(3, 2); // '3 boxes: past the limit of 2.'
 * ```
 */
export function defaultDbxLayoutBoxesCapWarning(count: number, max: number): string {
  return `${count} boxes: past the limit of ${max}.`;
}
