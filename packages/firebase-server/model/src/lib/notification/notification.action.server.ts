import { findMaxDate, isSameDate, yearWeekCode } from '@dereekb/date';
import {
  type AppNotificationTaskBotScriptConfigServiceRef,
  type NotificationTaskBotDocument,
  type NotificationTaskBotOptOutsResult,
  type ReadNotificationTaskBotOptOutsParams,
  type UpdateNotificationTaskBotOptOutParams,
  type RepairAllNotificationTaskBotsResult,
  type RunNotificationTaskBotEntryParams,
  type RunNotificationTaskBotEntryResult,
  type UpdateNotificationTaskBotEntryParams,
  type UpdateNotificationTaskBotEntryResult,
  type AsyncNotificationSummaryCreateAction,
  type AsyncNotificationUserCreateAction,
  type AsyncNotificationUserUpdateAction,
  type CleanupSentNotificationsParams,
  cleanupSentNotificationsParamsType,
  type CleanupOldNotificationLoggedEventDaysParams,
  cleanupOldNotificationLoggedEventDaysParamsType,
  type CleanupOldNotificationLoggedEventDaysResult,
  type CreateNotificationBoxParams,
  createNotificationBoxParamsType,
  type CreateNotificationSummaryParams,
  createNotificationSummaryParamsType,
  type CreateNotificationUserParams,
  createNotificationUserParamsType,
  NotificationSendState,
  NotificationSendType,
  type NotificationSummary,
  type NotificationSummaryDocument,
  type NotificationUser,
  type NotificationUserDocument,
  type SendNotificationParams,
  sendNotificationParamsType,
  type SendQueuedNotificationsParams,
  sendQueuedNotificationsParamsType,
  type UpdateNotificationBoxParams,
  updateNotificationBoxParamsType,
  type UpdateNotificationBoxRecipientParams,
  updateNotificationBoxRecipientParamsType,
  type NotificationUserHealthCheckParams,
  type NotificationUserHealthCheckResult,
  type NotificationUserHealthCheckAutofixParams,
  type NotificationUserHealthCheckAutofixResult,
  type UpdateNotificationUserParams,
  updateNotificationUserParamsType,
  firestoreDummyKey,
  getDocumentSnapshotData,
  getDocumentSnapshotDataPairs,
  inferKeyFromTwoWayFlatFirestoreModelKey,
  loadDocumentsForDocumentReferencesFromValues,
  mergeNotificationBoxRecipients,
  notificationBoxRecipientTemplateConfigArrayToRecord,
  notificationSendFlagsImplyIsComplete,
  notificationSummaryIdForModel,
  notificationsPastSendAtTimeQuery,
  notificationsReadyForCleanupQuery,
  shouldSaveNotificationToNotificationWeek,
  type AsyncNotificationBoxCreateAction,
  type AsyncNotificationBoxUpdateAction,
  type CleanupSentNotificationsResult,
  type DocumentDataWithIdAndKey,
  type FirestoreContextReference,
  type FirestoreDocumentSnapshotDataPair,
  type Notification,
  type NotificationBox,
  type NotificationBoxDocument,
  type NotificationBoxRecipient,
  type NotificationDocument,
  type NotificationFirestoreCollections,
  type NotificationItem,
  type NotificationMessageInputContext,
  type NotificationSendFlags,
  type NotificationTemplateType,
  type SendNotificationResult,
  type SendQueuedNotificationsResult,
  type Transaction,
  updateNotificationRecipient,
  updateNotificationUserDefaultNotificationBoxRecipientConfig,
  updateNotificationUserNotificationBoxRecipientConfigs,
  type ResyncAllNotificationUserParams,
  type ResyncAllNotificationUsersResult,
  type ResyncNotificationUserResult,
  type ResyncNotificationUserParams,
  resyncNotificationUserParamsType,
  loadDocumentsForIds,
  notificationLoggedEventDayId,
  notificationLoggedEventDaysOlderThanQuery,
  type NotificationBoxId,
  type AppNotificationTemplateTypeInfoRecordServiceRef,
  type NotificationTemplateTypeInfo,
  type NotificationUserNotificationBoxRecipientConfig,
  iterateFirestoreDocumentSnapshotPairs,
  notificationUsersFlaggedForNeedsSyncQuery,
  effectiveNotificationBoxRecipientConfig,
  type NotificationSendEmailMessagesResult,
  type NotificationSendNotificationSummaryMessagesResult,
  type NotificationSendPushMessagesResult,
  type NotificationPushDeviceId,
  notificationTemplateTypeInfoDeliveryMethods,
  notificationTemplateTypeInfoSendsPush,
  notificationTemplateTypeInfoSendsText,
  mergeNotificationSendPushMessagesResult,
  type RegisterNotificationUserPushDeviceParams,
  type RegisterNotificationUserPushDeviceResult,
  type UpdateNotificationUserPushDeviceParams,
  type UpdateNotificationUserPushDeviceResult,
  type RemoveNotificationUserPushDeviceParams,
  type RemoveNotificationUserPushDeviceResult,
  type NotificationSendTextMessagesResult,
  mergeNotificationSendMessagesResult,
  type AsyncNotificationSummaryUpdateAction,
  type UpdateNotificationSummaryParams,
  updateNotificationSummaryParamsType,
  type NotificationMessage,
  type NotificationBoxDocumentReferencePair,
  loadNotificationBoxDocumentForReferencePair,
  type NotificationTask,
  type NotificationTaskServiceTaskHandlerCompletionType,
  type SendNotificationResultOnSendCompleteResult,
  type NotificationMessageFunctionExtrasCallbackDetails,
  updateNotificationUserNotificationSendExclusions,
  setIdAndKeyFromKeyIdRefOnDocumentData,
  calculateNsForNotificationUserNotificationBoxRecipientConfigs,
  applyExclusionsToNotificationUserNotificationBoxRecipientConfigs,
  type NotificationLoggedEventDayDocument,
  notificationExplicitOptInConfigForNotification,
  hasNotificationDeliveryMethodOptIn,
  NotificationDeliveryMethod,
  NotificationUserTextOptOutType,
  notificationUsersWithTextPhoneNumberQuery,
  notificationUsersWithStoppedTextPhoneNumberQuery,
  isNotificationUserTextPhoneNumberStopped,
  notificationUserTextOptInConfirmationPhoneNumber,
  type FirebaseAuthUserId,
  NOTIFICATION_TASK_TYPE_MAX_SEND_ATTEMPTS
} from '@dereekb/firebase';
import { assertSnapshotData, type FirebaseServerActionsContext, type FirebaseServerAuthServiceRef } from '@dereekb/firebase-server';
import { type TransformAndValidateFunctionResult } from '@dereekb/model';
import {
  UNSET_INDEX_NUMBER,
  batch,
  computeNextFreeIndexOnSortedValuesFunction,
  filterMaybeArrayValues,
  makeValuesGroupMap,
  performAsyncTasks,
  readIndexNumber,
  type Maybe,
  makeModelMap,
  removeValuesAtIndexesFromArrayCopy,
  takeFront,
  areEqualPOJOValues,
  areEqualPOJOValuesUsingPojoFilter,
  filterNullAndUndefinedValues,
  type EmailAddress,
  type E164PhoneNumber,
  asArray,
  dateOrMillisecondsToDate,
  asPromise,
  filterOnlyUndefinedValues,
  iterablesAreSetEquivalent,
  mapIdentityFunction,
  type Building,
  type Minutes,
  type Seconds
} from '@dereekb/util';
import { type InjectionToken } from '@nestjs/common';
import { addHours, addMinutes, addSeconds, hoursToMilliseconds, isFuture } from 'date-fns';
import { type NotificationTemplateServiceInstance, type NotificationTemplateServiceRef } from './notification.config.service';
import { deleteExpiredNotificationRedirectEntries } from './notification.redirect';
import { notificationBoxDoesNotExist, notificationBoxExclusionTargetInvalidError, notificationBoxRecipientDoesNotExistsError, notificationUserInvalidUidForCreateError } from './notification.error';
import {
  type CleanupStaleNotificationPushDevicesParams,
  type CleanupStaleNotificationPushDevicesResult,
  cleanupStaleNotificationPushDevicesFactory,
  registerNotificationUserPushDeviceFactory,
  removeNotificationUserPushDeviceFactory,
  updateNotificationUserPushDeviceFactory
} from './push/notification.push.device.action';
import { type NotificationSendMessagesInstance } from './notification.send';
import { type NotificationSendServiceRef } from './notification.send.service';
import { notificationUserHealthCheckAutofixFactory, notificationUserHealthCheckFactory } from './notification.healthcheck';
import { countExpandedNotificationRecipientPeople, expandNotificationRecipients, makeNewNotificationSummaryTemplate, notificationMessageFunctionWithUnlistedDeliveryMethodsWarning, updateNotificationUserNotificationBoxRecipientConfig } from './notification.util';
import { type NotificationTaskServiceRef, type NotificationTaskServiceTaskHandler } from './notification.task.service';
import { removeFromCompletionsArrayWithTaskResult } from './notification.task.service.util';
import {
  type NotificationTaskBotApiServerActionsContext,
  type NotificationTaskBotOptOutRolesReader,
  type NotificationTaskBotServerActionsContext,
  notificationTaskBotScriptConfigServiceForContext,
  readNotificationTaskBotOptOutsFactory,
  type RepairAllNotificationTaskBotsParams,
  repairAllNotificationTaskBotsFactory,
  runNotificationTaskBotEntryFactory,
  updateNotificationTaskBotEntryFactory,
  updateNotificationTaskBotOptOutFactory
} from './notification.taskbot.action.server';

/**
 * NestJS injection token for the {@link BaseNotificationServerActionsContext}, which provides
 * the foundational Firebase context, Firestore collections, and auth service needed by notification actions.
 *
 * The full {@link NotificationServerActionsContext} is assembled from this base plus additional services.
 */
export const BASE_NOTIFICATION_SERVER_ACTION_CONTEXT_TOKEN: InjectionToken = 'BASE_NOTIFICATION_SERVER_ACTION_CONTEXT';

/**
 * NestJS injection token for the fully assembled {@link NotificationServerActionsContext},
 * which adds template, send, task, and expedite services on top of the base context.
 */
export const NOTIFICATION_SERVER_ACTION_CONTEXT_TOKEN: InjectionToken = 'NOTIFICATION_SERVER_ACTION_CONTEXT';

/**
 * Minimal context providing Firebase infrastructure, Firestore notification collections,
 * auth service, and Firestore context needed by all notification server actions.
 */
export interface BaseNotificationServerActionsContext extends FirebaseServerActionsContext, NotificationFirestoreCollections, FirebaseServerAuthServiceRef, FirestoreContextReference, Partial<AppNotificationTaskBotScriptConfigServiceRef> {}

/**
 * App-level tuning for the NotificationUser delivery health check.
 *
 * Both windows are enforced by the server and counted down by the client, so an app that overrides one
 * must give the SAME value to its client (see the dbx-firebase health check config). Declaring the value
 * once in a package both sides import is the way to keep them from drifting — otherwise the UI will
 * offer a check or a test message that the server then rejects.
 */
export interface NotificationUserHealthCheckServerConfig {
  /**
   * How long a user must wait between test messages on a single delivery method.
   *
   * Defaults to {@link DEFAULT_NOTIFICATION_USER_HEALTH_CHECK_PROBE_THROTTLE_MINUTES}.
   */
  readonly probeThrottleMinutes?: Maybe<Minutes>;
  /**
   * How long a user must wait between health check runs.
   *
   * Defaults to {@link DEFAULT_NOTIFICATION_USER_HEALTH_CHECK_THROTTLE_MINUTES}.
   */
  readonly runThrottleMinutes?: Maybe<Minutes>;
  /**
   * How long a caller must wait between verifications of a check's pending probes.
   *
   * Defaults to {@link DEFAULT_NOTIFICATION_USER_HEALTH_CHECK_VERIFY_THROTTLE_SECONDS}. In seconds
   * because a verification exists to be polled while the user watches for their test message to land.
   */
  readonly verifyThrottleSeconds?: Maybe<Seconds>;
}

/**
 * Reference to a {@link NotificationUserHealthCheckServerConfig}.
 */
export interface NotificationUserHealthCheckServerConfigRef {
  /**
   * Tuning for the delivery health check. Every field falls back to the library default when absent.
   */
  readonly notificationUserHealthCheckConfig?: Maybe<NotificationUserHealthCheckServerConfig>;
}

/**
 * Full context for notification server actions, extending the base with template resolution,
 * send channel orchestration, task dispatch, and expedite services.
 */
export interface NotificationServerActionsContext extends BaseNotificationServerActionsContext, AppNotificationTemplateTypeInfoRecordServiceRef, NotificationTemplateServiceRef, NotificationSendServiceRef, NotificationTaskServiceRef, NotificationUserHealthCheckServerConfigRef {}

/**
 * Input for {@link NotificationServerActions.applyNotificationUserTextOptOut}.
 */
export interface ApplyNotificationUserTextOptOutParams {
  /**
   * The phone number that replied.
   */
  readonly phoneNumber: E164PhoneNumber;
  /**
   * Whether the number replied STOP or START.
   */
  readonly type: NotificationUserTextOptOutType;
}

/**
 * Result of {@link NotificationServerActions.applyNotificationUserTextOptOut}.
 */
export interface ApplyNotificationUserTextOptOutResult {
  readonly phoneNumber: E164PhoneNumber;
  readonly type: NotificationUserTextOptOutType;
  /**
   * The NotificationUsers the reply was applied to.
   */
  readonly notificationUserIds: FirebaseAuthUserId[];
}

/**
 * Abstract service class defining all server-side notification CRUD and delivery actions.
 *
 * This is the central API surface for the notification system's backend. It provides:
 *
 * - **User management**: create/update {@link NotificationUser} records, resync user preferences
 * - **Box management**: create/update {@link NotificationBox} containers and their recipients
 * - **Summary management**: create/update {@link NotificationSummary} for in-app notification feeds
 * - **Send pipeline**: send individual notifications, process queued notifications, and clean up sent ones
 *
 * Each method follows the transform-and-validate pattern: params are validated first,
 * then a curried function is returned that operates on the target document.
 *
 * @see {@link notificationServerActions} for the concrete implementation factory.
 */
