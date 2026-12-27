---
description: "Steps 9 to 11 of the new-model guide, in the app's API: the server actions that do the work, the NestJS module that provides them with the getter on the nest context, and the function handlers registered in `crud.functions.ts`."
search: [server actions, action.server.ts, nestjs module, nest context getter, function handler, crud.functions.ts, onCallSpecifierHandler, withApiDetails, useModel]
---

# New model, steps 9 to 11: the API app

All files are in `apps/my-api/src/app/`. The names in the samples are explained in the `dbx-new-model` ref.

## Step 9: Server actions

An action validates its params and then changes documents. It does not check who is calling: the handler in step 11 does.

```typescript
// common/model/thing/thing.action.server.ts
import { type FirebaseServerActionsContext } from '@dereekb/firebase-server';
import { type AsyncThingCreateAction, type AsyncThingUpdateAction, type CreateThingParams, createThingParamsType, type ThingDocument, type ThingFirestoreCollections, type UpdateThingParams, updateThingParamsType } from 'my-firebase';

export interface ThingServerActionsContext extends FirebaseServerActionsContext, ThingFirestoreCollections {}

export abstract class ThingServerActions {
  abstract createThing(params: CreateThingParams): AsyncThingCreateAction<CreateThingParams>;
  abstract updateThing(params: UpdateThingParams): AsyncThingUpdateAction<UpdateThingParams>;
}

export function thingServerActions(context: ThingServerActionsContext): ThingServerActions {
  return {
    createThing: createThingFactory(context),
    updateThing: updateThingFactory(context)
  };
}

// MARK: Actions
export function createThingFactory({ firebaseServerActionTransformFunctionFactory, thingCollection }: ThingServerActionsContext) {
  return firebaseServerActionTransformFunctionFactory(createThingParamsType, async (params) => {
    const { n, published } = params;

    return async () => {
      const document: ThingDocument = thingCollection.documentAccessor().newDocument();
      await document.create({ n, published: published ?? false, cat: new Date() });
      return document;
    };
  });
}

export function updateThingFactory({ firebaseServerActionTransformFunctionFactory }: ThingServerActionsContext) {
  return firebaseServerActionTransformFunctionFactory(updateThingParamsType, async (params) => {
    const { n, d } = params;

    return async (document: ThingDocument) => {
      await document.update({ n, d });
      return document;
    };
  });
}
```

`update()` leaves a field that is `undefined` as it is. A create action takes no document, an update or delete action
gets the document to change.

## Step 10: NestJS module

```typescript
// common/model/thing/thing.module.ts
import { Module } from '@nestjs/common';
import { AppApiActionModule, AppFirebaseServerActionsContext } from '../../firebase';
import { ThingServerActions, thingServerActions } from './thing.action.server';

export const thingServerActionsFactory = (context: AppFirebaseServerActionsContext) => thingServerActions(context);

@Module({
  imports: [AppApiActionModule],
  providers: [
    {
      provide: ThingServerActions,
      useFactory: thingServerActionsFactory,
      inject: [AppFirebaseServerActionsContext]
    }
  ],
  exports: [ThingServerActions]
})
export class ThingModule {}
```

`AppFirebaseServerActionsContext` extends `AppFirestoreCollections`, so every collection of step 8 is on it.

Then add `ThingModule` to the `imports` and `exports` of `common/model/model.module.ts`, export the folder, and add a
getter to the nest context in `function/function.ts`:

```typescript
// function/function.ts
get thingActions(): ThingServerActions {
  return this.nestApplication.get(ThingServerActions);
}
```

## Step 11: Function handlers

A handler finds the document with the caller's roles, and then runs the action.

```typescript
// function/thing/thing.create.ts
import { onCallCreateModelResultWithDocs } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { type CreateThingParams, createThingParamsType } from 'my-firebase';
import { type AppCreateModelFunction } from '../function';

export const thingCreate: AppCreateModelFunction<CreateThingParams> = withApiDetails({
  inputType: createThingParamsType,
  fn: async (request) => {
    const { nest, data } = request;
    const createThing = await nest.thingActions.createThing(data);
    const thing = await createThing();
    return onCallCreateModelResultWithDocs(thing);
  }
});
```

```typescript
// function/thing/thing.update.ts
import { withApiDetails } from '@dereekb/firebase-server';
import { type UpdateThingParams, updateThingParamsType } from 'my-firebase';
import { type AppUpdateModelFunction } from '../function';

export const thingUpdate: AppUpdateModelFunction<UpdateThingParams> = withApiDetails({
  inputType: updateThingParamsType,
  fn: async (request) => {
    const { nest, data } = request;

    const thingDocument = await nest.useModel('thing', {
      request,
      key: data.key,
      roles: 'update',
      use: (x) => x.document
    });

    const updateThing = await nest.thingActions.updateThing(data);
    await updateThing(thingDocument);
  }
});
```

- **`nest.useModel()` is the permission check.** It loads the document and fails when the caller lacks a role. A create
  has no document yet, so check the caller yourself when not every signed-in user may create one.
- **`withApiDetails` describes the call.** The app's CLI and its MCP tools read the params from `inputType`.

Register both in `function/model/crud.functions.ts`:

```typescript
// function/model/crud.functions.ts
export const APP_CREATE_MODEL_MAP: AppOnCallCreateModelMap = {
  // ...
  thing: thingCreate
};

export const APP_UPDATE_MODEL_MAP: AppOnCallUpdateModelMap = {
  // ...
  thing: thingUpdate
};
```

The key is the model type, the first argument of `firestoreModelIdentity`. A declared call that is not registered
compiles and fails when it is used. More than one call of a kind, queries and invokes are in `api-and-actions`.
