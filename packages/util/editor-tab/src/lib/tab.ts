import { type ISO8601DateString, type Maybe, type UnixDateTimeMillisecondsNumber } from '@dereekb/util';

/**
 * Names one visit of a page: from when it is loaded until it is closed or loaded again.
 */
export type DbxEditorTabId = string;

/**
 * Names one question to a page.
 */
export type DbxEditorTabQuestionId = string;

/**
 * Makes the name of a visit. It is short, since a person or an agent may have to type it.
 *
 * @returns Six characters.
 */
export function makeDbxEditorTabId(): DbxEditorTabId {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => (x % 32).toString(32)).join('');
}

// MARK: Request
/**
 * What every request may name.
 */
export interface DbxEditorTabRequestInfo {
  /**
   * The document it is about. None = the one that was used last.
   */
  readonly document?: Maybe<string>;
}

/**
 * Asks what is open, selected and unsaved.
 */
export interface DbxEditorTabReadRequest extends DbxEditorTabRequestInfo {
  readonly type: 'read';
}

/**
 * Asks to set the selection, and to bring the main one into view.
 */
export interface DbxEditorTabSelectRequest extends DbxEditorTabRequestInfo {
  readonly type: 'select';
  /**
   * What to select. The last one is the main one. Empty = select nothing.
   */
  readonly addresses: readonly string[];
}

/**
 * Asks to draw the page as it would be with a proposal accepted.
 */
export interface DbxEditorTabShowRequest extends DbxEditorTabRequestInfo {
  readonly type: 'show';
  /**
   * The id of the pending proposal. None = draw the document again.
   */
  readonly proposal?: Maybe<string>;
}

/**
 * What an agent may ask of an open page. None of it changes a document.
 */
export type DbxEditorTabRequest = DbxEditorTabReadRequest | DbxEditorTabSelectRequest | DbxEditorTabShowRequest;

const isText = (input: unknown): input is string => typeof input === 'string' && input !== '';
const isMaybeText = (input: unknown): input is Maybe<string> => input == null || isText(input);

/**
 * Reads a request that came from outside.
 *
 * @param input - What came.
 * @returns The request. None = no page understands it.
 */
export function readDbxEditorTabRequest(input: unknown): Maybe<DbxEditorTabRequest> {
  const { type, document, addresses, proposal } = (input ?? {}) as Partial<Record<string, unknown>>;
  let result: Maybe<DbxEditorTabRequest>;

  if (isMaybeText(document)) {
    if (type === 'read') {
      result = { type, document };
    } else if (type === 'select' && Array.isArray(addresses) && addresses.every(isText)) {
      result = { type, document, addresses };
    } else if (type === 'show' && isMaybeText(proposal)) {
      result = { type, document, proposal };
    }
  }

  return result;
}

// MARK: Report
/**
 * One thing that is selected.
 */
export interface DbxEditorTabNode {
  readonly address: string;
  readonly kind: string;
  readonly label: string;
  /**
   * The address of what holds it.
   */
  readonly parent?: Maybe<string>;
}

/**
 * One change that is not saved.
 */
export interface DbxEditorTabChange<E = unknown> {
  /**
   * - `edit`: somebody made these edits.
   * - `accept`: the proposal `entry` was accepted.
   * - `revert`: the saved edit `entry` was taken back. Its edits are the ones that are gone.
   */
  readonly type: 'edit' | 'accept' | 'revert';
  readonly by: string;
  readonly label?: Maybe<string>;
  /**
   * The id of the entry that was accepted or taken back.
   */
  readonly entry?: Maybe<string>;
  /**
   * The app's own edits.
   */
  readonly edits: readonly E[];
}

/**
 * An unsaved change that no longer fits. It is out of the document.
 */
export interface DbxEditorTabProblem<E = unknown> {
  readonly change: DbxEditorTabChange<E>;
  readonly reason: string;
}

/**
 * A pending proposal.
 */
export interface DbxEditorTabProposal {
  readonly id: string;
  readonly by: string;
  readonly label?: Maybe<string>;
  /**
   * Whether the page is drawn with it right now.
   */
  readonly isShown: boolean;
  /**
   * Why it does not fit the document with its unsaved changes. None = it fits.
   */
  readonly reason?: Maybe<string>;
}

/**
 * Unsaved changes of earlier visits that wait for Restore or Discard. They are not in the document.
 */
export interface DbxEditorTabBackup {
  readonly at: ISO8601DateString;
  /**
   * How many changes there are.
   */
  readonly changes: number;
}

/**
 * One document that is open on a page.
 */
