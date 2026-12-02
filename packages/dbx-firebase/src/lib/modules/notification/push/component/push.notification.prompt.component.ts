import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { DbxButtonComponent, DbxButtonSpacerDirective } from '@dereekb/dbx-web';
import { type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { DBX_FIREBASE_PUSH_PROMPT_ACCEPTED_ANALYTICS_EVENT, DBX_FIREBASE_PUSH_PROMPT_DISMISSED_ANALYTICS_EVENT, DBX_FIREBASE_PUSH_PROMPT_SHOWN_ANALYTICS_EVENT, type DbxFirebasePushPlacement } from '../push.analytics';
import { DbxFirebasePushNotificationsConfig } from '../push.config';
import { DbxFirebasePushDeviceService } from '../push.device.service';
import { dbxFirebasePushPromptVisibility } from '../push.prompt';
import { DBX_FIREBASE_PUSH_INSTALL_REQUIRED_MESSAGE } from './push.notification.enable.button.component';

/**
 * What the prompt remembers per user and placement.
 */
export interface DbxFirebasePushPromptMemory {
  readonly dismissals: number;
  readonly lastDismissedAt?: Maybe<string>;
}

/**
 * Storage key prefix of the {@link DbxFirebasePushPromptMemory}.
 */
export const DBX_FIREBASE_PUSH_PROMPT_MEMORY_STORAGE_KEY = 'prompt';

/**
 * A soft ask to turn on push notifications, with Enable and Not now.
 *
 * Shown only while signed in and push is not yet on for this browser. Backs off after each dismissal (14 days, then 60 days, then never), keyed by user and placement.
 */
@Component({
  selector: 'dbx-firebase-push-notification-prompt',
  template: `
    @if (showSignal()) {
      <div class="dbx-firebase-push-notification-prompt dbx-pb2">
        <div class="dbx-text-title-small">{{ title() ?? 'Turn on notifications?' }}</div>
        @if (installRequiredSignal()) {
          <p class="dbx-hint dbx-small">{{ installRequiredMessage }}</p>
          <dbx-button text="Not now" (buttonClick)="dismiss()"></dbx-button>
        } @else {
          <p class="dbx-hint dbx-small">{{ message() ?? 'Get a notification on this device when something needs your attention.' }}</p>
          <dbx-button [raised]="true" color="primary" icon="notifications_active" text="Enable" [working]="workingSignal()" (buttonClick)="enable()"></dbx-button>
          <dbx-button-spacer></dbx-button-spacer>
          <dbx-button text="Not now" (buttonClick)="dismiss()"></dbx-button>
        }
      </div>
    }
  `,
  imports: [DbxButtonComponent, DbxButtonSpacerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationPromptComponent {
  readonly deviceService = inject(DbxFirebasePushDeviceService, { optional: true });
  readonly config = inject(DbxFirebasePushNotificationsConfig, { optional: true });
  readonly installRequiredMessage = DBX_FIREBASE_PUSH_INSTALL_REQUIRED_MESSAGE;

  readonly placement = input<DbxFirebasePushPlacement>('default');
  readonly optInTemplateTypes = input<Maybe<readonly NotificationTemplateType[]>>();
  readonly title = input<Maybe<string>>();
  readonly message = input<Maybe<string>>();

  private readonly _memory = signal<Maybe<DbxFirebasePushPromptMemory>>(undefined);
  private readonly _loaded = signal(false);
  private _shownSent = false;

  readonly stateSignal = computed(() => this.deviceService?.stateSignal());
  readonly installRequiredSignal = computed(() => this.stateSignal()?.type === 'installRequired');
  readonly workingSignal = computed(() => this.stateSignal()?.working ?? false);

  readonly showSignal = computed(() => {
    const _loaded = this._loaded();
    const state = this.stateSignal();
    const memory = this._memory();
    let show = false;

    if (state?.uid && _loaded && (state.type === 'default' || state.type === 'grantedNotRegistered' || state.type === 'installRequired')) {
      show = dbxFirebasePushPromptVisibility({
        dismissals: memory?.dismissals ?? 0,
        lastDismissedAt: memory?.lastDismissedAt ? new Date(memory.lastDismissedAt) : undefined,
        now: new Date(),
        backoffDays: this.config?.prompt?.backoffDays,
        maxDismissals: this.config?.prompt?.maxDismissals
      }).show;
    }

    return show;
  });

  constructor() {
    effect(() => {
      const uid = this.stateSignal()?.uid;
      const key = this._memoryKey();
      this._loaded.set(false);

      if (uid && this.deviceService) {
        void this.deviceService.readUserValue<DbxFirebasePushPromptMemory>(key).then((memory) => {
          this._memory.set(memory);
          this._loaded.set(true);
        });
      }
    });

    effect(() => {
      if (this.showSignal() && !this._shownSent) {
        this._shownSent = true;
        this.deviceService?.sendAnalyticsEvent(DBX_FIREBASE_PUSH_PROMPT_SHOWN_ANALYTICS_EVENT, this.placement());
      }
    });
  }

  enable(): void {
    const deviceService = this.deviceService as DbxFirebasePushDeviceService;
    // requested before anything is awaited, to keep the user gesture
    const permission = deviceService.requestPermission();
    deviceService.sendAnalyticsEvent(DBX_FIREBASE_PUSH_PROMPT_ACCEPTED_ANALYTICS_EVENT, this.placement());
    deviceService.enable({ placement: this.placement(), optInTemplateTypes: this.optInTemplateTypes(), permission }).catch(() => undefined);
  }

  dismiss(): void {
    const memory: DbxFirebasePushPromptMemory = { dismissals: (this._memory()?.dismissals ?? 0) + 1, lastDismissedAt: new Date().toISOString() };
    this._memory.set(memory);
    this.deviceService?.sendAnalyticsEvent(DBX_FIREBASE_PUSH_PROMPT_DISMISSED_ANALYTICS_EVENT, this.placement());
    void this.deviceService?.writeUserValue(this._memoryKey(), memory);
  }

  private _memoryKey(): string {
    return `${DBX_FIREBASE_PUSH_PROMPT_MEMORY_STORAGE_KEY}_${this.placement()}`;
  }
}
