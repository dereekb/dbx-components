---
description: "Steps 1 to 8 of the new-model guide, in the app's shared Firebase library: id types, the model with its scanner tags, document class, converter and collection, the action types, query functions with index tags, API params and function map, exports, the functions config, and the service registry with its roles."
search: [model identity, model interface, converter, collection factory, dbxModel tag, dbxModelVariable, query function, api params, functions config, roleMapForModel, service registry]
---

# New model, steps 1 to 8: the shared library

All files are in `components/my-firebase/src/lib/`. The names in the samples are explained in the `dbx-new-model` ref.

## Step 1: Id types

```typescript
// model/thing/thing.id.ts
import { type FirestoreModelId, type FirestoreModelKey } from '@dereekb/firebase';

export type ThingId = FirestoreModelId;
export type ThingKey = FirestoreModelKey;
```

When the document id is the user's uid, use `FirebaseAuthUserId` for the id type.

## Step 2: Model, document, converter and collection

```typescript
// model/thing/thing.ts
import { AbstractFirestoreDocument, type CollectionReference, firestoreBoolean, type FirestoreCollection, type FirestoreContext, firestoreDate, firestoreModelIdentity, firestoreString, optionalFirestoreString, snapshotConverterFunctions } from '@dereekb/firebase';
import { type GrantedReadRole, type GrantedUpdateRole } from '@dereekb/model';
import { type Maybe } from '@dereekb/util';

/**
 * Firestore collections of the thing model group.
 *
 * @dbxModelGroup Thing
 */
export interface ThingFirestoreCollections {
  readonly thingCollection: ThingFirestoreCollection;
}

export type ThingTypes = typeof thingIdentity;

// MARK: Thing
export const thingIdentity = firestoreModelIdentity('thing', 'th');

/**
 * A thing that users can publish.
 *
 * @dbxModel
 * @dbxModelRead permissions
 */
export interface Thing {
  /**
   * Display name.
   *
   * @dbxModelVariable name
   */
  n: string;
  /**
   * Longer text.
   *
   * @dbxModelVariable description
   */
  d?: Maybe<string>;
  /**
   * Whether everyone can see it.
   *
   * @dbxModelVariable published
   */
  published: boolean;
  /**
   * When it was created.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
}

export type ThingRoles = 'publish' | GrantedReadRole | GrantedUpdateRole;

export class ThingDocument extends AbstractFirestoreDocument<Thing, ThingDocument, typeof thingIdentity> {
  get modelIdentity() {
    return thingIdentity;
  }
}

export const thingConverter = snapshotConverterFunctions<Thing>({
  fields: {
    n: firestoreString({ default: '' }),
    d: optionalFirestoreString(),
    published: firestoreBoolean({ default: false }),
    cat: firestoreDate({ saveDefaultAsNow: true })
  }
});

export function thingCollectionReference(context: FirestoreContext): CollectionReference<Thing> {
  return context.collection(thingIdentity.collectionName);
}

export type ThingFirestoreCollection = FirestoreCollection<Thing, ThingDocument>;

export function thingFirestoreCollection(firestoreContext: FirestoreContext): ThingFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: thingIdentity,
    converter: thingConverter,
    collection: thingCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new ThingDocument(accessor, documentAccessor),
    firestoreContext
  });
}
```

**The second argument of `firestoreModelIdentity` is the stored collection name.** The first is the model type that the
code uses. So a thing is stored at `/th/{id}`, its key is `th/{id}`, and the security rules match `/th/`. Leave the
second argument out and the lowercase model type is stored instead. Do not change it once there is data.

Field names are often short too, because Firestore stores them in every document. The tags give them a readable name:

| Tag | On | Meaning |
|---|---|---|
| `@dbxModelGroup <name>` | the `…FirestoreCollections` interface | Names the group. |
| `@dbxModel` | each stored interface | Without it the tools do not see the model. |
| `@dbxModelVariable <longName>` | each stored field | The readable name of a short field. |
| `@dbxModelRead <level>` | the stored interface | Who reads it: `system`, `owner`, `admin-only` or `permissions`. |
| `@dbxModelServerOnly` | the stored interface | No client may read it. Set `serverOnly: true` in step 8 too. |

Other field types, subcollections and user-owned models are in `model-definition`.

## Step 3: Action types

They tie the params of a server action to the document it changes.

```typescript
// model/thing/thing.action.ts
import { type AsyncFirebaseFunctionCreateAction, type AsyncFirebaseFunctionDeleteAction, type AsyncFirebaseFunctionUpdateAction, type FirebaseFunctionCreateAction, type FirebaseFunctionDeleteAction, type FirebaseFunctionUpdateAction } from '@dereekb/firebase';
import { type ThingDocument } from './thing';

export type ThingCreateAction<P extends object> = FirebaseFunctionCreateAction<P, ThingDocument>;
export type AsyncThingCreateAction<P extends object> = AsyncFirebaseFunctionCreateAction<P, ThingDocument>;

export type ThingUpdateAction<P extends object> = FirebaseFunctionUpdateAction<P, ThingDocument>;
export type AsyncThingUpdateAction<P extends object> = AsyncFirebaseFunctionUpdateAction<P, ThingDocument>;

export type ThingDeleteAction<P extends object> = FirebaseFunctionDeleteAction<P, ThingDocument>;
export type AsyncThingDeleteAction<P extends object> = AsyncFirebaseFunctionDeleteAction<P, ThingDocument>;
```

Write all six, also when some are not used yet. A group with two models gets six for each.

## Step 4: Queries

