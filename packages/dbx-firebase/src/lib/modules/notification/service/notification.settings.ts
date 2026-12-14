import {
  DEFAULT_NOTIFICATION_SETTINGS_BOX_OVERRIDE_DESCRIPTION,
  DEFAULT_NOTIFICATION_SETTINGS_GROUP,
  DEFAULT_NOTIFICATION_SETTINGS_DELIVERY_METHOD_COLUMNS,
  notificationSettingsDeliveryMethodColumns,
  notificationSettingsCellStates,
  type NotificationSettingsCellEdits,
  type NotificationSettingsCellStatesInput,
  type NotificationSettingsFallbackGroupBy,
  notificationSettingsListItemValues,
  type NotificationSettingsListItemValuesInput,
  type FirestoreModelKey,
  inferNotificationBoxRelatedModelKey,
  type NotificationBoxId,
  notificationBoxIdForModel,
  NotificationBoxRecipientFlag,
  type NotificationBoxRecipientTemplateConfigRecord,
  NotificationDeliveryMethod,
  type NotificationBoxRecipientTemplateConfig,
  type NotificationBoxRecipientTemplateConfigArrayEntryParam,
  type NotificationBoxRecipientTemplateConfigDeliveryMethodKey,
  NOTIFICATION_DELIVERY_METHOD_TEMPLATE_CONFIG_KEY,
  type NotificationTemplateType,
  type NotificationTemplateTypeInfo,
  type NotificationTemplateTypeInfoGroup,
  type NotificationTemplateTypeInfoGroupKey,
  type NotificationUserDefaultNotificationBoxRecipientConfig,
  type NotificationUserNotificationBoxRecipientConfig,
  effectiveNotificationBoxRecipientTemplateConfig,
  readNotificationDeliveryMethodFlag,
  toCanonicalNotificationDeliveryMethods,
  type UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams,
  type UpdateNotificationUserNotificationBoxRecipientParams,
  type UpdateNotificationUserParams
} from '@dereekb/firebase';
import { type ClickableAnchor } from '@dereekb/dbx-core';
import { type E164PhoneNumber, joinStrings, type Maybe } from '@dereekb/util';
import {
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT,
  type DbxFirebaseNotificationSettingsCellMode,
  type DbxFirebaseNotificationSettingsCellState,
  type DbxFirebaseNotificationSettingsCellStates,
  type DbxFirebaseNotificationSettingsListItemValue,
  type DbxFirebaseNotificationSettingsListLayout
} from '../component/notification.settings.list';

/**
 * Default text message disclosure shown beside the text message settings.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE = 'Message and data rates may apply. Message frequency varies. Reply STOP to opt out, HELP for help.';

/**
 * Default message shown while texts are locked because the texting number replied STOP.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_STOPPED_MESSAGE = 'Your texting number replied STOP, so text messages are off. Reply START to any of our texts to turn them back on, or save a different number.';

/**
 * Default hint shown under the phone number for texts while it is filled in with a number the user has not saved yet. See
 * {@link DbxFirebaseNotificationUserSettingsConfig.prefillTextPhoneNumber}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT = 'Filled in from your account. Save it to get texts at this number, or change it to use a different one.';

// MARK: Copy
/**
 * Text of an element of the notification user settings that an app can show, hide or reword:
 * - a string is the text to show. An empty string hides the element.
 * - `true` shows the element with its dbx-firebase default text.
 * - `false` hides the element.
 *
 * Left unset (or `null`), the element gets its own default: the elements an app opts in to, such as the save bar status, are hidden, and
 * the settings hint is shown. See {@link dbxFirebaseNotificationUserSettingsOptionalText}.
 */
export type DbxFirebaseNotificationUserSettingsOptionalText = string | boolean;

/**
 * Default header shown above the text message settings. See {@link DbxFirebaseNotificationUserSettingsConfig.textMessagesHeader}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGES_HEADER = 'Text messages';

/**
 * Default label of the phone number for texts field.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL = 'Phone Number for Texts';

/**
 * Default text of the button that saves the phone number for texts.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_SAVE_TEXT = 'Save Phone Number';

/**
 * Default save bar status shown while there are no unsaved changes. See {@link DbxFirebaseNotificationUserSettingsConfig.noUnsavedChangesStatus}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_NO_UNSAVED_CHANGES_STATUS = 'No unsaved changes';

/**
 * Default save bar status shown while there are unsaved changes. See {@link DbxFirebaseNotificationUserSettingsConfig.unsavedChangesStatus}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_UNSAVED_CHANGES_STATUS = 'Unsaved changes';

/**
 * Default text shown beside the delivery check button. See {@link DbxFirebaseNotificationUserSettingsConfig.deliveryCheckDescription}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION = 'Not getting notifications? Find out why and send a test.';

/**
 * Input for {@link dbxFirebaseNotificationUserSettingsOptionalText}.
 */
export interface DbxFirebaseNotificationUserSettingsOptionalTextInput {
  /**
   * The configured value.
   */
  readonly value?: Maybe<DbxFirebaseNotificationUserSettingsOptionalText>;
  /**
   * Text shown for `true`, and for an unset value when {@link showByDefault} is true.
   */
  readonly defaultText: string;
  /**
   * Whether an unset value shows the default text. False by default, for the elements an app opts in to.
   */
  readonly showByDefault?: Maybe<boolean>;
}

/**
 * Resolves the text of an element an app can show, hide or reword. See {@link DbxFirebaseNotificationUserSettingsOptionalText}.
 *
 * @param input - The configured value, the default text and whether an unset value shows it.
 * @returns The text to show, or undefined when the element is hidden.
 *
 * @example
 * ```ts
 * dbxFirebaseNotificationUserSettingsOptionalText({ value: true, defaultText: 'Text messages' }); // 'Text messages'
 * dbxFirebaseNotificationUserSettingsOptionalText({ value: 'Texts', defaultText: 'Text messages' }); // 'Texts'
 * dbxFirebaseNotificationUserSettingsOptionalText({ defaultText: 'Text messages' }); // undefined
 * dbxFirebaseNotificationUserSettingsOptionalText({ defaultText: 'Hint', showByDefault: true }); // 'Hint'
 * dbxFirebaseNotificationUserSettingsOptionalText({ value: false, defaultText: 'Hint', showByDefault: true }); // undefined
 * ```
 */
