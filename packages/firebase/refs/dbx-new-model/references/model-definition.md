---
description: "Patterns for defining a Firestore model with `@dereekb/firebase`: the field factories and their options, choosing a factory for a list (`firestoreObjectArray`, `firestoreEncodedArray`, `firestoreDencoderArray`, `firestoreUniqueArray`), subcollections with a collection group, a single document under a parent, models owned by a user, and role patterns for `roleMapForModel`."
search: [field factory, array field, encoded array, object array, embedded objects, subcollection, collection group, single item, user owned, UserRelated, role map, permissions]
---

# Model patterns

`firebase-steps` has the plain root model. This doc has the variations. The samples continue its `Thing`.

## Field factories

Each stored field gets a factory in the converter. It says how the value is stored, and what is read when it is missing.

| Factory | Stores | Options often used |
|---|---|---|
| `firestoreString()` | text, `''` when missing | `{ default: 'x' }`, `{ defaultBeforeSave: null }` |
| `firestoreNumber({ default: 0 })` | number | `default` is required |
| `firestoreBoolean({ default: false })` | true or false | `default` is required |
| `firestoreDate()` | date, as an ISO 8601 string | `{ saveDefaultAsNow: true }` |
| `firestoreEnum({ default: 'open' })` | string or number enum | `default` is required |
| `firestoreUID()` | the uid of a user | |
| `firestoreModelKeyString` | the key of another document | a constant, not a function |
| `firestoreSubObject({ objectField })` | one nested object | `objectField: { fields: { … } }` |
| `firestorePassThroughField()` | the value as it is | no conversion and no default |

Most have an `optional…` version, such as `optionalFirestoreString()` and `optionalFirestoreDate()`. Use it for a field
that may be missing, typed `Maybe<T>`. There are about 70 factories. Find one with
`dbx_model_snapshot_field_search query="array"`, or by its type with
`dbx_model_snapshot_field_lookup topic="firestoreObjectArray"`.

## Choosing a field factory for an array

The question is what one element is, and what has to be stored of it.

| One element is | Use | Stored as |
|---|---|---|
| an object with fields of its own | `firestoreObjectArray` | an array of objects |
| an object that fits in one short string or number | `firestoreEncodedArray` | an array of strings or numbers |
| one value of a fixed set, such as a role or a flag | `firestoreDencoderArray` | an array of short codes |
| a plain value that may appear once | `firestoreUniqueArray`, `firestoreUniqueStringArray` | an array of the values |
| an enum value that may appear once | `firestoreEnumArray` | an array of the values |

```typescript
// model/thing/thing.arrays.ts
import { firestoreDencoderArray, firestoreEncodedArray, firestoreObjectArray, firestoreString, firestoreUniqueArray, firestoreNumber, snapshotConverterFunctions } from '@dereekb/firebase';
import { primativeKeyDencoder } from '@dereekb/util';

export interface ThingPart {
  /** name */
  n: string;
  /** count */
  c: number;
}

export interface ThingSize {
  readonly width: number;
  readonly height: number;
}

export type ThingFlag = 'fragile' | 'heavy';

export interface ThingLists {
  parts: ThingPart[];
  sizes: ThingSize[];
  flags: ThingFlag[];
  labels: string[];
}

export const thingListsConverter = snapshotConverterFunctions<ThingLists>({
  fields: {
    // [{ n: 'leg', c: 4 }]
    parts: firestoreObjectArray<ThingPart>({
      objectField: { fields: { n: firestoreString(), c: firestoreNumber({ default: 0 }) } }
    }),
    // ['40x60']
    sizes: firestoreEncodedArray<ThingSize, string>({
      convert: {
        fromData: (x) => {
          const [width, height] = x.split('x').map(Number);
          return { width, height };
        },
        toData: (x) => `${x.width}x${x.height}`
      }
    }),
    // ['f']
    flags: firestoreDencoderArray({
      dencoder: primativeKeyDencoder<ThingFlag, 'f' | 'h'>({ values: { f: 'fragile', h: 'heavy' } })
    }),
    // ['new', 'sale']
    labels: firestoreUniqueArray<string>({ filterUnique: true })
  }
});
```

