import { type EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';
import { type DbxEditorTabId, type DbxEditorTabMessage, type DbxEditorTabQuestion } from '@dereekb/dbx-web/editor-tab';
import { type Observable } from 'rxjs';

/**
 * Says whether the way in is open. A page says hello each time it is.
 */
export interface DbxEditorTabLinkConnectionEvent {
  readonly isConnected: boolean;
}

/**
 * A question that came in. It may be for another page, late, or one that came before: the page picks out what is for it.
 */
export interface DbxEditorTabLinkQuestionEvent {
  readonly question: DbxEditorTabQuestion;
}

/**
 * What comes in over a {@link DbxEditorTabLink}.
 */
export type DbxEditorTabLinkEvent = DbxEditorTabLinkConnectionEvent | DbxEditorTabLinkQuestionEvent;

/**
 * A way into the page for an agent. The app brings it, such as over a stream it has open already, or uses `dbxEditorTabHostLink()`.
 */
export interface DbxEditorTabLink {
  /**
   * Subscribing opens the way in, and unsubscribing closes it. Nothing subscribes before a person has turned the switch on.
   */
  readonly events$: Observable<DbxEditorTabLinkEvent>;
  /**
   * Sends a message to the host. It rejects when that did not get through.
   *
   * An answer can hold private text, so never log it, and never put it into an error.
   *
   * @param message - The message.
   */
  send(message: DbxEditorTabMessage): Promise<void>;
}

/**
 * Makes the way into this page.
 *
 * @param tab - The name of this visit of the page.
 */
export type DbxEditorTabLinkFactory = (tab: DbxEditorTabId) => DbxEditorTabLink;

/**
 * The way into this page. See {@link provideDbxEditorTab}.
 */
export const DBX_EDITOR_TAB_LINK_FACTORY = new InjectionToken<DbxEditorTabLinkFactory>('DbxEditorTabLinkFactory');

/**
 * Provides the way in for an agent, for the whole app.
 *
 * @param factory - Makes it. It runs in an injection context, the first time somebody turns the switch on.
 * @returns The providers.
 *
 * @example
 * ```ts
 * provideDbxEditorTab((tab) => dbxEditorTabHostLink({ tab }));
 * ```
 */
export function provideDbxEditorTab(factory: DbxEditorTabLinkFactory): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: DBX_EDITOR_TAB_LINK_FACTORY, useValue: factory }]);
}
