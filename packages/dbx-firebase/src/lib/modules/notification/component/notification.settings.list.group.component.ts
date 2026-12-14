import { Component, computed, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { AbstractDbxListTitleGroupHeaderComponent } from '@dereekb/dbx-web';
import { type NotificationTemplateTypeInfoGroupKey } from '@dereekb/firebase';
import { DbxFirebaseNotificationSettingsListDelegate, type DbxFirebaseNotificationSettingsListGroupData, DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT } from './notification.settings.list';
import { dbxFirebaseNotificationSettingsListColumns } from './notification.settings.list.component';

/**
 * Group header for the notification settings list. Shows the group name and description and, in the `grid` layout, a label for each delivery
 * method column that lines up with the row cells. The `chips` layout labels each cell instead, so its headers have no column labels.
 *
 * Uses the `dbx-list-two-line-item` layout of the default group header, so the `card` appearance draws it as a tinted band with an all-caps title
 * and the description beside it.
 */
@Component({
  selector: 'dbx-firebase-notification-settings-list-group-header',
  template: `
    <div class="dbx-list-two-line-item dbx-firebase-notification-settings-row dbx-firebase-notification-settings-group-header">
      <div class="item-left">
        <div class="mat-subtitle-2">{{ data.title }}</div>
        @if (data.hint) {
          <div class="item-details">{{ data.hint }}</div>
        }
      </div>
      @for (column of columnsSignal(); track column.method) {
        <div class="dbx-firebase-notification-settings-cell dbx-firebase-notification-settings-column-header">
          <mat-icon aria-hidden="true">{{ column.icon }}</mat-icon>
          <span class="dbx-firebase-notification-settings-column-label">{{ column.label }}</span>
        </div>
      }
    </div>
  `,
  imports: [MatIcon],
  host: {
    class: 'dbx-list-title-group-header dbx-firebase-notification-settings-list-group-header'
  }
})
export class DbxFirebaseNotificationSettingsListGroupHeaderComponent extends AbstractDbxListTitleGroupHeaderComponent<NotificationTemplateTypeInfoGroupKey, DbxFirebaseNotificationSettingsListGroupData> {
  readonly delegate = inject(DbxFirebaseNotificationSettingsListDelegate);
  readonly columnsSignal = computed(() => ((this.delegate.layoutSignal?.() ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT) === 'grid' ? dbxFirebaseNotificationSettingsListColumns(this.delegate.columnsSignal()) : []));
}
