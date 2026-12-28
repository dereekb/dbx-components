---
description: "Patterns for a model's API with `@dereekb/firebase`: param types and validation with arktype and `clearable`, the call kinds create, read, update, delete, query and invoke, several calls of one kind with specifiers, the names on the `Functions` class, query and invoke handlers, transactions in server actions, and functions outside the model API."
search: [api params, arktype, clearable, crud config, specifier, query function, invoke function, read function, custom function, transaction, onCallSpecifierHandler, executeOnCallQuery]
---

# API patterns

`firebase-steps` (step 5) and `api-steps` have the plain create and update. This doc has the variations. The samples
continue their `Thing`.

## Params

| Base type | Validator | Use it when |
|---|---|---|
| `TargetModelParams` | `targetModelParamsType` | The caller names the document: `key` is required. |
| `InferredTargetModelParams` | `inferredTargetModelParamsType` | `key` is optional and your handler finds the document, for example by the caller's uid. |
| `OnCallQueryModelRequestParams` | `onCallQueryModelRequestParamsType` | A query: page size and cursor. |

Extend a validator with `.merge({ … })`. The rules of arktype that come up most:

- Text with a limit: `n: 'string > 0 & string <= 100'`. Export the limit as a constant, so the form can use it.
- May be left out: `'n?': 'string > 0'`.
- May be left out or cleared with `null`: `'d?': clearable('string > 0')`, typed `Maybe<string>`. Do not use it for a
  field the model requires.

## Call kinds

| Kind | For | Handler returns |
|---|---|---|
| `create` | a new document | the keys, with `onCallCreateModelResultWithDocs()` |
| `read` | data a client cannot read from Firestore, such as a download link | your result |
| `update` | a change to one document | nothing, or a result you declare |
| `delete` | removing one document | nothing, or a result you declare |
| `query` | a list for the CLI or MCP tools, page by page | `OnCallQueryModelResult<T>` |
| `invoke` | anything else tied to the model, such as a report | your result |

Angular pages do not need `read` or `query` for ordinary data: their stores read Firestore directly.

## Several calls of one kind

Give each its own name, a specifier. `_` is the default one. A value of `[Params, Result]` declares a result.

```typescript
// model/thing/thing.calls.api.ts
import { callModelFirebaseFunctionMapFactory, type ModelFirebaseCreateFunction, type ModelFirebaseCrudFunction, type ModelFirebaseCrudFunctionConfigMap, type ModelFirebaseFunctionMap, type ModelFirebaseInvokeFunction, type ModelFirebaseQueryFunction, type ModelFirebaseReadFunction, type OnCallQueryModelRequestParams, type OnCallQueryModelResult, type TargetModelParams } from '@dereekb/firebase';
import { type Thing, type ThingTypes } from './thing';
import { type CreateThingParams, thingFunctionTypeConfigMap, type ThingFunctionTypeMap, type UpdateThingParams } from './thing.api';

export interface DownloadThingResult {
  readonly url: string;
}

export interface QueryThingsParams extends OnCallQueryModelRequestParams {
  readonly published?: boolean;
}

export interface CountThingsResult {
  readonly count: number;
}

export type ThingCallsConfig = {
  readonly thing: {
    readonly create: CreateThingParams;
    readonly read: { readonly download: [TargetModelParams, DownloadThingResult] };
    readonly update: { readonly _: UpdateThingParams; readonly publish: TargetModelParams };
    readonly delete: TargetModelParams;
    readonly query: [QueryThingsParams, OnCallQueryModelResult<Thing>];
    readonly invoke: { readonly count: [{}, CountThingsResult] };
  };
};

export const thingCallsConfig: ModelFirebaseCrudFunctionConfigMap<ThingCallsConfig, ThingTypes> = {
  thing: ['create', 'read:download', 'update:_,publish', 'delete', 'query', 'invoke:count']
};

export const thingCallsFunctionMap = callModelFirebaseFunctionMapFactory(thingFunctionTypeConfigMap, thingCallsConfig);

export abstract class ThingCallsFunctions implements ModelFirebaseFunctionMap<ThingFunctionTypeMap, ThingCallsConfig> {
  abstract thing: {
    createThing: ModelFirebaseCreateFunction<CreateThingParams>;
    readThing: { download: ModelFirebaseReadFunction<TargetModelParams, DownloadThingResult> };
    updateThing: {
      update: ModelFirebaseCrudFunction<UpdateThingParams>;
      publish: ModelFirebaseCrudFunction<TargetModelParams>;
    };
    deleteThing: ModelFirebaseCrudFunction<TargetModelParams>;
    queryThing: ModelFirebaseQueryFunction<QueryThingsParams, OnCallQueryModelResult<Thing>>;
    invokeThing: { count: ModelFirebaseInvokeFunction<{}, CountThingsResult> };
  };
}
```

