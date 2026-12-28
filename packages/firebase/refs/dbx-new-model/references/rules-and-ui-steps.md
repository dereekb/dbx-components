---
description: "Steps 12 to 14 of the new-model guide: the security rules and indexes, the Angular stores with their directives, and the form for creating or editing the model."
search: [new model rules, firestore indexes, store files, store directive, model form, forms file]
---

# New model, steps 12 to 14: rules, stores and forms

The names in the samples are explained in the `dbx-new-model` ref.

## Step 12: Security rules and indexes

Add a block to `firestore.rules` that says the same as the roles of step 8. It matches the stored collection name, `th`
for `firestoreModelIdentity('thing', 'th')`:

```
match /th/{thing} {
  allow read: if resourceIsPublished() || userClaimsIsSysAdmin();
}
```

The `dbx-firestore-rules` ref has the conditions, the nested block of a subcollection, the separate rule a collection
group query needs, and how to test the file.

If you wrote a query in step 4, check that its index is in `firestore.indexes.json`:
`dbx_model_firebase_index_validate_app`.

## Step 13: Stores and directives

Every model a page shows needs four files in `components/my-components/src/lib/modules/thing/store/`. The scaffold
returns their text:

`dbx_model_store_scaffold model_name="Thing" app_prefix="app" firebase_package="my-firebase" collections_class="AppFirestoreCollections"`

Then add one property to the document store for each call in `ThingFunctions`. The patterns are in `angular-stores`.

## Step 14: Form, when users create or edit the model

Two files in `components/my-components/src/lib/modules/thing/component/`:

- `thing.forms.ts` has functions that return the fields.
- `thing.form.component.ts` is the form component.

```typescript
// component/thing.forms.ts
import { dbxForgeTextAreaField, dbxForgeTextField } from '@dereekb/dbx-form';
import { type RegisteredFieldTypes } from '@ng-forge/dynamic-forms';
import { THING_DESCRIPTION_MAX_LENGTH, THING_NAME_MAX_LENGTH } from 'my-firebase';

export function thingFields(): RegisteredFieldTypes[] {
  return [
    dbxForgeTextField({ key: 'n', label: 'Name', required: true, maxLength: THING_NAME_MAX_LENGTH }),
    dbxForgeTextAreaField({ key: 'd', label: 'Description', maxLength: THING_DESCRIPTION_MAX_LENGTH })
  ];
}
```

Use the limits of the API params, so that the form and the API agree. The component, the layout and the wiring to a
save button are in the `dbx-form-component` ref.

A form for one page only, such as a search, belongs in the app and not in the components library.