export function dbxFirebaseNotificationUserSettingsOptionalText(input: DbxFirebaseNotificationUserSettingsOptionalTextInput): Maybe<string> {
  const { value, defaultText, showByDefault } = input;
  let result: Maybe<string>;

  if (typeof value === 'string') {
    result = value || undefined; // an empty string hides the element
  } else if (value ?? showByDefault) {
    result = defaultText;
  }

  return result;
}

/**
 * Delivery methods that get an account-wide on/off switch by default.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS: NotificationDeliveryMethod[] = [NotificationDeliveryMethod.TEXT];

/**
 * Delivery methods that get an account-wide on/off switch by default when the app configures push.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS_WITH_PUSH: NotificationDeliveryMethod[] = [NotificationDeliveryMethod.TEXT, NotificationDeliveryMethod.PUSH];

/**
 * Delivery method columns shown by default when the app configures push: the default columns plus push.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_DELIVERY_METHOD_COLUMNS_WITH_PUSH: NotificationDeliveryMethod[] = [...DEFAULT_NOTIFICATION_SETTINGS_DELIVERY_METHOD_COLUMNS, NotificationDeliveryMethod.PUSH];

/**
 * Group for template types that have no group, when not grouping by notification model.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_GROUP: NotificationTemplateTypeInfoGroup = DEFAULT_NOTIFICATION_SETTINGS_GROUP;

/**
 * How to group template types that have no group.
 *
 * - `none` — use the default group
 * - `notificationModel` — group by the model the notification is attached to
 */
export type DbxFirebaseNotificationSettingsFallbackGroupBy = NotificationSettingsFallbackGroupBy;

/**
 * Where a user's per-template-type notification settings live, which decides how the settings for one NotificationBox work.
 *
 * The user's global settings (`gc`) are an override, not a default: wherever they set a delivery method for a template type, that value is
 * used in every box, and the box's own setting for that method is ignored. Per-type settings made in both places rarely do what the user
 * expects, so an app picks one place for them:
 *
 * - `global` — the per-type settings are the global settings. The settings for a box show an on/off switch for the whole box, followed by the
 *   global settings for the box's template types, which apply to every box of that kind. Turning a box off stops all of its notifications,
 *   whatever the global settings say. This is the default, and suits most apps.
 * - `perBox` — the per-type settings live on each box (the user's `bc` entry for it). The settings for a box show the on/off switch and the
 *   box's own settings. A global setting for the same template type still overrides them, and those cells show as overridden, so keep the
 *   per-box template types off the global settings page with `groups`, `templateTypes` or `hiddenTemplateTypes`.
 *
 * In `global` mode the per-type settings on a box entry are not shown, but they still decide whatever the global settings leave unset. An app in
 * `global` mode should not set template configs on its box recipients.
 */
export type DbxFirebaseNotificationBoxSettingsMode = 'global' | 'perBox';

/**
 * The default {@link DbxFirebaseNotificationBoxSettingsMode}.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_MODE: DbxFirebaseNotificationBoxSettingsMode = 'global';

/**
 * App-level configuration for the notification user settings UI.
 *
 * Provided via the `userSettings` key of `provideDbxFirebaseNotifications()`.
 */
