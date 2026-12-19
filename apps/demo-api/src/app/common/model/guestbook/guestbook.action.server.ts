import { type FirebaseServerActionsContext, assertSnapshotData } from '@dereekb/firebase-server';
import {
  type GuestbookFirestoreCollections,
  type InsertGuestbookEntryParams,
  insertGuestbookEntryParamsType,
  type AsyncGuestbookEntryUpdateAction,
  type GuestbookEntryDocument,
  type GuestbookEntry,
  type CreateGuestbookParams,
  createGuestbookParamsType,
  type AsyncGuestbookCreateAction,
  type GuestbookDocument,
  guestbookEntryCreatedNotificationTemplate,
  type LikeGuestbookEntryParams,
  likeGuestbookEntryParamsType,
  guestbookEntryLikedNotificationTemplate,
  type SubscribeToGuestbookNotificationsParams,
  subscribeToGuestbookNotificationsParamsType,
  type AsyncGuestbookUpdateAction,
  type PublishGuestbookParams,
  publishGuestbookParamsType,
  type SetGuestbookLockedParams,
  setGuestbookLockedParamsType
} from 'demo-firebase';
import { type FirestoreContextReference, type NotificationFirestoreCollections, type UpdateNotificationBoxRecipientParams, createNotificationDocument, firestoreDummyKey } from '@dereekb/firebase';
import { type BaseNotificationServerActionsContext, updateNotificationBoxRecipientInTransactionFactory } from '@dereekb/firebase-server/model';
import { type PartialWithUndefined } from '@dereekb/util';

/**
 * FirebaseServerActionsContextt required for GuestbookServerActions.
 */
export interface GuestbookServerActionsContext extends BaseNotificationServerActionsContext, FirebaseServerActionsContext, GuestbookFirestoreCollections, NotificationFirestoreCollections, FirestoreContextReference {}

/**
 * Server-only guestbook actions.
 */
export abstract class GuestbookServerActions {
  abstract createGuestbook(params: CreateGuestbookParams): AsyncGuestbookCreateAction<CreateGuestbookParams>;
  abstract insertGuestbookEntry(params: InsertGuestbookEntryParams): AsyncGuestbookEntryUpdateAction<InsertGuestbookEntryParams>;
  abstract likeGuestbookEntry(params: LikeGuestbookEntryParams): AsyncGuestbookEntryUpdateAction<LikeGuestbookEntryParams>;
  abstract subscribeToGuestbookNotifications(params: SubscribeToGuestbookNotificationsParams): AsyncGuestbookUpdateAction<SubscribeToGuestbookNotificationsParams>;
  abstract publishGuestbook(params: PublishGuestbookParams): AsyncGuestbookUpdateAction<PublishGuestbookParams>;
  abstract setGuestbookLocked(params: SetGuestbookLockedParams): AsyncGuestbookUpdateAction<SetGuestbookLockedParams>;
}

/**
 * Factory for generating GuestbookServerActions for a given context.
 *
 * @param context - The server actions context providing Firestore collections and transaction support.
 * @returns A concrete GuestbookServerActions implementation bound to the given context.
 */
export function guestbookServerActions(context: GuestbookServerActionsContext): GuestbookServerActions {
  return {
    createGuestbook: guestbookCreateGuestbookFactory(context),
    insertGuestbookEntry: guestbookEntryInsertEntryFactory(context),
    likeGuestbookEntry: likeGuestbookEntryFactory(context),
    subscribeToGuestbookNotifications: subscribeToGuestbookNotificationsFactory(context),
    publishGuestbook: publishGuestbookFactory(context),
    setGuestbookLocked: setGuestbookLockedFactory(context)
  };
}

// MARK: Actions
/**
 * Creates a server action factory that handles creating new guestbook documents.
 *
 * @param context
 * @param context.firebaseServerActionTransformFunctionFactory - Factory for creating validated action transform functions.
 * @param context.guestbookCollection - The Firestore collection accessor for guestbook documents.
 * @returns An action transform function that validates params and creates a new guestbook document.
 */
