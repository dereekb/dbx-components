/**
 * @module notification.push.send.service
 *
 * The FCM-backed {@link NotificationPushSendService}: turns each push request into one FCM message per device, sends them through an
 * {@link FcmSender}, classifies FCM's answers (see {@link classifyNotificationPushSendResults}) and keeps the device registry in step —
 * counters and timestamps on `npd`, and pruning devices FCM reports gone.
 */
import { type Maybe, type Minutes, type Seconds, type WebsiteUrl, filterMaybeArrayValues } from '@dereekb/util';
import { type FirebaseAuthUserId, getDocumentSnapshotDataPairs, loadDocumentsForIds, type NotificationMessage, type NotificationMessagePushUrgency, type NotificationPushDeviceId, type NotificationSendPushMessagesResult, resolveNotificationMessagePushContent } from '@dereekb/firebase';
import { type FcmMessage, type FcmSender, type FcmSendResult, FcmErrorCode, isFcmConfigurationError, isFcmTargetGoneError } from '@dereekb/firebase-server';
import type { BaseNotificationServerActionsContext } from '../notification.action.server';
import { type NotificationPushSendRequest, type NotificationPushSendService } from '../notification.send.service';
import { type NotificationPushDevice, type NotificationPushDeviceFirestoreCollection, notificationPushDeviceFirestoreCollection } from './notification.push.device';
import { type RemoveNotificationPushDevicesFunction, removeNotificationPushDevicesFunction } from './notification.push.device.action';
import { notificationPushSendServiceHealthCheckService } from './notification.push.healthcheck';
import { fcmMessageForNotificationPushContent, logNotificationPushRejections, type NotificationPushRejection } from './notification.push.send.service.util';

/**
 * Maximum number of messages handed to the sender at once.
 */
export const NOTIFICATION_PUSH_SEND_CHUNK_SIZE = 500;

/**
 * Number of devices whose counters are written per write batch (two writes each).
 */
export const NOTIFICATION_PUSH_DEVICE_COUNTER_BATCH_SIZE = 200;

// MARK: Classification
/**
 * One sent push: the device and the recipient it was sent for.
 */
export interface NotificationPushSendEntry {
  readonly deviceId: NotificationPushDeviceId;
  readonly uid: FirebaseAuthUserId;
}

/**
 * A device whose push failed and should record the failure (`fc`, `lfat`, `lfc`).
 */
export interface NotificationPushDeviceFailure {
  readonly deviceId: NotificationPushDeviceId;
  readonly code: string;
}

/**
 * Result of {@link classifyNotificationPushSendResults}.
 */
export interface ClassifyNotificationPushSendResultsResult extends NotificationSendPushMessagesResult {
  /**
   * Devices to remove, grouped by their owner.
   */
  readonly removedByUid: Map<FirebaseAuthUserId, NotificationPushDeviceId[]>;
  /**
   * Devices whose failure should be recorded.
   */
  readonly deviceFailures: NotificationPushDeviceFailure[];
  /**
   * Payload error messages from FCM, for logging (never contains a target).
   */
  readonly payloadErrorMessages: string[];
}

/**
 * Classifies FCM's answers for a set of pushes:.
 *
 * | FCM result | Device | Push |
 * |---|---|---|
 * | success | `sc` +1, `lsat` | success |
 * | UNREGISTERED, SENDER_ID_MISMATCH, NOT_FOUND | removed | ignored |
 * | INVALID_ARGUMENT, when the same recipient's push succeeded on another device | removed | ignored |
 * | INVALID_ARGUMENT, otherwise (payload problem) | failure recorded | ignored; `payloadErrorCode` when every push failed this way |
 * | THIRD_PARTY_AUTH_ERROR, UNAUTHENTICATED, PERMISSION_DENIED | kept | failed; `configErrorCode` |
 * | anything else (quota, unavailable, internal, timeout) | failure recorded | failed (retried) |
 *
 * @param entries - The sent pushes, in send order.
 * @param results - FCM's answers, one per entry, in the same order.
 * @returns The classified result.
 */
