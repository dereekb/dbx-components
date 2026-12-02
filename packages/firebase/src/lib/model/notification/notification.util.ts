/**
 * @module notification.util
 *
 * Server-side utility functions for notification config resolution, exclusion management,
 * send state evaluation, and recipient merging.
 */
import { type ArrayOrValue, asArray, type Configurable, type E164PhoneNumber, type EmailAddress, filterKeysOnPOJOFunction, type Maybe } from '@dereekb/util';
import { type Notification, type NotificationBox, type NotificationBoxDocument, NotificationRecipientSendFlag, type NotificationSendFlags, NotificationSendState, NotificationSendType, type NotificationUser } from './notification';
import {
  type NotificationUserNotificationBoxRecipientConfig,
  type NotificationBoxRecipient,
  NotificationBoxRecipientFlag,
  type NotificationUserDefaultNotificationBoxRecipientConfig,
  type NotificationBoxRecipientTemplateConfigRecord,
  type NotificationBoxRecipientTemplateConfig,
  type NotificationDeliveryMethodDecisions,
  type NotificationExplicitOptInConfig,
  type NotificationRecipient,
  type NotificationRecipientWithConfig,
  NotificationDeliveryMethod,
  NotificationDeliveryMethodDecisionSource,
  resolveNotificationDeliveryMethodDecisions,
  effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods,
  hasNotificationDeliveryMethodOptIn,
  applyTemplateTypeAllowlistToNotificationDeliveryMethodDecisions
} from './notification.config';
import { type AppNotificationTemplateTypeInfoRecordService, notificationTemplateTypeInfoForcedDeliveryMethods } from './notification.details';
import { type FirebaseAuthDetails, type FirebaseAuthUserId, type FirestoreDocumentAccessor, type FirestoreModelKey, inferKeyFromTwoWayFlatFirestoreModelKey } from '../../common';
import { type NotificationBoxId, notificationBoxIdForModel, type NotificationId, type NotificationBoxSendExclusionList, type NotificationBoxSendExclusion, type NotificationTemplateType } from './notification.id';

// MARK: NotificationUser
/**
 * A STOP or START reply to a text, synced back to the NotificationUsers whose texting number sent it. See `NotificationUser.tso`.
 */
export enum NotificationUserTextOptOutType {
  /**
   * The number replied STOP. Texts to it are off until it replies START.
   */
  STOP = 'stop',
  /**
   * The number replied START. Texts to it are back on, and its text consent is re-recorded.
   */
  START = 'start'
}

/**
 * Returns true if the phone number replied STOP, so texts to it are off. See `NotificationUser.tso`.
 *
 * @param notificationUser - The NotificationUser whose stopped numbers to check.
 * @param phoneNumber - The phone number to check.
 * @returns True if the number is in the user's stopped numbers.
 */
export function isNotificationUserTextPhoneNumberStopped(notificationUser: Maybe<Pick<NotificationUser, 'tso'>>, phoneNumber: Maybe<E164PhoneNumber>): boolean {
  return phoneNumber != null && (notificationUser?.tso?.includes(phoneNumber) ?? false);
}

/**
 * Input for {@link notificationUserTextOptInConfirmationPhoneNumber}.
 */
export interface NotificationUserTextOptInConfirmationPhoneNumberInput {
  /**
   * The NotificationUser before the update.
   */
  readonly previous: Pick<NotificationUser, 'gc'>;
  /**
   * The NotificationUser after the update, including its stopped numbers (`tso`).
   */
  readonly next: Pick<NotificationUser, 'gc' | 'tso'>;
  /**
   * The template types that send texts (see `notificationTemplateTypeInfoSendsText()`). When given, only an opt-in to one of them counts.
   *
   * The server always passes the SMS-ready types.
   */
  readonly textTemplateTypes?: Maybe<NotificationTemplateType[]>;
}

/**
 * Returns the number to text an opt-in confirmation to after a NotificationUser update, if one is due.
 *
 * Due when the update opts the global config in to texts for a template type that sends them (the change that records `gc.tcat`), or changes the texting number (`gc.t`) of a
 * user who is opted in. Never due without a texting number, or for a stopped number (`tso`), which Twilio refuses (21610) until it texts
 * START. A START is not an update, and Twilio already confirms it.
 *
 * @param input - The NotificationUser before and after the update.
 * @returns The number to confirm, or undefined if no confirmation is due.
 */
