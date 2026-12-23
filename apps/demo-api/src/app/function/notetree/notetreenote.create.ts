import { type CreateNoteTreeNoteParams, createNoteTreeNoteParamsType, type FirebaseAuthUserId, onCallCreateModelResultWithDocs } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { type DemoCreateModelFunction } from '../function.context';

/**
 * Creates a note in an owner's NoteTree, or upserts the subject's single note for a single-mode type.
 *
 * The tree root is initialized first: `useModel` refuses a missing document, so the role check can only run once the
 * root exists. An unauthorized caller can at most create an empty root for an owner that really exists.
 */
export const noteTreeNoteCreate: DemoCreateModelFunction<CreateNoteTreeNoteParams> = withApiDetails({
  inputType: createNoteTreeNoteParamsType,
  fn: async (request) => {
    const { nest, data } = request;
    const uid = request.auth.uid as FirebaseAuthUserId;

    const initializeNoteTree = await nest.noteTreeServerActions.initializeNoteTree({ owner: data.owner });
    const noteTreeDocument = await initializeNoteTree();

    const reader = await nest.useModel('noteTree', {
      request,
      key: noteTreeDocument.key,
      roles: 'createNote',
      use: (x) => x
    });

    const createNoteTreeNote = await nest.noteTreeServerActions.createNoteTreeNote(data);
    const noteTreeNoteDocument = await createNoteTreeNote(reader.document, { uid, canCreateNotes: true, canManageNotes: reader.hasRole('manageNotes') });

    return onCallCreateModelResultWithDocs(noteTreeNoteDocument);
  }
});
