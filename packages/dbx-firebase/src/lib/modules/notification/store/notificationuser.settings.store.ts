import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ComponentStore } from '@ngrx/component-store';
import {
  isNotificationDeliveryMethodDisabled,
  isNotificationUserTextPhoneNumberStopped,
  type NotificationBoxId,
  NotificationBoxRecipientFlag,
  type NotificationBoxRecipientTemplateConfigRecord,
  NotificationDeliveryMethod,
  type NotificationDeliveryMethodMap,
  type NotificationTemplateType,
  type NotificationUser,
  type NotificationUserDefaultNotificationBoxRecipientConfig,
  type NotificationUserNotificationBoxRecipientConfig,
  readNotificationDeliveryMethodFlag,
  toCanonicalNotificationDeliveryMethods,
  type UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams
} from '@dereekb/firebase';
import { filterMaybe, isLoadingStateLoading, type ListLoadingState, maybeValueFromObservableOrValue, type MaybeObservableOrValue, successResult } from '@dereekb/rxjs';
import { type E164PhoneNumber, isE164PhoneNumber, type Maybe, mergeObjects } from '@dereekb/util';
import { combineLatest, distinctUntilChanged, finalize, first, map, type Observable, of, shareReplay, skip, switchMap, tap } from 'rxjs';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import {
  DbxFirebaseNotificationSettingsListDelegate,
  type DbxFirebaseNotificationSettingsListItemValue,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT,
  type DbxFirebaseNotificationSettingsCellMode,
  type DbxFirebaseNotificationSettingsListLayout
} from '../component/notification.settings.list';
import {
  DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_MODE,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_HINT,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS_WITH_PUSH,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_DELIVERY_METHOD_COLUMNS_WITH_PUSH,
  dbxFirebaseNotificationUserPushOptInTemplateTypes,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_STOPPED_MESSAGE,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGES_HEADER,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_SAVE_TEXT,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_NO_UNSAVED_CHANGES_STATUS,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_UNSAVED_CHANGES_STATUS,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION,
  dbxFirebaseNotificationUserSettingsOptionalText,
  type DbxFirebaseNotificationBoxSettingsMode,
  type DbxFirebaseNotificationSettingsCellEdits,
  dbxFirebaseNotificationSettingsCellStates,
  dbxFirebaseNotificationSettingsDeliveryMethods,
  dbxFirebaseNotificationSettingsListItemValues,
  DbxFirebaseNotificationUserSettingsConfig,
  type DbxFirebaseNotificationUserSettingsNotificationBoxConfig,
  type DbxFirebaseNotificationUserSettingsNotificationBoxEnabledChange,
  dbxFirebaseNotificationUserSettingsNotificationBoxTarget,
  type DbxFirebaseNotificationUserSettingsNotificationBoxTarget,
  dbxFirebaseNotificationUserSettingsTexts,
  dbxFirebaseNotificationUserSettingsUpdateParams,
  dbxFirebaseNotificationUserTextPhoneNumberUpdateParams
} from '../service/notification.settings';
import { DbxFirebasePushDeviceService } from '../push/push.device.service';
import { DbxFirebaseNotificationTemplateService } from '../service/notification.template.service';
import { DbxFirebaseNotificationBoxContext } from './notification.box.context';
import { NotificationUserDocumentStore } from './notificationuser.document.store';

/**
 * Configuration for a {@link DbxFirebaseNotificationUserSettingsStore}. Merged over the app's {@link DbxFirebaseNotificationUserSettingsConfig}.
 */
export interface DbxFirebaseNotificationUserSettingsStoreConfig extends DbxFirebaseNotificationUserSettingsConfig {
  /**
   * Account phone number, suggested as the placeholder of the phone number for texts. With `prefillTextPhoneNumber` and no
   * {@link textPhoneNumberPrefill}, it is also the number filled in while none is saved. Texts are opt-in, so it is never used
   * to send texts until the user saves it as their phone number for texts.
   *
   * Defaults to the signed-in user's phone number, but only when the NotificationUser being edited is theirs.
   */
  readonly authPhoneNumber?: Maybe<E164PhoneNumber>;
  /**
   * Phone number to fill in the phone number for texts with, such as the phone number on the user's profile. Only used while
   * `prefillTextPhoneNumber` is on and no phone number for texts is saved.
   *
   * Falls back to {@link authPhoneNumber} and the signed-in user's phone number while unset or null, and when it is not an E.164
   * phone number without an extension.
   *
   * An Observable should emit once the number is known, and should be a stable field rather than one built inside a computed
   * config. The field takes only the first number available while the user hasn't typed, and a later change doesn't replace it.
   * Like the account phone number fallback, it is meant for the user's own settings, so pass the number of the user being edited.
   */
  readonly textPhoneNumberPrefill?: MaybeObservableOrValue<E164PhoneNumber>;
  /**
   * The NotificationBox to edit the user's settings for. When set, only the template types of the box's model are shown, and a switch turns all
   * of the box's notifications on or off for the user. What the cells edit depends on the {@link DbxFirebaseNotificationBoxSettingsMode}:
   * - `global` — the cells edit the user's global settings (`gc`) for those types, which apply to every box of that kind.
   * - `perBox` — the cells read from and save to the user's `bc` entry for the box, and a cell `gc` sets shows as overridden.
   *
   * An ancestor {@link DbxFirebaseNotificationBoxContext} takes precedence.
   */
  readonly notificationBox?: Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxConfig>;
}

/**
 * State of the settings page.
 *
 * - `loading` — the NotificationUser is loading
 * - `missing` — the NotificationUser does not exist yet
 * - `notRecipient` — the targeted NotificationBox does not send to the user: they have no `bc` entry for it, they removed themselves (`rm`), or they have no NotificationUser
 * - `ready` — the NotificationUser is loaded
 */
export type DbxFirebaseNotificationUserSettingsPageState = 'loading' | 'missing' | 'notRecipient' | 'ready';

/**
 * An account-wide on/off switch for a delivery method.
 */
export interface DbxFirebaseNotificationUserSettingsDeliveryMethodSwitch {
  readonly method: NotificationDeliveryMethod;
  /**
   * Whether the method is on, including pending changes.
   */
  readonly enabled: boolean;
  /**
   * Whether the switch has a pending change.
   */
  readonly modified: boolean;
  /**
   * Whether the switch was turned on but waits for a phone number to be saved before the method is turned on. Only true for texts.
   */
  readonly awaitingPhoneNumber: boolean;
  /**
   * Whether the switch was turned on but waits for a push device to be registered before the method is turned on. Only true for push.
   */
  readonly awaitingPushDevice: boolean;
  /**
   * Whether the switch can't be changed, because the texting number replied STOP. Only a START from that number, or saving a different
   * number, turns texts back on. Only set for texts.
   */
  readonly locked: boolean;
}

