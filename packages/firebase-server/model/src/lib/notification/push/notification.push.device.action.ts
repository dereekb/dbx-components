/**
 * @module notification.push.device.action
 *
 * Server actions for the push device registry: register, refresh and remove a user's push devices, prune devices FCM
 * reports gone, and clean up stale devices. Every action keeps the server-only `npd` documents and the owner's
 * `NotificationUser.pd` / `pdc` summary consistent by writing them in one transaction.
 */
import { type Maybe, areEqualPOJOValuesUsingPojoFilter, filterNullAndUndefinedValues, unique } from '@dereekb/util';
import { assertSnapshotData } from '@dereekb/firebase-server';
import {
  addNotificationUserPushDevice,
  type FirebaseAuthUserId,
  NOTIFICATION_PUSH_DEVICE_STALE_DAYS,
  NOTIFICATION_USER_PUSH_DEVICE_MAX,
  NotificationDeliveryMethod,
  type NotificationPushDeviceId,
  NotificationPushDevicePlatform,
  NotificationPushDeviceTargetKind,
  type NotificationTemplateType,
  type NotificationUser,
  type NotificationUserDocument,
  type NotificationUserPushDevice,
  notificationPushDeviceIdForTarget,
  notificationTemplateTypeInfoSendsPush,
  registerNotificationUserPushDeviceParamsType,
  type RegisterNotificationUserPushDeviceResult,
  removeNotificationUserPushDeviceParamsType,
  type RemoveNotificationUserPushDeviceResult,
  removeNotificationUserPushDevices,
  updateNotificationUserDefaultNotificationBoxRecipientConfig,
  updateNotificationUserPushDeviceParamsType,
  type UpdateNotificationUserPushDeviceResult,
  limit
} from '@dereekb/firebase';
import { addDays } from 'date-fns';
import type { NotificationServerActionsContext } from '../notification.action.server';
import { notificationPushNotConfiguredError, notificationUserPushDeviceNotFoundError, notificationUserPushDeviceNotSelfError } from '../notification.error';
import { type NotificationPushDevice, type NotificationPushDeviceFirestoreCollection, notificationPushDeviceFirestoreCollection, notificationPushDevicesNotRefreshedSinceQuery } from './notification.push.device';

/**
 * Context used by the push device actions.
 */
export type NotificationPushDeviceServerActionsContext = Pick<NotificationServerActionsContext, 'firestoreContext' | 'firebaseServerActionTransformFunctionFactory' | 'notificationUserCollection' | 'appNotificationTemplateTypeInfoRecordService' | 'notificationSendService'>;

// MARK: Remove Helper
/**
 * Input for {@link RemoveNotificationPushDevicesFunction}.
 */
export interface RemoveNotificationPushDevicesInput {
  /**
   * The user whose devices to remove.
   */
  readonly uid: FirebaseAuthUserId;
  /**
   * The devices to remove. An `npd` document is deleted only if it belongs to `uid`; the ids are always dropped from the user's `pd`.
   */
  readonly deviceIds: NotificationPushDeviceId[];
}

/**
 * Result of {@link RemoveNotificationPushDevicesFunction}.
 */
export interface RemoveNotificationPushDevicesResult {
  /**
   * The devices whose `npd` documents were deleted.
   */
  readonly deletedDeviceIds: NotificationPushDeviceId[];
  /**
   * The devices dropped from the user's `pd`.
   */
  readonly droppedDeviceIds: NotificationPushDeviceId[];
}

/**
 * Removes devices from a user, in one transaction: deletes the `npd` documents that belong to the user and drops the ids from `pd` / `pdc`.
 */
export type RemoveNotificationPushDevicesFunction = (input: RemoveNotificationPushDevicesInput) => Promise<RemoveNotificationPushDevicesResult>;

/**
 * Configuration for {@link removeNotificationPushDevicesFunction}.
 */
export interface RemoveNotificationPushDevicesFunctionConfig extends Pick<NotificationPushDeviceServerActionsContext, 'firestoreContext' | 'notificationUserCollection'> {
  readonly notificationPushDeviceCollection: NotificationPushDeviceFirestoreCollection;
}

/**
 * Creates the shared {@link RemoveNotificationPushDevicesFunction}, used by remove, the send-time prune, the delivery check and the cleanup,
 * so `pd` / `pdc` stay consistent with the `npd` documents.
 *
 * @param config - The collections.
 * @returns The remove function.
 */
