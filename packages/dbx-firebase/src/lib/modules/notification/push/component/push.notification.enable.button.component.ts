import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DbxActionButtonDirective, DbxActionDirective, DbxActionHandlerDirective, DbxActionValueDirective } from '@dereekb/dbx-core';
import { DbxActionSnackbarErrorDirective, DbxButtonComponent } from '@dereekb/dbx-web';
import { type NotificationTemplateType } from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { type DbxFirebasePushPlacement } from '../push.analytics';
import { dbxFirebasePushReadableError } from '../push.device';
import { DbxFirebasePushDeviceService } from '../push.device.service';

/**
 * Steps shown when iOS needs the app on the Home Screen before it can receive push.
 */
export const DBX_FIREBASE_PUSH_INSTALL_REQUIRED_MESSAGE = 'To get push notifications on iPhone or iPad, tap Share, then Add to Home Screen, then open the app from your Home Screen (iOS 16.4 or later).';

/**
 * Turns on push notifications for this browser. Once registered it doubles as a Reconfigure button.
 *
 * Runs as its own action, so only the clicked button shows as working and a failure shows in a snackbar rather than under every
 * enable button on the page. Permission is requested synchronously from the click (the action handler runs in the click's call stack),
 * so Safari keeps the user gesture. Renders nothing when push is not configured.
 */
@Component({
  selector: 'dbx-firebase-push-notification-enable-button',
  template: `
    @if (stateSignal(); as state) {
      @switch (state.type) {
        @case ('disabled') {}
        @case ('unsupported') {}
        @case ('installRequired') {
          <p class="dbx-hint dbx-small">{{ installRequiredMessage }}</p>
        }
        @case ('denied') {
          <p class="dbx-hint dbx-small">Notifications are blocked for this site. Allow them in your browser's site settings, then reload the page.</p>
        }
        @default {
          <div dbxAction dbxActionValue dbxActionSnackbarError [dbxActionHandler]="handleEnable">
            <dbx-button dbxActionButton [raised]="!isRegisteredSignal()" [stroked]="isRegisteredSignal()" color="primary" [icon]="isRegisteredSignal() ? 'sync' : 'notifications_active'" [text]="buttonTextSignal()"></dbx-button>
          </div>
        }
      }
    }
  `,
  imports: [DbxActionDirective, DbxActionValueDirective, DbxActionHandlerDirective, DbxActionButtonDirective, DbxActionSnackbarErrorDirective, DbxButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationEnableButtonComponent {
  readonly deviceService = inject(DbxFirebasePushDeviceService, { optional: true });
  readonly installRequiredMessage = DBX_FIREBASE_PUSH_INSTALL_REQUIRED_MESSAGE;

  readonly placement = input<Maybe<DbxFirebasePushPlacement>>();
  readonly optInTemplateTypes = input<Maybe<readonly NotificationTemplateType[]>>();
  readonly text = input<Maybe<string>>();
  readonly reconfigureText = input<Maybe<string>>();

  readonly stateSignal = computed(() => this.deviceService?.stateSignal());
  readonly isRegisteredSignal = computed(() => this.stateSignal()?.type === 'registered');
  readonly buttonTextSignal = computed(() => {
    const reconfigureText = this.reconfigureText();
    const text = this.text();
    return this.isRegisteredSignal() ? (reconfigureText ?? 'Reconfigure push notifications') : (text ?? 'Turn on push notifications');
  });

  readonly handleEnable: WorkUsingContext = (_, context) => {
    const deviceService = this.deviceService as DbxFirebasePushDeviceService;
    // requested before anything is awaited, to keep the user gesture
    const permission = deviceService.requestPermission();
    const input = { placement: this.placement(), optInTemplateTypes: this.optInTemplateTypes(), permission };
    const result = this.isRegisteredSignal() ? deviceService.reconfigure(input) : deviceService.enable(input);

    context.startWorkingWithPromise(
      result.catch((e: unknown) => {
        throw dbxFirebasePushReadableError(e);
      })
    );
  };
}
