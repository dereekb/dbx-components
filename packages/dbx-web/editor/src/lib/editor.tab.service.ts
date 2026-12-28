import { afterNextRender, computed, DOCUMENT, effect, EnvironmentInjector, inject, Injectable, runInInjectionContext, type Signal, signal, untracked } from '@angular/core';
import { clean, type LimitedStorageAccessor, SimpleStorageAccessorFactory } from '@dereekb/dbx-core';
import {
  DBX_EDITOR_TAB_ANSWER_LOST_CODE,
  DBX_EDITOR_TAB_BAD_REQUEST_CODE,
  DBX_EDITOR_TAB_BUSY_CODE,
  DBX_EDITOR_TAB_NO_DOCUMENT_CODE,
  DBX_EDITOR_TAB_NO_SUCH_ADDRESS_CODE,
  DBX_EDITOR_TAB_NO_SUCH_PROPOSAL_CODE,
  DBX_EDITOR_TAB_NOT_LOADED_CODE,
  DBX_EDITOR_TAB_OFF_CODE,
  type DbxEditorTabAnswer,
  type DbxEditorTabId,
  type DbxEditorTabMessage,
  type DbxEditorTabQuestion,
  type DbxEditorTabQuestionId,
  type DbxEditorTabRefusal,
  dbxEditorTabRefused,
  type DbxEditorTabReport,
  type DbxEditorTabSelectRequest,
  type DbxEditorTabShowRequest,
  makeDbxEditorTabId,
  readDbxEditorTabRequest
} from '@dereekb/dbx-web/editor-tab';
import { type Maybe, type UnixDateTimeMillisecondsNumber } from '@dereekb/util';
import { catchError, defer, first, of } from 'rxjs';
import { type DbxEditorDocumentId } from './editor';
import { isDbxEditorTypingTarget } from './editor.canvas';
import { DbxEditorRegistry } from './editor.registry';
import { type DbxEditorSession } from './editor.session';
import { DBX_EDITOR_TAB_LINK_FACTORY, type DbxEditorTabLink } from './editor.tab.link';
import { dbxEditorTabEditorOf } from './editor.tab.report';

/**
 * The prefix of the key that remembers how the switch was left.
 */
export const DBX_EDITOR_TAB_STORAGE_PREFIX = 'dbx-editor-tab';

const DBX_EDITOR_TAB_STORAGE_KEY = 'on';

/**
 * Takes a switch back that was registered in the {@link DbxEditorTabService}.
 */
export type DbxEditorTabUnregisterSwitchFunction = () => void;

/**
 * The page's half of the connection for an agent: it answers what is open, selected and unsaved, and sets the selection.
 *
 * It answers from the `DbxEditorRegistry` at the moment it is asked, and keeps nothing. It cannot change a document.
 *
 * The person decides. Until `setOn(true)`, and while no `<dbx-editor-tab-switch>` is drawn, no connection is open and every request is refused, whatever way it came in.
 *
 * The way in is the app's, see `provideDbxEditorTab()`. An app may also call `answer()` itself.
 */
@Injectable({ providedIn: 'root' })
export class DbxEditorTabService {
  private readonly _document = inject(DOCUMENT);
  private readonly _registry = inject(DbxEditorRegistry);
  private readonly _injector = inject(EnvironmentInjector);
  private readonly _linkFactory = inject(DBX_EDITOR_TAB_LINK_FACTORY, { optional: true });
  private readonly _accessor = this._makeAccessor();

  private readonly _isOnSignal = signal(false);
  private readonly _switchCountSignal = signal(0);
  private readonly _isConnectedSignal = signal(false);
  private readonly _lastAskedAtSignal = signal<Maybe<Date>>(undefined);

  /**
   * The questions this page has taken, until nobody waits for them any more. A stream may send one again.
   */
  private readonly _seen = new Map<DbxEditorTabQuestionId, UnixDateTimeMillisecondsNumber>();
  private _link: Maybe<DbxEditorTabLink>;
  /**
   * Whether somebody used the switch on this page. What was stored must not go over that.
   */
  private _isDecidedHere = false;
  /**
   * When the window lost the focus.
   */
  private _usedAt: Maybe<Date>;

  /**
   * Names this visit of the page.
   */
  readonly tab: DbxEditorTabId = makeDbxEditorTabId();

  /**
   * Whether somebody lets an agent look into this page.
   */
  readonly isOnSignal = this._isOnSignal.asReadonly();
  /**
   * Whether requests are answered: it is on, and a switch is drawn that says so.
   */
  readonly isOpenSignal: Signal<boolean> = computed(() => {
    const _switchCount = this._switchCountSignal();
    return this._isOnSignal() && _switchCount > 0;
  });
  /**
   * Whether a host is there.
   */
  readonly isConnectedSignal: Signal<boolean> = computed(() => {
    const _isConnected = this._isConnectedSignal();
    return this.isOpenSignal() && _isConnected;
  });
  /**
   * When an agent last asked something.
   */
  readonly lastAskedAtSignal = this._lastAskedAtSignal.asReadonly();

