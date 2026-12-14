import { Component, computed, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { of } from 'rxjs';
import {
  AbstractDbxListViewDirective,
  AbstractDbxListWrapperDirective,
  AbstractDbxValueListViewItemComponent,
  DbxButtonComponent,
  DbxListWrapperComponentImportsModule,
  DbxRotatingButtonDirective,
  DbxTextColorDirective,
  DbxValueListViewComponentImportsModule,
  DEFAULT_DBX_TRISTATE_ON_ICON,
  DEFAULT_DBX_VALUE_LIST_COMPONENT_CONFIGURATION_TEMPLATE,
  DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  type DbxButtonStyle,
  type DbxRotatingButtonConfig,
  type DbxRotatingButtonState,
  type DbxTristateValue,
  type DbxValueListViewConfig,
  dbxTristateRotatingButtonConfig,
  dbxTristateStateLabel,
  provideDbxListView
} from '@dereekb/dbx-web';
import { type NotificationDeliveryMethod } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { NOTIFICATION_DELIVERY_METHOD_ICONS, NOTIFICATION_DELIVERY_METHOD_SHORT_LABELS } from '../service/healthcheck.presentation';
import { dbxFirebaseNotificationSettingsCellEffectiveValue } from '../service/notification.settings';
import {
  type DbxFirebaseNotificationSettingsCellMode,
  type DbxFirebaseNotificationSettingsCellState,
  DbxFirebaseNotificationSettingsListDelegate,
  type DbxFirebaseNotificationSettingsListItem,
  type DbxFirebaseNotificationSettingsListItemValue,
  type DbxFirebaseNotificationSettingsListLayout,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT
} from './notification.settings.list';

/**
 * Grouped list of notification template types with one rotating button per delivery method.
 *
 * Requires a {@link DbxFirebaseNotificationSettingsListDelegate} from an ancestor, which supplies the columns and cell states, decides how
 * the rows render, and receives cell changes. Group the rows with `[dbxListTitleGroup]` and {@link dbxFirebaseNotificationSettingsListGroupDelegate}.
 *
 * The delegate's {@link DbxFirebaseNotificationSettingsListLayout} decides whether each row shows an icon-only button per column (`grid`) or an
 * even grid of labelled buttons under the notification, each with the method at the left and its state at the right (`chips`), and its
 * {@link DbxFirebaseNotificationSettingsCellMode} decides whether each button rotates between Default, On and Off (`tristate`) or only On and Off
 * (`onOff`). Each group is drawn as an outlined card under a tinted header band, the `card` appearance of the group delegate.
 *
 * @example
 * ```html
 * <dbx-firebase-notification-settings-list [state]="listState$" [dbxListTitleGroup]="groupDelegate"></dbx-firebase-notification-settings-list>
 * ```
 */
@Component({
  selector: 'dbx-firebase-notification-settings-list',
  template: DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  imports: [DbxListWrapperComponentImportsModule],
  host: {
    class: 'dbx-firebase-notification-settings-list dbx-list-auto-height dbx-list-no-hover-effects'
  }
})
export class DbxFirebaseNotificationSettingsListComponent extends AbstractDbxListWrapperDirective<DbxFirebaseNotificationSettingsListItemValue> {
  constructor() {
    super({
      componentClass: DbxFirebaseNotificationSettingsListViewComponent
    });
  }
}

/**
 * List view of {@link DbxFirebaseNotificationSettingsListComponent}. Renders each row with {@link DbxFirebaseNotificationSettingsListViewItemComponent}
 * in the delegate's layout and cell mode.
 */
@Component({
  selector: 'dbx-firebase-notification-settings-list-view',
  template: DEFAULT_DBX_VALUE_LIST_COMPONENT_CONFIGURATION_TEMPLATE,
  imports: [DbxValueListViewComponentImportsModule],
  providers: provideDbxListView(DbxFirebaseNotificationSettingsListViewComponent),
  host: {
    class: 'dbx-list-item-p0'
  }
})
export class DbxFirebaseNotificationSettingsListViewComponent extends AbstractDbxListViewDirective<DbxFirebaseNotificationSettingsListItemValue> {
  // keyed by the template type with no anchor: rows are not clickable, and the cells read live state from the delegate,
  // so a cell change never recreates the row
  readonly config: DbxValueListViewConfig<DbxFirebaseNotificationSettingsListItem> = {
    componentClass: DbxFirebaseNotificationSettingsListViewItemComponent,
    mapValuesToItemValues: (values) => of(values.map((value) => ({ ...value, itemValue: value, key: value.type, icon: undefined })))
  };
}

/**
 * A cell rendered by {@link DbxFirebaseNotificationSettingsListViewItemComponent}.
 */
export interface DbxFirebaseNotificationSettingsListViewItemCell {
  readonly method: NotificationDeliveryMethod;
  /**
   * Icon of the delivery method, shown on the cell in the `chips` layout.
   */
  readonly methodIcon: string;
  /**
   * Short label of the delivery method, such as "Email", shown on the cell in the `chips` layout.
   */
  readonly methodLabel: string;
  /**
   * State shown at the right of the cell in the `chips` layout: "On", "Off" or "Default", {@link DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_FORCED_TEXT}
   * for a forced cell, or {@link DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_UNAVAILABLE_TEXT} for a method the type does not offer.
   */
  readonly stateLabel: string;
  readonly state: Maybe<DbxFirebaseNotificationSettingsCellState>;
  readonly rotatingConfig: Maybe<DbxRotatingButtonConfig<DbxTristateValue>>;
  /**
   * The value shown: the override's value when the cell is overridden, otherwise the cell's own value in `tristate` mode, or what the cell
   * resolves to in `onOff` mode (see {@link dbxFirebaseNotificationSettingsCellEffectiveValue}).
   */
  readonly value: Maybe<boolean>;
  /**
   * Whether the cell is a `tristate` button at its Default state: not overridden, with no value of its own. In the `chips` layout the styles give
   * its button a dashed outline.
   */
  readonly isDefault: boolean;
  /**
   * Whether a higher-priority setting decides the cell, so it cannot be changed.
   */
  readonly overridden: boolean;
  /**
   * Whether the method is always on for the template type. A forced cell is shown as an always-on icon or badge that cannot be selected.
   */
  readonly forced: boolean;
  /**
   * Explains why the cell is disabled or always on: its method is turned off account-wide, a higher-priority setting overrides it, or the
   * method is forced on for the type.
   */
  readonly tooltip: Maybe<string>;
  /**
   * Accessible label of a forced cell's icon or badge.
   */
  readonly ariaLabel: string;
}

/**
 * The icon shown in a forced (always-on) notification settings cell.
 */
export const DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_CELL_ICON = DEFAULT_DBX_TRISTATE_ON_ICON;

/**
 * State label of a forced (always-on) notification settings cell, used in its accessible label.
 */
export const DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_STATE_LABEL = 'Always on';

/**
 * State shown on a forced (always-on) chip in the `chips` layout, whose buttons can be too narrow for {@link DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_STATE_LABEL}.
 * The chip's accessible label and tooltip still say it is always on.
 */
export const DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_FORCED_TEXT = 'On';

/**
 * State shown on a chip in the `chips` layout for a method the type does not offer.
 */
export const DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_UNAVAILABLE_TEXT = '—';

/**
 * Button style of an On chip in the `chips` layout: a tonal button, which the styles tint and outline with the primary color so it has a border
 * like the outlined Off chip.
 */
export const DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_ON_STYLE: DbxButtonStyle = { type: 'tonal' };

/**
 * Button style of an Off chip in the `chips` layout: outlined. Also used by the Default chip of the `tristate` cell mode, which the styles give a
 * dashed outline.
 */
export const DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE: DbxButtonStyle = { type: 'stroked' };

/**
 * Input for {@link dbxFirebaseNotificationSettingsCellRotatingButtonConfig}.
 */
export interface DbxFirebaseNotificationSettingsCellRotatingButtonConfigInput {
  /**
   * Label for the cell, used as the aria-label and announcement prefix, e.g. "Example Email".
   */
  readonly label: string;
  /**
   * The cell's delivery method.
   */
  readonly method: NotificationDeliveryMethod;
  /**
   * What the cell resolves to when it has no value of its own.
   */
  readonly defaultValue: boolean;
  /**
   * How the list shows its cells.
   */
  readonly layout: DbxFirebaseNotificationSettingsListLayout;
  /**
   * What the cell offers.
   */
  readonly cellMode: DbxFirebaseNotificationSettingsCellMode;
}

/**
 * Creates the rotating button config of an available notification settings cell, built on `dbxTristateRotatingButtonConfig()`.
 *
 * - `tristate` keeps the Default, On and Off states. `onOff` keeps only On and Off and drops the default state, so the button must be bound to
 *   the cell's effective value, and each click emits the opposite as an explicit value.
 * - `grid` keeps the tristate icons and colors for the host's icon-only button. `chips` shows the method icon with no text, since the row projects
 *   the method label and the state into the button (see {@link DbxFirebaseNotificationSettingsListViewItemCell.stateLabel}), with
 *   {@link DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_ON_STYLE} for On and {@link DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE} for Off and
 *   Default. The aria-label keeps the full state, such as "Example Email: Default (On)".
 *
 * @param input - The label, method, default value, layout and cell mode.
 * @returns The rotating button config.
 */
export function dbxFirebaseNotificationSettingsCellRotatingButtonConfig(input: DbxFirebaseNotificationSettingsCellRotatingButtonConfigInput): DbxRotatingButtonConfig<DbxTristateValue> {
  const { label, method, defaultValue, layout, cellMode } = input;
  const tristateConfig = dbxTristateRotatingButtonConfig({ label, defaultValue });
  const isOnOffMode = cellMode === 'onOff';
  let states: DbxRotatingButtonState<DbxTristateValue>[] = isOnOffMode ? tristateConfig.states.filter((state) => state.value != null) : tristateConfig.states;

  if (layout === 'chips') {
    const icon = NOTIFICATION_DELIVERY_METHOD_ICONS[method];

    // the row projects the method label and the state into the button, so the states only set the icon and the style
    states = states.map((state) => ({
      ...state,
      display: { icon },
      style: state.value === true ? DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_ON_STYLE : DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE
    }));
  }

  return isOnOffMode ? { ...tristateConfig, states, defaultState: undefined, skipDefaultEquivalentOnFirstClick: false } : { ...tristateConfig, states };
}

/**
 * A row of {@link DbxFirebaseNotificationSettingsListComponent}: the notification's name and description, and a cell per delivery method.
 *
 * In the `grid` layout each cell is an icon-only button in a fixed-width column. A forced cell shows as an always-on icon, and a method the type
 * does not offer shows as "—".
 *
 * In the `chips` layout the cells are an even grid of buttons under the name, each with the method's icon and name at the left and its state
 * ("On", "Off" or "Default") at the right. A forced cell is an always-on badge in the button's place, and a method the type does not offer keeps
 * its place with a "—" state, so the methods line up down the list.
 *
 * In the `onOff` cell mode a button shows what the cell resolves to, and each click saves the opposite as an explicit value.
 */
@Component({
  selector: 'dbx-firebase-notification-settings-list-view-item',
  template: `
    @if (layoutSignal() === 'chips') {
      <div class="dbx-firebase-notification-settings-row dbx-firebase-notification-settings-row-chips">
        <div class="dbx-firebase-notification-settings-row-label">
          <span class="dbx-firebase-notification-settings-row-name">{{ itemValue.name }}</span>
          @if (itemValue.description) {
            <span class="dbx-firebase-notification-settings-row-description dbx-hint">{{ itemValue.description }}</span>
          }
        </div>
        <div class="dbx-firebase-notification-settings-chips">
          @for (cell of cellsSignal(); track cell.method) {
            <div class="dbx-firebase-notification-settings-chip-cell" [class.dbx-firebase-notification-settings-cell-modified]="cell.state?.modified" [class.dbx-firebase-notification-settings-cell-overridden]="cell.overridden" [class.dbx-firebase-notification-settings-chip-default]="cell.isDefault">
              @if (cell.forced) {
                <!-- a forced chip is a badge rather than a disabled button, since a disabled button is greyed out -->
                <span
                  class="dbx-firebase-notification-settings-chip dbx-firebase-notification-settings-chip-forced dbx-firebase-notification-settings-cell-forced"
                  role="img"
                  [attr.aria-label]="cell.ariaLabel"
                  [dbxTextColor]="cell.state?.disabled ? 'disabled' : 'success'"
                  [matTooltip]="cell.tooltip ?? ''"
                  [matTooltipDisabled]="!cell.tooltip">
                  <mat-icon aria-hidden="true">{{ cell.methodIcon }}</mat-icon>
                  <span class="dbx-firebase-notification-settings-chip-method">{{ cell.methodLabel }}</span>
                  <span class="dbx-firebase-notification-settings-chip-state">{{ cell.stateLabel }}</span>
                </span>
              } @else if (cell.rotatingConfig) {
                <!-- the tooltip is on the wrapper, since a disabled button does not receive hover events -->
                <span class="dbx-firebase-notification-settings-cell-button" [matTooltip]="cell.tooltip ?? ''" [matTooltipDisabled]="!cell.tooltip">
                  <dbx-button customContent [disabled]="delegate.disabledSignal() || cell.state?.disabled || cell.overridden" [dbxRotatingButton]="cell.rotatingConfig" [dbxRotatingButtonValue]="cell.value" (dbxRotatingButtonValueChange)="setCellValue(cell.method, $event)">
                    <span class="dbx-firebase-notification-settings-chip-method">{{ cell.methodLabel }}</span>
                    <span class="dbx-firebase-notification-settings-chip-state">{{ cell.stateLabel }}</span>
                  </dbx-button>
                </span>
              } @else {
                <span class="dbx-firebase-notification-settings-chip dbx-firebase-notification-settings-chip-unavailable dbx-firebase-notification-settings-cell-unavailable dbx-hint" aria-hidden="true">
                  <mat-icon>{{ cell.methodIcon }}</mat-icon>
                  <span class="dbx-firebase-notification-settings-chip-method">{{ cell.methodLabel }}</span>
                  <span class="dbx-firebase-notification-settings-chip-state">{{ cell.stateLabel }}</span>
                </span>
              }
            </div>
          }
        </div>
      </div>
    } @else {
      <div class="dbx-firebase-notification-settings-row">
        <div class="dbx-firebase-notification-settings-row-label">
          <span class="dbx-firebase-notification-settings-row-name">{{ itemValue.name }}</span>
          @if (itemValue.description) {
            <span class="dbx-firebase-notification-settings-row-description dbx-hint">{{ itemValue.description }}</span>
          }
        </div>
        @for (cell of cellsSignal(); track cell.method) {
          <div class="dbx-firebase-notification-settings-cell" [class.dbx-firebase-notification-settings-cell-modified]="cell.state?.modified" [class.dbx-firebase-notification-settings-cell-overridden]="cell.overridden">
            @if (cell.forced) {
              <!-- a forced cell is a plain icon rather than a disabled button, since a disabled icon button is greyed out -->
              <span class="dbx-firebase-notification-settings-cell-forced" [matTooltip]="cell.tooltip ?? ''" [matTooltipDisabled]="!cell.tooltip">
                <mat-icon role="img" [attr.aria-label]="cell.ariaLabel" [dbxTextColor]="cell.state?.disabled ? 'disabled' : 'success'">{{ forcedCellIcon }}</mat-icon>
              </span>
            } @else if (cell.rotatingConfig) {
              <!-- the tooltip is on the wrapper, since a disabled button does not receive hover events -->
              <span class="dbx-firebase-notification-settings-cell-button" [matTooltip]="cell.tooltip ?? ''" [matTooltipDisabled]="!cell.tooltip">
                <dbx-button iconOnly [disabled]="delegate.disabledSignal() || cell.state?.disabled || cell.overridden" [dbxRotatingButton]="cell.rotatingConfig" [dbxRotatingButtonValue]="cell.value" (dbxRotatingButtonValueChange)="setCellValue(cell.method, $event)"></dbx-button>
              </span>
            } @else {
              <span class="dbx-firebase-notification-settings-cell-unavailable dbx-hint" aria-hidden="true">—</span>
            }
          </div>
        }
      </div>
    }
  `,
  imports: [DbxButtonComponent, DbxRotatingButtonDirective, DbxTextColorDirective, MatIcon, MatTooltip]
})
export class DbxFirebaseNotificationSettingsListViewItemComponent extends AbstractDbxValueListViewItemComponent<DbxFirebaseNotificationSettingsListItemValue> {
  readonly delegate = inject(DbxFirebaseNotificationSettingsListDelegate);
  readonly forcedCellIcon = DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_CELL_ICON;

  readonly layoutSignal = computed<DbxFirebaseNotificationSettingsListLayout>(() => this.delegate.layoutSignal?.() ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT);
  readonly cellModeSignal = computed<DbxFirebaseNotificationSettingsCellMode>(() => this.delegate.cellModeSignal?.() ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE);

  readonly cellsSignal = computed<DbxFirebaseNotificationSettingsListViewItemCell[]>(() => {
    const { type, name } = this.itemValue;
    const rowStates = this.delegate.cellStatesSignal()[type];
    const layout = this.layoutSignal();
    const cellMode = this.cellModeSignal();

    return this.delegate.columnsSignal().map((method) => {
      const state = rowStates?.[method];
      const methodIcon = NOTIFICATION_DELIVERY_METHOD_ICONS[method];
      const methodLabel = NOTIFICATION_DELIVERY_METHOD_SHORT_LABELS[method];
      const label = `${name} ${methodLabel}`;
      const forced = Boolean(state?.forced);
      const rotatingConfig = state?.available && !forced ? dbxFirebaseNotificationSettingsCellRotatingButtonConfig({ label, method, defaultValue: state.defaultValue, layout, cellMode }) : undefined;
      const override = forced ? undefined : state?.override;
      let value: Maybe<boolean>;
      let tooltip: Maybe<string>;
      let stateLabel: string;

      if (override) {
        value = override.value;
      } else if (cellMode === 'onOff' && state) {
        // an on/off cell shows what it resolves to, so each click saves the opposite as an explicit value
        value = dbxFirebaseNotificationSettingsCellEffectiveValue(state);
      } else {
        value = state?.value;
      }

      const isDefault = cellMode === 'tristate' && rotatingConfig != null && !override && value == null;

      if (forced) {
        stateLabel = DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_FORCED_TEXT;
      } else if (rotatingConfig) {
        stateLabel = dbxTristateStateLabel({ value });
      } else {
        stateLabel = DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_UNAVAILABLE_TEXT;
      }

      // a method turned off account-wide is off regardless of the override or forced setting
      if (state?.disabled) {
        tooltip = `${methodLabel} notifications are turned off.`;
      } else if (forced) {
        tooltip = `${methodLabel} is always on for this notification.`;
      } else {
        tooltip = override?.description;
      }

      return { method, methodIcon, methodLabel, stateLabel, state, rotatingConfig, value, isDefault, overridden: Boolean(override), forced, ariaLabel: `${label}: ${DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_STATE_LABEL}`, tooltip };
    });
  });

  setCellValue(method: NotificationDeliveryMethod, value: Maybe<boolean>) {
    this.delegate.setCellValue(this.itemValue.type, method, value);
  }
}

/**
 * Icon and short label for a delivery method column header.
 */
export interface DbxFirebaseNotificationSettingsListColumn {
  readonly method: NotificationDeliveryMethod;
  readonly icon: string;
  readonly label: string;
}

/**
 * Returns the column header icon and short label for each delivery method.
 *
 * @param methods - The delivery method columns.
 * @returns The column headers.
 */
export function dbxFirebaseNotificationSettingsListColumns(methods: NotificationDeliveryMethod[]): DbxFirebaseNotificationSettingsListColumn[] {
  return methods.map((method) => ({ method, icon: NOTIFICATION_DELIVERY_METHOD_ICONS[method], label: NOTIFICATION_DELIVERY_METHOD_SHORT_LABELS[method] }));
}
