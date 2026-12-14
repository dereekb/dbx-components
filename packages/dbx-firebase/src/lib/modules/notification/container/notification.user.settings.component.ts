import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { DbxActionButtonDirective, DbxActionDirective, DbxActionEnforceModifiedDirective, DbxActionHandlerDirective, DbxActionValueDirective, DbxActionValueStreamDirective } from '@dereekb/dbx-core';
import { DbxActionSnackbarErrorDirective, DbxActionTransitionSafetyDirective, DbxButtonComponent, DbxButtonSpacerDirective, DbxContentPitDirective, DbxListTitleGroupDirective, DbxLoadingComponent } from '@dereekb/dbx-web';
import { filterMaybe, type IsModifiedFunction, type WorkUsingContext } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { first, of, switchMap } from 'rxjs';
import { DbxFirebaseNotificationSettingsListDelegate, dbxFirebaseNotificationSettingsListGroupDelegate } from '../component/notification.settings.list';
import { DbxFirebaseNotificationSettingsListComponent } from '../component/notification.settings.list.component';
import { DbxFirebaseNotificationSettingsListGroupHeaderComponent } from '../component/notification.settings.list.group.component';
import { type DbxFirebaseNotificationBoxSettingsMode, type DbxFirebaseNotificationUserSettingsUpdateParams } from '../service/notification.settings';
import { type DbxFirebaseNotificationHealthCheckRunCheckPlacement } from '../service/healthcheck.presentation';
import { NotificationUserDocumentStore } from '../store/notificationuser.document.store';
import { DbxFirebaseNotificationUserSettingsStore, type DbxFirebaseNotificationUserSettingsStoreConfig, DbxFirebaseNotificationUserSettingsStoreListDelegate } from '../store/notificationuser.settings.store';
import { DbxFirebaseNotificationHealthCheckDialogButtonComponent } from './healthcheck.dialog.button.component';
import { DbxFirebaseNotificationUserSettingsDeliveryComponent } from './notification.user.settings.delivery.component';

/**
 * Config for {@link DbxFirebaseNotificationUserSettingsComponent}. Merged over the app's `DbxFirebaseNotificationUserSettingsConfig`.
 */
export interface DbxFirebaseNotificationUserSettingsComponentConfig extends DbxFirebaseNotificationUserSettingsStoreConfig {
  /**
   * Whether to show the account-wide delivery settings: the delivery method switches and the text message phone number. True by default.
   *
   * They are not shown while there are none, such as when texts are hidden with `hiddenDeliveryMethods`.
   */
  readonly showDeliveryMethodSettings?: Maybe<boolean>;
  /**
   * Whether to offer to set up notifications when the NotificationUser does not exist yet. True by default.
   */
  readonly allowCreate?: Maybe<boolean>;
  /**
   * Whether to show a button that opens the delivery health check. False by default.
   */
  readonly showDeliveryCheckButton?: Maybe<boolean>;
  /**
   * Where the delivery check dialog places its "Run Check" button. Defaults to the header.
   */
  readonly deliveryCheckRunCheckPlacement?: Maybe<DbxFirebaseNotificationHealthCheckRunCheckPlacement>;
}

