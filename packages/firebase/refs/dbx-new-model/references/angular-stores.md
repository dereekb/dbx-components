---
description: "Patterns for a model's Angular stores with `@dereekb/dbx-firebase`: the document store with a property for each API call, the collection store and what it exposes, stores for a subcollection with a parent store, the directives that provide them, and calling a create, update, delete, read or invoke from a store."
search: [document store, collection store, store directive, parent store, subcollection store, firebaseDocumentStoreUpdateFunction, allDocumentData$, setConstraints, provide store]
---

# Angular stores

A **document store** holds one document and has the calls that change it. A **collection store** holds a query. Each has
a directive, so a template can provide it. They are in `components/my-components/src/lib/modules/thing/store/`.

Do not write them by hand. The scaffold returns the text of the files, and `shape="sub-collection"` or
`shape="singleton-sub"` the ones for a child:

`dbx_model_store_scaffold model_name="Thing" app_prefix="app" firebase_package="my-firebase" collections_class="AppFirestoreCollections"`

Then add the calls.

## Document store

```typescript
// store/thing.document.store.ts
import { inject, Injectable } from '@angular/core';
import { AbstractDbxFirebaseDocumentStore, firebaseDocumentStoreCreateFunction, firebaseDocumentStoreDeleteFunction, firebaseDocumentStoreReadFunction, firebaseDocumentStoreUpdateFunction } from '@dereekb/dbx-firebase';
import { AppFirestoreCollections, type Thing, ThingCallsFunctions, type ThingDocument } from 'my-firebase';

@Injectable()
export class ThingDocumentStore extends AbstractDbxFirebaseDocumentStore<Thing, ThingDocument> {
  readonly thingFunctions = inject(ThingCallsFunctions);

  constructor() {
    super({ firestoreCollection: inject(AppFirestoreCollections).thingCollection });
  }

  readonly createThing = firebaseDocumentStoreCreateFunction(this, this.thingFunctions.thing.createThing);
  readonly updateThing = firebaseDocumentStoreUpdateFunction(this, this.thingFunctions.thing.updateThing.update);
  readonly publishThing = firebaseDocumentStoreUpdateFunction(this, this.thingFunctions.thing.updateThing.publish);
  readonly deleteThing = firebaseDocumentStoreDeleteFunction(this, this.thingFunctions.thing.deleteThing);
  readonly downloadThing = firebaseDocumentStoreReadFunction(this, this.thingFunctions.thing.readThing.download);
}
```

Add a property for every call that acts on one document. The helper decides what the store does around the call:

| Helper | For | What it adds |
|---|---|---|
| `firebaseDocumentStoreCreateFunction` | `create` | Points the store at the new document. |
| `firebaseDocumentStoreUpdateFunction` | `update` | Fills in the `key` of the current document. |
| `firebaseDocumentStoreDeleteFunction` | `delete` | Fills in the `key`, and clears the store when it worked. |
| `firebaseDocumentStoreReadFunction` | `read` | Fills in the `key`. |
| `firebaseDocumentStoreInvokeFunction` | `invoke` on one document | Fills in the `key`. |
| `firebaseDocumentStoreCrudFunction` | a call that is not about this document | Nothing. It takes only the function. |

Each returns an `Observable<LoadingState>`, which a `dbxAction` handler can return as it is.

When a call has only one function of its kind there is no specifier: `this.thingFunctions.thing.updateThing`.

## Collection store

```typescript
// store/thing.collection.store.ts
import { inject, Injectable } from '@angular/core';
import { AbstractDbxFirebaseCollectionStore } from '@dereekb/dbx-firebase';
import { AppFirestoreCollections, type Thing, type ThingDocument } from 'my-firebase';

@Injectable()
export class ThingCollectionStore extends AbstractDbxFirebaseCollectionStore<Thing, ThingDocument> {
  constructor() {
    super({ firestoreCollection: inject(AppFirestoreCollections).thingCollection });
  }
}
```

Set the query with `store.setConstraints(publishedThingsQuery({ published: true }))`. The security rules have to allow
that query. Then read:

- `pageLoadingState$`: the loaded pages with their loading state, for a list component.
- `allDocumentData$`: the data of every loaded document, with its `id` and `key`.
- `allDocuments$`: the documents themselves.
- `hasDocuments$` and `hasNext$`.

## Stores of a subcollection

They take the collection factory and the collection group from `model-definition`, and find their parent by injection.

```typescript
// store/thing.item.document.store.ts
import { inject, Injectable } from '@angular/core';
import { AbstractDbxFirebaseDocumentWithParentStore } from '@dereekb/dbx-firebase';
import { AppFirestoreCollections, type Thing, type ThingDocument, type ThingItem, type ThingItemDocument } from 'my-firebase';
import { ThingDocumentStore } from './thing.document.store';

@Injectable()
export class ThingItemDocumentStore extends AbstractDbxFirebaseDocumentWithParentStore<ThingItem, Thing, ThingItemDocument, ThingDocument> {
  constructor() {
    const collections = inject(AppFirestoreCollections);
    super({ collectionFactory: collections.thingItemCollectionFactory, firestoreCollectionLike: collections.thingItemCollectionGroup });

    const parent = inject(ThingDocumentStore, { optional: true });

    if (parent) {
      this.setParentStore(parent);
    }
  }
}
```

```typescript
// store/thing.item.collection.store.ts
import { inject, Injectable } from '@angular/core';
import { AbstractDbxFirebaseCollectionWithParentStore } from '@dereekb/dbx-firebase';
import { AppFirestoreCollections, type Thing, type ThingDocument, type ThingItem, type ThingItemDocument } from 'my-firebase';
import { ThingDocumentStore } from './thing.document.store';

@Injectable()
export class ThingItemCollectionStore extends AbstractDbxFirebaseCollectionWithParentStore<ThingItem, Thing, ThingItemDocument, ThingDocument> {
  constructor() {
    const collections = inject(AppFirestoreCollections);
    super({ collectionFactory: collections.thingItemCollectionFactory, collectionGroup: collections.thingItemCollectionGroup });

    const parent = inject(ThingDocumentStore, { optional: true });

    if (parent) {
      this.setParentStore(parent);
    }
  }
}
```

Mind the two names: the document store takes `firestoreCollectionLike`, the collection store `collectionGroup`. With
the group, a document store can load an item by its key without a parent.

## Directives

The directive provides the store and makes it available to everything inside the element.

```typescript
// store/thing.document.store.directive.ts
import { Directive, inject } from '@angular/core';
import { DbxFirebaseDocumentStoreDirective, provideDbxFirebaseDocumentStoreDirective } from '@dereekb/dbx-firebase';
import { type Thing, type ThingDocument } from 'my-firebase';
import { ThingDocumentStore } from './thing.document.store';

@Directive({
  selector: '[appThingDocument]',
  providers: provideDbxFirebaseDocumentStoreDirective(AppThingDocumentStoreDirective, ThingDocumentStore)
})
export class AppThingDocumentStoreDirective extends DbxFirebaseDocumentStoreDirective<Thing, ThingDocument, ThingDocumentStore> {
  constructor() {
    super(inject(ThingDocumentStore));
  }
}
```

| Store | Base class | Provider function |
|---|---|---|
| Document, also with a parent | `DbxFirebaseDocumentStoreDirective` | `provideDbxFirebaseDocumentStoreDirective` |
| Collection | `DbxFirebaseCollectionStoreDirective` | `provideDbxFirebaseCollectionStoreDirective` |
| Collection with a parent | `DbxFirebaseCollectionWithParentStoreDirective` | `provideDbxFirebaseCollectionWithParentStoreDirective` |

The last one takes five type arguments: item, parent, item document, parent document, store.

In a template, nest them so that the child finds its parent:

```html
<div appThingDocument [key]="thingKey">
  <div appThingItemCollection>…</div>
</div>
```

The document directive also takes `[documentId]` or `[ref]`. On a page whose route has the id, put `dbxRouteModelId`
on the same element instead: it reads the `id` param of the route.

A component that needs the store without a directive lists it in its own `providers`.
