---
description: "Using `dbx_model_archetype_recommend` to find the usual shape for a new Firestore model: which questions matter most, why a no must be answered too, how to read the answer (confidence, ties, add-ons, similar models), and three worked examples: data per user, a weekly summary and an archive."
search: [recommend archetype, model archetype, questionnaire, docIdSource, syncMode, similar models, tied archetypes]
---

# Find the shape of a model with the recommender

An archetype is a common shape of a model, such as "one private document per parent". `dbx_model_archetype_recommend`
takes a questionnaire about a planned model and returns the archetype that fits, what it means for the collection, and
models that already have it. Call it for each model once the list of models is agreed.

| Tool | Use it to |
|---|---|
| `dbx_model_archetype_recommend` | find the archetype for a planned model |
| `dbx_model_archetype_lookup slug="single-item-sub"` | read one archetype. `slug="list"` shows all |
| `dbx_model_archetype_search archetype="single-item-sub"` | list the models that have it |

`dbx_search` and `dbx_get` have the archetypes too, with ids such as `model-archetype/single-item-sub`.

## The questions that decide

Every question is optional. The first three weigh most, so answer them for every model.

| Question | Answers |
|---|---|
| `docIdSource`: what is the document id? | `auto`, `parent-id`, `user-uid`, `external-vendor-id`, `geo-key`, `bucket-code` (such as a week), `composite-flat-key` (made of other keys), `numeric-short-id`, `fixed` |
| `parentRelation`: what does it belong to? | `none`, `one-parent`, `many-parents`, `user-uid`, `external-vendor-id`, `region-key`, `district-key`, `composite-key` |
| `syncMode`: how does it stay correct? | see the table in `collection-archetypes` |
| `instancesPerParent` | `one`, `many` |
| `userRelation` | `none`, `owned-by-uid`, `uid-is-doc-id`, `references-user-key`, `external-vendor-id-is-doc-id` |
| `isDenormalization`, `isExternalMirror`, `isEventLog`, `isGroupRoot`, `isTreeNode`, `hasInheritance` | `true`, `false` |
| `hasSensitiveFields`, `hasLifecycleStates`, `hasArchiveCounterpart`, `needsFineGrainedPermissions` | `true`, `false` |
| `mutability` | `mutable`, `immutable` |

- **Answer a no with `false`, do not leave it out.** A question without an answer counts for nobody, so shapes you never
  meant stay in the race. The private document of a parent, with `docIdSource: "fixed"`, comes out as `model-tree-node`
  until `isTreeNode: false` is there.
- **`append-only` is for logs.** A model whose documents simply never change is `always-in-sync` and `immutable`.
- Four answers decide alone when they are `true`: `involvesFileUpload`, `sendsMessageToUser`,
  `isMultiCheckpointWorkflow` and `isSubsystemSingleton`. For those `@dereekb/firebase` has a model already.

Two more inputs stand beside the questionnaire. `scope="downstream"` lists only models of the app as similar ones.
`archetypeHint` shows the archetype you name instead of the best one, and tells you what speaks against it.

## Read the answer

- **Confidence** is the share of your answers that fit. More answers make it more useful, not higher.
- **Tied with** names an archetype within 0.10. Compare the two, answer another question and call again.
- **Shape** has the collection kind: `root`, `root-singleton`, `sub-collection` or `singleton-sub`, which is a single
  document under a parent. An axis marked as ambiguous is a choice for the design.
- **Field-level add-ons** come on top of the archetype. `single-item-sub:private` asks for a second document with the
  private fields.
- **Peer models** are the models to copy from. Open one with `dbx_model_lookup`.

## Example: data of a user

A profile, one per user, with some fields only the user may see.

```json
{
  "questionnaire": {
    "candidateName": "Profile",
    "docIdSource": "user-uid",
    "parentRelation": "user-uid",
    "userRelation": "uid-is-doc-id",
    "syncMode": "always-in-sync",
    "isDenormalization": false,
    "isExternalMirror": false,
    "hasSensitiveFields": true
  }
}
```

The answer is `user-keyed-entity-root`: a root collection with the uid as document id. The add-on
`single-item-sub:private` puts the private fields into a `ProfilePrivate` under it.

## Example: a weekly summary

The bookings of a club, counted per week by a scheduled job.

```json
{
  "questionnaire": {
    "candidateName": "ClubWeek",
    "docIdSource": "bucket-code",
    "parentRelation": "one-parent",
    "instancesPerParent": "many",
    "syncMode": "flag-eventual",
    "isDenormalization": true,
    "denormalizesFrom": ["booking"]
  }
}
```

The answer is `denormalised-aggregate` with `keying=bucket-code` and `syncMode=flag-eventual`: a subcollection with the
week as document id. With `parentRelation: "user-uid"` the key is marked as ambiguous. The week can be the id under the
user's document, or a root collection can use the uid and the week together. Decide by who lists it: all weeks of one
user, or one week of all users.

## Example: an archive

Finished bookings, moved out of the active list.

```json
{
  "questionnaire": {
    "candidateName": "BookingArchive",
    "docIdSource": "auto",
    "parentRelation": "one-parent",
    "instancesPerParent": "many",
    "syncMode": "always-in-sync",
    "mutability": "immutable",
    "isDenormalization": false,
    "hasArchiveCounterpart": true
  }
}
```

The answer is `sub-collection-entity` with the add-on `active-vs-archive-split`. With `syncMode: "append-only"` it would
be `reference-registry`, which is wrong here.
