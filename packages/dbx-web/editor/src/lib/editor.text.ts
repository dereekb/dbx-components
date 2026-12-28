import { formatToShortDateAndTimeString, formatToTimeString, isSameDateDay } from '@dereekb/date';
import { type Maybe } from '@dereekb/util';
import { DEFAULT_DBX_EDITOR_AUTHOR, type DbxEditorAuthor, type DbxEditorChange, type DbxEditorListedDifference, type DbxEditorReplaced } from './editor';

/**
 * Says what a change holds, in the app's own words. The editor cannot read an edit.
 *
 * None = there is nothing to show for it.
 */
export type DbxEditorChangeTextFunction<E = unknown, U = unknown> = (change: DbxEditorChange<E, U>) => Maybe<string>;

/**
 * Shows the edits of a change as JSON.
 *
 * @param change - The change.
 * @returns The text.
 */
export function defaultDbxEditorChangeText(change: DbxEditorChange<unknown>): string {
  const edits = change.type === 'edit' ? change.edits : change.entry.edits;
  return edits.map((x) => JSON.stringify(x)).join('\n');
}

/**
 * Says what is different at a place, in the app's own words. The editor cannot read a value.
 *
 * None = there is nothing to show for it.
 */
export type DbxEditorDifferenceTextFunction = (difference: DbxEditorListedDifference) => Maybe<string>;

/**
 * Shows the values before and now, below the label of the difference. What is no text shows as JSON.
 *
 * @param difference - The difference.
 * @returns The text.
 */
export function defaultDbxEditorDifferenceText(difference: DbxEditorListedDifference): string {
  const { label, before, after } = difference;
  const jsonOf = (value: unknown) => (value == null ? 'nothing' : JSON.stringify(value));
  const textOf = (value: unknown) => (typeof value === 'string' ? value : jsonOf(value));
  return [...(label ? [label] : []), `Before: ${textOf(before)}`, `Now: ${textOf(after)}`].join('\n');
}

/**
 * When something happened: the time, and the date too when it was not today.
 *
 * It is never relative, since a text such as "a minute ago" goes stale while nobody touches the page.
 *
 * @param at - The time.
 * @returns The text.
 */
export function dbxEditorTimeText(at: Date): string {
  return isSameDateDay(at, new Date()) ? formatToTimeString(at) : formatToShortDateAndTimeString(at);
}

/**
 * The name of an author, when it says more than "a person".
 *
 * @param author - The author.
 * @returns The name.
 */
export function dbxEditorAuthorName(author: Maybe<DbxEditorAuthor>): Maybe<string> {
  return author === DEFAULT_DBX_EDITOR_AUTHOR ? undefined : author;
}

/**
 * Names the save that a change went over, such as "an edit Ana saved at 10:32 AM".
 *
 * @param replaced - The save.
 * @returns The text.
 */
export function dbxEditorReplacedText(replaced: DbxEditorReplaced): string {
  const { savedAt, savedBy } = replaced;
  const name = dbxEditorAuthorName(savedBy);
  return ['an edit', ...(name == null ? [] : [name]), 'saved', ...(savedAt == null ? ['meanwhile'] : ['at', dbxEditorTimeText(savedAt)])].join(' ');
}