/**
 * The switch that turns all of a NotificationBox's notifications on or off for the user.
 *
 * Turning it off opts the user out of the box (`bc[].f`), which stops every notification from it, whatever the global settings say.
 */
export interface DbxFirebaseNotificationUserSettingsBoxSwitch {
  /**
   * Whether the user gets the box's notifications, including the pending change.
   */
  readonly enabled: boolean;
  /**
   * Whether the switch has a pending change.
   */
  readonly modified: boolean;
  /**
   * Whether the box turned the user's notifications off (they are excluded, or the box disabled them), so the switch can't turn them on.
   */
  readonly locked: boolean;
}

/**
 * Input for {@link DbxFirebaseNotificationUserSettingsStore.setCellValue}.
 */
export interface DbxFirebaseNotificationUserSettingsCellValue {
  /**
   * The template type of the cell's row.
   */
  readonly type: NotificationTemplateType;
  /**
   * The delivery method of the cell's column.
   */
  readonly method: NotificationDeliveryMethod;
  /**
   * The new value. Null clears the cell back to its default.
   */
  readonly value: Maybe<boolean>;
}

/**
 * Input for {@link DbxFirebaseNotificationUserSettingsStore.setMethodEnabled}.
 */
export interface DbxFirebaseNotificationUserSettingsMethodEnabled {
  readonly method: NotificationDeliveryMethod;
  /**
   * Whether the method is on account-wide.
   */
  readonly enabled: boolean;
}

/**
 * State of a {@link DbxFirebaseNotificationUserSettingsStore}.
 */
export interface DbxFirebaseNotificationUserSettingsStoreState {
  /**
   * Config merged over the app's {@link DbxFirebaseNotificationUserSettingsConfig}.
   */
  readonly config?: Maybe<DbxFirebaseNotificationUserSettingsStoreConfig>;
  /**
   * Pending cell changes. Changes the saved config already has are dropped as each snapshot arrives.
   */
  readonly cellEdits: DbxFirebaseNotificationSettingsCellEdits;
  /**
   * Pending account-wide on/off changes, keyed by delivery method. Changes the saved config already has are dropped as each
   * snapshot arrives.
   */
  readonly methodEdits: NotificationDeliveryMethodMap<boolean>;
  /**
   * Pending value of the targeted NotificationBox's switch. Dropped once the saved config has it, and cleared when the targeted box changes.
   */
  readonly boxEnabledEdit?: Maybe<boolean>;
}

const INITIAL_STATE: DbxFirebaseNotificationUserSettingsStoreState = {
  cellEdits: {},
  methodEdits: {}
};

/**
 * Store for editing the notification settings of the NotificationUser in the ancestor {@link NotificationUserDocumentStore}: their global
 * settings (`gc`), or their `bc` entry for one NotificationBox. A box is targeted when the config sets `notificationBox`, or an ancestor
 * {@link DbxFirebaseNotificationBoxContext} provides one.
 *
 * With a targeted box, {@link boxSwitch$} turns all of the box's notifications on or off, and the
 * {@link DbxFirebaseNotificationBoxSettingsMode} decides what the cells edit: `gc` in `global` mode (the default), or the box's `bc` entry in
 * `perBox` mode while the box context is on. The global settings override a box's per-type settings, so an app should keep its per-type
 * settings in one place. See {@link DbxFirebaseNotificationBoxSettingsMode}.
 *
 * Cell and switch changes are kept as pending edits, and {@link updateParams$} turns them into a single update for
 * `updateNotificationUser()`. The store never saves. Once a snapshot with the saved changes arrives, the edits it has are dropped, so a save
 * needs no cleanup. Provide a {@link DbxFirebaseNotificationUserSettingsStoreListDelegate} alongside it to drive
 * `dbx-firebase-notification-settings-list`.
 *
 * Saving the phone number for texts goes through {@link textPhoneNumberUpdateParams}, which opts the user in to texts for
 * {@link textOptInTemplateTypes$}. With `prefillTextPhoneNumber`, {@link textPhoneNumberFormStartValue$} fills in the phone number for
 * texts while none is saved, which saves nothing.
 */
@Injectable()
export class DbxFirebaseNotificationUserSettingsStore extends ComponentStore<DbxFirebaseNotificationUserSettingsStoreState> {
  readonly notificationUserDocumentStore = inject(NotificationUserDocumentStore);
  readonly notificationTemplateService = inject(DbxFirebaseNotificationTemplateService);

  private readonly _authService = inject(DbxFirebaseAuthService);
  private readonly _appConfig = inject(DbxFirebaseNotificationUserSettingsConfig, { optional: true });
  private readonly _notificationBoxContext = inject(DbxFirebaseNotificationBoxContext, { optional: true });
  private readonly _pushDeviceService = inject(DbxFirebasePushDeviceService, { optional: true });

  /**
   * Whether the app configured push, so the push column, switch and device panel are available.
   */
  readonly pushAvailable = this._pushDeviceService != null;

  constructor() {
    super(INITIAL_STATE);
    this._dropSavedEdits(this.select({ gc: this.savedGc$, c: this.savedTemplateConfigs$, textStopped: this.textPhoneNumberStopped$ }));
    this._dropSavedBoxEnabledEdit(this.savedTargetBoxConfig$);
    this._clearCellEditsOnTargetChange(this.notificationBoxId$);
    this._clearBoxEnabledEditOnTargetChange(this.select(this.notificationBoxTarget$, (target) => target?.notificationBoxId));

    if (this._notificationBoxContext) {
      this._reportLocked(this.hasCellEdits$);
    }
  }

  // MARK: Config
  /**
   * The app config merged with the config set by {@link setConfig}.
   */
  readonly config$: Observable<DbxFirebaseNotificationUserSettingsStoreConfig> = this.select((state) => state.config).pipe(
    map((config) => mergeObjects<DbxFirebaseNotificationUserSettingsStoreConfig>([this._appConfig, config])),
    shareReplay(1)
  );

  /**
   * The delivery method columns. A method none of the account-level template types lists gets no column, so the columns are the same in
   * the box view, and an app with no SMS-ready template type has no text column. See `dbxFirebaseNotificationSettingsDeliveryMethods()`.
   */
  readonly columns$ = this.select(this.config$, (config) =>
    dbxFirebaseNotificationSettingsDeliveryMethods({
      ...config,
      deliveryMethods: config.deliveryMethods ?? (this.pushAvailable ? DEFAULT_DBX_FIREBASE_NOTIFICATION_DELIVERY_METHOD_COLUMNS_WITH_PUSH : undefined),
      // without the push client, push can't be managed here
      hiddenDeliveryMethods: this.pushAvailable ? config.hiddenDeliveryMethods : [...(config.hiddenDeliveryMethods ?? []), NotificationDeliveryMethod.PUSH],
      typeInfos: this.notificationTemplateService.appNotificationTemplateTypeInfoRecordService.getAllKnownTemplateTypeInfo()
    })
  );