export function notificationUserTextOptInConfirmationPhoneNumber(input: NotificationUserTextOptInConfirmationPhoneNumberInput): Maybe<E164PhoneNumber> {
  const { previous, next, textTemplateTypes } = input;
  const phoneNumber = next.gc.t;
  const optedIn = hasNotificationDeliveryMethodOptIn(next.gc, NotificationDeliveryMethod.TEXT, textTemplateTypes);
  const newlyOptedIn = optedIn && !hasNotificationDeliveryMethodOptIn(previous.gc, NotificationDeliveryMethod.TEXT, textTemplateTypes);
  const isDue = phoneNumber != null && optedIn && (newlyOptedIn || phoneNumber !== previous.gc.t) && !isNotificationUserTextPhoneNumberStopped(next, phoneNumber);
  return isDue ? phoneNumber : undefined;
}

/**
 * Input for computing the effective {@link NotificationBoxRecipient} from the recipient entry and the user's per-box config.
 */
export interface EffectiveNotificationBoxRecipientConfigInput {
  readonly uid: FirebaseAuthUserId;
  readonly m?: FirestoreModelKey;
  readonly appNotificationTemplateTypeInfoRecordService: AppNotificationTemplateTypeInfoRecordService;
  readonly gc: NotificationUserDefaultNotificationBoxRecipientConfig;
  readonly boxConfig: NotificationUserNotificationBoxRecipientConfig;
  readonly recipient?: Maybe<NotificationBoxRecipient>;
}

/**
 * Computes the effective {@link NotificationBoxRecipient} by merging the user's per-box config (`boxConfig`) over the existing box recipient.
 *
 * The global config (`gc`) is not copied into the box recipient, since it is applied live at send time (see
 * {@link resolveNotificationUidRecipientDelivery}). Only its lock flag (`lk`) is synced.
 *
 * Filters template configs to only include types applicable to the notification box's model.
 * Used during the server-side sync process to update box recipient entries from user configs.
 *
 * @param input - The merged config inputs including uid, global config, box config, and optional existing recipient.
 * @returns The computed effective box recipient with merged config, contact info, and flags.
 */
export function effectiveNotificationBoxRecipientConfig(input: EffectiveNotificationBoxRecipientConfigInput) {
  const { uid, m: inputM, appNotificationTemplateTypeInfoRecordService, gc, boxConfig: notificationUserNotificationBoxConfig, recipient } = input;

  const m = inputM ?? inferKeyFromTwoWayFlatFirestoreModelKey(notificationUserNotificationBoxConfig.nb);
  const applicableTemplateTypesForModel = appNotificationTemplateTypeInfoRecordService.getTemplateTypesForNotificationModel(m);
  const filterOnlyApplicableTemplateTypes = filterKeysOnPOJOFunction<NotificationBoxRecipientTemplateConfigRecord>(applicableTemplateTypesForModel);

  // retain only the relevant/applicable template types for the model associate with the notification box
  const c = filterOnlyApplicableTemplateTypes({
    ...recipient?.c,
    ...notificationUserNotificationBoxConfig.c
  });

  const nextRecipient: NotificationBoxRecipient = {
    ...recipient,
    c,
    uid, // index and uid are retained
    i: recipient?.i ?? notificationUserNotificationBoxConfig.i,
    // copy from NotificationUser. The user owns OPT_OUT, so a box OPT_OUT their config no longer has is cleared. ENABLED is never stored, so
    // an unset flag on the config is how an opt-out is cleared. Other flags, such as DISABLED, belong to the box and are kept.
    f: notificationUserNotificationBoxConfig.f ?? (recipient?.f === NotificationBoxRecipientFlag.OPT_OUT ? undefined : recipient?.f),
    lk: gc.lk ?? notificationUserNotificationBoxConfig.lk, // lock state only comes from NotificationUser
    // email and text overrides come from the NotificationBox specific config. The global overrides are applied at send time.
    e: notificationUserNotificationBoxConfig.e,
    t: notificationUserNotificationBoxConfig.t,
    // no custom name or notification summary allowed
    n: undefined,
    s: undefined, // should never be defined since uid is defined
    // always resync x
    x: notificationUserNotificationBoxConfig.x
  };

  return nextRecipient;
}

