import { type Maybe, type Milliseconds, type UnixDateTimeMillisecondsNumber } from '@dereekb/util';
import {
  DBX_EDITOR_TAB_BAD_REQUEST_CODE,
  DBX_EDITOR_TAB_GONE_CODE,
  DBX_EDITOR_TAB_NO_DOCUMENT_CODE,
  DBX_EDITOR_TAB_NONE_CODE,
  DBX_EDITOR_TAB_SILENT_CODE,
  type DbxEditorTabAnswer,
  type DbxEditorTabId,
  type DbxEditorTabQuestion,
  type DbxEditorTabQuestionId,
  type DbxEditorTabRefused,
  dbxEditorTabRefused,
  type DbxEditorTabReply,
  type DbxEditorTabReport,
  type DbxEditorTabRequest,
  type DbxEditorTabSilent,
  makeDbxEditorTabId,
  readDbxEditorTabAsk,
  readDbxEditorTabMessage
} from './tab';

/**
 * How long a page has to answer.
 */
export const DEFAULT_DBX_EDITOR_TAB_ANSWER_TIME: Milliseconds = 5000;

/**
 * How long to wait for the rest once one page has answered.
 *
 * A browser may hand a question late to a page that went to the back a moment ago. About 300 ms were seen.
 */
export const DEFAULT_DBX_EDITOR_TAB_REST_TIME: Milliseconds = 1000;

/**
 * How long a page may take to load again before it counts as closed.
 */
export const DEFAULT_DBX_EDITOR_TAB_RETURN_TIME: Milliseconds = 5000;

/**
 * Takes a page out of the {@link DbxEditorTabDesk} when its stream closes.
 */
export type DbxEditorTabUnfollowFunction = () => void;

/**
 * Config of a {@link DbxEditorTabDesk}.
 */
export interface DbxEditorTabDeskConfig {
  /**
   * Sends a question to the page it names, or to every page. It may go to all of them each time, since a page leaves alone what is not for it.
   */
  readonly send: (question: DbxEditorTabQuestion) => void;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_TAB_ANSWER_TIME}.
   */
  readonly answerTime?: Maybe<Milliseconds>;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_TAB_REST_TIME}.
   */
  readonly restTime?: Maybe<Milliseconds>;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_TAB_RETURN_TIME}.
   */
  readonly returnTime?: Maybe<Milliseconds>;
  /**
   * The front part of each question's id, so that whoever gets an answer can tell which desk it is for. Defaults to a name that is made anew for each desk.
   *
   * It has to differ for each desk, since a page leaves alone a question whose id it has seen.
   */
  readonly name?: Maybe<string>;
  /**
   * When a page was last seen that may come back. Defaults to now, since the pages of a host that starts again are on their way.
   *
   * A desk that lives for one question only has to be told, or it waits each time that nobody is there. 0 = none is expected.
   */
  readonly leftAt?: Maybe<UnixDateTimeMillisecondsNumber>;
  /**
   * Whether a page that did not answer is open for sure. Defaults to true. False = the host cannot see a page close, so a silent one may be gone, and the sentence says so.
   */
  readonly isSureOpen?: Maybe<boolean>;
}

/**
 * A question that is out.
 */
interface DbxEditorTabWait {
  readonly onAnswer: (tab: DbxEditorTabId, answer: DbxEditorTabAnswer) => void;
  readonly onLeave: (tab: DbxEditorTabId) => void;
}

/**
 * What came back for one question.
 */
interface DbxEditorTabRound {
  readonly answers: ReadonlyMap<DbxEditorTabId, DbxEditorTabAnswer>;
  /**
   * The pages that are open and did not answer.
   */
  readonly silent: readonly DbxEditorTabSilent[];
}

/**
 * When a page that may come back was last seen.
 */
interface DbxEditorTabLeft {
  readonly at: UnixDateTimeMillisecondsNumber;
  readonly tab?: Maybe<DbxEditorTabId>;
}