export abstract class NotificationServerActions {
  abstract createNotificationUser(params: CreateNotificationUserParams): AsyncNotificationUserCreateAction<CreateNotificationUserParams>;
  abstract updateNotificationUser(params: UpdateNotificationUserParams): AsyncNotificationUserUpdateAction<UpdateNotificationUserParams>;
  abstract resyncNotificationUser(params: ResyncNotificationUserParams): Promise<TransformAndValidateFunctionResult<ResyncNotificationUserParams, (notificationUserDocument: NotificationUserDocument) => Promise<ResyncNotificationUserResult>>>;
  abstract resyncAllNotificationUsers(params?: ResyncAllNotificationUserParams): Promise<ResyncAllNotificationUsersResult>;
  abstract applyNotificationUserTextOptOut(params: ApplyNotificationUserTextOptOutParams): Promise<ApplyNotificationUserTextOptOutResult>;
  /**
   * Registers the caller's browser as a push device. The returned function takes the acting uid and throws unless it is the NotificationUser's own.
   */
  abstract registerNotificationUserPushDevice(
    params: RegisterNotificationUserPushDeviceParams
  ): Promise<TransformAndValidateFunctionResult<RegisterNotificationUserPushDeviceParams, (notificationUserDocument: NotificationUserDocument, actingUid: Maybe<FirebaseAuthUserId>) => Promise<RegisterNotificationUserPushDeviceResult>>>;
  /**
   * Refreshes one of the caller's push devices. The returned function takes the acting uid and throws unless it is the NotificationUser's own.
   */
  abstract updateNotificationUserPushDevice(params: UpdateNotificationUserPushDeviceParams): Promise<TransformAndValidateFunctionResult<UpdateNotificationUserPushDeviceParams, (notificationUserDocument: NotificationUserDocument, actingUid: Maybe<FirebaseAuthUserId>) => Promise<UpdateNotificationUserPushDeviceResult>>>;
  /**
   * Removes one of the user's push devices. Idempotent. The API layer decides who may call it (owner or admin).
   */
  abstract removeNotificationUserPushDevice(params: RemoveNotificationUserPushDeviceParams): Promise<TransformAndValidateFunctionResult<RemoveNotificationUserPushDeviceParams, (notificationUserDocument: NotificationUserDocument) => Promise<RemoveNotificationUserPushDeviceResult>>>;
  /**
   * Removes push devices not refreshed for a long time. Schedule it with the app's notification maintenance tasks.
   */
  abstract cleanupStaleNotificationPushDevices(params?: Maybe<CleanupStaleNotificationPushDevicesParams>): () => Promise<CleanupStaleNotificationPushDevicesResult>;
  abstract notificationUserHealthCheck(params: NotificationUserHealthCheckParams): Promise<TransformAndValidateFunctionResult<NotificationUserHealthCheckParams, (notificationUserDocument: NotificationUserDocument) => Promise<NotificationUserHealthCheckResult>>>;
  abstract notificationUserHealthCheckAutofix(params: NotificationUserHealthCheckAutofixParams): Promise<TransformAndValidateFunctionResult<NotificationUserHealthCheckAutofixParams, (notificationUserDocument: NotificationUserDocument) => Promise<NotificationUserHealthCheckAutofixResult>>>;
  abstract createNotificationSummary(params: CreateNotificationSummaryParams): AsyncNotificationSummaryCreateAction<CreateNotificationSummaryParams>;
  abstract updateNotificationSummary(params: UpdateNotificationSummaryParams): AsyncNotificationSummaryUpdateAction<UpdateNotificationSummaryParams>;
  abstract createNotificationBox(params: CreateNotificationBoxParams): AsyncNotificationBoxCreateAction<CreateNotificationBoxParams>;
  abstract updateNotificationBox(params: UpdateNotificationBoxParams): AsyncNotificationBoxUpdateAction<UpdateNotificationBoxParams>;
  abstract updateNotificationBoxRecipient(params: UpdateNotificationBoxRecipientParams): AsyncNotificationBoxUpdateAction<UpdateNotificationBoxRecipientParams>;
  abstract sendNotification(params: SendNotificationParams): Promise<TransformAndValidateFunctionResult<SendNotificationParams, (notificationDocument: NotificationDocument) => Promise<SendNotificationResult>>>;
  abstract sendQueuedNotifications(params: SendQueuedNotificationsParams): Promise<TransformAndValidateFunctionResult<SendQueuedNotificationsParams, (sendQueuedNotificationsInput?: Maybe<SendQueuedNotificationsInput>) => Promise<SendQueuedNotificationsResult>>>;
  abstract cleanupSentNotifications(params: CleanupSentNotificationsParams): Promise<TransformAndValidateFunctionResult<CleanupSentNotificationsParams, () => Promise<CleanupSentNotificationsResult>>>;
  abstract cleanupOldNotificationLoggedEventDays(params: CleanupOldNotificationLoggedEventDaysParams): Promise<TransformAndValidateFunctionResult<CleanupOldNotificationLoggedEventDaysParams, () => Promise<CleanupOldNotificationLoggedEventDaysResult>>>;
  abstract updateNotificationTaskBotEntry(params: UpdateNotificationTaskBotEntryParams): Promise<TransformAndValidateFunctionResult<UpdateNotificationTaskBotEntryParams, (notificationTaskBotDocument: NotificationTaskBotDocument) => Promise<UpdateNotificationTaskBotEntryResult>>>;
  abstract runNotificationTaskBotEntry(params: RunNotificationTaskBotEntryParams): Promise<TransformAndValidateFunctionResult<RunNotificationTaskBotEntryParams, (notificationTaskBotDocument: NotificationTaskBotDocument) => Promise<RunNotificationTaskBotEntryResult>>>;
  abstract readNotificationTaskBotOptOuts(params: ReadNotificationTaskBotOptOutsParams): Promise<TransformAndValidateFunctionResult<ReadNotificationTaskBotOptOutsParams, (rolesReader: NotificationTaskBotOptOutRolesReader) => Promise<NotificationTaskBotOptOutsResult>>>;
  abstract updateNotificationTaskBotOptOut(params: UpdateNotificationTaskBotOptOutParams): Promise<TransformAndValidateFunctionResult<UpdateNotificationTaskBotOptOutParams, (rolesReader: NotificationTaskBotOptOutRolesReader) => Promise<NotificationTaskBotOptOutsResult>>>;
  abstract repairAllNotificationTaskBots(params?: Maybe<RepairAllNotificationTaskBotsParams>): Promise<RepairAllNotificationTaskBotsResult>;
}

/**
 * Creates a concrete {@link NotificationServerActions} implementation by wiring each action
 * to its factory function using the provided context.
 *
 * @param context - The fully assembled notification server actions context.
 * @returns A fully wired {@link NotificationServerActions} instance.
 *
 * @example
 * ```ts
 * const actions = notificationServerActions(context);
 * const sendFn = await actions.sendNotification({ key: notificationKey });
 * const result = await sendFn(notificationDocument);
 * ```
 */
export function notificationServerActions(context: NotificationServerActionsContext): NotificationServerActions {
  const sendNotification = sendNotificationFactory(context);
  const notificationTaskBotContext: NotificationTaskBotServerActionsContext = { ...context, ...notificationTaskBotScriptConfigServiceForContext(context) };
  const notificationTaskBotApiContext: NotificationTaskBotApiServerActionsContext = { ...notificationTaskBotContext, firebaseServerActionTransformFunctionFactory: context.firebaseServerActionTransformFunctionFactory, sendNotification };

  return {
    createNotificationUser: createNotificationUserFactory(context),
    updateNotificationUser: updateNotificationUserFactory(context),
    resyncNotificationUser: resyncNotificationUserFactory(context),
    resyncAllNotificationUsers: resyncAllNotificationUsersFactory(context),
    applyNotificationUserTextOptOut: applyNotificationUserTextOptOutFactory(context),
    registerNotificationUserPushDevice: registerNotificationUserPushDeviceFactory(context),
    updateNotificationUserPushDevice: updateNotificationUserPushDeviceFactory(context),
    removeNotificationUserPushDevice: removeNotificationUserPushDeviceFactory(context),
    cleanupStaleNotificationPushDevices: cleanupStaleNotificationPushDevicesFactory(context),
    notificationUserHealthCheck: notificationUserHealthCheckFactory(context),
    notificationUserHealthCheckAutofix: notificationUserHealthCheckAutofixFactory(context),
    createNotificationSummary: createNotificationSummaryFactory(context),
    updateNotificationSummary: updateNotificationSummaryFactory(context),
    createNotificationBox: createNotificationBoxFactory(context),
    updateNotificationBox: updateNotificationBoxFactory(context),
    updateNotificationBoxRecipient: updateNotificationBoxRecipientFactory(context),
    sendNotification,
    sendQueuedNotifications: sendQueuedNotificationsFactory(context),
    cleanupSentNotifications: cleanupSentNotificationsFactory(context),
    cleanupOldNotificationLoggedEventDays: cleanupOldNotificationLoggedEventDaysFactory(context),
    updateNotificationTaskBotEntry: updateNotificationTaskBotEntryFactory(notificationTaskBotApiContext),
    runNotificationTaskBotEntry: runNotificationTaskBotEntryFactory(notificationTaskBotApiContext),
    readNotificationTaskBotOptOuts: readNotificationTaskBotOptOutsFactory(notificationTaskBotApiContext),
    updateNotificationTaskBotOptOut: updateNotificationTaskBotOptOutFactory(notificationTaskBotApiContext),
    repairAllNotificationTaskBots: repairAllNotificationTaskBotsFactory(notificationTaskBotContext)
  };
}

// MARK: Actions
/**
 * Factory for the `createNotificationUser` action.
 *
 * Idempotent: when the {@link NotificationUser} already exists it is returned unchanged. Otherwise validates
 * the UID exists in Firebase Auth, then creates a new document with empty default and global configs.
 * Throws if the UID is not found in Auth.
 *
 * @param context - The notification server actions context with auth and collection access.
 * @returns A transform-and-validate function that returns the (possibly new) notification user document.
 */
export function createNotificationUserFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationUserCollection, authService } = context;

  return firebaseServerActionTransformFunctionFactory(createNotificationUserParamsType, async (params) => {
    const { uid } = params;

    return async () => {
      await firestoreContext.runTransaction(async (transaction) => {
        const notificationUserDocumentInTransaction = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentForId(uid);
        const exists = await notificationUserDocumentInTransaction.exists();

        if (!exists) {
          // assert they exist in the auth system
          const userContext = authService.userContext(uid);
          const userExistsInAuth = await userContext.exists();

          if (!userExistsInAuth) {
            throw notificationUserInvalidUidForCreateError(uid);
          }

          const newUserTemplate: NotificationUser = {
            uid,
            x: [],
            bc: [],
            b: [],
            dc: {
              c: {}
            },
            gc: {
              c: {}
            }
          };

          await notificationUserDocumentInTransaction.create(newUserTemplate);
        }
      });

      return notificationUserCollection.documentAccessor().loadDocumentForId(uid);
    };
  });
}

/**
 * Whether two NotificationUser settings values (`gc`, `dc` or `bc`) hold the same settings.
 *
 * A null or undefined key reads the same as a missing one: a value read back from Firestore omits the keys a freshly built config carries as
 * undefined, so a plain {@link areEqualPOJOValues} check would report every resave as a change.
 *
 * @param a - The stored value.
 * @param b - The next value.
 * @returns True when both hold the same settings.
 */
function notificationUserSettingsAreEqual<T extends object>(a: T, b: T): boolean {
  return areEqualPOJOValuesUsingPojoFilter(a, b, filterNullAndUndefinedValues);
}

/**
 * Factory for the `updateNotificationUser` action.
 *
 * Updates a {@link NotificationUser}'s default config (`dc`), global config (`gc`), and/or
 * box configs (`bc`). The global config is applied live at send time, so only a change to its lock
 * flag (`lk`) marks the box configs for sync.
 *
 * Records SMS consent (`gc.tcat`) when the global config first opts in to text messages for a template type that sends texts (one that lists
 * TEXT, see `notificationTemplateTypeInfoSendsText()`). An opt-in to any other type is kept but is not consent. See {@link hasNotificationDeliveryMethodOptIn}.
 *
 * Stamps `cuat` when the update actually changes a value of `gc`, `dc` or a `bc` entry, so a stored health check (`hc`) whose last full
 * run is older reads as out of date. See `notificationHealthCheckOutOfDateReason()`.
 *
 * The stopped numbers (`tso`) are server-managed and never read from the params. An opt-out belongs to the number, so when the texting
 * number (`gc.t`) changes to a number another NotificationUser already stopped, it is added to this user's `tso` too.
 *
 * Box config changes are flagged for sync (`ns`) and reach their NotificationBoxes on the next resync. When `resync` is set and the update
 * leaves configs flagged, the user's resync runs right after the update (see {@link resyncNotificationUserDocumentFactory}). That sync is
 * best-effort: a failure is logged and the configs stay flagged for the next resync.
 *
 * Texts an opt-in confirmation through the text send service's `sendTextOptInConfirmation`, when configured, after the update commits (and
 * after any resync). It is sent when the update opts the global config in to texts for a type that sends them (the change that records `gc.tcat`), or changes the
 * texting number (`gc.t`) while opted in, regardless of who saved the change. It is skipped for a stopped number (`tso`), including a stop
 * inherited by this update. See {@link notificationUserTextOptInConfirmationPhoneNumber}. Sending is best-effort: a failure is logged and
 * never fails the update. A re-opt-in by texting START goes through `applyNotificationUserTextOptOut`, which sends no confirmation, since
 * Twilio already replies to START.
 *
 * @param context - The notification server actions context with Firestore and collection access.
 * @returns A transform-and-validate function that updates an existing notification user document.
 */
