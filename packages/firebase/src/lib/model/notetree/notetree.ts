import { type Maybe, KeyValueTypleValueFilter } from '@dereekb/util';
import { type GrantedReadRole } from '@dereekb/model';
import {
  AbstractFirestoreDocument,
  AbstractFirestoreDocumentWithParent,
  type CollectionGroup,
  type CollectionReference,
  type FirebaseAuthUserId,
  type FirestoreCollection,
  type FirestoreCollectionGroup,
  type FirestoreCollectionWithParent,
  type FirestoreContext,
  type FirestoreModelKey,
  firestoreArray,
  firestoreDate,
  firestoreMap,
  firestoreModelIdentity,
  firestoreModelKeyString,
  firestoreString,
  optionalFirestoreDate,
  optionalFirestoreString,
  snapshotConverterFunctions
} from '../../common';
import { type NoteTreeId, type NoteTreeKey, type NoteTreeNoteTypeCode, type NoteTreePackedSubjects, type NoteTreePeriodCode, type NoteTreeSubjectKey, type NoteTreeSubjectKeyPrefix, inferNoteTreeOwnerKey, noteTreeIdForOwner } from './notetree.id';

/**
 * @module notetree
 *
 * Defines the NoteTree Firestore model: sparse notes attached to arbitrary "subject" models, grouped under an "owner"
 * model that is the access boundary.
 *
 * - **Tree** `nt/{noteTreeId}`: the root. Its id is the owner's two-way flat key (`gb/abc` → `gb_abc`), so security rules
 *   recover the owner's ids by splitting the `{noteTree}` path variable on `_` — no `get()` of the root and no
 *   `resource.data`, which lets any query inside one tree pass without extra filters.
 * - **Period index** `nt/{id}/ntp/{periodCode}`: which subjects have notes, per note type, as packed strings. Never holds
 *   note text. Answers "which of these subjects have notes?" with one read per period.
 * - **Notes** `nt/{id}/ntn/{noteId}`: one document per note, flat under the tree, queried by subject (`m`) or period (`p`).
 *
 * Writes are server-only: each note create/delete and its period entry change happen in one transaction. Clients read
 * straight from Firestore under rules each app writes for itself.
 *
 * **Limits and invariants.**
 * - One tree per owner, and every note type in a tree shares the same readers.
 * - Owner keys may not contain `_` in any segment.
 * - Subject ids (a subject key's last segment) may not contain `,` `:` or `.`.
 * - At most 9 note types per tree, each with a single-character `[a-zA-Z0-9]` code.
 * - `gk` is fixed when the tree is initialized and is never resynced. The period config is fixed per tree: changing it
 *   later strands old periods (notes keep their `p`).
 * - A subject's period comes from the subject's creation date, which never changes, so notes never move between periods.
 * - A period doc holds at most about 900k characters of packed data, and takes one write per note create or delete in
 *   its tree and period. Firestore sustains about one write per second per document, far above human note-writing rates.
 * - Every count change and its note write happen in one transaction. Updates never touch the period doc.
 */

// MARK: NoteTree
/**
 * Model identity for the NoteTree collection (collection name: `nt`).
 */
export const noteTreeIdentity = /* @__PURE__ */ firestoreModelIdentity('noteTree', 'nt');

/**
 * Root of the notes attached to the subjects of one owner model. The tree is the access boundary: every note type in
 * it has the same readers.
 *
 * The document id is the owner's two-way flat key (see {@link noteTreeIdForOwner}). The root exists because the model
 * API refuses a missing document; `initializeNoteTree` creates it idempotently.
 *
 * @dbxModel
 * @dbxModelRead permissions
 * @dbxModelCompositeKey from=* encoding=two-way
 */
export interface NoteTree {
  /**
   * Key of the owner model. Redundant with the id; the source of truth for the copies on period and note docs.
   *
   * @dbxModelVariable ownerKey
   */
  o: FirestoreModelKey;
  /**
   * Optional ancestor key set by the app's `loadOwner` hook when the tree is initialized. Copied to every period and
   * note doc so a group-wide view above the owner can query the period index by it. Never resynced.
   *
   * @dbxModelVariable groupKey
   */
  gk?: Maybe<FirestoreModelKey>;
  /**
   * When the tree was initialized.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
}

/**
 * Permission roles for a NoteTree.
 *
 * - `read` mirrors the app's security rules; the rules enforce real client reads.
 * - `createNote` adds notes and upserts single-mode notes. Editing and deleting follow each type's policy.
 * - `manageNotes` edits or deletes any author's note wherever the type's policy is not `none`.
 */
export type NoteTreeRoles = GrantedReadRole | 'createNote' | 'manageNotes';

/**
 * Firestore document wrapper for a {@link NoteTree}.
 */
export class NoteTreeDocument extends AbstractFirestoreDocument<NoteTree, NoteTreeDocument, typeof noteTreeIdentity> {
  get modelIdentity() {
    return noteTreeIdentity;
  }