/**
 * Returns true if the box recipient entry currently receives notifications from its box: it is not flagged (`f`) and not excluded (`x`).
 *
 * @param recipient - The box recipient entry to check.
 * @returns True if the entry is active.
 */
export function isActiveNotificationBoxRecipient(recipient: Pick<NotificationBoxRecipient, 'f' | 'x'>): boolean {
  return !recipient.f && !recipient.x;
}

/**
 * Returns the explicit opt-in rules for a notification: the notification's own `ois`/`ots` values, falling back to its template type's.
 *
 * @param notification - The notification whose overrides to read.
 * @param typeInfo - The opt-in rules of the notification's template type, if known.
 * @returns The opt-in rules to resolve the notification's recipients with.
 */
export function notificationExplicitOptInConfigForNotification(notification: Pick<Notification, 'ois' | 'ots'>, typeInfo?: Maybe<NotificationExplicitOptInConfig>): NotificationExplicitOptInConfig {
  return {
    onlySendToExplicitlyEnabledRecipients: notification.ois ?? typeInfo?.onlySendToExplicitlyEnabledRecipients,
    onlyTextExplicitlyEnabledRecipients: notification.ots ?? typeInfo?.onlyTextExplicitlyEnabledRecipients
  };
}

/**
 * Which set of configs a uid recipient is resolved against. See {@link resolveNotificationUidRecipientDelivery}.
 */
export enum NotificationUidRecipientDeliveryScope {
  /**
   * The recipient has an active entry in the notification's box, so the box entry's config applies.
   */
  BOX = 'box',
  /**
   * The recipient is listed on the notification (or by the message function) without an active box entry, so the user's direct/default config (`dc`) applies.
   */
  DIRECT = 'direct'
}

/**
 * Why a uid recipient receives nothing at all.
 */
export enum NotificationUidRecipientSuppression {
  /**
   * The recipient's NotificationUser opted out (`gc.f`, or `dc.f` for direct sends).
   */
  OPT_OUT = 'opt_out',
  /**
   * The recipient's NotificationUser excludes the notification's box (`x`).
   */
  EXCLUDED = 'excluded'
}

/**
 * Input for {@link resolveNotificationUidRecipientDelivery}.
 */
export interface ResolveNotificationUidRecipientDeliveryInput {
  readonly notificationTemplateType: NotificationTemplateType;
  /**
   * The opt-in rules that decide a method no config level sets. See {@link notificationExplicitOptInConfigForNotification}.
   */
  readonly explicitOptIn?: Maybe<NotificationExplicitOptInConfig>;
  /**
   * The template type's forced delivery methods (`NotificationTemplateTypeInfo.forcedDeliveryMethods`). The recipient's own per-type settings
   * (`gc.c[T]` and the box entry's or `dc`'s `c[T]`) are skipped for these methods. Texts are ignored, since they cannot be forced.
   */
  readonly forcedDeliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
  /**
   * Every delivery method the template type lists (`notificationTemplateTypeInfoDeliveryMethods(info)`: its user-configurable plus forced methods).
   *
   * Texts and push are sent only for a template type that lists them (see `TEMPLATE_TYPE_ALLOWLISTED_NOTIFICATION_DELIVERY_METHODS`): when this
   * does not include TEXT or PUSH, or is unset, that method is off with {@link NotificationDeliveryMethodDecisionSource.NOT_SENT_BY_TEMPLATE_TYPE}
   * (unless the recipient is suppressed), whatever the recipient's settings or the opt-in rules say. Email and in-app summaries are unaffected.
   */
  readonly templateTypeDeliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
  /**
   * The recipient's NotificationUser, if one exists.
   */
  readonly notificationUser?: Maybe<Pick<NotificationUser, 'gc' | 'dc' | 'x' | 'tso'>>;
  /**
   * The notification's box, used to apply the user's box exclusions (`x`).
   */
  readonly notificationBoxId?: Maybe<NotificationBoxId>;
  /**
   * The recipient's entry in the notification's box, if any. Only an active entry (see {@link isActiveNotificationBoxRecipient}) puts the recipient in box scope.
   */
  readonly boxRecipient?: Maybe<NotificationBoxRecipient>;
  /**
   * The recipient as listed on the notification (`Notification.r`) or by the message function, if listed. Its inline config is the lowest config level.
   */
  readonly listedRecipient?: Maybe<NotificationRecipientWithConfig>;
  /**
   * The recipient's auth details. Its email is the final email fallback. Its phone number is never used, since texts only go to a saved texting number.
   */
  readonly authDetails?: Maybe<Pick<FirebaseAuthDetails, 'email' | 'phoneNumber' | 'displayName'>>;
}

