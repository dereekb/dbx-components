import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DbxFirebaseAuthService, DbxFirebaseEmulatorService, FIREBASE_FUNCTIONS_TOKEN } from '@dereekb/dbx-firebase';
import { DbxEditorDirective, type DbxEditorDocumentSource, DbxEditorSectionDirective, type DbxEditorTabLink, type DbxEditorTabLinkEvent, DbxEditorTabService, type DbxEditorTool, DbxEditorToolPanelComponent, provideDbxEditorTab } from '@dereekb/dbx-web/editor';
import { EditorTabFirestoreCollections, EditorTabFunctions, type EditorTabUser, type EditorTabUserQuestion, type TellEditorTabUserParams, type TellEditorTabUserResult } from '@dereekb/firebase';
import { successResult } from '@dereekb/rxjs';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { type DbxEditorTabAnswer, type DbxEditorTabMessage, type DbxEditorTabQuestion } from '@dereekb/util/editor-tab';
import { BehaviorSubject, Observable, of, type Subscriber, type Subscription } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DBX_FIREBASE_EDITOR_TAB_DROPPED_HELLO_TIME, DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME, DBX_FIREBASE_EDITOR_TAB_RETRY_TIME, dbxFirebaseEditorTabLink, DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME } from './editor.tab.firebase.link';

const TAB = 'tab001';
const HOUR: Milliseconds = 60 * 60 * 1000;
const URL_OF_TELL = 'http://localhost:9902/demo-test/us-central1/callModel';
const REPORTED: DbxEditorTabAnswer = { ok: true, report: { tab: TAB, title: 'Menu', at: '2026-01-01T12:00:00.000Z', usedAt: '2026-01-01T11:59:00.000Z', isVisible: true, editors: [] } };

/**
 * Stands in for the server and the signed-in person.
 */
class TestServer {
  readonly uid$ = new BehaviorSubject<Maybe<string>>('u1');
  readonly token$ = new BehaviorSubject<Maybe<string>>('token-1');
  /**
   * Who is listened to, and what they are handed.
   */
  readonly listeners = new Map<string, Subscriber<{ data(): Maybe<EditorTabUser> }>>();
  readonly loaded: string[] = [];
  readonly told: DbxEditorTabMessage[] = [];
  readonly logOutHooks = new Set<(context: { readonly uid: Maybe<string> }) => Promise<unknown>>();
  readonly fetched = vi.fn();
  readonly users = new Map<string, EditorTabUser>();

  /**
   * How far its clock is ahead of the one of the page.
   */
  ahead: Milliseconds = 0;
  /**
   * How long it takes to answer a function.
   */
  delay: Milliseconds = 0;
  isDown = false;
  /**
   * Whether it keeps the pages that say hello.
   */
  isKeeping = true;
  goodbyeStatus = 200;

  get now(): number {
    return Date.now() + this.ahead;
  }

  get types(): string[] {
    return this.told.map((x) => x.type);
  }

  tell({ message: json }: TellEditorTabUserParams): Promise<TellEditorTabUserResult> {
    const message = JSON.parse(json) as DbxEditorTabMessage;
    const uid = this.uid$.value as string;
    this.told.push(message);

    return new Promise((resolve, reject) => {
      const answer = () => {
        if (this.isDown) {
          reject(new Error('unavailable'));
        } else {
          if (message.type === 'hello' && this.isKeeping) {
            this.change(uid, { p: [{ t: message.tab, n: message.title, e: new Date(this.now + HOUR) }] });
          }
          resolve({ at: this.now, isTaken: true });
        }
      };

      // a timer of 0 ms takes 1 ms while the fake clock moves
      if (this.delay === 0) {
        queueMicrotask(answer);
      } else {
        setTimeout(answer, this.delay);
      }
    });
  }

  change(uid: string, change: Partial<EditorTabUser>): void {
    const next: EditorTabUser = { ...(this.users.get(uid) ?? { uid, p: [], q: [], e: new Date() }), ...change };
    this.users.set(uid, next);
    this.listeners.get(uid)?.next({ data: () => next });
  }

  /**
   * Leaves questions for the pages of a person.
   *
   * @param questions - The questions. They count 8 s from now, unless they say otherwise.
   */
  ask(...questions: (Partial<EditorTabUserQuestion> & Pick<EditorTabUserQuestion, 'i'>)[]): void {
    this.change('u1', { q: questions.map((x) => ({ r: '{"type":"read"}', at: new Date(this.now), ms: 8000, ...x })) });
  }

