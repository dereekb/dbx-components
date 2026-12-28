import { type Maybe } from '@dereekb/util';
import { type DbxEditorTabChange, type DbxEditorTabEditor, type DbxEditorTabReply, type DbxEditorTabReport } from './tab';

/**
 * How many lines a list has before it is cut.
 */
export const DBX_EDITOR_TAB_TEXT_LIST_LENGTH = 10;

/**
 * How long one line of a list gets before it is cut.
 */
export const DBX_EDITOR_TAB_TEXT_LINE_LENGTH = 160;

/**
 * Config of {@link dbxEditorTabReplyText}.
 */
export interface DbxEditorTabReplyTextConfig {
  /**
   * Whether nothing is cut. Defaults to false.
   */
  readonly isFull?: Maybe<boolean>;
}

/**
 * Makes one line of a text that came from a page. It may hold line breaks, or codes that a terminal would follow.
 *
 * @param input - The text.
 * @returns One line.
 */
function lineOf(input: string): string {
  return input.replaceAll(/[\s\p{Cc}]+/gu, ' ').trim();
}

function quoted(input: Maybe<string>): string {
  return input ? ` “${lineOf(input)}”` : '';
}

/**
 * Adds more to a text when there is something to add.
 *
 * @param before - What stands in front of it.
 * @param input - What to add. None = nothing at all.
 * @returns Both, or an empty text.
 */
function withText(before: string, input: Maybe<string>): string {
  return input ? before + input : '';
}

function countText(count: number, name: string): string {
  return `${count} ${name}${count === 1 ? '' : 's'}`;
}

/**
 * Writes the answer of a host for a terminal, for a person and an agent alike.
 *
 * It names every document with its save state, what is selected and what is unsaved, and says which page answered and when. Long lists and lines are cut, and say so.
 *
 * @param reply - The answer.
 * @param config - Whether to cut.
 * @returns The text. For a refusal it is the sentence with its code.
 */
export function dbxEditorTabReplyText(reply: DbxEditorTabReply, config?: Maybe<DbxEditorTabReplyTextConfig>): string {
  const isFull = config?.isFull ?? false;

  const cut = (input: string) => {
    const line = lineOf(input);
    return isFull || line.length <= DBX_EDITOR_TAB_TEXT_LINE_LENGTH ? line : `${line.slice(0, DBX_EDITOR_TAB_TEXT_LINE_LENGTH - 1)}…`;
  };

  const listOf = (title: string, lines: readonly string[]) => {
    const shown = isFull ? lines : lines.slice(0, DBX_EDITOR_TAB_TEXT_LIST_LENGTH);
    const rest = lines.length - shown.length;
    return lines.length === 0 ? [] : [`  ${title}`, ...shown.map((x) => `    ${cut(x)}`), ...(rest > 0 ? [`    … ${rest} more (--full)`] : [])];
  };

  const changeText = ({ type, by, label, entry, edits }: DbxEditorTabChange) => {
    const typeTexts: Readonly<Record<DbxEditorTabChange['type'], string>> = { edit: 'edit', accept: `accept ${entry ?? 'a proposal'}`, revert: `take back ${entry ?? 'an edit'}` };
    return `${typeTexts[type]} by ${by}${quoted(label)}: ${JSON.stringify(edits)}`;
  };

  const savedText = ({ state, revision, savedAt, savedBy, saveMode, save, error }: DbxEditorTabEditor) => {
    const modeText = saveMode === 'each' ? 'saves each change' : 'saves when somebody says so';
    const texts = state === 'ready' ? [`revision ${revision ?? '?'}`, ...(savedAt == null ? [] : [`saved ${savedAt}${withText(' by ', savedBy)}`]), modeText] : [state === 'loading' ? 'still loading' : 'did not load'];
    return [...texts, ...(save === 'idle' ? [] : [save === 'saving' ? 'saving now' : 'the last save did not get through']), ...(error ? [error] : [])].join(', ');
  };

  const editorLines = (editor: DbxEditorTabEditor, isOnlyOne: boolean) => {
    const { document, label, isActive, selection, unsaved, isDrafting, unapplied, problems, proposals, backup } = editor;
    const shown = proposals.find((x) => x.isShown);

    return [
      `${lineOf(document)}${quoted(label)}: ${cut(savedText(editor))}${isActive && !isOnlyOne ? ' (used last)' : ''}`,
      ...(selection.length === 0
        ? ['  Selected: nothing']
        : listOf(
            'Selected, the main one last:',
            selection.map((x) => `${x.address} (${x.kind})${quoted(x.label)}${withText(' in ', x.parent)}`)
          )),
      ...(unsaved.length === 0
        ? ['  Unsaved: nothing']
        : listOf(
            `Unsaved, ${countText(unsaved.length, 'change')}:`,
            unsaved.map((x, i) => `${i + 1}. ${changeText(x)}`)
          )),
      ...(isDrafting ? ['  Something is being typed or dragged right now. It is not in the list yet.'] : []),
      ...(unapplied == null || unapplied.length === 0 ? [] : [`  Typed in${unapplied.map(quoted).join(' and')} and not applied yet. It is not in the list, and nothing else can be selected until it is.`]),
      ...listOf(
        'Changes that no longer fit, and are not in the document:',
        problems.map((x) => `${lineOf(x.reason)} ${changeText(x.change)}`)
      ),
      ...(shown == null ? [] : [`  The page shows the proposal ${lineOf(shown.id)}${quoted(shown.label)}, and not the document.`]),
      ...listOf(
        'Pending proposals:',
        proposals.map((x) => `${x.id} by ${x.by}${quoted(x.label)}${withText(', which does not fit: ', x.reason)}`)
      ),
      ...(backup == null ? [] : [`  ${countText(backup.changes, 'change')} of an earlier visit (${backup.at}) wait for Restore, and are not in the document.`])
    ];
  };

  const pageText = ({ tab, title, isVisible, usedAt }: DbxEditorTabReport) => `${lineOf(tab)}${quoted(title)}, ${isVisible ? 'on the screen' : 'in the background'}, ${withText('used ', usedAt) || 'not used yet'}`;

  const documentsText = ({ editors }: DbxEditorTabReport) => editors.map((x) => `${lineOf(x.document)} (${x.unsaved.length} unsaved)`).join(', ') || 'no document';

  let lines: readonly string[];

  if (reply.ok) {
    const [report, ...others] = reply.reports;

    lines = [
      ...report.editors.flatMap((x) => editorLines(x, report.editors.length === 1)),
      ...(report.editors.length === 0 ? ['No document is open on this page.'] : []),
      `Page ${pageText(report)}`,
      ...others.map((x) => `Also open (--tab ${lineOf(x.tab)}): ${pageText(x)}, with ${documentsText(x)}`),
      ...reply.silent.map((x) => `No answer from ${lineOf(x.tab)}${quoted(x.title)}: ${x.reason ? lineOf(x.reason) : 'the browser may have put it to sleep.'}`),
      `Made ${report.at}`
    ];
  } else {
    lines = [`${lineOf(reply.refusal.message)} (${reply.refusal.code})`];
  }

  return lines.join('\n');
}