/**
 * The resolved delivery of a notification to a uid recipient.
 */
export interface NotificationUidRecipientDelivery {
  readonly scope: NotificationUidRecipientDeliveryScope;
  /**
   * Set when the recipient receives nothing at all. Every decision is then {@link NotificationDeliveryMethodDecisionSource.SUPPRESSED}.
   */
  readonly suppression?: Maybe<NotificationUidRecipientSuppression>;
  readonly decisions: NotificationDeliveryMethodDecisions;
  /**
   * The resolved email address. Undefined when no override is configured and no auth details were provided.
   */
  readonly emailAddress?: Maybe<EmailAddress>;
  /**
   * The resolved text/SMS phone number. Undefined when no config level sets one, since the auth phone number is never used.
   */
  readonly phoneNumber?: Maybe<E164PhoneNumber>;
  readonly name?: Maybe<string>;
}

/**
 * Resolves whether, and where, a notification is delivered to a uid recipient. Shared by the send pipeline and the health check.
 *
 * The recipient is in {@link NotificationUidRecipientDeliveryScope.BOX} scope when it has an active box entry, otherwise
 * {@link NotificationUidRecipientDeliveryScope.DIRECT} scope. Then, in order:
 * 1. Suppression — box scope: `gc.f`, or `x` excludes the box. Direct scope: `gc.f ?? dc.f`, or `x` excludes the box. Every method is off.
 * 2. Template type — TEXT and PUSH are off ({@link NotificationDeliveryMethodDecisionSource.NOT_SENT_BY_TEMPLATE_TYPE}) unless
 *    `templateTypeDeliveryMethods` lists them. See {@link applyTemplateTypeAllowlistToNotificationDeliveryMethodDecisions}.
 * 3. Disabled methods — `gc.dm` (unioned with `dc.dm` in direct scope). The method is off, regardless of configs and opt-in defaults.
 * 4. Configs, highest priority first, each made effective first — box scope: `[gc.c[T], entry.c[T], listed]`. Direct scope: `[gc.c[T], dc.c[T], listed]`.
 *    For a forced delivery method (see `forcedDeliveryMethods`), `gc.c[T]` and the scope level are skipped: neither the method's flag nor the
 *    level's `sd` applies to it, so only the listed recipient or the default decides it.
 * 5. Defaults — see {@link isNotificationDeliveryMethodEnabledByDefault}.
 * 6. Stopped number — a text that would still be sent is off ({@link NotificationDeliveryMethodDecisionSource.STOPPED_PHONE_NUMBER}) when the
 *    resolved phone number replied STOP. See {@link isNotificationUserTextPhoneNumberStopped}.
 *
 * Contact details resolve as `gc.e ?? (entry.e | dc.e) ?? listed.e ?? auth email`. The phone number resolves as `gc.t ?? (entry.t | dc.t) ?? listed.t`,
 * and never falls back to the auth phone number.
 *
 * @param input - The recipient's NotificationUser, box entry, listed config and the notification's template type and opt-in rules.
 * @returns The scope, suppression, per-method decisions and contact details.
 */
