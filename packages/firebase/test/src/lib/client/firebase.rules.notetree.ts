import { type FirestoreModelKey, type NoteTreeId, noteTreeIdForOwner, type NoteTreeNoteTypeCode, type NoteTreePeriodCode, type NoteTreeSubjectKey, noteTreeSubjectKeyParts } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { assertFails, assertSucceeds, type TokenOptions } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, type Firestore, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { type FirestoreRulesTestFixture } from './firebase.rules';

/**
 * Default uid of the user who may read the readable tree in {@link describeNoteTreeFirestoreRulesTests}.
 */
export const DEFAULT_NOTE_TREE_RULES_TEST_READER_UID = 'rulestestntreader';

/**
 * Default uid of the other signed-in user in {@link describeNoteTreeFirestoreRulesTests}.
 */
export const DEFAULT_NOTE_TREE_RULES_TEST_OTHER_UID = 'rulestestntother';

/**
 * The uids {@link NoteTreeFirestoreRulesTestsConfig.seedAccessDocuments} seeds access for.
 */
export interface NoteTreeFirestoreRulesTestsSeedContext {
  readonly readerUid: string;
  readonly otherUid: string;
}

/**
 * Config for {@link describeNoteTreeFirestoreRulesTests}.
 */
export interface NoteTreeFirestoreRulesTestsConfig {
  /**
   * The rules test fixture from `firestoreRulesTestBuilder()`.
   */
  readonly f: FirestoreRulesTestFixture;
  /**
   * Owner key of a tree the reader may read.
   */
  readonly readableOwnerKey: FirestoreModelKey;
  /**
   * Owner key of a tree of the same owner type that the reader may not read.
   */
  readonly unreadableOwnerKey: FirestoreModelKey;
  /**
   * Returns a subject key inside the owner, used for the seeded period entry and note.
   */
  readonly subjectKeyForOwner: (ownerKey: FirestoreModelKey) => NoteTreeSubjectKey;
  /**
   * Defaults to {@link DEFAULT_NOTE_TREE_RULES_TEST_READER_UID}.
   */
  readonly readerUid?: Maybe<string>;
  /**
   * Defaults to {@link DEFAULT_NOTE_TREE_RULES_TEST_OTHER_UID}.
   */
  readonly otherUid?: Maybe<string>;
  /**
   * Token claims of the reader, when the app's rule reads them.
   */
  readonly readerToken?: Maybe<TokenOptions>;
  /**
   * Seeds the docs the app's rule reads to decide access (for example the owner model), with rules disabled.
   */
  readonly seedAccessDocuments?: Maybe<(firestore: Firestore, context: NoteTreeFirestoreRulesTestsSeedContext) => Promise<void>>;
  /**
   * Returns the `gk` seeded on each tree's period and note docs. When set, the collection-group cases run: the reader
   * lists `ntp` filtered on the readable owner's group key (allowed), on the unreadable owner's group key (denied), and with
   * no group key filter (denied).
   */
  readonly groupKeyForOwner?: Maybe<(ownerKey: FirestoreModelKey) => Maybe<FirestoreModelKey>>;
  /**
   * Tree ids the rule must deny even for the reader, such as a wrong owner type or an extra id segment.
   */
  readonly rejectedNoteTreeIds?: Maybe<NoteTreeId[]>;
  /**
   * Token claims of an admin. When set, the tests also check that an admin can get and list inside the unreadable tree.
   */
  readonly adminToken?: Maybe<TokenOptions>;
  /**
   * Period code of the seeded docs. Defaults to `'2026-01'`.
   */
  readonly periodCode?: Maybe<NoteTreePeriodCode>;
  /**
   * Note type of the seeded docs. Defaults to `'a'`.
   */
  readonly noteType?: Maybe<NoteTreeNoteTypeCode>;
}