export abstract class DbxFirebaseNotificationUserSettingsConfig {
  /**
   * Delivery method columns, in order. Defaults to `DEFAULT_NOTIFICATION_SETTINGS_DELIVERY_METHOD_COLUMNS`.
   *
   * A method none of the shown template types lists (configurable or forced) gets no column, so an app with no SMS-ready template type
   * shows no text column, text switch or phone number for texts. See `notificationSettingsDeliveryMethodColumns()`.
   */
  abstract readonly deliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
  /**
   * Delivery methods to hide from the settings, such as texts in an app that does not send them. Applies after {@link deliveryMethods}.
   *
   * A hidden method has no column, no account-wide switch, and, for texts, no phone number for texts.
   */
  abstract readonly hiddenDeliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
  /**
   * Delivery methods that get an account-wide on/off switch. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SWITCHABLE_DELIVERY_METHODS}.
   *
   * Only the methods that are also columns get a switch.
   */
  abstract readonly switchableDeliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
  /**
   * Disclosure shown beside the text message settings. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE}.
   */
  abstract readonly textMessageDisclosure?: Maybe<string>;
  /**
   * Message shown while texts are locked because the texting number replied STOP. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_STOPPED_MESSAGE}.
   */
  abstract readonly textStoppedMessage?: Maybe<string>;
  /**
   * Preferred countries for the phone number field, e.g. `['US', 'CA']`.
   */
  abstract readonly phoneNumberPreferredCountries?: Maybe<string[]>;
  /**
   * Whether to fill in the phone number for texts while none is saved. It is filled in with the store config's `textPhoneNumberPrefill`,
   * otherwise the account phone number (`authPhoneNumber`). False by default, so the account phone number is only the placeholder.
   *
   * Texts stay opt-in: filling in the number saves nothing and sends no texts. The user saves it, or changes it first to get texts
   * at a different number. The field only takes the number while the user has not typed in it.
   */
  abstract readonly prefillTextPhoneNumber?: Maybe<boolean>;
  /**
   * Hint shown under the phone number for texts while it is filled in by {@link prefillTextPhoneNumber}. Defaults to
   * {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT}.
   */
  abstract readonly textPhoneNumberPrefillHint?: Maybe<string>;
  /**
   * Groups to show. When {@link groups} or {@link templateTypes} is set, only the template types in these groups or in
   * {@link templateTypes} are shown.
   *
   * Matches the group a type is listed under, including the fallback group of a type with no group.
   */
  abstract readonly groups?: Maybe<NotificationTemplateTypeInfoGroupKey[]>;
  /**
   * Template types to show. When {@link groups} or {@link templateTypes} is set, only these template types and the types in
   * {@link groups} are shown.
   */
  abstract readonly templateTypes?: Maybe<NotificationTemplateType[]>;
  /**
   * Template types to hide from the settings, in addition to types marked `hideFromUserSettings`. Applies after
   * {@link groups} and {@link templateTypes}.
   */
  abstract readonly hiddenTemplateTypes?: Maybe<NotificationTemplateType[]>;
  /**
   * How to group template types that have no group. Defaults to `none`.
   */
  abstract readonly fallbackGroupBy?: Maybe<DbxFirebaseNotificationSettingsFallbackGroupBy>;
  /**
   * Group for template types that have no group. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_GROUP}.
   */
  abstract readonly defaultGroup?: Maybe<NotificationTemplateTypeInfoGroup>;
  /**
   * Anchor to the page with all of the user's notification settings, such as the route that shows
   * `dbx-firebase-notification-user-settings`. When set, the notification settings dialog links to it.
   */
  abstract readonly settingsAnchor?: Maybe<ClickableAnchor>;
  /**
   * Where the user's per-template-type settings live, which decides how the settings for a NotificationBox work. Defaults to
   * {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_MODE} (`global`).
   *
   * The global settings override the per-box settings, so an app should pick one place for them. See {@link DbxFirebaseNotificationBoxSettingsMode}.
   */
  abstract readonly notificationBoxSettingsMode?: Maybe<DbxFirebaseNotificationBoxSettingsMode>;
  /**
   * How the settings list shows each row's cells: `grid` (an icon button per delivery method column) or `chips` (a wrapping row of labelled
   * buttons under each notification). Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT} (`grid`).
   *
   * See {@link DbxFirebaseNotificationSettingsListLayout}.
   */
  abstract readonly listLayout?: Maybe<DbxFirebaseNotificationSettingsListLayout>;
  /**
   * What each settings cell offers: `tristate` (Default, On and Off) or `onOff` (On and Off only, showing what the cell resolves to and saving
   * an explicit value on every change). Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE} (`tristate`).
   *
   * See {@link DbxFirebaseNotificationSettingsCellMode}.
   */
  abstract readonly cellMode?: Maybe<DbxFirebaseNotificationSettingsCellMode>;
  // MARK: Copy
  /**
   * Header shown above the text message settings: the text switch, the phone number for texts and the disclosure. Not shown by default.
   *
   * Pass true for {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_MESSAGES_HEADER}, or a string for your own header.
   */
  abstract readonly textMessagesHeader?: Maybe<DbxFirebaseNotificationUserSettingsOptionalText>;
  /**
   * Label of the phone number for texts field. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL}.
   */
  abstract readonly textPhoneNumberLabel?: Maybe<string>;
  /**
   * Text of the button that saves the phone number for texts. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_SAVE_TEXT}.
   */
  abstract readonly textPhoneNumberSaveText?: Maybe<string>;
  /**
   * Hint shown below the settings list. Defaults to the hint for the settings shown (see {@link dbxFirebaseNotificationUserSettingsTexts}).
   *
   * Pass a string to replace every hint variant (global, NotificationBox, context off), or false to hide it, such as when the page already
   * says how the settings work.
   */
  abstract readonly settingsHint?: Maybe<DbxFirebaseNotificationUserSettingsOptionalText>;
  /**
   * Status shown in the save bar while there are no unsaved changes. Not shown by default.
   *
   * Pass true for {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_NO_UNSAVED_CHANGES_STATUS}, or a string for your own status.
   */
  abstract readonly noUnsavedChangesStatus?: Maybe<DbxFirebaseNotificationUserSettingsOptionalText>;
  /**
   * Status shown in the save bar while there are unsaved changes. Not shown by default.
   *
   * Pass true for {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_UNSAVED_CHANGES_STATUS}, or a string for your own status.
   */
  abstract readonly unsavedChangesStatus?: Maybe<DbxFirebaseNotificationUserSettingsOptionalText>;
  /**
   * Text of the button that opens the delivery check, shown with `showDeliveryCheckButton`. Defaults to the button's own text,
   * `DEFAULT_NOTIFICATION_HEALTH_CHECK_DIALOG_BUTTON_TEXT` ("Check Notification Delivery").
   */
  abstract readonly deliveryCheckButtonText?: Maybe<string>;
  /**
   * Text shown beside the delivery check button, shown with `showDeliveryCheckButton`. Not shown by default. With it, the button and the
   * text get their own row above the save bar.
   *
   * Pass true for {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION}, or a string for your own text.
   */
  abstract readonly deliveryCheckDescription?: Maybe<DbxFirebaseNotificationUserSettingsOptionalText>;
}

// MARK: NotificationBox
/**
 * The NotificationBox whose settings to edit, such as "my settings for this guestbook". Set {@link modelKey}, {@link notificationBoxId}, or both.
 */
export interface DbxFirebaseNotificationUserSettingsNotificationBoxConfig {
  /**
   * Key of the model the box is for, such as a guestbook's key. Decides which template types are shown.
   *
   * Defaults to the model key inferred from {@link notificationBoxId}.
   */
  readonly modelKey?: Maybe<FirestoreModelKey>;
  /**
   * Id of the NotificationBox. Defaults to the box id for {@link modelKey}.
   */
  readonly notificationBoxId?: Maybe<NotificationBoxId>;
  /**
   * What the box's model is called, such as "guestbook". Used in the texts that describe the box.
   */
  readonly modelName?: Maybe<string>;
  /**
   * Plural of {@link modelName}, such as "guestbooks". Defaults to {@link modelName} with an "s" added.
   */
  readonly modelPluralName?: Maybe<string>;
}

/**
 * The resolved NotificationBox to edit the settings for.
 */
export interface DbxFirebaseNotificationUserSettingsNotificationBoxTarget {
  /**
   * Id of the NotificationBox.
   */
  readonly notificationBoxId: NotificationBoxId;
  /**
   * Key of the model the box is for.
   */
  readonly modelKey: FirestoreModelKey;
}

/**
 * Resolves the NotificationBox id and model key from a {@link DbxFirebaseNotificationUserSettingsNotificationBoxConfig}, deriving each from the other when only one is set.
 *
 * @param config - The NotificationBox config.
 * @returns The target, or undefined when neither the model key nor the box id is set.
 */
