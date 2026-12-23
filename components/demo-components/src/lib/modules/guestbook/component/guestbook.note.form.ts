import { dbxForgeTextAreaField } from '@dereekb/dbx-form';
import { type Maybe } from '@dereekb/util';

/**
 * Default max length of a guestbook note body when no config is given.
 */
export const DEFAULT_DEMO_GUESTBOOK_NOTE_MAX_LENGTH = 500;

/**
 * Config for {@link guestbookNoteFields}.
 */
export interface DemoGuestbookNoteFormFieldsConfig {
  /**
   * Max length of the note body. Comes from the note type's `maxBodyLength`.
   */
  readonly maxLength?: Maybe<number>;
}

/**
 * Returns the form fields for a guestbook entry's secret note: one body text area.
 *
 * @param config - Optional config with the body's max length.
 * @returns Array of forge field configurations for a note body.
 */
export function guestbookNoteFields(config?: Maybe<DemoGuestbookNoteFormFieldsConfig>) {
  return [dbxForgeTextAreaField({ key: 'body', label: 'Note', maxLength: config?.maxLength ?? DEFAULT_DEMO_GUESTBOOK_NOTE_MAX_LENGTH, required: true })];
}
