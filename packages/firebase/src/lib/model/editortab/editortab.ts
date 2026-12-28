import { type GrantedReadRole } from '@dereekb/model';
import { type JSONEncodedString, type Maybe, type Milliseconds } from '@dereekb/util';
import { type DbxEditorTabId, type DbxEditorTabQuestionId } from '@dereekb/util/editor-tab';
import {
  AbstractFirestoreDocument,
  type CollectionReference,
  copyUserRelatedDataAccessorFactoryFunction,
  firestoreArray,
  type FirestoreCollection,
  type FirestoreContext,
  firestoreDate,
  firestoreModelIdentity,
  firestoreNumber,
  firestoreObjectArray,
  firestoreString,
  firestoreUID,
  optionalFirestoreDate,
  optionalFirestoreString,
  snapshotConverterFunctions
} from '../../common';
import { type UserRelated, type UserRelatedById } from '../user';

// MARK: Collections
/**
 * Abstract base providing access to the EditorTab collections.
 *
 * Implement this in your app module to wire up the collections for dependency injection.
 *
 * @dbxModelGroup EditorTab
 */
export abstract class EditorTabFirestoreCollections {
  abstract readonly editorTabUserCollection: EditorTabUserFirestoreCollection;
  abstract readonly editorTabAskCollection: EditorTabAskFirestoreCollection;
}

/**
 * Union of all EditorTab-related model identity types.
 */
export type EditorTabTypes = typeof editorTabUserIdentity | typeof editorTabAskIdentity;

// MARK: EditorTabUser
export const editorTabUserIdentity = firestoreModelIdentity('editorTabUser', 'etu');

/**
 * One open page that lets an agent look into it.
 *
 * @dbxModelSubObject
 */
export interface EditorTabUserPage {
  /**
   * The name of this visit of the page. The page makes it.
   *
   * @dbxModelVariable tab
   */
  t: DbxEditorTabId;
  /**
   * The title of the page.
   *
   * @dbxModelVariable title
   */
  n: string;
  /**
   * When the page counts as gone, if it does not say hello again before.
   *
   * @dbxModelVariable overAt
   */
  e: Date;
}

/**
 * One question that the pages have not answered yet.
 *
 * @dbxModelSubObject
 */
export interface EditorTabUserQuestion {
  /**
   * The id of the question: `<ask>-<count>`.
   *
   * @dbxModelVariable id
   */
  i: DbxEditorTabQuestionId;
  /**
   * The page that is asked. None = every page.
   *
   * @dbxModelVariable tab
   */
  t?: Maybe<DbxEditorTabId>;
  /**
   * The request as JSON. It is no object, since `firebase-functions` writes some objects into the log.
   *
   * @dbxModelVariable request
   */
  r: JSONEncodedString;
  /**
   * When it was left here, by the clock of the server.
   *
   * @dbxModelVariable askedAt
   */
  at: Date;
  /**
   * How long it counts, in milliseconds. The clock of a page may differ from the server's, so the page adds this to its own time.
   *
   * @dbxModelVariable answerTime
   */
  ms: Milliseconds;
}

/**
 * The open pages of one person that let an agent look into them, and the questions to these pages. Its id is the uid.
 *
 * The pages listen to it. It holds no answer, since an answer holds what somebody has not saved: that is in {@link EditorTabAsk}.
 *
 * It exists only while a page has its switch on. The server alone writes it.
 *
 * Nothing looks for a page or a question. Apps should exempt both lists from indexing by copying these entries into their
 * `firestore.indexes.json` `fieldOverrides`:
 *
 * ```json
 * { "collectionGroup": "etu", "fieldPath": "p", "ttl": false, "indexes": [] },
 * { "collectionGroup": "etu", "fieldPath": "q", "ttl": false, "indexes": [] }
 * ```
 *
 * @dbxModel
 * @dbxModelRead owner
 */
export interface EditorTabUser extends UserRelated, UserRelatedById {
  /**
   * The open pages.
   *
   * @dbxModelVariable pages
   */
  p: EditorTabUserPage[];
  /**
   * The open questions.
   *
   * @dbxModelVariable questions
   */
  q: EditorTabUserQuestion[];
  /**
   * When a page last left that may only be loading again. None = no page is expected back.
   *
   * @dbxModelVariable leftAt
   */
  l?: Maybe<Date>;
  /**
   * When all of it is over, so that a sweep can delete it.
   *
   * @dbxModelVariable overAt
   */
  e: Date;
}

/**
 * Roles for an EditorTabUser. The person can read it, and nobody else has a role, a system admin neither.
 */
export type EditorTabUserRoles = GrantedReadRole;

export class EditorTabUserDocument extends AbstractFirestoreDocument<EditorTabUser, EditorTabUserDocument, typeof editorTabUserIdentity> {
  get modelIdentity() {
    return editorTabUserIdentity;
  }
}

/**
 * Field conversions for an {@link EditorTabUserPage}.
 */
export const editorTabUserPageFields = {
  t: firestoreString(),
  n: firestoreString(),
  e: firestoreDate()
};