export function resolveNotificationUidRecipientDelivery(input: ResolveNotificationUidRecipientDeliveryInput): NotificationUidRecipientDelivery {
  const { notificationTemplateType, explicitOptIn, notificationUser, notificationBoxId, boxRecipient, listedRecipient, authDetails } = input;
  const forcedDeliveryMethods = notificationTemplateTypeInfoForcedDeliveryMethods(input);
  const gc = notificationUser?.gc;
  const dc = notificationUser?.dc;

  const isBoxScope = boxRecipient != null && isActiveNotificationBoxRecipient(boxRecipient);
  const scope = isBoxScope ? NotificationUidRecipientDeliveryScope.BOX : NotificationUidRecipientDeliveryScope.DIRECT;
  const scopeConfig: Maybe<Pick<NotificationRecipient, 'e' | 't'> & Pick<NotificationBoxRecipient, 'c'>> = isBoxScope ? boxRecipient : dc;

  const isExcluded = notificationUser != null && notificationBoxId != null && !notificationSendExclusionCanSendFunction(notificationUser.x ?? [])(notificationBoxId);
  const isOptedOut = Boolean(isBoxScope ? gc?.f : (gc?.f ?? dc?.f));

  let suppression: Maybe<NotificationUidRecipientSuppression>;

  if (isOptedOut) {
    suppression = NotificationUidRecipientSuppression.OPT_OUT;
  } else if (isExcluded) {
    suppression = NotificationUidRecipientSuppression.EXCLUDED;
  }

  const disabledDeliveryMethods = isBoxScope ? gc?.dm : [...(gc?.dm ?? []), ...(dc?.dm ?? [])];

  const configDecisions = resolveNotificationDeliveryMethodDecisions({
    configs: [effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods(gc?.c?.[notificationTemplateType], forcedDeliveryMethods), effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods(scopeConfig?.c?.[notificationTemplateType], forcedDeliveryMethods), listedRecipient],
    disabledDeliveryMethods,
    explicitOptIn,
    suppressed: suppression != null
  });

  const resolvedDecisions = applyTemplateTypeAllowlistToNotificationDeliveryMethodDecisions({ decisions: configDecisions, templateTypeDeliveryMethods: input.templateTypeDeliveryMethods });

  const phoneNumber = gc?.t ?? scopeConfig?.t ?? listedRecipient?.t;
  const isTextStopped = resolvedDecisions[NotificationDeliveryMethod.TEXT].send && isNotificationUserTextPhoneNumberStopped(notificationUser, phoneNumber);
  const decisions = isTextStopped ? { ...resolvedDecisions, [NotificationDeliveryMethod.TEXT]: { send: false, source: NotificationDeliveryMethodDecisionSource.STOPPED_PHONE_NUMBER } } : resolvedDecisions;

  return {
    scope,
    suppression,
    decisions,
    emailAddress: gc?.e ?? scopeConfig?.e ?? listedRecipient?.e ?? (authDetails?.email as Maybe<EmailAddress>),
    phoneNumber,
    name: authDetails?.displayName || boxRecipient?.n || listedRecipient?.n
  };
}

/**
 * Converts per-method decisions to the equivalent effective template config, with each channel flag set to whether it is sent.
 *
 * @param decisions - The per-method decisions to convert.
 * @returns The effective template config.
 */
export function notificationDeliveryMethodDecisionsToTemplateConfig(decisions: NotificationDeliveryMethodDecisions): NotificationBoxRecipientTemplateConfig {
  return {
    se: decisions[NotificationDeliveryMethod.EMAIL].send,
    st: decisions[NotificationDeliveryMethod.TEXT].send,
    sp: decisions[NotificationDeliveryMethod.PUSH].send,
    sn: decisions[NotificationDeliveryMethod.NOTIFICATION_SUMMARY].send
  };
}

/**
 * Input for adding/removing send exclusions on a {@link NotificationUser}.
 */
export interface UpdateNotificationUserNotificationSendExclusionsInput {
  readonly notificationUser: Pick<NotificationUser, 'b' | 'x' | 'bc'>;
  readonly addExclusions?: ArrayOrValue<NotificationBoxSendExclusion> | undefined;
  readonly removeExclusions?: ArrayOrValue<NotificationBoxSendExclusion>;
}

export interface UpdateNotificationUserNotificationSendExclusionsResult {
  readonly nextExclusions: NotificationBoxSendExclusionList;
  readonly update: Pick<NotificationUser, 'x' | 'ns' | 'bc'>;
}

/**
 * Adds and/or removes send exclusions from a {@link NotificationUser}, validates them against associated boxes,
 * and propagates exclusion flags to the per-box configs.
 *
 * Exclusions not matching any associated notification box are automatically filtered out.
 *
 * @param input - The user, exclusions to add, and exclusions to remove.
 * @returns The updated exclusion list and the partial user update to apply.
 */