export function removeNotificationPushDevicesFunction(config: RemoveNotificationPushDevicesFunctionConfig): RemoveNotificationPushDevicesFunction {
  const { firestoreContext, notificationUserCollection, notificationPushDeviceCollection } = config;

  return async (input: RemoveNotificationPushDevicesInput) => {
    const { uid } = input;
    const deviceIds = unique(input.deviceIds);
    let result: RemoveNotificationPushDevicesResult = { deletedDeviceIds: [], droppedDeviceIds: [] };

    if (deviceIds.length > 0) {
      result = await firestoreContext.runTransaction(async (transaction) => {
        const notificationUserDocument = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentForId(uid);
        const deviceAccessor = notificationPushDeviceCollection.documentAccessorForTransaction(transaction);
        const deviceDocuments = deviceIds.map((x) => deviceAccessor.loadDocumentForId(x));

        // reads first
        const notificationUser = await notificationUserDocument.snapshotData();
        const devices = await Promise.all(deviceDocuments.map((x) => x.snapshotData()));

        // writes
        const deletedDeviceIds: NotificationPushDeviceId[] = [];

        await Promise.all(
          devices.map(async (device, i) => {
            if (device != null && device.uid === uid) {
              deletedDeviceIds.push(deviceIds[i]);
              await deviceDocuments[i].accessor.delete();
            }
          })
        );

        const currentPd = notificationUser?.pd ?? [];
        const nextPd = removeNotificationUserPushDevices(currentPd, deviceIds);
        const droppedDeviceIds = currentPd.filter((x) => !nextPd.includes(x)).map((x) => x.i);

        if (notificationUser != null && droppedDeviceIds.length > 0) {
          await notificationUserDocument.update({ pd: nextPd, pdc: nextPd.length });
        }

        return { deletedDeviceIds, droppedDeviceIds };
      });
    }

    return result;
  };
}

/**
 * Asserts the acting user is the NotificationUser being changed.
 *
 * @param notificationUserDocument - The NotificationUser being changed.
 * @param actingUid - The caller.
 */
function assertIsSelf(notificationUserDocument: NotificationUserDocument, actingUid: Maybe<FirebaseAuthUserId>): void {
  if (actingUid == null || actingUid !== notificationUserDocument.id) {
    throw notificationUserPushDeviceNotSelfError();
  }
}

/**
 * Builds the `gc` update a push registration applies: PUSH removed from `gc.dm`, and `sp: true` for each opt-in template type.
 *
 * @param notificationUser - The NotificationUser.
 * @param optInTemplateTypes - The known template types that send PUSH to turn on.
 * @param allKnownTemplateTypes - Every known template type.
 * @returns The next `gc`, or undefined when it does not change.
 */
function pushOptInGlobalConfig(notificationUser: NotificationUser, optInTemplateTypes: NotificationTemplateType[], allKnownTemplateTypes: NotificationTemplateType[]): Maybe<NotificationUser['gc']> {
  const currentDm = notificationUser.gc.dm;
  const dmHasPush = currentDm?.includes(NotificationDeliveryMethod.PUSH) ?? false;
  const nextDm = dmHasPush ? (currentDm ?? []).filter((x) => x !== NotificationDeliveryMethod.PUSH) : undefined;

  const nextGc = updateNotificationUserDefaultNotificationBoxRecipientConfig(
    notificationUser.gc,
    {
      dm: nextDm,
      configs: optInTemplateTypes.length > 0 ? optInTemplateTypes.map((type) => ({ type, sp: true })) : undefined
    },
    allKnownTemplateTypes
  );

  return areEqualPOJOValuesUsingPojoFilter(notificationUser.gc, nextGc, filterNullAndUndefinedValues) ? undefined : nextGc;
}

// MARK: Register
/**
 * Factory for the `registerPushDevice` action.
 *
 * In one transaction it:
 * 1. Loads the NotificationUser (which must exist), the device's `npd`, and the `previousDeviceId`'s `npd` when it differs.
 * 2. Transfers the device when it belonged to another user, dropping it from that user's `pd` / `pdc`.
 * 3. Deletes the previous device when it belongs to the caller.
 * 4. Upserts the `npd` (keeping `cat` and the counters for the same user, resetting them on a transfer, clearing old failures).
 * 5. Adds the `pd` entry, evicting the least recently refreshed devices past the cap and deleting their `npd`.
 * 6. Turns push back on: PUSH is removed from `gc.dm`, and `sp: true` is set for each `optInTemplateTypes` entry that sends PUSH.
 *
 * Self-only: the returned function throws unless `actingUid` is the NotificationUser's id. Refused when no push send service is configured.
 *
 * @param context - The notification server actions context.
 * @returns The action factory.
 */
