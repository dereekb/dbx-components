/**
 * @module notification
 *
 * Core notification model types and Firestore collection definitions for the multi-channel notification system.
 *
 * The notification system is built around five Firestore document types organized in a hierarchy:
 *
 * - {@link NotificationUser} — Per-user notification preferences and box subscriptions (top-level collection)
 * - {@link NotificationSummary} — Aggregated notification items for a model, identified by two-way flat key (top-level collection)
 * - {@link NotificationBox} — Root notification container for a model, holds recipients and spawns child notifications (top-level collection)
 * - {@link Notification} — Individual notification or async task, child of NotificationBox (subcollection)
 * - {@link NotificationWeek} — Weekly archive of sent notification items, child of NotificationBox (subcollection)
 * - {@link NotificationTaskBot} — Generic per-model bot holding script entries that run as NotificationTasks (top-level collection)
 * - {@link NotificationRedirectEntry} — The record behind a notification short link, kept after its notification is cleaned up (top-level collection)
 *
 * Server-side processing is handled by the `NotificationServerActions` service in `@dereekb/firebase-server/model`.
 *
 * @see {@link NotificationFirestoreCollections} for the abstract collection accessor class
 */
import { type E164PhoneNumber, type EmailAddress, type Maybe, type NeedsSyncBoolean } from '@dereekb/util';
import { type GrantedReadRole, type GrantedUpdateRole } from '@dereekb/model';
import { inferNotificationBoxRelatedModelKey, type NotificationBoxSendExclusionList, type NotificationBoxId } from './notification.id';
import {
  type NotificationBoxRecipient,
  firestoreNotificationBoxRecipient,
  firestoreNotificationRecipientWithConfig,
  type NotificationRecipientWithConfig,
  type NotificationUserNotificationBoxRecipientConfig,
  firestoreNotificationUserNotificationBoxRecipientConfig,
  type NotificationUserDefaultNotificationBoxRecipientConfig,
  firestoreNotificationUserDefaultNotificationBoxRecipientConfig
} from './notification.config';
import { UNKNOWN_YEAR_WEEK_CODE, type YearWeekCode, yearWeekCode } from '@dereekb/date';
import { type UserRelatedById, type UserRelated } from '../user';
import {
  AbstractFirestoreDocument,
  AbstractFirestoreDocumentWithParent,
  type CollectionGroup,
  type CollectionReference,
  type FirestoreCollection,
  type FirestoreCollectionGroup,
  type FirestoreCollectionWithParent,
  type FirestoreContext,
  type FirestoreModelKey,
  type SavedToFirestoreIfTrue,
  firestoreBoolean,
  firestoreDate,
  firestoreEnum,
  firestoreModelIdArrayField,
  firestoreModelIdentity,
  firestoreModelKeyString,
  firestoreNumber,
  firestoreObjectArray,
  firestoreString,
  firestoreUID,
  optionalFirestoreArray,
  optionalFirestoreBoolean,
  optionalFirestoreEnum,
  snapshotConverterFunctions,
  optionalFirestoreDate,
  firestoreUniqueStringArray,
  type SavedToFirestoreIfFalse,
  optionalFirestoreNumber,
  type PagedItemConverter,
  type PagedItemFirestoreCollection,
  type PagedItemPageData,
  defaultPagedItemPageDataConverter
} from '../../common';
import { type NotificationHealthCheck, optionalFirestoreNotificationHealthCheck } from './notification.healthcheck';
import { type NotificationItem, firestoreNotificationItem } from './notification.item';
import { type NotificationTaskBotFirestoreCollection, type notificationTaskBotIdentity } from './notification.taskbot';
import { type NotificationRedirectEntryFirestoreCollection, type notificationRedirectEntryIdentity } from './notification.redirect';
import { type NotificationPushDeviceId, type NotificationUserPushDevice, optionalFirestoreNotificationUserPushDeviceArray } from './notification.push';

/**
 * Abstract class providing access to all notification-related Firestore collections.
 *
 * Implementations provide concrete collection instances wired to a specific {@link FirestoreContext}.
 * Used by both client and server code to access notification documents.
 *
 * @see `NotificationServerActions` in `@dereekb/firebase-server/model` for server-side action processing
 *
 * @dbxModelGroup Notification
 */
export abstract class NotificationFirestoreCollections {
  abstract readonly notificationUserCollection: NotificationUserFirestoreCollection;
  abstract readonly notificationSummaryCollection: NotificationSummaryFirestoreCollection;
  abstract readonly notificationBoxCollection: NotificationBoxFirestoreCollection;
  abstract readonly notificationCollectionFactory: NotificationFirestoreCollectionFactory;
  abstract readonly notificationCollectionGroup: NotificationFirestoreCollectionGroup;
  abstract readonly notificationWeekCollectionFactory: NotificationWeekFirestoreCollectionFactory;
  abstract readonly notificationWeekCollectionGroup: NotificationWeekFirestoreCollectionGroup;
  abstract readonly notificationLoggedEventDayCollectionFactory: NotificationLoggedEventDayFirestoreCollectionFactory;
  abstract readonly notificationLoggedEventDayCollectionGroup: NotificationLoggedEventDayFirestoreCollectionGroup;
  abstract readonly notificationLoggedEventDayPagedItemsCollectionFactory: NotificationLoggedEventDayPagedItemsFirestoreCollectionFactory;
  abstract readonly notificationLoggedEventDayPageCollectionGroup: NotificationLoggedEventDayPageFirestoreCollectionGroup;
  abstract readonly notificationTaskBotCollection: NotificationTaskBotFirestoreCollection;
  abstract readonly notificationRedirectEntryCollection: NotificationRedirectEntryFirestoreCollection;
}

/**
 * Union of all notification model identity types, used for type-safe identity discrimination.
 */
export type NotificationTypes =
  | typeof notificationUserIdentity
  | typeof notificationSummaryIdentity
  | typeof notificationBoxIdentity
  | typeof notificationIdentity
  | typeof notificationWeekIdentity
  | typeof notificationLoggedEventDayIdentity
  | typeof notificationLoggedEventDayPageIdentity
  | typeof notificationTaskBotIdentity
  | typeof notificationRedirectEntryIdentity;

/**
 * Notification-related model that is initialized asynchronously at a later time.
 *
 * Examples: NotificationSummary, NotificationBox
 */
export interface InitializedNotificationModel {
  /**
   * True if this model needs to be sync'd/initialized with the original model.
   *
   * Is set false if/when "fi" is set true.
   *
   * @dbxModelVariable needsSync
   */
  s?: Maybe<NeedsSyncBoolean>;
  /**
   * True if this model has been flagged invalid.
   *
   * This is for cases where the model cannot be properly initiialized.
   *
   * NOTE: The server can also be configured to automatically delete these models instead of marking them as invalid.
   *
   * @dbxModelVariable flaggedInvalid
   */
  fi?: Maybe<SavedToFirestoreIfTrue>;
}

// MARK: NotificationUser
export const notificationUserIdentity = firestoreModelIdentity('notificationUser', 'nu');

