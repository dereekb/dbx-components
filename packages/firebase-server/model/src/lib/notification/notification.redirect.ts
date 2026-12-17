import { type Building, type Maybe, type WebsitePath, type WebsiteUrl } from '@dereekb/util';
import {
  type CreateNotificationRedirectEntryTemplate,
  type FirebaseAuthOwnershipKey,
  type FirebaseAuthUserId,
  type FirestoreContext,
  type NotificationRedirectEntry,
  type NotificationRedirectEntryDocument,
  type NotificationRedirectEntryFirestoreCollection,
  type NotificationRedirectEntryId,
  createNotificationRedirectEntryData,
  iterateFirestoreDocumentSnapshotBatches,
  makeNotificationRedirectEntryCode,
  notificationRedirectEntriesExpiredQuery,
  notificationRedirectEntryId,
  notificationRedirectEntryShortLinkUrl
} from '@dereekb/firebase';

/**
 * Default number of ids {@link notificationShortLinkFactory} tries before giving up, in case a random id is already taken.
 */
export const DEFAULT_NOTIFICATION_SHORT_LINK_MAX_CREATE_ATTEMPTS = 3;

// MARK: Short Link Base Url
/**
 * Name of the runtime env setting that holds the short link base url of a custom short domain, e.g. `https://hsub.co`.
 *
 * Read by app code (next to `CLIENT_APP_URL`) and passed to {@link notificationShortLinkBaseUrl}. Leave it unset locally, so links use the
 * app url.
 */
export const NOTIFICATION_SHORT_LINK_URL_ENV_KEY = 'NOTIFICATION_SHORT_LINK_URL';

/**
 * Default path of the app's short link page, appended to the client url when no short domain is configured.
 */
export const DEFAULT_NOTIFICATION_SHORT_LINK_PATH: WebsitePath = '/s';

/**
 * Input for {@link notificationShortLinkBaseUrl}.
 */
export interface NotificationShortLinkBaseUrlInput {
  /**
   * Base url of a custom short domain, usually `process.env[NOTIFICATION_SHORT_LINK_URL_ENV_KEY]`. Used as-is when set and not blank.
   */
  readonly shortLinkUrl?: Maybe<string>;
  /**
   * The client app's url, e.g. `CLIENT_APP_URL`.
   */
  readonly clientUrl: WebsiteUrl;
  /**
   * Path of the app's short link page. Defaults to {@link DEFAULT_NOTIFICATION_SHORT_LINK_PATH}.
   */
  readonly path?: Maybe<WebsitePath>;
}

/**
 * Returns the base url for {@link NotificationShortLinkFactoryConfig.baseUrl}: the custom short domain when one is configured, otherwise the
 * client app's short link page (`<clientUrl>/s`).
 *
 * Per environment: local leaves {@link NOTIFICATION_SHORT_LINK_URL_ENV_KEY} unset, so links open the app directly; staging leaves it unset or
 * uses its own short domain; production sets it, e.g. `NOTIFICATION_SHORT_LINK_URL=https://hsub.co`.
 *
 * A custom short domain is a Firebase Hosting site that only redirects to the client app's short link page. The app opens the link on its own
 * origin, where the person's Firebase Auth session lives, and validates the key itself. Add a redirect-only hosting target (no `public`) per
 * environment that has a short domain:
 *
 * ```jsonc
 * // firebase.json (hosting must be an array of targets)
 * {
 *   "target": "shortlink-prod",
 *   "redirects": [
 *     { "source": "/:key", "destination": "https://app.example.com/s/:key", "type": 302 },
 *     { "source": "**", "destination": "https://app.example.com", "type": 302 }
 *   ]
 * }
 * ```
 *
 * Then add the target to `.firebaserc` (`"shortlink-prod": ["<site>"]`), create the site with `firebase hosting:sites:create <site>`, connect the
 * custom domain to the site in the Firebase console, and deploy it with `firebase deploy --only hosting:shortlink-prod` (or add it to the
 * production deploy command).
 *
 * Use `type: 302`: Hosting defaults to 301, which browsers cache permanently, so a later change of the client url would never reach people who
 * already opened a link. Entry ids only contain URL-unreserved characters, so the `/:key` capture always matches exactly one id, and the
 * destination origin is fixed, so the site cannot be used as an open redirect.
 *
 * @param input - The short domain, client url and short link path.
 * @returns The base url, without a trailing slash.
 *
 * @example
 * ```ts
 * const baseUrl = notificationShortLinkBaseUrl({ shortLinkUrl: process.env[NOTIFICATION_SHORT_LINK_URL_ENV_KEY], clientUrl });
 * // 'https://hsub.co' when set, otherwise `${clientUrl}/s`
 * ```
 */
