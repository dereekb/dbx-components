/**
 * @module notetree.query
 *
 * Firestore query constraint builders for NoteTree documents.
 *
 * Run the NoteTreeNote queries inside one tree, as `noteTreeNoteCollectionFactory(treeDocument).query(...)`: the tree is
 * the access boundary, and the security rules authorize any query inside it from the `{noteTree}` path variable alone.
 */
import { type DateRange, toISODateString } from '@dereekb/date';
import { type FirestoreModelKey } from '../../common';
import { type FirestoreQueryConstraint, orderBy, where } from '../../common/firestore';
import { type NoteTreeNote, type NoteTreePeriod } from './notetree';
import { type NoteTreeNoteTypeCode, type NoteTreePeriodCode, type NoteTreeSubjectKey } from './notetree.id';

// MARK: NoteTreeNote
/**
 * Query constraints for every note on one subject in a tree, oldest first.
 *
 * @param subjectKey - The subject's model key.
 * @returns Query constraints filtering notes by subject.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreeNote
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreeNotesForSubjectQuery(subjectKey: NoteTreeSubjectKey): FirestoreQueryConstraint[] {
  return [where<NoteTreeNote>('m', '==', subjectKey), orderBy<NoteTreeNote>('cat', 'asc')];
}

/**
 * Query constraints for the notes of one type on one subject in a tree, oldest first. A thread's notes, in order.
 *
 * @param subjectKey - The subject's model key.
 * @param type - The note type code.
 * @returns Query constraints filtering notes by subject and type.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreeNote
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreeNotesForSubjectAndTypeQuery(subjectKey: NoteTreeSubjectKey, type: NoteTreeNoteTypeCode): FirestoreQueryConstraint[] {
  return [where<NoteTreeNote>('m', '==', subjectKey), where<NoteTreeNote>('t', '==', type), orderBy<NoteTreeNote>('cat', 'asc')];
}

/**
 * Query constraints for every note indexed under one period of a tree, oldest first.
 *
 * @param periodCode - The period code.
 * @returns Query constraints filtering notes by period.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreeNote
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreeNotesForPeriodQuery(periodCode: NoteTreePeriodCode): FirestoreQueryConstraint[] {
  return [where<NoteTreeNote>('p', '==', periodCode), orderBy<NoteTreeNote>('cat', 'asc')];
}

/**
 * Query constraints for the notes of one type indexed under one period of a tree, oldest first.
 *
 * @param periodCode - The period code.
 * @param type - The note type code.
 * @returns Query constraints filtering notes by period and type.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreeNote
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreeNotesForPeriodAndTypeQuery(periodCode: NoteTreePeriodCode, type: NoteTreeNoteTypeCode): FirestoreQueryConstraint[] {
  return [where<NoteTreeNote>('p', '==', periodCode), where<NoteTreeNote>('t', '==', type), orderBy<NoteTreeNote>('cat', 'asc')];
}

/**
 * Query constraints for the notes of a tree whose subject event date (`d`) falls in `[start, end)`, earliest first.
 *
 * Lets a period view show "subjects happening this month" even though periods group subjects by creation date.
 *
 * @param range - The event date range. `start` is inclusive, `end` exclusive.
 * @returns Query constraints filtering notes by subject event date.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreeNote
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreeNotesForEventDateRangeQuery(range: DateRange): FirestoreQueryConstraint[] {
  return [where<NoteTreeNote>('d', '>=', toISODateString(range.start)), where<NoteTreeNote>('d', '<', toISODateString(range.end)), orderBy<NoteTreeNote>('d', 'asc')];
}

// MARK: NoteTreePeriod
/**
 * Query constraints for every period doc carrying a group key, across all trees. Run on the period collection group.
 *
 * The group-wide view above the owner: security rules can authorize the collection-group `list` from the `gk` equality filter.
 *
 * @param groupKey - The group key the app's `loadOwner` hook set on the trees.
 * @returns Query constraints filtering period docs by group.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreePeriod
 * @dbxModelFirebaseIndexScope COLLECTION_GROUP
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreePeriodsForGroupQuery(groupKey: FirestoreModelKey): FirestoreQueryConstraint[] {
  return [where<NoteTreePeriod>('gk', '==', groupKey)];
}

/**
 * Query constraints for the period docs of one period carrying a group key, across all trees. Run on the period collection group.
 *
 * @param groupKey - The group key the app's `loadOwner` hook set on the trees.
 * @param periodCode - The period code.
 * @returns Query constraints filtering period docs by group and period.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NoteTreePeriod
 * @dbxModelFirebaseIndexScope COLLECTION_GROUP
 * @dbxModelFirebaseIndexCategory lookup
 */
export function noteTreePeriodsForGroupAndPeriodQuery(groupKey: FirestoreModelKey, periodCode: NoteTreePeriodCode): FirestoreQueryConstraint[] {
  return [where<NoteTreePeriod>('gk', '==', groupKey), where<NoteTreePeriod>('p', '==', periodCode)];
}
