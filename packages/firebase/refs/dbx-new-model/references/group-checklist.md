---
description: "Checklist for work on a group of Firestore models: a whole new group, one more model in an existing group, or one more function on an existing model. Lists the files of the group itself, scheduled functions and optional UI files, on top of the per-model files in the `dbx-new-model` ref."
search: [model group, add model to group, add crud function, new function, scheduled function, checklist, optional ui files]
---

# Model group checklist

A group is a folder of models that belong together, such as a parent with its subcollections. In the paths below,
`<group>` is the folder and `<model>` one model in it. With one model, both have the same name. How to write each file is
in the step docs of the `dbx-new-model` ref.

Find out which case you have:

- **A new group:** all lists below.
- **One more model in a group:** the files of the model, and the changes to the group.
- **One more function on a model:** only the last section.

Ask for what is missing before you start: the names, where each model lives, who owns it, and the calls it needs.

## Files of a new group

- [ ] `components/my-firebase/src/lib/model/<group>/index.ts`
- [ ] `apps/my-api/src/app/common/model/<group>/<group>.module.ts` and `index.ts`
- [ ] `apps/my-api/src/app/function/<group>/index.ts`
- [ ] `components/my-components/src/lib/modules/<group>/index.ts`
- [ ] The group's exports in the three parent `index.ts` files, and its module in `model.module.ts`

One `<group>.module.ts` provides the server actions of every model in the group. One `…FirestoreCollections` interface
lists all their collections.

## Files of each model

The list "Files to create" in the `dbx-new-model` ref, with `<group>` as the folder. The small models of a group often
share the files of their parent, for example one `<group>.ts`. Follow the folder you are in.

For one more model in a group, also change:

- [ ] The `index.ts` files of the group
- [ ] The group's `…FirestoreCollections` interface and `…Types` union
- [ ] `functions.ts`, only when the model has its own function map
- [ ] `service.ts`, `crud.functions.ts` and `firestore.rules`

## Scheduled functions

- [ ] `apps/my-api/src/app/function/<group>/<model>.schedule.ts` with the function, typed `AppScheduleFunction`
- [ ] Its entry in `apps/my-api/src/app/function/model/schedule.functions.ts`

It runs without a user. Let it call a server action, so that the same work can be tested and run by hand.

## Optional UI files

In `components/my-components/src/lib/modules/<group>/`, only when a page needs them:

| File | Purpose |
|---|---|
| `component/<model>.list.component.ts` | A list of the model |
| `component/<model>.field.ts` | A form field that picks one, for other models' forms |
| `component/<model>.state.chip.component.ts` | A state shown as a chip |
| `component/<model>.filter.component.ts` | The filter of a list |
| `pipe/<model>.<field>.pipe.ts` | A field as text in a template |
| `<group>.label.ts` | The same text for code |

`dbx_ui_search query="list"` finds the building blocks for them.

## One more function on an existing model

- [ ] `<model>.api.ts`: the params with their validator, the entry in the config type and the config map, and the member
      of the `Functions` class
- [ ] `<model>.action.server.ts`: the action, in the abstract class and in the factory
- [ ] The handler file of its kind, such as `<model>.update.ts`
- [ ] `crud.functions.ts`: with `onCallSpecifierHandler` when the kind now has more than one
- [ ] `<model>.document.store.ts`: a property for the call
- [ ] A spec for the call

A second call of one kind changes the name of the first, from `updateThing` to `updateThing.update`. Change its callers
too.