  /**
   * Delivery methods that get an account-wide on/off switch. Only the methods that are also columns get one, so a hidden method has no switch.
   */
  readonly switchableDeliveryMethods$ = this.select(this.config$, this.columns$, (config, columns) =>
    (config.switchableDeliveryMethods ?? (this.pushAvailable ? DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS_WITH_PUSH : DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS)).filter((method) => columns.includes(method))
  );
  readonly textMessageDisclosure$ = this.select(this.config$, (config) => config.textMessageDisclosure ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE);
  readonly textStoppedMessage$ = this.select(this.config$, (config) => config.textStoppedMessage ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_STOPPED_MESSAGE);

  // MARK: Copy
  /**
   * Header shown above the text message settings. Undefined unless the config's `textMessagesHeader` turns it on.
   */
  readonly textMessagesHeader$: Observable<Maybe<string>> = this.select(this.config$, (config) => dbxFirebaseNotificationUserSettingsOptionalText({ value: config.textMessagesHeader, defaultText: DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGES_HEADER }));

  /**
   * Label of the phone number for texts field.
   */
  readonly textPhoneNumberLabel$: Observable<string> = this.select(this.config$, (config) => config.textPhoneNumberLabel ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL);

  /**
   * Text of the button that saves the phone number for texts.
   */
  readonly textPhoneNumberSaveText$: Observable<string> = this.select(this.config$, (config) => config.textPhoneNumberSaveText ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_SAVE_TEXT);

  /**
   * Text of the button that opens the delivery check. Undefined lets the button use its own default text.
   */
  readonly deliveryCheckButtonText$: Observable<Maybe<string>> = this.select(this.config$, (config) => config.deliveryCheckButtonText);

  /**
   * Text shown beside the delivery check button. Undefined unless the config's `deliveryCheckDescription` turns it on.
   */
  readonly deliveryCheckDescription$: Observable<Maybe<string>> = this.select(this.config$, (config) => dbxFirebaseNotificationUserSettingsOptionalText({ value: config.deliveryCheckDescription, defaultText: DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION }));

  /**
   * Where the per-type settings live. See {@link DbxFirebaseNotificationBoxSettingsMode}.
   */
  readonly notificationBoxSettingsMode$ = this.select(this.config$, (config) => config.notificationBoxSettingsMode ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_MODE);

  /**
   * How the settings list shows each row's cells. See {@link DbxFirebaseNotificationSettingsListLayout}.
   */
  readonly listLayout$: Observable<DbxFirebaseNotificationSettingsListLayout> = this.select(this.config$, (config) => config.listLayout ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT);

  /**
   * What each settings cell offers. See {@link DbxFirebaseNotificationSettingsCellMode}.
   */
  readonly cellMode$: Observable<DbxFirebaseNotificationSettingsCellMode> = this.select(this.config$, (config) => config.cellMode ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE);

  // MARK: NotificationBox
  /**
   * Whether an ancestor {@link DbxFirebaseNotificationBoxContext} decides the targeted box and whether it is active.
   */
  readonly hasNotificationBoxContext = this._notificationBoxContext != null;

  /**
   * The targeted NotificationBox's config, from the ancestor {@link DbxFirebaseNotificationBoxContext} when it sets one, otherwise from the config.
   */
  readonly notificationBox$: Observable<Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxConfig>> = combineLatest([this.config$, this._notificationBoxContext?.notificationBox$ ?? of(undefined)]).pipe(
    map(([config, contextNotificationBox]) => contextNotificationBox ?? config.notificationBox),
    shareReplay(1)
  );

  /**
   * The targeted NotificationBox. Decides the rows, and stays set while the box context is off so the rows do not change.
   */
  readonly notificationBoxTarget$: Observable<Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxTarget>> = this.notificationBox$.pipe(
    map((notificationBox) => dbxFirebaseNotificationUserSettingsNotificationBoxTarget(notificationBox)),
    distinctUntilChanged((a, b) => a?.notificationBoxId === b?.notificationBoxId && a?.modelKey === b?.modelKey),
    shareReplay(1)
  );

  /**
   * Whether a NotificationBox is targeted.
   */
  readonly hasNotificationBoxTarget$ = this.select(this.notificationBoxTarget$, (target) => target != null);

  /**
   * The NotificationBox whose settings the cells edit. In `perBox` mode, it is the targeted box while the box context is on, or always when
   * there is no context. Undefined in `global` mode, where the cells always edit the global settings (`gc`).
   */
  readonly activeNotificationBoxTarget$ = this.select(this.notificationBoxTarget$, this.notificationBoxSettingsMode$, this._notificationBoxContext?.enabled$ ?? of(true), (target, mode, enabled) => (mode === 'perBox' && enabled ? target : undefined));

  /**
   * Id of the NotificationBox whose settings the cells edit.
   */
  readonly notificationBoxId$: Observable<Maybe<NotificationBoxId>> = this.select(this.activeNotificationBoxTarget$, (target) => target?.notificationBoxId);

  /**
   * The texts that describe the settings.
   */
  readonly texts$ = this.select(this.select({ notificationBox: this.notificationBox$, target: this.notificationBoxTarget$, mode: this.notificationBoxSettingsMode$, cellMode: this.cellMode$, listLayout: this.listLayout$ }), ({ notificationBox, target, mode, cellMode, listLayout }) =>
    dbxFirebaseNotificationUserSettingsTexts({ notificationBox: target ? notificationBox : undefined, mode, hasToggle: this.hasNotificationBoxContext, cellMode, listLayout })
  );

  /**
   * The hint shown below the settings list. Uses the global hint while a targeted box's context is off.
   *
   * The config's `settingsHint` replaces every variant (global, NotificationBox, context off) with its string, or hides the hint with false.
   */
  readonly hint$: Observable<Maybe<string>> = this.select(this.select({ config: this.config$, texts: this.texts$, target: this.notificationBoxTarget$, notificationBoxId: this.notificationBoxId$ }), ({ config, texts, target, notificationBoxId }) =>
    dbxFirebaseNotificationUserSettingsOptionalText({ value: config.settingsHint, defaultText: target != null && notificationBoxId == null ? (texts.globalHint ?? texts.hint) : texts.hint, showByDefault: true })
  );

  // MARK: Document
  /**
   * The loaded NotificationUser.
   */
  readonly notificationUser$: Observable<Maybe<NotificationUser>> = this.select(this.notificationUserDocumentStore.dataLoadingState$, (state) => state.value);

  /**
   * The user's saved config for the NotificationBox being edited (their `bc` entry), if they have one.
   */
  readonly savedBoxConfig$ = this.select(this.notificationUser$, this.notificationBoxId$, (notificationUser, notificationBoxId) => (notificationBoxId == null ? undefined : notificationUser?.bc.find((x) => x.nb === notificationBoxId)));