/**
 * A global notification user profile that tracks notification preferences and box subscriptions.
 *
 * Each user in the notification system has a single NotificationUser document (keyed by uid) that stores:
 * - Which {@link NotificationBox} instances they are subscribed to (`b`)
 * - Per-box, direct/default, and global notification preferences (`bc`, `dc`, `gc`)
 * - Box exclusions for temporary opt-outs (`x`)
 *
 * Created automatically when a user is first added as a recipient to any {@link NotificationBox}.
 * Configuration changes here propagate to the corresponding NotificationBox recipient entries during sync.
 *
 * @see {@link NotificationBoxRecipient} for the per-box recipient entry that mirrors these configs
 * @see `NotificationServerActions.updateNotificationUser` in `@dereekb/firebase-server/model` for server-side sync logic
 *
 * @dbxModel
 * @dbxModelRead system
 */
export interface NotificationUser extends UserRelated, UserRelatedById {
  /**
   * Notification box IDs this user is subscribed to. Managed by the server — not directly editable by clients.
   *
   * @dbxModelVariable boxes
   */
  b: NotificationBoxId[];
  /**
   * Box exclusion list. Entries cause the user to be excluded from receiving notifications from matching boxes.
   *
   * Supports prefix matching: excluding `ab_123` also excludes child boxes like `ab_123_cd_456`.
   * Populated by server-side model logic (e.g., when a user loses access to a resource).
   * Exclusions are applied live at send time, and are also synced to the corresponding `bc` configs, which then propagate to the NotificationBoxes.
   *
   * Non-matching entries (where the user isn't associated with a matching box) are automatically removed.
   *
   * @dbxModelVariable boxExclusions
   */
  x: NotificationBoxSendExclusionList;
  /**
   * Global config override. Overrides all other configs (both per-box `bc` and direct/default `dc`) at send time.
   *
   * It is an override, not a default: wherever `gc.c` sets a delivery method for a template type (directly or through the type's `sd`), that
   * value is used for every box, and the box's own `bc` setting for that method is ignored. A method `gc.c` leaves unset falls through to the
   * box's setting. So configuring the same template type in both `gc.c` and `bc[].c` rarely does what a user expects, and an app should pick one
   * place for per-type settings:
   * - global: per-type settings live in `gc.c`, and each box only has an on/off switch (`bc[].f`). This is the usual setup.
   * - per box: per-type settings live in `bc[].c`, and `gc.c` leaves those template types unset.
   *
   * Opting out of a box (`bc[].f`) is not overridden by `gc.c`: the box's entry is skipped entirely. `gc.f` turns off every notification.
   *
   * Unlike `dc`/`bc`, changes to `gc` are NOT copied to other config fields — they apply live as a final override during notification delivery.
   * Only its lock flag (`lk`) is synced to the boxes. Its `dm` disables delivery methods account-wide, and its `e`/`t` override the user's
   * auth email and phone number for every notification.
   *
   * A template type's forced delivery methods (`NotificationTemplateTypeInfo.forcedDeliveryMethods`) skip `gc.c` for that type, along with
   * the `bc`/`dc` setting for it. Only `gc.f`, `gc.dm` and a box opt-out still turn a forced method off.
   *
   * @dbxModelVariable globalConfig
   */
  gc: NotificationUserDefaultNotificationBoxRecipientConfig;
  /**
   * Direct/default config. Used when a recipient is added ad-hoc (by uid) to a notification that isn't associated with any of their subscribed boxes.
   *
   * Acts as the fallback config when no per-box config (`bc`) matches. Ranks below `gc` and above the notification's own recipient config.
   *
   * @dbxModelVariable defaultConfig
   */
  dc: NotificationUserDefaultNotificationBoxRecipientConfig;
  /**
   * Per-box recipient configurations. Each entry corresponds to one of the user's subscribed notification boxes.
   *
   * These configs are synced bidirectionally with the {@link NotificationBoxRecipient} entries on the corresponding {@link NotificationBox}.
   *
   * An entry's `f` opts the user out of that box entirely. An entry's per-type settings (`c`) only decide the delivery methods the global
   * config (`gc.c`) leaves unset, since `gc` overrides them. See {@link NotificationUser.gc}.
   *
   * @dbxModelVariable boxConfigs
   */
  bc: NotificationUserNotificationBoxRecipientConfig[];
  /**
   * Whether one or more configs need to be synced to their corresponding NotificationBox recipients.
   *
   * @dbxModelVariable needsConfigSync
   */
  ns?: Maybe<NeedsSyncBoolean>;
  /**
   * The result of the most recent notification delivery health check run for this user.
   *
   * Persisted rather than returned-and-forgotten because delivery confirmation is asynchronous:
   * a probe dispatched by one health check run is resolved by a later one. Absent until a check
   * has been run at least once.
   *
   * @dbxModelVariable healthCheck
   */
  hc?: Maybe<NotificationHealthCheck>;
  /**
   * When the user's notification settings (`gc`, `dc`, or a `bc` entry) last changed through `updateNotificationUser`.
   *
   * A stored {@link hc} whose last full run (`hc.fat`) is older is out of date — see `notificationHealthCheckOutOfDateReason()`.
   *
   * Managed by the server. Absent until the settings first change after this field was introduced.
   *
   * @dbxModelVariable configUpdatedAt
   */
  cuat?: Maybe<Date>;
  /**
   * Phone numbers that replied STOP to a text. Texts to a number in this list resolve to off, at send time and in the health check.
   *
   * Managed by the server — set only by the text opt-out sync (`applyNotificationUserTextOptOut`), which adds the number when it replies
   * STOP and removes it when it replies START. Clients and admins can't edit it directly; only a START from that number turns its texts back on.
   *
   * An opt-out belongs to the number, not the user: saving a texting number (`gc.t`) another user already stopped adds it to this list too.
   *
   * @dbxModelVariable textStoppedPhoneNumbers
   */
  tso?: Maybe<E164PhoneNumber[]>;
  /**
   * The user's registered push devices. A client-visible summary that never carries the push target.
   *
   * Written only by the push device actions (`registerPushDevice`, `updatePushDevice`, `removePushDevice`, the send-time
   * prune and the stale-device cleanup), in the same transaction as the server-only `npd` documents; never by `updateNotificationUser`.
   *
   * @dbxModelVariable pushDevices
   */
  pd?: Maybe<NotificationUserPushDevice[]>;
  /**
   * The number of entries in {@link pd}. Queryable, so users with push turned on can be counted (`notificationUsersWithPushDevicesQuery()`).
   *
   * Written only together with {@link pd}.
   *
   * @dbxModelVariable pushDeviceCount
   */
  pdc?: Maybe<number>;
}

export type NotificationUserRoles = 'sync' | GrantedUpdateRole | GrantedReadRole;

export class NotificationUserDocument extends AbstractFirestoreDocument<NotificationUser, NotificationUserDocument, typeof notificationUserIdentity> {
  get modelIdentity() {
    return notificationUserIdentity;
  }
}

/**
 * Firestore snapshot converter for {@link NotificationUser} documents.
 */