export function updateNotificationUserNotificationSendExclusions(input: UpdateNotificationUserNotificationSendExclusionsInput): UpdateNotificationUserNotificationSendExclusionsResult {
  const { notificationUser, addExclusions: inputAddExclusions, removeExclusions: inputRemoveExclusions } = input;
  const { b: associatedNotificationBoxes, x: currentExclusions, bc: notificationBoxConfigs } = notificationUser;

  let addExclusions: NotificationBoxSendExclusionList = [];
  let removeExclusions: NotificationBoxSendExclusionList = [];

  if (inputAddExclusions) {
    addExclusions = asArray(inputAddExclusions);
  }

  if (inputRemoveExclusions) {
    removeExclusions = asArray(inputRemoveExclusions);
  }

  const removeExclusionsSet = new Set(removeExclusions);
  const initialNextExclusions = [...addExclusions, ...currentExclusions].filter((x) => !removeExclusionsSet.has(x));

  // verify each exclusion is related to atleast one notification box
  const nextExclusions = initialNextExclusions.filter((exclusion) => {
    const firstMatch = associatedNotificationBoxes.findIndex((x) => x.startsWith(exclusion));
    return firstMatch !== -1;
  });

  const update = applyExclusionsToNotificationUserNotificationBoxRecipientConfigs({
    x: nextExclusions,
    bc: notificationBoxConfigs,
    notificationUser,
    recalculateNs: true
  }) as Configurable<Pick<NotificationUser, 'x' | 'bc' | 'ns'>>;

  update.x = nextExclusions;

  return {
    nextExclusions,
    update
  };
}

/**
 * Input for applying exclusion flags to per-box configs, updating the `x` and `ns` fields on each config.
 */
export interface ApplyExclusionsToNotificationUserNotificationBoxRecipientConfigsParams {
  readonly x?: NotificationBoxSendExclusionList;
  readonly bc?: Maybe<NotificationUserNotificationBoxRecipientConfig[]>;
  readonly notificationUser?: Pick<NotificationUser, 'bc' | 'x'>;
  readonly recalculateNs?: boolean;
}

export type ApplyExclusionsToNotificationUserNotificationBoxRecipientConfigsResult = Pick<NotificationUser, 'bc' | 'ns'>;

/**
 * Applies the current exclusion list to per-box configs, setting/clearing the `x` flag and marking
 * changed configs as needing sync (`ns = true`).
 *
 * @param params - The exclusion list, per-box configs, and optional flag to recalculate the global ns flag.
 * @returns The updated per-box configs and the recalculated needs-sync flag.
 */
export function applyExclusionsToNotificationUserNotificationBoxRecipientConfigs(params: ApplyExclusionsToNotificationUserNotificationBoxRecipientConfigsParams): ApplyExclusionsToNotificationUserNotificationBoxRecipientConfigsResult {
  const { x: inputX, bc: inputBc, notificationUser, recalculateNs } = params;

  const x = inputX ?? notificationUser?.x ?? [];
  const currentBc = inputBc ?? notificationUser?.bc ?? [];

  // test the new configs and update the exclusion and ns flags
  const canSendToNotificationBoxFunction = notificationSendExclusionCanSendFunction(x);

  const nextBc = currentBc.map((x) => {
    const currentNotificationBoxExcluded = Boolean(x.x);
    const isExcluded = !canSendToNotificationBoxFunction(x.nb); // excluded if cannot send

    let updatedConfig: NotificationUserNotificationBoxRecipientConfig = x;

    if (currentNotificationBoxExcluded !== isExcluded) {
      updatedConfig = {
        ...x,
        x: isExcluded,
        ns: true
      };
    }

    return updatedConfig;
  });

  const update: ApplyExclusionsToNotificationUserNotificationBoxRecipientConfigsResult = {
    bc: nextBc,
    ns: recalculateNs ? calculateNsForNotificationUserNotificationBoxRecipientConfigs(nextBc) : undefined
  };

  return update;
}

/**
 * Returns true if any of the per-box configs need syncing (`ns == true`).
 *
 * @param configs - Array of per-box recipient configs to check.
 * @returns True if at least one config has its needs-sync flag set.
 */
export function calculateNsForNotificationUserNotificationBoxRecipientConfigs(configs: NotificationUserNotificationBoxRecipientConfig[]): boolean {
  return configs.some((x) => x.ns);
}

/**
 * Predicate function that returns true if the given notification/box ID is NOT excluded from delivery.
 * Uses prefix matching against the exclusion list.
 */
export type NotificationSendExclusionCanSendFunction = ((notification: NotificationId | NotificationBoxId) => boolean) & {
  readonly _exclusions: NotificationBoxSendExclusionList;
};

/**
 * Creates a {@link NotificationSendExclusionCanSendFunction} from the given exclusion list.
 * Returns true for IDs that don't match any exclusion prefix.
 *
 * @param exclusions - The list of box IDs or prefixes that should be excluded from delivery.
 * @returns A predicate function that returns true if the given notification/box ID is not excluded.
 */
