---
name: dbx-firestore-rules
description: "How to write `firestore.rules` for models built on `@dereekb/firebase`: which name a `match` uses, `get` against `list`, subcollections, collection group queries with `{path=**}`, owner, admin and published conditions with their helper functions, models only the server reads, and testing the rules with `firestoreRulesTestBuilder`."
search: [firestore rules, security rules, permission denied, allow read, allow list, collection group rule, owner can read, server only, rules test]
---

# Firestore security rules

The rules are in `firestore.rules` at the root of the workspace. They decide what a **client** may read directly. The API
uses the Admin SDK and skips them: there the `roleMapForModel` of the model's service decides. So a model has its access
written down twice, and the two have to agree.

Read the app's file first. It shows which helper functions exist and how similar models are protected.

## How the rules see a model

- **Match the stored collection name.** That is the last argument of `firestoreModelIdentity`. For
  `firestoreModelIdentity('thing', 'th')` the documents are at `/th/{id}`, and the rule is `match /th/{thing}`.
- **No match block means no access.** Firestore denies what no rule allows. For a model only the server reads, write a
  comment instead of a block.
- **Do not allow writes.** Clients change data through the API, which validates it. Leaving `write` out denies it.
- **Every matching `allow` counts.** Access is granted when one of them is true. `allow list: if false` takes nothing
  away from an `allow read` beside it.
- **`read` is `get` plus `list`.** `get` loads one document, `list` covers every query. Grant them separately when an
  owner may open a document but not search the collection.
- **A rule is not a filter.** A query passes only when its own constraints prove that every result is allowed. With
  `allow list: if resourceIsOwnedByAuthOwnershipKey()`, the query needs `where('o', '==', 'pr/' + uid)`.
- **Rules do not cascade.** A rule on `/th/{thing}` says nothing about `/th/{thing}/ti/{thingItem}`.

## Root collection and subcollection

```
match /th/{thing} {
  allow get: if userClaimsIsSysAdmin() || resourceIsOwnedByAuthOwnershipKey();
  allow list: if userClaimsIsSysAdmin();

  match /ti/{thingItem} {
    allow read: if userClaimsIsSysAdmin();
  }
}
```

A single-item subcollection uses the same nested block. That it holds one document is up to the app, not the rules.

## Collection group query

A query over all parents (`collectionGroup`) is not covered by the nested block. It needs its own rule with a
`{path=**}` match, and the rule must allow `list` (or `read`). With `get` alone, every such query is denied.

```
match /{path=**}/ti/{thingItem} {
  allow list: if userClaimsIsSysAdmin();
}
```

**A loose condition here opens the data.** This rule also applies to an ordinary query of one parent's `ti` collection
and to a direct read of one document. Because every matching `allow` counts, it adds to what the nested block grants.
Make its condition at least as strict as the nested one, and grant only what the group query needs.

`{path=**}` in front of a collection name needs `rules_version = '2';` on the first line of the file.

## Common conditions

| Who may read | Condition |
|---|---|
| System admins | `userClaimsIsSysAdmin()` |
| The user whose uid is the document id | `request.auth != null && request.auth.uid == thing` |
| The owner in the `o` field | `resourceIsOwnedByAuthOwnershipKey()` |
| Everyone, once published | `resourceIsPublished()` |
| Nobody but the server | no block, with a comment that says why |

A new app has only `userClaimsIsSysAdmin()`. Add the others to the utilities at the top of the file when you need them:

```
function userClaimsIsSysAdmin() {
  return request.auth.token.keys().hasAll(["a"]) && request.auth.token.a == 1;
}

// `o` holds the owner's model key, for a profile "pr/<uid>"
function resourceIsOwnedByAuthOwnershipKey() {
  return resource != null && resource.data != null && resource.data.o != null && request.auth != null
    && resource.data.o == 'pr/' + request.auth.uid;
}

// compares the document id, not a `uid` field
function resourceIsOwnedByAuthUserId() {
  return resource != null && request.auth != null && resource.id == request.auth.uid;
}

function resourceIsPublished() {
  return resource != null && resource.data != null && resource.data.keys().hasAll(["published"])
    && resource.data.published == true;
}
```

The claim `a` and the prefix `pr` are the defaults of a new app. Check both against the app's claims file and its
profile identity.

**Compare the path variable when the document may not exist yet.** `resource` is `null` for a missing document, so
`resourceIsOwnedByAuthUserId()` answers "permission denied" to a user who has no document. With
`request.auth.uid == thing` the same read returns an empty result, which a store can handle.

## Steps for a new model

1. Take the collection name from the model's identity.
2. Put a root model at the top level, a subcollection inside its parent's block.
3. Choose the conditions from the table. Compare them with `roleMapForModel` in the app's `service.ts`.
4. Does the model have a `…CollectionGroup`? Then add the `{path=**}` rule.
5. If only the server reads the model, set `serverOnly: true` in its `firebaseModelServiceFactory` too. Without it the
   API still answers for the model.
6. Check it with the tools of the `@dereekb/dbx-components-mcp` server:
   - `dbx_firestore_rules_scan collection="th"` shows if a client can `get` and `list` the model.
   - `dbx_model_server_only_validate_app componentDir="components/my-firebase"` finds a model that the rules close and
     the API still serves.
7. Write a test.

## Test the rules

`@dereekb/firebase/test` runs the file against the Firestore emulator:

```typescript
import { assertFails, assertSucceeds, firestoreRulesTestBuilder, readFirestoreRulesFile } from '@dereekb/firebase/test';
import { collectionGroup, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';

const rulesTest = firestoreRulesTestBuilder({
  projectId: 'my-api-firestore-rules-test',
  rules: readFirestoreRulesFile({ from: import.meta.url })
});

describe('firestore.rules', () => {
  rulesTest((f) => {
    beforeEach(async () => {
      await f.withSecurityRulesDisabled(async (firestore) => {
        await setDoc(doc(firestore, 'th', 'a'), { o: 'pr/owner' });
      });
    });

    it('should let only the owner open the document', async () => {
      await assertSucceeds(getDoc(doc(f.firestoreForUser('owner'), 'th', 'a')));
      await assertFails(getDoc(doc(f.firestoreForUser('other'), 'th', 'a')));
    });

    it('should let only an admin query all items', async () => {
      await assertSucceeds(getDocs(collectionGroup(f.firestoreForUser('admin', { a: 1 }), 'ti')));
      await assertFails(getDocs(collectionGroup(f.firestoreForUser('other'), 'ti')));
    });
  });
});
```

Test what must be denied, not only what must work: another user, a signed-out client (`f.unauthenticatedFirestore()`),
and a query without the owner filter.