/**
 * Field conversions for an {@link EditorTabUserQuestion}.
 */
export const editorTabUserQuestionFields = {
  i: firestoreString(),
  t: optionalFirestoreString(),
  r: firestoreString(),
  at: firestoreDate(),
  ms: firestoreNumber<Milliseconds>({ default: 0 })
};

export const editorTabUserConverter = snapshotConverterFunctions<EditorTabUser>({
  fields: {
    uid: firestoreUID(),
    p: firestoreObjectArray<EditorTabUserPage>({ objectField: { fields: editorTabUserPageFields } }),
    q: firestoreObjectArray<EditorTabUserQuestion>({ objectField: { fields: editorTabUserQuestionFields } }),
    l: optionalFirestoreDate(),
    e: firestoreDate({ saveDefaultAsNow: true })
  }
});

/**
 * Copies the document id into `uid` on write, so the stored uid can never drift from the document id.
 */
export const editorTabUserAccessorFactory = copyUserRelatedDataAccessorFactoryFunction<EditorTabUser>();

/**
 * Returns the root Firestore collection reference for EditorTabUser documents.
 *
 * @param context - The FirestoreContext used to resolve the collection.
 * @returns A typed CollectionReference for the editorTabUser collection.
 */
export function editorTabUserCollectionReference(context: FirestoreContext): CollectionReference<EditorTabUser> {
  return context.collection(editorTabUserIdentity.collectionName);
}

export type EditorTabUserFirestoreCollection = FirestoreCollection<EditorTabUser, EditorTabUserDocument>;

/**
 * Creates the Firestore collection accessor for EditorTabUser documents.
 *
 * @param firestoreContext - The FirestoreContext used to build the collection.
 * @returns An EditorTabUserFirestoreCollection.
 */
export function editorTabUserFirestoreCollection(firestoreContext: FirestoreContext): EditorTabUserFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: editorTabUserIdentity,
    converter: editorTabUserConverter,
    accessorFactory: editorTabUserAccessorFactory,
    collection: editorTabUserCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new EditorTabUserDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: EditorTabAsk
export const editorTabAskIdentity = firestoreModelIdentity('editorTabAsk', 'eta');

/**
 * One ask of an agent, while the server waits for the answers.
 *
 * It holds what somebody has not saved, so only the server reads it: `firestore.rules` names it nowhere, and an app declares it `serverOnly`.
 * The server deletes it before it replies.
 *
 * Apps should exempt the answers from indexing by copying this entry into their `firestore.indexes.json` `fieldOverrides`. Otherwise
 * the start of what somebody has not saved goes into an index as well:
 *
 * ```json
 * { "collectionGroup": "eta", "fieldPath": "a", "ttl": false, "indexes": [] }
 * ```
 *
 * @dbxModel
 * @dbxModelRead system
 * @dbxModelServerOnly
 */
export interface EditorTabAsk extends UserRelated {
  /**
   * The answers to the question that is open, each a `DbxEditorTabAnswerMessage` as JSON.
   *
   * They are strings, so that pages that answer at the same moment can each add their own with an array union. In transactions they
   * would hold each other up for longer than an ask waits for the rest.
   *
   * @dbxModelVariable answers
   */
  a: JSONEncodedString[];
  /**
   * When nobody waits any more, so that no answer is taken and a sweep can delete it.
   *
   * @dbxModelVariable overAt
   */
  e: Date;
}

/**
 * Roles for an EditorTabAsk. Nobody has one.
 */
export type EditorTabAskRoles = GrantedReadRole;

export class EditorTabAskDocument extends AbstractFirestoreDocument<EditorTabAsk, EditorTabAskDocument, typeof editorTabAskIdentity> {
  get modelIdentity() {
    return editorTabAskIdentity;
  }
}

export const editorTabAskConverter = snapshotConverterFunctions<EditorTabAsk>({
  fields: {
    uid: firestoreUID(),
    a: firestoreArray<JSONEncodedString>({}),
    e: firestoreDate({ saveDefaultAsNow: true })
  }
});

/**
 * Returns the root Firestore collection reference for EditorTabAsk documents.
 *
 * @param context - The FirestoreContext used to resolve the collection.
 * @returns A typed CollectionReference for the editorTabAsk collection.
 */
export function editorTabAskCollectionReference(context: FirestoreContext): CollectionReference<EditorTabAsk> {
  return context.collection(editorTabAskIdentity.collectionName);
}

export type EditorTabAskFirestoreCollection = FirestoreCollection<EditorTabAsk, EditorTabAskDocument>;

/**
 * Creates the Firestore collection accessor for EditorTabAsk documents.
 *
 * @param firestoreContext - The FirestoreContext used to build the collection.
 * @returns An EditorTabAskFirestoreCollection.
 */
export function editorTabAskFirestoreCollection(firestoreContext: FirestoreContext): EditorTabAskFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: editorTabAskIdentity,
    converter: editorTabAskConverter,
    collection: editorTabAskCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new EditorTabAskDocument(accessor, documentAccessor),
    firestoreContext
  });
}