export function registerNotificationUserPushDeviceFactory(context: NotificationPushDeviceServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationUserCollection, appNotificationTemplateTypeInfoRecordService, notificationSendService } = context;
  const notificationPushDeviceCollection = notificationPushDeviceFirestoreCollection(firestoreContext);

  return firebaseServerActionTransformFunctionFactory(registerNotificationUserPushDeviceParamsType, async (params) => {
    const { target, kind, platform, label, origin, previousDeviceId: inputPreviousDeviceId, optInTemplateTypes: inputOptInTemplateTypes } = params;
    const deviceId = notificationPushDeviceIdForTarget(target);
    const previousDeviceId = inputPreviousDeviceId && inputPreviousDeviceId !== deviceId ? inputPreviousDeviceId : undefined;

    return async (notificationUserDocument: NotificationUserDocument, actingUid: Maybe<FirebaseAuthUserId>): Promise<RegisterNotificationUserPushDeviceResult> => {
      assertIsSelf(notificationUserDocument, actingUid);

      // read at call time, since the push send service may be swapped at runtime
      if (notificationSendService.pushSendService == null) {
        throw notificationPushNotConfiguredError();
      }

      const uid = notificationUserDocument.id;
      const templateTypeInfoRecord = appNotificationTemplateTypeInfoRecordService.appNotificationTemplateTypeInfoRecord;
      const allKnownTemplateTypes = appNotificationTemplateTypeInfoRecordService.getAllKnownTemplateTypes();
      const optInTemplateTypes = unique(inputOptInTemplateTypes ?? []).filter((x) => notificationTemplateTypeInfoSendsPush(templateTypeInfoRecord[x]));

      return firestoreContext.runTransaction(async (transaction) => {
        const now = new Date();
        const userAccessor = notificationUserCollection.documentAccessorForTransaction(transaction);
        const deviceAccessor = notificationPushDeviceCollection.documentAccessorForTransaction(transaction);

        const notificationUserDocumentInTransaction = userAccessor.loadDocumentFrom(notificationUserDocument);
        const deviceDocument = deviceAccessor.loadDocumentForId(deviceId);
        const previousDeviceDocument = previousDeviceId ? deviceAccessor.loadDocumentForId(previousDeviceId) : undefined;

        // reads
        const notificationUser = await assertSnapshotData(notificationUserDocumentInTransaction);
        const existingDevice = await deviceDocument.snapshotData();
        const previousDevice = previousDeviceDocument ? await previousDeviceDocument.snapshotData() : undefined;

        const transferredFromUid = existingDevice != null && existingDevice.uid !== uid ? existingDevice.uid : undefined;
        const transferredFromUserDocument = transferredFromUid ? userAccessor.loadDocumentForId(transferredFromUid) : undefined;
        const transferredFromUser = transferredFromUserDocument ? await transferredFromUserDocument.snapshotData() : undefined;

        const transferred = transferredFromUid != null;
        const isSameUser = existingDevice != null && !transferred;
        const cat = isSameUser ? existingDevice.cat : now;
        const n = label ?? (isSameUser ? existingDevice.n : undefined);
        const o = origin ?? (isSameUser ? existingDevice.o : undefined);
        const p = platform ?? NotificationPushDevicePlatform.WEB;

        const pd = previousDeviceId ? removeNotificationUserPushDevices(notificationUser.pd, [previousDeviceId]) : (notificationUser.pd ?? []);
        const summary: NotificationUserPushDevice = { i: deviceId, n, p, o, cat, rat: now };
        const { pd: nextPd, evictedDeviceIds } = addNotificationUserPushDevice({ pd, device: summary, max: NOTIFICATION_USER_PUSH_DEVICE_MAX });

        // read the evicted devices before writing, so only the caller's own documents are deleted
        const evictedDeviceDocuments = evictedDeviceIds.map((x) => deviceAccessor.loadDocumentForId(x));
        const evictedDevices = await Promise.all(evictedDeviceDocuments.map((x) => x.snapshotData()));

        // writes
        if (transferredFromUserDocument && transferredFromUser) {
          const nextTransferredFromPd = removeNotificationUserPushDevices(transferredFromUser.pd, [deviceId]);
          await transferredFromUserDocument.update({ pd: nextTransferredFromPd, pdc: nextTransferredFromPd.length });
        }

        if (previousDeviceDocument && previousDevice != null && previousDevice.uid === uid) {
          await previousDeviceDocument.accessor.delete();
        }

        const nextDevice: NotificationPushDevice = {
          uid,
          k: kind ?? NotificationPushDeviceTargetKind.FID,
          tg: target,
          p,
          o,
          n,
          cat,
          rat: now,
          lsat: isSameUser ? existingDevice.lsat : undefined,
          lfat: undefined,
          lfc: undefined,
          lpat: isSameUser ? existingDevice.lpat : undefined,
          sc: isSameUser ? existingDevice.sc : 0,
          fc: isSameUser ? existingDevice.fc : 0
        };

        await deviceDocument.accessor.set(nextDevice);
        await Promise.all(evictedDeviceDocuments.map((x, i) => (evictedDevices[i]?.uid === uid ? x.accessor.delete() : undefined)));

        const nextGc = pushOptInGlobalConfig(notificationUser, optInTemplateTypes, allKnownTemplateTypes);
        const updateTemplate: Partial<NotificationUser> = { pd: nextPd, pdc: nextPd.length };

        if (nextGc != null) {
          updateTemplate.gc = nextGc;
          updateTemplate.cuat = now;
        }

        await notificationUserDocumentInTransaction.update(updateTemplate);

        return { deviceId, transferred, evictedDeviceIds };
      });
    };
  });
}