  constructor() {
    this._readStored();
    this._listenToWindow();

    effect((onCleanup) => {
      if (this.isOpenSignal()) {
        onCleanup(untracked(() => this._open()));
      }
    });
  }

  // MARK: Switch
  /**
   * Lets an agent look into this page, or not any more. The next page that is opened in this browser starts the same way, and other pages that are open stay as they are.
   *
   * @param isOn - Whether it may.
   */
  setOn(isOn: boolean): void {
    this._isDecidedHere = true;
    this._isOnSignal.set(isOn);

    defer(() => (this._accessor == null ? of(undefined) : this._accessor.set(DBX_EDITOR_TAB_STORAGE_KEY, isOn)))
      .pipe(catchError(() => of(undefined))) // storage that is full or blocked is the same as none
      .subscribe();
  }

  /**
   * Says that a switch is drawn, so that somebody can see that an agent may look, and turn it off.
   *
   * @returns Takes it back.
   */
  registerSwitch(): DbxEditorTabUnregisterSwitchFunction {
    let isRegistered = true;
    this._switchCountSignal.update((x) => x + 1);

    return () => {
      if (isRegistered) {
        isRegistered = false;
        this._switchCountSignal.update((x) => x - 1);
      }
    };
  }

  // MARK: Answering
  /**
   * Answers a request, whatever way it came in.
   *
   * It never moves the focus, and never sets the selection while that would throw away what somebody is typing, or has typed and not applied yet.
   *
   * @param input - What came. It may be anything.
   * @returns The report as it is after the request, or a refusal with a sentence.
   */
  async answer(input: unknown): Promise<DbxEditorTabAnswer> {
    let result: DbxEditorTabAnswer;

    if (untracked(this.isOpenSignal)) {
      const request = readDbxEditorTabRequest(input);
      this._lastAskedAtSignal.set(new Date());

      if (request == null) {
        result = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_BAD_REQUEST_CODE, message: 'This page does not know that request. The page may be older than the command, so ask the person to load it again.' });
      } else if (request.type === 'read') {
        result = this._reported(request.document);
      } else {
        const session = this._sessionOf(request.document);
        let refusal: Maybe<DbxEditorTabRefusal>;

        if (session == null) {
          refusal = this._noDocument(request.document);
        } else if (request.type === 'select') {
          refusal = await this._select(session, request);
        } else {
          refusal = await this._show(session, request);
        }

        result = refusal == null ? this._reported(session?.id) : dbxEditorTabRefused(refusal);
      }
    } else {
      result = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_OFF_CODE, message: 'This page does not let an agent look into it. Ask the person to turn on its switch for an agent.' });
    }

    return result;
  }

  /**
   * Finds an editor. When a document is open in two of them, it is the one that was used last.
   *
   * @param document - Its document. None = the editor that was used last.
   * @returns Its session.
   */
  private _sessionOf(document: Maybe<DbxEditorDocumentId>): Maybe<DbxEditorSession> {
    const editors = untracked(this._registry.editorsSignal);
    return document == null ? editors.at(-1) : editors.findLast((x) => x.id === document);
  }

  /**
   * Makes the report of this page.
   *
   * @param document - The document it is about. When it is not open here, all are told, so that somebody sees what is.
   * @returns The answer.
   */
  private _reported(document: Maybe<DbxEditorDocumentId>): DbxEditorTabAnswer {
    const now = new Date();

    const report = untracked((): DbxEditorTabReport => {
      const active = this._registry.activeSignal();
      const editors = this._registry
        .editorsSignal()
        .map((session) => {
          const { labelSignal, canvas } = this._registry.infoOf(session) ?? {};
          return dbxEditorTabEditorOf({ session, label: labelSignal?.(), isActive: session === active, unapplied: canvas?.unapplied() });
        })
        .reverse(); // the one used last comes first
      const named = editors.filter((x) => x.document === document);

      return {
        tab: this.tab,
        title: this._document.title,
        at: now.toISOString(),
        usedAt: (this._document.hasFocus() ? now : this._usedAt)?.toISOString(),
        isVisible: this._document.visibilityState === 'visible',
        editors: named.length > 0 ? named : editors
      };
    });

    return { ok: true, report };
  }

  private _noDocument(document: Maybe<DbxEditorDocumentId>): DbxEditorTabRefusal {
    const open = untracked(this._registry.editorsSignal).map((x) => x.id);
    return { code: DBX_EDITOR_TAB_NO_DOCUMENT_CODE, message: document == null ? 'No document is open on this page.' : `${document} is not open on this page. Open: ${open.join(', ') || 'nothing'}.`, at: document };
  }

  private async _select(session: DbxEditorSession, { addresses }: DbxEditorTabSelectRequest): Promise<Maybe<DbxEditorTabRefusal>> {
    const leftAlone = 'the selection was left alone';
    // a text that is typed on the page stays as it is when the selection changes. A field in the panel would go
    const isTypingOnPage = this._isTypingOnPage(session);
    let result = this._notLoaded(session) ?? (isTypingOnPage ? undefined : this._busy(session, leftAlone)) ?? this._unapplied(session, leftAlone);

    if (result == null) {
      const [missing] = session.setSelection(addresses);
      const main = addresses.at(-1);

      if (missing != null) {
        result = { code: DBX_EDITOR_TAB_NO_SUCH_ADDRESS_CODE, message: `There is no ${missing} in the document that is on show, so the selection was left alone.`, at: missing };
      } else if (main != null && !isTypingOnPage) {
        await this._rendered(); // an app may turn its page to what is selected, and that is not drawn yet
        this._registry.infoOf(session)?.canvas.bringIntoView(main);
      }
    }

    return result;
  }

  private async _show(session: DbxEditorSession, { proposal: id }: DbxEditorTabShowRequest): Promise<Maybe<DbxEditorTabRefusal>> {
    const leftAlone = 'the page was left as it is';
    let result = this._notLoaded(session) ?? this._busy(session, leftAlone) ?? this._unapplied(session, leftAlone);

    if (result == null) {
      const isShown = await session.showProposal(id);

      if (id != null) {
        const proposal = untracked(session.proposalsSignal).find((x) => x.entry.id === id);

        if (!isShown) {
          const reason = proposal?.result.ok === false ? `The proposal ${id} does not fit the document any more: ${proposal.result.refusal.message}` : `The proposal ${id} is not pending.`;
          result = { code: DBX_EDITOR_TAB_NO_SUCH_PROPOSAL_CODE, message: reason, at: id };
        } else if (proposal?.result.ok && proposal.result.touched.length > 0) {
          await this._rendered(); // something new is not drawn yet
          this._registry.infoOf(session)?.canvas.bringIntoView(proposal.result.touched[0]);
        }
      }
    }

    return result;
  }

  private _notLoaded(session: DbxEditorSession): Maybe<DbxEditorTabRefusal> {
    const isLoaded = untracked(session.loadingStateSignal).value != null;
    return isLoaded ? undefined : { code: DBX_EDITOR_TAB_NOT_LOADED_CODE, message: `${this._nameOf(session)} is not loaded yet, or its load failed.`, at: session.id };
  }

  // MARK: Disturbing
  /**
   * Whether the focus is in a text on the page itself. Such a text belongs to the page and not to the selection.
   *
   * @param session - The editor.
   * @returns True when it is.
   */
  private _isTypingOnPage(session: DbxEditorSession): boolean {
    const canvas = this._registry.infoOf(session)?.canvas;
    const { activeElement } = this._document;
    return canvas != null && activeElement?.closest('.dbx-editor-text') != null && canvas.isInPage(activeElement) && !canvas.isInPanel(activeElement);
  }

  /**
   * Whether somebody types or drags in an editor. It counts while another window has the focus too, since they come back to it.
   *
   * @param session - The editor.
   * @param leftAlone - What was not done then.
   * @returns Why nothing may change. None = nobody is disturbed.
   */
  private _busy(session: DbxEditorSession, leftAlone: string): Maybe<DbxEditorTabRefusal> {
    const { element, canvas } = this._registry.infoOf(session) ?? {};
    const { activeElement } = this._document;
    // a tool may type in a layer above the page
    const isTyping = isDbxEditorTypingTarget(activeElement) && (element?.contains(activeElement) === true || activeElement?.closest('.cdk-overlay-container') != null);
    const isDragging = untracked(() => canvas?.draggedSignal() != null || session.statusSignal().isDrafting);
    let result: Maybe<DbxEditorTabRefusal>;

    if (isTyping) {
      result = { code: DBX_EDITOR_TAB_BUSY_CODE, message: `Somebody is typing in ${this._nameOf(session)}, so ${leftAlone}. Ask them to click on the page, and try again.`, at: session.id };
    } else if (isDragging) {
      result = { code: DBX_EDITOR_TAB_BUSY_CODE, message: `Somebody is changing something in ${this._nameOf(session)} right now, so ${leftAlone}. Try again when they are done.`, at: session.id };
    }

    return result;
  }

  /**
   * Whether a tool holds a text that somebody typed and has not applied yet. The tools are made anew with the selection, so it would be gone.
   *
   * @param session - The editor.
   * @param leftAlone - What was not done then.
   * @returns Why nothing may change. None = no tool holds one.
   */
  private _unapplied(session: DbxEditorSession, leftAlone: string): Maybe<DbxEditorTabRefusal> {
    const names = untracked(() => this._registry.infoOf(session)?.canvas.unapplied()) ?? [];
    const where = names.map((x) => `“${x}”`).join(' and ');
    return names.length === 0 ? undefined : { code: DBX_EDITOR_TAB_BUSY_CODE, message: `Somebody typed in ${where} of ${this._nameOf(session)} and has not applied it yet, so ${leftAlone}. Ask them to apply it or to take it back, and try again.`, at: session.id };
  }

  private _nameOf(session: DbxEditorSession): string {
    const label = untracked(() => this._registry.infoOf(session)?.labelSignal());
    return label ? `“${label}”` : (session.id ?? 'the document');
  }

  private _rendered(): Promise<void> {
    return new Promise((resolve) => {
      afterNextRender({ read: () => resolve() }, { injector: this._injector });
    });
  }

  // MARK: Way In
  /**
   * Opens the way in.
   *
   * @returns Closes it again, and says so.
   */
  private _open(): () => void {
    this._link ??= this._linkFactory == null ? undefined : runInInjectionContext(this._injector, () => this._linkFactory?.(this.tab));

    const link = this._link;
    const window = this._document.defaultView;
    const send = (message: DbxEditorTabMessage) => link?.send(message).catch(() => undefined); // the switch shows whether a host is there
    const hello = () => void send({ type: 'hello', tab: this.tab, title: this._document.title });

    const subscription = link?.events$.subscribe({
      next: (event) => {
        if ('question' in event) {
          void this._onQuestion(link, event.question);
        } else {
          this._isConnectedSignal.set(event.isConnected);

          if (event.isConnected) {
            hello();
          }
        }
      },
      error: () => this._isConnectedSignal.set(false)
    });

    const onPageHide = () => void send({ type: 'bye', tab: this.tab });
    const onPageShow = (event: PageTransitionEvent) => {
      // the browser may keep a page that somebody left, and bring it back as it was
      if (event.persisted) {
        hello();
      }
    };

    window?.addEventListener('pagehide', onPageHide);
    window?.addEventListener('pageshow', onPageShow);

    return () => {
      window?.removeEventListener('pagehide', onPageHide);
      window?.removeEventListener('pageshow', onPageShow);
      void send({ type: 'bye', tab: this.tab, isOff: !untracked(this._isOnSignal) }); // with the switch only gone from the page, it may be back soon
      subscription?.unsubscribe();
      this._isConnectedSignal.set(false);
    };
  }

  private async _onQuestion(link: DbxEditorTabLink, { id, to, until, request }: DbxEditorTabQuestion): Promise<void> {
    const now = Date.now();

    this._seen.forEach((x, y) => {
      if (x < now) {
        this._seen.delete(y);
      }
    });

    // a page that was asleep gets its old questions when it wakes, and nobody expects the selection to change then
    if ((to == null || to === this.tab) && now <= until && !this._seen.has(id)) {
      this._seen.set(id, until);

      const send = (answer: DbxEditorTabAnswer) => link.send({ type: 'answer', tab: this.tab, question: id, answer });

      try {
        await send(await this.answer(request));
      } catch {
        // otherwise the command waits for nothing. The error is left out, since it may hold what somebody typed
        await send(dbxEditorTabRefused({ code: DBX_EDITOR_TAB_ANSWER_LOST_CODE, message: 'The page answered, and the answer did not get through to the host. It may be too large.' })).catch(() => undefined);
      }
    }
  }

  // MARK: Setup
  private _makeAccessor(): Maybe<LimitedStorageAccessor<boolean>> {
    let result: Maybe<LimitedStorageAccessor<boolean>>;

    try {
      // blocked storage throws while the factory is made
      result = inject(SimpleStorageAccessorFactory, { optional: true })?.createStorageAccessor<boolean>({ prefix: DBX_EDITOR_TAB_STORAGE_PREFIX });
    } catch {
      result = undefined;
    }

    return result;
  }

  private _readStored(): void {
    defer(() => (this._accessor == null ? of(undefined) : this._accessor.get(DBX_EDITOR_TAB_STORAGE_KEY)))
      .pipe(
        first(),
        catchError(() => of(undefined))
      )
      .subscribe((x) => {
        if (!this._isDecidedHere) {
          this._isOnSignal.set(x === true);
        }
      });
  }

  private _listenToWindow(): void {
    const window = this._document.defaultView;
    const onBlur = () => (this._usedAt = new Date());

    window?.addEventListener('blur', onBlur);
    clean(() => window?.removeEventListener('blur', onBlur));
  }
}