/**
 * Registers a `describe('nt (NoteTree)')` block that checks an app's NoteTree firestore rules against the read pattern the
 * model is designed for: the tree is the access boundary, every query inside a readable tree passes without extra filters,
 * and the server is the only writer.
 *
 * | Case | Expected |
 * | --- | --- |
 * | Reader gets the root, a period and a note in the readable tree | ok |
 * | Reader gets a missing period doc in the readable tree | ok, reads as missing |
 * | Reader lists all `ntp` in the tree with no filter | ok |
 * | Reader queries `ntn where m == subject` (no other filters) | ok |
 * | Reader queries `ntn where p == period` | ok |
 * | Other user gets or lists in the readable tree | denied |
 * | Unauthenticated get or list | denied |
 * | Reader gets or lists in the unreadable tree | denied |
 * | Reader gets a period in each `rejectedNoteTreeIds` tree | denied |
 * | Reader and admin write (set, update, delete) the root, a period and a note | denied |
 * | Collection-group `ntp where gk == reader's gk` by the reader | ok (only when `groupKeyForOwner` is set) |
 * | Collection-group `ntp where gk == other's gk` by the reader | denied (only when `groupKeyForOwner` is set) |
 * | Collection-group `ntp` with no `gk` filter by the reader | denied (only when `groupKeyForOwner` is set) |
 * | Admin gets and lists in the unreadable tree | ok (only when `adminToken` is set) |
 *
 * The `beforeEach` seeds, with rules disabled, a root, one period doc and one note in both trees, a root and a period doc in
 * every rejected tree, and then runs `seedAccessDocuments`.
 *
 * Call it inside a `firestoreRulesTestBuilder()` suite.
 *
 * @param config - The fixture, owners, subjects, uids and optional cases.
 *
 * @example
 * ```ts
 * rulesTest((f) => {
 *   describeNoteTreeFirestoreRulesTests({
 *     f,
 *     readableOwnerKey: 'gb/readable',
 *     unreadableOwnerKey: 'gb/unreadable',
 *     subjectKeyForOwner: (ownerKey) => `${ownerKey}/gbe/entry`,
 *     seedAccessDocuments: async (firestore, { readerUid, otherUid }) => {
 *       await setDoc(doc(firestore, 'gb', 'readable'), { cby: readerUid });
 *       await setDoc(doc(firestore, 'gb', 'unreadable'), { cby: otherUid });
 *     },
 *     rejectedNoteTreeIds: ['gb_readable_extra']
 *   });
 * });
 * ```
 */