export const notificationUserConverter = snapshotConverterFunctions<NotificationUser>({
  fields: {
    uid: firestoreUID(),
    b: firestoreModelIdArrayField,
    x: firestoreModelIdArrayField,
    dc: firestoreNotificationUserDefaultNotificationBoxRecipientConfig,
    gc: firestoreNotificationUserDefaultNotificationBoxRecipientConfig,
    bc: firestoreObjectArray({
      objectField: firestoreNotificationUserNotificationBoxRecipientConfig
    }),
    ns: optionalFirestoreBoolean(),
    hc: optionalFirestoreNotificationHealthCheck,
    cuat: optionalFirestoreDate(),
    tso: optionalFirestoreArray<E164PhoneNumber>({ filterUnique: true, dontStoreIfEmpty: true }),
    pd: optionalFirestoreNotificationUserPushDeviceArray,
    pdc: optionalFirestoreNumber()
  }
});

/**
 * Creates a Firestore collection reference for {@link NotificationUser} documents.
 *
 * @param context - Firestore context to create the collection reference from.
 * @returns A typed collection reference for NotificationUser documents.
 */
export function notificationUserCollectionReference(context: FirestoreContext): CollectionReference<NotificationUser> {
  return context.collection(notificationUserIdentity.collectionName);
}

/**
 * Typed Firestore collection for {@link NotificationUser} documents.
 */
export type NotificationUserFirestoreCollection = FirestoreCollection<NotificationUser, NotificationUserDocument>;

/**
 * Creates a typed {@link NotificationUserFirestoreCollection} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection to.
 * @returns A typed Firestore collection for NotificationUser documents.
 */
export function notificationUserFirestoreCollection(firestoreContext: FirestoreContext): NotificationUserFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: notificationUserIdentity,
    converter: notificationUserConverter,
    collection: notificationUserCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationUserDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: NotificationSummary
/**
 * Identity for {@link NotificationSummary} documents. Collection name: `'notificationSummary'`, short code: `'ns'`.
 */
export const notificationSummaryIdentity = firestoreModelIdentity('notificationSummary', 'ns');

/**
 * The maximum number of notifications that can be stored in a NotificationSummary.
 */
export const NOTIFICATION_SUMMARY_ITEM_LIMIT = 1000;

/**
 * The expected max length of a subject on a NotificationSummary's embedded NotificationItem.
 */
export const NOTIFICATION_SUMMARY_EMBEDDED_NOTIFICATION_ITEM_SUBJECT_MAX_LENGTH = 80;

/**
 * The expected max length of a message on a NotificationSummary's embedded NotificationItem.
 */
export const NOTIFICATION_SUMMARY_EMBEDDED_NOTIFICATION_ITEM_MESSAGE_MAX_LENGTH = 500;

/**
 * Aggregated notification feed for a specific model. Holds embedded {@link NotificationItem} entries
 * that summarize recent notifications, similar to an activity feed.
 *
 * The document ID is a two-way flat key derived from the model it represents (see {@link notificationSummaryIdForModel}).
 * Items are capped at {@link NOTIFICATION_SUMMARY_ITEM_LIMIT} entries.
 *
 * Implements {@link InitializedNotificationModel} — requires server-side initialization to populate the owner (`o`) field.
 *
 * @dbxModel
 * @dbxModelRead system
 * @dbxModelArchetype root-singleton-aggregate
 * @dbxModelArchetype composite-key-root
 * @dbxModelCompositeKey from=* encoding=two-way
 */
export interface NotificationSummary extends InitializedNotificationModel {
  /**
   * Creation date of this summary document.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
  /**
   * Model key of the model this summary represents (e.g., `'project/abc123'`).
   *
   * @dbxModelVariable modelKey
   */
  m: FirestoreModelKey;
  /**
   * Owner model key. Set to a dummy value on creation and populated during server-side initialization.
   *
   * @dbxModelVariable ownerKey
   */
  o: FirestoreModelKey;
  /**
   * Embedded notification items, sorted ascending by date (newest at end).
   *
   * @dbxModelVariable notifications
   */
  n: NotificationItem[];
  /**
   * Timestamp of the most recently added notification item.
   *
   * @dbxModelVariable lastNotificationAt
   */
  lat?: Maybe<Date>;
  /**
   * Timestamp of when the user last read this summary. Items with dates after this are considered unread.
   *
   * @dbxModelVariable lastReadAt
   */
  rat?: Maybe<Date>;
  /**
   * Whether this summary needs server-side sync/initialization with its source model.
   *
   * @dbxModelVariable needsSync
   */
  s?: Maybe<NeedsSyncBoolean>;
}

/**
 * NotificationSummary roles
 */
export type NotificationSummaryRoles = GrantedReadRole;

export class NotificationSummaryDocument extends AbstractFirestoreDocument<NotificationSummary, NotificationSummaryDocument, typeof notificationSummaryIdentity> {
  get modelIdentity() {
    return notificationSummaryIdentity;
  }
}

/**
 * Firestore snapshot converter for {@link NotificationSummary} documents.
 */
export const notificationSummaryConverter = snapshotConverterFunctions<NotificationSummary>({
  fields: {
    cat: firestoreDate(),
    m: firestoreModelKeyString,
    o: firestoreModelKeyString,
    n: firestoreObjectArray({
      objectField: firestoreNotificationItem
    }),
    lat: optionalFirestoreDate(),
    rat: optionalFirestoreDate(),
    s: optionalFirestoreBoolean({ dontStoreIf: false }),
    fi: optionalFirestoreBoolean({ dontStoreIf: false })
  }
});

/**
 * Creates a Firestore collection reference for {@link NotificationSummary} documents.
 *
 * @param context - Firestore context to create the collection reference from.
 * @returns A typed collection reference for NotificationSummary documents.
 */
export function notificationSummaryCollectionReference(context: FirestoreContext): CollectionReference<NotificationSummary> {
  return context.collection(notificationSummaryIdentity.collectionName);
}

/**
 * Typed Firestore collection for {@link NotificationSummary} documents.
 */
export type NotificationSummaryFirestoreCollection = FirestoreCollection<NotificationSummary, NotificationSummaryDocument>;

/**
 * Creates a typed {@link NotificationSummaryFirestoreCollection} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection to.
 * @returns A typed Firestore collection for NotificationSummary documents.
 */
export function notificationSummaryFirestoreCollection(firestoreContext: FirestoreContext): NotificationSummaryFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: notificationSummaryIdentity,
    converter: notificationSummaryConverter,
    collection: notificationSummaryCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationSummaryDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: NotificationBox
/**
 * Identity for {@link NotificationBox} documents. Collection name: `'notificationBox'`, short code: `'nb'`.
 */
export const notificationBoxIdentity = firestoreModelIdentity('notificationBox', 'nb');

/**
 * Root notification container for a model. The document ID is the two-way flat key of the model it represents
 * (see {@link notificationBoxIdForModel} in `notification.id.ts`).
 *
 * A NotificationBox is the parent collection for {@link Notification} and {@link NotificationWeek} subcollections.
 * It holds the list of recipients (`r`) who receive notifications, and tracks which notification template types
 * are available via the application's `NotificationTemplateTypeInfoRecord`.
 *
 * Recipient configs are synced from the corresponding {@link NotificationUser} documents.
 *
 * Implements {@link InitializedNotificationModel} — requires server-side initialization to populate the owner (`o`) field.
 *
 * @see {@link NotificationBoxRecipient} for per-recipient configuration embedded in this document
 * @see `NotificationServerActions.createNotificationBox` in `@dereekb/firebase-server/model` for creation logic
 *
 * @dbxModel
 * @dbxModelRead system
 * @dbxModelArchetype composite-key-root
 * @dbxModelCompositeKey from=* encoding=two-way
 */
