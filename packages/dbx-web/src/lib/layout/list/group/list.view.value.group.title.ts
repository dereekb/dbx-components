import { type Type } from '@angular/core';
import { type Maybe, type PrimativeKey, type SortCompareFunction, type CssClassesArray } from '@dereekb/util';
import { type DbxValueListItem, type DbxValueListItemConfig } from '../list.view.value';

/**
 * Describes the display data for a title-based list group, including title text, optional icon, and hint.
 */
export interface DbxListTitleGroupData<O extends PrimativeKey> {
  /**
   * Data Value. Should generally be defined, but can be null if the group is a default group.
   */
  readonly value: O;
  /**
   * Optional icon to show at the left.
   */
  readonly icon?: string | undefined;
  readonly title: string;
  readonly hint?: string | undefined;
  /**
   * Optional short text shown at the right of the header, such as a progress count ("0 of 6 done").
   *
   * Shown by {@link DbxListTitleGroupHeaderComponent}.
   */
  readonly detail?: string | undefined;
  /**
   * Custom CSS classes to apply only to this group.
   */
  readonly cssClasses?: CssClassesArray;
}

/**
 * How the groups of a {@link DbxListTitleGroupDirective} are drawn.
 *
 * - `default`: the header is a plain row above the group's items.
 * - `card`: the header is drawn as a tinted band with an all-caps title, the hint beside it and the detail at the right. Only the header changes; the group's items are drawn as usual.
 *
 * Works with the standard list view and the accordion list view. The header is not clickable, so its minimum height is 40px by default, set with `--dbx-list-group-card-header-min-height`.
 */
export type DbxListTitleGroupAppearance = 'default' | 'card';

/**
 * CSS class added to each group of a list with the `card` {@link DbxListTitleGroupAppearance}.
 */
export const DBX_LIST_TITLE_GROUP_CARD_CSS_CLASS = 'dbx-list-view-group-card';

/**
 * Delegate interface for grouping list items by a key value and producing titled group headers. Determines which group
 * each item belongs to and generates the display data for each group's header.
 */
export interface DbxListTitleGroupTitleDelegate<T, O extends PrimativeKey, D extends DbxListTitleGroupData<O> = DbxListTitleGroupData<O>, I extends DbxValueListItem<T> = DbxValueListItem<T>> {
  /**
   * Returns a key value for the input item. If the item does not belong to a group, returns undefined.
   *
   * @param item
   * @returns
   */
  readonly groupValueForItem: (item: DbxValueListItemConfig<T, I>) => O;
  /**
   * Converts a key value to a DbxListTitleGroupData for a group.
   *
   * @param value
   * @returns
   */
  readonly dataForGroupValue: (value: O, items: DbxValueListItemConfig<T, I>[]) => D;
  /**
   * (Optional) sort function for sorting groups by their data.
   */
  readonly sortGroupsByData?: SortCompareFunction<D>;
  /**
   * Custom header component class to inject.
   *
   * DbxListTitleGroupHeaderComponent is injected by default.
   */
  readonly headerComponentClass?: Type<unknown> | undefined;
  /**
   * Custom footer component class to inject, if applicable.
   */
  readonly footerComponentClass?: Type<unknown>;
  /**
   * (Optional) CSS classes to apply to the group.
   */
  readonly cssClasses?: CssClassesArray;
  /**
   * (Optional) How the groups are drawn. Defaults to `default`.
   */
  readonly appearance?: Maybe<DbxListTitleGroupAppearance>;
}