  /**
   * The user's saved config for the targeted NotificationBox (their `bc` entry), if they have one. Unlike {@link savedBoxConfig$}, it is set
   * in either mode and whether or not the box context is on.
   */
  readonly savedTargetBoxConfig$ = this.select(this.notificationUser$, this.notificationBoxTarget$, (notificationUser, target) => (target == null ? undefined : notificationUser?.bc.find((x) => x.nb === target.notificationBoxId)));

  /**
   * Whether a NotificationBox is targeted but does not send to the user: they have no `bc` entry for it, or they removed themselves (`rm`).
   */
  readonly isNotBoxRecipient$ = this.select(this.notificationBoxTarget$, this.savedTargetBoxConfig$, (target, entry) => target != null && (entry == null || entry.rm === true));

  /**
   * The targeted NotificationBox's on/off switch. Undefined when no box is targeted, or the user is not one of its recipients.
   */
  readonly boxSwitch$: Observable<Maybe<DbxFirebaseNotificationUserSettingsBoxSwitch>> = this.select(
    this.savedTargetBoxConfig$,
    this.select((state) => state.boxEnabledEdit),
    (entry, boxEnabledEdit) => {
      let result: Maybe<DbxFirebaseNotificationUserSettingsBoxSwitch>;

      if (entry != null && !entry.rm) {
        const locked = Boolean(entry.x) || entry.f === NotificationBoxRecipientFlag.DISABLED;
        const savedEnabled = isNotificationBoxEnabledInConfig(entry);
        const enabled = !locked && (boxEnabledEdit ?? savedEnabled);
        result = { enabled, modified: !locked && boxEnabledEdit != null && boxEnabledEdit !== savedEnabled, locked };
      }

      return result;
    }
  );

  /**
   * The pending change of the targeted NotificationBox's switch, or undefined when it has none.
   */
  readonly notificationBoxEnabledChange$: Observable<Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxEnabledChange>> = this.select(this.notificationBoxTarget$, this.boxSwitch$, (target, boxSwitch) =>
    target != null && boxSwitch?.modified ? { notificationBoxId: target.notificationBoxId, enabled: boxSwitch.enabled } : undefined
  );

  readonly pageState$ = this.select(this.notificationUserDocumentStore.hasRef$, this.notificationUserDocumentStore.dataLoadingState$, this.notificationBoxId$, (hasRef, state, notificationBoxId) => {
    let pageState: DbxFirebaseNotificationUserSettingsPageState;

    if (state.value) {
      const entry = notificationBoxId == null ? undefined : state.value.bc.find((x) => x.nb === notificationBoxId);
      pageState = notificationBoxId != null && (entry == null || entry.rm) ? 'notRecipient' : 'ready';
    } else if (!hasRef || isLoadingStateLoading(state)) {
      pageState = 'loading';
    } else {
      // creating a NotificationUser would not make the user a recipient of the box
      pageState = notificationBoxId == null ? 'missing' : 'notRecipient';
    }

    return pageState;
  });

  /**
   * The saved global config.
   */
  readonly savedGc$ = this.select(this.notificationUser$, (notificationUser) => notificationUser?.gc);

  /**
   * The saved template configs the cells edit: the box config's while a box is being edited, otherwise `gc`'s.
   */
  readonly savedTemplateConfigs$: Observable<Maybe<NotificationBoxRecipientTemplateConfigRecord>> = this.select(this.savedGc$, this.savedBoxConfig$, this.notificationBoxId$, (gc, boxConfig, notificationBoxId) => (notificationBoxId == null ? gc?.c : boxConfig?.c));

  // MARK: List
  /**
   * The list rows. Only changes with the config and the targeted box, so cell changes and switching the box context never recreate the rows.
   *
   * With a targeted box, only the template types of the box's model are shown.
   */
  readonly items$ = this.select(this.config$, this.notificationBoxTarget$, this.columns$, (config, target, deliveryMethods) => {
    const { groups, templateTypes, hiddenTemplateTypes, fallbackGroupBy, defaultGroup } = config;
    const recordService = this.notificationTemplateService.appNotificationTemplateTypeInfoRecordService;
    const typeInfos = target ? recordService.getTemplateTypesInfoForNotificationModel(target.modelKey) : recordService.getAllKnownTemplateTypeInfo();
    return dbxFirebaseNotificationSettingsListItemValues({ typeInfos, deliveryMethods, groups, templateTypes, hiddenTemplateTypes, fallbackGroupBy, defaultGroup });
  });

  /**
   * The account-level rows: every known template type the config shows, ignoring a targeted box. Honours the config's `groups`,
   * `templateTypes` and `hiddenTemplateTypes` the same way {@link items$} does.
   */
  private readonly _accountItems$: Observable<DbxFirebaseNotificationSettingsListItemValue[]> = this.select(this.config$, this.columns$, (config, deliveryMethods) => {
    const { groups, templateTypes, hiddenTemplateTypes, fallbackGroupBy, defaultGroup } = config;
    const typeInfos = this.notificationTemplateService.appNotificationTemplateTypeInfoRecordService.getAllKnownTemplateTypeInfo();
    return dbxFirebaseNotificationSettingsListItemValues({ typeInfos, deliveryMethods, groups, templateTypes, hiddenTemplateTypes, fallbackGroupBy, defaultGroup });
  });

  /**
   * The template types the delivery check counts each delivery method over: the account-level rows this settings view shows.
   *
   * Always built from every known template type, ignoring a targeted box, because the check is account-wide. Honours the
   * config's `groups`, `templateTypes` and `hiddenTemplateTypes` the same way {@link items$} does.
   */
  readonly deliveryCheckTemplateTypes$: Observable<NotificationTemplateType[]> = this.select(this._accountItems$, (items) => items.map((x) => x.type));

  /**
   * List state for `dbx-firebase-notification-settings-list`.
   */
  readonly listState$: Observable<ListLoadingState<DbxFirebaseNotificationSettingsListItemValue>> = this.select(this.items$, (items) => successResult(items));

  /**
   * The hint shown when any row has a delivery method that is always on, which the user cannot change.
   */
  readonly forcedHint$: Observable<Maybe<string>> = this.select(this.items$, (items) => (items.some((x) => x.forcedDeliveryMethods?.length) ? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_HINT : undefined));