/**
 * Notification settings for the NotificationUser of the ancestor `NotificationUserDocumentStore`, such as the one provided by
 * `dbxFirebaseNotificationUserDocument`.
 *
 * Shows a grouped list with a button per notification type and delivery method, and the account-wide delivery settings. Changes are pending
 * until Save, which sends them in one `updateNotificationUser()` call. Offers to set up notifications when the NotificationUser does not exist yet.
 *
 * Set `listLayout` and `cellMode` in the config, or app-wide through the `userSettings` of `provideDbxFirebaseNotifications()`, to choose how
 * the list looks. `listLayout` is `grid` (an icon button per delivery method column, the default) or `chips` (an even grid of labelled buttons
 * under each notification, each showing the method and its state); both draw each group as an outlined card. `cellMode` is `tristate` (each
 * button switches between Default, On and Off, the default) or `onOff` (each button shows whether the notification is on and saves an explicit
 * On or Off). See
 * `DbxFirebaseNotificationSettingsListLayout` and `DbxFirebaseNotificationSettingsCellMode`.
 *
 * Set `notificationBox` in the config to show the settings for one NotificationBox: a switch that turns all of the box's notifications on or
 * off, and the settings for the box's template types. With the default `global` {@link DbxFirebaseNotificationBoxSettingsMode}, those are the
 * user's global settings, which apply to every box of that kind. In `perBox` mode they are the box's own settings, and the component can be
 * wrapped in `dbx-firebase-notification-box-context-toggle` to let the user switch between the box's settings and their global settings.
 *
 * @example
 * ```html
 * <div dbxFirebaseNotificationUserDocument dbxRouteModelIdFromAuthUserId>
 *   <dbx-firebase-notification-user-settings></dbx-firebase-notification-user-settings>
 * </div>
 * ```
 *
 * @example
 * ```html
 * <dbx-firebase-notification-user-settings [config]="{ notificationBox: { modelKey: guestbookKey, modelName: 'guestbook' } }"></dbx-firebase-notification-user-settings>
 * ```
 *
 * @example
 * ```html
 * <dbx-firebase-notification-user-settings [config]="{ listLayout: 'chips', cellMode: 'onOff' }"></dbx-firebase-notification-user-settings>
 * ```
 *
 * @example
 * ```html
 * <!-- fill in the phone number for texts with the profile's phone number while none is saved -->
 * <dbx-firebase-notification-user-settings [config]="{ prefillTextPhoneNumber: true, textPhoneNumberPrefill: profilePhoneNumber$ }"></dbx-firebase-notification-user-settings>
 * ```
 *
 * The page's wording can be changed with the copy fields of `DbxFirebaseNotificationUserSettingsConfig`: `textMessagesHeader`,
 * `textPhoneNumberLabel`, `textPhoneNumberSaveText`, `settingsHint`, `noUnsavedChangesStatus`, `unsavedChangesStatus`,
 * `deliveryCheckButtonText` and `deliveryCheckDescription`. Every field keeps today's wording when unset; the header, the save bar status
 * and the delivery check description are only shown when turned on. Pass true to use the dbx-firebase default wording.
 *
 * @example
 * ```html
 * <!-- a "Text messages" header, "Mobile number" / "Save number", no settings hint, a save bar status and the delivery check text -->
 * <dbx-firebase-notification-user-settings
 *   [config]="{ showDeliveryCheckButton: true, textMessagesHeader: true, textPhoneNumberLabel: 'Mobile number', textPhoneNumberSaveText: 'Save number', settingsHint: false, noUnsavedChangesStatus: true, deliveryCheckDescription: true }"
 * ></dbx-firebase-notification-user-settings>
 * ```
 */