/**
 * The host's half of the connection to open editor pages. It knows which pages can be asked, passes a question on, and collects the answers.
 *
 * It keeps no answer, so none is older than its question. It knows nothing of the way in: the app gives it `send`, and hands it what the pages post.
 *
 * @example
 * ```ts
 * const desk = new DbxEditorTabDesk({ send: (question) => stream.publish(question) });
 *
 * app.post('/editor-tab/message', (request) => desk.receive(request.body)); // from a page
 * app.post('/editor-tab/ask', (request) => desk.ask(request.body)); // from a command
 * ```
 *
 * @example
 * ```ts
 * // a server that keeps nothing in memory between two requests makes a desk for each ask
 * const desk = new DbxEditorTabDesk({ name: askId, leftAt: lastLeftAt ?? 0, isSureOpen: false, send: (question) => leaveForPages(question) });
 *
 * openPages.forEach(({ tab, title }) => desk.receive({ type: 'hello', tab, title }));
 * const reply = await desk.ask({ request: { type: 'read' } });
 * ```
 */
export class DbxEditorTabDesk {
  /**
   * The titles of the pages that can be asked.
   */
  private readonly _titles = new Map<DbxEditorTabId, string>();
  /**
   * How many streams each page has open.
   */
  private readonly _streams = new Map<DbxEditorTabId, number>();
  private readonly _waits = new Map<DbxEditorTabQuestionId, DbxEditorTabWait>();
  private readonly _arrivals = new Set<() => void>();
  /**
   * Part of every question's id. A page keeps the ids it has seen, also when the host starts again.
   */
  private readonly _name: string;
  private _count = 0;
  /**
   * None = no page is expected back.
   */
  private _left: Maybe<DbxEditorTabLeft>;

  constructor(private readonly _config: DbxEditorTabDeskConfig) {
    this._name = _config.name ?? makeDbxEditorTabId();
    this._left = { at: _config.leftAt ?? Date.now() };
  }

  /**
   * The pages that can be asked right now.
   *
   * @returns Their names.
   */
  get tabs(): readonly DbxEditorTabId[] {
    return Array.from(this._titles.keys());
  }

  // MARK: Pages
  /**
   * Takes what a page posted.
   *
   * @param input - The body, already parsed.
   * @returns Whether it was a message of a page.
   */
  receive(input: unknown): boolean {
    const message = readDbxEditorTabMessage(input);

    switch (message?.type) {
      case 'hello':
        this._titles.set(message.tab, message.title);
        this._arrivals.forEach((x) => x());
        break;
      case 'answer':
        this._waits.get(message.question)?.onAnswer(message.tab, message.answer);
        break;
      case 'bye':
        this._leave(message.tab);

        // its stream may have closed first
        if (message.isOff && this._left?.tab === message.tab) {
          this._left = undefined;
        }
        break;
      case undefined:
        break;
    }

    return message != null;
  }

  /**
   * Ties a page to a stream of its own, so that a page that crashed is gone too. Without it a page is gone only when it says so.
   *
   * @param tab - The page.
   * @returns Call it when that stream closes.
   */
  follow(tab: DbxEditorTabId): DbxEditorTabUnfollowFunction {
    let isOpen = true;
    this._streams.set(tab, (this._streams.get(tab) ?? 0) + 1);

    return () => {
      if (isOpen) {
        isOpen = false;
        const count = (this._streams.get(tab) ?? 1) - 1; // a page may have opened the next stream before the last one is seen to close

        if (count > 0) {
          this._streams.set(tab, count);
        } else {
          this._streams.delete(tab);
          this._leave(tab);
        }
      }
    };
  }

  private _leave(tab: DbxEditorTabId): void {
    if (this._titles.delete(tab)) {
      this._left = { tab, at: Date.now() };
    }

    this._waits.forEach((x) => x.onLeave(tab));
  }