export function updateNotificationUserFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationUserCollection, appNotificationTemplateTypeInfoRecordService, notificationSendService } = context;
  const resyncNotificationUserDocument = resyncNotificationUserDocumentFactory(context);

  // only an opt-in to a template type that sends texts counts as SMS consent
  const textTemplateTypes = appNotificationTemplateTypeInfoRecordService
    .getAllKnownTemplateTypeInfo()
    .filter(notificationTemplateTypeInfoSendsText)
    .map((x) => x.type);

  return firebaseServerActionTransformFunctionFactory(updateNotificationUserParamsType, async (params) => {
    const { gc: inputGc, dc: inputDc, bc: inputBc, resync } = params;

    return async (notificationUserDocument: NotificationUserDocument) => {
      let needsSync = false;
      let textOptInConfirmationPhoneNumber: Maybe<E164PhoneNumber>;

      // an opt-out belongs to the number, so check whether the new texting number was already stopped by another user
      const inputTextPhoneNumber = inputGc?.t;
      const inputTextPhoneNumberIsStopped = inputTextPhoneNumber != null && (await notificationUserCollection.queryDocument(notificationUsersWithStoppedTextPhoneNumberQuery(inputTextPhoneNumber)).getFirstDoc()) != null;

      await firestoreContext.runTransaction(async (transaction) => {
        const notificationUserDocumentInTransaction = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(notificationUserDocument);
        const notificationUser = await assertSnapshotData(notificationUserDocumentInTransaction);

        const updateTemplate: Partial<NotificationUser> = {};

        const allKnownNotificationTypes = appNotificationTemplateTypeInfoRecordService.getAllKnownTemplateTypes();

        // whether the user's notification settings actually changed, which marks a stored health check out of date
        let configChanged = false;

        if (inputDc != null) {
          const nextDc = updateNotificationUserDefaultNotificationBoxRecipientConfig(notificationUser.dc, inputDc, allKnownNotificationTypes);
          updateTemplate.dc = nextDc;
          configChanged = !notificationUserSettingsAreEqual(notificationUser.dc, nextDc);
        }

        if (inputGc != null) {
          let nextGc = updateNotificationUserDefaultNotificationBoxRecipientConfig(notificationUser.gc, inputGc, allKnownNotificationTypes);

          // record SMS consent when the user opts in to text messages for a template type that sends texts
          if (!hasNotificationDeliveryMethodOptIn(notificationUser.gc, NotificationDeliveryMethod.TEXT, textTemplateTypes) && hasNotificationDeliveryMethodOptIn(nextGc, NotificationDeliveryMethod.TEXT, textTemplateTypes)) {
            nextGc = { ...nextGc, tcat: new Date() };
          }

          if (!notificationUserSettingsAreEqual(notificationUser.gc, nextGc)) {
            updateTemplate.gc = nextGc;
            configChanged = true;

            // inherit the stop when the texting number changes to a number another user stopped
            if (inputTextPhoneNumberIsStopped && nextGc.t === inputTextPhoneNumber && notificationUser.gc.t !== inputTextPhoneNumber && !isNotificationUserTextPhoneNumberStopped(notificationUser, inputTextPhoneNumber)) {
              updateTemplate.tso = [...(notificationUser.tso ?? []), inputTextPhoneNumber];
            }

            // gc is applied live at send time, so only a lock change needs to be synced to the boxes
            if (Boolean(notificationUser.gc.lk) !== Boolean(nextGc.lk)) {
              updateTemplate.bc = notificationUser.bc.map((currentConfig) => {
                let updatedConfig = currentConfig;

                // check item isn't already marked for sync or marked as removed
                if (currentConfig.ns !== true && currentConfig.rm !== true) {
                  updatedConfig = { ...currentConfig, ns: true };
                }

                return updatedConfig;
              });
            }
          }
        }

        if (inputBc != null) {
          const updateTemplateBc = updateNotificationUserNotificationBoxRecipientConfigs(updateTemplate.bc ?? notificationUser.bc, inputBc, appNotificationTemplateTypeInfoRecordService);

          if (updateTemplateBc != null) {
            // re-apply exclusions to the updated configs
            const withExclusions = applyExclusionsToNotificationUserNotificationBoxRecipientConfigs({
              notificationUser,
              bc: updateTemplateBc,
              recalculateNs: false
            });

            configChanged = configChanged || !notificationUserSettingsAreEqual(notificationUser.bc, withExclusions.bc);
            updateTemplate.bc = withExclusions.bc;
            updateTemplate.b = updateTemplateBc.map((x) => x.nb);
          }
        }

        // if bc is being updated, then also update ns
        if (updateTemplate.bc != null) {
          updateTemplate.ns = calculateNsForNotificationUserNotificationBoxRecipientConfigs(updateTemplate.bc);
        }

        // assigned on every attempt, like the other values, since the transaction may retry
        if (configChanged) {
          updateTemplate.cuat = new Date();
        }

        // assigned on every attempt, since the transaction may retry
        needsSync = (updateTemplate.ns ?? notificationUser.ns) === true;
        textOptInConfirmationPhoneNumber = updateTemplate.gc == null ? undefined : notificationUserTextOptInConfirmationPhoneNumber({ previous: notificationUser, next: { gc: updateTemplate.gc, tso: updateTemplate.tso ?? notificationUser.tso }, textTemplateTypes });

        await notificationUserDocumentInTransaction.update(updateTemplate);
      });

      if (resync && needsSync) {
        try {
          await resyncNotificationUserDocument(notificationUserDocument);
        } catch (e) {
          // the update is already committed; the configs stay flagged for the next resync
          console.error('updateNotificationUser(): failed to resync the notification user after the update.', e);
        }
      }

      if (textOptInConfirmationPhoneNumber != null) {
        // read at call time, since the text send service may be swapped at runtime
        const sendTextOptInConfirmation = notificationSendService.textSendService?.sendTextOptInConfirmation;

        if (sendTextOptInConfirmation != null) {
          try {
            await sendTextOptInConfirmation({ uid: notificationUserDocument.id, to: textOptInConfirmationPhoneNumber });
          } catch (e) {
            // the update is already committed; never log the phone number
            console.error('updateNotificationUser(): failed to send the text opt-in confirmation.', e);
          }
        }
      }

      return notificationUserDocument;
    };
  });
}

const MAX_NOTIFICATION_BOXES_TO_UPDATE_PER_BATCH = 50;

/**
 * Creates a function that re-synchronizes a single {@link NotificationUser}'s box configs by iterating through
 * entries flagged with `ns=true` (needs-sync), loading the corresponding {@link NotificationBox},
 * and merging the user's preferences back into the box's recipient list. Handles removed entries
 * and cleans up stale box references.
 *
 * Used by {@link resyncNotificationUserFactory}, {@link resyncAllNotificationUsersFactory}, and by {@link updateNotificationUserFactory} when the update asks to resync.
 *
 * @param context - Provides Firestore and collection access for the resync.
 * @returns A function that resyncs the given notification user document's box configurations.
 */
export function resyncNotificationUserDocumentFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, notificationBoxCollection, notificationUserCollection, appNotificationTemplateTypeInfoRecordService } = context;

  return async (notificationUserDocument: NotificationUserDocument): Promise<ResyncNotificationUserResult> => {
    // run updates in batches

    interface ResyncNotificationUserBatchResult {
      readonly notificationBoxesUpdatedInBatch: number;
      readonly hasMoreNotificationBoxesToSync: boolean;
    }

    let notificationBoxesUpdated = 0;
    let hasMoreNotificationBoxesToSync = true;

    while (hasMoreNotificationBoxesToSync) {
      const batchResult = await firestoreContext.runTransaction(async (transaction) => {
        const notificationUserDocumentInTransaction = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(notificationUserDocument);
        const notificationUser = await assertSnapshotData(notificationUserDocumentInTransaction);
        const { gc } = notificationUser;

        const notificationBoxConfigsToSync = notificationUser.bc.filter((x) => x.ns);
        const notificationBoxConfigsToSyncInThisBatch = takeFront(notificationBoxConfigsToSync, MAX_NOTIFICATION_BOXES_TO_UPDATE_PER_BATCH);

        /**
         * These are the actual number of NotificationBox values that had recipients updated.
         */
        let notificationBoxesUpdatedInBatch = 0;
        let hasUnsyncedNotificationBoxConfigs = false;

        if (notificationBoxConfigsToSyncInThisBatch.length > 0) {
          const notificationBoxConfigsToSyncInThisBatchMap = makeModelMap(notificationBoxConfigsToSyncInThisBatch, (x) => x.nb);

          const notificationBoxIdsToSyncInThisBatch = Array.from(notificationBoxConfigsToSyncInThisBatchMap.keys()) as string[];

          const notificationBoxDocuments = loadDocumentsForIds(notificationBoxCollection.documentAccessorForTransaction(transaction), notificationBoxIdsToSyncInThisBatch);
          const notificationBoxDocumentSnapshotDataPairs = await getDocumentSnapshotDataPairs(notificationBoxDocuments);

          const notificationBoxConfigsToRemoveFromNotificationUser = new Set<NotificationBoxId>();
          const notificationUserNotificationBoxConfigsToMarkAsRemoved = new Set<NotificationBoxId>();
          const nextRecipientsMap = new Map<NotificationBoxId, Maybe<NotificationBoxRecipient>>();

          // update each NotificationBoxDocument
          await performAsyncTasks(notificationBoxDocumentSnapshotDataPairs, async (notificationBoxDocumentSnapshotDataPair) => {
            const { data: notificationBox, document } = notificationBoxDocumentSnapshotDataPair;
            const nb: NotificationBoxId = document.id;

            const notificationUserNotificationBoxConfig = notificationBoxConfigsToSyncInThisBatchMap.get(nb) as NotificationUserNotificationBoxRecipientConfig; // always exists

            if (notificationBox) {
              // update in the NotificationBox
              const recipientIndex = notificationBox.r.findIndex((x) => x.uid === notificationUser.uid);

              let r: NotificationBoxRecipient[] | undefined;

              if (recipientIndex === -1) {
                // if they are not in the NotificationBox, then mark them as removed on the user
                notificationUserNotificationBoxConfigsToMarkAsRemoved.add(nb);
              } else if (notificationUserNotificationBoxConfig.rm) {
                // remove from the notification box if it is flagged
                r = removeValuesAtIndexesFromArrayCopy(notificationBox.r, recipientIndex);
              } else {
                const { m } = notificationBox;
                const recipient = notificationBox.r[recipientIndex];

                const nextRecipient: NotificationBoxRecipient = effectiveNotificationBoxRecipientConfig({
                  uid: notificationUser.uid,
                  m,
                  appNotificationTemplateTypeInfoRecordService,
                  gc,
                  boxConfig: notificationUserNotificationBoxConfig,
                  recipient
                });

                const recipientHasChange = !areEqualPOJOValues(nextRecipient, recipient);

                // only update recipients if the next/new recipient is not equal to the existing one
                if (recipientHasChange) {
                  r = [...notificationBox.r];
                  r[recipientIndex] = nextRecipient;
                  nextRecipientsMap.set(nb, nextRecipient);
                } else {
                  nextRecipientsMap.set(nb, recipient);
                }
              }

              // update recipients if needed
              if (r != null) {
                await document.update({ r });
                notificationBoxesUpdatedInBatch += 1;
              }
            } else {
              // if the entire NotificationBox no longer exists, flag to remove it from the user as a cleanup measure
              notificationBoxConfigsToRemoveFromNotificationUser.add(nb);
            }
          });

          // Update the NotificationUser
          const notificationBoxIdsSynced = new Set(notificationBoxIdsToSyncInThisBatch);

          // start nextConfigs off as a new array with none of the sync'd ids
          const nextConfigs = notificationBoxConfigsToSyncInThisBatch.filter((x) => !notificationBoxIdsSynced.has(x.nb));

          notificationBoxIdsToSyncInThisBatch.forEach((nb) => {
            let nextConfig: Maybe<Building<NotificationUserNotificationBoxRecipientConfig>>;

            if (notificationBoxConfigsToRemoveFromNotificationUser.has(nb)) {
              // do nothing, as it should be removed
            } else {
              const existingConfig = notificationBoxConfigsToSyncInThisBatchMap.get(nb) as NotificationUserNotificationBoxRecipientConfig;

              if (notificationUserNotificationBoxConfigsToMarkAsRemoved.has(nb) || existingConfig.rm) {
                // if the recipient was being removed or is marked as removed, then update the config to confirm removal
                nextConfig = {
                  ...existingConfig,
                  nb,
                  rm: true,
                  i: UNSET_INDEX_NUMBER
                };
              } else {
                // else, use the updated recipient and keep/copy the
                const updatedRecipient = nextRecipientsMap.get(nb) as NotificationBoxRecipient;

                nextConfig = {
                  ...existingConfig,
                  nb,
                  rm: false, // mark as not removed
                  i: updatedRecipient.i
                };
              }
            }

            if (nextConfig != null) {
              nextConfig.ns = false; // mark as synced
              nextConfigs.push(nextConfig as NotificationUserNotificationBoxRecipientConfig);
            }
          });

          const ns = nextConfigs.some((x) => x.ns);
          await notificationUserDocumentInTransaction.update({ bc: nextConfigs, ns });
          hasUnsyncedNotificationBoxConfigs = ns;
        }

        const batchResult: ResyncNotificationUserBatchResult = {
          hasMoreNotificationBoxesToSync: hasUnsyncedNotificationBoxConfigs,
          notificationBoxesUpdatedInBatch
        };

        return batchResult;
      });

      hasMoreNotificationBoxesToSync = batchResult.hasMoreNotificationBoxesToSync;
      notificationBoxesUpdated += batchResult.notificationBoxesUpdatedInBatch;
    }

    const result: ResyncNotificationUserResult = {
      notificationBoxesUpdated
    };

    return result;
  };
}

/**
 * Factory for the `resyncNotificationUser` action.
 *
 * Re-synchronizes a single {@link NotificationUser}'s box configs. See {@link resyncNotificationUserDocumentFactory}.
 *
 * @param context - The notification server actions context with Firestore and collection access.
 * @returns A transform-and-validate function that resyncs a notification user's box configurations.
 */
export function resyncNotificationUserFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory } = context;
  const resyncNotificationUserDocument = resyncNotificationUserDocumentFactory(context);

  return firebaseServerActionTransformFunctionFactory(resyncNotificationUserParamsType, async () => resyncNotificationUserDocument);
}

/**
 * Factory for the `resyncAllNotificationUsers` action.
 *
 * Batch-processes all {@link NotificationUser} documents flagged for sync by querying
 * for entries with `ns=true`, then calling the resync logic for each in parallel
 * (up to 5 concurrent tasks). Loops until no more flagged users are found.
 *
 * @param context - The notification server actions context with collection access.
 * @returns An async function that resyncs all flagged notification users and returns aggregate results.
 */
export function resyncAllNotificationUsersFactory(context: NotificationServerActionsContext) {
  const { notificationUserCollection } = context;
  const resyncNotificationUserDocument = resyncNotificationUserDocumentFactory(context);

  return async () => {
    let notificationBoxesUpdated = 0;

    const iterateResult = await iterateFirestoreDocumentSnapshotPairs({
      documentAccessor: notificationUserCollection.documentAccessor(),
      iterateSnapshotPair: async (snapshotPair) => {
        const { document: notificationUserDocument } = snapshotPair;

        const result = await resyncNotificationUserDocument(notificationUserDocument);
        notificationBoxesUpdated += result.notificationBoxesUpdated;
      },
      constraintsFactory: () => notificationUsersFlaggedForNeedsSyncQuery(),
      snapshotsPerformTasksConfig: {
        // prevent NotificationUsers with the same NotificationBoxes from being updated/sync'd at the same time
        nonConcurrentTaskKeyFactory: (x) => {
          const notificationBoxIdsToSync: NotificationBoxId[] = x
            .data()
            .bc.filter((x) => x.ns)
            .map((x) => x.nb);
          return notificationBoxIdsToSync;
        }
      },
      queryFactory: notificationUserCollection,
      batchSize: undefined,
      performTasksConfig: {
        maxParallelTasks: 10
      }
    });

    const result: ResyncAllNotificationUsersResult = {
      notificationUsersResynced: iterateResult.totalSnapshotsVisited,
      notificationBoxesUpdated
    };

    return result;
  };
}

/**
 * Factory for the `applyNotificationUserTextOptOut` action.
 *
 * Syncs a STOP or START reply to a text back to the {@link NotificationUser}s it came from. See `NotificationUser.tso`.
 * - STOP: adds the number to `tso` on every NotificationUser whose texting number (`gc.t`) is that number. Idempotent.
 * - START: removes the number from `tso` on every NotificationUser that stopped it, and re-records text consent (`gc.tcat`) for those
 *   whose texting number is still that number.
 *
 * @param context - The notification server actions context with Firestore and collection access.
 * @returns An async function that applies the reply and returns the ids of the NotificationUsers it was applied to.
 */
export function applyNotificationUserTextOptOutFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, notificationUserCollection } = context;

  return async (params: ApplyNotificationUserTextOptOutParams): Promise<ApplyNotificationUserTextOptOutResult> => {
    const { phoneNumber, type } = params;
    let notificationUserIds: FirebaseAuthUserId[];

    if (type === NotificationUserTextOptOutType.STOP) {
      const notificationUserDocuments = await notificationUserCollection.queryDocument(notificationUsersWithTextPhoneNumberQuery(phoneNumber)).getDocs();

      await performAsyncTasks(notificationUserDocuments, (notificationUserDocument) => notificationUserDocument.arrayUpdate({ union: { tso: [phoneNumber] } }), { maxParallelTasks: 10, throwError: true });
      notificationUserIds = notificationUserDocuments.map((x) => x.id);
    } else {
      const notificationUserDocuments = await notificationUserCollection.queryDocument(notificationUsersWithStoppedTextPhoneNumberQuery(phoneNumber)).getDocs();

      await performAsyncTasks(
        notificationUserDocuments,
        (notificationUserDocument) =>
          firestoreContext.runTransaction(async (transaction) => {
            const notificationUserDocumentInTransaction = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(notificationUserDocument);
            const notificationUser = await assertSnapshotData(notificationUserDocumentInTransaction);

            await notificationUserDocumentInTransaction.arrayUpdate({ remove: { tso: [phoneNumber] } });

            // the number opted back in, so re-record consent for the users that still text it
            if (notificationUser.gc.t === phoneNumber) {
              await notificationUserDocumentInTransaction.update({ gc: { ...notificationUser.gc, tcat: new Date() } });
            }
          }),
        { maxParallelTasks: 10, throwError: true }
      );

      notificationUserIds = notificationUserDocuments.map((x) => x.id);
    }

    const result: ApplyNotificationUserTextOptOutResult = {
      phoneNumber,
      type,
      notificationUserIds
    };

    return result;
  };
}

/**
 * Factory for the `createNotificationSummary` action.
 *
 * Creates a new {@link NotificationSummary} document for a model, generating the summary ID
 * from the model key and initializing it with a blank template.
 *
 * @param context - The notification server actions context with collection access.
 * @returns A transform-and-validate function that creates a new notification summary document.
 */
export function createNotificationSummaryFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory, notificationSummaryCollection } = context;

  return firebaseServerActionTransformFunctionFactory(createNotificationSummaryParamsType, async (params) => {
    const { model } = params;

    return async () => {
      const notificationSummaryId = notificationSummaryIdForModel(model);
      const notificationSummaryDocument: NotificationSummaryDocument = notificationSummaryCollection.documentAccessor().loadDocumentForId(notificationSummaryId);

      const newSummaryTemplate: NotificationSummary = makeNewNotificationSummaryTemplate(model);
      await notificationSummaryDocument.create(newSummaryTemplate);
      return notificationSummaryDocument;
    };
  });
}

/**
 * Factory for the `updateNotificationSummary` action.
 *
 * Updates an existing {@link NotificationSummary} document's owner or setup flag.
 * Runs within a Firestore transaction to ensure consistency.
 *
 * @param context - The notification server actions context.
 * @returns A transform-and-validate function that updates an existing notification summary document.
 */
export function updateNotificationSummaryFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory } = context;

  return firebaseServerActionTransformFunctionFactory(updateNotificationSummaryParamsType, async (params) => {
    const { setReadAtTime, flagAllRead } = params;

    return async (notificationSummaryDocument: NotificationSummaryDocument) => {
      let updateTemplate: Maybe<Partial<NotificationSummary>>;

      if (setReadAtTime != null) {
        updateTemplate = { rat: setReadAtTime };
      } else if (flagAllRead === true) {
        updateTemplate = { rat: new Date() };
      }

      if (updateTemplate != null) {
        await notificationSummaryDocument.update(updateTemplate);
      }

      return notificationSummaryDocument;
    };
  });
}

/**
 * Used for creating a new NotificationBox within a transaction.
 *
 * Used for new models.
 */
export interface CreateNotificationBoxInTransactionInput extends NotificationBoxDocumentReferencePair {
  /**
   * Now date to use.
   */
  readonly now?: Maybe<Date>;
  /**
   * If true, skips calling create
   */
  readonly skipCreate?: Maybe<boolean>;
}

/**
 * Factory that creates a {@link NotificationBox} within a Firestore transaction.
 *
 * Checks for existing boxes and throws if one already exists for the model.
 * Also syncs initial recipients with their corresponding {@link NotificationUser} documents.
 *
 * @param context - The base notification server actions context with collection access.
 * @returns An async function that creates a notification box within a transaction and returns the document and template.
 */
export function createNotificationBoxInTransactionFactory(context: BaseNotificationServerActionsContext) {
  const { notificationBoxCollection } = context;

  return async (params: CreateNotificationBoxInTransactionInput, transaction: Transaction) => {
    const { now: inputNow, skipCreate } = params;
    const now = inputNow ?? new Date();

    const notificationBoxDocument: NotificationBoxDocument = loadNotificationBoxDocumentForReferencePair(params, notificationBoxCollection.documentAccessorForTransaction(transaction));

    const notificationBoxTemplate: NotificationBox = {
      m: notificationBoxDocument.notificationBoxRelatedModelKey,
      o: firestoreDummyKey(), // set during initialization
      r: [],
      cat: now,
      w: yearWeekCode(now),
      s: true // requires initialization
    };

    if (!skipCreate) {
      await notificationBoxDocument.create(notificationBoxTemplate);
    }

    return {
      notificationBoxTemplate,
      notificationBoxDocument
    };
  };
}

/**
 * Factory for the `createNotificationBox` action.
 *
 * Wraps {@link createNotificationBoxInTransactionFactory} in a Firestore transaction
 * and follows the transform-and-validate pattern.
 *
 * @param context - The notification server actions context with Firestore and collection access.
 * @returns A transform-and-validate function that creates a new notification box document.
 */
export function createNotificationBoxFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, notificationBoxCollection, firebaseServerActionTransformFunctionFactory } = context;
  const createNotificationBoxInTransaction = createNotificationBoxInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(createNotificationBoxParamsType, async (params) => {
    const { model } = params;

    return async () => {
      const result = await firestoreContext.runTransaction(async (transaction) => {
        const { notificationBoxDocument } = await createNotificationBoxInTransaction({ notificationBoxRelatedModelKey: model }, transaction);
        return notificationBoxDocument;
      });

      return notificationBoxCollection.documentAccessor().loadDocumentFrom(result);
    };
  });
}

/**
 * Factory for the `updateNotificationBox` action.
 *
 * Currently a no-op placeholder that returns the document unchanged.
 * Reserved for future box-level update logic.
 *
 * @param context - The notification server actions context (destructured for the transform factory)
 * @returns A transform-and-validate function that returns the notification box document unchanged.
 */
export function updateNotificationBoxFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory } = context;
  return firebaseServerActionTransformFunctionFactory(updateNotificationBoxParamsType, async () => {
    return async (notificationBoxDocument: NotificationBoxDocument) => {
      // does nothing currently.

      return notificationBoxDocument;
    };
  });
}

export interface UpdateNotificationBoxRecipientExclusionInTransactionInput extends NotificationBoxDocumentReferencePair {
  readonly params: UpdateNotificationBoxRecipientParams;
}

export interface UpdateNotificationBoxRecipientExclusionInTransactionResult {
  readonly notificationUserUpdate: Partial<NotificationUser>;
}

/**
 * Factory that updates recipient send exclusions on a {@link NotificationBox} within a transaction.
 *
 * Manages the exclusion list (`x`) on both the box recipient and the corresponding
 * {@link NotificationUser}'s send exclusion array, keeping them in sync.
 *
 * @param context - The base notification server actions context with collection access.
 * @returns An async function that updates recipient exclusions within a transaction.
 */
export function updateNotificationBoxRecipientExclusionInTransactionFactory(context: BaseNotificationServerActionsContext) {
  const { notificationBoxCollection, notificationUserCollection } = context;

  return async (input: UpdateNotificationBoxRecipientExclusionInTransactionInput, transaction: Transaction): Promise<Maybe<UpdateNotificationBoxRecipientExclusionInTransactionResult>> => {
    const { params } = input;
    const { uid: inputUid, i, setExclusion } = params;

    const notificationBoxDocument: NotificationBoxDocument = loadNotificationBoxDocumentForReferencePair(input, notificationBoxCollection.documentAccessorForTransaction(transaction));

    let targetUid = inputUid;
    let result: Maybe<UpdateNotificationBoxRecipientExclusionInTransactionResult> = undefined;

    if (setExclusion == null) {
      throw new Error('setExclusion was undefined. Maybe you wanted to call updateNotificationBoxRecipientInTransactionFactory() instead?');
    } else if (!inputUid && i != null) {
      // only load the notification box if targeting a recipient by index
      const notificationBox = await notificationBoxDocument.snapshotData();

      if (!notificationBox) {
        throw notificationBoxExclusionTargetInvalidError();
      }

      const targetRecipient = notificationBox.r.find((x) => x.i === i);

      if (targetRecipient?.uid) {
        targetUid = targetRecipient.uid;
      } else {
        throw notificationBoxExclusionTargetInvalidError();
      }
    }

    if (!targetUid) {
      throw notificationBoxExclusionTargetInvalidError();
    }

    const notificationUserDocument = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentForId(targetUid);
    const notificationUser = await notificationUserDocument.snapshotData();

    if (notificationUser) {
      // only update if the user exists
      const targetExclusions = [notificationBoxDocument.id];

      const { update: notificationUserUpdate } = updateNotificationUserNotificationSendExclusions({
        notificationUser,
        ...(setExclusion ? { addExclusions: targetExclusions } : { removeExclusions: targetExclusions })
      });

      await notificationUserDocument.update(notificationUserUpdate);

      result = {
        notificationUserUpdate
      };
    }

    return result;
  };
}

export interface UpdateNotificationBoxRecipientInTransactionInput extends NotificationBoxDocumentReferencePair {
  /**
   * Parameters to update the notification box recipient with.
   */
  readonly params: UpdateNotificationBoxRecipientParams;
  /**
   * Whether or not to create the NotificationBox if it does not exist.
   */
  readonly allowCreateNotificationBoxIfItDoesNotExist?: Maybe<boolean>;
  /**
   * Whether or not to throw an error if the NotificationBox does not exist. If false, the function will do nothing if the NotificationBox does not exist and will return undefined.
   *
   * Throws a notificationBoxDoesNotExistForModelError() error.
   */
  readonly throwErrorIfNotificationBoxDoesNotExist?: Maybe<boolean>;
}

export interface UpdateNotificationBoxRecipientInTransactionResult {
  readonly notificationBoxWasCreated: boolean;
  readonly updatedNotificationBox: NotificationBox;
  readonly notificationBoxDocument: NotificationBoxDocument;
}

/**
 * Factory that updates a single recipient on a {@link NotificationBox} within a transaction.
 *
 * Handles inserting new recipients, updating existing ones, and removing recipients.
 * Syncs changes with the recipient's {@link NotificationUser} document and manages
 * recipient index assignment via a sorted-values free-index calculator.
 *
 * @param context - The base notification server actions context with auth and collection access.
 * @returns An async function that updates a recipient on a notification box within a transaction.
 */
export function updateNotificationBoxRecipientInTransactionFactory(context: BaseNotificationServerActionsContext) {
  const { authService, notificationBoxCollection, notificationUserCollection } = context;
  const createNotificationBoxInTransaction = createNotificationBoxInTransactionFactory(context);

  return async (input: UpdateNotificationBoxRecipientInTransactionInput, transaction: Transaction): Promise<Maybe<UpdateNotificationBoxRecipientInTransactionResult>> => {
    const { params, allowCreateNotificationBoxIfItDoesNotExist, throwErrorIfNotificationBoxDoesNotExist } = input;

    const { uid, i, insert, remove, configs: inputC, setExclusion } = params;
    const findRecipientFn = (x: NotificationBoxRecipient) => (uid != null && x.uid === uid) || (i != null && x.i === i);

    if (setExclusion != null) {
      throw new Error('exclusion update must be processed by updateNotificationBoxRecipientExclusionInTransactionFactory() function.');
    }

    const notificationBoxDocument: NotificationBoxDocument = loadNotificationBoxDocumentForReferencePair(input, notificationBoxCollection.documentAccessorForTransaction(transaction));

    let notificationBox = await notificationBoxDocument.snapshotData();
    let createNotificationBox = false;

    let result: Maybe<UpdateNotificationBoxRecipientInTransactionResult> = undefined;

    if (!notificationBox) {
      if (allowCreateNotificationBoxIfItDoesNotExist) {
        const { notificationBoxTemplate } = await createNotificationBoxInTransaction(
          {
            notificationBoxDocument,
            skipCreate: true // don't create since we still need to read things for the transaction
          },
          transaction
        );
        notificationBox = notificationBoxTemplate;
        createNotificationBox = true;
      } else if (throwErrorIfNotificationBoxDoesNotExist) {
        throw notificationBoxDoesNotExist();
      }
    }

    if (notificationBox) {
      const { m } = notificationBox;

      let r: Maybe<NotificationBoxRecipient[]>;
      let targetRecipientIndex = notificationBox.r.findIndex(findRecipientFn);

      const targetRecipient = notificationBox.r[targetRecipientIndex] as NotificationBoxRecipient | undefined;
      let nextRecipient: Maybe<NotificationBoxRecipient>;

      if (remove) {
        if (targetRecipientIndex !== -1) {
          r = [...notificationBox.r]; // remove if they exist.
          delete r[targetRecipientIndex];
        }
      } else {
        if (!targetRecipient && !insert) {
          throw notificationBoxRecipientDoesNotExistsError();
        }

        const c = (inputC == null ? targetRecipient?.c : notificationBoxRecipientTemplateConfigArrayToRecord(inputC)) ?? {};

        nextRecipient = {
          uid,
          i: targetRecipient?.i ?? UNSET_INDEX_NUMBER,
          c,
          ...updateNotificationRecipient(targetRecipient ?? {}, params)
        };

        r = [...notificationBox.r];

        if (targetRecipient) {
          nextRecipient.i = targetRecipient.i;
          nextRecipient = mergeNotificationBoxRecipients(targetRecipient, nextRecipient);
          r[targetRecipientIndex] = nextRecipient; // override in the array
        } else {
          const nextI = computeNextFreeIndexOnSortedValuesFunction(readIndexNumber)(notificationBox.r); // r is sorted by index in ascending order, so the last value is the largest i
          nextRecipient.i = nextI;

          // should have the greatest i value, push to end
          r.push(nextRecipient);
          targetRecipientIndex = r.length - 1;
        }
      }

      // save changes to r if it has changed
      if (r != null) {
        const notificationUserId = targetRecipient?.uid ?? nextRecipient?.uid;

        // sync with the notification user's document, if it exists
        if (notificationUserId != null) {
          const notificationBoxId = notificationBoxDocument.id;
          const notificationUserDocument = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentForId(notificationUserId);

          let notificationUser = await notificationUserDocument.snapshotData();
          const createNotificationUser = !notificationUser && !remove && insert;

          if (createNotificationUser) {
            // assert they exist in the auth system
            const userContext = authService.userContext(notificationUserId);
            const userExistsInAuth = await userContext.exists();

            if (!userExistsInAuth) {
              throw notificationUserInvalidUidForCreateError(notificationUserId);
            }

            const notificationUserTemplate: NotificationUser = {
              uid: notificationUserId,
              b: [],
              x: [],
              bc: [],
              ns: false,
              dc: {
                c: {}
              },
              gc: {
                c: {}
              }
            };

            notificationUser = notificationUserTemplate;
          }

          // if the user is being inserted or exists, then make updates
          if (notificationUser != null) {
            const { updatedBc, updatedNotificationBoxRecipient } = updateNotificationUserNotificationBoxRecipientConfig({
              notificationBoxId,
              notificationUserId,
              notificationBoxAssociatedModelKey: m,
              notificationUser,
              insertingRecipientIntoNotificationBox: insert,
              removeRecipientFromNotificationBox: remove,
              notificationBoxRecipient: nextRecipient
            });

            const updatedB = updatedBc ? updatedBc.map((x) => x.nb) : undefined;

            if (createNotificationUser) {
              const newUserTemplate: NotificationUser = {
                ...notificationUser,
                bc: updatedBc ?? [],
                b: updatedB ?? []
              };

              await notificationUserDocument.create(newUserTemplate);
            } else if (updatedBc != null) {
              await notificationUserDocument.update({ bc: updatedBc, b: updatedB });
            }

            // Set if nextRecipient is updated/influence from existing configuration
            if (targetRecipientIndex !== -1 && updatedNotificationBoxRecipient && !remove) {
              r[targetRecipientIndex] = updatedNotificationBoxRecipient; // set the updated value in r
            }
          }

          // else, if removing and they don't exist, nothing to update
        }

        const updatedNotificationBox = { ...notificationBox, r };

        let notificationBoxWasCreated = false;

        if (createNotificationBox) {
          await notificationBoxDocument.create(updatedNotificationBox);
          notificationBoxWasCreated = true;
        } else {
          await notificationBoxDocument.update({ r });
        }

        result = {
          updatedNotificationBox,
          notificationBoxWasCreated,
          notificationBoxDocument
        };
      }
    }

    return result;
  };
}