export function classifyNotificationPushSendResults(entries: NotificationPushSendEntry[], results: FcmSendResult[]): ClassifyNotificationPushSendResultsResult {
  const success: NotificationPushDeviceId[] = [];
  const failed: NotificationPushDeviceId[] = [];
  const ignored: NotificationPushDeviceId[] = [];
  const removed: NotificationPushDeviceId[] = [];
  const removedByUid = new Map<FirebaseAuthUserId, NotificationPushDeviceId[]>();
  const deviceFailures: NotificationPushDeviceFailure[] = [];
  const payloadErrorMessages: string[] = [];
  const uidsWithSuccess = new Set<FirebaseAuthUserId>();

  let configErrorCode: Maybe<string>;
  let payloadFailureCount = 0;

  entries.forEach((entry, i) => {
    if (results[i]?.success) {
      uidsWithSuccess.add(entry.uid);
    }
  });

  function remove(entry: NotificationPushSendEntry) {
    removed.push(entry.deviceId);
    ignored.push(entry.deviceId);
    const ids = removedByUid.get(entry.uid) ?? [];
    ids.push(entry.deviceId);
    removedByUid.set(entry.uid, ids);
  }

  entries.forEach((entry, i) => {
    const result = results[i];

    if (result == null) {
      failed.push(entry.deviceId);
    } else if (result.success) {
      success.push(entry.deviceId);
    } else {
      const { code, message } = result.error;

      if (isFcmTargetGoneError(code)) {
        remove(entry);
      } else if (code === FcmErrorCode.INVALID_ARGUMENT) {
        if (uidsWithSuccess.has(entry.uid)) {
          // the same message was accepted for another device, so the payload is valid and this target is bad
          remove(entry);
        } else {
          payloadFailureCount += 1;
          ignored.push(entry.deviceId);
          deviceFailures.push({ deviceId: entry.deviceId, code });
          payloadErrorMessages.push(message);
        }
      } else if (isFcmConfigurationError(code)) {
        configErrorCode = configErrorCode ?? code;
        failed.push(entry.deviceId);
      } else {
        failed.push(entry.deviceId);
        deviceFailures.push({ deviceId: entry.deviceId, code });
      }
    }
  });

  const payloadErrorCode = entries.length > 0 && payloadFailureCount === entries.length ? FcmErrorCode.INVALID_ARGUMENT : undefined;

  return { success, failed, ignored, removed, configErrorCode, payloadErrorCode, removedByUid, deviceFailures, payloadErrorMessages };
}

// MARK: Messages
/**
 * Defaults applied to every push.
 */
export interface NotificationPushSendServiceDefaults {
  readonly icon?: Maybe<WebsiteUrl>;
  readonly ttl?: Maybe<Seconds>;
  readonly urgency?: Maybe<NotificationMessagePushUrgency>;
}

/**
 * Delivery check test push settings.
 */
export interface NotificationPushSendServiceProbeConfig {
  readonly title?: Maybe<string>;
  readonly body?: Maybe<string>;
  /**
   * Minutes to wait for the browser to acknowledge a test push before reporting it as not acknowledged. Defaults to 3.
   */
  readonly timeoutMinutes?: Maybe<Minutes>;
}

// MARK: Service
/**
 * Configuration for {@link notificationPushSendService}.
 */
export interface NotificationPushSendServiceConfig {
  /**
   * The notification context; its `firestoreContext` and `notificationUserCollection` are used for the device registry.
   */
  readonly context: Pick<BaseNotificationServerActionsContext, 'firestoreContext' | 'notificationUserCollection'>;
  /**
   * The FCM sender, e.g. `fcmHttpV1SenderForFirebaseAdminApp(app)`.
   */
  readonly sender: FcmSender;
  /**
   * The app's base url. Relative links resolve against it, and links on another origin fall back to it.
   */
  readonly baseUrl: WebsiteUrl;
  /**
   * Validate every push without delivering it.
   */
  readonly dryRun?: Maybe<boolean>;
  readonly defaults?: Maybe<NotificationPushSendServiceDefaults>;
  readonly probe?: Maybe<NotificationPushSendServiceProbeConfig>;
}

/**
 * Internals shared by the push send service and its delivery check.
 */