```typescript
// model/thing/thing.query.ts
import { type FirestoreQueryConstraint, where } from '@dereekb/firebase';
import { type Thing } from './thing';

export interface PublishedThingsQueryParams {
  readonly published: boolean;
}

/**
 * Query for the things in the given published state.
 *
 * @param params - The published state to match.
 * @returns The query constraints.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel Thing
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory listing
 */
export function publishedThingsQuery(params: PublishedThingsQueryParams): FirestoreQueryConstraint[] {
  return [where<Thing>('published', '==', params.published)];
}
```

A model folder always has this file: `dbx_model_validate_folder` reports a missing one as an error. Without a query it
holds only `export {};`.

The tags say which index the query needs. In a new app, lint reports a `where` outside such a tagged function as an
error, and also a tagged function whose name does not end in `Query`. Use the scope `COLLECTION_GROUP` for a query over all parents. The emulator does not check
indexes, so a missing one shows up only in a real project.

## Step 5: API params and function map

```typescript
// model/thing/thing.api.ts
import { callModelFirebaseFunctionMapFactory, type FirebaseFunctionTypeConfigMap, type ModelFirebaseCreateFunction, type ModelFirebaseCrudFunction, type ModelFirebaseCrudFunctionConfigMap, type ModelFirebaseFunctionMap, type TargetModelParams, targetModelParamsType } from '@dereekb/firebase';
import { clearable } from '@dereekb/model';
import { type Maybe } from '@dereekb/util';
import { type, type Type } from 'arktype';
import { type ThingTypes } from './thing';

export const THING_NAME_MAX_LENGTH = 100;
export const THING_DESCRIPTION_MAX_LENGTH = 500;

export interface CreateThingParams {
  readonly n: string;
  readonly published?: Maybe<boolean>;
}

export const createThingParamsType = type({
  n: `string > 0 & string <= ${THING_NAME_MAX_LENGTH}`,
  'published?': clearable('boolean')
}) as Type<CreateThingParams>;

export interface UpdateThingParams extends TargetModelParams {
  readonly n?: string;
  readonly d?: Maybe<string>;
}

export const updateThingParamsType = targetModelParamsType.merge({
  'n?': `string > 0 & string <= ${THING_NAME_MAX_LENGTH}`,
  'd?': clearable(`string > 0 & string <= ${THING_DESCRIPTION_MAX_LENGTH}`)
}) as Type<UpdateThingParams>;

// functions that are not CRUD
export type ThingFunctionTypeMap = {};
export const thingFunctionTypeConfigMap: FirebaseFunctionTypeConfigMap<ThingFunctionTypeMap> = {};

export type ThingModelCrudFunctionsConfig = {
  readonly thing: {
    readonly create: CreateThingParams;
    readonly update: UpdateThingParams;
  };
};

export const thingModelCrudFunctionsConfig: ModelFirebaseCrudFunctionConfigMap<ThingModelCrudFunctionsConfig, ThingTypes> = {
  thing: ['create', 'update']
};

export const thingFunctionMap = callModelFirebaseFunctionMapFactory(thingFunctionTypeConfigMap, thingModelCrudFunctionsConfig);

export abstract class ThingFunctions implements ModelFirebaseFunctionMap<ThingFunctionTypeMap, ThingModelCrudFunctionsConfig> {
  abstract thing: {
    createThing: ModelFirebaseCreateFunction<CreateThingParams>;
    updateThing: ModelFirebaseCrudFunction<UpdateThingParams>;
  };
}
```

`ThingFunctions` is what the client injects. More than one update, reads, queries and invokes are in `api-and-actions`.

## Step 6: Exports

```typescript
// model/thing/index.ts
export * from './thing';
export * from './thing.action';
export * from './thing.api';
export * from './thing.id';
export * from './thing.query';
```

Add `export * from './thing';` to `model/index.ts`.

## Step 7: Functions config

`functions.ts` connects the function map to the client. Add the model in three places:

```typescript
// functions.ts
export type AppFirebaseFunctionsMap = {
  // ...
  readonly thingFunctions: ThingFunctionTypeMap;
};

export const APP_FIREBASE_FUNCTIONS_CONFIG: FirebaseFunctionsConfigMap<AppFirebaseFunctionsMap> = {
  // ...
  thingFunctions: [ThingFunctions, thingFunctionMap]
};

export abstract class AppFirebaseFunctionsGetter {
  // ...
  abstract readonly thingFunctions: FirebaseFunctionGetter<ThingFunctions>;
}
```

## Step 8: Collections, roles and service registry

In `model/service.ts`:

1. Add `ThingFirestoreCollections` to the `implements` list of `AppFirestoreCollections`, and the member
   `abstract readonly thingCollection: ThingFirestoreCollection;`.
2. Add `thingCollection: thingFirestoreCollection(firestoreContext)` to `makeAppFirestoreCollections()`.
3. Write the service factory and register it:

```typescript
// model/service.ts
/**
 * @dbxModelServiceFactory thing
 */
export const thingFirebaseModelServiceFactory = firebaseModelServiceFactory<AppFirebaseContext, Thing, ThingDocument, ThingRoles>({
  roleMapForModel: function (output: FirebasePermissionServiceModel<Thing, ThingDocument>, context: AppFirebaseContext, _model: ThingDocument): PromiseOrValue<GrantedRoleMap<ThingRoles>> {
    return grantFullAccessIfAdmin(context, () => grantedRoleKeysMapFromArray<ThingRoles>(output.data?.published ? ['read'] : []));
  },
  getFirestoreCollection: (c) => c.app.thingCollection
});
```

4. Add `thing: thingFirebaseModelServiceFactory` to `APP_FIREBASE_MODEL_SERVICE_FACTORIES`, and `ThingTypes` to the
   union `AppFirebaseModelTypes`.

The roles protect the API. The security rules protect direct reads. Step 12 has to say the same as this function.
Other role patterns are in `model-definition`.