@Component({
  selector: 'dbx-firebase-notification-user-settings',
  template: `
    @switch (pageStateSignal()) {
      @case ('loading') {
        <dbx-loading [loading]="true" [linear]="true"></dbx-loading>
      }
      @case ('missing') {
        <dbx-content-pit>
          <p class="dbx-hint">Notifications have not been set up for this account yet.</p>
          @if (allowCreateSignal()) {
            <div dbxAction dbxActionValue dbxActionSnackbarError [dbxActionHandler]="handleCreateNotificationUser">
              <dbx-button dbxActionButton [raised]="true" color="primary" icon="notifications" text="Set Up Notifications"></dbx-button>
            </div>
          }
        </dbx-content-pit>
      }
      @case ('notRecipient') {
        <dbx-content-pit>
          <p class="dbx-hint">{{ textsSignal()?.notRecipientMessage }}</p>
        </dbx-content-pit>
      }
      @case ('ready') {
        @if (hasNotificationBoxTargetSignal()) {
          <div class="dbx-pt2 dbx-pb2 dbx-firebase-notification-user-settings-box-switch">
            @if (boxSwitchSignal(); as boxSwitch) {
              <mat-slide-toggle [checked]="boxSwitch.enabled" [disabled]="disabledSignal() || boxSwitch.locked" (change)="store.setNotificationBoxEnabled($event.checked)">{{ textsSignal()?.boxSwitchLabel }}</mat-slide-toggle>
              @if (boxSwitch.locked) {
                <div class="dbx-hint dbx-small dbx-pt2">{{ textsSignal()?.inactiveRecipientMessage }}</div>
              } @else if (!boxSwitch.enabled) {
                <div class="dbx-hint dbx-small dbx-pt2">{{ textsSignal()?.boxSwitchOffHint }}</div>
              }
            } @else {
              <p class="dbx-hint no-margin">{{ textsSignal()?.notRecipientMessage }}</p>
            }
          </div>
        }
        @if (showDeliveryMethodSettingsSignal() && hasDeliveryMethodSettingsSignal()) {
          <dbx-firebase-notification-user-settings-delivery></dbx-firebase-notification-user-settings-delivery>
        }
        <dbx-firebase-notification-settings-list [state]="store.listState$" [dbxListTitleGroup]="groupDelegate"></dbx-firebase-notification-settings-list>
        @if (hintSignal(); as hint) {
          <p class="dbx-hint dbx-small">{{ hint }}</p>
        }
        @if (forcedHintSignal()) {
          <p class="dbx-hint dbx-small">{{ forcedHintSignal() }}</p>
        }
        @if (deliveryCheckRowDescriptionSignal(); as deliveryCheckDescription) {
          <!-- with a description, the check gets its own row above the save bar; the description wraps beside the button on narrow screens. The check counts each delivery method over the rows this view shows -->
          <div class="dbx-flex-bar dbx-firebase-notification-user-settings-delivery-check">
            <dbx-firebase-notification-healthcheck-dialog-button [text]="deliveryCheckButtonTextSignal()" [templateTypes]="deliveryCheckTemplateTypesSignal()" [runCheckPlacement]="deliveryCheckRunCheckPlacementSignal()"></dbx-firebase-notification-healthcheck-dialog-button>
            <dbx-button-spacer></dbx-button-spacer>
            <span class="dbx-hint dbx-small dbx-firebase-notification-user-settings-delivery-check-description">{{ deliveryCheckDescription }}</span>
          </div>
        }
        <div class="dbx-flex-bar dbx-firebase-notification-user-settings-save-bar" dbxAction [dbxActionValueStream]="updateParams$" [dbxActionValueStreamIsModifiedValue]="isUpdateParamsModified" dbxActionEnforceModified dbxActionTransitionSafety="dialog" dbxActionSnackbarError [dbxActionHandler]="handleSave">
          @if (showDeliveryCheckButtonSignal() && !deliveryCheckRowDescriptionSignal()) {
            <!-- the check counts each delivery method over the rows this view shows -->
            <dbx-firebase-notification-healthcheck-dialog-button [text]="deliveryCheckButtonTextSignal()" [templateTypes]="deliveryCheckTemplateTypesSignal()" [runCheckPlacement]="deliveryCheckRunCheckPlacementSignal()"></dbx-firebase-notification-healthcheck-dialog-button>
          }
          @if (saveStatusSignal(); as saveStatus) {
            <span class="dbx-hint dbx-firebase-notification-user-settings-save-status" role="status">{{ saveStatus }}</span>
          }
          <span class="dbx-spacer"></span>
          <dbx-button text="Discard" [disabled]="!isModifiedSignal()" (buttonClick)="store.reset()"></dbx-button>
          <dbx-button-spacer></dbx-button-spacer>
          <dbx-button dbxActionButton [raised]="true" color="primary" text="Save"></dbx-button>
        </div>
        @if (enablesTextSignal()) {
          <p class="dbx-hint dbx-small">Saving turns on text messages. {{ textMessageDisclosureSignal() }}</p>
        }
      }
    }
  `,
  host: {
    class: 'd-block dbx-firebase-notification-user-settings'
  },
  imports: [
    MatSlideToggle,
    DbxActionDirective,
    DbxActionValueDirective,
    DbxActionValueStreamDirective,
    DbxActionEnforceModifiedDirective,
    DbxActionHandlerDirective,
    DbxActionButtonDirective,
    DbxActionSnackbarErrorDirective,
    DbxActionTransitionSafetyDirective,
    DbxButtonComponent,
    DbxButtonSpacerDirective,
    DbxContentPitDirective,
    DbxListTitleGroupDirective,
    DbxLoadingComponent,
    DbxFirebaseNotificationSettingsListComponent,
    DbxFirebaseNotificationUserSettingsDeliveryComponent,
    DbxFirebaseNotificationHealthCheckDialogButtonComponent
  ],
  providers: [DbxFirebaseNotificationUserSettingsStore, { provide: DbxFirebaseNotificationSettingsListDelegate, useClass: DbxFirebaseNotificationUserSettingsStoreListDelegate }]
})
export class DbxFirebaseNotificationUserSettingsComponent {
  readonly store = inject(DbxFirebaseNotificationUserSettingsStore);
  readonly notificationUserDocumentStore = inject(NotificationUserDocumentStore);