  // MARK: Asking
  /**
   * Asks the open pages, and answers when they did.
   *
   * - `read` with no page named asks all of them.
   * - `select` and `show` go to one page: the one that is named, or else the one that was used last. With a document, it is the last used one that has it open. When only one page is open, it is asked at once.
   * - When no page is open, and one left a moment ago, it waits for that to come back, since it may only be loading again. The same when all of them leave while they are asked.
   *
   * @param input - What the command sent, already parsed.
   * @returns The reports, or a refusal with a sentence. It never rejects because of a page.
   */
  async ask(input: unknown): Promise<DbxEditorTabReply> {
    const { request, tab } = readDbxEditorTabAsk(input) ?? {};
    let result: DbxEditorTabReply;

    if (request == null) {
      result = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_BAD_REQUEST_CODE, message: 'That is no request that a page understands.' });
    } else if (tab == null) {
      result = await this._askOpen(request);

      // all of them may have left while they were asked, such as to load again. A goodbye that crosses a network comes late
      if (this._isNone(result)) {
        result = await this._askOpen(request);
      }
    } else {
      result = this._titles.has(tab) ? this._replyOf(await this._question(request, [tab])) : this._none();

      if (this._isNone(result)) {
        result = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_GONE_CODE, message: `The page ${tab} was closed or loaded again, or it was switched off.${this._openText()}`, at: tab });
      }
    }

    return result;
  }

  /**
   * Asks whatever is open. When nothing is, it waits for a page that left a moment ago.
   *
   * @param request - The request.
   * @returns The answers. None was open = the refusal of {@link _none}.
   */
  private async _askOpen(request: DbxEditorTabRequest): Promise<DbxEditorTabReply> {
    let result: DbxEditorTabReply;

    if (this._titles.size === 0) {
      await this._arrival();
    }

    if (this._titles.size === 0) {
      result = this._none();
    } else if (request.type === 'read') {
      result = this._withDocument(this._replyOf(await this._question(request, this.tabs)), request.document);
    } else if (this._titles.size === 1) {
      result = this._replyOf(await this._question(request, this.tabs)); // it knows its last used document itself
    } else {
      result = await this._askLastUsed(request);
    }

    return result;
  }

  /**
   * Finds the page first, and then names page and document in the question, so that nothing changes in between.
   *
   * @param request - The request.
   * @returns The answer of that page.
   */
  private async _askLastUsed(request: DbxEditorTabRequest): Promise<DbxEditorTabReply> {
    const found = this._withDocument(this._replyOf(await this._question({ type: 'read' }, this.tabs)), request.document);
    let result: DbxEditorTabReply = found;

    if (found.ok) {
      const { tab, editors } = found.reports[0];
      const document = request.document ?? editors.find((x) => x.isActive)?.document;
      result = document == null ? dbxEditorTabRefused({ code: DBX_EDITOR_TAB_NO_DOCUMENT_CODE, message: 'No document is open on that page.' }) : this._replyOf(await this._question({ ...request, document }, [tab]));
    }

    return result;
  }

  private _question(request: DbxEditorTabRequest, tabs: readonly DbxEditorTabId[]): Promise<DbxEditorTabRound> {
    const { send, answerTime: inputAnswerTime, restTime, isSureOpen } = this._config;
    const reason = isSureOpen === false ? 'it may be closed, or the browser put it to sleep.' : undefined;
    const answerTime = inputAnswerTime ?? DEFAULT_DBX_EDITOR_TAB_ANSWER_TIME;
    const id: DbxEditorTabQuestionId = `${this._name}-${(this._count += 1)}`;
    const open = new Set(tabs);
    const answers = new Map<DbxEditorTabId, DbxEditorTabAnswer>();

    return new Promise((resolve) => {
      let isResting = false;

      const finish = () => {
        clearTimeout(timer);
        this._waits.delete(id);
        resolve({ answers, silent: Array.from(open).map((tab) => ({ tab, title: this._titles.get(tab) ?? '', reason })) });
      };
      const next = () => {
        if (open.size === 0) {
          finish();
        } else if (answers.size > 0 && !isResting) {
          isResting = true;
          clearTimeout(timer);
          timer = setTimeout(finish, restTime ?? DEFAULT_DBX_EDITOR_TAB_REST_TIME);
        }
      };

      let timer = setTimeout(finish, answerTime);

      this._waits.set(id, {
        onAnswer: (tab, answer) => {
          if (open.delete(tab)) {
            answers.set(tab, answer);
            next();
          }
        },
        onLeave: (tab) => {
          if (open.delete(tab)) {
            next();
          }
        }
      });

      send({ id, to: tabs.length === 1 ? tabs[0] : undefined, until: Date.now() + answerTime, request });
    });
  }

  /**
   * Waits for a page that went a moment ago, since it may only be loading again.
   *
   * @returns When a page is there, or none is expected any more.
   */
  private async _arrival(): Promise<void> {
    const time = this._left == null ? 0 : this._left.at + (this._config.returnTime ?? DEFAULT_DBX_EDITOR_TAB_RETURN_TIME) - Date.now();

    if (time > 0) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          this._arrivals.delete(finish);
          resolve();
        };
        const timer = setTimeout(finish, time);
        this._arrivals.add(finish);
      });
    }
  }

  // MARK: Replies
  private _replyOf({ answers, silent: unanswered }: DbxEditorTabRound): DbxEditorTabReply {
    const usedTimeOf = ({ usedAt, isVisible }: DbxEditorTabReport) => (usedAt == null ? Number(isVisible) : Date.parse(usedAt));
    const reports: DbxEditorTabReport[] = [];
    const refused: DbxEditorTabRefused[] = [];
    const silent = [...unanswered];

    answers.forEach((answer, tab) => {
      if (answer.ok) {
        reports.push(answer.report);
      } else {
        refused.push(answer);
        silent.push({ tab, title: this._titles.get(tab) ?? '', reason: answer.refusal.message });
      }
    });

    let result: DbxEditorTabReply;

    if (reports.length > 0) {
      result = { ok: true, reports: reports.sort((a, b) => usedTimeOf(b) - usedTimeOf(a)), silent };
    } else if (refused.length > 0) {
      result = refused[0];
    } else if (silent.length > 0) {
      const { tab, title } = silent[silent.length - 1];
      const stateText = this._config.isSureOpen === false ? 'did not answer. It may be closed, or the browser put it to sleep.' : 'is open and did not answer. The browser may have put it to sleep.';
      result = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_SILENT_CODE, message: `“${title}” ${stateText} Bring it to the front, and ask again.`, at: tab });
    } else {
      result = this._none();
    }

    return result;
  }

  private _withDocument(reply: DbxEditorTabReply, document: Maybe<string>): DbxEditorTabReply {
    let result = reply;

    if (reply.ok && document != null) {
      const reports = reply.reports.filter((x) => x.editors.some((y) => y.document === document));

      if (reports.length > 0) {
        result = { ...reply, reports };
      } else {
        const open = reply.reports.flatMap((x) => x.editors.map((y) => y.document));
        const silentText = reply.silent.map((x) => ` “${x.title}” did not answer, and may have it.`).join('');
        result = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_NO_DOCUMENT_CODE, message: `${document} is open on no page. Open: ${open.join(', ') || 'nothing'}.${silentText}`, at: document });
      }
    }

    return result;
  }

  private _none(): DbxEditorTabRefused {
    return dbxEditorTabRefused({ code: DBX_EDITOR_TAB_NONE_CODE, message: 'No open page lets an agent look into it. Open the page in a browser, and turn on its switch for an agent.' });
  }

  private _isNone(reply: DbxEditorTabReply): boolean {
    return !reply.ok && reply.refusal.code === DBX_EDITOR_TAB_NONE_CODE;
  }

  private _openText(): string {
    const open = Array.from(this._titles).map(([tab, title]) => `${tab} “${title}”`);
    return open.length > 0 ? ` Open now: ${open.join(', ')}.` : '';
  }
}