export function dbxFirebaseNotificationUserSettingsNotificationBoxTarget(config: Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxConfig>): Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxTarget> {
  const modelKey = config?.modelKey ?? (config?.notificationBoxId ? inferNotificationBoxRelatedModelKey(config.notificationBoxId) : undefined);
  const notificationBoxId = config?.notificationBoxId ?? (modelKey ? notificationBoxIdForModel(modelKey) : undefined);
  return modelKey && notificationBoxId ? { notificationBoxId, modelKey } : undefined;
}

// MARK: Texts
/**
 * Default instruction that starts every settings hint in `tristate` cell mode.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_TRISTATE_INSTRUCTION = 'Click a setting to switch it between Default, On and Off.';

/**
 * Default instruction that starts every settings hint in `onOff` cell mode.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_ON_OFF_INSTRUCTION = 'Click a setting to turn it on or off.';

/**
 * Default legend of the global settings hint in `tristate` cell mode with the `grid` layout.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_GRID_LEGEND = 'Colored icons are your own choices; uncolored icons follow the default for that notification.';

/**
 * Default legend of the global settings hint in `tristate` cell mode with the `chips` layout.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIPS_LEGEND = 'Settings marked Default follow the default for that notification.';

const PER_BOX_MODE_GLOBAL_SCOPE_SENTENCE = 'These settings apply everywhere and take priority over the settings you make in one specific place.';
const BOX_SETTINGS_SCOPE_SENTENCE = 'These settings only apply here. Grayed-out settings are set by your general settings, which take priority.';
const BOX_GLOBAL_MODE_SCOPE_SENTENCE = 'These settings apply everywhere, not only here.';
const BOX_SETTINGS_GLOBAL_SCOPE_SENTENCE = 'These settings apply everywhere and take priority over the settings made only here.';

/**
 * Default hint shown above the global settings (`gc`).
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT = `${DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_TRISTATE_INSTRUCTION} ${DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_GRID_LEGEND}`;

/**
 * Default hint shown above the global settings (`gc`) in `perBox` mode, where they override the settings made for each NotificationBox.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_PER_BOX_MODE_HINT = `${DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT} ${PER_BOX_MODE_GLOBAL_SCOPE_SENTENCE}`;

/**
 * Default hint shown above a NotificationBox's settings in `perBox` mode, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_HINT = `${DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_TRISTATE_INSTRUCTION} ${BOX_SETTINGS_SCOPE_SENTENCE}`;

/**
 * Default hint shown above the global settings for a NotificationBox's template types in `global` mode, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_GLOBAL_MODE_SETTINGS_HINT = `${DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_TRISTATE_INSTRUCTION} ${BOX_GLOBAL_MODE_SCOPE_SENTENCE}`;

/**
 * Default hint shown above the global settings while a NotificationBox context is switched off, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_GLOBAL_HINT = `${DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_TRISTATE_INSTRUCTION} ${BOX_SETTINGS_GLOBAL_SCOPE_SENTENCE}`;

/**
 * Default hint shown below the settings when a notification type has a delivery method that is always on.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_HINT = "Some settings are always on and can't be changed.";

/**
 * Default tooltip of a NotificationBox cell that the global settings override, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_OVERRIDE_DESCRIPTION = DEFAULT_NOTIFICATION_SETTINGS_BOX_OVERRIDE_DESCRIPTION;

/**
 * Default message shown when the user does not receive a NotificationBox's notifications, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_NOT_RECIPIENT_MESSAGE = 'You do not receive these notifications.';

/**
 * Default notice shown when a NotificationBox turned off its notifications for the user, so they can't turn them back on, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_INACTIVE_RECIPIENT_MESSAGE = 'These notifications are turned off for you here.';

/**
 * Default label of the switch that turns a NotificationBox's notifications on or off, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SWITCH_LABEL = 'Get notifications from here';

/**
 * Default hint shown while a NotificationBox's switch is off in `global` mode, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_GLOBAL_MODE_SWITCH_OFF_HINT = "You won't get any of these notifications from here. The settings below still apply everywhere else.";

/**
 * Default hint shown while a NotificationBox's switch is off in `perBox` mode, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SWITCH_OFF_HINT = "You won't get any of these notifications from here, so the settings below have no effect for now.";

/**
 * Default label of the NotificationBox context toggle's option that edits the box's settings, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SCOPE_LABEL = 'Only here';

/**
 * Default label of the NotificationBox context toggle's option that edits the global settings, when the box's model has no name.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_GLOBAL_SCOPE_LABEL = 'Everywhere';

/**
 * Texts that describe the notification settings, for the global settings or for a NotificationBox.
 */
export interface DbxFirebaseNotificationUserSettingsTexts {
  /**
   * Hint shown above the settings.
   */
  readonly hint: string;
  /**
   * Hint shown instead of {@link hint} while a NotificationBox context is switched off. Only set for a targeted box in `perBox` mode.
   */
  readonly globalHint?: Maybe<string>;
  /**
   * Tooltip of a box cell that the global settings override. Only set for a targeted box in `perBox` mode.
   */
  readonly overrideDescription?: Maybe<string>;
  /**
   * Message shown when the user does not receive the box's notifications. Only set when a box is targeted.
   */
  readonly notRecipientMessage?: Maybe<string>;
  /**
   * Notice shown when the box turned its notifications off for the user, so the box switch can't turn them back on. Only set when a box is targeted.
   */
  readonly inactiveRecipientMessage?: Maybe<string>;
  /**
   * Label of the switch that turns all of the box's notifications on or off. Only set when a box is targeted.
   */
  readonly boxSwitchLabel?: Maybe<string>;
  /**
   * Hint shown while the box switch is off. Only set when a box is targeted.
   */
  readonly boxSwitchOffHint?: Maybe<string>;
  /**
   * Label of the NotificationBox context toggle's option that edits the box's settings. Only set when a box is targeted.
   */
  readonly boxScopeLabel?: Maybe<string>;
  /**
   * Label of the NotificationBox context toggle's option that edits the global settings. Only set when a box is targeted.
   */
  readonly globalScopeLabel?: Maybe<string>;
}

/**
 * Input for {@link dbxFirebaseNotificationUserSettingsTexts}.
 */