export interface NotificationPushSendServiceInternals extends NotificationPushSendServiceConfig {
  readonly notificationPushDeviceCollection: NotificationPushDeviceFirestoreCollection;
  readonly removeNotificationPushDevices: RemoveNotificationPushDevicesFunction;
  /**
   * Loads the devices for the given ids. Missing devices are absent from the map.
   */
  loadDevices(deviceIds: NotificationPushDeviceId[]): Promise<Map<NotificationPushDeviceId, NotificationPushDevice>>;
  /**
   * Sends the messages in chunks and returns the results in order.
   */
  sendMessages(messages: FcmMessage[]): Promise<FcmSendResult[]>;
  /**
   * Records the outcome of sent pushes on the devices and prunes removed devices. Best effort: errors are logged, never thrown.
   */
  recordOutcome(classified: ClassifyNotificationPushSendResultsResult): Promise<void>;
}

/**
 * Creates the shared internals for {@link notificationPushSendService}.
 *
 * @param config - The service configuration.
 * @returns The internals.
 */
export function notificationPushSendServiceInternals(config: NotificationPushSendServiceConfig): NotificationPushSendServiceInternals {
  const { context, sender, dryRun } = config;
  const { firestoreContext, notificationUserCollection } = context;
  const notificationPushDeviceCollection = notificationPushDeviceFirestoreCollection(firestoreContext);
  const removeNotificationPushDevices = removeNotificationPushDevicesFunction({ firestoreContext, notificationUserCollection, notificationPushDeviceCollection });

  async function loadDevices(deviceIds: NotificationPushDeviceId[]): Promise<Map<NotificationPushDeviceId, NotificationPushDevice>> {
    const map = new Map<NotificationPushDeviceId, NotificationPushDevice>();

    if (deviceIds.length > 0) {
      const documents = loadDocumentsForIds(notificationPushDeviceCollection.documentAccessor(), Array.from(new Set(deviceIds)));
      const pairs = await getDocumentSnapshotDataPairs(documents);

      pairs.forEach((x) => {
        if (x.data != null) {
          map.set(x.document.id, x.data);
        }
      });
    }

    return map;
  }

  async function sendMessages(messages: FcmMessage[]): Promise<FcmSendResult[]> {
    const results: FcmSendResult[] = [];

    for (let i = 0; i < messages.length; i += NOTIFICATION_PUSH_SEND_CHUNK_SIZE) {
      const chunk = messages.slice(i, i + NOTIFICATION_PUSH_SEND_CHUNK_SIZE);
      const chunkResults = await sender.send(chunk, { dryRun });
      results.push(...chunkResults);
    }

    return results;
  }

  async function recordOutcome(classified: ClassifyNotificationPushSendResultsResult): Promise<void> {
    const now = new Date();
    const removedSet = new Set(classified.removed ?? []);
    const counterUpdates: { readonly deviceId: NotificationPushDeviceId; readonly success: boolean; readonly code?: string }[] = [
      ...classified.success.map((deviceId) => ({ deviceId, success: true })),
      ...classified.deviceFailures.filter((x) => !removedSet.has(x.deviceId)).map((x) => ({ deviceId: x.deviceId, success: false, code: x.code }))
    ];

    for (let i = 0; i < counterUpdates.length; i += NOTIFICATION_PUSH_DEVICE_COUNTER_BATCH_SIZE) {
      const chunk = counterUpdates.slice(i, i + NOTIFICATION_PUSH_DEVICE_COUNTER_BATCH_SIZE);

      try {
        const writeBatch = firestoreContext.batch();
        const accessor = notificationPushDeviceCollection.documentAccessorForTransaction(writeBatch);

        await Promise.all(
          chunk.map(async (x) => {
            const document = accessor.loadDocumentForId(x.deviceId);

            if (x.success) {
              await document.update({ lsat: now });
              await document.increment({ sc: 1 });
            } else {
              await document.update({ lfat: now, lfc: x.code });
              await document.increment({ fc: 1 });
            }
          })
        );

        await writeBatch.commit();
      } catch (e) {
        console.error('notificationPushSendService(): failed to record push device counters.', e);
      }
    }

    for (const [uid, deviceIds] of classified.removedByUid) {
      try {
        await removeNotificationPushDevices({ uid, deviceIds });
      } catch (e) {
        console.error('notificationPushSendService(): failed to remove push devices FCM reported gone.', e);
      }
    }

    if (classified.payloadErrorMessages.length > 0) {
      console.warn(`notificationPushSendService(): FCM rejected ${classified.payloadErrorMessages.length} push payload(s): ${classified.payloadErrorMessages.slice(0, 3).join(' | ')}`);
    }
  }

  return { ...config, notificationPushDeviceCollection, removeNotificationPushDevices, loadDevices, sendMessages, recordOutcome };
}

