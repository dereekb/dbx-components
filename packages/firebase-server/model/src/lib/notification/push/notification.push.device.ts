/**
 * @module notification.push.device
 *
 * The server-only push device registry: one `npd` (NotificationPushDevice) document per push target, keyed by its
 * {@link NotificationPushDeviceId}. It holds the push target (FID or token) that the client-visible `NotificationUser.pd`
 * summary deliberately leaves out, plus per-device delivery counters.
 *
 * Server-side only, like `uecp`: there is deliberately no `firestore.rules` match block, so every client read and write is denied,
 * and no client collection is registered. The collection is built from the notification context's `firestoreContext`.
 */
import { type Maybe } from '@dereekb/util';
import {
  AbstractFirestoreDocument,
  type CollectionReference,
  copyUserRelatedDataAccessorFactoryFunction,
  type FirebaseAuthUserId,
  type FirestoreCollection,
  type FirestoreContext,
  type FirestoreQueryConstraint,
  firestoreDate,
  firestoreEnum,
  firestoreModelIdentity,
  firestoreNumber,
  firestoreString,
  firestoreUID,
  type NotificationPushDeviceTarget,
  NotificationPushDevicePlatform,
  NotificationPushDeviceTargetKind,
  optionalFirestoreDate,
  optionalFirestoreString,
  snapshotConverterFunctions,
  type UserRelated,
  where
} from '@dereekb/firebase';

// MARK: Identity
/**
 * Identity of the server-only NotificationPushDevice collection (`npd`). Deliberately has no `firestore.rules` match block.
 */
export const notificationPushDeviceIdentity = firestoreModelIdentity('notificationPushDevice', 'npd');

// MARK: Model
/**
 * A user's push device, keyed by the SHA-256 of its target (`notificationPushDeviceIdForTarget`). Server-side only.
 *
 * Every write that adds or removes a device also updates the owner's `NotificationUser.pd` / `pdc` in the same transaction.
 */
export interface NotificationPushDevice extends UserRelated {
  /**
   * What kind of target {@link tg} is.
   */
  k: NotificationPushDeviceTargetKind;
  /**
   * The push target: the FID or registration token. Never leaves the server.
   */
  tg: NotificationPushDeviceTarget;
  /**
   * The device platform.
   */
  p: NotificationPushDevicePlatform;
  /**
   * The web origin the device registered from.
   */
  o?: Maybe<string>;
  /**
   * Label shown to the user.
   */
  n?: Maybe<string>;
  /**
   * When the device was registered for its current user.
   */
  cat: Date;
  /**
   * When the device was last registered or refreshed. The stale-device cleanup removes devices not refreshed for a long time.
   */
  rat: Date;
  /**
   * When FCM last accepted a push to this device.
   */
  lsat?: Maybe<Date>;
  /**
   * When a push to this device last failed.
   */
  lfat?: Maybe<Date>;
  /**
   * The error code of the last failed push.
   */
  lfc?: Maybe<string>;
  /**
   * When the browser last acknowledged a delivery check test push.
   */
  lpat?: Maybe<Date>;
  /**
   * Number of pushes FCM accepted for this device.
   */
  sc: number;
  /**
   * Number of pushes to this device that failed.
   */
  fc: number;
}

export class NotificationPushDeviceDocument extends AbstractFirestoreDocument<NotificationPushDevice, NotificationPushDeviceDocument, typeof notificationPushDeviceIdentity> {
  get modelIdentity() {
    return notificationPushDeviceIdentity;
  }
}

/**
 * Firestore snapshot converter for {@link NotificationPushDevice} documents.
 */
export const notificationPushDeviceConverter = snapshotConverterFunctions<NotificationPushDevice>({
  fields: {
    uid: firestoreUID(),
    k: firestoreEnum<NotificationPushDeviceTargetKind>({ default: NotificationPushDeviceTargetKind.FID }),
    tg: firestoreString(),
    p: firestoreEnum<NotificationPushDevicePlatform>({ default: NotificationPushDevicePlatform.WEB }),
    o: optionalFirestoreString(),
    n: optionalFirestoreString(),
    cat: firestoreDate({ saveDefaultAsNow: true }),
    rat: firestoreDate({ saveDefaultAsNow: true }),
    lsat: optionalFirestoreDate(),
    lfat: optionalFirestoreDate(),
    lfc: optionalFirestoreString(),
    lpat: optionalFirestoreDate(),
    sc: firestoreNumber({ default: 0 }),
    fc: firestoreNumber({ default: 0 })
  }
});

/**
 * Accessor factory that copies user-related data for {@link NotificationPushDevice} documents.
 */
export const notificationPushDeviceAccessorFactory = copyUserRelatedDataAccessorFactoryFunction<NotificationPushDevice>();

// MARK: Collection
/**
 * Creates the collection reference for {@link NotificationPushDevice} documents.
 *
 * @param context - The Firestore context.
 * @returns The collection reference.
 */
export function notificationPushDeviceCollectionReference(context: FirestoreContext): CollectionReference<NotificationPushDevice> {
  return context.collection(notificationPushDeviceIdentity.collectionName);
}

/**
 * Typed Firestore collection for {@link NotificationPushDevice} documents.
 */
export type NotificationPushDeviceFirestoreCollection = FirestoreCollection<NotificationPushDevice, NotificationPushDeviceDocument>;

/**
 * Creates the {@link NotificationPushDeviceFirestoreCollection} for a Firestore context.
 *
 * @param firestoreContext - The Firestore context.
 * @returns The collection.
 */
export function notificationPushDeviceFirestoreCollection(firestoreContext: FirestoreContext): NotificationPushDeviceFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: notificationPushDeviceIdentity,
    converter: notificationPushDeviceConverter,
    accessorFactory: notificationPushDeviceAccessorFactory,
    collection: notificationPushDeviceCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationPushDeviceDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: Queries
/**
 * Query constraints for a user's push devices.
 *
 * @param uid - The user.
 * @returns The query constraints.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationPushDevice
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function notificationPushDevicesForUidQuery(uid: FirebaseAuthUserId): FirestoreQueryConstraint[] {
  return [where<NotificationPushDevice>('uid', '==', uid)];
}

/**
 * Query constraints for push devices not refreshed since the given date. Single-field, so it needs no composite index.
 *
 * @param date - Devices refreshed at or before this date match.
 * @returns The query constraints.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationPushDevice
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory sweep
 */
export function notificationPushDevicesNotRefreshedSinceQuery(date: Date): FirestoreQueryConstraint[] {
  return [where<NotificationPushDevice>('rat', '<=', date)];
}