export const notificationSendExclusionCanSendFunction = (exclusions: NotificationBoxSendExclusionList): NotificationSendExclusionCanSendFunction => {
  const fn = (notification: NotificationId | NotificationBoxId) => {
    return !exclusions.some((x) => notification.startsWith(x));
  };

  fn._exclusions = exclusions;

  return fn;
};

// MARK: Notification
/**
 * Returns true if all channels on the notification have reached a terminal state
 * (NONE, NO_TRY, SENT, or SKIPPED). Used to determine if the notification can be marked done.
 *
 * @param input - The per-channel send flags to evaluate.
 * @returns True if all channels are in a terminal send state.
 */
export function notificationSendFlagsImplyIsComplete(input: NotificationSendFlags): boolean {
  return isCompleteNotificationSendState(input.es) && isCompleteNotificationSendState(input.ps) && isCompleteNotificationSendState(input.ts) && isCompleteNotificationSendState(input.ns);
}

/**
 * Returns true if the given send state is terminal — no further send attempts will be made.
 * Terminal states: NONE, NO_TRY, SENT, SKIPPED.
 *
 * @param input - The send state to evaluate.
 * @returns True if the state is terminal and no further delivery will be attempted.
 */
export function isCompleteNotificationSendState(input: NotificationSendState): boolean {
  let isComplete = false;

  switch (input) {
    case NotificationSendState.NONE:
    case NotificationSendState.NO_TRY:
    case NotificationSendState.SENT:
    case NotificationSendState.SKIPPED:
      isComplete = true;
      break;
    case NotificationSendState.QUEUED:
    case NotificationSendState.SENT_PARTIAL:
    case NotificationSendState.SEND_ERROR:
    case NotificationSendState.BUILD_ERROR:
    case NotificationSendState.CONFIG_ERROR:
      isComplete = false;
      break;
  }

  return isComplete;
}

/**
 * Resolved recipient group flags based on a {@link NotificationRecipientSendFlag}.
 */
export interface AllowedNotificationRecipients {
  readonly canSendToGlobalRecipients: boolean;
  readonly canSendToBoxRecipients: boolean;
  readonly canSendToExplicitRecipients: boolean;
}

/**
 * Resolves which recipient groups (global, box, explicit) are allowed based on the {@link NotificationRecipientSendFlag}.
 *
 * @param flag - The recipient send flag controlling which groups are included.
 * @returns An object indicating which recipient groups are permitted for this notification.
 */
export function allowedNotificationRecipients(flag?: Maybe<NotificationRecipientSendFlag>): AllowedNotificationRecipients {
  let canSendToGlobalRecipients: boolean = true;
  let canSendToBoxRecipients: boolean = true;
  let canSendToExplicitRecipients: boolean = true;

  switch (flag) {
    case NotificationRecipientSendFlag.SKIP_NOTIFICATION_BOX_RECIPIENTS:
      canSendToBoxRecipients = false;
      break;
    case NotificationRecipientSendFlag.SKIP_GLOBAL_RECIPIENTS:
      canSendToGlobalRecipients = false;
      break;
    case NotificationRecipientSendFlag.ONLY_EXPLICIT_RECIPIENTS:
      canSendToBoxRecipients = false;
      canSendToGlobalRecipients = false;
      break;
    case NotificationRecipientSendFlag.ONLY_GLOBAL_RECIPIENTS:
      canSendToBoxRecipients = false;
      canSendToExplicitRecipients = false;
      break;
    case NotificationRecipientSendFlag.NORMAL:
    case undefined:
    case null:
      // all true
      break;
  }

  return {
    canSendToGlobalRecipients,
    canSendToBoxRecipients,
    canSendToExplicitRecipients
  };
}

/**
 * Returns true if the given notification is a logged-event record (`st === LOGGED_EVENT`).
 *
 * Logged-event notifications bypass the normal send pipeline entirely and are archived to the
 * day-keyed {@link NotificationLoggedEventDay} collection during cleanup.
 *
 * @param notification - The notification to check.
 * @returns True if the notification has the LOGGED_EVENT send type.
 */
export function isLoggedEventNotification(notification: Pick<Notification, 'st'>): boolean {
  return notification.st === NotificationSendType.LOGGED_EVENT;
}