  stream(uid: string): Observable<{ data(): Maybe<EditorTabUser> }> {
    return new Observable((subscriber) => {
      this.loaded.push(uid);
      this.listeners.set(uid, subscriber);
      queueMicrotask(() => subscriber.next({ data: () => this.users.get(uid) }));
      return () => {
        if (this.listeners.get(uid) === subscriber) {
          this.listeners.delete(uid);
        }
      };
    });
  }

  providers() {
    return [
      { provide: DbxFirebaseAuthService, useValue: { currentUid$: this.uid$, currentIdTokenString$: this.token$, registerBeforeLogOutHook: (hook: () => Promise<unknown>) => (this.logOutHooks.add(hook), () => this.logOutHooks.delete(hook)) } },
      { provide: DbxFirebaseEmulatorService, useValue: { functionsEmulatorOrigin: 'http://localhost:9902' } },
      { provide: FIREBASE_FUNCTIONS_TOKEN, useValue: { app: { options: { projectId: 'demo-test' } }, region: 'us-central1', customDomain: null } },
      { provide: EditorTabFirestoreCollections, useValue: { editorTabUserCollection: { documentAccessor: () => ({ loadDocumentForId: (uid: string) => ({ accessor: { stream: () => this.stream(uid) } }) }) } } },
      { provide: EditorTabFunctions, useValue: { editorTabUser: { invokeEditorTabUser: { tell: (x: TellEditorTabUserParams) => this.tell(x) } } } }
    ];
  }

  /**
   * The goodbyes that went out without the SDK.
   */
  get goodbyes(): DbxEditorTabMessage[] {
    return this.fetched.mock.calls.map(([, { body }]) => JSON.parse(JSON.parse(body).data.data.message));
  }
}

@Component({
  template: `
    <input class="words" aria-label="Words" />
  `
})
class TestWordsToolComponent {}

/**
 * A document with two sections that nobody can change, and a tool with a field.
 */
@Component({
  template: `
    <div [dbxEditor]="source" #editor="dbxEditor" dbxEditorLabel="Menu">
      <p dbxEditorSection="a">A</p>
      <p dbxEditorSection="b">B</p>
      <dbx-editor-tool-panel [tools]="tools"></dbx-editor-tool-panel>
    </div>
  `,
  imports: [DbxEditorDirective, DbxEditorSectionDirective, DbxEditorToolPanelComponent]
})
class TestMenuComponent {
  readonly source: DbxEditorDocumentSource<readonly string[], unknown, unknown> = {
    id: 'menu',
    snapshot$: of(successResult({ document: ['a', 'b'], revision: 1 })),
    nodeOf: (menu, address) => (menu.includes(address) ? { address, kind: 'text', label: address } : undefined),
    apply: () => Promise.reject(new Error('Nothing is changed here.')),
    save: () => Promise.reject(new Error('Nothing is saved here.'))
  };

  readonly tools: readonly DbxEditorTool<readonly string[], unknown>[] = [{ name: 'words', label: 'Words', kinds: ['text'], component: { componentClass: TestWordsToolComponent } }];
}

