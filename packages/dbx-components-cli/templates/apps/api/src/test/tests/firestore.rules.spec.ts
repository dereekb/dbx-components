import { assertFails, assertSucceeds, firestoreRulesTestBuilder, readFirestoreRulesFile } from '@dereekb/firebase/test';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { exampleIdentity, profileIdentity, profilePrivateIdentity } from 'FIREBASE_COMPONENTS_NAME';

const OWNER_UID = 'rulestestowner';
const OTHER_UID = 'rulestestother';
const ADMIN_UID = 'rulestestadmin';

const rulesTest = firestoreRulesTestBuilder({
  projectId: 'API_APP_NAME-firestore-rules-test',
  rules: readFirestoreRulesFile({ from: import.meta.url })
});

describe('firestore.rules', () => {
  rulesTest((f) => {
    // The collection names come from the models, so a rule that matches a name no model uses fails here.
    describe.each([profileIdentity.collectionName, exampleIdentity.collectionName])('%s', (collectionName) => {
      beforeEach(async () => {
        await f.withSecurityRulesDisabled(async (firestore) => {
          await setDoc(doc(firestore, collectionName, OWNER_UID), { username: 'owner' });
        });
      });

      it('should allow the owner to read their own document', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(OWNER_UID), collectionName, OWNER_UID)));
      });

      it('should allow the owner to read when they have no document yet', async () => {
        await assertSucceeds(getDoc(doc(f.firestoreForUser(OTHER_UID), collectionName, OTHER_UID)));
      });

      it("should deny reading another user's document", async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OTHER_UID), collectionName, OWNER_UID)));
      });

      it('should deny an unauthenticated read', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), collectionName, OWNER_UID)));
      });

      it('should allow only an admin to list the collection', async () => {
        await assertSucceeds(getDocs(collection(f.firestoreForUser(ADMIN_UID, { a: 1 }), collectionName)));
        await assertFails(getDocs(collection(f.firestoreForUser(OWNER_UID), collectionName)));
        await assertFails(getDocs(collection(f.unauthenticatedFirestore(), collectionName)));
      });

      it('should deny the owner writing their own document', async () => {
        await assertFails(setDoc(doc(f.firestoreForUser(OWNER_UID), collectionName, OWNER_UID), { username: 'changed' }));
      });
    });

    describe('prp', () => {
      // There is deliberately no match block for /prp: only the server reads it.
      it('should deny the owner reading their own private document', async () => {
        await assertFails(getDoc(doc(f.firestoreForUser(OWNER_UID), profileIdentity.collectionName, OWNER_UID, profilePrivateIdentity.collectionName, '0')));
      });
    });
  });
});
