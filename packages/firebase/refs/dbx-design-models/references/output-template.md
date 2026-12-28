---
description: "Template for the written design of a group of Firestore models, to fill in before implementation: overview, each model with collection, fields, roles, access and calls, the hierarchy, rules and indexes, references to other groups, server work, and the checks to run before you show it."
search: [design document, model spec, template, model group design, design checklist, fields table]
---

# Design document for a model group

Copy the template, fill in every section and remove the hints in brackets. Write "none" where a section does not apply,
so the reader sees that it was thought about. The `dbx-new-model` ref builds from this document, so it has to answer
everything that guide asks for.

## Template

````markdown
# Model group: [Name]

## Overview

- **Work:** [new group / more models in the group "x" / one more call on the model "x"]
- **Purpose:** [one or two sentences]
- **Who uses it:** [admins, signed-in users, members, visitors, scheduled jobs]
- **Existing models it touches:** [names]

## Models

### [ModelName]

- **What it is:** [one sentence]
- **Identity:** `firestoreModelIdentity([parentIdentity, ]'modelName', 'xx')`
- **Collection:** [root / subcollection of X / single document under X]
- **Document id:** [automatic / uid / fixed / vendor id / week / made of the keys of X and Y]
- **Archetype:** [slug and axes, and the tag if it needs one]
- **Collection group:** [no / yes, for this list: …]
- **Expected size:** [documents per parent, and how often they change]
- **Removed when:** [never / with its parent, by … / after n days, by …]

| Field | Name | Type | Factory | Notes |
|---|---|---|---|---|
| `n` | name | `string` | `firestoreString()` | |
| `cat` | createdAt | `Date` | `firestoreDate({ saveDefaultAsNow: true })` | |

**States:** [from -> to, who, what else happens]

**Roles:** `'publish' | GrantedReadRole | GrantedUpdateRole`

| Who | Roles in the API | Security rule |
|---|---|---|
| admin | all | get, list |
| [owner] | [read, update] | [get] |

| Call | Params | Checks | Who |
|---|---|---|---|
| create | [n, …] | [n: 1 to 100 characters] | [role] |
| update | [key, n?, …] | | |
| update:publish | [key] | [only from draft] | |

**Lists:** [each list in the UI: filter, sort, one parent or all]

## Hierarchy

```
Club (root, cl)
  ClubMember (subcollection, clm)
  ClubPrivate (single document, clp)
```

## Copies and server work

| What is written | From | How it stays in sync | Rebuilt by |
|---|---|---|---|
| [ClubWeek.c] | [Booking] | [flag-eventual, hourly job] | [function] |

## References to other groups

| Model and field | Points at | When the other one is deleted |
|---|---|---|

## Order of the work

[parents before children, and what can wait]

## Open questions

[what still has to be decided, and by whom]
````

## Check before you show it

**Names and structure**

- [ ] No collection name exists already in the output of `dbx_model_hierarchy`, or twice in the design.
- [ ] Every child has a parent, in this design or in the app.
- [ ] Every model needs to exist: it could not be a field of another one.
- [ ] It is clear who removes the documents of a subcollection when the parent goes.

**Fields**

- [ ] A model with an update call and a `uat` field says that the action sets it.
- [ ] A model that belongs to a user has the uid as id, or a `uid` or `o` field.
- [ ] Every filter and sort of a list is a field of the listed model.
- [ ] Every copied value has an owner that keeps it up to date.
- [ ] No list inside a document can grow without a limit.

**Access**

- [ ] The roles in the API and the security rule give the same people the same access.
- [ ] No document mixes fields for everyone with fields for a few.
- [ ] A list across all parents has a rule of its own, at least as strict as the nested one. See `dbx-firestore-rules`.
- [ ] A model that only the server writes has no create, update or delete call.

Then ask for a review. Once the design is approved, start with `dbx-new-model`, or with `dbx-new-model/group-checklist`
for a group.