/**
 * Factory for the `updateNotificationBoxRecipient` action.
 *
 * Wraps the in-transaction recipient update logic, handling both recipient changes
 * and send exclusion updates in a single Firestore transaction.
 *
 * @param context - The notification server actions context with Firestore and collection access.
 * @returns A transform-and-validate function that updates a recipient on a notification box.
 */
export function updateNotificationBoxRecipientFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory } = context;
  const updateNotificationBoxRecipientInTransaction = updateNotificationBoxRecipientInTransactionFactory(context);
  const updateNotificationBoxRecipientExclusionInTransaction = updateNotificationBoxRecipientExclusionInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(updateNotificationBoxRecipientParamsType, async (params) => {
    return async (notificationBoxDocument: NotificationBoxDocument) => {
      await firestoreContext.runTransaction(async (transaction) => {
        if (params.setExclusion == null) {
          await updateNotificationBoxRecipientInTransaction(
            {
              params,
              throwErrorIfNotificationBoxDoesNotExist: true,
              notificationBoxDocument
            },
            transaction
          );
        } else {
          await updateNotificationBoxRecipientExclusionInTransaction(
            {
              params,
              notificationBoxDocument
            },
            transaction
          );
        }
      });

      return notificationBoxDocument;
    };
  });
}

export const UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_HOURS_DELAY = 8;
export const UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_DELETE_AFTER_RETRY_ATTEMPTS = 1;
export const UNKNOWN_NOTIFICATION_TASK_TYPE_HOURS_DELAY = 8;
export const UNKNOWN_NOTIFICATION_TASK_TYPE_DELETE_AFTER_RETRY_ATTEMPTS = 1;

export const KNOWN_BUT_UNCONFIGURED_NOTIFICATION_TEMPLATE_TYPE_HOURS_DELAY = UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_HOURS_DELAY;
export const KNOWN_BUT_UNCONFIGURED_NOTIFICATION_TEMPLATE_TYPE_DELETE_AFTER_RETRY_ATTEMPTS = 5;

export const NOTIFICATION_MAX_SEND_ATTEMPTS = 5;
export const NOTIFICATION_BOX_NOT_INITIALIZED_DELAY_MINUTES = 8;

/**
 * Minimum time in minutes that a notification task can be attempted again
 */
export const NOTIFICATION_TASK_MINIMUM_SET_AT_THROTTLE_TIME_MINUTES = 1;

// Defined in @dereekb/firebase so the CLI can read it. Re-exported here for existing imports.
export { NOTIFICATION_TASK_TYPE_MAX_SEND_ATTEMPTS };
export const NOTIFICATION_TASK_TYPE_FAILURE_DELAY_HOURS = 3;
export const NOTIFICATION_TASK_TYPE_FAILURE_DELAY_MS = hoursToMilliseconds(NOTIFICATION_TASK_TYPE_FAILURE_DELAY_HOURS);

/**
 * Factory for the `sendNotification` action — the core of the notification delivery pipeline.
 *
 * Given a {@link Notification} document, this action:
 * 1. Loads the notification and its parent {@link NotificationBox}
 * 2. Expands recipients across all channels (email, SMS, notification summary)
 * 3. Resolves the message template via {@link NotificationTemplateService}
 * 4. Builds message content for each recipient using the template's message function
 * 5. Dispatches messages through each configured channel's send service
 * 6. Handles task completion, week-based archival, and cleanup of the notification document
 *
 * Supports throttling via `sendAt` time, configurable send flags, and task-based
 * async workflows for notifications that require multi-step processing.
 *
 * @param context - The notification server actions context with template, send, and task services.
 * @returns A transform-and-validate function that processes and sends a notification document.
 */