  /**
   * Key of the owner model, decoded from the document id.
   *
   * @returns The owner key.
   */
  get ownerKey(): FirestoreModelKey {
    return inferNoteTreeOwnerKey(this.id);
  }
}

/**
 * Snapshot converter for {@link NoteTree} documents.
 */
export const noteTreeConverter = snapshotConverterFunctions<NoteTree>({
  fields: {
    o: firestoreModelKeyString,
    gk: optionalFirestoreString(),
    cat: firestoreDate({ saveDefaultAsNow: true })
  }
});

/**
 * Returns the full {@link NoteTreeKey} of the tree owned by the given model.
 *
 * @param ownerKey - The owner's model key.
 * @returns The tree's key.
 * @throws {Error} When the owner key is not a valid NoteTree owner key.
 *
 * @example
 * ```ts
 * noteTreeKeyForOwner('gb/abc'); // 'nt/gb_abc'
 * ```
 */
export function noteTreeKeyForOwner(ownerKey: FirestoreModelKey): NoteTreeKey {
  return `${noteTreeIdentity.collectionName}/${noteTreeIdForOwner(ownerKey)}`;
}

/**
 * Returns the raw Firestore CollectionReference for the NoteTree collection.
 *
 * @param context - The Firestore context to use.
 * @returns The CollectionReference for NoteTree documents.
 */
export function noteTreeCollectionReference(context: FirestoreContext): CollectionReference<NoteTree> {
  return context.collection(noteTreeIdentity.collectionName);
}

/**
 * Typed FirestoreCollection for {@link NoteTree} documents.
 */
export type NoteTreeFirestoreCollection = FirestoreCollection<NoteTree, NoteTreeDocument>;

/**
 * Creates a fully configured {@link NoteTreeFirestoreCollection}.
 *
 * @param firestoreContext - The Firestore context to use.
 * @returns A configured NoteTreeFirestoreCollection.
 *
 * @example
 * ```ts
 * const collection = noteTreeFirestoreCollection(firestoreContext);
 * const tree = collection.documentAccessor().loadDocumentForId(noteTreeIdForOwner(guestbookDocument.key));
 * ```
 */
export function noteTreeFirestoreCollection(firestoreContext: FirestoreContext): NoteTreeFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: noteTreeIdentity,
    converter: noteTreeConverter,
    collection: noteTreeCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NoteTreeDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: NoteTreePeriod
/**
 * Identity for {@link NoteTreePeriod} documents. Subcollection of {@link NoteTree}. Collection name: `ntp`.
 */
export const noteTreePeriodIdentity = /* @__PURE__ */ firestoreModelIdentity(noteTreeIdentity, 'noteTreePeriod', 'ntp');

/**
 * Packed subject lists of a period, keyed by note type code.
 */
export type NoteTreePeriodSubjectsByType = Record<NoteTreeNoteTypeCode, NoteTreePackedSubjects>;

/**
 * Index of which subjects have notes in one period of a tree, per note type. Never holds note text.
 *
 * The document id is the period's {@link NoteTreePeriodCode} (same as `p`). Decode it with `expandNoteTreePeriod`.
 *
 * Subjects are stored as packed strings rather than maps keyed by subject id, because Firestore indexes every map key
 * and caps a document at 40,000 index entries. Apps should also exempt the packed fields from indexing by copying these
 * entries into their `firestore.indexes.json` `fieldOverrides`:
 *
 * ```json
 * { "collectionGroup": "ntp", "fieldPath": "g", "ttl": false, "indexes": [] },
 * { "collectionGroup": "ntp", "fieldPath": "k", "ttl": false, "indexes": [] }
 * ```
 *
 * Takes one write per note create or delete in its tree and period (about one write per second sustained).
 *
 * @dbxModel
 * @dbxModelRead permissions
 */
export interface NoteTreePeriod {
  /**
   * Key of the owner model. Copied from the tree.
   *
   * @dbxModelVariable ownerKey
   */
  o: FirestoreModelKey;
  /**
   * The tree's optional group key. Copied from the tree; lets a collection-group query list periods across owners.
   *
   * @dbxModelVariable groupKey
   */
  gk?: Maybe<FirestoreModelKey>;
  /**
   * The period code. Matches the document id.
   *
   * @dbxModelVariable periodCode
   */
  p: NoteTreePeriodCode;
  /**
   * Append-only table of subject key prefixes (e.g. `['gb/abc/gbe']`). Packed entries reference it by index, so it is
   * never sorted or deduplicated after the fact.
   *
   * @dbxModelVariable keyPrefixes
   */
  k: NoteTreeSubjectKeyPrefix[];
  /**
   * Packed subjects with notes, keyed by note type code.
   *
   * @dbxModelVariable subjectsByType
   */
  g: NoteTreePeriodSubjectsByType;
}

/**
 * Permission roles for a NoteTreePeriod. Derived from the parent tree's `read`.
 */
export type NoteTreePeriodRoles = GrantedReadRole;

/**
 * Firestore document wrapper for a {@link NoteTreePeriod}.
 */
export class NoteTreePeriodDocument extends AbstractFirestoreDocumentWithParent<NoteTree, NoteTreePeriod, NoteTreePeriodDocument, typeof noteTreePeriodIdentity> {
  get modelIdentity() {
    return noteTreePeriodIdentity;
  }