  readonly config = input<Maybe<DbxFirebaseNotificationUserSettingsComponentConfig>>();

  readonly groupDelegate = dbxFirebaseNotificationSettingsListGroupDelegate(DbxFirebaseNotificationSettingsListGroupHeaderComponent);

  readonly showDeliveryMethodSettingsSignal = computed(() => this.config()?.showDeliveryMethodSettings !== false);
  readonly allowCreateSignal = computed(() => this.config()?.allowCreate !== false);
  readonly showDeliveryCheckButtonSignal = computed(() => this.config()?.showDeliveryCheckButton === true);
  readonly deliveryCheckRunCheckPlacementSignal = computed(() => this.config()?.deliveryCheckRunCheckPlacement);
  readonly deliveryCheckTemplateTypesSignal = toSignal(this.store.deliveryCheckTemplateTypes$);
  readonly deliveryCheckButtonTextSignal = toSignal(this.store.deliveryCheckButtonText$);
  readonly deliveryCheckDescriptionSignal = toSignal(this.store.deliveryCheckDescription$);

  /**
   * The text beside the delivery check button while the button is shown, which moves the button to its own row above the save bar.
   */
  readonly deliveryCheckRowDescriptionSignal = computed(() => {
    const deliveryCheckDescription = this.deliveryCheckDescriptionSignal();
    return this.showDeliveryCheckButtonSignal() ? deliveryCheckDescription : undefined;
  });
  readonly saveStatusSignal = toSignal(this.store.saveStatus$);

  readonly pageStateSignal = toSignal(this.store.pageState$, { initialValue: 'loading' });
  readonly isModifiedSignal = toSignal(this.store.isModified$, { initialValue: false });
  readonly enablesTextSignal = toSignal(this.store.enablesText$, { initialValue: false });
  readonly textMessageDisclosureSignal = toSignal(this.store.textMessageDisclosure$);
  readonly textsSignal = toSignal(this.store.texts$);
  readonly hintSignal = toSignal(this.store.hint$);
  readonly forcedHintSignal = toSignal(this.store.forcedHint$);
  readonly hasNotificationBoxTargetSignal = toSignal(this.store.hasNotificationBoxTarget$, { initialValue: false });
  readonly boxSwitchSignal = toSignal(this.store.boxSwitch$);
  readonly disabledSignal = toSignal(this.store.disabled$, { initialValue: true });
  readonly hasDeliveryMethodSettingsSignal = toSignal(this.store.hasDeliveryMethodSettings$, { initialValue: false });

  readonly updateParams$ = this.store.updateParams$;
  readonly isUpdateParamsModified: IsModifiedFunction<Maybe<DbxFirebaseNotificationUserSettingsUpdateParams>> = (params) => of(params != null);

  // the store drops the saved changes once their snapshot arrives
  readonly handleSave: WorkUsingContext<Maybe<DbxFirebaseNotificationUserSettingsUpdateParams>> = (params, context) => {
    if (params) {
      context.startWorkingWithLoadingStateObservable(this.notificationUserDocumentStore.updateNotificationUser(params));
    } else {
      context.reject();
    }
  };

  // the NotificationUser's id is the user's uid
  readonly handleCreateNotificationUser: WorkUsingContext = (_, context) => {
    const createNotificationUser = this.notificationUserDocumentStore.currentId$.pipe(
      filterMaybe(),
      first(),
      switchMap((uid) => this.notificationUserDocumentStore.createNotificationUser({ uid }))
    );

    context.startWorkingWithLoadingStateObservable(createNotificationUser);
  };

  constructor() {
    this.store.setConfig(toObservable(this.config));
  }
}