export interface NotificationBox extends InitializedNotificationModel {
  /**
   * Creation date of this NotificationBox document.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
  /**
   * Model key of the model this box is assigned to (e.g., `'project/abc123'`).
   *
   * @dbxModelVariable modelKey
   */
  m: FirestoreModelKey;
  /**
   * Owner model key. Set to a dummy value on creation and populated during server-side initialization.
   *
   * @dbxModelVariable ownerKey
   */
  o: FirestoreModelKey;
  /**
   * Embedded recipient entries. Each entry represents a user who can receive notifications from this box.
   *
   * Synced from the corresponding {@link NotificationUser} `bc` configs.
   *
   * @dbxModelVariable recipients
   */
  r: NotificationBoxRecipient[];
  /**
   * Year-week code of the latest {@link NotificationWeek} subcollection document.
   *
   * @dbxModelVariable latestWeek
   */
  w: YearWeekCode;
  /**
   * Whether this box needs server-side sync/initialization with its source model.
   * Cleared when `fi` is set true (flagged invalid).
   *
   * @dbxModelVariable needsSync
   */
  s?: Maybe<NeedsSyncBoolean>;
  /**
   * Flagged invalid — set when the box cannot be properly initialized (e.g., source model deleted).
   *
   * The server can be configured to either flag or auto-delete invalid boxes.
   *
   * @dbxModelVariable flaggedInvalid
   */
  fi?: Maybe<SavedToFirestoreIfTrue>;
}

/**
 * NotificationBox roles
 *
 * subscribe: user can subscribe or unsubscribe to/from this notification box and manage themselves.
 * manageRecipients: user can manage all recipients
 */
export type NotificationBoxRoles = 'subscribe' | 'manageRecipients' | 'createNotification' | GrantedReadRole | GrantedUpdateRole;

export class NotificationBoxDocument extends AbstractFirestoreDocument<NotificationBox, NotificationBoxDocument, typeof notificationBoxIdentity> {
  get modelIdentity() {
    return notificationBoxIdentity;
  }

  get notificationBoxRelatedModelKey() {
    return inferNotificationBoxRelatedModelKey(this.id);
  }
}

/**
 * Firestore snapshot converter for {@link NotificationBox} documents.
 */
export const notificationBoxConverter = snapshotConverterFunctions<NotificationBox>({
  fields: {
    cat: firestoreDate(),
    m: firestoreModelKeyString,
    o: firestoreModelKeyString,
    r: firestoreObjectArray({
      objectField: firestoreNotificationBoxRecipient
    }),
    w: firestoreNumber({ default: () => yearWeekCode(new Date()) }),
    s: optionalFirestoreBoolean({ dontStoreIf: false }),
    fi: optionalFirestoreBoolean({ dontStoreIf: false })
  }
});

/**
 * Creates a Firestore collection reference for {@link NotificationBox} documents.
 *
 * @param context - Firestore context to create the collection reference from.
 * @returns A typed collection reference for NotificationBox documents.
 */
export function notificationBoxCollectionReference(context: FirestoreContext): CollectionReference<NotificationBox> {
  return context.collection(notificationBoxIdentity.collectionName);
}

/**
 * Typed Firestore collection for {@link NotificationBox} documents.
 */
export type NotificationBoxFirestoreCollection = FirestoreCollection<NotificationBox, NotificationBoxDocument>;

/**
 * Creates a typed {@link NotificationBoxFirestoreCollection} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection to.
 * @returns A typed Firestore collection for NotificationBox documents.
 */
export function notificationBoxFirestoreCollection(firestoreContext: FirestoreContext): NotificationBoxFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: notificationBoxIdentity,
    converter: notificationBoxConverter,
    collection: notificationBoxCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationBoxDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: Notification Data
/**
 * Identity for {@link Notification} documents. Subcollection of {@link NotificationBox}. Collection name: `'notification'`, short code: `'nbn'`.
 */
export const notificationIdentity = firestoreModelIdentity(notificationBoxIdentity, 'notification', 'nbn');

/**
 * Controls how a {@link Notification} interacts with its parent {@link NotificationBox} during delivery.
 *
 * Determines whether the box must exist, should be created on demand, or can be bypassed entirely.
 * Task-type notifications (`TASK_NOTIFICATION`) bypass the box system and run async workflows instead.
 * Logged-event notifications (`LOGGED_EVENT`) are write-only records that bypass the send loop and
 * are archived to {@link NotificationLoggedEventDay} during cleanup.
 */
export enum NotificationSendType {
  /**
   * Sends only if the NotificationBox exists.
   *
   * Does not create a NotificationBox for the model.
   */
  SEND_IF_BOX_EXISTS = 0,
  /**
   * Creates a NotificationBox if it doesn't exist, and then sends the Notification.
   */
  INIT_BOX_AND_SEND = 1,
  /**
   * Sends the notification even if the NotificationBox does not exist.
   */
  SEND_WITHOUT_CREATING_BOX = 2,
  /**
   * A task notification.
   *
   * This is used with Task-type notifications.
   */
  TASK_NOTIFICATION = 3,
  /**
   * A write-only logged event notification.
   *
   * Persisted with `d=true` and `NO_TRY` channel states from creation, so the send loop never visits it.
   * Cleanup archives the notification item into {@link NotificationLoggedEventDay} (a paged, day-keyed
   * subcollection of {@link NotificationBox}) instead of {@link NotificationWeek}, then deletes the source.
   */
  LOGGED_EVENT = 4
}

/**
 * Lifecycle state of a notification delivery channel (text, email, push, or summary).
 *
 * Each channel on a {@link Notification} tracks its own send state independently via {@link NotificationSendFlags}.
 *
 * State transitions:
 * - `QUEUED` → `SENT` (success) | `SENT_PARTIAL` (partial success) | `SEND_ERROR` | `BUILD_ERROR` | `CONFIG_ERROR`
 * - `QUEUED` → `SKIPPED` (box settings) | `NO_TRY` (permanently skipped)
 * - `NONE` indicates the channel was never queued for this notification
 */
export enum NotificationSendState {
  /**
   * Notification will not be sent.
   */
  NONE = -1,
  /**
   * Notification is queued up.
   */
  QUEUED = 0,
  /**
   * Notification has been sent/complete. Will still show as sent even if there were no messages/recipients to send for this medium.
   */
  SENT = 1,
  /**
   * Some of the notifications have been sent, but some failed.
   */
  SENT_PARTIAL = 2,
  /**
   * Notification has been skipped due to the box's settings.
   */
  SKIPPED = 3,
  /**
   * Notification is flagged as being skipped and should not be reattempetd
   */
  NO_TRY = 4,
  /**
   * Notification encountered an error while sending and could not be sent.
   */
  SEND_ERROR = 5,
  /**
   * Notification encountered an error while building and could not be sent.
   */
  BUILD_ERROR = 6,
  /**
   * Notification encountered an error due to the system not being configured properly.
   */
  CONFIG_ERROR = 7
}

/**
 * Notification recipient send flags.
 */
