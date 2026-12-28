---
description: "The common shapes of a Firestore model on `@dereekb/firebase`, each with when to use it, its structure, fields, access and pitfalls: private document of a parent, permission table, group with members, ids made of other keys, summaries and digests per parent or per week, how a copy stays in sync, state fields, workflow rows, logs, archives, data per user, and data of an outside system."
search: [archetype, private data, sensitive fields, group members, membership, permission table, composite key, summary document, weekly summary, digest, denormalize, sync flag, state machine, lifecycle, audit log, archive, vendor data, external id, webhook]
---

# Common shapes of a model

Each section names its archetype. `dbx_model_archetype_lookup` with that name has the reference entry, and
`dbx_model_archetype_search` lists models that have it. `dbx_model_archetype_recommend` finds the shape from your
answers, see `archetype-recommender`.

The samples continue a `Club` (`cl`) with members and bookings. The code around an interface, such as the document class
and the collection factory, is in `dbx-new-model/model-definition`.

## Tag the model with its archetype

The tools guess simple shapes from the code: a root model, a subcollection, a single document under a parent, a document
per user. Everything else needs a tag. Without one, a weekly summary counts as a plain subcollection, and nobody finds it
as an example for the next one:

```typescript
// club/club.week.ts
import { type YearWeekCode } from '@dereekb/date';

/**
 * Bookings of a club in one week. A scheduled job writes it.
 *
 * @dbxModel
 * @dbxModelRead permissions
 * @dbxModelArchetype denormalised-aggregate keying=bucket-code,syncMode=flag-eventual
 */
export interface ClubWeek {
  /**
   * The week, also the document id.
   *
   * @dbxModelVariable week
   */
  w: YearWeekCode;
  /**
   * @dbxModelVariable bookingCount
   */
  c: number;
}
```

A tag replaces the guess. Repeat it for a model with two archetypes.

## Private document of a parent

`single-item-sub`, `subPurpose=private`

**Use it when** some fields of a model are for fewer people than the rest. A security rule cannot hide a field, so the
fields need a document of their own.

- `Club` (`cl`) has what members see. `ClubPrivate` (`clp`) under it has the rest: internal notes, tokens, personal data.
- It is a subcollection with one document and a fixed id, made with `singleItemFirestoreCollection`.
- **Its rule must be stricter than the parent's.** A nested document gets nothing from the rule of its parent.
- Write both in one transaction when they have to agree.

The same shape fits other data that is one per parent, with another `subPurpose`:

| `subPurpose` | For | Why not a field of the parent |
|---|---|---|
| `config` | settings only admins change | who may write differs |
| `state` | progress of a background job | it changes often, and each change would reach every reader of the parent |
| `permission` | roles given one by one | see the next section |
| `summary`, `member-summary` | counts over the children | written by the server, see "Summary of the children" |

## Permission table

`single-item-sub`, `subPurpose=permission`

**Use it when** people get rights one by one on an entity, and neither ownership nor membership explains them. If a role
on the member document is enough, stop there.

```typescript
// club/club.permission.ts
import { firestoreModelKeyGrantedRoleArrayMap, type FirestoreModelKeyGrantedRoleArrayMap, snapshotConverterFunctions } from '@dereekb/firebase';

export type ClubPermissionRole = 'book' | 'invite' | 'manage';

/**
 * Roles given on a club, by the key of who has them.
 *
 * @dbxModel
 * @dbxModelRead admin-only
 */
export interface ClubPermissionTable {
  /**
   * @dbxModelVariable roles
   */
  r: FirestoreModelKeyGrantedRoleArrayMap<ClubPermissionRole>;
}

export const clubPermissionTableConverter = snapshotConverterFunctions<ClubPermissionTable>({
  // { 'pr/<uid>': ['book', 'invite'] }
  fields: { r: firestoreModelKeyGrantedRoleArrayMap<ClubPermissionRole>() }
});
```

- `roleMapForModel` of the club reads the table, one more read for each check.
- Only admins write it, or it gives rights to whoever can.
- "All clubs this person may manage" cannot be asked of a map. If the UI needs that list, use member documents.

## Group with members

`group-root`, `group-member`, and `single-item-sub` with `subPurpose=member-summary`

**Use it when** users belong to an organization, a team or a club, and each has a role in it.

- `Club` (`cl`), the root. Tag it with `@dbxModelOrganizationalGroupRoot`.
- `ClubMember` (`clm`), a subcollection with one document per user. **The uid is the document id.** Then a user cannot
  be in it twice, and a rule can check membership with one `exists()`.
- `ClubMemberSummary` (`clms`), a single document with the counts, only if a page shows them.

