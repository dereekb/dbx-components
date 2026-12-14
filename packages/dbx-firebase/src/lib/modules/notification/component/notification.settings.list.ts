import { type Signal, type Type } from '@angular/core';
import { type DbxListTitleGroupAppearance, type DbxListTitleGroupData, type DbxListTitleGroupTitleDelegate, type DbxValueAsListItem } from '@dereekb/dbx-web';
import {
  compareNotificationTemplateTypeInfoGroups,
  type NotificationDeliveryMethod,
  type NotificationSettingsCellOverride,
  type NotificationSettingsCellState,
  type NotificationSettingsCellStates,
  type NotificationSettingsListItemValue,
  type NotificationSettingsRowCellStates,
  type NotificationTemplateType,
  type NotificationTemplateTypeInfoGroup,
  type NotificationTemplateTypeInfoGroupKey
} from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';

/**
 * A notification template type row in the notification settings list.
 */
export type DbxFirebaseNotificationSettingsListItemValue = NotificationSettingsListItemValue;

/**
 * List item for a {@link DbxFirebaseNotificationSettingsListItemValue}.
 */
export type DbxFirebaseNotificationSettingsListItem = DbxValueAsListItem<DbxFirebaseNotificationSettingsListItemValue>;

/**
 * State of one template type × delivery method cell.
 */
export type DbxFirebaseNotificationSettingsCellState = NotificationSettingsCellState;

/**
 * A higher-priority setting that decides a cell, so the cell's own value has no effect.
 */
export type DbxFirebaseNotificationSettingsCellOverride = NotificationSettingsCellOverride;

/**
 * Cell states for a template type row, keyed by delivery method.
 */
export type DbxFirebaseNotificationSettingsRowCellStates = NotificationSettingsRowCellStates;

/**
 * Cell states for every row, keyed by template type.
 */
export type DbxFirebaseNotificationSettingsCellStates = NotificationSettingsCellStates;

/**
 * How the notification settings list shows each row's cells.
 *
 * - `grid` — one icon-only button per delivery method column, with the column labels in each group header. The default.
 * - `chips` — an even grid of labelled buttons under each notification that fills the row, one per delivery method, each with the method's
 *   icon and short label at the left and its state ("On", "Off" or "Default") at the right, with no column headers. Every row has a button per
 *   method, so the methods line up down the list, and the buttons wrap on narrow widths. Suits narrow and mobile widths.
 *
 * In both layouts each group is drawn as an outlined card under a tinted header band.
 */
export type DbxFirebaseNotificationSettingsListLayout = 'grid' | 'chips';

/**
 * The default {@link DbxFirebaseNotificationSettingsListLayout}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT: DbxFirebaseNotificationSettingsListLayout = 'grid';

/**
 * What a notification settings cell offers.
 *
 * - `tristate` — Default, On and Off. A cell left at Default follows the notification's default. The default.
 * - `onOff` — On and Off only. Each cell shows what it resolves to (its own value, otherwise its default), and a click saves the opposite as an
 *   explicit value, so a cell is never cleared back to Default.
 */
export type DbxFirebaseNotificationSettingsCellMode = 'tristate' | 'onOff';

/**
 * The default {@link DbxFirebaseNotificationSettingsCellMode}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE: DbxFirebaseNotificationSettingsCellMode = 'tristate';

/**
 * Delegate that feeds live state to the notification settings list, decides how the rows render, and receives cell changes.
 *
 * The list rows read their cells from these signals instead of from their item values, so changing a cell, the layout or the cell mode does
 * not recreate the row.
 */
export abstract class DbxFirebaseNotificationSettingsListDelegate {
  /**
   * Delivery method columns, in order.
   */
  abstract readonly columnsSignal: Signal<NotificationDeliveryMethod[]>;
  /**
   * Cell states for every row.
   */
  abstract readonly cellStatesSignal: Signal<DbxFirebaseNotificationSettingsCellStates>;
  /**
   * Whether every cell is disabled, e.g. while saving.
   */
  abstract readonly disabledSignal: Signal<boolean>;
  /**
   * How the rows show their cells. Treated as {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT} when not set.
   */
  abstract readonly layoutSignal?: Maybe<Signal<DbxFirebaseNotificationSettingsListLayout>>;
  /**
   * What each cell offers. Treated as {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE} when not set.
   */
  abstract readonly cellModeSignal?: Maybe<Signal<DbxFirebaseNotificationSettingsCellMode>>;
  /**
   * Sets a cell's pending value. Null clears the cell back to its default. In `onOff` mode the list only sends `true`/`false`.
   */
  abstract setCellValue(type: NotificationTemplateType, method: NotificationDeliveryMethod, value: Maybe<boolean>): void;
}

/**
 * Group data for a notification settings list group header.
 */
export interface DbxFirebaseNotificationSettingsListGroupData extends DbxListTitleGroupData<NotificationTemplateTypeInfoGroupKey> {
  /**
   * The template type group.
   */
  readonly group: NotificationTemplateTypeInfoGroup;
}

/**
 * Creates the {@link DbxListTitleGroupTitleDelegate} that groups notification settings rows by their template type group,
 * sorted by the group's `sortOrder` then name.
 *
 * The groups use the `card` appearance by default: each header is a tinted band with an all-caps title, and the list styles outline each group
 * as a rounded card with a divider between its rows.
 *
 * @param headerComponentClass - Header component to render for each group.
 * @param appearance - How the group headers are drawn. Defaults to `card`.
 * @returns The title group delegate.
 */
export function dbxFirebaseNotificationSettingsListGroupDelegate(
  headerComponentClass?: Maybe<Type<unknown>>,
  appearance?: Maybe<DbxListTitleGroupAppearance>
): DbxListTitleGroupTitleDelegate<DbxFirebaseNotificationSettingsListItemValue, NotificationTemplateTypeInfoGroupKey, DbxFirebaseNotificationSettingsListGroupData> {
  return {
    groupValueForItem: (item) => item.itemValue.group.key,
    dataForGroupValue: (value, items) => {
      const group = items[0].itemValue.group;
      return { value, group, title: group.name, ...(group.description == null ? {} : { hint: group.description }) };
    },
    sortGroupsByData: (a, b) => compareNotificationTemplateTypeInfoGroups(a.group, b.group),
    appearance: appearance ?? 'card',
    ...(headerComponentClass == null ? {} : { headerComponentClass })
  };
}

// Moved to @dereekb/firebase. Re-exported here for existing imports.
export { compareNotificationTemplateTypeInfoGroups };
