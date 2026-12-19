import { assertFails, assertSucceeds, firestoreRulesTestBuilder } from '@dereekb/firebase/test';
import { doc, getDoc } from 'firebase/firestore';

/**
 * Inline rules that pin the rules-language behaviour the NoteTree rules in firestore.rules rely on:
 *
 * - `let` bindings inside a function, over `string.split()`, recover an owner's ids from a two-way flat tree id.
 * - `get()` of a missing document returns null rather than erroring, so a `!= null` guard denies cleanly.
 *
 * Kept under its own projectId so it never disturbs the demo rules.
 */
const PROBE_RULES = `
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isGuestbookTreeId(treeId) {
      let parts = treeId.split('_');
      let head = parts[0];
      return parts.size() == 2 && head == 'gb' && parts[1].size() > 0;
    }

    match /probesplit/{treeId} {
      allow get: if isGuestbookTreeId(treeId);
    }

    match /probemissing/{id} {
      allow get: if get(/databases/$(database)/documents/probenothing/$(id)) == null;
    }
  }
}
`;

const rulesTest = firestoreRulesTestBuilder({
  projectId: 'demo-api-firestore-rules-language-test',
  rules: PROBE_RULES
});

describe('firestore rules language', () => {
  rulesTest((f) => {
    describe('let and split()', () => {
      it('should allow a two-part id with the expected prefix', async () => {
        await assertSucceeds(getDoc(doc(f.unauthenticatedFirestore(), 'probesplit', 'gb_abc')));
      });

      it('should deny an id with extra segments', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'probesplit', 'sg_a_sgs_b')));
      });

      it('should deny an id with a single segment', async () => {
        await assertFails(getDoc(doc(f.unauthenticatedFirestore(), 'probesplit', 'gb')));
      });
    });

    describe('get() of a missing document', () => {
      it('should return null rather than erroring', async () => {
        await assertSucceeds(getDoc(doc(f.unauthenticatedFirestore(), 'probemissing', 'x')));
      });
    });
  });
});