- **`firestoreObjectArray` is the default for objects.** It is readable in the console, and a field can be added later.
  It takes `objectField` with the element's own `fields`, and also `sortWith`, `filterUnique` and `filter`.
- **Encode only when size or a query asks for it.** `array-contains` compares whole elements. On an encoded array it
  works with the encoded value, on an array of objects only with the complete object. The price is that the format is
  fixed: every stored string has to be readable for as long as the data exists.
- **Do not let an array grow without a limit.** A document holds at most 1 MiB, and every change writes all of it. Use a
  subcollection for elements that keep coming, or that are read or changed one at a time.

For a value looked up by a key, use a map: `firestoreMap`, `firestoreObjectMap` or `firestoreEncodedObjectMap`.

## Subcollection

A child differs from a root model in five ways: its identity names the parent, its document class is
`AbstractFirestoreDocumentWithParent`, its collection needs the parent, it has a collection group for queries over all
parents, and the parent's group interface lists both.

```typescript
// model/thing/thing.item.ts
import { AbstractFirestoreDocumentWithParent, type CollectionGroup, type CollectionReference, type FirestoreCollectionGroup, type FirestoreCollectionWithParent, type FirestoreContext, firestoreModelIdentity, firestoreString, snapshotConverterFunctions } from '@dereekb/firebase';
import { type GrantedReadRole, type GrantedUpdateRole } from '@dereekb/model';
import { type Thing, type ThingDocument, thingIdentity } from './thing';

export const thingItemIdentity = firestoreModelIdentity(thingIdentity, 'thingItem', 'thi');

/**
 * An item of a {@link Thing}.
 *
 * @dbxModel
 * @dbxModelRead admin-only
 */
export interface ThingItem {
  /**
   * @dbxModelVariable message
   */
  m: string;
}

export type ThingItemRoles = GrantedReadRole | GrantedUpdateRole;

export class ThingItemDocument extends AbstractFirestoreDocumentWithParent<Thing, ThingItem, ThingItemDocument, typeof thingItemIdentity> {
  get modelIdentity() {
    return thingItemIdentity;
  }
}

export const thingItemConverter = snapshotConverterFunctions<ThingItem>({
  fields: { m: firestoreString() }
});

export function thingItemCollectionReferenceFactory(context: FirestoreContext): (thing: ThingDocument) => CollectionReference<ThingItem> {
  return (thing) => context.subcollection(thing.documentRef, thingItemIdentity.collectionName);
}

export type ThingItemFirestoreCollection = FirestoreCollectionWithParent<ThingItem, Thing, ThingItemDocument, ThingDocument>;
export type ThingItemFirestoreCollectionFactory = (parent: ThingDocument) => ThingItemFirestoreCollection;

export function thingItemFirestoreCollectionFactory(firestoreContext: FirestoreContext): ThingItemFirestoreCollectionFactory {
  const factory = thingItemCollectionReferenceFactory(firestoreContext);

  return (parent) =>
    firestoreContext.firestoreCollectionWithParent({
      modelIdentity: thingItemIdentity,
      converter: thingItemConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new ThingItemDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
}

export function thingItemCollectionGroupReference(context: FirestoreContext): CollectionGroup<ThingItem> {
  return context.collectionGroup(thingItemIdentity.collectionName);
}

export type ThingItemFirestoreCollectionGroup = FirestoreCollectionGroup<ThingItem, ThingItemDocument>;

export function thingItemFirestoreCollectionGroup(firestoreContext: FirestoreContext): ThingItemFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: thingItemIdentity,
    converter: thingItemConverter,
    queryLike: thingItemCollectionGroupReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new ThingItemDocument(accessor, documentAccessor),
    firestoreContext
  });
}
```

An item is stored at `/th/{id}/thi/{id}`. Then:

- Add `thingItemCollectionFactory` and `thingItemCollectionGroup` to `ThingFirestoreCollections`, and
  `typeof thingItemIdentity` to the union `ThingTypes`.