export function guestbookCreateGuestbookFactory({ firebaseServerActionTransformFunctionFactory, guestbookCollection }: GuestbookServerActionsContext) {
  return firebaseServerActionTransformFunctionFactory(createGuestbookParamsType, async (params) => {
    const guestbookAccessor = guestbookCollection.documentAccessor();
    const { name, published, cby } = params;

    return async () => {
      const document: GuestbookDocument = guestbookAccessor.newDocument();

      // create a guestbook
      await document.create({
        name,
        published: published || false,
        locked: false,
        cby
      });

      return document;
    };
  });
}

/**
 * Creates a server action factory that inserts or updates a guestbook entry within a transaction.
 * Validates that the parent guestbook exists and is not locked before writing.
 * Also creates a notification when a new entry is inserted.
 *
 * @param context - Server actions context providing Firestore collections and transaction support.
 * @returns An action transform function that validates params and inserts/updates a guestbook entry.
 */
export function guestbookEntryInsertEntryFactory(context: GuestbookServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory, guestbookCollection, guestbookEntryCollectionFactory } = context;

  return firebaseServerActionTransformFunctionFactory(insertGuestbookEntryParamsType, async (params) => {
    const { message, signed, published } = params;

    return async (document: GuestbookEntryDocument) => {
      const documentRef = document.documentRef;
      const _uid = document.id;

      // perform the change in a transaction
      await guestbookCollection.firestoreContext.runTransaction(async (transaction) => {
        const guestbookDocument = guestbookCollection.documentAccessorForTransaction(transaction).loadDocument(document.parent);
        const guestbookEntryDocument = guestbookEntryCollectionFactory(guestbookDocument).documentAccessorForTransaction(transaction).loadDocument(documentRef);
        const [guestbook, guestbookEntry] = await Promise.all([guestbookDocument.snapshotData(), guestbookEntryDocument.snapshotData()]);

        if (!guestbook) {
          throw new Error('The guestbook could not be found.');
        } else if (guestbook.locked) {
          throw new Error('The guestbook has been locked.'); // TODO: Change to more concrete errors
        } else {
          const set: PartialWithUndefined<GuestbookEntry> = {
            message,
            signed,
            published,
            updatedAt: new Date() // update the updated at time
          };

          // create or update the value
          if (guestbookEntry == null) {
            // create a new entry
            await guestbookEntryDocument.create(set as GuestbookEntry);

            // also create a notification for the guestbook
            await createNotificationDocument({
              transaction,
              context,
              template: guestbookEntryCreatedNotificationTemplate({
                guestbookKey: guestbookDocument
              })
            });
          } else {
            await guestbookEntryDocument.update(set);
          }
        }
      });

      return document;
    };
  });
}

/**
 * Creates a server action factory that increments the like count on a published guestbook entry.
 * Runs within a transaction to ensure consistency, and creates a "liked" notification.
 *
 * @param context - Server actions context providing Firestore collections and transaction support.
 * @returns An action transform function that validates params and increments the entry like count.
 * @throws {Error} When the target guestbook entry is not published.
 */
export function likeGuestbookEntryFactory(context: GuestbookServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, guestbookCollection: _guestbookCollection, guestbookEntryCollectionGroup } = context;

  return firebaseServerActionTransformFunctionFactory(likeGuestbookEntryParamsType, async (_params) => {
    return async (document: GuestbookEntryDocument) => {
      await firestoreContext.runTransaction(async (transaction) => {
        const guestbookEntryDocumentInTransaction = guestbookEntryCollectionGroup.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
        const guestbookEntry = await assertSnapshotData(guestbookEntryDocumentInTransaction);

        if (!guestbookEntry.published) {
          throw new Error('The guestbook entry is not published.');
        }

        // increase the number of likes by 1
        await guestbookEntryDocumentInTransaction.accessor.increment({ likes: 1 });

        // create a new notification
        await createNotificationDocument({
          transaction,
          context,
          template: guestbookEntryLikedNotificationTemplate({
            guestbookEntryKey: document.key
          })
        });
      });

      return document;
    };
  });
}