export interface DbxFirebaseNotificationUserSettingsTextsInput {
  /**
   * The targeted NotificationBox, if any.
   */
  readonly notificationBox?: Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxConfig>;
  /**
   * Where the per-type settings live. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_MODE}.
   */
  readonly mode?: Maybe<DbxFirebaseNotificationBoxSettingsMode>;
  /**
   * Whether the settings are inside a NotificationBox context toggle, so the override tooltip can point at it.
   */
  readonly hasToggle?: Maybe<boolean>;
  /**
   * What the settings cells offer, which decides how each hint starts. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE}.
   */
  readonly cellMode?: Maybe<DbxFirebaseNotificationSettingsCellMode>;
  /**
   * How the settings list shows its cells, which decides the legend of the global settings hint in `tristate` cell mode. Defaults to
   * {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT}.
   */
  readonly listLayout?: Maybe<DbxFirebaseNotificationSettingsListLayout>;
}

/**
 * Returns the texts that describe the notification settings. The box texts name the box's model when {@link DbxFirebaseNotificationUserSettingsNotificationBoxConfig.modelName} is set.
 *
 * The texts follow the {@link DbxFirebaseNotificationBoxSettingsMode}, and say where the global settings take priority:
 * - `global` — the settings shown for a box are the global settings, so its hint says they apply to every box of its kind.
 * - `perBox` — the box's settings are overridden by the global settings, so its hint and override tooltip say the global settings take priority,
 *   as does the hint of the global settings page.
 *
 * Each hint starts with how to use the cells, which follows the {@link DbxFirebaseNotificationSettingsCellMode}: `tristate` switches between
 * Default, On and Off, and `onOff` turns a setting on or off. In `tristate` mode the global settings hint also explains the Default state in
 * the words of the {@link DbxFirebaseNotificationSettingsListLayout}.
 *
 * @param input - The targeted NotificationBox, the mode, whether a toggle is present, and the list's cell mode and layout.
 * @returns The texts.
 */
export function dbxFirebaseNotificationUserSettingsTexts(input: DbxFirebaseNotificationUserSettingsTextsInput): DbxFirebaseNotificationUserSettingsTexts {
  const { notificationBox, hasToggle } = input;
  const isPerBoxMode = (input.mode ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_MODE) === 'perBox';
  const isOnOffMode = (input.cellMode ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CELL_MODE) === 'onOff';
  const instruction = isOnOffMode ? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_ON_OFF_INSTRUCTION : DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_TRISTATE_INSTRUCTION;
  let result: DbxFirebaseNotificationUserSettingsTexts;

  if (notificationBox) {
    const { modelName } = notificationBox;
    let texts: DbxFirebaseNotificationUserSettingsTexts & { readonly globalScopeLabel: string };

    if (modelName) {
      const plural = notificationBox.modelPluralName ?? `${modelName}s`;
      const sharedTexts = {
        notRecipientMessage: `You do not receive notifications for this ${modelName}.`,
        inactiveRecipientMessage: `Notifications for this ${modelName} are turned off for you.`,
        boxSwitchLabel: `Get notifications for this ${modelName}`,
        boxScopeLabel: `This ${modelName}`,
        globalScopeLabel: `All ${plural}`
      };

      texts = isPerBoxMode
        ? {
            ...sharedTexts,
            hint: `${instruction} These settings only apply to this ${modelName}. Grayed-out settings are set by your settings for all ${plural}, which take priority.`,
            globalHint: `${instruction} These settings apply to all ${plural} and take priority over the settings for a single ${modelName}.`,
            overrideDescription: `Your setting for all ${plural} takes priority over this.`,
            boxSwitchOffHint: `You won't get any notifications for this ${modelName}, so the settings below have no effect for now.`
          }
        : {
            ...sharedTexts,
            hint: `${instruction} These settings apply to all ${plural}.`,
            boxSwitchOffHint: `You won't get any notifications for this ${modelName}. The settings below still apply to your other ${plural}.`
          };
    } else {
      const sharedTexts = {
        notRecipientMessage: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_NOT_RECIPIENT_MESSAGE,
        inactiveRecipientMessage: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_INACTIVE_RECIPIENT_MESSAGE,
        boxSwitchLabel: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SWITCH_LABEL,
        boxScopeLabel: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SCOPE_LABEL,
        globalScopeLabel: DEFAULT_DBX_FIREBASE_NOTIFICATION_GLOBAL_SCOPE_LABEL
      };

      texts = isPerBoxMode
        ? {
            ...sharedTexts,
            hint: `${instruction} ${BOX_SETTINGS_SCOPE_SENTENCE}`,
            globalHint: `${instruction} ${BOX_SETTINGS_GLOBAL_SCOPE_SENTENCE}`,
            overrideDescription: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SETTINGS_OVERRIDE_DESCRIPTION,
            boxSwitchOffHint: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_SWITCH_OFF_HINT
          }
        : {
            ...sharedTexts,
            hint: `${instruction} ${BOX_GLOBAL_MODE_SCOPE_SENTENCE}`,
            boxSwitchOffHint: DEFAULT_DBX_FIREBASE_NOTIFICATION_BOX_GLOBAL_MODE_SWITCH_OFF_HINT
          };
    }

    result = hasToggle && texts.overrideDescription ? { ...texts, overrideDescription: `${texts.overrideDescription} Switch to ${texts.globalScopeLabel} to change it.` } : texts;
  } else {
    let legend: Maybe<string>;

    if (!isOnOffMode) {
      legend = (input.listLayout ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_LIST_LAYOUT) === 'chips' ? DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIPS_LEGEND : DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_GRID_LEGEND;
    }

    result = { hint: joinStrings([instruction, legend, isPerBoxMode ? PER_BOX_MODE_GLOBAL_SCOPE_SENTENCE : undefined], ' ') };
  }

  return result;
}

/**
 * Returns whether a notification settings cell is on, as the list shows it: a forced cell is always on, an overridden cell has its
 * override's value, and any other cell has its explicit value, falling back to its default.
 *
 * Whether the method is turned off account-wide (`disabled`) is not applied, since a disabled cell still shows its own value.
 *
 * @param state - The cell state.
 * @returns True when the cell is on.
 */