export interface DbxEditorTabEditor<E = unknown> {
  readonly document: string;
  readonly label?: Maybe<string>;
  /**
   * Whether it is the one that was used last on its page.
   */
  readonly isActive: boolean;
  readonly state: 'loading' | 'failed' | 'ready';
  /**
   * The saved revision that the unsaved changes stand on.
   */
  readonly revision?: Maybe<number>;
  readonly savedAt?: Maybe<ISO8601DateString>;
  readonly savedBy?: Maybe<string>;
  readonly saveMode: 'each' | 'manual';
  readonly save: 'idle' | 'saving' | 'failed';
  /**
   * Why the last load or save did not get through.
   */
  readonly error?: Maybe<string>;
  /**
   * What is selected. The last one is the main one.
   */
  readonly selection: readonly DbxEditorTabNode[];
  readonly unsaved: readonly DbxEditorTabChange<E>[];
  /**
   * Whether something is being typed or dragged right now. It is not in `unsaved` before it ends.
   */
  readonly isDrafting: boolean;
  /**
   * The tools of the panel that hold a text which somebody typed and has not applied yet, by name. The text is not told, and is not in `unsaved`. Nothing else can be selected while there is one.
   *
   * None = the page is older, and does not tell it.
   */
  readonly unapplied?: Maybe<readonly string[]>;
  readonly problems: readonly DbxEditorTabProblem<E>[];
  readonly proposals: readonly DbxEditorTabProposal[];
  readonly backup?: Maybe<DbxEditorTabBackup>;
}

/**
 * What a page tells, made at the moment it is asked.
 */
export interface DbxEditorTabReport<E = unknown> {
  readonly tab: DbxEditorTabId;
  readonly title: string;
  /**
   * When the page made it.
   */
  readonly at: ISO8601DateString;
  /**
   * When somebody last had the page in front of them. None = not since it was loaded.
   */
  readonly usedAt?: Maybe<ISO8601DateString>;
  readonly isVisible: boolean;
  readonly editors: readonly DbxEditorTabEditor<E>[];
}

// MARK: Answer
/**
 * Why something that was asked was not done.
 */
export interface DbxEditorTabRefusal {
  readonly code: string;
  /**
   * A sentence that says why, and what to do.
   */
  readonly message: string;
  /**
   * The address or id it is about.
   */
  readonly at?: Maybe<string>;
}

/**
 * The answer when something was not done.
 */
export interface DbxEditorTabRefused {
  readonly ok: false;
  readonly refusal: DbxEditorTabRefusal;
}

/**
 * The answer of a page. After a `select` or a `show`, the report is how the page is then.
 */
export type DbxEditorTabAnswer<E = unknown> = { readonly ok: true; readonly report: DbxEditorTabReport<E> } | DbxEditorTabRefused;

/**
 * No page is open that lets an agent look into it.
 */
export const DBX_EDITOR_TAB_NONE_CODE = 'EDITOR_TAB_NONE';
/**
 * The page that was named is not open any more.
 */
export const DBX_EDITOR_TAB_GONE_CODE = 'EDITOR_TAB_GONE';
/**
 * The page is open and did not answer in time.
 */
export const DBX_EDITOR_TAB_SILENT_CODE = 'EDITOR_TAB_SILENT';
/**
 * The document that was named is not open in an editor.
 */
export const DBX_EDITOR_TAB_NO_DOCUMENT_CODE = 'EDITOR_TAB_NO_DOCUMENT';
/**
 * Nobody understands the request.
 */
export const DBX_EDITOR_TAB_BAD_REQUEST_CODE = 'EDITOR_TAB_BAD_REQUEST';
/**
 * The page does not let an agent look into it.
 */
export const DBX_EDITOR_TAB_OFF_CODE = 'EDITOR_TAB_OFF';
/**
 * Somebody is typing or dragging, or has typed something in the panel and not applied it yet. It would disturb them.
 */
export const DBX_EDITOR_TAB_BUSY_CODE = 'EDITOR_TAB_BUSY';
/**
 * An address names nothing in the document that is on show.
 */
export const DBX_EDITOR_TAB_NO_SUCH_ADDRESS_CODE = 'EDITOR_TAB_NO_SUCH_ADDRESS';
/**
 * The document is not loaded yet, or its load failed.
 */
export const DBX_EDITOR_TAB_NOT_LOADED_CODE = 'EDITOR_TAB_NOT_LOADED';
/**
 * The proposal is not pending, or does not fit the document any more.
 */
export const DBX_EDITOR_TAB_NO_SUCH_PROPOSAL_CODE = 'EDITOR_TAB_NO_SUCH_PROPOSAL';
/**
 * The page answered, and its answer did not get through to the host.
 */
export const DBX_EDITOR_TAB_ANSWER_LOST_CODE = 'EDITOR_TAB_ANSWER_LOST';