- In `service.ts`, pass both to `makeAppFirestoreCollections()`. The service factory of a child takes the group:
  `getFirestoreCollection: (c) => c.app.thingItemCollectionGroup`.

A collection name is shared by every collection group query, so no two models may use the same one.

## One document under a parent

For private or rarely read data of a parent. It is a subcollection with one document and a fixed id. Everything is as
above, except the collection type and the factory:

```typescript
// model/thing/thing.private.ts
import { type FirestoreContext, type SingleItemFirestoreCollection } from '@dereekb/firebase';
import { type Thing, type ThingDocument } from './thing';
import { type ThingItem, ThingItemDocument, thingItemCollectionReferenceFactory, thingItemConverter, thingItemIdentity } from './thing.item';

export type ThingPrivateFirestoreCollection = SingleItemFirestoreCollection<ThingItem, Thing, ThingItemDocument, ThingDocument>;

export function thingPrivateFirestoreCollectionFactory(firestoreContext: FirestoreContext): (parent: ThingDocument) => ThingPrivateFirestoreCollection {
  const factory = thingItemCollectionReferenceFactory(firestoreContext);

  return (parent) =>
    firestoreContext.singleItemFirestoreCollection({
      modelIdentity: thingItemIdentity,
      converter: thingItemConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new ThingItemDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
}
```

`loadDocument()` then needs no id. The sample reuses the types of `ThingItem`; a real model has its own.

## A model that belongs to a user

When the document id is the uid, extend `UserRelatedById`. When it also stores the uid in a field, extend `UserRelated`
as well and add `uid: firestoreUID()` to the converter. This accessor copies the document's id into `uid` on a write:

```typescript
// model/thing/thing.user.ts
import { copyUserRelatedDataAccessorFactoryFunction, type UserRelated, type UserRelatedById } from '@dereekb/firebase';

export interface ThingOfUser extends UserRelated, UserRelatedById {
  n: string;
}

// pass it as `accessorFactory` to the collection, and to the collection group if there is one
export const thingOfUserAccessorFactory = copyUserRelatedDataAccessorFactoryFunction<ThingOfUser>();
```

A model that belongs to a profile, a group or another document stores the owner's key in `o` instead, with
`firestoreModelKeyString`.

## Roles

`roleMapForModel` answers which roles the caller has on one document. The API checks them in `nest.useModel()`.

```typescript
// model/thing/thing.roles.ts
import { type FirestoreDocument, grantFullAccessIfAdmin, grantFullAccessIfAuthUserRelated, grantModelRolesIfAdmin } from '@dereekb/firebase';
import { fullAccessRoleMap, grantedRoleKeysMapFromArray } from '@dereekb/model';
import { type AppFirebaseContext } from '../service';
import { type ThingDocument, type ThingRoles } from './thing';
import { type ThingOfUser } from './thing.user';

// only admins
export const adminOnly = (context: AppFirebaseContext) => grantFullAccessIfAdmin(context);

// the user in the stored `uid` field, others may read once signed in
export const ownerOrRead = (context: AppFirebaseContext, document: FirestoreDocument<ThingOfUser>) =>
  grantFullAccessIfAuthUserRelated({ context, document }, () => grantedRoleKeysMapFromArray<ThingRoles>(context.auth ? ['read'] : []));

// the user whose uid is the document id, for a model without a `uid` field
export const ownerById = (context: AppFirebaseContext, document: ThingDocument) => grantFullAccessIfAuthUserRelated({ context, model: { uid: document.id } });

// everything for an admin, some roles for the rest
export const adminOrPublish = (context: AppFirebaseContext) =>
  grantModelRolesIfAdmin<ThingRoles>(
    context,
    () => fullAccessRoleMap(),
    () => grantedRoleKeysMapFromArray<ThingRoles>(['read', 'publish'])
  );
```

Read a field of the document from `output.data` in the first argument, as step 8 does. It is empty when the document
does not exist. Return no roles then, not an error.

For a model only the server reads, set `serverOnly: true` next to `roleMapForModel`. The API then refuses it before it
looks at roles.