export enum NotificationRecipientSendFlag {
  /**
   * Will send to all recipients.
   */
  NORMAL = 0,
  /**
   * Will not send to any of the configured notification box recipients. Will only to the globally configured message recpients or the notification specified recipients.
   */
  SKIP_NOTIFICATION_BOX_RECIPIENTS = 1,
  /**
   * Will not send to any of the globally configured message recpients. Will only send to the notification specified recipients or the notification box recipients.
   */
  SKIP_GLOBAL_RECIPIENTS = 2,
  /**
   * Will only sent to recipients that are configured in this notification. Will not send to globally configured message recipients or notification box recipients.
   */
  ONLY_EXPLICIT_RECIPIENTS = 3,
  /**
   * Will only sent to globally configured message recipients.
   */
  ONLY_GLOBAL_RECIPIENTS = 4
}

/**
 * Per-channel delivery state flags on a {@link Notification}. Each field tracks the send state for one delivery channel independently.
 */
export interface NotificationSendFlags {
  /**
   * Text/SMS send state.
   *
   * @dbxModelVariable textSendState
   */
  ts: NotificationSendState;
  /**
   * Email send state.
   *
   * @dbxModelVariable emailSendState
   */
  es: NotificationSendState;
  /**
   * Push notification send state.
   *
   * @dbxModelVariable pushSendState
   */
  ps: NotificationSendState;
  /**
   * In-app notification summary send state (delivery to {@link NotificationSummary}).
   *
   * @dbxModelVariable summarySendState
   */
  ns: NotificationSendState;
  /**
   * Recipient send flag controlling who receives this notification and whether it should be archived to {@link NotificationWeek} after delivery.
   *
   * @dbxModelVariable recipientSendFlag
   */
  rf?: Maybe<NotificationRecipientSendFlag>;
}

/**
 * Arbitrary unique string that denotes checkpoint progress for a multi-step task.
 *
 * @semanticType
 * @semanticTopic identifier
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notification
 */
export type NotificationTaskCheckpointString = string;

/**
 * Tracks delivery progress for a {@link Notification} to enable idempotent retries.
 *
 * Stores which recipients have already been contacted via each channel, plus task checkpoint progress.
 * The server checks these sets before re-sending to avoid duplicate deliveries.
 */
export interface NotificationSendCheckpoints {
  /**
   * Phone numbers that have already received the text/SMS for this notification.
   *
   * @dbxModelVariable textRecipients
   */
  tsr: E164PhoneNumber[];
  /**
   * Email addresses that have already received the email for this notification.
   *
   * @dbxModelVariable emailRecipients
   */
  esr: EmailAddress[];
  /**
   * Completed checkpoint strings for multi-step task notifications.
   *
   * @see {@link NotificationTaskCheckpointString}
   *
   * @dbxModelVariable taskCheckpoints
   */
  tpr: NotificationTaskCheckpointString[];
  /**
   * Push devices that have already received the push for this notification.
   *
   * @dbxModelVariable pushRecipients
   */
  psr: NotificationPushDeviceId[];
}

/**
 * Individual notification document, stored as a subcollection of {@link NotificationBox}.
 *
 * Represents either a standard multi-channel notification or an async task notification, depending on the {@link NotificationSendType}.
 * Standard notifications are delivered via text, email, push, and/or in-app summary channels.
 * Task notifications run server-side async workflows with checkpoint-based progress tracking.
 *
 * After all channels are delivered, the notification is marked as done (`d = true`), its content is archived
 * to a {@link NotificationWeek} document, and the notification document is deleted.
 *
 * @see {@link NotificationSendFlags} for per-channel delivery state
 * @see {@link NotificationSendCheckpoints} for idempotent retry tracking
 * @see `NotificationServerActions.sendQueuedNotifications` in `@dereekb/firebase-server/model` for the send pipeline
 *
 * @dbxModel
 * @dbxModelRead admin-only
 */
export interface Notification extends NotificationSendFlags, NotificationSendCheckpoints {
  /**
   * Creation timestamp.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
  /**
   * Send type controlling how this notification interacts with its parent NotificationBox.
   *
   * @dbxModelVariable sendType
   */
  st: NotificationSendType;
  /**
   * Embedded notification content (subject, message, template type, metadata).
   *
   * @dbxModelVariable notificationItem
   */
  n: NotificationItem;
  /**
   * Additional per-notification recipients with inline config overrides.
   *
   * Any `NotificationBoxRecipientTemplateConfig` values on these recipients affect opt-in/opt-out resolution, as the lowest config level.
   * For example, setting `st: true` opts a user into text/SMS for this notification's template type,
   * unless overridden by the user's own {@link NotificationUser} config or their box recipient entry.
   *
   * These values still apply to the template type's forced delivery methods (`NotificationTemplateTypeInfo.forcedDeliveryMethods`), since
   * only the user's own settings are skipped for those.
   *
   * @dbxModelVariable recipients
   */
  r: NotificationRecipientWithConfig[];
  /**
   * Explicit opt-in send only. When true, only sends to users who have explicitly opted in for each channel.
   *
   * Overrides the system-level default for this notification's template type. Also applies to the template type's forced delivery methods,
   * so a forced method is only sent to recipients that explicitly enable it on the notification.
   *
   * @dbxModelVariable optInSendOnly
   */
  ois?: Maybe<SavedToFirestoreIfTrue>;
  /**
   * Opt-in text/SMS override. When false, sends text/SMS to all users even if they haven't explicitly opted in
   * (still respects explicit opt-outs).
   *
   * Overrides the system-level default for this notification's template type. Only applies to a template type that is sent by text (one that
   * lists TEXT, see `notificationTemplateTypeInfoSendsText()`): it never makes a type that does not list TEXT send texts.
   *
   * @dbxModelVariable optInTextSend
   */
  ots?: Maybe<SavedToFirestoreIfFalse>;
  /**
   * Scheduled send time. The notification is guaranteed to be sent only after this time.
   *
   * Also serves as a lock mechanism: during active sending, `sat` is pushed forward by a few minutes
   * and the attempt counter is incremented, preventing concurrent send attempts.
   *
   * @dbxModelVariable sendAt
   */
  sat: Date;
  /**
   * Total error attempt count. Incremented only when sending encounters an error (not on success).
   *
   * @dbxModelVariable attempts
   */
  a: number;
  /**
   * Current task attempt count for the active checkpoint. Incremented on delay or failure responses.
   *
   * Reset to 0 when a checkpoint completes successfully or when a new checkpoint begins.
   *
   * @dbxModelVariable taskAttempts
   */
  at?: Maybe<number>;
  /**
   * Delivery complete flag. When true, content has been delivered and is ready to archive to {@link NotificationWeek}.
   *
   * For task-type notifications this is always false — tasks are deleted upon completion instead of archived.
   *
   * @dbxModelVariable done
   */
  d: boolean;
  /**
   * Unique task flag. Only used for task-type notifications.
   *
   * When true, the server re-reads the document and compares `cat` before committing a task step.
   * If `cat` has changed (indicating the task was replaced), the step is abandoned silently.
   * This prevents stale task executions when a unique task ID is reused.
   *
   * @dbxModelVariable uniqueTask
   */
  ut?: Maybe<SavedToFirestoreIfTrue>;
}