export function notificationShortLinkBaseUrl(input: NotificationShortLinkBaseUrlInput): WebsiteUrl {
  const shortLinkUrl = input.shortLinkUrl?.trim();
  let result: WebsiteUrl;

  if (shortLinkUrl) {
    result = shortLinkUrl.replace(/\/+$/, '');
  } else {
    result = `${input.clientUrl.replace(/\/+$/, '')}${input.path ?? DEFAULT_NOTIFICATION_SHORT_LINK_PATH}`;
  }

  return result;
}

// MARK: Short Link Factory
/**
 * Maps a recipient's uid to the ownership key stored on their short link entries (e.g. `uid → 'pr/<uid>'`).
 *
 * Must produce the same key the app's firestore rules compare against the signed-in user.
 */
export type NotificationShortLinkOwnershipKeyForUidFunction = (uid: FirebaseAuthUserId) => Maybe<FirebaseAuthOwnershipKey>;

/**
 * Config for {@link notificationShortLinkFactory}.
 */
export interface NotificationShortLinkFactoryConfig {
  /**
   * Collection the entries are created in.
   */
  readonly notificationRedirectEntryCollection: NotificationRedirectEntryFirestoreCollection;
  /**
   * Url that short links are opened at, without the id. For example `https://app.example.com/s`, or a custom short domain such as
   * `https://hsub.co`. Build it with {@link notificationShortLinkBaseUrl}.
   */
  readonly baseUrl: WebsiteUrl;
  /**
   * Maps a recipient's uid to an ownership key. Required to create links with {@link NotificationShortLinkParams.uid}.
   */
  readonly ownershipKeyForUid?: Maybe<NotificationShortLinkOwnershipKeyForUidFunction>;
  /**
   * Length of the random part of each id. Defaults to `DEFAULT_NOTIFICATION_REDIRECT_ENTRY_CODE_LENGTH`.
   */
  readonly codeLength?: Maybe<number>;
  /**
   * Number of ids to try before giving up. Defaults to {@link DEFAULT_NOTIFICATION_SHORT_LINK_MAX_CREATE_ATTEMPTS}.
   */
  readonly maxCreateAttempts?: Maybe<number>;
}

/**
 * Params for creating one short link with a {@link NotificationShortLinkFactory}.
 */
export interface NotificationShortLinkParams extends CreateNotificationRedirectEntryTemplate {
  /**
   * Uid of the only person who may open the link, usually `inputContext.recipient.uid` inside a message function.
   *
   * The send action sets `inputContext.recipient.uid` on every delivery method (email, text, push and notification summary) when the recipient
   * is a user. Contact-only recipients (an address with no uid) have none: pass `o` with an ownership key you choose (for example the profile
   * the notification is about), or leave the link unowned, which the recommended firestore rule lets any signed-in user open.
   *
   * Mapped to the entry's owner with {@link NotificationShortLinkFactoryConfig.ownershipKeyForUid}. Ignored when an owner
   * (`o`) is given directly.
   */
  readonly uid?: Maybe<FirebaseAuthUserId>;
  /**
   * The current time. Defaults to now.
   */
  readonly now?: Maybe<Date>;
}

/**
 * A created short link.
 */
export interface NotificationShortLink {
  /**
   * Id of the entry, and the last path segment of {@link url}.
   */
  readonly id: NotificationRedirectEntryId;
  /**
   * The short link.
   */
  readonly url: WebsiteUrl;
  /**
   * The saved entry.
   */
  readonly entry: NotificationRedirectEntry;
  /**
   * The entry's document.
   */
  readonly document: NotificationRedirectEntryDocument;
}

/**
 * Creates short links for notifications. See {@link notificationShortLinkFactory}.
 */
export type NotificationShortLinkFactory = ((params?: Maybe<NotificationShortLinkParams>) => Promise<NotificationShortLink>) & {
  /**
   * Builds the short link for an existing entry id, such as the `NotificationItem.l` of a notification created with
   * `CreateNotificationTemplate.redirectEntry`.
   */
  readonly urlForId: (id: NotificationRedirectEntryId) => WebsiteUrl;
};

/**
 * Creates a {@link NotificationShortLinkFactory}, which saves a {@link NotificationRedirectEntry} and returns its short link.
 *
 * Use it inside a notification's message function to give each recipient their own link, owned by them, so that
 * nobody else can open it. To share one link between every recipient, create it with the notification instead
 * (`CreateNotificationTemplate.redirectEntry`) and build its url with {@link NotificationShortLinkFactory.urlForId}.
 *
 * The send action sets `inputContext.recipient.uid` on every delivery method for user recipients, so `uid: inputContext.recipient.uid` makes
 * the recipient the owner; contact-only recipients have no uid, so pass `o` explicitly or accept an unowned link.
 *
 * A message function can run more than once for the same recipient, since sends are retried, so a recipient may end
 * up with more than one entry. The extras expire and are cleaned up like any other.
 *
 * @param config - The collection, base url and owner mapping.
 * @returns The factory.
 * @throws {Error} When called with a `uid` but the config has no `ownershipKeyForUid`.
 *
 * @example
 * ```ts
 * const shortLinks = notificationShortLinkFactory({
 *   notificationRedirectEntryCollection: context.notificationRedirectEntryCollection,
 *   baseUrl: notificationShortLinkBaseUrl({ shortLinkUrl: process.env[NOTIFICATION_SHORT_LINK_URL_ENV_KEY], clientUrl }),
 *   ownershipKeyForUid: (uid) => firestoreModelKey(profileIdentity, uid)
 * });
 *
 * // inside a message function
 * const { url } = await shortLinks({ prefix: 'j', m: item.m, uid: inputContext.recipient.uid, xat: jobEndsAt });
 *
 * // for a contact-only recipient (no uid), choose the owner explicitly
 * const { url: contactUrl } = await shortLinks({ prefix: 'j', m: item.m, o: firestoreModelKey(profileIdentity, ownerId), xat: jobEndsAt });
 * ```
 */