export function sendNotificationFactory(context: NotificationServerActionsContext) {
  const { appNotificationTemplateTypeInfoRecordService, notificationSendService, notificationTaskService, notificationTemplateService, authService, notificationBoxCollection, notificationCollectionGroup, notificationUserCollection, firestoreContext, firebaseServerActionTransformFunctionFactory } = context;
  const createNotificationBoxInTransaction = createNotificationBoxInTransactionFactory(context);
  const notificationUserAccessor = notificationUserCollection.documentAccessor();

  return firebaseServerActionTransformFunctionFactory(sendNotificationParamsType, async (params) => {
    const { ignoreSendAtThrottle } = params;

    return async (inputNotificationDocument: NotificationDocument) => {
      const now = new Date();

      // Load the notification document outside of any potential context (transaction, etc.)
      const notificationDocument = notificationCollectionGroup.documentAccessor().loadDocumentFrom(inputNotificationDocument);

      const {
        nextSat,
        throttled,
        tryRun,
        isNotificationTask,
        isLoggedEvent,
        notificationTaskHandler,
        notification,
        createdBox,
        notificationBoxNeedsInitialization,
        notificationBox,
        notificationBoxModelKey,
        deletedNotification,
        templateInstance,
        isConfiguredTemplateType,
        isKnownTemplateType,
        onlySendToExplicitlyEnabledRecipients,
        onlyTextExplicitlyEnabledRecipients
      } = await firestoreContext.runTransaction(async (transaction) => {
        const notificationBoxDocument = notificationBoxCollection.documentAccessorForTransaction(transaction).loadDocument(notificationDocument.parent);
        const notificationDocumentInTransaction = notificationCollectionGroup.documentAccessorForTransaction(transaction).loadDocumentFrom(notificationDocument);

        const [initialNotificationBox, notification] = await Promise.all([getDocumentSnapshotData(notificationBoxDocument), getDocumentSnapshotData(notificationDocumentInTransaction)]);
        let notificationBox = initialNotificationBox;

        const model = inferKeyFromTwoWayFlatFirestoreModelKey(notificationBoxDocument.id);
        const isNotificationTask = notification?.st === NotificationSendType.TASK_NOTIFICATION;
        // Defensive short-circuit. Logged events are persisted with d=true and NO_TRY channel
        // states from creation, so the send queue never returns them. This branch only triggers
        // when sendNotification() is invoked directly on a logged-event document.
        const isLoggedEvent = notification?.st === NotificationSendType.LOGGED_EVENT;

        let tryRun = true;
        let throttled = false;
        let nextSat: Maybe<Date>;

        if (!notification || isLoggedEvent) {
          tryRun = false;
        } else if (!ignoreSendAtThrottle) {
          tryRun = !isFuture(notification.sat);

          if (!tryRun) {
            throttled = true;
          }
        }

        // always set nextSat if tryRun is true
        if (tryRun) {
          if (isNotificationTask) {
            // can try to run the task again in 1 minute
            nextSat = addMinutes(now, NOTIFICATION_TASK_MINIMUM_SET_AT_THROTTLE_TIME_MINUTES);
          } else {
            // update the next send type of non-tasks to try being sent again in 10 minutes, if they fail
            nextSat = addMinutes(now, 10);
          }
        }

        let createdBox = false;
        let deletedNotification = false;
        let notificationBoxNeedsInitialization = false;
        let isKnownTemplateType: Maybe<boolean>;
        let isConfiguredTemplateType: Maybe<boolean>;
        let onlySendToExplicitlyEnabledRecipients: Maybe<boolean>;
        let onlyTextExplicitlyEnabledRecipients: Maybe<boolean>;
        let templateInstance: Maybe<NotificationTemplateServiceInstance>;
        let notificationTaskHandler: Maybe<NotificationTaskServiceTaskHandler>;

        async function deleteNotification() {
          tryRun = false;
          await notificationDocumentInTransaction.accessor.delete();
          deletedNotification = true;
        }

        // create/init the notification box if necessary/configured.
        if (notification && tryRun) {
          // if we're still trying to run, check the template is ok. If not, cancel the run.
          const {
            t // notification task/template type
          } = notification.n;

          if (isNotificationTask) {
            notificationTaskHandler = notificationTaskService.taskHandlerForNotificationTaskType(t);

            if (notificationTaskHandler) {
              if (notification.a >= NOTIFICATION_TASK_TYPE_MAX_SEND_ATTEMPTS) {
                tryRun = false;

                console.warn(`Configured notification task of type "${t}" has reached the delete threshhold after being attempted ${notification.a} times. Deleting notification task.`);
                await deleteNotification();
              }
            } else {
              tryRun = false;
              const delay = UNKNOWN_NOTIFICATION_TASK_TYPE_HOURS_DELAY;

              if (notification.a < UNKNOWN_NOTIFICATION_TASK_TYPE_DELETE_AFTER_RETRY_ATTEMPTS) {
                console.warn(`Notification task type of "${t}" was found in a Notification but has no handler. Action is being delayed by ${delay} hours.`);
                nextSat = addHours(now, delay);
              } else {
                console.warn(`Notification task type of "${t}" was found in a Notification but has no handler. Action is being deleted.`);

                // delete the notification
                await deleteNotification();
              }
            }
          } else {
            templateInstance = notificationTemplateService.templateInstanceForType(t);
            isConfiguredTemplateType = templateInstance.isConfiguredType;

            const templateTypeInfo = appNotificationTemplateTypeInfoRecordService.appNotificationTemplateTypeInfoRecord[t] as NotificationTemplateTypeInfo | undefined;

            isKnownTemplateType = templateTypeInfo != null;
            ({ onlySendToExplicitlyEnabledRecipients, onlyTextExplicitlyEnabledRecipients } = notificationExplicitOptInConfigForNotification(notification, templateTypeInfo));

            if (!isConfiguredTemplateType) {
              // log the issue that an notification with an unconfigured type was queued
              const retryAttempts = isKnownTemplateType ? KNOWN_BUT_UNCONFIGURED_NOTIFICATION_TEMPLATE_TYPE_DELETE_AFTER_RETRY_ATTEMPTS : UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_DELETE_AFTER_RETRY_ATTEMPTS;
              const delay = isKnownTemplateType ? KNOWN_BUT_UNCONFIGURED_NOTIFICATION_TEMPLATE_TYPE_HOURS_DELAY : UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_HOURS_DELAY;

              if (notification.a < retryAttempts) {
                if (isKnownTemplateType) {
                  console.warn(`Unconfigured but known template type of "${t}" (${templateTypeInfo?.name}) was found in a Notification. Send is being delayed by ${delay} hours.`);
                } else {
                  console.warn(`Unknown template type of "${t}" was found in a Notification. Send is being delayed by ${delay} hours.`);
                }

                // delay send for 12 hours, for a max of 24 hours incase it is an issue.
                nextSat = addHours(now, delay);
                tryRun = false;
              } else {
                console.warn(`Unconfigured template type of "${t}" was found in a Notification. The Notification has reached the delete threshhold after failing to send due to misconfiguration multiple times and is being deleted.`);

                // after attempting to send 3 times, delete it.
                await deleteNotification();
              }
            }

            // handle the notification box's absence
            if (!notificationBox && tryRun) {
              switch (notification.st) {
                case NotificationSendType.INIT_BOX_AND_SEND: {
                  const { notificationBoxTemplate } = await createNotificationBoxInTransaction({ notificationBoxDocument }, transaction);
                  notificationBox = setIdAndKeyFromKeyIdRefOnDocumentData(notificationBoxTemplate, notificationBoxDocument);
                  createdBox = true;
                  break;
                }
                case NotificationSendType.SEND_IF_BOX_EXISTS:
                  // delete the notification since it won't get sent.
                  await deleteNotification();
                  break;
                case NotificationSendType.SEND_WITHOUT_CREATING_BOX:
                  // continue with current tryRun
                  break;
                case NotificationSendType.TASK_NOTIFICATION:
                  // task notifications do not require a notification box; continue with current tryRun
                  break;
                case NotificationSendType.LOGGED_EVENT:
                  // unreachable in normal operation — logged events are short-circuited above. Kept
                  // here so the enum exhaustiveness check stays satisfied.
                  break;
              }
            }

            // if the notification box is not initialized/synchronized yet, do not run.
            if (tryRun && notificationBox?.s) {
              notificationBoxNeedsInitialization = true;
              tryRun = false;
              nextSat = addMinutes(now, NOTIFICATION_BOX_NOT_INITIALIZED_DELAY_MINUTES);
            }
          }
        }

        // update the notification send at time and attempt count

        if (notification != null && nextSat != null && !deletedNotification) {
          const isAtMaxAttempts = notification.a >= NOTIFICATION_MAX_SEND_ATTEMPTS;

          if (isAtMaxAttempts && notificationBoxNeedsInitialization) {
            await deleteNotification(); // just delete the notification if the box still hasn't been initialized successfully at this point.
          }

          // check if it was just deleted

          if (!deletedNotification) {
            const a = isNotificationTask && tryRun ? notification.a : notification.a + 1; // do not update a notification task's attempt count here, unless tryRun fails

            // NOTE: It is important to update sat so the notification task queue running doesn't get stuck in a query loop by notifications/tasks that have a sat value that is in the past, but was just run.
            await notificationDocumentInTransaction.update({ sat: nextSat, a });
          }
        }

        return {
          nextSat,
          throttled,
          isNotificationTask,
          isLoggedEvent,
          deletedNotification,
          createdBox,
          notificationBoxModelKey: model,
          notificationBoxNeedsInitialization,
          notificationBox,
          notification,
          templateInstance,
          isKnownTemplateType,
          notificationTaskHandler,
          isConfiguredTemplateType,
          tryRun,
          onlySendToExplicitlyEnabledRecipients,
          onlyTextExplicitlyEnabledRecipients
        };
      });

      let success = false;
      let isUniqueNotificationTask = false;
      let uniqueNotificationTaskConflict = false;

      let sendEmailsResult: Maybe<NotificationSendEmailMessagesResult>;
      let sendTextsResult: Maybe<NotificationSendTextMessagesResult>;
      let sendNotificationSummaryResult: Maybe<NotificationSendNotificationSummaryMessagesResult>;
      let sendPushNotificationsResult: Maybe<NotificationSendPushMessagesResult>;

      let loadMessageFunctionFailure: boolean = false;
      let buildMessageFailure: boolean = false;
      let notificationMarkedDone: boolean = false;
      let notificationTaskCompletionType: Maybe<NotificationTaskServiceTaskHandlerCompletionType>;
      let notificationTaskPartsRunCount: number = 0;
      let notificationTaskLoopingProtectionTriggered: Maybe<boolean>;
      let onSendAttemptedResult: Maybe<SendNotificationResultOnSendCompleteResult>;
      let onSendSuccessResult: Maybe<SendNotificationResultOnSendCompleteResult>;

      const notificationTemplateType: Maybe<NotificationTemplateType> = templateInstance?.type;

      if (isLoggedEvent) {
        // Logged events bypass the send pipeline entirely. The document is persisted with d=true
        // and NO_TRY channel states from creation, so there's nothing to dispatch — just report
        // success so the result lands in the cleanup pile rather than the failure pile.
        success = true;
        notificationMarkedDone = notification?.d === true;
      } else if (isNotificationTask) {
        await handleNotificationTask();
      } else {
        await handleNormalNotification();
      }

      interface RunNotificationTaskNextPartInput {
        readonly notification: DocumentDataWithIdAndKey<Notification>;
        readonly notificationTaskHandler: NotificationTaskServiceTaskHandler;
        readonly previouslyCompleteSubTasks: string[];
      }

      interface RunNotificationTaskNextPartResult {
        /**
         * Set if the result comes back as a partial completion, with canRunNextCheckpoint as true, and there is no delay.
         */
        readonly tryRunNextPart: boolean;
        readonly partNotificationTaskCompletionType: Maybe<NotificationTaskServiceTaskHandlerCompletionType>;
        readonly partNotificationMarkedDone: boolean;
        /**
         * Set if the tpr did not change or has reversed, meaning the task went back to a prior step.
         *
         * This is used as a check to prevent infinite loops.
         */
        readonly partTprReversal: boolean;
        readonly nextCompleteSubTasks: Maybe<string[]>;
        readonly partSuccess: boolean;
      }

      async function _runNotificationTaskNextPart(input: RunNotificationTaskNextPartInput): Promise<RunNotificationTaskNextPartResult> {
        const { notification, notificationTaskHandler, previouslyCompleteSubTasks } = input;
        const { n: item, cat, ut } = notification;

        let tryRunNextPart = false;
        let partNotificationTaskCompletionType: Maybe<NotificationTaskServiceTaskHandlerCompletionType>;
        let partNotificationMarkedDone = false;
        let partTprReversal = false;
        let partSuccess = false;
        let nextCompleteSubTasks: Maybe<string[]>;

        const unique = ut ?? false;
        const notificationTask: NotificationTask = {
          notificationDocument,
          totalSendAttempts: notification.a,
          currentCheckpointSendAttempts: notification.at ?? 0,
          taskType: item.t,
          item,
          data: item.d,
          checkpoints: notification.tpr,
          createdAt: cat,
          unique
        };

        // calculate results
        const notificationTemplate: Partial<Notification> = {};

        // perform the task
        try {
          const handleTaskResult = await notificationTaskHandler.handleNotificationTask(notificationTask);
          const { completion, updateMetadata, delayUntil, canRunNextCheckpoint, allCompletedSubTasks } = handleTaskResult;

          partNotificationTaskCompletionType = completion;
          partSuccess = true;

          switch (completion) {
            case true:
              notificationTemplate.d = true; // mark as done
              break;
            case false:
              // failed
              notificationTemplate.a = notification.a + 1; // increase attempts count
              notificationTemplate.at = (notification.at ?? 0) + 1; // increase checkpoint attempts count

              // remove any completions, if applicable
              notificationTemplate.tpr = removeFromCompletionsArrayWithTaskResult(notification.tpr, handleTaskResult);
              partSuccess = false;
              break;
            default:
              // default case called if not true or false, which implies either a delay or partial completion

              // update the checkpoint attempts count
              if (Array.isArray(completion) && completion.length === 0) {
                notificationTemplate.at = (notification.at ?? 0) + 1; // increase checkpoint attempt/delays count
                tryRunNextPart = canRunNextCheckpoint === true && allCompletedSubTasks != null && delayUntil == null; // can only run the next part if subtasks were returned and there is no delay
              } else {
                tryRunNextPart = canRunNextCheckpoint === true && delayUntil == null; // can try the next part if there is no delayUntil and canRunNextCheckpoint is true
                notificationTemplate.at = 0; // reset checkpoint attempt/delay count
              }

              // add the checkpoint to the notification
              notificationTemplate.tpr = [
                ...removeFromCompletionsArrayWithTaskResult(notification.tpr, handleTaskResult), // remove any completions, if applicable
                ...asArray(completion)
              ];

              // calculate the updated notification item
              notificationTemplate.n = {
                ...notification.n,
                d: {
                  ...notification.n.d,
                  ...(updateMetadata ? filterOnlyUndefinedValues(updateMetadata) : undefined) // ignore any undefined values
                }
              };

              // can only run the next part if the tpr has changed, and the number of checkpoints completed has increased
              // if the tpr has not changed, then it is also considered a reversal
              if (tryRunNextPart) {
                const tprChanged = !iterablesAreSetEquivalent(notification.tpr, notificationTemplate.tpr);
                partTprReversal = !tprChanged || notificationTemplate.tpr.length <= notification.tpr.length;

                if (allCompletedSubTasks != null) {
                  switch (allCompletedSubTasks) {
                    case true:
                    case false:
                      // only run if there is no tpr reversal flagged
                      tryRunNextPart = !partTprReversal;
                      break;
                    default: {
                      // check subtask tpr changes
                      nextCompleteSubTasks = asArray(allCompletedSubTasks);
                      const subtaskTprChanged = !iterablesAreSetEquivalent(previouslyCompleteSubTasks, nextCompleteSubTasks);
                      partTprReversal = !subtaskTprChanged || nextCompleteSubTasks.length <= previouslyCompleteSubTasks.length;
                      break;
                    }
                  }
                }
              }

              break;
          }

          // do not update sat if the task is complete
          if (completion !== true && delayUntil != null) {
            // must be at least 20 seconds into the future from now, and/or the nextSat time to avoid parallel runs
            const minimumNextSatTime = addSeconds(new Date(), 20);
            notificationTemplate.sat = findMaxDate([dateOrMillisecondsToDate(delayUntil, now), nextSat, minimumNextSatTime]) ?? minimumNextSatTime;
          }

          partNotificationMarkedDone = notificationTemplate.d === true;
        } catch (e) {
          console.error(`Failed handling task for notification "${notification.key}" with type "${notificationTask.taskType}": `, e);
          notificationTemplate.a = notification.a + 1; // increase attempts count
          notificationTemplate.sat = dateOrMillisecondsToDate(NOTIFICATION_TASK_TYPE_FAILURE_DELAY_MS, now);
          partSuccess = false;
        }

        // notification tasks are read
        let saveTaskResult = true;

        if (unique) {
          isUniqueNotificationTask = true;
          const latestNotification = await notificationDocument.snapshotData();

          if (!latestNotification || !isSameDate(latestNotification.cat, notification.cat)) {
            saveTaskResult = false;
            uniqueNotificationTaskConflict = true;
          }
        }

        if (saveTaskResult) {
          await notificationDocument.update(notificationTemplate);
        }

        return {
          tryRunNextPart,
          partNotificationMarkedDone,
          partNotificationTaskCompletionType,
          partTprReversal,
          nextCompleteSubTasks,
          partSuccess
        };
      }

      /**
       * Notification task handling.
       *
       * Notification takss can have multiple async but sequential parts.
       *
       * Some of these parts may be able to be run immediately one after the other, instead of waiting for
       * another sendNotification() to complete on it.
       */
      async function handleNotificationTask() {
        const MAX_NOTIFICATION_TASK_PARTS_RUN_ALLOWED = 5;

        if (tryRun && notification != null && notificationTaskHandler) {
          let currentNotification = notification;
          let previouslyCompleteSubTasks: string[] = [];

          notificationTaskLoopingProtectionTriggered = false;

          notificationTaskPartsRunCount = 0;

          while (notificationTaskPartsRunCount < MAX_NOTIFICATION_TASK_PARTS_RUN_ALLOWED) {
            notificationTaskPartsRunCount += 1;

            const result = await _runNotificationTaskNextPart({
              notification: currentNotification,
              notificationTaskHandler,
              previouslyCompleteSubTasks
            });

            notificationTaskCompletionType = result.partNotificationTaskCompletionType;
            previouslyCompleteSubTasks = result.nextCompleteSubTasks ?? [];
            success = result.partSuccess;

            const tryRunNextPart = result.partSuccess && result.tryRunNextPart && !notificationTaskLoopingProtectionTriggered;
            notificationTaskLoopingProtectionTriggered = notificationTaskLoopingProtectionTriggered || result.partTprReversal; // update the flag if the TPR has been reversed

            if (tryRunNextPart) {
              const updatedNotificationData = await notificationDocument.snapshotData();

              if (updatedNotificationData) {
                currentNotification = setIdAndKeyFromKeyIdRefOnDocumentData(updatedNotificationData, notificationDocument);
              } else {
                break; // notification is unavailable now
              }
            } else {
              break; // escape the loop
            }
          }
        }
      }

      /**
       * Handles a normal (non-task) notification.
       */
      async function handleNormalNotification() {
        // notification is only null/undefined if it didn't exist.
        if (notification != null) {
          if (tryRun && templateInstance != null) {
            // first load the message function
            const messageFunction = await templateInstance
              .loadMessageFunction({
                item: notification.n,
                notification,
                notificationBox: {
                  m: notificationBoxModelKey
                }
              })
              .catch((e) => {
                loadMessageFunctionFailure = true;
                success = false;
                console.error(`Failed loading message function for type ${notificationTemplateType}: `, e);
                return undefined;
              });

            if (messageFunction) {
              function filterOutNoContentNotificationMessages(messages: NotificationMessage[]) {
                return messages.filter((x) => !x.flag);
              }

              const templateTypeInfo = notificationTemplateType ? appNotificationTemplateTypeInfoRecordService.appNotificationTemplateTypeInfoRecord[notificationTemplateType] : undefined;
              const buildMessage = notificationMessageFunctionWithUnlistedDeliveryMethodsWarning({
                messageFunction,
                templateTypeInfo,
                notificationId: notification.id
              });

              // expand recipients
              const {
                emails: emailRecipients,
                texts: textRecipients,
                pushes: pushRecipients,
                notificationSummaries: notificationSummaryRecipients
              } = await expandNotificationRecipients({
                notification,
                notificationBox,
                authService,
                notificationUserAccessor,
                globalRecipients: messageFunction.globalRecipients,
                onlySendToExplicitlyEnabledRecipients,
                onlyTextExplicitlyEnabledRecipients,
                forcedDeliveryMethods: templateTypeInfo?.forcedDeliveryMethods,
                templateTypeDeliveryMethods: templateTypeInfo ? notificationTemplateTypeInfoDeliveryMethods(templateTypeInfo) : undefined,
                notificationSummaryIdForUid: notificationSendService.notificationSummaryIdForUidFunction
              });

              let { es, ts, ps, ns } = notification;

              // enforce the recipient limit before any channel builds or sends. NO_TRY is terminal, so the notification is never retried.
              const { maxRecipients } = messageFunction;

              if (maxRecipients != null) {
                const recipientCount = countExpandedNotificationRecipientPeople({ emails: emailRecipients, texts: textRecipients, pushes: pushRecipients, notificationSummaries: notificationSummaryRecipients });

                if (recipientCount > maxRecipients) {
                  console.error(`Notification "${notification.id}" with type "${notificationTemplateType}" expanded to ${recipientCount} recipients, which exceeds its maxRecipients of ${maxRecipients}. Nothing was sent.`);
                  es = NotificationSendState.NO_TRY;
                  ts = NotificationSendState.NO_TRY;
                  ps = NotificationSendState.NO_TRY;
                  ns = NotificationSendState.NO_TRY;
                }
              }
              const { esr: currentEsr, tsr: currentTsr, psr: currentPsr = [] } = notification;

              // do emails
              let esr: EmailAddress[] | undefined;

              if (es === NotificationSendState.QUEUED || es === NotificationSendState.SENT_PARTIAL) {
                const emailRecipientsAlreadySentTo = new Set<EmailAddress>(currentEsr.map((x) => x.toLowerCase()));
                const emailInputContexts: NotificationMessageInputContext[] = emailRecipients
                  .filter((x) => !emailRecipientsAlreadySentTo.has(x.emailAddress.toLowerCase()))
                  .map((x) => {
                    const context: NotificationMessageInputContext = {
                      recipient: {
                        n: x.name,
                        e: x.emailAddress,
                        t: x.phoneNumber
                      }
                    };

                    return context;
                  });

                const emailMessages = await Promise.all(emailInputContexts.map(buildMessage))
                  .then(filterOutNoContentNotificationMessages)
                  .catch((e) => {
                    console.error(`Failed building message function for type ${notificationTemplateType}: `, e);
                    buildMessageFailure = true;
                    return undefined;
                  });

                if (emailMessages?.length) {
                  if (notificationSendService.emailSendService == null) {
                    console.error(`Failed sending email notification "${notification.id}" with type "${notificationTemplateType}" due to no email service being configured.`);
                    es = NotificationSendState.CONFIG_ERROR;
                  } else {
                    let sendInstance: Maybe<NotificationSendMessagesInstance<NotificationSendEmailMessagesResult>>;

                    try {
                      sendInstance = await notificationSendService.emailSendService.buildSendInstanceForEmailNotificationMessages(emailMessages);
                    } catch (e) {
                      console.error(`Failed building email send instance for notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                      es = NotificationSendState.CONFIG_ERROR;
                    }

                    if (sendInstance) {
                      try {
                        sendEmailsResult = await sendInstance();
                      } catch (e) {
                        console.error(`Failed sending email notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                        es = NotificationSendState.SEND_ERROR;
                      }
                    }
                  }

                  if (sendEmailsResult != null) {
                    const { success, failed } = sendEmailsResult;
                    esr = success.length ? [...currentEsr, ...success.map((x) => x.toLowerCase())] : undefined;

                    if (failed.length > 0) {
                      es = NotificationSendState.SENT_PARTIAL;
                    } else {
                      es = NotificationSendState.SENT;
                    }
                  }
                } else {
                  es = NotificationSendState.SENT;
                }
              }

              // do phone numbers
              let tsr: E164PhoneNumber[] | undefined;

              if ((ts === NotificationSendState.QUEUED || ts === NotificationSendState.SENT_PARTIAL) && !notificationTemplateTypeInfoSendsText(templateTypeInfo)) {
                // this template type is not sent by text, so no text is built or sent, whatever the recipients' settings or ots say
                ts = NotificationSendState.NO_TRY;
              }

              if (ts === NotificationSendState.QUEUED || ts === NotificationSendState.SENT_PARTIAL) {
                const textRecipientsAlreadySentTo = new Set<E164PhoneNumber>(currentTsr);
                const textInputContexts: NotificationMessageInputContext[] = textRecipients
                  .filter((x) => !textRecipientsAlreadySentTo.has(x.phoneNumber))
                  .map((x) => {
                    const context: NotificationMessageInputContext = {
                      recipient: {
                        n: x.name,
                        e: x.emailAddress,
                        t: x.phoneNumber
                      }
                    };

                    return context;
                  });

                const textMessages = await Promise.all(textInputContexts.map(buildMessage))
                  .then(filterOutNoContentNotificationMessages)
                  .catch((e) => {
                    console.error(`Failed building message function for type ${notificationTemplateType}: `, e);
                    buildMessageFailure = true;
                    return undefined;
                  });

                if (textMessages?.length) {
                  if (notificationSendService.textSendService == null) {
                    console.error(`Failed sending text notification "${notification.id}" with type "${notificationTemplateType}" due to no text service being configured.`);
                    ts = NotificationSendState.CONFIG_ERROR;
                  } else {
                    let sendInstance: Maybe<NotificationSendMessagesInstance<NotificationSendTextMessagesResult>>;

                    try {
                      sendInstance = await notificationSendService.textSendService.buildSendInstanceForTextNotificationMessages(textMessages);
                    } catch (e) {
                      console.error(`Failed building text send instance for notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                      ts = NotificationSendState.CONFIG_ERROR;
                    }

                    if (sendInstance) {
                      try {
                        sendTextsResult = await sendInstance();
                      } catch (e) {
                        console.error(`Failed sending text notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                        ts = NotificationSendState.SEND_ERROR;
                      }
                    }
                  }

                  if (sendTextsResult != null) {
                    const { success, failed } = sendTextsResult;
                    tsr = success.length ? [...currentTsr, ...success] : undefined;

                    if (failed.length > 0) {
                      ts = NotificationSendState.SENT_PARTIAL;
                    } else {
                      ts = NotificationSendState.SENT;
                    }
                  }
                } else {
                  ts = NotificationSendState.SENT;
                }
              }

              // do push notifications
              let psr: NotificationPushDeviceId[] | undefined;

              if (ps === NotificationSendState.QUEUED || ps === NotificationSendState.SENT_PARTIAL) {
                // read at call time, since the push send service may be swapped at runtime
                const pushSendService = notificationSendService.pushSendService;

                if (pushSendService == null || !notificationTemplateTypeInfoSendsPush(templateTypeInfo)) {
                  // push is not configured, or this template type is not sent by push
                  ps = NotificationSendState.NO_TRY;
                } else {
                  const devicesAlreadyPushedTo = new Set<NotificationPushDeviceId>(currentPsr);
                  const pushInputs = pushRecipients.map((x) => ({ recipient: x, deviceIds: x.deviceIds.filter((deviceId) => !devicesAlreadyPushedTo.has(deviceId)) })).filter((x) => x.deviceIds.length > 0);

                  const pushRequests = await Promise.all(
                    pushInputs.map(async ({ recipient, deviceIds }) => {
                      const message = await buildMessage({ recipient: { uid: recipient.uid, n: recipient.name } });
                      return { message, deviceIds };
                    })
                  )
                    .then((requests) => requests.filter((x) => !x.message.flag))
                    .catch((e) => {
                      console.error(`Failed building message function for type ${notificationTemplateType}: `, e);
                      buildMessageFailure = true;
                      return undefined;
                    });

                  if (pushRequests?.length) {
                    let sendInstance: Maybe<NotificationSendMessagesInstance<NotificationSendPushMessagesResult>>;

                    try {
                      sendInstance = await pushSendService.buildSendInstanceForPushNotificationMessages(pushRequests);
                    } catch (e) {
                      console.error(`Failed building push send instance for notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                      ps = NotificationSendState.CONFIG_ERROR;
                    }

                    if (sendInstance) {
                      try {
                        sendPushNotificationsResult = await sendInstance();
                      } catch (e) {
                        console.error(`Failed sending push notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                        ps = NotificationSendState.SEND_ERROR;
                      }
                    }

                    if (sendPushNotificationsResult != null) {
                      const { success, failed, configErrorCode, payloadErrorCode } = sendPushNotificationsResult;
                      psr = success.length ? [...currentPsr, ...success] : undefined;

                      if (configErrorCode) {
                        ps = NotificationSendState.CONFIG_ERROR;
                      } else if (payloadErrorCode) {
                        ps = NotificationSendState.BUILD_ERROR;
                      } else if (failed.length > 0) {
                        ps = NotificationSendState.SENT_PARTIAL;
                      } else {
                        ps = NotificationSendState.SENT;
                      }
                    }
                  } else {
                    ps = NotificationSendState.SENT;
                  }
                }
              }

              // do notification summaries
              if (ns === NotificationSendState.QUEUED || ns === NotificationSendState.SENT_PARTIAL) {
                const notificationSummaryInputContexts: NotificationMessageInputContext[] = notificationSummaryRecipients.map((x) => {
                  const context: NotificationMessageInputContext = {
                    recipient: {
                      n: x.name,
                      s: x.notificationSummaryId
                    }
                  };

                  return context;
                });

                const notificationSummaryMessages = await Promise.all(notificationSummaryInputContexts.map(buildMessage))
                  .then(filterOutNoContentNotificationMessages)
                  .catch((e) => {
                    console.error(`Failed building message function for type ${notificationTemplateType}: `, e);
                    buildMessageFailure = true;
                    return undefined;
                  });

                if (notificationSummaryMessages?.length) {
                  if (notificationSendService.notificationSummarySendService == null) {
                    console.error(`Failed sending notification summary notification "${notification.id}" with type "${notificationTemplateType}" due to no notification summary service being configured.`);
                    ns = NotificationSendState.CONFIG_ERROR;
                  } else {
                    let sendInstance: Maybe<NotificationSendMessagesInstance<NotificationSendNotificationSummaryMessagesResult>>;

                    try {
                      sendInstance = await notificationSendService.notificationSummarySendService.buildSendInstanceForNotificationSummaryMessages(notificationSummaryMessages);
                    } catch (e) {
                      console.error(`Failed building notification summary send instance for notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                      ns = NotificationSendState.CONFIG_ERROR;
                    }

                    if (sendInstance) {
                      try {
                        sendNotificationSummaryResult = await sendInstance();
                        ns = NotificationSendState.SENT;
                      } catch (e) {
                        console.error(`Failed sending notification summary notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                        ns = NotificationSendState.SEND_ERROR;
                      }
                    }
                  }
                } else {
                  ns = NotificationSendState.SENT;
                }
              }

              // calculate results
              const notificationTemplate: NotificationSendFlags & Partial<Notification> = { es, ts, ps, ns, ...(esr == null ? {} : { esr }), ...(tsr == null ? {} : { tsr }), ...(psr == null ? {} : { psr }) };
              success = notificationSendFlagsImplyIsComplete(notificationTemplate);

              if (success) {
                notificationTemplate.d = true;
              } else {
                notificationTemplate.a = notification.a + 1;

                if (notificationTemplate.a >= NOTIFICATION_MAX_SEND_ATTEMPTS) {
                  notificationTemplate.d = true;
                }
              }

              await notificationDocument.update(notificationTemplate);
              notificationMarkedDone = notificationTemplate.d === true;

              const callbackDetails: NotificationMessageFunctionExtrasCallbackDetails = {
                success,
                updatedSendFlags: notificationTemplate,
                sendEmailsResult,
                sendTextsResult,
                sendNotificationSummaryResult,
                sendPushNotificationsResult
              };

              const { onSendAttempted, onSendSuccess } = messageFunction;

              // call onSendAttempted, if one is configured
              if (onSendAttempted) {
                onSendAttemptedResult = await asPromise(onSendAttempted(callbackDetails))
                  .then((value) => {
                    return { value };
                  })
                  .catch((e) => {
                    console.warn(`Caught exception while calling onSendAttempted for notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                    return { error: e };
                  });
              }

              // call onSendSuccess, if one is configured
              if (notificationMarkedDone && onSendSuccess) {
                onSendSuccessResult = await asPromise(onSendSuccess(callbackDetails))
                  .then((value) => {
                    return { value };
                  })
                  .catch((e) => {
                    console.warn(`Caught exception while calling onSendSuccess for notification "${notification.id}" with type "${notificationTemplateType}": `, e);
                    return { error: e };
                  });
              }
            }
          } else {
            switch (notification.st) {
              case NotificationSendType.SEND_IF_BOX_EXISTS:
                // deleted successfully
                success = deletedNotification;
                break;
              case NotificationSendType.INIT_BOX_AND_SEND:
              case NotificationSendType.SEND_WITHOUT_CREATING_BOX:
              case NotificationSendType.TASK_NOTIFICATION:
              case NotificationSendType.LOGGED_EVENT:
                // no additional handling needed for these send types when notification box is absent
                break;
            }
          }
        }
      }

      const result: SendNotificationResult = {
        notificationTemplateType,
        isKnownTemplateType,
        isNotificationTask,
        isLoggedEvent,
        isUniqueNotificationTask,
        uniqueNotificationTaskConflict,
        isConfiguredTemplateType,
        throttled,
        exists: notification != null,
        boxExists: notificationBox != null,
        notificationTaskPartsRunCount,
        notificationTaskLoopingProtectionTriggered,
        notificationBoxNeedsInitialization,
        notificationTaskCompletionType,
        createdBox,
        deletedNotification,
        notificationMarkedDone,
        tryRun,
        success,
        sendEmailsResult,
        sendTextsResult,
        sendNotificationSummaryResult,
        sendPushNotificationsResult,
        loadMessageFunctionFailure,
        buildMessageFailure,
        onSendAttemptedResult,
        onSendSuccessResult
      };

      return result;
    };
  });
}

/**
 * Warning threshold for the number of queued notifications. If exceeded, a warning is logged
 * indicating the queue may be growing faster than it can be processed.
 */
export const SEND_QUEUE_NOTIFICATIONS_TASK_EXCESS_THRESHOLD = 5000;

/**
 * Optional input for the `sendQueuedNotifications` action, allowing callers to configure
 * parallelism and observe individual send results.
 */
export interface SendQueuedNotificationsInput {
  readonly maxParellelSendTasks?: Maybe<number>;
  readonly onSendNotificationResult?: (result: SendNotificationResult, document: NotificationDocument) => void;
}

/**
 * Factory for the `sendQueuedNotifications` action.
 *
 * Queries for {@link Notification} documents whose `sendAt` time has passed,
 * then processes them in batches. Supports configurable batch sizes, time windows,
 * and an optional {@link NotificationExpediteService} for immediate delivery.
 * Continues processing batches until no more queued notifications are found
 * or the time budget is exhausted.
 *
 * @param context - The notification server actions context with collection group and send factory access.
 * @returns A transform-and-validate function that processes all queued notifications and returns aggregate results.
 */
export function sendQueuedNotificationsFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory, notificationCollectionGroup } = context;
  const sendNotification = sendNotificationFactory(context);

  return firebaseServerActionTransformFunctionFactory(sendQueuedNotificationsParamsType, async (params) => {
    const { maxSendNotificationLoops } = params;
    const maxLoops = maxSendNotificationLoops ?? Number.MAX_SAFE_INTEGER;
    const sendNotificationLoopsTaskExcessThreshold = params.sendNotificationLoopsTaskExcessThreshold ?? SEND_QUEUE_NOTIFICATIONS_TASK_EXCESS_THRESHOLD;

    return async (input?: Maybe<SendQueuedNotificationsInput>) => {
      const maxParallelTasks = input?.maxParellelSendTasks ?? params.maxParellelSendTasks ?? 5;
      const onSendNotificationResult = input?.onSendNotificationResult ?? mapIdentityFunction();

      let notificationLoopCount: number = 0;
      let notificationBoxesCreated: number = 0;
      let notificationsDeleted: number = 0;
      let notificationTasksVisited: number = 0;
      let notificationsVisited: number = 0;
      let notificationsSucceeded: number = 0;
      let notificationsDelayed: number = 0;
      let notificationsFailed: number = 0;

      let sendEmailsResult: Maybe<NotificationSendEmailMessagesResult>;
      let sendTextsResult: Maybe<NotificationSendTextMessagesResult>;
      let sendNotificationSummaryResult: Maybe<NotificationSendNotificationSummaryMessagesResult>;
      let sendPushNotificationsResult: Maybe<NotificationSendPushMessagesResult>;

      const sendNotificationParams: SendNotificationParams = { key: firestoreDummyKey(), throwErrorIfSent: false };
      const sendNotificationInstance = await sendNotification(sendNotificationParams);

      let excessLoopsDetected = false;

      const sendQueuedNotifications = async () => {
        const query = notificationCollectionGroup.queryDocument(notificationsPastSendAtTimeQuery());
        const notificationDocuments = await query.getDocs();

        return performAsyncTasks(
          notificationDocuments,
          async (notificationDocument) => {
            const result = await sendNotificationInstance(notificationDocument);
            onSendNotificationResult(result, notificationDocument);
            return result;
          },
          {
            maxParallelTasks
          }
        );
      };

      // iterate through all notification items that need to be synced

      while (notificationLoopCount < maxLoops) {
        const sendQueuedNotificationsResults = await sendQueuedNotifications();

        sendQueuedNotificationsResults.results.forEach((x) => {
          const result = x[1];

          if (result.success) {
            notificationsSucceeded += 1;
          } else if (result.createdBox || result.notificationBoxNeedsInitialization) {
            notificationsDelayed += 1;
          } else {
            notificationsFailed += 1;
          }

          if (result.isNotificationTask) {
            notificationTasksVisited += 1;
          }

          if (result.deletedNotification) {
            notificationsDeleted += 1;
          }

          if (result.createdBox) {
            notificationBoxesCreated += 1;
          }

          sendEmailsResult = mergeNotificationSendMessagesResult(sendEmailsResult, result.sendEmailsResult);
          sendTextsResult = mergeNotificationSendMessagesResult(sendTextsResult, result.sendTextsResult);
          sendNotificationSummaryResult = mergeNotificationSendMessagesResult(sendNotificationSummaryResult, result.sendNotificationSummaryResult);
          sendPushNotificationsResult = result.sendPushNotificationsResult ? mergeNotificationSendPushMessagesResult(sendPushNotificationsResult, result.sendPushNotificationsResult) : sendPushNotificationsResult;
        });

        const found = sendQueuedNotificationsResults.results.length;
        notificationsVisited += found;
        notificationLoopCount += 1;

        if (!found) {
          break;
        } else if (!excessLoopsDetected && notificationLoopCount > sendNotificationLoopsTaskExcessThreshold) {
          excessLoopsDetected = true;
          console.error(`sendQueuedNotifications(EXCESS_LOOPS_DETECTED): Exceeded send notification loops task excess threshold of ${sendNotificationLoopsTaskExcessThreshold}.`);
          // continue the loops
        }
      }

      const result: SendQueuedNotificationsResult = {
        excessLoopsDetected,
        notificationLoopCount,
        notificationBoxesCreated,
        notificationsDeleted,
        notificationTasksVisited,
        notificationsVisited,
        notificationsSucceeded,
        notificationsDelayed,
        notificationsFailed,
        sendEmailsResult,
        sendTextsResult,
        sendNotificationSummaryResult,
        sendPushNotificationsResult
      };

      return result;
    };
  });
}

/**
 * Factory for the `cleanupSentNotifications` action.
 *
 * Queries for {@link Notification} documents that are ready for cleanup (fully sent,
 * past the retention window) and deletes them in batches. Continues until no more
 * cleanup-eligible notifications are found.
 *
 * Also deletes every expired {@link NotificationRedirectEntry} (short link).
 *
 * @param context - The notification server actions context with Firestore and collection access.
 * @returns A transform-and-validate function that cleans up sent notification documents and returns aggregate results.
 */
export function cleanupSentNotificationsFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationCollectionGroup, notificationBoxCollection, notificationWeekCollectionFactory, notificationLoggedEventDayCollectionFactory, notificationLoggedEventDayPagedItemsCollectionFactory, notificationRedirectEntryCollection } = context;

  return firebaseServerActionTransformFunctionFactory(cleanupSentNotificationsParamsType, async () => {
    return async () => {
      let notificationBoxesUpdatesCount: number = 0;
      let notificationsDeleted: number = 0;
      const notificationTasksDeletedCount: number = 0;
      let notificationWeeksCreated: number = 0;
      let notificationWeeksUpdated: number = 0;
      let notificationLoggedEventsCleanedUp: number = 0;

      // iterate through all Notification items that need to be cleaned up

      while (true) {
        const cleanupSentNotificationsResults = await cleanupSentNotifications();

        cleanupSentNotificationsResults.results.forEach((x) => {
          const { itemsDeleted, weeksCreated, weeksUpdated, loggedEventsCleanedUp } = x[1];

          notificationsDeleted += itemsDeleted;
          notificationWeeksCreated += weeksCreated;
          notificationWeeksUpdated += weeksUpdated;
          notificationLoggedEventsCleanedUp += loggedEventsCleanedUp;
        });

        const notificationBoxesUpdated = cleanupSentNotificationsResults.results.length;
        notificationBoxesUpdatesCount += notificationBoxesUpdated;

        if (!notificationBoxesUpdated) {
          break;
        }
      }

      async function cleanupSentNotifications() {
        const query = notificationCollectionGroup.queryDocument(notificationsReadyForCleanupQuery());
        const notificationDocuments = await query.getDocs();
        const notificationDocumentsGroupedByNotificationBox = Array.from(makeValuesGroupMap(notificationDocuments, (x) => x.parent.id).values());

        return performAsyncTasks(
          notificationDocumentsGroupedByNotificationBox,
          async (notificationDocumentsInSameBox) => {
            const allPairs = await getDocumentSnapshotDataPairs(notificationDocumentsInSameBox);

            const allPairsWithDataAndMarkedDeleted = allPairs.filter((x) => x.data?.d);

            // 3-way split: tasks → direct delete; logged events → archive to NotificationLoggedEventDay; rest → archive to NotificationWeek.
            const taskPairsWithDataAndMarkedDeleted: FirestoreDocumentSnapshotDataPair<NotificationDocument>[] = [];
            const loggedEventPairsWithDataAndMarkedDeleted: FirestoreDocumentSnapshotDataPair<NotificationDocument>[] = [];
            const normalPairsWithDataAndMarkedDeleted: FirestoreDocumentSnapshotDataPair<NotificationDocument>[] = [];

            for (const pair of allPairsWithDataAndMarkedDeleted) {
              switch (pair.data?.st) {
                case NotificationSendType.TASK_NOTIFICATION:
                  taskPairsWithDataAndMarkedDeleted.push(pair);
                  break;
                case NotificationSendType.LOGGED_EVENT:
                  loggedEventPairsWithDataAndMarkedDeleted.push(pair);
                  break;
                default:
                  normalPairsWithDataAndMarkedDeleted.push(pair);
                  break;
              }
            }

            const pairsGroupedByWeek = Array.from(makeValuesGroupMap(normalPairsWithDataAndMarkedDeleted, (x) => yearWeekCode((x.data as Notification).sat)).entries());

            // batch incase there are a lot of new notifications to move to week
            const pairsGroupedByWeekInBatches = pairsGroupedByWeek.flatMap((x) => {
              const batches = batch(x[1], 40);
              return batches.map((batch) => [x[0], batch] as [number, FirestoreDocumentSnapshotDataPair<NotificationDocument>[]]);
            });

            // group logged events by ISO day string (derived from sat) for archival into NotificationLoggedEventDay.
            const pairsGroupedByLoggedEventDay = Array.from(makeValuesGroupMap(loggedEventPairsWithDataAndMarkedDeleted, (x) => notificationLoggedEventDayId((x.data as Notification).sat)).entries());

            // batch incase there are a lot of new logged events to move to a single day
            const pairsGroupedByLoggedEventDayInBatches = pairsGroupedByLoggedEventDay.flatMap((x) => {
              const batches = batch(x[1], 40);
              return batches.map((batchEntries) => [x[0], batchEntries] as [string, FirestoreDocumentSnapshotDataPair<NotificationDocument>[]]);
            });

            const notificationBoxDocument = notificationBoxCollection.documentAccessor().loadDocument(notificationDocumentsInSameBox[0].parent);

            // create/update the NotificationWeek
            const notificationWeekResults = await performAsyncTasks(pairsGroupedByWeekInBatches, async ([yearWeekCode, notificationDocumentsInSameWeek]) => {
              return firestoreContext.runTransaction(async (transaction) => {
                const notificationWeekDocument = notificationWeekCollectionFactory(notificationBoxDocument).documentAccessorForTransaction(transaction).loadDocumentForId(`${yearWeekCode}`);
                const notificationDocumentsInTransaction = loadDocumentsForDocumentReferencesFromValues(notificationCollectionGroup.documentAccessorForTransaction(transaction), notificationDocumentsInSameWeek, (x) => x.snapshot.ref);

                const notificationWeek = await notificationWeekDocument.snapshotData();

                const newItems: NotificationItem[] = filterMaybeArrayValues(
                  notificationDocumentsInSameWeek.map((x) => {
                    const data = x.data as DocumentDataWithIdAndKey<Notification>;
                    const shouldSaveToNotificationWeek = shouldSaveNotificationToNotificationWeek(data);
                    return shouldSaveToNotificationWeek ? data.n : undefined;
                  })
                );

                const n: NotificationItem[] = [...(notificationWeek?.n ?? []), ...newItems];

                if (notificationWeek) {
                  // update
                  await notificationWeekDocument.update({
                    n
                  });
                } else {
                  // create
                  await notificationWeekDocument.create({
                    w: yearWeekCode,
                    n
                  });
                }

                // delete the notification items
                await Promise.all(notificationDocumentsInTransaction.map((x) => x.accessor.delete()));

                return {
                  created: !notificationWeek
                };
              });
            });

            // create/update the NotificationLoggedEventDay
            const loggedEventDayResults = await performAsyncTasks(pairsGroupedByLoggedEventDayInBatches, async ([dayId, notificationDocumentsInSameDay]) => {
              return firestoreContext.runTransaction(async (transaction) => {
                const dayCollection = notificationLoggedEventDayCollectionFactory(notificationBoxDocument);
                const dayDocument = dayCollection.documentAccessorForTransaction(transaction).loadDocumentForId(dayId);
                const notificationDocumentsInTransaction = loadDocumentsForDocumentReferencesFromValues(notificationCollectionGroup.documentAccessorForTransaction(transaction), notificationDocumentsInSameDay, (x) => x.snapshot.ref);
                const pagedItems = notificationLoggedEventDayPagedItemsCollectionFactory(dayDocument);

                // Reads must precede writes inside a Firestore transaction. Existing paged items
                // read non-transactionally; the cleanup runs serially per box so concurrent writes
                // are not a concern here. writeAllItemsInTransaction() does its own transactional
                // read of existing page IDs, so it must run before any other transactional write.
                const [dayWrapper, existingItems] = await Promise.all([dayDocument.snapshotData(), pagedItems.loadAllItems()]);

                const newItems = notificationDocumentsInSameDay.map((x) => (x.data as DocumentDataWithIdAndKey<Notification>).n);
                await pagedItems.writeAllItemsInTransaction(transaction, [...existingItems, ...newItems]);

                if (!dayWrapper) {
                  await dayDocument.create({ d: dayId });
                }

                // delete the source notification docs in the same transaction
                await Promise.all(notificationDocumentsInTransaction.map((x) => x.accessor.delete()));

                return {
                  itemsAppended: newItems.length
                };
              });
            });

            // delete all the task notifications
            const writeBatch = firestoreContext.batch();
            const writeBatchAccessor = notificationCollectionGroup.documentAccessorForTransaction(writeBatch);
            await Promise.all(taskPairsWithDataAndMarkedDeleted.map((x) => writeBatchAccessor.loadDocumentFrom(x.document).accessor.delete()));
            await writeBatch.commit();

            let weeksCreated = 0;
            let weeksUpdated = 0;
            const tasksDeleted = taskPairsWithDataAndMarkedDeleted.length;
            let loggedEventsCleanedUp = 0;

            notificationWeekResults.results.forEach((x) => {
              if (x[1].created) {
                weeksCreated += 1;
              } else {
                weeksUpdated += 1;
              }
            });

            loggedEventDayResults.results.forEach((x) => {
              loggedEventsCleanedUp += x[1].itemsAppended;
            });

            return {
              weeksCreated,
              weeksUpdated,
              itemsDeleted: allPairsWithDataAndMarkedDeleted.length,
              tasksDeleted,
              loggedEventsCleanedUp
            };
          },
          {
            maxParallelTasks: 10
          }
        );
      }

      const notificationRedirectEntriesDeleted = await deleteExpiredNotificationRedirectEntries({ firestoreContext, notificationRedirectEntryCollection });

      const result: CleanupSentNotificationsResult = {
        notificationBoxesUpdatesCount,
        notificationTasksDeletedCount,
        notificationsDeleted,
        notificationWeeksCreated,
        notificationWeeksUpdated,
        notificationLoggedEventsCleanedUp,
        notificationRedirectEntriesDeleted
      };

      return result;
    };
  });
}

/**
 * Factory for the `cleanupOldNotificationLoggedEventDays` action.
 *
 * Queries the {@link NotificationLoggedEventDayFirestoreCollectionGroup} for day documents whose
 * ISO day string ID is older than `now - retentionDays`, then deletes each old day's wrapper doc
 * and all of its nested page documents (the paged `_index` plus every page).
 *
 * For each old day, all docs in the day's paged subcollection are deleted before the wrapper doc
 * itself, so a partial failure leaves the index pointing at zero pages rather than orphaned ones.
 *
 * @param context - The notification server actions context with paged-items collection access.
 * @returns A transform-and-validate function that purges old logged-event days and returns aggregate counts.
 */
export function cleanupOldNotificationLoggedEventDaysFactory(context: NotificationServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationLoggedEventDayCollectionGroup, notificationLoggedEventDayPagedItemsCollectionFactory } = context;

  async function deleteOldLoggedEventDay(dayDocument: NotificationLoggedEventDayDocument): Promise<{ pageDocsDeleted: number }> {
    const pagesCollection = notificationLoggedEventDayPagedItemsCollectionFactory(dayDocument);
    // List all page docs in the day's paged subcollection — both numbered pages and the `_index`.
    const allPageDocs = await pagesCollection.queryDocument().getDocs();

    return firestoreContext.runTransaction(async (transaction) => {
      const pageTxAccessor = pagesCollection.documentAccessorForTransaction(transaction);
      const dayTxAccessor = notificationLoggedEventDayCollectionGroup.documentAccessorForTransaction(transaction);

      // Delete every page (numbered pages first; the `_index` is included in the same batch).
      await Promise.all(allPageDocs.map((pageDoc) => pageTxAccessor.loadDocumentFrom(pageDoc).accessor.delete()));
      // Delete the day wrapper itself last.
      await dayTxAccessor.loadDocumentFrom(dayDocument).accessor.delete();

      return { pageDocsDeleted: allPageDocs.length };
    });
  }

  return firebaseServerActionTransformFunctionFactory(cleanupOldNotificationLoggedEventDaysParamsType, async (params) => {
    return async () => {
      const now = new Date();
      const oldDaysQuery = notificationLoggedEventDayCollectionGroup.queryDocument(notificationLoggedEventDaysOlderThanQuery(params.retentionDays, now));
      const oldDayDocuments = await oldDaysQuery.getDocs();

      let daysDeleted = 0;
      let pagesDeleted = 0;

      const deleteResults = await performAsyncTasks(oldDayDocuments, deleteOldLoggedEventDay, {
        maxParallelTasks: 10
      });

      deleteResults.results.forEach((entry) => {
        daysDeleted += 1;
        pagesDeleted += entry[1].pageDocsDeleted;
      });

      const result: CleanupOldNotificationLoggedEventDaysResult = {
        daysDeleted,
        pagesDeleted
      };

      return result;
    };
  });
}