export type NotificationSendRole = 'send';
export type NotificationRoles = GrantedReadRole | GrantedUpdateRole | NotificationSendRole;

export class NotificationDocument extends AbstractFirestoreDocumentWithParent<NotificationBox, Notification, NotificationDocument, typeof notificationIdentity> {
  get modelIdentity() {
    return notificationIdentity;
  }
}

/**
 * Firestore snapshot converter for {@link Notification} documents.
 */
export const notificationConverter = snapshotConverterFunctions<Notification>({
  fields: {
    cat: firestoreDate({ saveDefaultAsNow: true }),
    st: firestoreEnum<NotificationSendType>({ default: NotificationSendType.SEND_IF_BOX_EXISTS }),
    rf: optionalFirestoreEnum<NotificationRecipientSendFlag>(),
    ts: firestoreEnum<NotificationSendState>({ default: NotificationSendState.NONE }),
    es: firestoreEnum<NotificationSendState>({ default: NotificationSendState.NONE }),
    ps: firestoreEnum<NotificationSendState>({ default: NotificationSendState.NONE }),
    ns: firestoreEnum<NotificationSendState>({ default: NotificationSendState.NONE }),
    n: firestoreNotificationItem,
    r: firestoreObjectArray({
      objectField: firestoreNotificationRecipientWithConfig
    }),
    ois: optionalFirestoreBoolean({ dontStoreIf: false }),
    ots: optionalFirestoreBoolean({ dontStoreIf: true }),
    sat: firestoreDate(),
    a: firestoreNumber({ default: 0 }),
    at: optionalFirestoreNumber({ dontStoreIf: 0 }),
    d: firestoreBoolean({ default: false }),
    tsr: firestoreUniqueStringArray(),
    esr: firestoreUniqueStringArray(),
    tpr: firestoreUniqueStringArray(),
    psr: firestoreUniqueStringArray(),
    ut: optionalFirestoreBoolean({ dontStoreIf: false })
  }
});

/**
 * Creates a factory that produces {@link Notification} subcollection references for a given {@link NotificationBoxDocument} parent.
 *
 * @param context - Firestore context to create subcollection references from.
 * @returns A factory function that creates collection references for a given NotificationBox parent.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationCollectionReferenceFactory(context: FirestoreContext): (notificationBox: NotificationBoxDocument) => CollectionReference<Notification> {
  return (notificationBox: NotificationBoxDocument) => {
    return context.subcollection(notificationBox.documentRef, notificationIdentity.collectionName);
  };
}

/**
 * Typed Firestore subcollection for {@link Notification} documents under a {@link NotificationBox} parent.
 */
export type NotificationFirestoreCollection = FirestoreCollectionWithParent<Notification, NotificationBox, NotificationDocument, NotificationBoxDocument>;

/**
 * Factory function that creates a {@link NotificationFirestoreCollection} for a given {@link NotificationBoxDocument} parent.
 */
export type NotificationFirestoreCollectionFactory = (parent: NotificationBoxDocument) => NotificationFirestoreCollection;

/**
 * Creates a {@link NotificationFirestoreCollectionFactory} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection factory to.
 * @returns A factory that creates typed Firestore subcollections for Notification documents.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationFirestoreCollectionFactory(firestoreContext: FirestoreContext): NotificationFirestoreCollectionFactory {
  const factory = notificationCollectionReferenceFactory(firestoreContext);

  return (parent: NotificationBoxDocument) => {
    return firestoreContext.firestoreCollectionWithParent({
      modelIdentity: notificationIdentity,
      converter: notificationConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new NotificationDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
  };
}

/**
 * Creates a collection group reference for querying all {@link Notification} documents across all {@link NotificationBox} parents.
 *
 * @param context - Firestore context to create the collection group reference from.
 * @returns A typed collection group for querying Notification documents across all parents.
 */
export function notificationCollectionReference(context: FirestoreContext): CollectionGroup<Notification> {
  return context.collectionGroup(notificationIdentity.collectionName);
}

/**
 * Typed collection group for querying {@link Notification} documents across all parents.
 */
export type NotificationFirestoreCollectionGroup = FirestoreCollectionGroup<Notification, NotificationDocument>;

/**
 * Creates a typed {@link NotificationFirestoreCollectionGroup} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection group to.
 * @returns A typed Firestore collection group for querying Notification documents across all parents.
 */
export function notificationFirestoreCollectionGroup(firestoreContext: FirestoreContext): NotificationFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: notificationIdentity,
    converter: notificationConverter,
    queryLike: notificationCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: Notification Week Data
/**
 * Identity for {@link NotificationWeek} documents. Subcollection of {@link NotificationBox}. Collection name: `'notificationWeek'`, short code: `'nbnw'`.
 */
export const notificationWeekIdentity = firestoreModelIdentity(notificationBoxIdentity, 'notificationWeek', 'nbnw');

/**
 * The maximum number of notifications that can be stored in a NotificationWeek.
 */
export const NOTIFICATION_WEEK_NOTIFICATION_ITEM_LIMIT = 5000;

/**
 * Weekly archive of delivered notification items within a {@link NotificationBox}.
 *
 * The document ID is the {@link YearWeekCode} string (same as the `w` field). Items are appended after
 * a {@link Notification} completes delivery and is cleaned up. Capped at {@link NOTIFICATION_WEEK_NOTIFICATION_ITEM_LIMIT} items.
 *
 * Used for historical browsing of past notifications per box.
 *
 * @dbxModel
 * @dbxModelRead admin-only
 */
export interface NotificationWeek {
  /**
   * Year-week code identifying this week. Matches the document ID.
   *
   * @dbxModelVariable yearWeek
   */
  w: YearWeekCode;
  /**
   * Archived notification items delivered during this week.
   *
   * @dbxModelVariable notifications
   */
  n: NotificationItem[];
}

export type NotificationWeekRoles = GrantedReadRole;

export class NotificationWeekDocument extends AbstractFirestoreDocumentWithParent<NotificationBox, NotificationWeek, NotificationWeekDocument, typeof notificationWeekIdentity> {
  get modelIdentity() {
    return notificationWeekIdentity;
  }
}

/**
 * Firestore snapshot converter for {@link NotificationWeek} documents.
 */
export const notificationWeekConverter = snapshotConverterFunctions<NotificationWeek>({
  fields: {
    w: firestoreNumber({ default: UNKNOWN_YEAR_WEEK_CODE }),
    n: firestoreObjectArray({
      objectField: firestoreNotificationItem
    })
  }
});

/**
 * Creates a factory that produces {@link NotificationWeek} subcollection references for a given {@link NotificationBoxDocument} parent.
 *
 * @param context - Firestore context to create subcollection references from.
 * @returns A factory function that creates collection references for a given NotificationBox parent.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationWeekCollectionReferenceFactory(context: FirestoreContext): (notificationBox: NotificationBoxDocument) => CollectionReference<NotificationWeek> {
  return (notificationBox: NotificationBoxDocument) => {
    return context.subcollection(notificationBox.documentRef, notificationWeekIdentity.collectionName);
  };
}

/**
 * Typed Firestore subcollection for {@link NotificationWeek} documents under a {@link NotificationBox} parent.
 */
