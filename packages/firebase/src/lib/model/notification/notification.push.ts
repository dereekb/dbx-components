/**
 * @module notification.push
 *
 * Push (`PUSH` / `p`) delivery method model: the client-visible device summary stored on a NotificationUser,
 * the device id derived from a push target, and the constants shared by the browser and the server.
 *
 * The push target (an FCM Installation ID, or a legacy registration token) is server-only. It lives on the
 * server-only `NotificationPushDevice` (`npd`) collection in `@dereekb/firebase-server/model`, never on the
 * NotificationUser. The NotificationUser only carries {@link NotificationUserPushDevice} summaries keyed by
 * {@link NotificationPushDeviceId}.
 */
import { type Maybe, sha256Hex } from '@dereekb/util';
import { firestoreDate, firestoreEnum, firestoreString, firestoreSubObject, optionalFirestoreField, optionalFirestoreString } from '../../common';

// MARK: Types
/**
 * Identifier of a push device: the lowercase SHA-256 hex digest (64 characters) of its {@link NotificationPushDeviceTarget}.
 *
 * Deterministic, so one browser install always maps to the same id, and the browser can derive its own id from its target
 * without storing anything. Used as the `npd` document id and as the `pd[].i` value on the NotificationUser.
 *
 * @semanticType
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notification
 */
export type NotificationPushDeviceId = string;

/**
 * The address a push is sent to: an FCM Installation ID (FID) or a legacy FCM registration token.
 *
 * Server-only. It is stored only on the server-only `npd` collection and never appears on the NotificationUser, the
 * Notification, health check results or logs.
 *
 * @semanticType
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notification
 */
export type NotificationPushDeviceTarget = string;

/**
 * What kind of address a {@link NotificationPushDeviceTarget} is.
 */
export enum NotificationPushDeviceTargetKind {
  /**
   * A Firebase Installation ID, registered through the web SDK's `register()` / `onRegistered()`. The preferred kind.
   */
  FID = 'f',
  /**
   * A legacy FCM registration token from `getToken()`. Kept representable for older clients.
   */
  TOKEN = 't'
}

/**
 * The platform a push device runs on.
 *
 * `a` (Android) and `i` (iOS) are reserved for a future native wrapper.
 */
export enum NotificationPushDevicePlatform {
  /**
   * A browser, receiving web push through a service worker.
   */
  WEB = 'w'
}

// MARK: Constants
/**
 * Maximum number of push devices kept per user. Registering one more evicts the least recently refreshed device.
 */
export const NOTIFICATION_USER_PUSH_DEVICE_MAX = 10;

/**
 * Number of days without a refresh after which the scheduled cleanup removes a push device.
 *
 * Matches FCM's documented 270-day expiry for inactive Android installs. Web has no documented expiry.
 */
export const NOTIFICATION_PUSH_DEVICE_STALE_DAYS = 270;

/**
 * Push `data` key carrying the notification's id.
 */
export const NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY = 'dbxNid';

/**
 * Push `data` key carrying the notification's template type.
 */
export const NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY = 'dbxType';

/**
 * Push `data` key carrying a delivery check probe id. The browser acknowledges a probe by sending this id back
 * through `healthCheck({ acknowledgedProbeIds })`.
 */
export const NOTIFICATION_PUSH_DATA_PROBE_ID_KEY = 'dbxProbe';

/**
 * Derives the {@link NotificationPushDeviceId} for a push target.
 *
 * @param target - The FID or registration token.
 * @returns The lowercase SHA-256 hex digest of the target.
 */
export function notificationPushDeviceIdForTarget(target: NotificationPushDeviceTarget): NotificationPushDeviceId {
  return sha256Hex(target);
}

// MARK: NotificationUserPushDevice
/**
 * Client-visible summary of one push device, stored in `NotificationUser.pd`. Carries no target.
 *
 * Written only by the push device actions, in the same transaction as the device's server-only `npd` document.
 *
 * @dbxModelVariable pushDevice
 */
export interface NotificationUserPushDevice {
  /**
   * The device id.
   *
   * @dbxModelVariable id
   */
  i: NotificationPushDeviceId;
  /**
   * Label shown to the user, e.g. "Chrome on macOS".
   *
   * @dbxModelVariable label
   */
  n?: Maybe<string>;
  /**
   * The device platform.
   *
   * @dbxModelVariable platform
   */
  p: NotificationPushDevicePlatform;
  /**
   * The web origin the device registered from.
   *
   * @dbxModelVariable origin
   */
  o?: Maybe<string>;
  /**
   * When the device was first registered for this user.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
  /**
   * When the device was last registered or refreshed. Records app opens, not FCM reachability.
   *
   * @dbxModelVariable refreshedAt
   */
  rat: Date;
}