/**
 * Makes the answer for something that is not done.
 *
 * @param refusal - Why.
 * @returns The answer.
 */
export function dbxEditorTabRefused(refusal: DbxEditorTabRefusal): DbxEditorTabRefused {
  return { ok: false, refusal };
}

// MARK: Between Host and Page
/**
 * What a host sends to its pages. Each page picks out what is for it.
 */
export interface DbxEditorTabQuestion {
  readonly id: DbxEditorTabQuestionId;
  /**
   * The page that is asked. None = every page.
   */
  readonly to?: Maybe<DbxEditorTabId>;
  /**
   * When nobody waits for the answer any more. A page that was asleep gets its questions when it wakes, and must leave alone what is over.
   */
  readonly until: UnixDateTimeMillisecondsNumber;
  readonly request: DbxEditorTabRequest;
}

/**
 * A page says that it can be asked. It says so each time it is connected.
 */
export interface DbxEditorTabHelloMessage {
  readonly type: 'hello';
  readonly tab: DbxEditorTabId;
  readonly title: string;
}

/**
 * A page answers a question.
 */
export interface DbxEditorTabAnswerMessage {
  readonly type: 'answer';
  readonly tab: DbxEditorTabId;
  readonly question: DbxEditorTabQuestionId;
  readonly answer: DbxEditorTabAnswer;
}

/**
 * A page says that it cannot be asked any more.
 */
export interface DbxEditorTabByeMessage {
  readonly type: 'bye';
  readonly tab: DbxEditorTabId;
  /**
   * Whether somebody switched it off, so that nobody waits for it to come back. None = it closes or loads again.
   */
  readonly isOff?: Maybe<boolean>;
}

/**
 * What a page sends to its host.
 */
export type DbxEditorTabMessage = DbxEditorTabHelloMessage | DbxEditorTabAnswerMessage | DbxEditorTabByeMessage;

/**
 * Reads a message that came from outside.
 *
 * @param input - What came.
 * @returns The message. None = it is not one of a page.
 */
export function readDbxEditorTabMessage(input: unknown): Maybe<DbxEditorTabMessage> {
  const { type, tab, title, question, answer, isOff } = (input ?? {}) as Partial<Record<string, unknown>>;
  let result: Maybe<DbxEditorTabMessage>;

  if (isText(tab)) {
    if (type === 'hello') {
      result = { type, tab, title: isText(title) ? title : '' };
    } else if (type === 'bye') {
      result = { type, tab, isOff: isOff === true };
    } else if (type === 'answer' && isText(question)) {
      const { ok, report, refusal } = (answer ?? {}) as Partial<Record<string, unknown>>;
      const isReported = ok === true && Array.isArray((report as Maybe<Partial<DbxEditorTabReport>>)?.editors);
      const isRefused = ok === false && isText((refusal as Maybe<Partial<DbxEditorTabRefusal>>)?.message);
      result = isReported || isRefused ? { type, tab, question, answer: answer as DbxEditorTabAnswer } : undefined;
    }
  }

  return result;
}

// MARK: Between Command and Host
/**
 * What a command sends to a host.
 */
export interface DbxEditorTabAsk {
  readonly request: DbxEditorTabRequest;
  /**
   * The page to ask. None = the one that was used last.
   */
  readonly tab?: Maybe<DbxEditorTabId>;
}

/**
 * Reads what a command sent.
 *
 * @param input - What came.
 * @returns What it asks. None = nobody understands it.
 */
export function readDbxEditorTabAsk(input: unknown): Maybe<DbxEditorTabAsk> {
  const { tab, request: asked } = (input ?? {}) as Partial<Record<string, unknown>>;
  const request = readDbxEditorTabRequest(asked);
  return request != null && isMaybeText(tab) ? { request, tab } : undefined;
}

/**
 * A page that is open and whose report is missing.
 */
export interface DbxEditorTabSilent {
  readonly tab: DbxEditorTabId;
  readonly title: string;
  /**
   * Why, if the page said so or the host knows more. None = it is open, and did not answer in time.
   */
  readonly reason?: Maybe<string>;
}

/**
 * The answer of a host when at least one page reported.
 */
export interface DbxEditorTabReplied {
  readonly ok: true;
  /**
   * What the pages answered, the one that was used last first. Only one page answers anything else than `read`.
   */
  readonly reports: readonly DbxEditorTabReport[];
  /**
   * The pages that were asked too and did not report.
   */
  readonly silent: readonly DbxEditorTabSilent[];
}

/**
 * The answer of a host to a command.
 */
export type DbxEditorTabReply = DbxEditorTabReplied | DbxEditorTabRefused;
