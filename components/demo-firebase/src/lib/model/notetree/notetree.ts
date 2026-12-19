import { type FirestoreModelKey, firestoreModelKey, type NoteTreeConfig, type NoteTreeNoteTypeCode } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { guestbookEntryIdentity, guestbookIdentity } from '../guestbook/guestbook';
import { profileIdentity } from '../profile/profile';
import { type ProfileId } from '../profile/profile.id';

/**
 * The {@link NoteTreeNoteTypeCode} of a guestbook entry's moderation note.
 *
 * Single mode: one editable note per entry, any note-writer may edit it, only its author may delete it.
 * Frozen by the guestbook lock (see the demo-api `loadSubject` hook).
 */
export const DEMO_GUESTBOOK_NOTE_TREE_MODERATION_NOTE_TYPE: NoteTreeNoteTypeCode = 'm';

/**
 * The {@link NoteTreeNoteTypeCode} of a guestbook entry's comment thread.
 *
 * Thread mode: append-only comments, editable by their author (or a manager), never deleted. Stays open
 * while the guestbook is locked, which exercises the per-type write lock.
 */
export const DEMO_GUESTBOOK_NOTE_TREE_COMMENT_NOTE_TYPE: NoteTreeNoteTypeCode = 'c';

/**
 * The {@link NoteTreeConfig} for the demo's guestbook-owned note trees.
 *
 * One tree per Guestbook (`nt/gb_<guestbookId>`), with GuestbookEntry subjects and month periods keyed by
 * each entry's `createdAt`.
 */
export const DEMO_GUESTBOOK_NOTE_TREE_CONFIG: NoteTreeConfig = {
  ownerIdentity: guestbookIdentity,
  name: 'Guestbook Notes',
  period: { unit: 'month' },
  types: [
    {
      type: DEMO_GUESTBOOK_NOTE_TREE_MODERATION_NOTE_TYPE,
      name: 'Moderation Note',
      mode: 'single',
      maxBodyLength: 1000,
      edit: 'any',
      delete: 'author',
      subjectIdentities: [guestbookEntryIdentity]
    },
    {
      type: DEMO_GUESTBOOK_NOTE_TREE_COMMENT_NOTE_TYPE,
      name: 'Comment',
      mode: 'thread',
      maxBodyLength: 500,
      edit: 'author',
      delete: 'none',
      subjectIdentities: [guestbookEntryIdentity]
    }
  ]
};

/**
 * Every {@link NoteTreeConfig} the demo app registers.
 */
export const DEMO_NOTE_TREE_CONFIGS: NoteTreeConfig[] = [DEMO_GUESTBOOK_NOTE_TREE_CONFIG];

/**
 * The group key the demo stamps on a guestbook's note tree: the creator's profile key (`pr/<cby>`).
 *
 * Lets a guestbook creator list the period index across every guestbook they created with one
 * collection-group query on `gk`.
 *
 * @param cby - The guestbook's creator.
 * @returns The creator's profile key, or undefined when the guestbook has no creator.
 */
export function demoGuestbookNoteTreeGroupKey(cby: Maybe<ProfileId>): Maybe<FirestoreModelKey> {
  return cby ? firestoreModelKey(profileIdentity, cby) : undefined;
}