// MARK: Update
/**
 * Factory for the `updatePushDevice` action: refreshes one of the caller's devices (`rat`, and the label when given). Never creates a device.
 *
 * Self-only. Throws a not-found error when the `npd` is missing or belongs to another user; the browser then registers again.
 * Re-adds the `pd` entry (under the cap) when it drifted out.
 *
 * @param context - The notification server actions context.
 * @returns The action factory.
 */
export function updateNotificationUserPushDeviceFactory(context: NotificationPushDeviceServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationUserCollection } = context;
  const notificationPushDeviceCollection = notificationPushDeviceFirestoreCollection(firestoreContext);

  return firebaseServerActionTransformFunctionFactory(updateNotificationUserPushDeviceParamsType, async (params) => {
    const { deviceId, label } = params;

    return async (notificationUserDocument: NotificationUserDocument, actingUid: Maybe<FirebaseAuthUserId>): Promise<UpdateNotificationUserPushDeviceResult> => {
      assertIsSelf(notificationUserDocument, actingUid);
      const uid = notificationUserDocument.id;

      return firestoreContext.runTransaction(async (transaction) => {
        const now = new Date();
        const notificationUserDocumentInTransaction = notificationUserCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(notificationUserDocument);
        const deviceAccessor = notificationPushDeviceCollection.documentAccessorForTransaction(transaction);
        const deviceDocument = deviceAccessor.loadDocumentForId(deviceId);

        const notificationUser = await assertSnapshotData(notificationUserDocumentInTransaction);
        const device = await deviceDocument.snapshotData();

        if (device == null || device.uid !== uid) {
          throw notificationUserPushDeviceNotFoundError();
        }

        const n = label ?? device.n;
        const current = notificationUser.pd?.find((x) => x.i === deviceId);
        const summary: NotificationUserPushDevice = { i: deviceId, n, p: device.p, o: device.o, cat: current?.cat ?? device.cat, rat: now };
        const { pd: nextPd, evictedDeviceIds } = addNotificationUserPushDevice({ pd: notificationUser.pd, device: summary, max: NOTIFICATION_USER_PUSH_DEVICE_MAX });

        const evictedDeviceDocuments = evictedDeviceIds.map((x) => deviceAccessor.loadDocumentForId(x));
        const evictedDevices = await Promise.all(evictedDeviceDocuments.map((x) => x.snapshotData()));

        await deviceDocument.update({ rat: now, n });
        await Promise.all(evictedDeviceDocuments.map((x, i) => (evictedDevices[i]?.uid === uid ? x.accessor.delete() : undefined)));
        await notificationUserDocumentInTransaction.update({ pd: nextPd, pdc: nextPd.length });

        return { deviceId };
      });
    };
  });
}