describe('dbxFirebaseEditorTabLink()', () => {
  let server: TestServer;
  let link: DbxEditorTabLink;
  let events: DbxEditorTabLinkEvent[];
  let subscription: Maybe<Subscription>;

  const pass = (ms: Milliseconds = 0) => vi.advanceTimersByTimeAsync(ms);
  const connections = () => events.flatMap((x) => ('isConnected' in x ? [x.isConnected] : []));
  const questions = (): DbxEditorTabQuestion[] => events.flatMap((x) => ('question' in x ? [x.question] : []));
  const hellos = () => server.types.filter((x) => x === 'hello').length;

  /**
   * Opens the link the way the page does: it says hello each time it is connected.
   */
  async function open(): Promise<void> {
    subscription = link.events$.subscribe((x) => {
      events.push(x);

      if ('isConnected' in x && x.isConnected) {
        link.send({ type: 'hello', tab: TAB, title: 'Menu' }).catch(() => undefined);
      }
    });
    await pass();
  }

  /**
   * Closes the link the way the page does.
   */
  async function close(): Promise<void> {
    link.send({ type: 'bye', tab: TAB, isOff: true }).catch(() => undefined);
    subscription?.unsubscribe();
    await pass();
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00.000Z') });
    events = [];
    subscription = undefined;
    server = new TestServer();
    server.fetched.mockImplementation(async () => ({ ok: server.goodbyeStatus === 200, status: server.goodbyeStatus }));
    vi.stubGlobal('fetch', server.fetched);
    TestBed.configureTestingModule({ providers: server.providers() });
    link = TestBed.runInInjectionContext(() => dbxFirebaseEditorTabLink({ tab: TAB }));
  });

  afterEach(() => {
    subscription?.unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('who is signed in', () => {
    it('should do nothing before somebody subscribes, and nothing after', async () => {
      await pass(HOUR);
      expect([server.loaded, server.told, server.logOutHooks.size]).toEqual([[], [], 0]);

      await open();
      expect(server.loaded).toEqual(['u1']);
      expect(server.logOutHooks.size).toBe(1);

      await close();
      const told = server.told.length;
      await pass(HOUR);
      expect([server.listeners.size, server.logOutHooks.size, server.told.length]).toEqual([0, 0, told]);
      await expect(link.send({ type: 'answer', tab: TAB, question: 'q-1', answer: REPORTED })).rejects.toThrow('This page is not connected.');
      expect(server.told).toHaveLength(told);
    });

    it('should not be connected while nobody is signed in', async () => {
      server.uid$.next(undefined);
      await open();

      expect(events).toEqual([{ isConnected: false }]);
      expect([server.loaded, server.told]).toEqual([[], []]);

      server.uid$.next('u1');
      await pass();
      expect(connections()).toEqual([false, true]);
      expect(server.types).toEqual(['hello']);
    });

    it('should listen to another person once they are signed in, and to nobody else', async () => {
      await open();
      server.uid$.next('u2');
      await pass();

      expect([...server.listeners.keys()]).toEqual(['u2']);
      expect(connections()).toEqual([true, true]);
      expect(server.goodbyes).toEqual([{ type: 'bye', tab: TAB, isOff: true }]); // for the first one, with their own token
      expect(server.fetched.mock.calls[0][1].headers.Authorization).toBe('Bearer token-1');
    });

    it('should say goodbye with the last token when somebody signs out in another tab', async () => {
      await open();
      server.token$.next(null); // Firebase takes the token away before it says that nobody is signed in
      server.uid$.next(undefined);
      await pass();

      expect(server.goodbyes).toEqual([{ type: 'bye', tab: TAB, isOff: true }]);
      expect(server.fetched.mock.calls[0][1].headers.Authorization).toBe('Bearer token-1');
      expect(connections()).toEqual([true, false]);
    });

    it('should say goodbye before somebody signs out, and not say hello meanwhile', async () => {
      await open();
      await pass(2 * DBX_FIREBASE_EDITOR_TAB_DROPPED_HELLO_TIME);
      await Promise.all([...server.logOutHooks].map((x) => x({ uid: 'u1' })));
      server.change('u1', { p: [] });
      await pass(1000);

      expect(server.goodbyes).toEqual([{ type: 'bye', tab: TAB, isOff: true }]);
      expect(hellos()).toBe(1);

      server.uid$.next(undefined);
      await pass();
      expect(connections()).toEqual([true, false]);
      expect(server.goodbyes).toHaveLength(1);
    });
  });

  describe('questions', () => {
    it('should pass on each question once', async () => {
      await open();
      server.ask({ i: 'a-1', t: TAB, r: '{"type":"select","addresses":["x"]}' });
      server.ask({ i: 'a-1', t: TAB, r: '{"type":"select","addresses":["x"]}' }, { i: 'b-1' });
      server.ask();

      expect(questions()).toEqual([
        { id: 'a-1', to: TAB, until: Date.now() + 8000, request: { type: 'select', addresses: ['x'] } },
        { id: 'b-1', to: undefined, until: Date.now() + 8000, request: { type: 'read' } }
      ]);
    });

    it.each([HOUR, -HOUR, 0])('should tell how long a question counts by the clock of the page, with the one of the server %d ms ahead', async (ahead) => {
      server.ahead = ahead;
      await open();
      server.ask({ i: 'a-1' });

      expect(questions()[0].until).toBe(Date.now() + 8000);
    });

    it('should hold a question back until the server has said what time it is, however long that takes', async () => {
      server.ahead = HOUR;
      server.delay = 5000;
      await open();
      const askedAt = Date.now();
      server.ask({ i: 'a-1' });
      await pass(4000);
      expect(questions()).toEqual([]);

      await pass(1000);
      expect(questions().map((x) => [x.id, x.until])).toEqual([['a-1', askedAt + 8000]]);
    });

    it('should let the page see that a question is over', async () => {
      server.ahead = -HOUR;
      await open();
      server.ask({ i: 'a-1', at: new Date(server.now - 8001) });

      expect(questions()[0].until).toBe(Date.now() - 1);
    });
  });

  describe('answers', () => {
    it('should send the times of a report by the clock of the server', async () => {
      server.ahead = HOUR;
      await open();
      await Promise.all([link.send({ type: 'answer', tab: TAB, question: 'a-1', answer: REPORTED }), pass()]);

      expect(server.told.at(-1)).toMatchObject({ type: 'answer', question: 'a-1', answer: { ok: true, report: { at: '2026-01-01T13:00:00.000Z', usedAt: '2026-01-01T12:59:00.000Z', title: 'Menu' } } });
    });

    it('should send a refusal as it is, and reject when an answer does not get through', async () => {
      const refused: DbxEditorTabAnswer = { ok: false, refusal: { code: 'X', message: 'No.' } };
      await open();
      await Promise.all([link.send({ type: 'answer', tab: TAB, question: 'a-1', answer: refused }), pass()]);
      expect(server.told.at(-1)).toEqual({ type: 'answer', tab: TAB, question: 'a-1', answer: refused });

      server.isDown = true;
      const failed = link.send({ type: 'answer', tab: TAB, question: 'a-1', answer: refused });
      await Promise.all([expect(failed).rejects.toThrow('unavailable'), pass()]);
      expect(connections()).toEqual([true]);
    });
  });

  describe('hello', () => {
    it('should say hello again every 5 minutes', async () => {
      await open();
      await pass(DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME - 1000);
      expect(hellos()).toBe(1);

      await pass(1000);
      expect(hellos()).toBe(2);
      await pass(DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME);
      expect(hellos()).toBe(3);
      expect(connections()).toEqual([true, true, true]);
    });

    it('should say hello soon after the computer slept, though its timers stood still', async () => {
      await open();
      vi.setSystemTime(Date.now() + HOUR);
      await pass(30 * 1000);

      expect(hellos()).toBe(2);
    });

    it('should say hello again when the server dropped the page, and not all the time', async () => {
      await open();
      await pass(DBX_FIREBASE_EDITOR_TAB_DROPPED_HELLO_TIME);
      expect(hellos()).toBe(1);

      server.isKeeping = false;
      server.change('u1', { p: [] });
      await pass();
      expect(hellos()).toBe(2);

      server.change('u1', { p: [{ t: 'other1', n: '', e: new Date() }] });
      await pass(DBX_FIREBASE_EDITOR_TAB_DROPPED_HELLO_TIME - 1000);
      expect(hellos()).toBe(2);
      await pass(1000);
      expect(hellos()).toBe(3);
    });

    it('should not be connected when a hello fails, and try less often each time', async () => {
      const waits: number[] = [];
      server.isDown = true;
      await open();
      expect(connections()).toEqual([true, false]);

      for (let i = 0; i < 7; i += 1) {
        const count = hellos();
        let wait = 0;

        while (hellos() === count) {
          await pass(1000);
          wait += 1000;
        }
        waits.push(wait);
      }
      expect(waits).toEqual([3000, 6000, 12000, 24000, 48000, DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME, DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME]);

      server.isDown = false;
      await pass(DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME);
      expect(connections().at(-1)).toBe(true);

      server.isDown = true;
      await pass(DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME);
      const count = hellos();
      await pass(DBX_FIREBASE_EDITOR_TAB_RETRY_TIME);
      expect(hellos()).toBe(count + 1);
    });

    it('should listen again when the listener fails', async () => {
      await open();
      server.listeners.get('u1')?.error(new Error('denied'));
      expect(connections()).toEqual([true, false]);

      await pass(DBX_FIREBASE_EDITOR_TAB_RETRY_TIME);
      expect(server.loaded).toEqual(['u1', 'u1']);
      expect(connections()).toEqual([true, false, true]);
      server.ask({ i: 'a-1' });
      expect(questions()).toHaveLength(1);
    });
  });

  describe('goodbye', () => {
    it('should go out at once and without the SDK, since the page may be closing', async () => {
      await open();
      void link.send({ type: 'bye', tab: TAB });

      // nothing was awaited here
      expect(server.fetched.mock.calls).toEqual([
        [URL_OF_TELL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-1' }, body: JSON.stringify({ data: { call: 'invoke', modelType: 'editorTabUser', data: { message: `{"type":"bye","tab":"${TAB}"}` }, specifier: 'tell' } }), keepalive: true }]
      ]);
      await pass();
      expect(server.types).toEqual(['hello']);
    });

    it('should use the newest token', async () => {
      await open();
      server.token$.next('token-2');
      void link.send({ type: 'bye', tab: TAB });

      expect(server.fetched.mock.calls[0][1].headers.Authorization).toBe('Bearer token-2');
    });

    it('should go through the SDK without a token, and when the server refuses the other way', async () => {
      server.token$.next(undefined);
      await open();
      await close();
      expect(server.fetched).not.toHaveBeenCalled();
      expect(server.types).toEqual(['hello', 'bye']);

      server.token$.next('token-1');
      server.goodbyeStatus = 401;
      await open();
      await close();
      expect(server.fetched).toHaveBeenCalledTimes(1);
      expect(server.types).toEqual(['hello', 'bye', 'hello', 'bye']);
    });

    it('should come once more behind a hello that was still on its way', async () => {
      server.delay = 2000;
      await open();
      await close();
      expect(server.goodbyes).toHaveLength(1);

      await pass(2000);
      expect(server.goodbyes).toHaveLength(2);
      await pass(HOUR);
      expect(hellos()).toBe(1);
    });

    it('should not go out when nobody is signed in', async () => {
      server.uid$.next(undefined);
      await open();
      await close();

      expect([server.fetched.mock.calls, server.told]).toEqual([[], []]);
    });
  });
});

describe('dbxFirebaseEditorTabLink() with the page', () => {
  let server: TestServer;
  let service: DbxEditorTabService;
  let unregisterSwitch: () => void;

  const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
  const answers = () => server.told.flatMap((x) => (x.type === 'answer' ? [x] : []));

  beforeEach(async () => {
    server = new TestServer();
    server.ahead = HOUR;
    server.fetched.mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', server.fetched);
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideDbxEditorTab((tab) => dbxFirebaseEditorTabLink({ tab })), ...server.providers()] });
    service = TestBed.inject(DbxEditorTabService);
    unregisterSwitch = service.registerSwitch();
    await settle();
  });

  afterEach(async () => {
    unregisterSwitch();
    await settle();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('should touch nothing while the switch is off', () => {
    expect([server.loaded, server.told]).toEqual([[], []]);
  });

  it('should answer a question, and leave one alone that is over or for another page', async () => {
    service.setOn(true);
    await settle();
    expect(service.isConnectedSignal()).toBe(true);
    expect(server.told).toEqual([{ type: 'hello', tab: service.tab, title: document.title }]);

    // the page counts the way back of a reply in its favour, so a question that is over by a hair may still count
    server.ask({ i: 'a-1', at: new Date(server.now - 9000) }, { i: 'b-1', t: 'other1' }, { i: 'c-1', t: service.tab }, { i: 'd-1' }, { i: 'e-1', r: 'no JSON' });
    await settle();

    expect(answers().map((x) => [x.question, x.answer.ok])).toEqual([
      ['c-1', true],
      ['d-1', true],
      ['e-1', false]
    ]);
  });

  it('should tell of a text in a tool that is not applied yet, and select nothing over it', async () => {
    Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
    const fixture = TestBed.createComponent(TestMenuComponent);
    document.body.appendChild(fixture.nativeElement);
    service.setOn(true);
    await settle();
    server.ask({ i: 'a-1', r: '{"type":"select","addresses":["a"]}' });
    await settle();

    const field = (fixture.nativeElement as HTMLElement).querySelector('.words') as HTMLInputElement;
    field.focus();
    field.value = 'half a sen';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.blur();
    server.ask({ i: 'b-1' }, { i: 'c-1', r: '{"type":"select","addresses":["b"]}' });
    await settle();

    expect(answers().map((x) => x.answer)).toMatchObject([
      { ok: true, report: { editors: [{ document: 'menu', selection: [{ address: 'a' }], unapplied: [] }] } },
      { ok: true, report: { editors: [{ document: 'menu', selection: [{ address: 'a' }], unapplied: ['Words'] }] } },
      { ok: false, refusal: { code: 'EDITOR_TAB_BUSY', message: 'Somebody typed in “Words” of “Menu” and has not applied it yet, so the selection was left alone. Ask them to apply it or to take it back, and try again.' } }
    ]);
    expect(JSON.stringify(answers())).not.toContain('half a sen');
    expect(field.isConnected).toBe(true);
    fixture.destroy();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('should say goodbye when it is switched off, and answer nothing after it', async () => {
    service.setOn(true);
    await settle();
    service.setOn(false);
    await settle();

    expect(server.goodbyes).toEqual([{ type: 'bye', tab: service.tab, isOff: true }]);
    expect([server.listeners.size, service.isConnectedSignal()]).toEqual([0, false]);
    server.ask({ i: 'a-1' });
    await settle();
    expect(answers()).toEqual([]);
  });
});