  /**
   * The pending cell edits, without edits to forced cells, which can't be changed.
   */
  readonly configurableCellEdits$: Observable<DbxFirebaseNotificationSettingsCellEdits> = this.select(
    this.items$,
    this.select((state) => state.cellEdits),
    (items, cellEdits) => {
      let result = cellEdits;
      const forcedItems = items.filter((x) => x.forcedDeliveryMethods?.length && cellEdits[x.type] != null);

      if (forcedItems.length) {
        const edits = { ...cellEdits };

        forcedItems.forEach(({ type, forcedDeliveryMethods }) => {
          const forced = new Set(forcedDeliveryMethods);
          edits[type] = Object.fromEntries(Object.entries(edits[type]).filter(([method]) => !forced.has(method as NotificationDeliveryMethod)));
        });

        result = edits;
      }

      return result;
    }
  );

  // MARK: Texts
  /**
   * The phone number texts are sent to (`gc.t`).
   *
   * Texts are opt-in: until the user saves a phone number for texts, texts are off and the text column is disabled. The
   * account phone number, or the number {@link textPhoneNumberPrefill$} fills in, is only ever suggested, never used until saved.
   */
  readonly textPhoneNumber$ = this.select(this.savedGc$, (gc) => gc?.t);

  /**
   * Whether texts can be turned on, which needs a saved phone number for texts.
   */
  readonly canEnableText$ = this.select(this.textPhoneNumber$, (textPhoneNumber) => textPhoneNumber != null);

  /**
   * Whether the phone number for texts replied STOP (it is in `tso`). Texts are then locked off: only a START from that number, or saving a
   * different number, turns them back on.
   */
  readonly textPhoneNumberStopped$ = this.select(this.notificationUser$, (notificationUser) => isNotificationUserTextPhoneNumberStopped(notificationUser, notificationUser?.gc.t));

  /**
   * The template types saving a phone number for texts turns texts on for: the account-level rows that can be texted. These are the template
   * types the delivery check counts texts over (see {@link deliveryCheckTemplateTypes$}), so once they are on, the check reads "N of N".
   *
   * Built from the account-level rows, ignoring a targeted box, because texts are opted in to account-wide, and saved to `gc`. In `perBox`
   * mode, keep per-box template types out of the account-level rows with `groups`, `templateTypes` or `hiddenTemplateTypes`. These are the
   * SMS-ready template types (the ones that list TEXT, see `notificationTemplateTypeInfoSendsText()`). Empty while texts are hidden, or when
   * no shown type is SMS-ready. See `dbxFirebaseNotificationUserTextPhoneNumberUpdateParams()` for when a save turns them on.
   */
  readonly textOptInTemplateTypes$: Observable<NotificationTemplateType[]> = this.select(this._accountItems$, (items) => items.filter((x) => x.deliveryMethods.includes(NotificationDeliveryMethod.TEXT)).map((x) => x.type));

  /**
   * Whether the text switch was turned on without a saved phone number for texts, and waits for one to be saved.
   */
  readonly awaitingTextPhoneNumber$ = this.select(
    this.canEnableText$,
    this.select((state) => state.methodEdits),
    (canEnableText, methodEdits) => !canEnableText && methodEdits[NotificationDeliveryMethod.TEXT] === true
  );

  // MARK: Push
  /**
   * How many push devices the NotificationUser has registered.
   */
  readonly pushDeviceCount$ = this.select(this.notificationUser$, (notificationUser) => notificationUser?.pdc ?? notificationUser?.pd?.length ?? 0);

  /**
   * Whether push can be turned on, which needs at least one registered push device.
   */
  readonly canEnablePush$ = this.select(this.pushDeviceCount$, (count) => count > 0);

  /**
   * Whether the push switch was turned on without a registered device, and waits for this browser (or another device) to be registered.
   */
  readonly awaitingPushDevice$ = this.select(
    this.canEnablePush$,
    this.select((state) => state.methodEdits),
    (canEnablePush, methodEdits) => !canEnablePush && methodEdits[NotificationDeliveryMethod.PUSH] === true
  );

  /**
   * The template types turning on push for this browser opts in to: the account-level rows that can send push. Pass them through
   * `dbxFirebaseNotificationUserPushOptInTemplateTypes()` to only opt in while none sends push yet.
   */
  readonly pushOptInTemplateTypes$: Observable<NotificationTemplateType[]> = this.select(this._accountItems$, (items) => items.filter((x) => x.deliveryMethods.includes(NotificationDeliveryMethod.PUSH)).map((x) => x.type));

  /**
   * The template types the device panel's enable button opts in to. See `dbxFirebaseNotificationUserPushOptInTemplateTypes()`.
   */
  readonly pushPanelOptInTemplateTypes$: Observable<NotificationTemplateType[]> = this.select(this.savedGc$, this.pushOptInTemplateTypes$, (gc, pushOptInTemplateTypes) => dbxFirebaseNotificationUserPushOptInTemplateTypes({ gc, pushOptInTemplateTypes }));

  /**
   * When the user consented to receiving texts. Only set while texts are allowed account-wide in the saved settings, even if
   * every notification type blocks texts, and hidden while the phone number for texts is stopped.
   */
  readonly textConsentAt$ = this.select(this.savedGc$, this.textPhoneNumberStopped$, (gc, textStopped) => (gc?.t != null && !textStopped && !isNotificationDeliveryMethodDisabled(gc, NotificationDeliveryMethod.TEXT) ? gc.tcat : undefined));

  /**
   * The account phone number to suggest for texts, as the placeholder and, with `prefillTextPhoneNumber`, as the fallback number
   * to fill in. Only the signed-in user's own phone number is known, so it is only set when the NotificationUser is theirs, unless
   * the config sets `authPhoneNumber`.
   */
  readonly authPhoneNumber$ = this.select(this.config$, this.notificationUser$, this._authService.currentAuthUser$, (config, notificationUser, authUser) => {
    let authPhoneNumber = config.authPhoneNumber;

    if (authPhoneNumber == null && notificationUser != null && authUser?.uid === notificationUser.uid) {
      authPhoneNumber = authUser.phoneNumber as Maybe<E164PhoneNumber>;
    }

    return authPhoneNumber;
  });

  /**
   * Whether the phone number for texts starts filled in while none is saved. See `prefillTextPhoneNumber`.
   */
  readonly prefillTextPhoneNumber$ = this.select(this.config$, (config) => config.prefillTextPhoneNumber === true);

  // whether the phone number for texts is being filled in: prefilling is on and no phone number for texts is saved
  private readonly _prefillingTextPhoneNumber$ = this.select(this.prefillTextPhoneNumber$, this.textPhoneNumber$, (prefill, textPhoneNumber) => prefill && textPhoneNumber == null);

  // the config's textPhoneNumberPrefill when it is an E.164 phone number without an extension, otherwise the account phone number
  private readonly _textPhoneNumberPrefillSource$ = this.select(
    this.config$.pipe(
      map((config) => config.textPhoneNumberPrefill),
      distinctUntilChanged(),
      maybeValueFromObservableOrValue<E164PhoneNumber>()
    ),
    this.authPhoneNumber$,
    (configPrefill, authPhoneNumber) => (configPrefill != null && isE164PhoneNumber(configPrefill, false) ? configPrefill : authPhoneNumber)
  );