// MARK: Remove
/**
 * Factory for the `removePushDevice` action. The owner or an admin may remove a device (the API layer checks the role). Idempotent.
 *
 * Deletes the `npd` only when it belongs to the user, and always drops the id from the user's `pd`.
 *
 * @param context - The notification server actions context.
 * @returns The action factory.
 */
export function removeNotificationUserPushDeviceFactory(context: NotificationPushDeviceServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, notificationUserCollection } = context;
  const removeNotificationPushDevices = removeNotificationPushDevicesFunction({ firestoreContext, notificationUserCollection, notificationPushDeviceCollection: notificationPushDeviceFirestoreCollection(firestoreContext) });

  return firebaseServerActionTransformFunctionFactory(removeNotificationUserPushDeviceParamsType, async (params) => {
    const { deviceId } = params;

    return async (notificationUserDocument: NotificationUserDocument): Promise<RemoveNotificationUserPushDeviceResult> => {
      const result = await removeNotificationPushDevices({ uid: notificationUserDocument.id, deviceIds: [deviceId] });
      return { removed: result.deletedDeviceIds.length > 0 || result.droppedDeviceIds.length > 0 };
    };
  });
}

// MARK: Cleanup
/**
 * Default maximum number of devices the stale-device cleanup removes per run.
 */
export const DEFAULT_CLEANUP_STALE_NOTIFICATION_PUSH_DEVICES_MAX = 500;

/**
 * Params for {@link cleanupStaleNotificationPushDevicesFactory}.
 */
export interface CleanupStaleNotificationPushDevicesParams {
  /**
   * Devices not refreshed for this many days are removed. Defaults to {@link NOTIFICATION_PUSH_DEVICE_STALE_DAYS}.
   */
  readonly staleAfterDays?: Maybe<number>;
  /**
   * Maximum number of devices removed per run. Defaults to {@link DEFAULT_CLEANUP_STALE_NOTIFICATION_PUSH_DEVICES_MAX}.
   */
  readonly maxDevices?: Maybe<number>;
}

/**
 * Result of the stale-device cleanup.
 */
export interface CleanupStaleNotificationPushDevicesResult {
  readonly devicesRemoved: number;
}

/**
 * Creates the stale push device cleanup. Removes devices not refreshed for `staleAfterDays` (270 by default), at most `maxDevices` per run,
 * keeping each owner's `pd` / `pdc` in step. Schedule it with the app's other notification maintenance tasks.
 *
 * @param context - The notification server actions context.
 * @returns A function that creates the cleanup task for the given params.
 */
export function cleanupStaleNotificationPushDevicesFactory(context: Pick<NotificationPushDeviceServerActionsContext, 'firestoreContext' | 'notificationUserCollection'>) {
  const { firestoreContext, notificationUserCollection } = context;
  const notificationPushDeviceCollection = notificationPushDeviceFirestoreCollection(firestoreContext);
  const removeNotificationPushDevices = removeNotificationPushDevicesFunction({ firestoreContext, notificationUserCollection, notificationPushDeviceCollection });

  return (params?: Maybe<CleanupStaleNotificationPushDevicesParams>) => {
    const staleAfterDays = params?.staleAfterDays ?? NOTIFICATION_PUSH_DEVICE_STALE_DAYS;
    const maxDevices = params?.maxDevices ?? DEFAULT_CLEANUP_STALE_NOTIFICATION_PUSH_DEVICES_MAX;

    return async (): Promise<CleanupStaleNotificationPushDevicesResult> => {
      const staleBefore = addDays(new Date(), -staleAfterDays);
      const staleDevices = await notificationPushDeviceCollection.query([...notificationPushDevicesNotRefreshedSinceQuery(staleBefore), limit(maxDevices)]).getDocs();
      const deviceIdsByUid = new Map<FirebaseAuthUserId, NotificationPushDeviceId[]>();

      staleDevices.docs.forEach((x) => {
        const uid = x.data()?.uid;

        if (uid) {
          const ids = deviceIdsByUid.get(uid) ?? [];
          ids.push(x.id);
          deviceIdsByUid.set(uid, ids);
        }
      });

      let devicesRemoved = 0;

      for (const [uid, deviceIds] of deviceIdsByUid) {
        try {
          const result = await removeNotificationPushDevices({ uid, deviceIds });
          devicesRemoved += result.deletedDeviceIds.length;
        } catch (e) {
          console.error('cleanupStaleNotificationPushDevices(): failed to remove stale devices for a user.', e);
        }
      }

      return { devicesRemoved };
    };
  };
}