```typescript
// club/club.member.ts
import { firestoreDate, firestoreEnum, firestoreString, firestoreUID, snapshotConverterFunctions, type UserRelated, type UserRelatedById } from '@dereekb/firebase';

export type ClubMemberRole = 'admin' | 'member';

/**
 * A user in a club.
 *
 * @dbxModel
 * @dbxModelRead permissions
 * @dbxModelArchetype group-member
 */
export interface ClubMember extends UserRelated, UserRelatedById {
  /**
   * Name of the user, copied from the profile.
   *
   * @dbxModelVariable name
   */
  n: string;
  /**
   * @dbxModelVariable role
   */
  r: ClubMemberRole;
  /**
   * @dbxModelVariable createdAt
   */
  cat: Date;
}

export const clubMemberConverter = snapshotConverterFunctions<ClubMember>({
  fields: {
    uid: firestoreUID(),
    n: firestoreString(),
    r: firestoreEnum<ClubMemberRole>({ default: 'member' }),
    cat: firestoreDate({ saveDefaultAsNow: true })
  }
});
```

- **Store `uid` as a field too.** "All clubs of this user" is a collection group query, and that filters on a field.
- The copied name goes out of date when the profile changes. Say in the design who updates it.
- Who changes the role? A member who may update the own document must not be able to change `r`. The API decides that.

## A document per key or pair of keys

`composite-key-root`

**Use it when** there is one document per existing document, or per pair of them, and it has to be found and listed at the
root. Examples: the settings of a club in one season, or a mailbox for any model, as `NotificationBox` does it.

The document id is built from the keys, so the document is found without a query and cannot exist twice:

```typescript
// club/club.season.id.ts
import { type FirestoreModelKey, inferKeyFromTwoWayFlatFirestoreModelKey, twoWayFlatFirestoreModelKey } from '@dereekb/firebase';

// 'cl/abc' and 'se/2026' become 'cl_abc_se_2026'
export function clubSeasonId(clubKey: FirestoreModelKey, seasonKey: FirestoreModelKey) {
  return twoWayFlatFirestoreModelKey(`${clubKey}/${seasonKey}`);
}

// 'cl_abc_se_2026' becomes 'cl/abc/se/2026'
export const readClubSeasonId = inferKeyFromTwoWayFlatFirestoreModelKey;
```

- **The way back works only when no id contains `_`.** It turns every `_` into a `/`.
- `flatFirestoreModelKey` drops the slashes and has no way back. Use it when the keys are fields as well.
- Store each key as a field when lists filter by it. An id cannot be searched by its second half.
- Tag it: `@dbxModelCompositeKey from=Club,Season encoding=two-way`, next to `@dbxModelArchetype composite-key-root`.

## Summary of the children

`single-item-sub` with `subPurpose=summary`, or `denormalised-aggregate`

**Use it when** a page shows counts, totals or a short list that would take many reads to put together.

| You need | Shape | Document id |
|---|---|---|
| one summary per parent | `single-item-sub`, `subPurpose=summary` | fixed |
| one per parent and week, day or month | `denormalised-aggregate`, `keying=bucket-code` | the period, such as `202652` |
| one per item, flattened for fast lists (a digest) | `denormalised-aggregate`, `keying=parent-id` | the id of the item |
| one per pair, listed across all parents | `denormalised-aggregate`, `keying=composite-flat-key` | both keys |
| one for a whole root collection | `root-singleton-aggregate` | fixed |

- **Only the server writes it.** It gets no create, update or delete call.
- It can be wrong for a while. Decide how long that is acceptable, then choose how it is kept in sync.
- It has to be possible to build it again from its sources. Plan that function from the start, you will need it.
- For a week, `yearWeekCode(date)` of `@dereekb/date` gives the number: week 52 of 2026 is `202652`. The document id is
  that number as text. Store it in a field too, so that a query can sort by it.
- A week starts at a different moment in each timezone, and `yearWeekCode` takes that of the machine. For the week of the
  club, use `yearWeekCodeFromDate(date, timezone)`.
- A summary with a list in it has the size limit of a document, 1 MiB. Count what a large club would put in.

First ask whether you need one: Firestore can count and add up the results of a query without a summary. That costs far
less than reading the documents, and is enough for a number that is rarely shown.

## How a copy stays in sync

Every model has a sync mode. For a copy of other data it is the most important choice:

| Sync mode | How it stays correct | Use it when |
|---|---|---|
| `always-in-sync` | it is the source itself, or changes in the same transaction | the default |
| `trigger-eventual` | a Firestore trigger on the source updates it | few writes, and it should follow within seconds |
| `flag-eventual` | the source gets a flag, a scheduled job handles the flagged documents | many writes to one target, or work that may fail and has to be tried again |
| `scheduled-rebuild` | a scheduled job builds it anew | reports, where hours do not matter |
| `append-only` | it never changes | logs |
| `pull-on-demand` | the code that needs it reads and updates it | the state of a job |
| `external-bidirectional` | a webhook writes in, a scheduled job writes out | data shared with an outside system |