  /**
   * The number the phone number for texts is filled in with: the config's `textPhoneNumberPrefill` when it is an E.164 phone number
   * without an extension, otherwise {@link authPhoneNumber$}.
   *
   * Only set while `prefillTextPhoneNumber` is on and no phone number for texts is saved, so the app's prefill source is only
   * subscribed to while prefilling.
   */
  readonly textPhoneNumberPrefill$: Observable<Maybe<E164PhoneNumber>> = this._prefillingTextPhoneNumber$.pipe(
    switchMap((prefilling) => (prefilling ? this._textPhoneNumberPrefillSource$ : of(undefined))),
    distinctUntilChanged(),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  /**
   * The phone number the phone number for texts form starts with: the saved phone number for texts, or while prefilling,
   * {@link textPhoneNumberPrefill$}.
   *
   * While prefilling it skips an empty prefill instead of emitting it: the form's `dbxFormSource` takes only one value, so an empty
   * value first would keep a number that loads later from filling it in. It only changes with the saved phone number for texts and
   * the prefill, so saving other settings does not reset a number being typed.
   */
  readonly textPhoneNumberFormStartValue$: Observable<Maybe<E164PhoneNumber>> = this._prefillingTextPhoneNumber$.pipe(
    switchMap((prefilling) => (prefilling ? this.textPhoneNumberPrefill$.pipe(filterMaybe()) : this.textPhoneNumber$)),
    distinctUntilChanged()
  );

  /**
   * Hint shown under the phone number for texts while it is filled in with {@link textPhoneNumberPrefill$}. Defaults to
   * {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT}.
   */
  readonly textPhoneNumberPrefillHint$ = this.select(this.config$, this.textPhoneNumberPrefill$, (config, prefill) => (prefill == null ? undefined : (config.textPhoneNumberPrefillHint ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT)));

  // MARK: Delivery Methods
  /**
   * Account-wide disabled delivery methods in the saved settings.
   */
  readonly savedDisabledDeliveryMethods$ = this.select(this.savedGc$, (gc) => toCanonicalNotificationDeliveryMethods(gc?.dm));

  /**
   * Account-wide disabled delivery methods once the pending changes are saved.
   *
   * Texts are only turned on by saving a phone number for texts, so text switch changes are ignored until one is saved. They are also
   * ignored while the phone number for texts is stopped.
   */
  readonly nextDisabledDeliveryMethods$ = this.select(
    this.savedDisabledDeliveryMethods$,
    this.select((state) => state.methodEdits),
    this.canEnableText$,
    this.textPhoneNumberStopped$,
    this.canEnablePush$,
    (savedDisabled, methodEdits, canEnableText, textStopped, canEnablePush) => {
      const disabled = new Set(savedDisabled);

      (Object.entries(methodEdits) as [NotificationDeliveryMethod, boolean][]).forEach(([method, enabled]) => {
        // texts wait for a phone number, and push for a registered device
        if ((method !== NotificationDeliveryMethod.TEXT || (canEnableText && !textStopped)) && (method !== NotificationDeliveryMethod.PUSH || canEnablePush)) {
          if (enabled) {
            disabled.delete(method);
          } else {
            disabled.add(method);
          }
        }
      });

      return toCanonicalNotificationDeliveryMethods(disabled);
    }
  );

  /**
   * Account-wide disabled delivery methods as shown, including pending changes. Texts show as off until a phone number for texts is saved,
   * and while it is stopped.
   */
  readonly disabledDeliveryMethods$ = this.select(this.nextDisabledDeliveryMethods$, this.canEnableText$, this.textPhoneNumberStopped$, this.canEnablePush$, (nextDisabled, canEnableText, textStopped, canEnablePush) => {
    const disabled = [...nextDisabled];

    if (!canEnableText || textStopped) {
      disabled.push(NotificationDeliveryMethod.TEXT);
    }

    // push shows as off until a device is registered. Apps without push configured keep their disabled methods as they were.
    if (this.pushAvailable && !canEnablePush) {
      disabled.push(NotificationDeliveryMethod.PUSH);
    }

    return toCanonicalNotificationDeliveryMethods(disabled);
  });

  readonly deliveryMethodSwitches$: Observable<DbxFirebaseNotificationUserSettingsDeliveryMethodSwitch[]> = this.select(
    this.select({
      methods: this.switchableDeliveryMethods$,
      disabled: this.disabledDeliveryMethods$,
      nextDisabled: this.nextDisabledDeliveryMethods$,
      savedDisabled: this.savedDisabledDeliveryMethods$,
      awaitingTextPhoneNumber: this.awaitingTextPhoneNumber$,
      awaitingPushDevice: this.awaitingPushDevice$,
      textStopped: this.textPhoneNumberStopped$
    }),
    ({ methods, disabled, nextDisabled, savedDisabled, awaitingTextPhoneNumber, awaitingPushDevice, textStopped }) =>
      methods.map((method) => {
        const isText = method === NotificationDeliveryMethod.TEXT;
        const awaitingPhoneNumber = isText && awaitingTextPhoneNumber;
        const isAwaitingPushDevice = method === NotificationDeliveryMethod.PUSH && awaitingPushDevice;

        return {
          method,
          enabled: awaitingPhoneNumber || isAwaitingPushDevice || !disabled.includes(method),
          modified: nextDisabled.includes(method) !== savedDisabled.includes(method),
          awaitingPhoneNumber,
          awaitingPushDevice: isAwaitingPushDevice,
          locked: isText && textStopped
        };
      })
  );

  /**
   * Whether the phone number for texts shows. It shows while the text switch is on, including while it waits for a phone
   * number, and always when texts have no switch, since saving a phone number is then the only way to turn texts on. It also
   * stays open while the phone number is stopped, so a different number can be saved.
   *
   * Never shows without a text column, such as when no shown template type is SMS-ready.
   */
  readonly textPhoneNumberFormOpen$ = this.select(
    this.select({ columns: this.columns$, switchable: this.switchableDeliveryMethods$, disabled: this.disabledDeliveryMethods$, awaitingTextPhoneNumber: this.awaitingTextPhoneNumber$, textStopped: this.textPhoneNumberStopped$ }),
    ({ columns, switchable, disabled, awaitingTextPhoneNumber, textStopped }) => {
      const textSwitchOn = awaitingTextPhoneNumber || textStopped || !disabled.includes(NotificationDeliveryMethod.TEXT);
      return columns.includes(NotificationDeliveryMethod.TEXT) && (!switchable.includes(NotificationDeliveryMethod.TEXT) || textSwitchOn);
    }
  );

  /**
   * Whether the push device panel shows. Like the phone number for texts, it shows while the push switch is on, including while it
   * waits for a registered device, and always when push has no switch, since registering a device is then the only way to turn push on.
   *
   * Never shows when push is not configured, or is neither a column nor a switch.
   */
  readonly pushPanelOpen$ = this.select(this.select({ columns: this.columns$, switchable: this.switchableDeliveryMethods$, disabled: this.disabledDeliveryMethods$, awaitingPushDevice: this.awaitingPushDevice$ }), ({ columns, switchable, disabled, awaitingPushDevice }) => {
    const pushSwitchable = switchable.includes(NotificationDeliveryMethod.PUSH);
    const pushSwitchOn = awaitingPushDevice || !disabled.includes(NotificationDeliveryMethod.PUSH);
    return this.pushAvailable && (columns.includes(NotificationDeliveryMethod.PUSH) || pushSwitchable) && (!pushSwitchable || pushSwitchOn);
  });

  /**
   * Whether there are any account-wide delivery settings to show: a delivery method switch, or the phone number for texts.
   */
  readonly hasDeliveryMethodSettings$ = this.select(this.switchableDeliveryMethods$, this.textPhoneNumberFormOpen$, this.pushPanelOpen$, (switchable, textPhoneNumberFormOpen, pushPanelOpen) => switchable.length > 0 || textPhoneNumberFormOpen || pushPanelOpen);

  // MARK: Cells
  readonly cellStates$ = this.select(
    this.select({ items: this.items$, deliveryMethods: this.columns$, gc: this.savedGc$, edits: this.select((state) => state.cellEdits), disabledDeliveryMethods: this.disabledDeliveryMethods$, notificationBoxId: this.notificationBoxId$, savedBoxConfig: this.savedBoxConfig$, texts: this.texts$ }),
    ({ notificationBoxId, savedBoxConfig, texts, ...input }) => dbxFirebaseNotificationSettingsCellStates({ ...input, boxConfig: notificationBoxId == null ? undefined : (savedBoxConfig ?? { c: {} }), overrideDescription: texts.overrideDescription })
  );

  /**
   * Whether every cell and switch is disabled, which is until the NotificationUser is loaded.
   */
  readonly disabled$ = this.select(this.pageState$, (pageState) => pageState !== 'ready');

  // MARK: Changes
  /**
   * The `updateNotificationUser()` params for the pending changes, or undefined when nothing changed.
   *
   * Cell changes go to `gc`, or to the box's `bc` entry while the cells edit a box. Edits to forced cells are dropped. Delivery method switch changes always go to `gc`. A box
   * switch change goes to the box's `bc` entry `f`. Any `bc` change is sent with `resync`.
   */
  readonly updateParams$ = this.select(
    this.select({
      gc: this.savedGc$,
      notificationBoxId: this.notificationBoxId$,
      boxConfig: this.savedBoxConfig$,
      edits: this.configurableCellEdits$,
      disabledDeliveryMethods: this.nextDisabledDeliveryMethods$,
      notificationBoxEnabledChange: this.notificationBoxEnabledChange$
    }),
    (input) => dbxFirebaseNotificationUserSettingsUpdateParams(input)
  );

  readonly isModified$ = this.select(this.updateParams$, (params) => params != null);

  /**
   * Status shown in the save bar: the config's `unsavedChangesStatus` while there are unsaved changes, otherwise its `noUnsavedChangesStatus`.
   * Undefined while the matching status is not turned on.
   */
  readonly saveStatus$: Observable<Maybe<string>> = this.select(this.config$, this.isModified$, (config, isModified) =>
    dbxFirebaseNotificationUserSettingsOptionalText(isModified ? { value: config.unsavedChangesStatus, defaultText: DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_UNSAVED_CHANGES_STATUS } : { value: config.noUnsavedChangesStatus, defaultText: DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_NO_UNSAVED_CHANGES_STATUS })
  );

  /**
   * Whether there are pending cell changes. The cells are keyed by type only, so they can't carry over to another box or to `gc`.
   */
  readonly hasCellEdits$ = this.select(this.updateParams$, this.notificationBoxId$, (params, notificationBoxId) => (notificationBoxId == null ? params?.gc?.configs != null : params?.bc != null));

  /**
   * Whether saving the pending changes turns texts on account-wide, which the user consents to by saving. Changing which notification
   * types send texts while texts are already on does not turn texts on.
   */
  readonly enablesText$ = this.select(this.savedDisabledDeliveryMethods$, this.disabledDeliveryMethods$, (savedDisabled, disabled) => savedDisabled.includes(NotificationDeliveryMethod.TEXT) && !disabled.includes(NotificationDeliveryMethod.TEXT));

  /**
   * Returns the `gc` update params that save the phone number for texts. They turn texts on account-wide, and turn texts on for
   * {@link textOptInTemplateTypes$} while none of them sends texts yet. See `dbxFirebaseNotificationUserTextPhoneNumberUpdateParams()`.
   *
   * @param phoneNumber - The phone number texts are sent to.
   * @returns The update params built from the saved config. Emits once, then completes.
   */
  textPhoneNumberUpdateParams(phoneNumber: E164PhoneNumber): Observable<UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams> {
    return combineLatest([this.savedGc$, this.textOptInTemplateTypes$]).pipe(
      first(),
      map(([gc, textOptInTemplateTypes]) => dbxFirebaseNotificationUserTextPhoneNumberUpdateParams({ gc, phoneNumber, textOptInTemplateTypes }))
    );
  }

  // MARK: State Changes
  /**
   * Sets the config merged over the app config. Pass an observable, such as a component input, to follow its changes.
   */
  readonly setConfig = this.updater((state, config: Maybe<DbxFirebaseNotificationUserSettingsStoreConfig>) => ({ ...state, config }));

  /**
   * Sets a cell's pending value. A value equal to the saved value is not a change.
   */
  readonly setCellValue = this.updater((state, cell: DbxFirebaseNotificationUserSettingsCellValue) => ({
    ...state,
    cellEdits: { ...state.cellEdits, [cell.type]: { ...state.cellEdits[cell.type], [cell.method]: cell.value ?? null } }
  }));

  /**
   * Turns a delivery method on or off account-wide. Setting it back to its saved state is not a change.
   *
   * Without a saved phone number for texts, turning texts on only opens the phone number form. Texts turn on once a phone
   * number for texts is saved with the params from {@link textPhoneNumberUpdateParams}.
   */
  readonly setMethodEnabled = this.updater((state, change: DbxFirebaseNotificationUserSettingsMethodEnabled) => ({ ...state, methodEdits: { ...state.methodEdits, [change.method]: change.enabled } }));

  /**
   * Turns all of the targeted NotificationBox's notifications on or off for the user. Setting it back to its saved state is not a change, and
   * a locked switch (see {@link DbxFirebaseNotificationUserSettingsBoxSwitch.locked}) ignores it.
   */
  readonly setNotificationBoxEnabled = this.updater((state, enabled: boolean) => ({ ...state, boxEnabledEdit: enabled }));

  /**
   * Discards all pending changes.
   */
  readonly reset = this.updater((state) => ({ ...state, cellEdits: {}, methodEdits: {}, boxEnabledEdit: undefined }));

  /**
   * Drops the pending edits the saved config already has. Cell edits are compared with the template configs the cells edit, and switch
   * edits with `gc`.
   */
  private readonly _dropSavedEdits = this.updater((state, saved: { readonly gc: Maybe<NotificationUserDefaultNotificationBoxRecipientConfig>; readonly c: Maybe<NotificationBoxRecipientTemplateConfigRecord>; readonly textStopped: boolean }) => ({
    ...state,
    cellEdits: unsavedCellEdits(state.cellEdits, saved.c),
    methodEdits: unsavedMethodEdits(state.methodEdits, saved.gc, saved.textStopped)
  }));

  /**
   * Drops the pending box switch edit once the targeted box's saved config has it.
   */
  private readonly _dropSavedBoxEnabledEdit = this.updater((state, entry: Maybe<NotificationUserNotificationBoxRecipientConfig>) => ({
    ...state,
    boxEnabledEdit: entry != null && state.boxEnabledEdit === isNotificationBoxEnabledInConfig(entry) ? undefined : state.boxEnabledEdit
  }));

  private readonly _clearBoxEnabledEdit = this.updater((state) => ({ ...state, boxEnabledEdit: undefined }));

  /**
   * Clears the pending box switch edit whenever the targeted NotificationBox changes.
   */
  private readonly _clearBoxEnabledEditOnTargetChange = this.effect((notificationBoxId$: Observable<Maybe<NotificationBoxId>>) =>
    notificationBoxId$.pipe(
      distinctUntilChanged(),
      skip(1),
      tap(() => this._clearBoxEnabledEdit())
    )
  );

  private readonly _clearCellEdits = this.updater((state) => ({ ...state, cellEdits: {} }));

  /**
   * Clears the cell edits whenever the NotificationBox being edited changes: a new config, a new context box, or the box context switching
   * on or off. Cell edits are keyed by type only, so they can't carry over. Switch edits apply to `gc` either way and are kept.
   */
  private readonly _clearCellEditsOnTargetChange = this.effect((notificationBoxId$: Observable<Maybe<NotificationBoxId>>) =>
    notificationBoxId$.pipe(
      distinctUntilChanged(),
      skip(1),
      tap(() => this._clearCellEdits())
    )
  );

  /**
   * Reports pending cell changes to the ancestor {@link DbxFirebaseNotificationBoxContext}, so its toggle is locked while there are any.
   */
  private readonly _reportLocked = this.effect((locked$: Observable<boolean>) =>
    locked$.pipe(
      distinctUntilChanged(),
      tap((locked) => this._notificationBoxContext?.setLocked(locked)),
      finalize(() => this._notificationBoxContext?.setLocked(false))
    )
  );
}

/**
 * {@link DbxFirebaseNotificationSettingsListDelegate} for `dbx-firebase-notification-settings-list` that reads from and
 * writes to the ancestor {@link DbxFirebaseNotificationUserSettingsStore}.
 */
@Injectable()
export class DbxFirebaseNotificationUserSettingsStoreListDelegate extends DbxFirebaseNotificationSettingsListDelegate {
  readonly store = inject(DbxFirebaseNotificationUserSettingsStore);

