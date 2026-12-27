import { type EditorTabUserDocument, type TellEditorTabUserResult } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorTabAnswer, type DbxEditorTabId, type DbxEditorTabMessage, type DbxEditorTabQuestionId, type DbxEditorTabReport, type DbxEditorTabRequest, readDbxEditorTabRequest } from '@dereekb/util/editor-tab';

/**
 * Sends a message of a page to the server.
 */
export type DemoEditorTabPageTellFunction = (message: DbxEditorTabMessage) => Promise<TellEditorTabUserResult>;

/**
 * Config of a {@link DemoEditorTabPage}.
 */
export interface DemoEditorTabPageConfig {
  readonly tab: DbxEditorTabId;
  readonly title?: Maybe<string>;
  /**
   * The document of the person, which the page listens to.
   */
  readonly user: EditorTabUserDocument;
  readonly tell: DemoEditorTabPageTellFunction;
  /**
   * What it answers. None = it never answers. Defaults to a report with {@link DemoEditorTabPage.document} open.
   */
  readonly answer?: Maybe<(request: DbxEditorTabRequest) => Maybe<DbxEditorTabAnswer>>;
  /**
   * When somebody last had the page in front of them.
   */
  readonly usedAt?: Maybe<Date>;
  /**
   * The document that is open on it.
   */
  readonly document?: Maybe<string>;
}

/**
 * Stands in for a page with an open editor: it says hello, listens to the document of its person, and answers the questions that are for it.
 */
export class DemoEditorTabPage {
  /**
   * What it was asked.
   */
  readonly asked: DbxEditorTabRequest[] = [];
  /**
   * What the server said to its answers.
   */
  readonly told: Promise<TellEditorTabUserResult>[] = [];

  private readonly _seen = new Set<DbxEditorTabQuestionId>();
  private _stop: Maybe<() => void>;

  constructor(private readonly _config: DemoEditorTabPageConfig) {}

  get document(): string {
    return this._config.document ?? 'pages/menu';
  }

  report(): DbxEditorTabReport {
    const { tab, title, usedAt } = this._config;

    return {
      tab,
      title: title ?? 'Weekly menu',
      at: new Date().toISOString(),
      usedAt: usedAt?.toISOString(),
      isVisible: true,
      editors: [{ document: this.document, isActive: true, state: 'ready', saveMode: 'manual', save: 'idle', selection: [], unsaved: [], isDrafting: false, problems: [], proposals: [] }]
    };
  }

  async open(): Promise<void> {
    const { tab, title, user, tell } = this._config;
    await tell({ type: 'hello', tab, title: title ?? 'Weekly menu' });

    const subscription = user.accessor.stream().subscribe((x) => {
      const questions = x.data()?.q ?? [];
      questions.filter((q) => (q.t == null || q.t === tab) && !this._seen.has(q.i)).forEach((q) => this._answer(q.i, readDbxEditorTabRequest(JSON.parse(q.r))));
    });

    this._stop = () => subscription.unsubscribe();
  }

  /**
   * The page closes, loads again, or is switched off.
   *
   * @param isOff - Whether somebody switched it off.
   */
  async close(isOff?: Maybe<boolean>): Promise<void> {
    this.crash();
    await this._config.tell({ type: 'bye', tab: this._config.tab, isOff });
  }

  /**
   * The page goes without a word.
   */
  crash(): void {
    this._stop?.();
    this._stop = undefined;
  }

  private _answer(question: DbxEditorTabQuestionId, request: Maybe<DbxEditorTabRequest>): void {
    const { tab, tell, answer: makeAnswer } = this._config;
    this._seen.add(question);

    if (request != null) {
      this.asked.push(request);
      const answer = makeAnswer ? makeAnswer(request) : ({ ok: true, report: this.report() } as const);

      if (answer != null) {
        const told = tell({ type: 'answer', tab, question, answer });
        told.catch(() => undefined); // a test that expects a refusal looks at it itself
        this.told.push(told);
      }
    }
  }
}