/**
 * Firestore sub-object converter for {@link NotificationUserPushDevice}.
 */
export const firestoreNotificationUserPushDevice = /* @__PURE__ */ firestoreSubObject<NotificationUserPushDevice>({
  objectField: {
    fields: {
      i: firestoreString(),
      n: optionalFirestoreString(),
      p: firestoreEnum<NotificationPushDevicePlatform>({ default: NotificationPushDevicePlatform.WEB }),
      o: optionalFirestoreString(),
      cat: firestoreDate({ saveDefaultAsNow: true }),
      rat: firestoreDate({ saveDefaultAsNow: true })
    }
  }
});

const notificationUserPushDeviceMapFunctions = firestoreNotificationUserPushDevice.mapFunctions;

/**
 * The Firestore data form of a {@link NotificationUserPushDevice}.
 */
export type NotificationUserPushDeviceData = ReturnType<typeof notificationUserPushDeviceMapFunctions.to>;

/**
 * Optional Firestore array field for `NotificationUser.pd`.
 *
 * An empty array is stored as an empty array (not skipped), so removing the last device clears the stored list.
 */
export const optionalFirestoreNotificationUserPushDeviceArray = /* @__PURE__ */ optionalFirestoreField<NotificationUserPushDevice[], NotificationUserPushDeviceData[]>({
  transformFromData: (x) => x.map((y) => notificationUserPushDeviceMapFunctions.from(y)),
  transformToData: (x) => x.map((y) => notificationUserPushDeviceMapFunctions.to(y))
});

/**
 * Input for {@link addNotificationUserPushDevice}.
 */
export interface AddNotificationUserPushDeviceInput {
  /**
   * The user's current devices.
   */
  readonly pd: Maybe<NotificationUserPushDevice[]>;
  /**
   * The device to add or replace.
   */
  readonly device: NotificationUserPushDevice;
  /**
   * Maximum number of devices to keep. Defaults to {@link NOTIFICATION_USER_PUSH_DEVICE_MAX}.
   */
  readonly max?: Maybe<number>;
}

/**
 * Result of {@link addNotificationUserPushDevice}.
 */
export interface AddNotificationUserPushDeviceResult {
  /**
   * The updated devices.
   */
  readonly pd: NotificationUserPushDevice[];
  /**
   * Ids of the devices evicted to stay within the cap. Their `npd` documents should be deleted.
   */
  readonly evictedDeviceIds: NotificationPushDeviceId[];
}

/**
 * Adds a device to a user's device list, or replaces the entry with the same id (keeping its original `cat`).
 *
 * When the list then exceeds `max`, the least recently refreshed (`rat`) devices other than the added one are evicted.
 *
 * @param input - The current devices, the device to add and the optional cap.
 * @returns The updated devices and the ids of any evicted devices.
 */
export function addNotificationUserPushDevice(input: AddNotificationUserPushDeviceInput): AddNotificationUserPushDeviceResult {
  const { pd: currentPd, device, max: inputMax } = input;
  const max = Math.max(1, inputMax ?? NOTIFICATION_USER_PUSH_DEVICE_MAX);
  const current = currentPd ?? [];
  const existing = current.find((x) => x.i === device.i);
  const added: NotificationUserPushDevice = existing ? { ...device, cat: existing.cat } : device;
  const others = current.filter((x) => x.i !== device.i);

  let evictedDeviceIds: NotificationPushDeviceId[] = [];
  let kept = others;

  const overflow = others.length + 1 - max;

  if (overflow > 0) {
    const byOldestRefresh = [...others].sort((a, b) => a.rat.getTime() - b.rat.getTime());
    evictedDeviceIds = byOldestRefresh.slice(0, overflow).map((x) => x.i);
    const evictedSet = new Set(evictedDeviceIds);
    kept = others.filter((x) => !evictedSet.has(x.i));
  }

  return {
    pd: [...kept, added],
    evictedDeviceIds
  };
}

/**
 * Removes the given devices from a user's device list. Unknown ids are ignored.
 *
 * @param pd - The user's current devices.
 * @param deviceIds - The ids to remove.
 * @returns The remaining devices.
 */
export function removeNotificationUserPushDevices(pd: Maybe<NotificationUserPushDevice[]>, deviceIds: Iterable<NotificationPushDeviceId>): NotificationUserPushDevice[] {
  const removeSet = new Set(deviceIds);
  return (pd ?? []).filter((x) => !removeSet.has(x.i));
}