export type NotificationWeekFirestoreCollection = FirestoreCollectionWithParent<NotificationWeek, NotificationBox, NotificationWeekDocument, NotificationBoxDocument>;

/**
 * Factory function that creates a {@link NotificationWeekFirestoreCollection} for a given {@link NotificationBoxDocument} parent.
 */
export type NotificationWeekFirestoreCollectionFactory = (parent: NotificationBoxDocument) => NotificationWeekFirestoreCollection;

/**
 * Creates a {@link NotificationWeekFirestoreCollectionFactory} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection factory to.
 * @returns A factory that creates typed Firestore subcollections for NotificationWeek documents.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationWeekFirestoreCollectionFactory(firestoreContext: FirestoreContext): NotificationWeekFirestoreCollectionFactory {
  const factory = notificationWeekCollectionReferenceFactory(firestoreContext);

  return (parent: NotificationBoxDocument) => {
    return firestoreContext.firestoreCollectionWithParent({
      modelIdentity: notificationWeekIdentity,
      converter: notificationWeekConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new NotificationWeekDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
  };
}

/**
 * Creates a collection group reference for querying all {@link NotificationWeek} documents across all {@link NotificationBox} parents.
 *
 * @param context - Firestore context to create the collection group reference from.
 * @returns A typed collection group for querying NotificationWeek documents across all parents.
 */
export function notificationWeekCollectionReference(context: FirestoreContext): CollectionGroup<NotificationWeek> {
  return context.collectionGroup(notificationWeekIdentity.collectionName);
}

/**
 * Typed collection group for querying {@link NotificationWeek} documents across all parents.
 */
export type NotificationWeekFirestoreCollectionGroup = FirestoreCollectionGroup<NotificationWeek, NotificationWeekDocument>;

/**
 * Creates a typed {@link NotificationWeekFirestoreCollectionGroup} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection group to.
 * @returns A typed Firestore collection group for querying NotificationWeek documents across all parents.
 */
export function notificationWeekFirestoreCollectionGroup(firestoreContext: FirestoreContext): NotificationWeekFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: notificationWeekIdentity,
    converter: notificationWeekConverter,
    queryLike: notificationWeekCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationWeekDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: Notification Logged Event Day Data
/**
 * Identity for {@link NotificationLoggedEventDay} wrapper documents. Subcollection of {@link NotificationBox}.
 * Collection name: `'notificationLoggedEventDay'`, short code: `'nbnle'`.
 *
 * Each wrapper document is keyed by an ISO 8601 day string (e.g. `'2026-05-08'`) and exists primarily
 * as the parent of a per-day paged items subcollection (see {@link notificationLoggedEventDayPageIdentity}).
 */
export const notificationLoggedEventDayIdentity = firestoreModelIdentity(notificationBoxIdentity, 'notificationLoggedEventDay', 'nbnle');

/**
 * Identity for the page documents inside a {@link NotificationLoggedEventDay}'s paged items subcollection.
 * Collection name: `'notificationLoggedEventDayPage'`, short code: `'nbnlep'`.
 *
 * The framework manages page IDs (`'_index'`, `'0'`, `'1'`, ...) — consumers interact with the paged
 * collection accessor and do not address page docs directly.
 */
export const notificationLoggedEventDayPageIdentity = firestoreModelIdentity(notificationLoggedEventDayIdentity, 'notificationLoggedEventDayPage', 'nbnlep');

/**
 * Per-item converter applied to {@link NotificationItem} entries when reading/writing logged-event
 * day pages. Wraps the existing {@link firestoreNotificationItem} sub-object converter so individual
 * items round-trip through the same field rules used everywhere else NotificationItems are persisted.
 */
export const NOTIFICATION_LOGGED_EVENT_DAY_ITEM_CONVERTER: PagedItemConverter<NotificationItem> = {
  fromData: (data) => firestoreNotificationItem.mapFunctions.from(data),
  toData: (item) => firestoreNotificationItem.mapFunctions.to(item)
};

/**
 * Day-keyed wrapper document for a single day's worth of archived logged-event notifications under a
 * {@link NotificationBox}.
 *
 * The document ID is an ISO 8601 day string (e.g. `'2026-05-08'`). The wrapper itself stores only the
 * day code redundantly in {@link d}; the actual {@link NotificationItem} entries live in the day's
 * paged subcollection (see {@link notificationLoggedEventDayPagedItemsCollectionFactory}). The split
 * keeps each day's archive bounded — no single document can exceed the 1MB Firestore cap because
 * items are distributed across pages by {@link makePagedItemFirestoreCollection}.
 *
 * @dbxModel
 * @dbxModelRead admin-only
 */
export interface NotificationLoggedEventDay {
  /**
   * ISO 8601 day string identifying this day. Matches the document ID.
   *
   * @dbxModelVariable day
   */
  readonly d: string;
}

export type NotificationLoggedEventDayRoles = GrantedReadRole;

export class NotificationLoggedEventDayDocument extends AbstractFirestoreDocumentWithParent<NotificationBox, NotificationLoggedEventDay, NotificationLoggedEventDayDocument, typeof notificationLoggedEventDayIdentity> {
  get modelIdentity() {
    return notificationLoggedEventDayIdentity;
  }
}

/**
 * Firestore snapshot converter for {@link NotificationLoggedEventDay} wrapper documents.
 */
export const notificationLoggedEventDayConverter = snapshotConverterFunctions<NotificationLoggedEventDay>({
  fields: {
    d: firestoreString()
  }
});

/**
 * Creates a factory that produces {@link NotificationLoggedEventDay} subcollection references for a given {@link NotificationBoxDocument} parent.
 *
 * @param context - Firestore context to create subcollection references from.
 * @returns A factory function that creates collection references for a given NotificationBox parent.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationLoggedEventDayCollectionReferenceFactory(context: FirestoreContext): (notificationBox: NotificationBoxDocument) => CollectionReference<NotificationLoggedEventDay> {
  return (notificationBox: NotificationBoxDocument) => {
    return context.subcollection(notificationBox.documentRef, notificationLoggedEventDayIdentity.collectionName);
  };
}

/**
 * Typed Firestore subcollection for {@link NotificationLoggedEventDay} wrapper documents under a {@link NotificationBox} parent.
 */
export type NotificationLoggedEventDayFirestoreCollection = FirestoreCollectionWithParent<NotificationLoggedEventDay, NotificationBox, NotificationLoggedEventDayDocument, NotificationBoxDocument>;

/**
 * Factory function that creates a {@link NotificationLoggedEventDayFirestoreCollection} for a given {@link NotificationBoxDocument} parent.
 */
export type NotificationLoggedEventDayFirestoreCollectionFactory = (parent: NotificationBoxDocument) => NotificationLoggedEventDayFirestoreCollection;

/**
 * Creates a {@link NotificationLoggedEventDayFirestoreCollectionFactory} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection factory to.
 * @returns A factory that creates typed Firestore subcollections for NotificationLoggedEventDay wrapper documents.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationLoggedEventDayFirestoreCollectionFactory(firestoreContext: FirestoreContext): NotificationLoggedEventDayFirestoreCollectionFactory {
  const factory = notificationLoggedEventDayCollectionReferenceFactory(firestoreContext);

  return (parent: NotificationBoxDocument) => {
    return firestoreContext.firestoreCollectionWithParent({
      modelIdentity: notificationLoggedEventDayIdentity,
      converter: notificationLoggedEventDayConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new NotificationLoggedEventDayDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
  };
}

/**
 * Creates a collection group reference for querying all {@link NotificationLoggedEventDay} documents across all {@link NotificationBox} parents.
 *
 * @param context - Firestore context to create the collection group reference from.
 * @returns A typed collection group for querying NotificationLoggedEventDay documents across all parents.
 */