export function dbxFirebaseNotificationSettingsCellEffectiveValue(state: Pick<DbxFirebaseNotificationSettingsCellState, 'value' | 'defaultValue' | 'forced' | 'override'>): boolean {
  let result: boolean;

  if (state.forced) {
    result = true;
  } else if (state.override) {
    result = state.override.value;
  } else {
    result = state.value ?? state.defaultValue;
  }

  return result;
}

/**
 * Pending cell edits, keyed by template type then delivery method. A null value clears the cell back to its default.
 */
export type DbxFirebaseNotificationSettingsCellEdits = NotificationSettingsCellEdits;

// MARK: List Items
/**
 * Input for {@link dbxFirebaseNotificationSettingsListItemValues}.
 */
export type DbxFirebaseNotificationSettingsListItemValuesInput = NotificationSettingsListItemValuesInput;

/**
 * Builds the settings list rows from the app's template type infos. See {@link notificationSettingsListItemValues}.
 *
 * Drops hidden types and types with no configurable or forced column, intersects each type's configurable and forced methods with the
 * columns, applies the group fallback, keeps only the selected groups and types when any are set, and sorts the rows by `sortOrder`
 * then name.
 *
 * @param input - The template type infos, columns, selected groups and types, and grouping options.
 * @returns The list rows.
 */
export function dbxFirebaseNotificationSettingsListItemValues(input: DbxFirebaseNotificationSettingsListItemValuesInput): DbxFirebaseNotificationSettingsListItemValue[] {
  return notificationSettingsListItemValues(input);
}

// MARK: Cell States
/**
 * Input for {@link dbxFirebaseNotificationSettingsCellStates}.
 */
export type DbxFirebaseNotificationSettingsCellStatesInput = NotificationSettingsCellStatesInput;

/**
 * Computes the state of every template type × delivery method cell. See {@link notificationSettingsCellStates}.
 *
 * A cell's default is the row's `sd` when set, otherwise the type's default for the method.
 * A cell is disabled when its method is in the pending disabled methods.
 *
 * With a `boxConfig`, the cells read from the box's config instead of `gc`, so "Default" falls through to the global setting or the type's
 * default. A box cell is overridden wherever `gc` sets the method for the type, directly or through the type's `sd`, because `gc` takes
 * precedence at send time.
 *
 * @param input - The rows, columns, saved config and pending edits.
 * @returns The cell states keyed by template type then delivery method.
 */
export function dbxFirebaseNotificationSettingsCellStates(input: DbxFirebaseNotificationSettingsCellStatesInput): DbxFirebaseNotificationSettingsCellStates {
  return notificationSettingsCellStates(input);
}

// MARK: Update Params
/**
 * Input for {@link dbxFirebaseNotificationUserGlobalConfigUpdateParams}.
 */
export interface DbxFirebaseNotificationUserGlobalConfigUpdateParamsInput {
  /**
   * The saved global config (`gc`).
   */
  readonly gc?: Maybe<Partial<Pick<NotificationUserDefaultNotificationBoxRecipientConfig, 'c' | 'dm'>>>;
  /**
   * Pending cell edits.
   */
  readonly edits?: Maybe<DbxFirebaseNotificationSettingsCellEdits>;
  /**
   * Pending account-wide disabled delivery methods. Undefined keeps the saved list.
   */
  readonly disabledDeliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
}

/**
 * Input for {@link dbxFirebaseNotificationSettingsTemplateConfigUpdates}.
 */
export interface DbxFirebaseNotificationSettingsTemplateConfigUpdatesInput {
  /**
   * The saved template configs the edits apply to, such as `gc.c` or a box config's `c`.
   */
  readonly c?: Maybe<NotificationBoxRecipientTemplateConfigRecord>;
  /**
   * Pending cell edits.
   */
  readonly edits?: Maybe<DbxFirebaseNotificationSettingsCellEdits>;
}

/**
 * Maps pending cell edits to template config update entries. Only changed cells are sent, and `null` clears a cell.
 *
 * @param input - The saved template configs and pending edits.
 * @returns The update entries, one per type with a changed cell.
 */
export function dbxFirebaseNotificationSettingsTemplateConfigUpdates(input: DbxFirebaseNotificationSettingsTemplateConfigUpdatesInput): NotificationBoxRecipientTemplateConfigArrayEntryParam[] {
  const { c, edits } = input;
  const configs: NotificationBoxRecipientTemplateConfigArrayEntryParam[] = [];

  Object.entries(edits ?? {}).forEach(([type, typeEdits]) => {
    const savedConfig: NotificationBoxRecipientTemplateConfig = c?.[type] ?? {};
    const changes: Partial<Record<NotificationBoxRecipientTemplateConfigDeliveryMethodKey, Maybe<boolean>>> = {};

    (Object.entries(typeEdits) as [NotificationDeliveryMethod, Maybe<boolean>][]).forEach(([method, value]) => {
      const nextValue = value ?? null;

      if (nextValue !== (readNotificationDeliveryMethodFlag(savedConfig, method) ?? null)) {
        changes[NOTIFICATION_DELIVERY_METHOD_TEMPLATE_CONFIG_KEY[method]] = nextValue;
      }
    });

    if (Object.keys(changes).length) {
      configs.push({ type, ...changes });
    }
  });

  return configs;
}

/**
 * Maps pending settings edits to `gc` update params.
 *
 * - only changed cells are sent, and `null` clears a cell. The server only changes the cells that are sent, and drops a
 *   type once its last cell is cleared, so types and cells that are not shown are never touched.
 * - when the disabled methods changed, the full list is sent (`null` when empty)
 *
 * @param input - The saved config and pending edits.
 * @returns The update params, or undefined when nothing changed.
 */
