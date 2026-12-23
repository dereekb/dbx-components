import { type DeleteNoteTreeNoteParams, deleteNoteTreeNoteParamsType, type FirebaseAuthUserId } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { type DemoDeleteModelFunction } from '../function.context';
import { loadDemoNoteTreeNoteCallableTarget } from './notetreenote.util';

/**
 * Deletes a note under its type's delete policy, decrementing the subject's entry in the period index.
 *
 * The role check is on the parent tree (`createNote` or `manageNotes`); the policy then decides with the author check.
 */
export const noteTreeNoteDelete: DemoDeleteModelFunction<DeleteNoteTreeNoteParams> = withApiDetails({
  inputType: deleteNoteTreeNoteParamsType,
  fn: async (request) => {
    const { nest, data } = request;
    const uid = request.auth.uid as FirebaseAuthUserId;

    const deleteNoteTreeNote = await nest.noteTreeServerActions.deleteNoteTreeNote(data);
    const { noteTreeNoteDocument, input } = await loadDemoNoteTreeNoteCallableTarget({ nest, request, uid, key: data.key });

    await deleteNoteTreeNote(noteTreeNoteDocument, input);
  }
});
