import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { DbxContentPitDirective } from '@dereekb/dbx-web';
import { NotificationDeliveryMethod } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { combineLatest, map } from 'rxjs';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import { DbxFirebasePushNotificationDeviceListComponent } from '../push/component/push.notification.device.list.component';
import { DbxFirebasePushNotificationDeviceStatusComponent } from '../push/component/push.notification.device.status.component';
import { NOTIFICATION_DELIVERY_METHOD_SHORT_LABELS } from '../service/healthcheck.presentation';
import { type DbxFirebaseNotificationUserSettingsDeliveryMethodSwitch, DbxFirebaseNotificationUserSettingsStore } from '../store/notificationuser.settings.store';
import { DbxFirebaseNotificationUserSettingsPhoneComponent } from './notification.user.settings.phone.component';

/**
 * Returns the label of a delivery method's account-wide switch, e.g. "Allow text messages".
 *
 * @param method - The delivery method.
 * @returns The switch label.
 */
export function dbxFirebaseNotificationUserSettingsDeliveryMethodSwitchLabel(method: NotificationDeliveryMethod): string {
  return method === NotificationDeliveryMethod.TEXT ? 'Allow text messages' : `Allow ${NOTIFICATION_DELIVERY_METHOD_SHORT_LABELS[method].toLowerCase()} notifications`;
}

/**
 * A delivery method switch as shown by {@link DbxFirebaseNotificationUserSettingsDeliveryComponent}, with its label and the hint shown while it
 * is off.
 */
export interface DbxFirebaseNotificationUserSettingsDeliveryMethodSwitchView extends DbxFirebaseNotificationUserSettingsDeliveryMethodSwitch {
  readonly label: string;
  readonly offHint: string;
}

/**
 * A delivery method's block in {@link DbxFirebaseNotificationUserSettingsDeliveryComponent}: its switch, and the panel the switch opens below it.
 */
export interface DbxFirebaseNotificationUserSettingsDeliverySection {
  readonly method: NotificationDeliveryMethod;
  /**
   * Header shown at the top of the section, such as the text messages header from the config's `textMessagesHeader`.
   */
  readonly header?: Maybe<string>;
  /**
   * The method's switch. Unset when the method has no switch but its panel is open, such as the phone number for texts when texts are not
   * switchable.
   */
  readonly deliveryMethodSwitch?: Maybe<DbxFirebaseNotificationUserSettingsDeliveryMethodSwitchView>;
  /**
   * Whether the section shows the phone number for texts, with its disclosure and consent.
   */
  readonly showTextPanel: boolean;
  /**
   * Whether the section shows the push notification devices.
   */
  readonly showPushPanel: boolean;
}

/**
 * Account-wide delivery settings: an on/off switch per switchable delivery method, the text message phone number, disclosure and consent, and the
 * push notification devices.
 *
 * Each delivery method is a content pit that holds its switch and, right below it, the panel the switch opens: the phone number for texts, or
 * the devices for push. A panel whose method has no switch gets a pit of its own after the switches.
 *
 * The text messages pit starts with the config's `textMessagesHeader` when it is turned on, such as "Text messages" above the text switch,
 * the phone number for texts and the disclosure.
 *
 * Switch changes are pending until the settings are saved. Requires an ancestor {@link DbxFirebaseNotificationUserSettingsStore}.
 */
@Component({
  selector: 'dbx-firebase-notification-user-settings-delivery',
  template: `
    @for (section of sectionsSignal(); track section.method) {
      <dbx-content-pit class="dbx-mb3 dbx-firebase-notification-user-settings-delivery-method">
        @if (section.header; as header) {
          <div class="dbx-text-label-medium dbx-uppercase dbx-tracked-wide dbx-hint dbx-pb2 dbx-firebase-notification-user-settings-text-header">{{ header }}</div>
        }
        @if (section.deliveryMethodSwitch; as deliveryMethodSwitch) {
          <mat-slide-toggle [checked]="deliveryMethodSwitch.enabled" [disabled]="disabledSignal() || deliveryMethodSwitch.locked" (change)="store.setMethodEnabled({ method: deliveryMethodSwitch.method, enabled: $event.checked })">{{ deliveryMethodSwitch.label }}</mat-slide-toggle>
          @if (deliveryMethodSwitch.locked) {
            <div class="dbx-hint dbx-small dbx-pt2">{{ textStoppedMessageSignal() }}</div>
          } @else if (deliveryMethodSwitch.awaitingPhoneNumber) {
            <div class="dbx-hint dbx-small dbx-pt2">Save a phone number for texts to turn on text messages.</div>
          } @else if (deliveryMethodSwitch.awaitingPushDevice) {
            <div class="dbx-hint dbx-small dbx-pt2">Turn on push notifications on this device to start getting them.</div>
          } @else if (!deliveryMethodSwitch.enabled) {
            <div class="dbx-hint dbx-small dbx-pt2">{{ deliveryMethodSwitch.offHint }}</div>
          }
        }
        @if (section.showTextPanel) {
          <div class="dbx-firebase-notification-user-settings-text" [class.dbx-pt3]="section.deliveryMethodSwitch">
            <dbx-firebase-notification-user-settings-phone></dbx-firebase-notification-user-settings-phone>
            @if (showTextStoppedMessageWithPhoneSignal()) {
              <div class="dbx-hint dbx-small dbx-pt2">{{ textStoppedMessageSignal() }}</div>
            }
            <div class="dbx-hint dbx-small dbx-pt2">{{ textMessageDisclosureSignal() }}</div>
            @if (textConsentAtSignal(); as textConsentAt) {
              <div class="dbx-hint dbx-small dbx-pt2">Texts enabled on {{ textConsentAt | date: 'mediumDate' }}.</div>
            }
          </div>
        }
        @if (section.showPushPanel) {
          <div class="dbx-firebase-notification-user-settings-push" [class.dbx-pt3]="section.deliveryMethodSwitch">
            <div class="dbx-text-label-medium dbx-uppercase dbx-tracked-wide dbx-hint dbx-pb2">Push Notification Devices</div>
            @if (isOwnNotificationUserSignal()) {
              <dbx-firebase-push-notification-device-status placement="notification-settings" [optInTemplateTypes]="pushOptInTemplateTypesSignal()"></dbx-firebase-push-notification-device-status>
            }
            <dbx-firebase-push-notification-device-list></dbx-firebase-push-notification-device-list>
          </div>
        }
      </dbx-content-pit>
    }
  `,
  host: {
    class: 'd-block dbx-pt2 dbx-firebase-notification-user-settings-delivery'
  },
  imports: [DatePipe, MatSlideToggle, DbxContentPitDirective, DbxFirebaseNotificationUserSettingsPhoneComponent, DbxFirebasePushNotificationDeviceStatusComponent, DbxFirebasePushNotificationDeviceListComponent]
})
export class DbxFirebaseNotificationUserSettingsDeliveryComponent {
  readonly store = inject(DbxFirebaseNotificationUserSettingsStore);

