---
name: dbx-new-model
description: "How to add a Firestore model to an app built on `@dereekb/firebase`, from the model file to the Angular stores: 14 steps, the names of the files, the decisions to make first, and what to check at the end. Sub-docs hold the steps (`firebase-steps`, `api-steps`, `rules-and-ui-steps`), the patterns (`model-definition`, `api-and-actions`, `angular-stores`) and the list for a whole model group (`group-checklist`)."
search: [new model, add firestore model, model steps, model files, model checklist, naming convention, collection name]
---

# Add a new Firestore model

This guide is for a model of your own app. It covers the shared library, the API, the security rules and the Angular
side. Work through the 14 steps in order and open a pattern doc when a step needs more detail.

| Sub-doc | What is in it |
|---|---|
| `firebase-steps` | Steps 1 to 8, the shared library: ids, model, actions, queries, API params, functions config, service registry |
| `api-steps` | Steps 9 to 11, the API app: server actions, NestJS module, function handlers |
| `rules-and-ui-steps` | Steps 12 to 14: security rules, stores, forms |
| `model-definition` | Field factories and how to choose one, subcollections, single-item subcollections, user-owned models, roles |
| `api-and-actions` | Param validation, the call kinds, handlers, transactions, functions that are not CRUD |
| `angular-stores` | Document and collection stores, stores with a parent, directives, calling the API from a store |
| `group-checklist` | The files for a whole group of models, for one more model in a group, or for one more function |

## Names in the samples

- `my-firebase`, `my-components` and `my-api` are the app's model library, its Angular library and its API app.
- `App` is the app's code prefix, as in `AppFirestoreCollections`. `app` is the same prefix in selectors.
- `Thing` is the new model, and `ThingItem` is a child in a subcollection.

**File and folder names are lowercase without hyphens.** A model `MatchProfile` lives in `matchprofile/matchprofile.ts`,
not `match-profile/`. Only Angular selectors use hyphens, as HTML does.

## Decide first

- **Where does it live?** A root collection, a subcollection of a parent, or a single document under a parent.
- **Does a user own it?** Then its document id is the uid, or it has a `uid` or `o` (ownership key) field.
- **Which calls does it need?** Create, read, update, delete, query, invoke. Leave out what nothing calls.
- **Who may read it?** Admins, the owner, everyone once published, or only the server. This decides the roles in
  step 8 and the rules in step 12.

The `dbx-design-models` ref helps with a larger design. `dbx_model_archetype_recommend` takes your answers and returns
the usual shape for such a model, with models that have it. `dbx_model_search query="calendar"` finds one by name.

## The 14 steps

| Step | What | Sub-doc |
|---|---|---|
| 1 | Id types | `firebase-steps` |
| 2 | Model, document, converter, collection | `firebase-steps` |
| 3 | Action types | `firebase-steps` |
| 4 | Queries | `firebase-steps` |
| 5 | API params and function map | `firebase-steps` |
| 6 | Exports | `firebase-steps` |
| 7 | Functions config | `firebase-steps` |
| 8 | Collections, roles and service registry | `firebase-steps` |
| 9 | Server actions | `api-steps` |
| 10 | NestJS module | `api-steps` |
| 11 | Function handlers | `api-steps` |
| 12 | Security rules and indexes | `rules-and-ui-steps` |
| 13 | Stores and directives | `rules-and-ui-steps` |
| 14 | Forms, when users create or edit it | `rules-and-ui-steps` |

## Files to create

```
components/my-firebase/src/lib/model/thing/
  thing.id.ts  thing.ts  thing.action.ts  thing.query.ts  thing.api.ts  index.ts

apps/my-api/src/app/common/model/thing/
  thing.action.server.ts  thing.module.ts  index.ts
apps/my-api/src/app/function/thing/
  thing.create.ts  thing.update.ts  thing.read.ts  thing.delete.ts  thing.query.ts  thing.invoke.ts  index.ts

components/my-components/src/lib/modules/thing/
  store/thing.document.store.ts      store/thing.document.store.directive.ts
  store/thing.collection.store.ts    store/thing.collection.store.directive.ts
  component/thing.forms.ts           component/thing.form.component.ts
```

Create a handler file only for a call kind the model has.

## Files to change

- `components/my-firebase/src/lib/model/index.ts`: export the folder.
- `components/my-firebase/src/lib/functions.ts`: the function map, the config and the getter.
- `components/my-firebase/src/lib/model/service.ts`: the collection, the roles and the model types.
- `apps/my-api/src/app/common/model/model.module.ts`: import and export the module.
- `apps/my-api/src/app/function/function.ts`: the getter for the actions. Some apps name it `function.context.ts`.
- `apps/my-api/src/app/function/model/crud.functions.ts`: register the handlers.
- `components/my-components/src/lib/modules/index.ts`: export the folder.
- `firestore.rules`, and `firestore.indexes.json` when a query needs an index.

A subcollection also changes the parent's `FirestoreCollections` interface: it gets the collection factory and the
collection group of the child.

## Check the result

The `@dereekb/dbx-components-mcp` server has a check for each part. Run the ones that apply:

- `dbx_model_validate_folder` for the model folder, and `dbx_model_validate_api` for the `.api.ts` file.
- `dbx_model_firebase_index_validate_app` for the queries and their indexes.
- `dbx_model_api_validate_app` for a declared call without a handler.
- `dbx_firestore_rules_scan collection="th"` for what a client may read.

Then write an API spec for each call. `dbx_model_test_list_app` lists the existing specs and the path for a new one.