export function dbxFirebaseNotificationUserGlobalConfigUpdateParams(input: DbxFirebaseNotificationUserGlobalConfigUpdateParamsInput): Maybe<UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams> {
  const { gc, edits, disabledDeliveryMethods } = input;
  const configs = dbxFirebaseNotificationSettingsTemplateConfigUpdates({ c: gc?.c, edits });

  let dm: Maybe<NotificationDeliveryMethod[]>;
  let dmChanged = false;

  if (disabledDeliveryMethods !== undefined) {
    const nextDm = toCanonicalNotificationDeliveryMethods(disabledDeliveryMethods);
    const savedDm = toCanonicalNotificationDeliveryMethods(gc?.dm);
    dmChanged = nextDm.join(',') !== savedDm.join(',');
    dm = nextDm.length ? nextDm : null;
  }

  let result: Maybe<UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams>;

  if (configs.length || dmChanged) {
    result = {
      ...(configs.length ? { configs } : {}),
      ...(dmChanged ? { dm } : {})
    };
  }

  return result;
}

/**
 * Input for {@link dbxFirebaseNotificationUserBoxConfigUpdateParams}.
 */
export interface DbxFirebaseNotificationUserBoxConfigUpdateParamsInput {
  /**
   * Id of the NotificationBox.
   */
  readonly notificationBoxId: NotificationBoxId;
  /**
   * The saved config of the NotificationBox (the user's `bc` entry).
   */
  readonly boxConfig?: Maybe<Partial<Pick<NotificationUserNotificationBoxRecipientConfig, 'c'>>>;
  /**
   * Pending cell edits.
   */
  readonly edits?: Maybe<DbxFirebaseNotificationSettingsCellEdits>;
}

/**
 * Maps pending cell edits to the update params of one NotificationBox config. Only changed cells are sent, and `null` clears a cell.
 *
 * @param input - The box id, its saved config and the pending edits.
 * @returns The box config update params, or undefined when nothing changed.
 */
export function dbxFirebaseNotificationUserBoxConfigUpdateParams(input: DbxFirebaseNotificationUserBoxConfigUpdateParamsInput): Maybe<UpdateNotificationUserNotificationBoxRecipientParams> {
  const { notificationBoxId, boxConfig, edits } = input;
  const configs = dbxFirebaseNotificationSettingsTemplateConfigUpdates({ c: boxConfig?.c, edits });
  return configs.length ? { nb: notificationBoxId, configs } : undefined;
}

/**
 * The `updateNotificationUser()` params for a settings save.
 */
export type DbxFirebaseNotificationUserSettingsUpdateParams = Pick<UpdateNotificationUserParams, 'gc' | 'bc' | 'resync'>;

/**
 * A pending change to whether the user gets a NotificationBox's notifications.
 */
export interface DbxFirebaseNotificationUserSettingsNotificationBoxEnabledChange {
  /**
   * Id of the NotificationBox.
   */
  readonly notificationBoxId: NotificationBoxId;
  /**
   * Whether the user gets the box's notifications.
   */
  readonly enabled: boolean;
}

/**
 * Input for {@link dbxFirebaseNotificationUserSettingsUpdateParams}.
 */
export interface DbxFirebaseNotificationUserSettingsUpdateParamsInput extends DbxFirebaseNotificationUserGlobalConfigUpdateParamsInput {
  /**
   * Id of the NotificationBox whose settings the cells edit. When set, the cell edits apply to the box's config instead of `gc`.
   */
  readonly notificationBoxId?: Maybe<NotificationBoxId>;
  /**
   * The saved config of the NotificationBox the cells edit (the user's `bc` entry).
   */
  readonly boxConfig?: Maybe<Partial<Pick<NotificationUserNotificationBoxRecipientConfig, 'c'>>>;
  /**
   * Pending change to whether the user gets a NotificationBox's notifications. Only pass a change that differs from the saved config.
   */
  readonly notificationBoxEnabledChange?: Maybe<DbxFirebaseNotificationUserSettingsNotificationBoxEnabledChange>;
}

/**
 * Maps pending settings edits to `updateNotificationUser()` params.
 *
 * - without a box, the cell edits and disabled methods are sent as `gc` (see {@link dbxFirebaseNotificationUserGlobalConfigUpdateParams})
 * - with a box, the cell edits are sent as the box's `bc` entry, and the disabled methods are still sent as `gc`
 * - a box on/off change is sent as the box's `bc` entry `f`: {@link NotificationBoxRecipientFlag.OPT_OUT} to turn it off, or
 *   {@link NotificationBoxRecipientFlag.ENABLED} to turn it back on
 *
 * Any `bc` change is sent with `resync: true`, so it reaches the NotificationBox right away.
 *
 * @param input - The saved configs, the targeted box and the pending edits.
 * @returns The update params, or undefined when nothing changed.
 */
export function dbxFirebaseNotificationUserSettingsUpdateParams(input: DbxFirebaseNotificationUserSettingsUpdateParamsInput): Maybe<DbxFirebaseNotificationUserSettingsUpdateParams> {
  const { gc, notificationBoxId, boxConfig, edits, disabledDeliveryMethods, notificationBoxEnabledChange } = input;
  const gcParams = dbxFirebaseNotificationUserGlobalConfigUpdateParams({ gc, edits: notificationBoxId ? undefined : edits, disabledDeliveryMethods });
  const boxCellParams = notificationBoxId ? dbxFirebaseNotificationUserBoxConfigUpdateParams({ notificationBoxId, boxConfig, edits }) : undefined;
  const bc: UpdateNotificationUserNotificationBoxRecipientParams[] = boxCellParams ? [boxCellParams] : [];

  if (notificationBoxEnabledChange) {
    const { notificationBoxId: nb, enabled } = notificationBoxEnabledChange;
    const f = enabled ? NotificationBoxRecipientFlag.ENABLED : NotificationBoxRecipientFlag.OPT_OUT;
    const index = bc.findIndex((x) => x.nb === nb);

    if (index === -1) {
      bc.push({ nb, f });
    } else {
      bc[index] = { ...bc[index], f };
    }
  }

  let result: Maybe<DbxFirebaseNotificationUserSettingsUpdateParams>;

  if (gcParams || bc.length) {
    result = {
      ...(gcParams ? { gc: gcParams } : {}),
      ...(bc.length ? { bc, resync: true } : {})
    };
  }

  return result;
}

/**
 * Input for {@link dbxFirebaseNotificationUserTextPhoneNumberUpdateParams}.
 */
