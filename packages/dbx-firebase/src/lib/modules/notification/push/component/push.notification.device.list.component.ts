import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { DbxActionButtonDirective, DbxActionDirective, DbxActionHandlerDirective, DbxActionValueDirective } from '@dereekb/dbx-core';
import { DbxActionConfirmDirective, DbxActionSnackbarErrorDirective, DbxButtonComponent } from '@dereekb/dbx-web';
import { type NotificationUser, type NotificationUserPushDevice } from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { of } from 'rxjs';
import { NotificationUserDocumentStore } from '../../store/notificationuser.document.store';
import { DBX_FIREBASE_PUSH_UNNAMED_DEVICE_LABEL } from '../push.device';
import { DbxFirebasePushDeviceService } from '../push.device.service';

interface DbxFirebasePushNotificationDeviceListRow {
  readonly device: NotificationUserPushDevice;
  readonly label: string;
  readonly isThisBrowser: boolean;
  readonly removeHandler: WorkUsingContext;
}

/**
 * Lists a NotificationUser's push devices with when each registered and was last active, and a Remove action.
 *
 * Reads the NotificationUser from the `notificationUser` input, falling back to an ancestor NotificationUserDocumentStore. Removing this browser turns push off for it.
 */
@Component({
  selector: 'dbx-firebase-push-notification-device-list',
  template: `
    <div class="dbx-firebase-push-notification-device-list">
      @for (row of rowsSignal(); track row.device.i) {
        <div class="dbx-flex dbx-flex-align-center dbx-pb2">
          <mat-icon class="dbx-pr2">web</mat-icon>
          <div class="dbx-flex-grow">
            <div>
              {{ row.label }}
              @if (row.isThisBrowser) {
                <span class="dbx-hint dbx-small">(this browser)</span>
              }
            </div>
            <div class="dbx-hint dbx-small">Registered {{ row.device.cat | date: 'mediumDate' }} · Last active {{ row.device.rat | date: 'mediumDate' }}</div>
          </div>
          @if (canRemoveSignal()) {
            <div dbxAction dbxActionValue dbxActionSnackbarError [dbxActionHandler]="row.removeHandler" [dbxActionConfirm]="{ title: 'Remove Device', prompt: 'Stop sending push notifications to ' + row.label + '?', confirmText: 'Remove' }">
              <dbx-button dbxActionButton icon="delete" text="Remove"></dbx-button>
            </div>
          }
        </div>
      } @empty {
        <p class="dbx-hint dbx-small">No devices have push notifications turned on.</p>
      }
    </div>
  `,
  imports: [DatePipe, MatIcon, DbxActionDirective, DbxActionValueDirective, DbxActionHandlerDirective, DbxActionButtonDirective, DbxActionConfirmDirective, DbxActionSnackbarErrorDirective, DbxButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationDeviceListComponent {
  readonly deviceService = inject(DbxFirebasePushDeviceService, { optional: true });
  readonly notificationUserDocumentStore = inject(NotificationUserDocumentStore, { optional: true });

  readonly notificationUser = input<Maybe<NotificationUser>>();

  private readonly _storeDataSignal = toSignal(this.notificationUserDocumentStore?.data$ ?? of(undefined));

  readonly notificationUserSignal = computed(() => {
    const _storeData = this._storeDataSignal();
    return this.notificationUser() ?? _storeData;
  });
  readonly canRemoveSignal = computed(() => this.notificationUserDocumentStore != null);

  readonly rowsSignal = computed<DbxFirebasePushNotificationDeviceListRow[]>(() => {
    const devices = this.notificationUserSignal()?.pd ?? [];
    const currentDeviceId = this.deviceService?.stateSignal().type === 'registered' ? this.deviceService.stateSignal().deviceId : undefined;

    return devices.map((device) => {
      const isThisBrowser = device.i === currentDeviceId;
      const removeHandler: WorkUsingContext = (_, context) => {
        if (isThisBrowser && this.deviceService) {
          context.startWorkingWithPromise(this.deviceService.disable('device-list'));
        } else {
          context.startWorkingWithLoadingStateObservable((this.notificationUserDocumentStore as NotificationUserDocumentStore).removePushDevice({ deviceId: device.i }));
        }
      };

      return { device, label: device.n || DBX_FIREBASE_PUSH_UNNAMED_DEVICE_LABEL, isThisBrowser, removeHandler };
    });
  });
}