/**
 * Creates the FCM-backed {@link NotificationPushSendService}, including its delivery check ({@link notificationPushSendServiceHealthCheckService}).
 *
 * For each request it loads the requested devices; a missing device, or one now registered to another user, is ignored and dropped from
 * the recipient's `pd`. It then sends one FCM message per device (in chunks of 500), classifies the results, records counters and prunes
 * devices FCM reports gone.
 *
 * @param config - The context, sender, base url and defaults.
 * @returns The push send service.
 */
export function notificationPushSendService(config: NotificationPushSendServiceConfig): NotificationPushSendService {
  const internals = notificationPushSendServiceInternals(config);
  const { baseUrl, defaults, loadDevices, sendMessages, recordOutcome, removeNotificationPushDevices } = internals;

  return {
    healthCheckService: notificationPushSendServiceHealthCheckService(internals),
    buildSendInstanceForPushNotificationMessages: async (requests: NotificationPushSendRequest[]) => {
      const devices = await loadDevices(requests.flatMap((x) => x.deviceIds));

      const entries: NotificationPushSendEntry[] = [];
      const messages: FcmMessage[] = [];
      const ignored: NotificationPushDeviceId[] = [];
      const staleByUid = new Map<FirebaseAuthUserId, NotificationPushDeviceId[]>();

      requests.forEach(({ message, deviceIds }: { readonly message: NotificationMessage; readonly deviceIds: NotificationPushDeviceId[] }) => {
        const uid = message.inputContext.recipient.uid;
        const content = resolveNotificationMessagePushContent(message, { baseUrl, defaultIcon: defaults?.icon, defaultTtl: defaults?.ttl, defaultUrgency: defaults?.urgency });

        deviceIds.forEach((deviceId) => {
          const device = devices.get(deviceId);

          if (uid == null || device == null || device.uid !== uid) {
            ignored.push(deviceId);

            if (uid != null) {
              const ids = staleByUid.get(uid) ?? [];
              ids.push(deviceId);
              staleByUid.set(uid, ids);
            }
          } else {
            entries.push({ deviceId, uid });
            messages.push(fcmMessageForNotificationPushContent(device, content));
          }
        });
      });

      return async () => {
        const results = await sendMessages(messages);
        const classified = classifyNotificationPushSendResults(entries, results);
        const removedSet = new Set(classified.removed);
        const rejections: NotificationPushRejection[] = [];

        entries.forEach(({ deviceId }, i) => {
          const result = results[i];

          if (result && !result.success) {
            rejections.push({ deviceId, device: devices.get(deviceId) as NotificationPushDevice, code: result.error.code, removed: removedSet.has(deviceId) });
          }
        });

        logNotificationPushRejections({ source: 'notification', rejections });
        await recordOutcome(classified);

        for (const [uid, deviceIds] of staleByUid) {
          try {
            await removeNotificationPushDevices({ uid, deviceIds });
          } catch (e) {
            console.error('notificationPushSendService(): failed to drop missing push devices.', e);
          }
        }

        const result: NotificationSendPushMessagesResult = {
          success: classified.success,
          failed: classified.failed,
          ignored: filterMaybeArrayValues([...classified.ignored, ...ignored]),
          removed: classified.removed,
          configErrorCode: classified.configErrorCode,
          payloadErrorCode: classified.payloadErrorCode
        };

        return result;
      };
    }
  };
}

/**
 * Creates a {@link NotificationPushSendService} that sends nothing: every device is reported as ignored. It has no delivery check.
 *
 * Use it for local development without FCM credentials: devices can still be registered, and notifications complete without pushing.
 *
 * @returns The push send service.
 */
export function ignoreSendNotificationPushSendService(): NotificationPushSendService {
  return {
    buildSendInstanceForPushNotificationMessages: async (requests: NotificationPushSendRequest[]) => {
      const ignored = requests.flatMap((x) => x.deviceIds);
      return async () => ({ success: [], failed: [], ignored });
    }
  };
}