export interface DbxFirebaseNotificationUserTextPhoneNumberUpdateParamsInput {
  /**
   * The saved global config (`gc`).
   */
  readonly gc?: Maybe<Partial<Pick<NotificationUserDefaultNotificationBoxRecipientConfig, 'c' | 'dm'>>>;
  /**
   * The phone number texts are sent to.
   */
  readonly phoneNumber: E164PhoneNumber;
  /**
   * The template types the save turns texts on for when it opts the user in to texts, such as the settings store's `textOptInTemplateTypes$`.
   *
   * The save opts the user in while none of these types has texts on in the saved `gc.c` (the effective `st`, so an `sd: true` counts). It then
   * turns texts on (`st: true`) for each of them whose text setting is unset, and leaves a type set to off as it is. Once any of them has texts
   * on, the user's per-type choices are kept and only the phone number is saved.
   */
  readonly textOptInTemplateTypes?: Maybe<NotificationTemplateType[]>;
}

/**
 * Returns the `gc` update params that save the phone number for texts and turn texts on. Saving the phone number is how the user opts into texts:
 * 1. texts are removed from the disabled methods
 * 2. while none of the `textOptInTemplateTypes` sends texts yet, texts are turned on for each of them left at their default, so the user starts
 *    with texts on for every notification and can switch them off one by one
 * 3. the server records the user's text consent (`gc.tcat`) for that update, stamps `cuat`, and texts the opt-in confirmation when the app
 *    configures one.
 *
 * Without `textOptInTemplateTypes`, only the phone number and the disabled methods are sent.
 *
 * @param input - The saved config, the phone number and the template types to opt in to texts for.
 * @returns The update params.
 */
export function dbxFirebaseNotificationUserTextPhoneNumberUpdateParams(input: DbxFirebaseNotificationUserTextPhoneNumberUpdateParamsInput): UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams {
  const { gc, phoneNumber, textOptInTemplateTypes } = input;
  const savedDm = toCanonicalNotificationDeliveryMethods(gc?.dm);
  const dm = savedDm.filter((x) => x !== NotificationDeliveryMethod.TEXT);
  const optInTemplateTypes = textOptInTemplateTypes ?? [];

  // once any of the types sends texts, the user already picked which notifications to get texts for
  const hasTextOptIn = optInTemplateTypes.some((type) => readNotificationDeliveryMethodFlag(effectiveNotificationBoxRecipientTemplateConfig(gc?.c?.[type] ?? {}), NotificationDeliveryMethod.TEXT) === true);
  const configs: NotificationBoxRecipientTemplateConfigArrayEntryParam[] = hasTextOptIn ? [] : optInTemplateTypes.filter((type) => readNotificationDeliveryMethodFlag(gc?.c?.[type], NotificationDeliveryMethod.TEXT) == null).map((type) => ({ type, st: true }));

  return { t: phoneNumber, ...(dm.length === savedDm.length ? {} : { dm: dm.length ? dm : null }), ...(configs.length ? { configs } : {}) };
}

/**
 * Input for {@link dbxFirebaseNotificationUserPushOptInTemplateTypes}.
 */
export interface DbxFirebaseNotificationUserPushOptInTemplateTypesInput {
  /**
   * The saved global config.
   */
  readonly gc?: Maybe<Pick<NotificationUserDefaultNotificationBoxRecipientConfig, 'c'>>;
  /**
   * The account-level template types that can send push, such as the settings store's `pushOptInTemplateTypes$`.
   */
  readonly pushOptInTemplateTypes?: Maybe<NotificationTemplateType[]>;
}

/**
 * Returns the template types turning on push for this browser should opt the user in to. Mirrors the text opt-in: while none of the
 * types explicitly sends push yet, it returns the ones left at their default; once any sends push, the user already picked, so it returns none.
 *
 * @param input - The saved config and the push opt-in template types.
 * @returns The template types to opt in to.
 */
export function dbxFirebaseNotificationUserPushOptInTemplateTypes(input: DbxFirebaseNotificationUserPushOptInTemplateTypesInput): NotificationTemplateType[] {
  const { gc, pushOptInTemplateTypes } = input;
  const types = pushOptInTemplateTypes ?? [];
  const hasPushOptIn = types.some((type) => readNotificationDeliveryMethodFlag(effectiveNotificationBoxRecipientTemplateConfig(gc?.c?.[type] ?? {}), NotificationDeliveryMethod.PUSH) === true);
  return hasPushOptIn ? [] : types.filter((type) => readNotificationDeliveryMethodFlag(gc?.c?.[type], NotificationDeliveryMethod.PUSH) == null);
}

/**
 * Input for {@link dbxFirebaseNotificationSettingsDeliveryMethods}: the settings config plus the app's template type infos.
 */
export interface DbxFirebaseNotificationSettingsDeliveryMethodsInput extends Partial<Pick<DbxFirebaseNotificationUserSettingsConfig, 'deliveryMethods' | 'hiddenDeliveryMethods' | 'groups' | 'templateTypes' | 'hiddenTemplateTypes' | 'fallbackGroupBy' | 'defaultGroup'>> {
  /**
   * The app's template type infos. Only the ones the settings show decide which columns are kept.
   */
  readonly typeInfos: NotificationTemplateTypeInfo[];
}

/**
 * Returns the delivery method columns: the configured columns (defaulting to `DEFAULT_NOTIFICATION_SETTINGS_DELIVERY_METHOD_COLUMNS`),
 * without the hidden delivery methods and without the methods none of the shown template types lists. See `notificationSettingsDeliveryMethodColumns()`.
 *
 * @param input - The settings config and the app's template type infos.
 * @returns The delivery method columns.
 */
export function dbxFirebaseNotificationSettingsDeliveryMethods(input: DbxFirebaseNotificationSettingsDeliveryMethodsInput): NotificationDeliveryMethod[] {
  const { typeInfos, deliveryMethods, hiddenDeliveryMethods, groups, templateTypes, hiddenTemplateTypes, fallbackGroupBy, defaultGroup } = input;
  return notificationSettingsDeliveryMethodColumns({ typeInfos, deliveryMethods, hiddenDeliveryMethods, groups, templateTypes, hiddenTemplateTypes, fallbackGroupBy, defaultGroup });
}