/**
 * Creates a server action factory that one-way publishes a guestbook within a transaction.
 * Refuses to publish when the guestbook is locked. No-op when the guestbook is already published.
 *
 * @param context - Server actions context providing Firestore collections and transaction support.
 * @returns An action transform function that validates params and flips `published` to true.
 * @throws {Error} When the target guestbook does not exist or is locked.
 */
export function publishGuestbookFactory(context: GuestbookServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, guestbookCollection } = context;

  return firebaseServerActionTransformFunctionFactory(publishGuestbookParamsType, async (_params) => {
    return async (document: GuestbookDocument) => {
      await firestoreContext.runTransaction(async (transaction) => {
        const guestbookDocumentInTransaction = guestbookCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
        const guestbook = await guestbookDocumentInTransaction.snapshotData();

        if (!guestbook) {
          throw new Error('The target guestbook does not exist.');
        } else if (guestbook.locked) {
          throw new Error('The guestbook has been locked.');
        } else if (!guestbook.published) {
          // one-way: only write if currently unpublished
          await guestbookDocumentInTransaction.update({ published: true });
        }
      });

      return document;
    };
  });
}

/**
 * Creates a server action factory that locks or unlocks a guestbook within a transaction.
 *
 * Locking sets `lockedAt`; unlocking clears it. A locked guestbook refuses new entries and publishing, and the demo's
 * NoteTree freezes its moderation notes (see `isDemoGuestbookNoteTreeTypeWriteLocked()`).
 *
 * @param context - Server actions context providing Firestore collections and transaction support.
 * @returns An action transform function that validates params and writes `locked` and `lockedAt`.
 * @throws {Error} When the target guestbook does not exist.
 */
export function setGuestbookLockedFactory(context: GuestbookServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, guestbookCollection } = context;

  return firebaseServerActionTransformFunctionFactory(setGuestbookLockedParamsType, async (params) => {
    const { locked } = params;

    return async (document: GuestbookDocument) => {
      await firestoreContext.runTransaction(async (transaction) => {
        const guestbookDocumentInTransaction = guestbookCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
        const guestbook = await guestbookDocumentInTransaction.snapshotData();

        if (!guestbook) {
          throw new Error('The target guestbook does not exist.');
        }

        await guestbookDocumentInTransaction.update({ locked, lockedAt: locked ? new Date() : null });
      });

      return document;
    };
  });
}

/**
 * Creates a server action factory that subscribes a user to notifications for a guestbook.
 * Adds the user as a recipient on the guestbook's notification box, creating it if needed.
 *
 * @param context - Server actions context providing Firestore collections and notification box support.
 * @returns An action transform function that subscribes a user to guestbook notifications.
 * @throws {Error} When the target guestbook does not exist.
 */
export function subscribeToGuestbookNotificationsFactory(context: GuestbookServerActionsContext) {
  const { firestoreContext, firebaseServerActionTransformFunctionFactory, guestbookCollection } = context;
  const updateNotificationBoxRecipientInTransaction = updateNotificationBoxRecipientInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(subscribeToGuestbookNotificationsParamsType, async (params) => {
    const { uid } = params;

    return async (document: GuestbookDocument) => {
      await firestoreContext.runTransaction(async (transaction) => {
        const guestbookDocumentInTransaction = guestbookCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
        const guestbookExists = await guestbookDocumentInTransaction.exists();

        if (!guestbookExists) {
          throw new Error('The target guestbook does not exist.');
        }

        const updateRecipientParams: UpdateNotificationBoxRecipientParams = {
          key: firestoreDummyKey(),
          uid,
          insert: true
        };

        // update the notification box recipient to add the user
        await updateNotificationBoxRecipientInTransaction(
          {
            params: updateRecipientParams,
            notificationBoxRelatedModelKey: guestbookDocumentInTransaction.key,
            allowCreateNotificationBoxIfItDoesNotExist: true
          },
          transaction
        );
      });

      return document;
    };
  });
}
