import { assertFails, assertSucceeds, describeNoteTreeFirestoreRulesTests, describeNotificationRedirectEntryFirestoreRulesTests, firestoreRulesTestBuilder, readFirestoreRulesFile } from '@dereekb/firebase/test';
import { collection, collectionGroup, doc, getDoc, getDocs, orderBy, query, setDoc, where } from 'firebase/firestore';

const OWNER_UID = 'rulestestowner';
const OTHER_UID = 'rulestestother';

const rulesTest = firestoreRulesTestBuilder({
  projectId: 'demo-api-firestore-rules-test',
  // resolve from this module, not process.cwd(): vitest sets root to the project directory.
  rules: readFirestoreRulesFile({ from: import.meta.url })
});

describe('firestore.rules', () => {
  rulesTest((f) => {
    describe('uec (UserExternalConnection)', () => {
      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'uec', OWNER_UID), { uid: OWNER_UID, e: {}, c: ['calcom'], uat: new Date() });
          await setDoc(doc(firestore, 'uec', OTHER_UID), { uid: OTHER_UID, e: {}, c: [], uat: new Date() });
        });
      });

      it('should allow the owner to read their own document', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), 'uec', OWNER_UID)));
      });

      it('should allow the owner to read when they have no document yet', async () => {
        // resourceIsOwnedByAuthUserId() would deny this: it requires resource != null, and a user who
        // has connected nothing has no document. The path-variable form is what makes this succeed.
        await assertSucceeds(getDoc(doc(f.firestoreForUser('rulestestneverconnected'), 'uec', 'rulestestneverconnected')));
      });

      it("should deny reading another user's document", async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'uec', OWNER_UID)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'uec', OWNER_UID)));
      });

      it('should deny listing/querying the collection', async () => {
        await assertFails(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'uec'), where('c', 'array-contains', 'calcom'))));
      });

      it('should deny the owner writing their own document', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'uec', OWNER_UID), { c: ['calcom'] }));
      });
    });

    describe('EditorTab', () => {
      const ADMIN_UID = 'rulestestsysadmin';
      const ADMIN_TOKEN = { a: 1 };

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'etu', OWNER_UID), { uid: OWNER_UID, p: [{ t: 'aaaaaa', n: 'Weekly menu', e: new Date() }], q: [], e: new Date() });
          await setDoc(doc(firestore, 'eta', 'ask'), { uid: OWNER_UID, a: [{ q: 'ask-1', t: 'aaaaaa', a: 'not saved yet' }], e: new Date() });
        });
      });

      describe('etu (EditorTabUser)', () => {
        it('should allow the owner to read their own document', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), 'etu', OWNER_UID)));
        });

        it('should allow the owner to read when no page is open and there is no document', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser('rulestestnopage'), 'etu', 'rulestestnopage')));
        });

        it('should deny another user, a sys admin and somebody signed out', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'etu', OWNER_UID)));
          await assertFails(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'etu', OWNER_UID)));
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'etu', OWNER_UID)));
        });

        it('should deny listing/querying the collection', async () => {
          await assertFails(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'etu'), where('uid', '==', OWNER_UID))));
          await assertFails(getDocs(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'etu')));
        });

        it('should deny writes, also by the owner', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'etu', OWNER_UID), { p: [] }));
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'etu', OWNER_UID), { p: [] }));
        });
      });

      // There is deliberately NO match block for /eta: it holds what somebody has not saved yet.
      describe('eta (EditorTabAsk)', () => {
        it('should deny every read, also by the owner and a sys admin', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'eta', 'ask')));
          await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'eta', 'ask')));
          await assertFails(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'eta', 'ask')));
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'eta', 'ask')));
          await assertFails(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'eta'), where('uid', '==', OWNER_UID))));
        });

        it('should deny writes, also by the owner', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'eta', 'ask'), { a: [] }));
        });
      });
    });

    describe('nu (NotificationUser)', () => {
      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'nu', OWNER_UID), { uid: OWNER_UID, x: [], b: [], bc: [], dc: { c: {} }, gc: { c: {} } });
        });
      });

      it('should allow the owner to read their own document', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), 'nu', OWNER_UID)));
      });

      it('should allow the owner to read when they have no document yet', async () => {
        // the settings page reads the NotificationUser before it is created, so a missing document must read as missing, not permission-denied
        await assertSucceeds(getDoc(doc(f.firestoreForUser('rulestestnonotificationuser'), 'nu', 'rulestestnonotificationuser')));
      });

      it("should deny reading another user's document", async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'nu', OWNER_UID)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'nu', OWNER_UID)));
      });

      it('should deny the owner writing their own document', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'nu', OWNER_UID), { gc: { c: {} } }));
      });

      it('should deny the owner creating their own document', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser('rulestestnonotificationuser'), 'nu', 'rulestestnonotificationuser'), { uid: 'rulestestnonotificationuser' }));
      });
    });

    describe('uecp (UserExternalConnectionPrivate)', () => {
      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'uecp', OWNER_UID), { uid: OWNER_UID, cr: 'encrypted', uat: new Date() });
        });
      });

      // There is deliberately NO match block for /uecp. Firestore rules do not cascade, so the root
      // catch-all denies every client. These assertions are what keeps that true.
      it('should deny the owner reading their own private document', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'uecp', OWNER_UID)));
      });

      it('should deny an unauthenticated read of the private document', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'uecp', OWNER_UID)));
      });

      it('should deny listing/querying the private collection', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'uecp')));
      });

      it('should deny the owner writing their own private document', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'uecp', OWNER_UID), { cr: 'tampered' }));
      });

      it('should deny an unauthenticated write of the private document', async () => {
        await assertFails(setDoc(doc(f.unauthenticatedFirestore(), 'uecp', OWNER_UID), { cr: 'tampered' }));
      });
    });

    describe('npd (NotificationPushDevice)', () => {
      const DEVICE_ID = 'a'.repeat(64);

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'npd', DEVICE_ID), { uid: OWNER_UID, k: 'f', tg: 'fid-secret', p: 'w', cat: new Date(), rat: new Date(), sc: 0, fc: 0 });
        });
      });

      // There is deliberately NO match block for /npd: the push target never reaches a client.
      it('should deny the owner reading their own push device', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'npd', DEVICE_ID)));
      });

      it('should deny an unauthenticated read of a push device', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'npd', DEVICE_ID)));
      });

      it('should deny listing/querying the push device collection', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'npd')));
      });

      it('should deny the owner writing their own push device', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'npd', DEVICE_ID), { tg: 'tampered' }));
      });

      it('should deny an unauthenticated write of a push device', async () => {
        await assertFails(setDoc(doc(f.unauthenticatedFirestore(), 'npd', DEVICE_ID), { tg: 'tampered' }));
      });
    });

    describe('uecd (UserExternalConnectionData)', () => {
      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'uecd', OWNER_UID), { uid: OWNER_UID, d: 'encrypted', uat: new Date() });
        });
      });

      // There is deliberately NO match block for /uecd either: the data is read and written only through
      // the userExternalConnection read:data / update:data callables and the token mint.
      it('should deny the owner reading their own connection data', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'uecd', OWNER_UID)));
      });

      it('should deny an unauthenticated read of the connection data', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'uecd', OWNER_UID)));
      });

      it('should deny listing/querying the connection data collection', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'uecd')));
      });

      it('should deny the owner writing their own connection data', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'uecd', OWNER_UID), { d: 'tampered' }));
      });

      it('should deny an unauthenticated write of the connection data', async () => {
        await assertFails(setDoc(doc(f.unauthenticatedFirestore(), 'uecd', OWNER_UID), { d: 'tampered' }));
      });
    });

    describe('cal (Calendar)', () => {
      const OWNER_CALENDAR = `pr_${OWNER_UID}`;

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'cal', OWNER_CALENDAR), { t: 'demo_profile', n: 'Profile Calendar', o: `pr/${OWNER_UID}`, e: [], r: [], s: true, cat: new Date().toISOString(), uat: new Date().toISOString() });
        });
      });

      it('should allow the owner to read their own calendar', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), 'cal', OWNER_CALENDAR)));
      });

      it('should allow a sys admin to read a calendar', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser('rulestestsysadmin', { a: 1 }), 'cal', OWNER_CALENDAR)));
      });

      it("should deny reading another user's calendar", async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'cal', OWNER_CALENDAR)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'cal', OWNER_CALENDAR)));
      });

      // unlike /fsp below, "list" is denied by omission, so even the owner-scoped query fails
      it('should deny listing, even when scoped to the ownership key of the caller', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'cal')));
        await assertFails(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'cal'), where('o', '==', `pr/${OWNER_UID}`))));
      });

      // a write that skipped the "s" flag would never be published, so writes stay server-only
      it('should deny the owner writing their own calendar', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'cal', OWNER_CALENDAR), { n: 'tampered' }));
      });
    });

    describe('fsp (FormSpace)', () => {
      const OWNER_FORM_SPACE = 'ownerformspace';
      const OTHER_FORM_SPACE = 'otherformspace';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'fsp', OWNER_FORM_SPACE), { t: 'demo_example', s: 0, ps: 0, u: OWNER_UID, o: `pr/${OWNER_UID}`, uc: 0, cat: new Date().toISOString(), uat: new Date().toISOString() });
          await setDoc(doc(firestore, 'fsp', OTHER_FORM_SPACE), { t: 'demo_example', s: 0, ps: 0, u: OTHER_UID, o: `pr/${OTHER_UID}`, uc: 0, cat: new Date().toISOString(), uat: new Date().toISOString() });
        });
      });

      it('should allow the owner to read their own FormSpace', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), 'fsp', OWNER_FORM_SPACE)));
      });

      it("should deny reading another user's FormSpace", async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'fsp', OWNER_FORM_SPACE)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'fsp', OWNER_FORM_SPACE)));
      });

      // "my outstanding forms" is the screen the model exists for, so list IS granted — but only when the
      // query is scoped by the same ownership predicate the get rule uses.
      it('should allow an owner-scoped list', async () => {
        await assertSucceeds(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'fsp'), where('o', '==', `pr/${OWNER_UID}`))));
      });

      it('should deny an unscoped list', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'fsp')));
      });

      it("should deny a list scoped to another user's ownership key", async () => {
        await assertFails(getDocs(query(collection(f.firestoreForUser(OTHER_UID), 'fsp'), where('o', '==', `pr/${OWNER_UID}`))));
      });

      // Every state transition carries invariants (the submit lock, the eat clear, the monotonic upload
      // counter) that a client write would bypass, so all writes stay server-only.
      it('should deny the owner writing their own FormSpace', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'fsp', OWNER_FORM_SPACE), { s: 1 }));
      });

      it('should deny an unauthenticated write', async () => {
        await assertFails(setDoc(doc(f.unauthenticatedFirestore(), 'fsp', OWNER_FORM_SPACE), { s: 1 }));
      });

      // A SHARED album: `o` names a Guestbook rather than a Profile, and having signed the guestbook is what
      // grants the read. `u` is deliberately a THIRD user, so nothing here can pass by way of the `u` field.
      describe('a guestbook-owned FormSpace', () => {
        const GUESTBOOK_ID = 'rulestestguestbook';
        const GUESTBOOK_FORM_SPACE = `gb_${GUESTBOOK_ID}`;
        const CREATOR_UID = 'rulestestcreator';

        beforeEach(async () => {
          await f.withSecurityRulesDisabled(async (firestore) => {
            await setDoc(doc(firestore, 'gb', GUESTBOOK_ID), { name: 'test', published: true, locked: false });
            // OWNER_UID has signed; OTHER_UID has not
            await setDoc(doc(firestore, 'gb', GUESTBOOK_ID, 'gbe', OWNER_UID), { message: 'hello', signed: 'owner', published: true, likes: 0 });
            await setDoc(doc(firestore, 'fsp', GUESTBOOK_FORM_SPACE), { t: 'demo_guestbook', s: 0, ps: 0, u: CREATOR_UID, o: `gb/${GUESTBOOK_ID}`, uc: 0, cat: new Date().toISOString(), uat: new Date().toISOString() });
          });
        });

        it('should allow a signer to read the album', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), 'fsp', GUESTBOOK_FORM_SPACE)));
        });

        it('should deny someone who has not signed the guestbook', async () => {
          // being signed in is not the gate — having an entry is
          await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), 'fsp', GUESTBOOK_FORM_SPACE)));
        });

        it('should deny an unauthenticated read', async () => {
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'fsp', GUESTBOOK_FORM_SPACE)));
        });

        // `list` is deliberately NOT widened: it is evaluated per candidate document, so the exists() would
        // be one billed read per result — and the album's id is derived, so the client always issues a get.
        it('should deny a signer listing by the guestbook ownership key', async () => {
          await assertFails(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'fsp'), where('o', '==', `gb/${GUESTBOOK_ID}`))));
        });

        it('should deny a signer writing the album', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'fsp', GUESTBOOK_FORM_SPACE), { s: 1 }));
        });

        // pins the anchored single-segment guard on `o`. Without it this `o` would build the path
        // `.../gb/x/gbe/<uid>/gbe/<uid>` — or, with a craftier value, resolve somewhere the caller does own.
        it('should deny reading a space whose ownership key is a multi-segment path', async () => {
          const CRAFTED_FORM_SPACE = 'craftedformspace';

          await f.withSecurityRulesDisabled(async (firestore) => {
            await setDoc(doc(firestore, 'fsp', CRAFTED_FORM_SPACE), { t: 'demo_guestbook', s: 0, ps: 0, u: CREATOR_UID, o: `gb/${GUESTBOOK_ID}/gbe/${OWNER_UID}`, uc: 0, cat: new Date().toISOString(), uat: new Date().toISOString() });
          });

          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'fsp', CRAFTED_FORM_SPACE)));
        });
      });
    });

    describe('sys (SystemState)', () => {
      const SYSTEM_STATE_TYPE = 'examplestate';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'sys', SYSTEM_STATE_TYPE), { data: { example: true } });
        });
      });

      // SystemState is read/written server-side through the callable model services, which gate it
      // on sys-admin. There is no match block, so direct client access is denied.
      it('should deny an authenticated read', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'sys', SYSTEM_STATE_TYPE)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'sys', SYSTEM_STATE_TYPE)));
      });

      it('should deny listing/querying the collection', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'sys')));
      });

      it('should deny an authenticated write', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'sys', SYSTEM_STATE_TYPE), { data: { example: false } }));
      });
    });

    describe('sysp (SystemStatePrivate)', () => {
      const SYSTEM_STATE_TYPE = 'zoho_access_token';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'sysp', SYSTEM_STATE_TYPE), { data: { tokens: [], lat: new Date() } });
        });
      });

      // There is deliberately NO match block for /sysp. It holds secrets encrypted at rest and has
      // no client story at all. These assertions are what keeps the default-deny true.
      it('should deny an authenticated read of the private document', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'sysp', SYSTEM_STATE_TYPE)));
      });

      it('should deny an unauthenticated read of the private document', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'sysp', SYSTEM_STATE_TYPE)));
      });

      it('should deny listing/querying the private collection', async () => {
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), 'sysp')));
      });

      it('should deny an authenticated write of the private document', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'sysp', SYSTEM_STATE_TYPE), { data: { tampered: true } }));
      });

      it('should deny an unauthenticated write of the private document', async () => {
        await assertFails(setDoc(doc(f.unauthenticatedFirestore(), 'sysp', SYSTEM_STATE_TYPE), { data: { tampered: true } }));
      });
    });

    /**
     * The `orp` / `orpv` / `orrt` grants exist so an admin who can EDIT a prompt through the model
     * API can read back what they wrote directly through a Firestore session. The in-process CLI
     * spec cannot prove them - under the test fixtures a session token is authenticated but
     * claimless - so this is the one place the sys-admin grant is exercised against the real engine.
     */
    describe('OpenRouter', () => {
      const ADMIN_UID = 'rulestestsysadmin';
      const ADMIN_TOKEN = { a: 1 };
      const PROMPT_KEY = 'rulestestprompt';
      const VERSION_ID = '000001';
      const RUN_TASK_KEY = 'rulestestrun';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'orp', PROMPT_KEY), { n: 'Rules Test Prompt', av: 1 });
          await setDoc(doc(firestore, 'orp', PROMPT_KEY, 'orpv', VERSION_ID), { v: 1, i: 'instructions' });
          await setDoc(doc(firestore, 'orrt', RUN_TASK_KEY), { s: 0, qat: new Date(), at: 0, pk: PROMPT_KEY, pv: 1, in: [] });
        });
      });

      describe('orp (OpenRouterPrompt)', () => {
        it('should allow a sys admin to read a prompt', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orp', PROMPT_KEY)));
        });

        it('should allow a sys admin to list the collection', async () => {
          await assertSucceeds(getDocs(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orp')));
        });

        it('should deny a non-admin read', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'orp', PROMPT_KEY)));
        });

        it('should deny an unauthenticated read', async () => {
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'orp', PROMPT_KEY)));
        });

        it('should deny a sys admin writing a prompt', async () => {
          // the grant is read-only: prompt writes go through the model API, never a client session
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orp', PROMPT_KEY), { n: 'tampered' }));
        });
      });

      describe('orpv (OpenRouterPromptVersion)', () => {
        it('should allow a sys admin to read a version through the nested path', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orp', PROMPT_KEY, 'orpv', VERSION_ID)));
        });

        it('should allow a sys admin to list the versions of a prompt', async () => {
          await assertSucceeds(getDocs(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orp', PROMPT_KEY, 'orpv')));
        });

        it('should allow a sys admin a collection group query over versions', async () => {
          // the nested match does not imply this; it is the separate `/{path=**}/orpv` block that
          // lets the model API address a version by its full key with no parent document in hand
          await assertSucceeds(getDocs(query(collectionGroup(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orpv'), where('v', '==', 1))));
        });

        it('should deny a non-admin read through the nested path', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'orp', PROMPT_KEY, 'orpv', VERSION_ID)));
        });

        it('should deny a non-admin collection group query over versions', async () => {
          await assertFails(getDocs(query(collectionGroup(f.firestoreForUser(OWNER_UID), 'orpv'), where('v', '==', 1))));
        });

        it('should deny an unauthenticated read', async () => {
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'orp', PROMPT_KEY, 'orpv', VERSION_ID)));
        });

        it('should deny a sys admin writing a version', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orp', PROMPT_KEY, 'orpv', VERSION_ID), { i: 'tampered' }));
        });
      });

      describe('orrt (OpenRouterRunTask)', () => {
        it('should allow a sys admin to read a run task', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orrt', RUN_TASK_KEY)));
        });

        it('should allow a sys admin to list the collection', async () => {
          await assertSucceeds(getDocs(query(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orrt'), where('s', '==', 0))));
        });

        it('should deny a non-admin read', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'orrt', RUN_TASK_KEY)));
        });

        it('should deny an unauthenticated read', async () => {
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'orrt', RUN_TASK_KEY)));
        });

        // READ ONLY, and not by omission: every write belongs to the sweep that claims, leases, and
        // transitions the task. A client write - even an admin's - would move a task out from under
        // the sweep executing it.
        it('should deny a sys admin writing a run task', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orrt', RUN_TASK_KEY), { s: 2 }));
        });

        it('should deny a sys admin creating a run task', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'orrt', 'rulestestcreated'), { s: 0, qat: new Date(), at: 0, pk: PROMPT_KEY, pv: 1, in: [] }));
        });

        it('should deny a non-admin write', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), 'orrt', RUN_TASK_KEY), { s: 2 }));
        });
      });

      it('should deny a token that carries the admin key with a non-1 value', async () => {
        // userClaimsIsSysAdmin() checks `a == 1`, not merely that the key is present
        await assertFails(getDoc(doc(f.firestoreForUser(ADMIN_UID, { a: 0 }), 'orrt', RUN_TASK_KEY)));
      });
    });

    describe('Notification', () => {
      const ADMIN_UID = 'rulestestsysadmin';
      const ADMIN_TOKEN = { a: 1 };
      const BOX_ID = 'rulestestbox';
      const NOTIFICATION_ID = 'rulestestnotification';
      const WEEK_ID = '202601';
      const DAY_ID = '2026-01-05';
      const PAGE_ID = '0';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'nb', BOX_ID), { m: 'pr/rulestestprofile', o: 'pr/rulestestprofile', r: [], w: 202601 });
          await setDoc(doc(firestore, 'nb', BOX_ID, 'nbn', NOTIFICATION_ID), { cat: new Date(), d: false, es: 0 });
          await setDoc(doc(firestore, 'nb', BOX_ID, 'nbnw', WEEK_ID), { w: 202601, n: [] });
          await setDoc(doc(firestore, 'nb', BOX_ID, 'nbnle', DAY_ID), { d: DAY_ID });
          await setDoc(doc(firestore, 'nb', BOX_ID, 'nbnle', DAY_ID, 'nbnlep', PAGE_ID), { i: [], c: 0 });
        });
      });

      describe('nbn (Notification)', () => {
        it('should allow a sys admin to read a notification', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbn', NOTIFICATION_ID)));
        });

        it("should allow a sys admin to list a box's notifications newest first", async () => {
          await assertSucceeds(getDocs(query(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbn'), orderBy('cat', 'desc'))));
        });

        it('should deny a non-admin read', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'nb', BOX_ID, 'nbn', NOTIFICATION_ID)));
        });

        it('should deny an unauthenticated read', async () => {
          await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'nb', BOX_ID, 'nbn', NOTIFICATION_ID)));
        });

        it('should deny a sys admin writing a notification', async () => {
          // the grant is read-only: notifications are created and sent by the server, never a client session
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbn', NOTIFICATION_ID), { d: true }));
        });
      });

      describe('nbnw (NotificationWeek)', () => {
        it('should allow a sys admin to read a notification week', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbnw', WEEK_ID)));
        });

        it("should allow a sys admin to list a box's notification weeks", async () => {
          await assertSucceeds(getDocs(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbnw')));
        });

        it('should deny a non-admin read', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'nb', BOX_ID, 'nbnw', WEEK_ID)));
        });

        it('should deny a sys admin writing a notification week', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbnw', WEEK_ID), { n: [] }));
        });
      });

      describe('nbnle (NotificationLoggedEventDay)', () => {
        it('should allow a sys admin to read a logged event day', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbnle', DAY_ID)));
        });

        it('should allow a sys admin to read a logged event day page', async () => {
          await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbnle', DAY_ID, 'nbnlep', PAGE_ID)));
        });

        it('should deny a non-admin read', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'nb', BOX_ID, 'nbnle', DAY_ID)));
        });

        it('should deny a non-admin page read', async () => {
          await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'nb', BOX_ID, 'nbnle', DAY_ID, 'nbnlep', PAGE_ID)));
        });

        it('should deny a sys admin writing a logged event day page', async () => {
          await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'nb', BOX_ID, 'nbnle', DAY_ID, 'nbnlep', PAGE_ID), { c: 1 }));
        });
      });
    });

    // the demo rule lets any signed-in user open an unowned entry, and has no admin clause
    describeNotificationRedirectEntryFirestoreRulesTests({ f });

    // the demo tree is owned by a guestbook, readable by the guestbook's creator, and grouped by the creator's profile key
    describeNoteTreeFirestoreRulesTests({
      f,
      readableOwnerKey: 'gb/rulestestntreader',
      unreadableOwnerKey: 'gb/rulestestntother',
      subjectKeyForOwner: (ownerKey) => `${ownerKey}/gbe/rulestestntentry`,
      seedAccessDocuments: async (firestore, { readerUid, otherUid }) => {
        await setDoc(doc(firestore, 'gb', 'rulestestntreader'), { cby: readerUid, published: false, locked: false, name: 'rules test reader guestbook' });
        await setDoc(doc(firestore, 'gb', 'rulestestntother'), { cby: otherUid, published: false, locked: false, name: 'rules test other guestbook' });
      },
      groupKeyForOwner: (ownerKey) => (ownerKey === 'gb/rulestestntreader' ? 'pr/rulestestntreader' : 'pr/rulestestntother'),
      rejectedNoteTreeIds: ['gb', 'pr_rulestestntreader', 'gb_rulestestntreader_gbe_x'],
      adminToken: { a: 1 }
    });

    /**
     * The DYNAMIC oracle for the CLI query catalog's `reachability` verdict.
     *
     * `scanFirestoreRules()` reports `collectionGroup: true` only for a collection carrying a
     * `/{path=**}/<collection>/{id}` block, and the query-manifest generator turns that into a
     * refusal a `COLLECTION_GROUP`-scope entry is answered with locally. That refusal is only
     * correct if a path-scoped `match` genuinely does NOT authorize a collection-group query — a
     * claim the static scanner asserts and only the real rules engine can settle.
     *
     * The `gb` / `gbe` pair is the whole matrix: both are listable on their own path, and only
     * `gbe` declares the collection-group block.
     */
    describe('ntb (NotificationTaskBot)', () => {
      const ADMIN_UID = 'rulestestsysadmin';
      const ADMIN_TOKEN = { a: 1 };
      const BOT_ID = 'pr_rulestestprofile';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          // owned by OWNER_UID: the owner manages opt-outs through the read:optOuts API and still can't read the bot directly
          await setDoc(doc(firestore, 'ntb', BOT_ID), { cat: new Date(), m: 'pr/rulestestprofile', o: `pr/${OWNER_UID}`, rc: 0, e: [] });
        });
      });

      it('should allow a sys admin to read a bot', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'ntb', BOT_ID)));
      });

      it('should allow a sys admin to list bots', async () => {
        await assertSucceeds(getDocs(collection(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'ntb')));
      });

      it("should deny a non-admin read, even by the bot's owner", async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), 'ntb', BOT_ID)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'ntb', BOT_ID)));
      });

      it('should deny a sys admin writing a bot', async () => {
        // the grant is read-only: bots are written by the server inside transactions
        await assertFails(setDoc(doc(f.firestoreForUser(ADMIN_UID, ADMIN_TOKEN), 'ntb', BOT_ID), { rc: 5 }));
      });
    });

    describe('collection group queries', () => {
      const GUESTBOOK_ID = 'rulestestguestbook';

      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, 'gb', GUESTBOOK_ID), { published: true });
          await setDoc(doc(firestore, 'gb', GUESTBOOK_ID, 'gbe', 'rulestestentry'), { published: true });
        });
      });

      it('should allow a path-scoped list of the root collection', async () => {
        await assertSucceeds(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'gb'), where('published', '==', true))));
      });

      it('should deny a collection group query over a collection with no {path=**} block', async () => {
        // `gb` is listable at `/gb/{guestbook}` and nowhere declares `/{path=**}/gb/{id}`. This is
        // the assertion the CLI's `unreachable` / `parent-only` verdicts rest on: a path-scoped
        // grant, however permissive, does not carry over to the collection group.
        await assertFails(getDocs(query(collectionGroup(f.firestoreForUser(OWNER_UID), 'gb'), where('published', '==', true))));
      });

      it('should allow a path-scoped list of the nested collection', async () => {
        await assertSucceeds(getDocs(query(collection(f.firestoreForUser(OWNER_UID), 'gb', GUESTBOOK_ID, 'gbe'), where('published', '==', true))));
      });

      it('should allow a collection group query over a collection that declares {path=**}', async () => {
        // the contrast case: `gbe` carries `match /{path=**}/gbe/{guestbookEntry}`, so the scanner
        // reports `collectionGroup: true` and the CLI runs the entry without a --parent
        await assertSucceeds(getDocs(query(collectionGroup(f.firestoreForUser(OWNER_UID), 'gbe'), where('published', '==', true))));
      });
    });
  });
});