**The name on the class is the kind plus the model:** `updateThing`. With specifiers it is an object with one function
each, and the default `_` is named after its kind: `updateThing.update`. Adding a specifier to a kind that had only one
call therefore changes `updateThing(…)` to `updateThing.update(…)` for every caller.

A model that has no calls yet is `thing: null` in the type and left out of the config map.

In `crud.functions.ts`, combine the handlers of one kind:

```typescript
// function/model/crud.calls.ts
import { onCallSpecifierHandler } from '@dereekb/firebase-server';
import { type AppOnCallUpdateModelMap } from '../function';
import { thingPublish, thingUpdate } from '../thing/thing.calls';

export const APP_UPDATE_MODEL_MAP: AppOnCallUpdateModelMap = {
  thing: onCallSpecifierHandler({
    _: thingUpdate,
    publish: thingPublish
  })
};
```

## Query and invoke handlers

`executeOnCallQuery` does the paging. You supply the collection and the constraints, and decide what the caller may see.

```typescript
// function/thing/thing.query.ts
import { type OnCallQueryModelResult } from '@dereekb/firebase';
import { executeOnCallQuery, type OnCallQueryModelRequest, resolveAdminOnlyValue, withApiDetails } from '@dereekb/firebase-server';
import { publishedThingsQuery, type QueryThingsParams, type Thing } from 'my-firebase';
import { type AppApiNestContext, type AppQueryModelFunction } from '../function';

export const thingQuery: AppQueryModelFunction<QueryThingsParams, OnCallQueryModelResult<Thing>> = withApiDetails({
  fn: async (request: OnCallQueryModelRequest<AppApiNestContext, QueryThingsParams>) => {
    const { nest, data } = request;

    // only an admin may ask for anything but published things
    const published = resolveAdminOnlyValue({
      request,
      value: data.published,
      defaultValue: true,
      isAdminOnlyValue: (x) => x !== true,
      messageOrError: { message: 'Users can only list published things.' }
    });

    return executeOnCallQuery<Thing>({
      params: data,
      collection: nest.appFirestoreCollections.thingCollection,
      loadCursorDocument: async (key) => {
        const document = await nest.useModel('thing', { request, key, roles: 'read', use: (x) => x.document });
        return document.accessor.get();
      },
      buildConstraints: () => (published == null ? [] : publishedThingsQuery({ published }))
    });
  }
});
```

A query and an invoke run with the rights of the server. Neither the security rules nor `roleMapForModel` limit them,
so the handler has to.

## Changes that must not collide

Use a transaction when the result depends on what was read. Read everything first, then write.

```typescript
// common/model/thing/thing.transaction.ts
import { publishedThingsQuery, type ThingDocument, updateThingParamsType } from 'my-firebase';
import { type ThingServerActionsContext } from './thing.action.server';

export function publishOnlyThingFactory({ firebaseServerActionTransformFunctionFactory, thingCollection }: ThingServerActionsContext) {
  return firebaseServerActionTransformFunctionFactory(updateThingParamsType, async () => {
    return async (document: ThingDocument) => {
      await thingCollection.firestoreContext.runTransaction(async (transaction) => {
        const published = await thingCollection.query(...publishedThingsQuery({ published: true })).getDocs(transaction);

        if (!published.empty) {
          throw new Error('Another thing is published already.');
        }

        const documentInTransaction = thingCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
        await documentInTransaction.update({ published: true });
      });

      return document;
    };
  });
}
```

Load the document again with the transaction's accessor. A write through the original `document` is not part of the
transaction.

## Functions outside the model API

For a call that belongs to no model, or that has to be its own Cloud Function:

```typescript
// model/thing/thing.custom.api.ts
import { type FirebaseFunctionMapFunction, type FirebaseFunctionTypeConfigMap } from '@dereekb/firebase';

export interface ImportThingsParams {
  readonly url: string;
}

export const importThingsKey = 'importThings';

export type ThingCustomFunctionTypeMap = {
  [importThingsKey]: [ImportThingsParams, void];
};

export const thingCustomFunctionTypeConfigMap: FirebaseFunctionTypeConfigMap<ThingCustomFunctionTypeMap> = {
  [importThingsKey]: null
};

export abstract class ThingCustomFunctions {
  abstract [importThingsKey]: FirebaseFunctionMapFunction<ThingCustomFunctionTypeMap, 'importThings'>;
}
```

Prefer `invoke`. It needs no deployment of its own, and the CLI and MCP tools can call it.
