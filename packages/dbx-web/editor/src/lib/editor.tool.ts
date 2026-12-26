import { type DbxInjectionComponentConfig } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorNode } from './editor';

/**
 * What a tool gets to decide with.
 */
export interface DbxEditorToolInput<D> {
  readonly document: D;
  readonly selection: readonly DbxEditorNode[];
}

/**
 * The name of a {@link DbxEditorTool}.
 */
export type DbxEditorToolName = string;

/**
 * What every {@link DbxEditorTool} has.
 */
export interface DbxEditorToolInfo<D> {
  /**
   * Its own name. Give it the name of the matching command, when the app has a command for the same thing, so that both lists stay one.
   */
  readonly name: DbxEditorToolName;
  readonly label: string;
  readonly icon?: Maybe<string>;
  /**
   * The kinds of {@link DbxEditorNode} it takes. It shows when every selected thing is one of them.
   */
  readonly kinds: readonly string[];
  /**
   * How few selected things it takes. Defaults to 1. With 0 it also shows when nothing is selected.
   */
  readonly min?: Maybe<number>;
  /**
   * How many selected things it takes. Defaults to 1.
   */
  readonly max?: Maybe<number>;
  /**
   * A last say in whether it shows, such as "Show" for what is hidden only.
   */
  readonly show?: Maybe<(input: DbxEditorToolInput<D>) => boolean>;
}

/**
 * A button. Its edits are one change.
 */
export interface DbxEditorEditTool<D, E> extends DbxEditorToolInfo<D> {
  readonly edits: (input: DbxEditorToolInput<D>) => readonly E[];
}

/**
 * Anything else, such as a form. The component injects `DbxEditorSession`.
 */
export interface DbxEditorComponentTool<D> extends DbxEditorToolInfo<D> {
  readonly component: DbxInjectionComponentConfig;
}

/**
 * One tool of the panel.
 *
 * @example
 * ```ts
 * const HIDE_TOOL: DbxEditorTool<Page, PageEdit> = {
 *   name: 'section.hide',
 *   label: 'Hide',
 *   icon: 'visibility_off',
 *   kinds: ['heading', 'text'],
 *   max: 10,
 *   edits: ({ selection }) => selection.map((x) => ({ op: 'section.hide', section: x.address, hidden: true }))
 * };
 * ```
 */
export type DbxEditorTool<D, E> = DbxEditorEditTool<D, E> | DbxEditorComponentTool<D>;

/**
 * Whether a tool takes what is selected.
 *
 * @param tool - The tool.
 * @param input - The document and the selection.
 * @returns True when the tool shows.
 */
export function dbxEditorToolTakesSelection<D>(tool: DbxEditorToolInfo<D>, input: DbxEditorToolInput<D>): boolean {
  const { selection } = input;
  const isCountOk = selection.length >= (tool.min ?? 1) && selection.length <= (tool.max ?? 1);
  return isCountOk && selection.every((x) => tool.kinds.includes(x.kind)) && (tool.show?.(input) ?? true);
}
