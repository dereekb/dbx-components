import { type Maybe } from '@dereekb/util';
import { assertFails, assertSucceeds, type TokenOptions } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { type FirestoreRulesTestFixture } from './firebase.rules';

/**
 * Default uid of the entry owner in {@link describeNotificationRedirectEntryFirestoreRulesTests}.
 */
export const DEFAULT_NOTIFICATION_REDIRECT_ENTRY_RULES_TEST_OWNER_UID = 'rulestestnreowner';

/**
 * Default uid of the other signed-in user in {@link describeNotificationRedirectEntryFirestoreRulesTests}.
 */
export const DEFAULT_NOTIFICATION_REDIRECT_ENTRY_RULES_TEST_OTHER_UID = 'rulestestnreother';

/**
 * Config for {@link describeNotificationRedirectEntryFirestoreRulesTests}.
 */
export interface NotificationRedirectEntryFirestoreRulesTestsConfig {
  /**
   * The rules test fixture from `firestoreRulesTestBuilder()`.
   */
  readonly f: FirestoreRulesTestFixture;
  /**
   * Uid of the entry owner. Defaults to {@link DEFAULT_NOTIFICATION_REDIRECT_ENTRY_RULES_TEST_OWNER_UID}.
   */
  readonly ownerUid?: Maybe<string>;
  /**
   * Uid of another signed-in user. Defaults to {@link DEFAULT_NOTIFICATION_REDIRECT_ENTRY_RULES_TEST_OTHER_UID}.
   */
  readonly otherUid?: Maybe<string>;
  /**
   * Maps a uid to the ownership key stored on the entry's `o`, the same mapping the app's short link factory uses. Defaults to
   * `uid => 'pr/<uid>'`.
   */
  readonly ownershipKeyForUid?: Maybe<(uid: string) => string>;
  /**
   * Whether any signed-in user may read an entry with no owner. Defaults to true, the documented rule.
   */
  readonly unownedEntriesReadableBySignedInUsers?: Maybe<boolean>;
  /**
   * Token claims of an admin. When set, the tests also check that an admin can read owned and unowned entries.
   */
  readonly adminToken?: Maybe<TokenOptions>;
}

/**
 * Registers a `describe('nre (NotificationRedirectEntry)')` block that checks an app's `nre` firestore rule against what the short link page
 * (`DbxFirebaseNotificationRedirectComponent` in `@dereekb/dbx-firebase`) needs:.
 *
 * | Case | Expected |
 * | --- | --- |
 * | Owner reads their entry | ok |
 * | Other user reads it | denied |
 * | Unauthenticated read of the owned entry | denied |
 * | Signed-in read of a missing id | ok, reads as missing |
 * | Unauthenticated read of a missing id | denied |
 * | Unowned entry read by another signed-in user | ok, or denied when `unownedEntriesReadableBySignedInUsers` is false |
 * | Owner-scoped list | denied |
 * | Owner writes | denied |
 * | Admin reads owned and unowned entries | ok (only when `adminToken` is set) |
 *
 * It replaces a manual check against the Firestore emulator REST API with unsigned tokens (owner 200, other user 403, no auth 403,
 * missing id + signed in 404, missing id + no auth 403).
 *
 * Call it inside a `firestoreRulesTestBuilder()` suite.
 *
 * @param config - The fixture, uids, ownership key mapping and expectations.
 *
 * @example
 * ```ts
 * rulesTest((f) => {
 *   describeNotificationRedirectEntryFirestoreRulesTests({ f });
 *
 *   // an app that limits unowned entries to admins
 *   describeNotificationRedirectEntryFirestoreRulesTests({ f, unownedEntriesReadableBySignedInUsers: false, adminToken: { a: 1 } });
 * });
 * ```
 */
export function describeNotificationRedirectEntryFirestoreRulesTests(config: NotificationRedirectEntryFirestoreRulesTestsConfig): void {
  const { f, adminToken } = config;
  const ownerUid = config.ownerUid ?? DEFAULT_NOTIFICATION_REDIRECT_ENTRY_RULES_TEST_OWNER_UID;
  const otherUid = config.otherUid ?? DEFAULT_NOTIFICATION_REDIRECT_ENTRY_RULES_TEST_OTHER_UID;
  const ownershipKeyForUid = config.ownershipKeyForUid ?? ((uid: string) => `pr/${uid}`);
  const unownedEntriesReadableBySignedInUsers = config.unownedEntriesReadableBySignedInUsers ?? true;
  const ownerKey = ownershipKeyForUid(ownerUid);

  const OWNED_ENTRY_ID = 'j-ownedEnt';
  const UNOWNED_ENTRY_ID = 'g-unownedE';
  const MISSING_ENTRY_ID = 'j-missingE';
  const ADMIN_UID = 'rulestestnreadmin';

  describe('nre (NotificationRedirectEntry)', () => {
    beforeEach(async () => {
      await f.withSecurityRulesDisabled(async (firestore) => {
        const cat = new Date().toISOString();
        const xat = new Date(Date.now() + 60_000).toISOString();
        await setDoc(doc(firestore, 'nre', OWNED_ENTRY_ID), { cat, xat, o: ownerKey, m: 'gb/rulestestguestbook' });
        await setDoc(doc(firestore, 'nre', UNOWNED_ENTRY_ID), { cat, xat });
      });
    });

    it('should allow the owner to read their entry', async () => {
      await assertSucceeds(getDoc(doc(f.firestoreForUser(ownerUid), 'nre', OWNED_ENTRY_ID)));
    });

    it("should deny another user reading the owner's entry", async () => {
      await assertFails(getDoc(doc(f.firestoreForUser(otherUid), 'nre', OWNED_ENTRY_ID)));
    });

    it("should deny an unauthenticated read of the owner's entry", async () => {
      await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'nre', OWNED_ENTRY_ID)));
    });

    it('should allow a signed-in user to read a missing entry, which reads as missing', async () => {
      const snapshot = await assertSucceeds(getDoc(doc(f.firestoreForUser(otherUid), 'nre', MISSING_ENTRY_ID)));
      expect(snapshot.exists()).toBe(false);
    });

    it('should deny an unauthenticated read of a missing entry', async () => {
      await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'nre', MISSING_ENTRY_ID)));
    });

    if (unownedEntriesReadableBySignedInUsers) {
      it('should allow any signed-in user to read an entry with no owner', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(otherUid), 'nre', UNOWNED_ENTRY_ID)));
      });
    } else {
      it('should deny a signed-in user who is not an admin reading an entry with no owner', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(otherUid), 'nre', UNOWNED_ENTRY_ID)));
      });
    }

    it('should deny an unauthenticated read of an entry with no owner', async () => {
      await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'nre', UNOWNED_ENTRY_ID)));
    });

    it('should deny listing entries, even your own', async () => {
      await assertFails(getDocs(query(collection(f.firestoreForUser(ownerUid), 'nre'), where('o', '==', ownerKey))));
    });

    it('should deny the owner writing their entry', async () => {
      await assertFails(setDoc(doc(f.firestoreForUser(ownerUid), 'nre', OWNED_ENTRY_ID), { cat: new Date().toISOString(), xat: new Date().toISOString(), o: ownerKey }));
    });

    if (adminToken) {
      it('should allow an admin to read owned and unowned entries', async () => {
        const firestore = f.firestoreForUser(ADMIN_UID, adminToken);
        await assertSucceeds(getDoc(doc(firestore, 'nre', OWNED_ENTRY_ID)));
        await assertSucceeds(getDoc(doc(firestore, 'nre', UNOWNED_ENTRY_ID)));
      });
    }
  });
}
