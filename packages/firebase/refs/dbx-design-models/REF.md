---
name: dbx-design-models
description: "How to design Firestore models on `@dereekb/firebase` before writing code: what to ask, whether data needs its own collection, root collection or subcollection, who may read it, collection names and field names, and the written design at the end. Sub-docs hold the common shapes (`collection-archetypes`), the questionnaire that finds one (`archetype-recommender`) and the design document (`output-template`)."
search: [design model, model group, data model, model spec, embed or collection, root or subcollection, collection name, field names, permissions, requirements]
---

# Design Firestore models

This guide takes a feature from "I want to build X" to a written design: the models, where each one lives, its fields,
who may read and change it, and its calls. It produces no code. The `dbx-new-model` ref builds from the result.

| Sub-doc | What is in it |
|---|---|
| `collection-archetypes` | The common shapes in detail: private data, groups with members, summaries, lifecycles, logs, vendor data |
| `archetype-recommender` | `dbx_model_archetype_recommend`: the questions it takes, worked examples, how to read the answer |
| `output-template` | The design document to fill in, and the checks before you hand it over |

Work through the four parts in order. In the samples, `my-firebase` is the app's model library, and `Club` is a group that
has members.

## 1. Look at what exists

- `dbx_model_hierarchy` lists every model of the app and of `@dereekb/firebase`, with its parent and its collection
  name. No new model may reuse one of these names.
- `dbx_model_lookup topic="Club"` shows the fields, enums and collection of one model.
- `dbx_model_api_list_app componentDir="components/my-firebase"` lists the calls the app has.
- `dbx_firestore_rules_scan` shows what a client may read today.
- `model/service.ts` in the model library has the roles of each model. Read one that is close to yours.

`@dereekb/firebase` already has models for notifications, uploaded files, calendars, note trees, form drafts, external
account connections and the state of a subsystem. Use one of those before you design your own.

## 2. Ask what is missing

Ask in rounds, and skip what you were already told.

**The feature.** What do people do with it? Who takes part: admins, signed-in users, members of a group, visitors, a
scheduled job? Which existing models does it touch?

**The models.** Propose a list. For each one, say what it is, whether it has a parent, and whether some of its data is
private. Agree on this list before you go on: a wrong list costs the most later.

**The use of each model.**

- Which calls does it need: create, read, update, delete, query, invoke?
- Does it have states? Who moves it from one to the next?
- Which lists does the UI show, filtered and sorted by what? A query needs its fields on the model itself.
- Is it listed across all parents, or only inside one?
- How many documents are there per parent, and how often do they change?

## 3. Decide the shape of each model

First fill in the questionnaire of `dbx_model_archetype_recommend` for each model. Then check its answer against the trees
below.

### Embed the data or give it a collection

```
Always read together with the parent, a few dozen entries at most,
and nobody lists, protects or changes one entry on its own?
  YES -> a field of the parent: one object, or an array of objects
  NO  -> its own model
```

`dbx-new-model/model-definition` helps to choose the field factory for an array.

### Root collection or subcollection

```
One document per user, about that user?
  YES -> root collection, the uid is the document id
  NO  -> Does it belong to exactly one parent, for good?
    YES -> Exactly one per parent?
      YES -> a single document under the parent
      NO  -> subcollection
    NO  -> One document per existing document, or per pair of them, in a list of its own?
      YES -> root collection, the id is made of their keys (`composite-key-root`)
      NO  -> root collection, with the keys of related documents in fields
```

- **The parent is part of the key.** A document cannot move to another parent. When it might, use a root collection and
  store the parent's key in a field.
- **Deleting a parent does not delete its subcollections.** Say in the design who removes them.
- **Give a subcollection a collection group** when something lists it across all parents. For a client that needs a
  security rule of its own, see `dbx-firestore-rules`. It can be added later without changing data.

### Who may read and change it

Access is written down twice: in `roleMapForModel` for the API, and in `firestore.rules` for what a client reads
directly. Choose one row, and write both columns into the design.

| Who | Roles in the API | Security rule |
|---|---|---|
| Admins only | `grantFullAccessIfAdmin` | the admin claim |
| The user it belongs to | `grantFullAccessIfAuthUserRelated` | the uid is the document id, or the `uid` field |
| The owner named in `o` | compare `o` with the caller's profile key | the same comparison |
| Members of a group | the caller's member document, or a claim | the same |
| Everyone once published | `read` when the field is true | the same field |
| Admins all, others some | `grantModelRolesIfAdmin` with a second role map | one condition for each |
| The server only | `serverOnly: true` | no rule |

- **A model with public and private fields becomes two documents.** A rule allows or denies a whole document, never a
  field.
- **A claim or a member document?** A claim costs nothing to check, but a signed-in user gets a new one only with the
  next token, which can take an hour. A member document counts at once, and each check in a rule is a billed read.

The code for each row is in `dbx-new-model/model-definition` under "Roles", the conditions are in `dbx-firestore-rules`.

### Collection names

The stored collection name is the last argument of `firestoreModelIdentity`. It is part of every key and every rule, and
it cannot change once there is data.

- A root collection gets 2 or 3 letters: `cl` for `Club`.
- A child starts with the name of its parent: `clm` for `ClubMember`, `clp` for `ClubPrivate`.
- Lowercase letters only. An `_` would break ids made of several keys.
- No name twice, not even under different parents: a collection group query finds every collection with that name.

### Field names

Firestore stores the field names in every document, so apps on `@dereekb/firebase` keep them short, and
`@dbxModelVariable` gives each one a readable name. Follow the group you add to. These are common:

| Field | Meaning | Factory |
|---|---|---|
| `n` | name | `firestoreString()` |
| `d` | description | `optionalFirestoreString()` |
| `s` | state | `firestoreEnum({ default })` |
| `o` | key of the owner | `firestoreModelKeyString` |
| `uid` | uid of the user | `firestoreUID()` |
| `cat` | created at | `firestoreDate({ saveDefaultAsNow: true })` |
| `uat` | updated at | `firestoreDate({ saveDefaultAsNow: true })` |
| `tz` | timezone | `firestoreString()` |

- **`saveDefaultAsNow` works only when the document is created.** An update leaves the field alone, so the server action
  has to set `uat` itself.
- A field that may be missing is `Maybe<T>` and gets the `optional…` factory.

## 4. Write the design down

Fill in the document in `output-template` and run its checks. Show it, change it until it is approved, then build it with
the `dbx-new-model` ref. For a whole group, start at `dbx-new-model/group-checklist`.

## Rules of thumb

- **Fewer models.** Split only when access, lifetime or queries differ.
- **Count the reads.** Every document read is billed. When a page needs five subcollections to show one line, plan a
  summary document.
- **Do not write one document from everywhere.** Many writes to the same document at once slow each other down and can
  fail. Collect the changes and let a scheduled job write the summary.
- **Store what you filter on.** Firestore cannot filter by a field of another document, so copy the value, and say in the
  design who keeps the copy up to date.
