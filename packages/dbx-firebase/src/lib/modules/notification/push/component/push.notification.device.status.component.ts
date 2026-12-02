import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DbxButtonComponent, DbxButtonSpacerDirective } from '@dereekb/dbx-web';
import { type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { type DbxFirebasePushPlacement } from '../push.analytics';
import { DbxFirebasePushDeviceService } from '../push.device.service';
import { DbxFirebasePushNotificationEnableButtonComponent } from './push.notification.enable.button.component';

/**
 * Shows this browser's push state for the signed-in user, with the actions that fit it: turn on, send a test, reconfigure or turn off.
 */
@Component({
  selector: 'dbx-firebase-push-notification-device-status',
  template: `
    @if (stateSignal(); as state) {
      <div class="dbx-firebase-push-notification-device-status">
        @switch (state.type) {
          @case ('registered') {
            <p class="dbx-small">Push notifications are on for this browser ({{ state.label }}).</p>
            <dbx-button [stroked]="true" icon="send" text="Send test" [working]="testWorkingSignal()" (buttonClick)="sendTest()"></dbx-button>
            <dbx-button-spacer></dbx-button-spacer>
            <dbx-firebase-push-notification-enable-button [placement]="placement()" [optInTemplateTypes]="optInTemplateTypes()" reconfigureText="Reconfigure"></dbx-firebase-push-notification-enable-button>
            <dbx-button-spacer></dbx-button-spacer>
            <dbx-button icon="notifications_off" text="Turn off" [working]="state.working" (buttonClick)="disable()"></dbx-button>
            @if (testMessageSignal(); as testMessage) {
              <p class="dbx-hint dbx-small">{{ testMessage }}</p>
            }
          }
          @case ('unsupported') {
            <p class="dbx-hint dbx-small">This browser doesn't support push notifications.</p>
          }
          @case ('disabled') {
            <p class="dbx-hint dbx-small">Push notifications aren't set up for this build yet.</p>
          }
          @default {
            <dbx-firebase-push-notification-enable-button [placement]="placement()" [optInTemplateTypes]="optInTemplateTypes()" [text]="enableText()"></dbx-firebase-push-notification-enable-button>
          }
        }
      </div>
    }
  `,
  imports: [DbxButtonComponent, DbxButtonSpacerDirective, DbxFirebasePushNotificationEnableButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationDeviceStatusComponent {
  readonly deviceService = inject(DbxFirebasePushDeviceService, { optional: true });

  readonly placement = input<Maybe<DbxFirebasePushPlacement>>('device-status');
  readonly optInTemplateTypes = input<Maybe<readonly NotificationTemplateType[]>>();
  readonly enableText = input<Maybe<string>>('Turn on for this browser');

  readonly stateSignal = computed(() => this.deviceService?.stateSignal());
  readonly testWorkingSignal = signal(false);
  readonly testMessageSignal = signal<Maybe<string>>(undefined);

  sendTest(): void {
    this.testWorkingSignal.set(true);
    this.testMessageSignal.set(undefined);
    (this.deviceService as DbxFirebasePushDeviceService)
      .sendTest()
      .then(() => this.testMessageSignal.set('Test sent. It should arrive in a few seconds.'))
      .catch((e: unknown) => this.testMessageSignal.set((e as Maybe<Error>)?.message ?? 'The test could not be sent.'))
      .finally(() => this.testWorkingSignal.set(false));
  }

  disable(): void {
    this.deviceService?.disable(this.placement()).catch(() => undefined);
  }
}