export function notificationLoggedEventDayCollectionReference(context: FirestoreContext): CollectionGroup<NotificationLoggedEventDay> {
  return context.collectionGroup(notificationLoggedEventDayIdentity.collectionName);
}

/**
 * Typed collection group for querying {@link NotificationLoggedEventDay} documents across all parents.
 */
export type NotificationLoggedEventDayFirestoreCollectionGroup = FirestoreCollectionGroup<NotificationLoggedEventDay, NotificationLoggedEventDayDocument>;

/**
 * Creates a typed {@link NotificationLoggedEventDayFirestoreCollectionGroup} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection group to.
 * @returns A typed Firestore collection group for querying NotificationLoggedEventDay documents across all parents.
 */
export function notificationLoggedEventDayFirestoreCollectionGroup(firestoreContext: FirestoreContext): NotificationLoggedEventDayFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: notificationLoggedEventDayIdentity,
    converter: notificationLoggedEventDayConverter,
    queryLike: notificationLoggedEventDayCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationLoggedEventDayDocument(accessor, documentAccessor),
    firestoreContext
  });
}

/**
 * Page-document model shape for the inner paged collection. Each page stores a slice of
 * {@link NotificationItem} entries in {@link PagedItemPageData.i}, plus a denormalized count.
 */
export type NotificationLoggedEventDayPageDocumentData = PagedItemPageData<NotificationItem>;

/**
 * {@link AbstractFirestoreDocumentWithParent} implementation for a single page document inside the
 * {@link NotificationLoggedEventDayPagedItemsFirestoreCollection} of a {@link NotificationLoggedEventDayDocument}.
 *
 * Page docs are managed internally by the paged accessor — consumers do not address them directly.
 */
export class NotificationLoggedEventDayPageDocument extends AbstractFirestoreDocumentWithParent<NotificationLoggedEventDay, NotificationLoggedEventDayPageDocumentData, NotificationLoggedEventDayPageDocument, typeof notificationLoggedEventDayPageIdentity> {
  get modelIdentity() {
    return notificationLoggedEventDayPageIdentity;
  }
}

/**
 * Creates a factory that produces page subcollection references for a given {@link NotificationLoggedEventDayDocument} parent.
 *
 * @param context - Firestore context to create subcollection references from.
 * @returns A factory function that creates collection references for a given NotificationLoggedEventDayDocument parent.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationLoggedEventDayPagedItemsCollectionReferenceFactory(context: FirestoreContext): (day: NotificationLoggedEventDayDocument) => CollectionReference<NotificationLoggedEventDayPageDocumentData> {
  return (day: NotificationLoggedEventDayDocument) => {
    return context.subcollection(day.documentRef, notificationLoggedEventDayPageIdentity.collectionName);
  };
}

/**
 * Typed paged Firestore subcollection of {@link NotificationItem} entries living under a {@link NotificationLoggedEventDayDocument}.
 *
 * Items are distributed across page documents by {@link makePagedItemFirestoreCollection} using the
 * default count-based dynamic distribution scheme. Consumers should use the paged accessor methods
 * (e.g. {@link FirestorePagedItemAccessor.loadAllItems}, {@link FirestorePagedItemAccessor.writeAllItemsInTransaction})
 * rather than the inherited document accessor.
 */
export type NotificationLoggedEventDayPagedItemsFirestoreCollection = PagedItemFirestoreCollection<NotificationItem, NotificationLoggedEventDay, NotificationLoggedEventDayPageDocument, NotificationLoggedEventDayDocument>;

/**
 * Factory function that creates a {@link NotificationLoggedEventDayPagedItemsFirestoreCollection} for a given {@link NotificationLoggedEventDayDocument} parent.
 */
export type NotificationLoggedEventDayPagedItemsFirestoreCollectionFactory = (parent: NotificationLoggedEventDayDocument) => NotificationLoggedEventDayPagedItemsFirestoreCollection;

/**
 * Creates a {@link NotificationLoggedEventDayPagedItemsFirestoreCollectionFactory} bound to the given Firestore context.
 *
 * Uses the framework's default count-based dynamic page distribution; consumers do not need to provide
 * a {@link PagedItemDistributionScheme}. The per-item converter delegates to {@link firestoreNotificationItem}.
 *
 * @param firestoreContext - Firestore context to bind the collection factory to.
 * @returns A factory that creates paged Firestore subcollections of NotificationItem for a given day.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationLoggedEventDayPagedItemsCollectionFactory(firestoreContext: FirestoreContext): NotificationLoggedEventDayPagedItemsFirestoreCollectionFactory {
  const factory = notificationLoggedEventDayPagedItemsCollectionReferenceFactory(firestoreContext);

  return (parent: NotificationLoggedEventDayDocument) => {
    return firestoreContext.pagedItemFirestoreCollection<NotificationItem, NotificationLoggedEventDay, NotificationLoggedEventDayPageDocument, NotificationLoggedEventDayDocument>({
      modelIdentity: notificationLoggedEventDayPageIdentity,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new NotificationLoggedEventDayPageDocument(accessor, documentAccessor),
      firestoreContext,
      parent,
      itemConverter: NOTIFICATION_LOGGED_EVENT_DAY_ITEM_CONVERTER
    });
  };
}

/**
 * Creates a collection group reference for querying all logged-event page documents across every {@link NotificationLoggedEventDay} parent.
 *
 * @param context - Firestore context to create the collection group reference from.
 * @returns A typed collection group for querying logged-event page documents.
 */
export function notificationLoggedEventDayPageCollectionReference(context: FirestoreContext): CollectionGroup<NotificationLoggedEventDayPageDocumentData> {
  return context.collectionGroup(notificationLoggedEventDayPageIdentity.collectionName);
}

/**
 * Typed collection group for querying logged-event page documents across all parents. Note that the
 * `_index` doc co-resides with page docs and has a different shape; callers wanting only pages should
 * filter by document ID where appropriate.
 */
export type NotificationLoggedEventDayPageFirestoreCollectionGroup = FirestoreCollectionGroup<NotificationLoggedEventDayPageDocumentData, NotificationLoggedEventDayPageDocument>;

/**
 * Creates a typed {@link NotificationLoggedEventDayPageFirestoreCollectionGroup} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection group to.
 * @returns A typed Firestore collection group for querying logged-event page documents across all parents.
 */
export function notificationLoggedEventDayPageFirestoreCollectionGroup(firestoreContext: FirestoreContext): NotificationLoggedEventDayPageFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: notificationLoggedEventDayPageIdentity,
    converter: defaultPagedItemPageDataConverter<NotificationItem>(),
    queryLike: notificationLoggedEventDayPageCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NotificationLoggedEventDayPageDocument(accessor, documentAccessor),
    firestoreContext
  });
}