  readonly switchesSignal = toSignal(
    this.store.deliveryMethodSwitches$.pipe(
      map((switches) =>
        switches.map((x): DbxFirebaseNotificationUserSettingsDeliveryMethodSwitchView => ({
          ...x,
          label: dbxFirebaseNotificationUserSettingsDeliveryMethodSwitchLabel(x.method),
          offHint: `${NOTIFICATION_DELIVERY_METHOD_SHORT_LABELS[x.method]} notifications are turned off for every notification type.`
        }))
      )
    ),
    { initialValue: [] }
  );

  readonly disabledSignal = toSignal(this.store.disabled$, { initialValue: true });
  readonly textPhoneNumberFormOpenSignal = toSignal(this.store.textPhoneNumberFormOpen$, { initialValue: false });
  readonly pushPanelOpenSignal = toSignal(this.store.pushPanelOpen$, { initialValue: false });
  readonly pushOptInTemplateTypesSignal = toSignal(this.store.pushPanelOptInTemplateTypes$, { initialValue: [] });
  readonly textMessagesHeaderSignal = toSignal(this.store.textMessagesHeader$);

  /**
   * Whether the NotificationUser is the signed-in user's own, so this browser's push status applies to it.
   */
  readonly isOwnNotificationUserSignal = toSignal(combineLatest([this.store.notificationUserDocumentStore.currentId$, inject(DbxFirebaseAuthService).currentUid$]).pipe(map(([id, uid]) => id != null && id === uid)), { initialValue: false });
  /**
   * A section per delivery method switch, each holding the panel its switch opens, then a section for each open panel whose method has no switch.
   */
  readonly sectionsSignal = computed<DbxFirebaseNotificationUserSettingsDeliverySection[]>(() => {
    const switches = this.switchesSignal();
    const textPanelOpen = this.textPhoneNumberFormOpenSignal();
    const pushPanelOpen = this.pushPanelOpenSignal();
    const textMessagesHeader = this.textMessagesHeaderSignal();

    const sections: DbxFirebaseNotificationUserSettingsDeliverySection[] = switches.map((deliveryMethodSwitch) => ({
      method: deliveryMethodSwitch.method,
      header: deliveryMethodSwitch.method === NotificationDeliveryMethod.TEXT ? textMessagesHeader : undefined,
      deliveryMethodSwitch,
      showTextPanel: textPanelOpen && deliveryMethodSwitch.method === NotificationDeliveryMethod.TEXT,
      showPushPanel: pushPanelOpen && deliveryMethodSwitch.method === NotificationDeliveryMethod.PUSH
    }));

    if (textPanelOpen && !switches.some((x) => x.method === NotificationDeliveryMethod.TEXT)) {
      sections.push({ method: NotificationDeliveryMethod.TEXT, header: textMessagesHeader, showTextPanel: true, showPushPanel: false });
    }

    if (pushPanelOpen && !switches.some((x) => x.method === NotificationDeliveryMethod.PUSH)) {
      sections.push({ method: NotificationDeliveryMethod.PUSH, showTextPanel: false, showPushPanel: true });
    }

    return sections;
  });

  readonly textMessageDisclosureSignal = toSignal(this.store.textMessageDisclosure$);
  readonly textConsentAtSignal = toSignal(this.store.textConsentAt$);
  readonly textStoppedMessageSignal = toSignal(this.store.textStoppedMessage$);
  readonly textPhoneNumberStoppedSignal = toSignal(this.store.textPhoneNumberStopped$, { initialValue: false });

  /**
   * Whether the stopped message shows beside the phone number, which is when texts have no switch to show it beside.
   */
  readonly showTextStoppedMessageWithPhoneSignal = computed(() => {
    const switches = this.switchesSignal();
    return this.textPhoneNumberStoppedSignal() && !switches.some((x) => x.method === NotificationDeliveryMethod.TEXT);
  });
}
