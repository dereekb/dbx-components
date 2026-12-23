import { type GrantedReadRole } from '@dereekb/model';
import { firestoreModelIdentity, type CollectionReference, AbstractFirestoreDocument, snapshotConverterFunctions, firestoreString, type FirestoreCollection, type UserRelatedById, type FirestoreContext } from '@dereekb/firebase';

/**
 * Firestore collections of the example model group.
 *
 * @dbxModelGroup Example
 */
export interface ExampleFirestoreCollections {
  exampleCollection: ExampleFirestoreCollection;
}

export type ExampleTypes = typeof exampleIdentity;

// MARK: Example
export const exampleIdentity = firestoreModelIdentity('example', 'ex');

/**
 * Example model, keyed by the user's uid.
 *
 * @dbxModel
 */
export interface Example extends UserRelatedById {
  /**
   * Unique username.
   */
  username: string;
}

export type ExampleRoles = GrantedReadRole;

export class ExampleDocument extends AbstractFirestoreDocument<Example, ExampleDocument, typeof exampleIdentity> {
  get modelIdentity() {
    return exampleIdentity;
  }
}

export const exampleConverter = snapshotConverterFunctions<Example>({
  fields: {
    username: firestoreString({})
  }
});

export function exampleCollectionReference(context: FirestoreContext): CollectionReference<Example> {
  return context.collection(exampleIdentity.collectionName);
}

export type ExampleFirestoreCollection = FirestoreCollection<Example, ExampleDocument>;

export function exampleFirestoreCollection(firestoreContext: FirestoreContext): ExampleFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: exampleIdentity,
    converter: exampleConverter,
    itemsPerPage: 50,
    collection: exampleCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new ExampleDocument(accessor, documentAccessor),
    firestoreContext
  });
}