export function notificationShortLinkFactory(config: NotificationShortLinkFactoryConfig): NotificationShortLinkFactory {
  const { notificationRedirectEntryCollection, baseUrl, ownershipKeyForUid, codeLength, maxCreateAttempts: inputMaxCreateAttempts } = config;
  const maxCreateAttempts = Math.max(1, inputMaxCreateAttempts ?? DEFAULT_NOTIFICATION_SHORT_LINK_MAX_CREATE_ATTEMPTS);
  const urlForId = (id: NotificationRedirectEntryId) => notificationRedirectEntryShortLinkUrl({ baseUrl, id });

  const factory = (async (params?: Maybe<NotificationShortLinkParams>) => {
    const { uid, now, ...template } = params ?? {};
    let o = template.o;

    if (o == null && uid != null) {
      if (!ownershipKeyForUid) {
        throw new Error('notificationShortLinkFactory(): a uid was provided but the factory has no ownershipKeyForUid configured.');
      }

      o = ownershipKeyForUid(uid);
    }

    const entry = createNotificationRedirectEntryData({ template: { ...template, o }, now });
    const accessor = notificationRedirectEntryCollection.documentAccessor();
    let result: Maybe<NotificationShortLink>;
    let attempt = 0;

    while (!result) {
      attempt += 1;
      const document = accessor.loadDocumentForId(notificationRedirectEntryId({ prefix: template.prefix, code: makeNotificationRedirectEntryCode(codeLength ?? undefined) }));

      try {
        await document.create(entry);
        result = { id: document.id, url: urlForId(document.id), entry, document };
      } catch (e) {
        // only retry when the random id was already taken
        const idWasTaken = attempt < maxCreateAttempts && (await document.exists());

        if (!idWasTaken) {
          throw e;
        }
      }
    }

    return result;
  }) as Building<NotificationShortLinkFactory>;

  factory.urlForId = urlForId;
  return factory as NotificationShortLinkFactory;
}

// MARK: Cleanup
/**
 * Input for {@link deleteExpiredNotificationRedirectEntries}.
 */
export interface DeleteExpiredNotificationRedirectEntriesInput {
  readonly firestoreContext: FirestoreContext;
  readonly notificationRedirectEntryCollection: NotificationRedirectEntryFirestoreCollection;
  /**
   * Entries that expired at or before this time are deleted. Defaults to now.
   */
  readonly now?: Maybe<Date>;
}

/**
 * Number of entries deleted per write batch by {@link deleteExpiredNotificationRedirectEntries}.
 */
export const DELETE_EXPIRED_NOTIFICATION_REDIRECT_ENTRIES_BATCH_SIZE = 400;

/**
 * Deletes every {@link NotificationRedirectEntry} that has expired. Called by `cleanupSentNotifications`.
 *
 * @param input - The firestore context, collection and current time.
 * @returns The number of entries deleted.
 */
export async function deleteExpiredNotificationRedirectEntries(input: DeleteExpiredNotificationRedirectEntriesInput): Promise<number> {
  const { firestoreContext, notificationRedirectEntryCollection } = input;
  const now = input.now ?? new Date();
  let deleted = 0;

  await iterateFirestoreDocumentSnapshotBatches({
    queryFactory: notificationRedirectEntryCollection,
    constraintsFactory: () => notificationRedirectEntriesExpiredQuery(now),
    limitPerCheckpoint: DELETE_EXPIRED_NOTIFICATION_REDIRECT_ENTRIES_BATCH_SIZE,
    batchSize: null,
    iterateSnapshotBatch: async (snapshots) => {
      const writeBatch = firestoreContext.batch();
      const writeBatchAccessor = notificationRedirectEntryCollection.documentAccessorForTransaction(writeBatch);
      await Promise.all(snapshots.map((x) => writeBatchAccessor.loadDocumentForId(x.id).accessor.delete()));
      await writeBatch.commit();
      deleted += snapshots.length;
    }
  });

  return deleted;
}