  readonly columnsSignal = toSignal(this.store.columns$, { initialValue: [] });
  readonly cellStatesSignal = toSignal(this.store.cellStates$, { initialValue: {} });
  readonly disabledSignal = toSignal(this.store.disabled$, { initialValue: true });
  readonly layoutSignal = toSignal(this.store.listLayout$, { initialValue: DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT });
  readonly cellModeSignal = toSignal(this.store.cellMode$, { initialValue: DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE });

  setCellValue(type: NotificationTemplateType, method: NotificationDeliveryMethod, value: Maybe<boolean>): void {
    this.store.setCellValue({ type, method, value });
  }
}

/**
 * Returns the cell edits whose value differs from the saved template configs.
 *
 * @param cellEdits - The pending cell edits.
 * @param c - The saved template configs the cells edit.
 * @returns The cell edits not yet saved.
 */
function unsavedCellEdits(cellEdits: DbxFirebaseNotificationSettingsCellEdits, c: Maybe<NotificationBoxRecipientTemplateConfigRecord>): DbxFirebaseNotificationSettingsCellEdits {
  const result: DbxFirebaseNotificationSettingsCellEdits = {};

  Object.entries(cellEdits).forEach(([type, typeEdits]) => {
    (Object.entries(typeEdits) as [NotificationDeliveryMethod, Maybe<boolean>][]).forEach(([method, value]) => {
      if ((value ?? null) !== (readNotificationDeliveryMethodFlag(c?.[type], method) ?? null)) {
        result[type] = { ...result[type], [method]: value };
      }
    });
  });

  return result;
}

/**
 * Returns the delivery method edits whose on/off state differs from the saved config. Texts count as off in the saved config
 * until it has a phone number for texts, so turning texts on waits for the phone number to be saved. They also count as off
 * while the phone number for texts is stopped.
 *
 * @param methodEdits - The pending delivery method edits.
 * @param gc - The saved global config.
 * @param textStopped - Whether the saved phone number for texts is stopped.
 * @returns The delivery method edits not yet saved.
 */
function unsavedMethodEdits(methodEdits: NotificationDeliveryMethodMap<boolean>, gc: Maybe<NotificationUserDefaultNotificationBoxRecipientConfig>, textStopped: boolean): NotificationDeliveryMethodMap<boolean> {
  const savedDisabled = new Set(toCanonicalNotificationDeliveryMethods(gc?.dm));
  const result: NotificationDeliveryMethodMap<boolean> = {};

  (Object.entries(methodEdits) as [NotificationDeliveryMethod, boolean][]).forEach(([method, enabled]) => {
    const savedEnabled = !savedDisabled.has(method) && (method !== NotificationDeliveryMethod.TEXT || (gc?.t != null && !textStopped));

    if (enabled !== savedEnabled) {
      result[method] = enabled;
    }
  });

  return result;
}

/**
 * Returns whether the user's saved box config has them getting the box's notifications, meaning they have not opted out. A box that
 * excluded or disabled the user is handled separately, as a locked switch.
 *
 * @param entry - The user's saved box config.
 * @returns True unless the user opted out of the box.
 */
function isNotificationBoxEnabledInConfig(entry: Pick<NotificationUserNotificationBoxRecipientConfig, 'f'>): boolean {
  return entry.f !== NotificationBoxRecipientFlag.OPT_OUT;
}