export function describeNoteTreeFirestoreRulesTests(config: NoteTreeFirestoreRulesTestsConfig): void {
  const { f, readableOwnerKey, unreadableOwnerKey, subjectKeyForOwner, readerToken, seedAccessDocuments, groupKeyForOwner, adminToken } = config;
  const readerUid = config.readerUid ?? DEFAULT_NOTE_TREE_RULES_TEST_READER_UID;
  const otherUid = config.otherUid ?? DEFAULT_NOTE_TREE_RULES_TEST_OTHER_UID;
  const rejectedNoteTreeIds = config.rejectedNoteTreeIds ?? [];
  const periodCode = config.periodCode ?? '2026-01';
  const noteType = config.noteType ?? 'a';

  const readableNoteTreeId = noteTreeIdForOwner(readableOwnerKey);
  const unreadableNoteTreeId = noteTreeIdForOwner(unreadableOwnerKey);
  const readableSubjectKey = subjectKeyForOwner(readableOwnerKey);
  const readableGroupKey = groupKeyForOwner?.(readableOwnerKey);
  const unreadableGroupKey = groupKeyForOwner?.(unreadableOwnerKey);

  const NOTE_ID = 'rulestestnote';
  const MISSING_PERIOD_CODE = '1999-01';
  const ADMIN_UID = 'rulestestntadmin';

  const readerFirestore = () => f.firestoreForUser(readerUid, readerToken);

  async function seedTree(firestore: Firestore, ownerKey: FirestoreModelKey, by: string) {
    const noteTreeId = noteTreeIdForOwner(ownerKey);
    const subjectKey = subjectKeyForOwner(ownerKey);
    const { prefix, id } = noteTreeSubjectKeyParts(subjectKey);
    const gk = groupKeyForOwner?.(ownerKey) ?? null;
    const now = new Date().toISOString();

    await setDoc(doc(firestore, 'nt', noteTreeId), { o: ownerKey, gk, cat: now });
    await setDoc(doc(firestore, 'nt', noteTreeId, 'ntp', periodCode), { o: ownerKey, gk, p: periodCode, k: [prefix], g: { [noteType]: `0:${id}` } });
    await setDoc(doc(firestore, 'nt', noteTreeId, 'ntn', NOTE_ID), { m: subjectKey, t: noteType, p: periodCode, o: ownerKey, gk, b: 'rules test note', cat: now, cby: by, uat: now, uby: by });
  }

  describe('nt (NoteTree)', () => {
    beforeEach(async () => {
      await f.withSecurityRulesDisabled(async (firestore) => {
        await seedTree(firestore, readableOwnerKey, readerUid);
        await seedTree(firestore, unreadableOwnerKey, otherUid);

        for (const noteTreeId of rejectedNoteTreeIds) {
          await setDoc(doc(firestore, 'nt', noteTreeId), { cat: new Date().toISOString() });
          await setDoc(doc(firestore, 'nt', noteTreeId, 'ntp', periodCode), { p: periodCode, k: [], g: {} });
        }

        await seedAccessDocuments?.(firestore, { readerUid, otherUid });
      });
    });

    // MARK: Reader, readable tree
    it('should allow the reader to get the root, a period and a note in the readable tree', async () => {
      const firestore = readerFirestore();
      await assertSucceeds(getDoc(doc(firestore, 'nt', readableNoteTreeId)));
      await assertSucceeds(getDoc(doc(firestore, 'nt', readableNoteTreeId, 'ntp', periodCode)));
      await assertSucceeds(getDoc(doc(firestore, 'nt', readableNoteTreeId, 'ntn', NOTE_ID)));
    });

    it('should allow the reader to get a missing period doc in the readable tree, which reads as missing', async () => {
      const snapshot = await assertSucceeds(getDoc(doc(readerFirestore(), 'nt', readableNoteTreeId, 'ntp', MISSING_PERIOD_CODE)));
      expect(snapshot.exists()).toBe(false);
    });

    it('should allow the reader to list every period in the readable tree with no filter', async () => {
      const snapshot = await assertSucceeds(getDocs(collection(readerFirestore(), 'nt', readableNoteTreeId, 'ntp')));
      expect(snapshot.size).toBe(1);
    });

    it("should allow the reader to query the readable tree's notes by subject with no other filter", async () => {
      const snapshot = await assertSucceeds(getDocs(query(collection(readerFirestore(), 'nt', readableNoteTreeId, 'ntn'), where('m', '==', readableSubjectKey))));
      expect(snapshot.size).toBe(1);
    });

    it("should allow the reader to query the readable tree's notes by period", async () => {
      const snapshot = await assertSucceeds(getDocs(query(collection(readerFirestore(), 'nt', readableNoteTreeId, 'ntn'), where('p', '==', periodCode))));
      expect(snapshot.size).toBe(1);
    });

    // MARK: Other users
    it('should deny another user getting or listing in the readable tree', async () => {
      const firestore = f.firestoreForUser(otherUid);
      await assertFails(getDoc(doc(firestore, 'nt', readableNoteTreeId)));
      await assertFails(getDoc(doc(firestore, 'nt', readableNoteTreeId, 'ntp', periodCode)));
      await assertFails(getDoc(doc(firestore, 'nt', readableNoteTreeId, 'ntn', NOTE_ID)));
      await assertFails(getDocs(collection(firestore, 'nt', readableNoteTreeId, 'ntp')));
      await assertFails(getDocs(collection(firestore, 'nt', readableNoteTreeId, 'ntn')));
    });

    it('should deny an unauthenticated get or list', async () => {
      const firestore = f.unauthenticatedFirestore();
      await assertFails(getDoc(doc(firestore, 'nt', readableNoteTreeId)));
      await assertFails(getDoc(doc(firestore, 'nt', readableNoteTreeId, 'ntp', periodCode)));
      await assertFails(getDoc(doc(firestore, 'nt', readableNoteTreeId, 'ntn', NOTE_ID)));
      await assertFails(getDocs(collection(firestore, 'nt', readableNoteTreeId, 'ntp')));
      await assertFails(getDocs(collection(firestore, 'nt', readableNoteTreeId, 'ntn')));
    });

    it('should deny the reader getting or listing in the unreadable tree', async () => {
      const firestore = readerFirestore();
      await assertFails(getDoc(doc(firestore, 'nt', unreadableNoteTreeId)));
      await assertFails(getDoc(doc(firestore, 'nt', unreadableNoteTreeId, 'ntp', periodCode)));
      await assertFails(getDoc(doc(firestore, 'nt', unreadableNoteTreeId, 'ntn', NOTE_ID)));
      await assertFails(getDocs(collection(firestore, 'nt', unreadableNoteTreeId, 'ntp')));
      await assertFails(getDocs(collection(firestore, 'nt', unreadableNoteTreeId, 'ntn')));
    });

    if (rejectedNoteTreeIds.length > 0) {
      it('should deny the reader getting a period in each rejected tree id', async () => {
        const firestore = readerFirestore();

        for (const noteTreeId of rejectedNoteTreeIds) {
          await assertFails(getDoc(doc(firestore, 'nt', noteTreeId, 'ntp', periodCode)));
        }
      });
    }

    // MARK: Writes
    async function assertAllWritesFail(firestore: Firestore) {
      const rootRef = doc(firestore, 'nt', readableNoteTreeId);
      const periodRef = doc(firestore, 'nt', readableNoteTreeId, 'ntp', periodCode);
      const noteRef = doc(firestore, 'nt', readableNoteTreeId, 'ntn', NOTE_ID);
      const newNoteRef = doc(firestore, 'nt', readableNoteTreeId, 'ntn', 'rulestestnewnote');

      await assertFails(setDoc(rootRef, { o: readableOwnerKey, cat: new Date().toISOString() }));
      await assertFails(updateDoc(rootRef, { gk: 'pr/x' }));
      await assertFails(deleteDoc(rootRef));
      await assertFails(setDoc(periodRef, { o: readableOwnerKey, p: periodCode, k: [], g: {} }));
      await assertFails(updateDoc(periodRef, { g: {} }));
      await assertFails(deleteDoc(periodRef));
      await assertFails(setDoc(newNoteRef, { m: readableSubjectKey, t: noteType, p: periodCode, o: readableOwnerKey, b: 'x' }));
      await assertFails(updateDoc(noteRef, { b: 'x' }));
      await assertFails(deleteDoc(noteRef));
    }

    it('should deny the reader every write to the root, a period and a note', async () => {
      await assertAllWritesFail(readerFirestore());
    });

    if (adminToken) {
      it('should deny an admin every write to the root, a period and a note', async () => {
        await assertAllWritesFail(f.firestoreForUser(ADMIN_UID, adminToken));
      });
    }

    // MARK: Collection group
    if (groupKeyForOwner) {
      it("should allow the reader to list periods across trees filtered on the reader's group key", async () => {
        const snapshot = await assertSucceeds(getDocs(query(collectionGroup(readerFirestore(), 'ntp'), where('gk', '==', readableGroupKey))));
        expect(snapshot.size).toBeGreaterThanOrEqual(1);
      });

      if (unreadableGroupKey != null && unreadableGroupKey !== readableGroupKey) {
        it("should deny the reader listing periods filtered on another owner's group key", async () => {
          await assertFails(getDocs(query(collectionGroup(readerFirestore(), 'ntp'), where('gk', '==', unreadableGroupKey))));
        });
      }

      it('should deny the reader listing periods across trees with no group key filter', async () => {
        await assertFails(getDocs(collectionGroup(readerFirestore(), 'ntp')));
      });
    }

    // MARK: Admin
    if (adminToken) {
      it('should allow an admin to get and list in the unreadable tree', async () => {
        const firestore = f.firestoreForUser(ADMIN_UID, adminToken);
        await assertSucceeds(getDoc(doc(firestore, 'nt', unreadableNoteTreeId)));
        await assertSucceeds(getDoc(doc(firestore, 'nt', unreadableNoteTreeId, 'ntp', periodCode)));
        await assertSucceeds(getDoc(doc(firestore, 'nt', unreadableNoteTreeId, 'ntn', NOTE_ID)));
        await assertSucceeds(getDocs(collection(firestore, 'nt', unreadableNoteTreeId, 'ntp')));
        await assertSucceeds(getDocs(collection(firestore, 'nt', unreadableNoteTreeId, 'ntn')));
      });
    }
  });
}