// MARK: NotificationWeek
/**
 * Returns true if the notification should be archived to a {@link NotificationWeek} after delivery.
 *
 * Only notifications that can be sent to box recipients are archived (notifications restricted
 * to only explicit or only global recipients are not saved to the weekly archive). Logged-event
 * notifications are archived to {@link NotificationLoggedEventDay} instead and never to the weekly archive.
 *
 * @param notification - The notification to check.
 * @returns True if the notification should be saved to the weekly archive after delivery.
 */
export function shouldSaveNotificationToNotificationWeek(notification: Notification): boolean {
  let result = false;

  if (!isLoggedEventNotification(notification)) {
    result = allowedNotificationRecipients(notification.rf).canSendToBoxRecipients;
  }

  return result;
}

// MARK: NotificationBox
/**
 * Merges a partial update into a {@link NotificationUserNotificationBoxRecipientConfig},
 * preserving user-controlled fields (`nb`, `rm`, `ns`, `lk`, `bk`) and respecting OPT_OUT state.
 *
 * @param a - Base user box recipient config to merge into.
 * @param b - Partial update to apply on top of the base.
 * @returns The merged config with protected fields retained from `a`
 */
export function mergeNotificationUserNotificationBoxRecipientConfigs(a: NotificationUserNotificationBoxRecipientConfig, b: Partial<NotificationUserNotificationBoxRecipientConfig>): NotificationUserNotificationBoxRecipientConfig {
  return {
    ...mergeNotificationBoxRecipients(a, b),
    // retain the following states always
    f: a.f === NotificationBoxRecipientFlag.OPT_OUT ? a.f : (b.f ?? a.f), // do not override if marked OPT OUT
    nb: a.nb,
    rm: a.rm,
    ns: a.ns,
    lk: a.lk,
    bk: a.bk
  };
}

/**
 * Merges a partial update into a {@link NotificationBoxRecipient}, deeply merging the `c` (config record) field.
 *
 * @param a - Base recipient to merge into.
 * @param b - Partial recipient update to apply on top of the base.
 * @returns The merged recipient with deeply merged template config records.
 */
export function mergeNotificationBoxRecipients<T extends NotificationBoxRecipient>(a: T, b: Partial<T>): T {
  return {
    ...a,
    ...b,
    // configs should be merged/ovewritten
    c: {
      ...a.c,
      ...b.c
    }
  };
}

// MARK: NotificationBox Reference
/**
 * Input for resolving a {@link NotificationBoxDocument}, either directly or by computing its ID from a model key.
 */
export interface NotificationBoxDocumentReferencePair {
  /**
   * NotificationBoxDocument to update.
   *
   * If not provided, please provide the notificationBoxRelatedModelKey. If neither value is provided, an error will be thrown.
   */
  readonly notificationBoxDocument?: Maybe<NotificationBoxDocument>;
  /**
   * Key of the model the notification box is expected to be associated with. Used if NotificationBoxDocument is not provided already.
   */
  readonly notificationBoxRelatedModelKey?: Maybe<FirestoreModelKey>;
}

/**
 * Resolves a {@link NotificationBoxDocument} from a reference pair, loading by model key if no document is provided directly.
 *
 * @param input - Reference pair containing either a direct document or a model key to load from.
 * @param accessor - Firestore document accessor used to load the document by ID when needed.
 * @returns The resolved NotificationBoxDocument.
 * @throws {Error} When neither a document nor a model key is provided.
 */
export function loadNotificationBoxDocumentForReferencePair(input: NotificationBoxDocumentReferencePair, accessor: FirestoreDocumentAccessor<NotificationBox, NotificationBoxDocument>) {
  const { notificationBoxDocument: inputNotificationBoxDocument, notificationBoxRelatedModelKey: inputNotificationBoxRelatedModelKey } = input;
  let notificationBoxDocument: NotificationBoxDocument;

  if (inputNotificationBoxDocument != null) {
    notificationBoxDocument = inputNotificationBoxDocument;
  } else if (inputNotificationBoxRelatedModelKey) {
    const notificationBoxId = notificationBoxIdForModel(inputNotificationBoxRelatedModelKey);
    notificationBoxDocument = accessor.loadDocumentForId(notificationBoxId);
  } else {
    throw new Error('NotificationBoxDocument or NotificationBoxRelatedModelKey is required');
  }

  return notificationBoxDocument;
}
