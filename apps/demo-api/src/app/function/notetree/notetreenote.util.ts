import { type FirebaseAuthUserId, firestoreModelId, firestoreModelKeyCollectionType, firestoreModelKeyParentKey, type FirestoreModelKey, noteTreeNoteIdentity, type NoteTreeNoteDocument } from '@dereekb/firebase';
import { type AuthDataRef, badRequestError } from '@dereekb/firebase-server';
import { type NoteTreeNoteActionInput } from '@dereekb/firebase-server/model';
import { type DemoApiNestContext } from '../function.context';

/**
 * Input for {@link loadDemoNoteTreeNoteCallableTarget}.
 */
export interface LoadDemoNoteTreeNoteCallableTargetInput {
  readonly nest: DemoApiNestContext;
  readonly request: AuthDataRef;
  readonly uid: FirebaseAuthUserId;
  /**
   * The note key from the request.
   */
  readonly key: FirestoreModelKey;
}

/**
 * The note targeted by an update or delete callable, with the caller's tree-level permissions.
 */
export interface DemoNoteTreeNoteCallableTarget {
  readonly noteTreeNoteDocument: NoteTreeNoteDocument;
  readonly input: NoteTreeNoteActionInput;
}

/**
 * Resolves the note an update or delete callable targets.
 *
 * Authorization lives on the tree, not the note: the caller needs `createNote` or `manageNotes` on the parent tree,
 * and the type's edit or delete policy then decides with the flags this returns.
 *
 * @param input - The nest context, request, caller and note key.
 * @returns The note document and the action input.
 */
export async function loadDemoNoteTreeNoteCallableTarget(input: LoadDemoNoteTreeNoteCallableTargetInput): Promise<DemoNoteTreeNoteCallableTarget> {
  const { nest, request, uid, key } = input;

  if (firestoreModelKeyCollectionType(key) !== noteTreeNoteIdentity.collectionType) {
    throw badRequestError({ message: `"${key}" is not a NoteTreeNote key.` });
  }

  const noteTreeKey = firestoreModelKeyParentKey(key) as FirestoreModelKey;
  const reader = await nest.useModel('noteTree', {
    request,
    key: noteTreeKey,
    roles: ['createNote', 'manageNotes'],
    rolesSetIncludes: 'any',
    use: (x) => x
  });

  const noteTreeNoteDocument = nest.demoFirestoreCollections.noteTreeNoteCollectionFactory(reader.document).documentAccessor().loadDocumentForId(firestoreModelId(key));

  return {
    noteTreeNoteDocument,
    input: {
      uid,
      canCreateNotes: reader.hasRole('createNote'),
      canManageNotes: reader.hasRole('manageNotes')
    }
  };
}