  /**
   * Id of the parent tree.
   *
   * @returns The parent tree's id.
   */
  get noteTreeId(): NoteTreeId {
    return this.parent.id;
  }

  /**
   * Key of the owner model, decoded from the parent tree's id.
   *
   * @returns The owner key.
   */
  get ownerKey(): FirestoreModelKey {
    return inferNoteTreeOwnerKey(this.noteTreeId);
  }
}

/**
 * Snapshot converter for {@link NoteTreePeriod} documents.
 */
export const noteTreePeriodConverter = snapshotConverterFunctions<NoteTreePeriod>({
  fields: {
    o: firestoreModelKeyString,
    gk: optionalFirestoreString(),
    p: firestoreString(),
    k: firestoreArray<NoteTreeSubjectKeyPrefix>({ default: () => [] }),
    g: firestoreMap<NoteTreePackedSubjects, NoteTreeNoteTypeCode>({ mapFilter: KeyValueTypleValueFilter.EMPTY })
  }
});

/**
 * Creates a factory that produces {@link NoteTreePeriod} subcollection references for a given tree.
 *
 * @param context - Firestore context to create subcollection references from.
 * @returns A factory that creates collection references for a given NoteTree parent.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function noteTreePeriodCollectionReferenceFactory(context: FirestoreContext): (noteTree: NoteTreeDocument) => CollectionReference<NoteTreePeriod> {
  return (noteTree: NoteTreeDocument) => {
    return context.subcollection(noteTree.documentRef, noteTreePeriodIdentity.collectionName);
  };
}

/**
 * Typed Firestore subcollection for {@link NoteTreePeriod} documents under a {@link NoteTree}.
 */
export type NoteTreePeriodFirestoreCollection = FirestoreCollectionWithParent<NoteTreePeriod, NoteTree, NoteTreePeriodDocument, NoteTreeDocument>;

/**
 * Factory that creates a {@link NoteTreePeriodFirestoreCollection} for a given tree.
 */
export type NoteTreePeriodFirestoreCollectionFactory = (parent: NoteTreeDocument) => NoteTreePeriodFirestoreCollection;

/**
 * Creates a {@link NoteTreePeriodFirestoreCollectionFactory} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection factory to.
 * @returns A factory that creates typed subcollections of NoteTreePeriod documents.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function noteTreePeriodFirestoreCollectionFactory(firestoreContext: FirestoreContext): NoteTreePeriodFirestoreCollectionFactory {
  const factory = noteTreePeriodCollectionReferenceFactory(firestoreContext);

  return (parent: NoteTreeDocument) => {
    return firestoreContext.firestoreCollectionWithParent({
      modelIdentity: noteTreePeriodIdentity,
      converter: noteTreePeriodConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new NoteTreePeriodDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
  };
}

/**
 * Creates a collection group reference for querying {@link NoteTreePeriod} documents across every tree.
 *
 * @param context - Firestore context to create the collection group reference from.
 * @returns A collection group of NoteTreePeriod documents.
 */
export function noteTreePeriodCollectionReference(context: FirestoreContext): CollectionGroup<NoteTreePeriod> {
  return context.collectionGroup(noteTreePeriodIdentity.collectionName);
}

/**
 * Typed collection group for querying {@link NoteTreePeriod} documents across every tree.
 */
export type NoteTreePeriodFirestoreCollectionGroup = FirestoreCollectionGroup<NoteTreePeriod, NoteTreePeriodDocument>;

/**
 * Creates a typed {@link NoteTreePeriodFirestoreCollectionGroup} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection group to.
 * @returns A typed collection group of NoteTreePeriod documents.
 */
export function noteTreePeriodFirestoreCollectionGroup(firestoreContext: FirestoreContext): NoteTreePeriodFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: noteTreePeriodIdentity,
    converter: noteTreePeriodConverter,
    queryLike: noteTreePeriodCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NoteTreePeriodDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: NoteTreeNote
/**
 * Identity for {@link NoteTreeNote} documents. Subcollection of {@link NoteTree}. Collection name: `ntn`.
 */
export const noteTreeNoteIdentity = /* @__PURE__ */ firestoreModelIdentity(noteTreeIdentity, 'noteTreeNote', 'ntn');

/**
 * One note attached to a subject, stored flat under its tree.
 *
 * Single-mode notes use the deterministic id from `noteTreeSingleNoteId`; thread notes use auto ids. Query a tree's
 * notes by subject (`m`) or by period (`p`, optionally with `t`).
 *
 * Apps should exempt the body from indexing by copying this entry into their `firestore.indexes.json` `fieldOverrides`:
 *
 * ```json
 * { "collectionGroup": "ntn", "fieldPath": "b", "ttl": false, "indexes": [] }
 * ```
 *
 * @dbxModel
 * @dbxModelRead permissions
 */
export interface NoteTreeNote {
  /**
   * Key of the subject this note is attached to.
   *
   * @dbxModelVariable subjectKey
   */
  m: NoteTreeSubjectKey;
  /**
   * The note type code.
   *
   * @dbxModelVariable noteType
   */
  t: NoteTreeNoteTypeCode;
  /**
   * The period this note is indexed under. Computed from the subject's creation date when the note is created and
   * never changed afterwards.
   *
   * @dbxModelVariable periodCode
   */
  p: NoteTreePeriodCode;
  /**
   * Key of the owner model. Copied from the tree.
   *
   * @dbxModelVariable ownerKey
   */
  o: FirestoreModelKey;
  /**
   * The tree's optional group key. Copied from the tree.
   *
   * @dbxModelVariable groupKey
   */
  gk?: Maybe<FirestoreModelKey>;
  /**
   * The note's text.
   *
   * @dbxModelVariable body
   */
  b: string;
  /**
   * Optional event date of the subject (e.g. the day a job happens), for filtering. Written from the app's
   * `loadSubject().eventDate` on every note write, and resynced with `syncNoteTreeSubjectEventDate`.
   *
   * @dbxModelVariable subjectEventDate
   */
  d?: Maybe<Date>;
  /**
   * When the note was created.
   *
   * @dbxModelVariable createdAt
   */
  cat: Date;
  /**
   * The note's author.
   *
   * @dbxModelVariable createdBy
   */
  cby: FirebaseAuthUserId;
  /**
   * When the note was last changed. Equals `cat` on create.
   *
   * @dbxModelVariable updatedAt
   */
  uat: Date;
  /**
   * Who last changed the note. Equals `cby` on create.
   *
   * @dbxModelVariable updatedBy
   */
  uby: FirebaseAuthUserId;
}

/**
 * Permission roles for a NoteTreeNote. Derived from the parent tree's `read`.
 */
export type NoteTreeNoteRoles = GrantedReadRole;

/**
 * Firestore document wrapper for a {@link NoteTreeNote}.
 */
export class NoteTreeNoteDocument extends AbstractFirestoreDocumentWithParent<NoteTree, NoteTreeNote, NoteTreeNoteDocument, typeof noteTreeNoteIdentity> {
  get modelIdentity() {
    return noteTreeNoteIdentity;
  }

