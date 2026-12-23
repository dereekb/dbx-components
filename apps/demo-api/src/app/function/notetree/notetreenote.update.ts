import { type FirebaseAuthUserId, type UpdateNoteTreeNoteParams, updateNoteTreeNoteParamsType } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { type DemoUpdateModelFunction } from '../function.context';
import { loadDemoNoteTreeNoteCallableTarget } from './notetreenote.util';

/**
 * Edits a note's body under its type's edit policy.
 *
 * The role check is on the parent tree (`createNote` or `manageNotes`); the policy then decides with the author check.
 */
export const noteTreeNoteUpdate: DemoUpdateModelFunction<UpdateNoteTreeNoteParams> = withApiDetails({
  inputType: updateNoteTreeNoteParamsType,
  fn: async (request) => {
    const { nest, data } = request;
    const uid = request.auth.uid as FirebaseAuthUserId;

    const updateNoteTreeNote = await nest.noteTreeServerActions.updateNoteTreeNote(data);
    const { noteTreeNoteDocument, input } = await loadDemoNoteTreeNoteCallableTarget({ nest, request, uid, key: data.key });

    await updateNoteTreeNote(noteTreeNoteDocument, input);
  }
});