For `flag-eventual`, the flag is a field of the **source**:

```typescript
// club/booking.ts
import { firestoreDate, optionalFirestoreBoolean, snapshotConverterFunctions } from '@dereekb/firebase';
import { type Maybe, type NeedsSyncBoolean } from '@dereekb/util';

/**
 * @dbxModel
 * @dbxModelRead permissions
 */
export interface Booking {
  /**
   * @dbxModelVariable startsAt
   */
  sat: Date;
  /**
   * True while the week of this booking has to be counted again.
   *
   * @dbxModelVariable needsWeekSync
   * @dbxModelVariableSyncFlag ClubWeek
   */
  ws?: Maybe<NeedsSyncBoolean>;
}

export const bookingConverter = snapshotConverterFunctions<Booking>({
  fields: {
    sat: firestoreDate(),
    ws: optionalFirestoreBoolean({ dontStoreIf: false })
  }
});
```

- Every action that changes the booking sets the flag in the same write.
- The job queries `ws == true`, updates the week, and clears the flag. It must give the same result when it runs twice.

## State field

`state-machine-item`, an add-on to any shape

**Use it when** a document goes through states, such as draft, published and archived. The state is a field of the model,
not a model.

```typescript
// club/club.state.ts
import { firestoreEnum, snapshotConverterFunctions } from '@dereekb/firebase';

export enum ClubState {
  DRAFT = 0,
  OPEN = 1,
  CLOSED = 2
}

export interface ClubWithState {
  /**
   * @dbxModelVariable state
   */
  s: ClubState;
}

export const clubStateConverter = snapshotConverterFunctions<ClubWithState>({
  fields: { s: firestoreEnum<ClubState>({ default: ClubState.DRAFT }) }
});
```

- **Store the state even when it is the default.** `optionalFirestoreEnum({ dontStoreIf: ClubState.DRAFT })` saves a few
  bytes and stores `null` instead. A query for drafts then finds nothing, and the field reads as missing.
- Never give a stored number a new meaning. Add new states at the end.
- Change the state through its own call, such as `update:publish`, which checks that the step is allowed.
- List the steps in the design: from, to, who, and what else happens (a notification, a summary).

## Rows of work, logs and archives

Three shapes for many small documents under a parent:

| Shape | A row is | Changes? |
|---|---|---|
| `lifecycle-item` | a piece of work with its own state, such as one step of an import | yes, until it is done |
| `audit-log` | something that happened | never |
| `active-vs-archive-split` | a finished document, moved to a second subcollection | not after the move |

- A log grows forever. Say in the design how long rows are kept, and who deletes them.
- Add an archive only when finished documents get in the way of the active list. A filter on the state is enough for a
  long time, because Firestore bills the documents a query returns, not those it skips.
- Moving means create and delete in one transaction. The key changes, so nothing may point at the old one.

## Data per user

`user-keyed-entity-root`, `user-keyed-index-root`

**Use it when** there is one document per user. The uid is the document id in a root collection, and the interface
extends `UserRelatedById`.

- `user-keyed-entity-root` is the source of its data, such as a profile or a user's settings.
- `user-keyed-index-root` is a copy, such as a list of everything a user may open. It is a summary, so it needs a sync
  mode.

Many documents per user are something else: a subcollection of the profile, or a root collection with the profile's key
in `o`.

## Data of an outside system

`external-id-keyed-entity-root`, `external-mirror`

**Ask who owns the data.** The app keeps its own facts about a record of the vendor: use `external-id-keyed-entity-root`,
with the vendor's id as document id. The document is only a copy of what the vendor sent: use `external-mirror`.

- The vendor's id as document id makes a webhook that arrives twice harmless.
- Check the ids first. A document id has no `/`, is not `.` or `..`, and has no `__` at both ends.
- Keep tokens in a document only the server reads (`serverOnly: true`).
- Accounts that users connect themselves are already in `@dereekb/firebase`, as `UserExternalConnection`.

## When you do not need a model

| The feature | Use |
|---|---|
| Upload a file and process it | `StorageFile` with a new purpose (`storagefile-purpose`) |
| Send a message to a user | `Notification` with a new template type (`notification-template`) |
| Work in several steps, with waiting and retries | a notification task (`notification-task`) |
| Remember the state of one subsystem | `SystemState` with a new type (`system-state-singleton`) |

These are registered in code and bring their own collections, rules and jobs. The archetype entry of each one names the
tools that check the wiring.