  /**
   * Id of the parent tree.
   *
   * @returns The parent tree's id.
   */
  get noteTreeId(): NoteTreeId {
    return this.parent.id;
  }

  /**
   * Key of the owner model, decoded from the parent tree's id.
   *
   * @returns The owner key.
   */
  get ownerKey(): FirestoreModelKey {
    return inferNoteTreeOwnerKey(this.noteTreeId);
  }
}

/**
 * Snapshot converter for {@link NoteTreeNote} documents.
 */
export const noteTreeNoteConverter = snapshotConverterFunctions<NoteTreeNote>({
  fields: {
    m: firestoreModelKeyString,
    t: firestoreString(),
    p: firestoreString(),
    o: firestoreModelKeyString,
    gk: optionalFirestoreString(),
    b: firestoreString(),
    d: optionalFirestoreDate(),
    cat: firestoreDate({ saveDefaultAsNow: true }),
    cby: firestoreString(),
    uat: firestoreDate({ saveDefaultAsNow: true }),
    uby: firestoreString()
  }
});

/**
 * Creates a factory that produces {@link NoteTreeNote} subcollection references for a given tree.
 *
 * @param context - Firestore context to create subcollection references from.
 * @returns A factory that creates collection references for a given NoteTree parent.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function noteTreeNoteCollectionReferenceFactory(context: FirestoreContext): (noteTree: NoteTreeDocument) => CollectionReference<NoteTreeNote> {
  return (noteTree: NoteTreeDocument) => {
    return context.subcollection(noteTree.documentRef, noteTreeNoteIdentity.collectionName);
  };
}

/**
 * Typed Firestore subcollection for {@link NoteTreeNote} documents under a {@link NoteTree}.
 */
export type NoteTreeNoteFirestoreCollection = FirestoreCollectionWithParent<NoteTreeNote, NoteTree, NoteTreeNoteDocument, NoteTreeDocument>;

/**
 * Factory that creates a {@link NoteTreeNoteFirestoreCollection} for a given tree.
 */
export type NoteTreeNoteFirestoreCollectionFactory = (parent: NoteTreeDocument) => NoteTreeNoteFirestoreCollection;

/**
 * Creates a {@link NoteTreeNoteFirestoreCollectionFactory} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection factory to.
 * @returns A factory that creates typed subcollections of NoteTreeNote documents.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function noteTreeNoteFirestoreCollectionFactory(firestoreContext: FirestoreContext): NoteTreeNoteFirestoreCollectionFactory {
  const factory = noteTreeNoteCollectionReferenceFactory(firestoreContext);

  return (parent: NoteTreeDocument) => {
    return firestoreContext.firestoreCollectionWithParent({
      modelIdentity: noteTreeNoteIdentity,
      converter: noteTreeNoteConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new NoteTreeNoteDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
  };
}

/**
 * Creates a collection group reference for querying {@link NoteTreeNote} documents across every tree.
 *
 * @param context - Firestore context to create the collection group reference from.
 * @returns A collection group of NoteTreeNote documents.
 */
export function noteTreeNoteCollectionReference(context: FirestoreContext): CollectionGroup<NoteTreeNote> {
  return context.collectionGroup(noteTreeNoteIdentity.collectionName);
}

/**
 * Typed collection group for querying {@link NoteTreeNote} documents across every tree.
 */
export type NoteTreeNoteFirestoreCollectionGroup = FirestoreCollectionGroup<NoteTreeNote, NoteTreeNoteDocument>;

/**
 * Creates a typed {@link NoteTreeNoteFirestoreCollectionGroup} bound to the given Firestore context.
 *
 * @param firestoreContext - Firestore context to bind the collection group to.
 * @returns A typed collection group of NoteTreeNote documents.
 */
export function noteTreeNoteFirestoreCollectionGroup(firestoreContext: FirestoreContext): NoteTreeNoteFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: noteTreeNoteIdentity,
    converter: noteTreeNoteConverter,
    queryLike: noteTreeNoteCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new NoteTreeNoteDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: Collections
/**
 * Abstract base providing access to the NoteTree collections.
 *
 * Implement this in your app module to wire up the collections for dependency injection.
 *
 * @dbxModelGroup NoteTree
 */
export abstract class NoteTreeFirestoreCollections {
  abstract readonly noteTreeCollection: NoteTreeFirestoreCollection;
  abstract readonly noteTreePeriodCollectionFactory: NoteTreePeriodFirestoreCollectionFactory;
  abstract readonly noteTreePeriodCollectionGroup: NoteTreePeriodFirestoreCollectionGroup;
  abstract readonly noteTreeNoteCollectionFactory: NoteTreeNoteFirestoreCollectionFactory;
  abstract readonly noteTreeNoteCollectionGroup: NoteTreeNoteFirestoreCollectionGroup;
}

/**
 * Union of all NoteTree-related model identity types.
 */
export type NoteTreeTypes = typeof noteTreeIdentity | typeof noteTreePeriodIdentity | typeof noteTreeNoteIdentity;
