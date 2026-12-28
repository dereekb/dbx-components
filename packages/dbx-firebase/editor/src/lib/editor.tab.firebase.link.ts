import { inject } from '@angular/core';
import { DbxFirebaseAuthService, DbxFirebaseEmulatorService, dbxFirebaseFunctionUrl, FIREBASE_FUNCTIONS_TOKEN } from '@dereekb/dbx-firebase';
import { type DbxEditorTabLink, type DbxEditorTabLinkEvent } from '@dereekb/dbx-web/editor';
import { CALL_MODEL_APP_FUNCTION_KEY, EditorTabFirestoreCollections, EditorTabFunctions, type EditorTabUser, editorTabUserIdentity, type FirebaseAuthIdToken, type FirebaseAuthUserId, onCallInvokeModelParams, type TellEditorTabUserParams } from '@dereekb/firebase';
import { type ISO8601DateString, type Maybe, type Milliseconds, parseJsonOrUndefined, type UnixDateTimeMillisecondsNumber } from '@dereekb/util';
import { type DbxEditorTabAnswer, type DbxEditorTabByeMessage, type DbxEditorTabHelloMessage, type DbxEditorTabId, type DbxEditorTabMessage, type DbxEditorTabQuestionId, type DbxEditorTabRequest } from '@dereekb/util/editor-tab';
import { defer, Observable, of, retry, switchMap, tap, timer } from 'rxjs';

/**
 * How often a page says hello again. The server counts a page as gone when it has heard nothing for 12 minutes.
 */
export const DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME: Milliseconds = 5 * 60 * 1000;

/**
 * How soon a page says hello again at the earliest when the server has dropped it. The server keeps only so many pages for each person, and pages that drop each other must not do so all the time.
 */
export const DBX_FIREBASE_EDITOR_TAB_DROPPED_HELLO_TIME: Milliseconds = 60 * 1000;

/**
 * How long to wait before something that did not get through is tried again. It doubles each time, up to {@link DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME}.
 */
export const DBX_FIREBASE_EDITOR_TAB_RETRY_TIME: Milliseconds = 3000;

/**
 * The longest wait before something is tried again.
 */
export const DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME: Milliseconds = 60 * 1000;

/**
 * How often the page looks at the clock. A long timer stands still while the computer sleeps, and then the page would be late with its hello.
 */
const DBX_FIREBASE_EDITOR_TAB_CLOCK_TIME: Milliseconds = 30 * 1000;

/**
 * Config of {@link dbxFirebaseEditorTabLink}.
 */
export interface DbxFirebaseEditorTabLinkConfig {
  readonly tab: DbxEditorTabId;
  /**
   * Defaults to {@link DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME}.
   */
  readonly helloTime?: Maybe<Milliseconds>;
}

/**
 * The link while a person is signed in and the switch is on.
 */
interface DbxFirebaseEditorTabLinkPage {
  hello(message: DbxEditorTabHelloMessage): Promise<void>;
  goodbye(message: DbxEditorTabByeMessage): Promise<void>;
}

/**
 * The way in through the app's own server, for an app that has no program on the person's computer.
 *
 * Page and command are the same signed-in person. The page listens to its person's `EditorTabUser` for questions, and answers through a
 * function. The server deletes both again. While nobody is signed in, it is not connected.
 *
 * The app needs the `EditorTab` models on its server, `provideEditorTabFirestoreCollections: true` in `provideDbxFirebase()`, and the
 * `EditorTabFunctions` in its function map.
 *
 * It has to be called in an injection context, as `provideDbxEditorTab()` does. Nothing is read, sent or listened to before somebody
 * turns the switch on.
 *
 * @param config - The page.
 * @returns The way in.
 *
 * @example
 * ```ts
 * provideDbxEditorTab((tab) => dbxFirebaseEditorTabLink({ tab }));
 * ```
 */
export function dbxFirebaseEditorTabLink(config: DbxFirebaseEditorTabLinkConfig): DbxEditorTabLink {
  const { tab, helloTime: inputHelloTime } = config;
  const helloTime = inputHelloTime ?? DEFAULT_DBX_FIREBASE_EDITOR_TAB_HELLO_TIME;

  const authService = inject(DbxFirebaseAuthService);
  const { editorTabUserCollection } = inject(EditorTabFirestoreCollections);
  const {
    editorTabUser: { invokeEditorTabUser }
  } = inject(EditorTabFunctions);
  const callModelUrl = dbxFirebaseFunctionUrl({ functions: inject(FIREBASE_FUNCTIONS_TOKEN), emulatorOrigin: inject(DbxFirebaseEmulatorService).functionsEmulatorOrigin, name: CALL_MODEL_APP_FUNCTION_KEY });

  let page: Maybe<DbxFirebaseEditorTabLinkPage>;
  /**
   * How far the clock of the server is ahead of the one of this page. None = the server has not said anything yet.
   */
  let clockOffset: Maybe<Milliseconds>;

  const paramsFor = (message: DbxEditorTabMessage): TellEditorTabUserParams => ({ message: JSON.stringify(message) });

  const tell = async (message: DbxEditorTabMessage): Promise<void> => {
    const { at } = await invokeEditorTabUser.tell(paramsFor(message));
    clockOffset = at - Date.now();
  };

  const toServerClock = (x: ISO8601DateString): ISO8601DateString => new Date(Date.parse(x) + (clockOffset ?? 0)).toISOString();

  // "used last" would be wrong between two computers otherwise
  const withServerTimes = (answer: DbxEditorTabAnswer): DbxEditorTabAnswer => {
    let result = answer;

    if (answer.ok) {
      const { at, usedAt } = answer.report;
      result = { ok: true, report: { ...answer.report, at: toServerClock(at), usedAt: usedAt == null ? undefined : toServerClock(usedAt) } };
    }

    return result;
  };

  const eventsForPerson = (uid: FirebaseAuthUserId) =>
    new Observable<DbxEditorTabLinkEvent>((subscriber) => {
      let user: Maybe<EditorTabUser>;
      let isListening = false;
      let passedOn: ReadonlySet<DbxEditorTabQuestionId> = new Set();
      let token: Maybe<FirebaseAuthIdToken>;

      /**
       * Whether the server may know this page: it said hello, and no goodbye since.
       */
      let isAnnounced = false;
      let helloOnItsWay: Maybe<Promise<void>>;
      let lastHelloAt: Maybe<UnixDateTimeMillisecondsNumber>;
      let retryAt: Maybe<UnixDateTimeMillisecondsNumber>;
      let retryTime = DBX_FIREBASE_EDITOR_TAB_RETRY_TIME;
      let clock: ReturnType<typeof setTimeout> | undefined;

      // MARK: Questions
      const passOnQuestions = () => {
        const { q: questions = [] } = user ?? {};
        const offset = clockOffset;

        // before the server has said what time it is, nobody knows how long they count
        if (offset != null) {
          const next = questions.filter((x) => !passedOn.has(x.i));
          passedOn = new Set(questions.map((x) => x.i));
          // the page refuses a request that it does not understand
          next.forEach(({ i: id, t: to, r: request, at, ms }) => subscriber.next({ question: { id, to, until: at.getTime() - offset + ms, request: parseJsonOrUndefined<DbxEditorTabRequest>(request) as DbxEditorTabRequest } }));
        }
      };

      // MARK: Hello
      const nextHelloAt = (): Maybe<UnixDateTimeMillisecondsNumber> => {
        const isListed = user?.p.some((x) => x.t === tab) === true;
        const lastedUntil = lastHelloAt == null ? undefined : lastHelloAt + (isListed ? helloTime : Math.min(helloTime, DBX_FIREBASE_EDITOR_TAB_DROPPED_HELLO_TIME));
        return retryAt ?? lastedUntil;
      };

      const watchClock = () => {
        const at = nextHelloAt();
        clearTimeout(clock);

        if (at != null && !subscriber.closed) {
          clock = setTimeout(lookAtClock, Math.min(Math.max(at - Date.now(), 0), DBX_FIREBASE_EDITOR_TAB_CLOCK_TIME));
        }
      };

      const lookAtClock = () => {
        if (Date.now() < (nextHelloAt() ?? 0)) {
          watchClock();
        } else if (isListening && helloOnItsWay == null) {
          subscriber.next({ isConnected: true }); // the page says hello each time
        }
      };

      const hello = async (message: DbxEditorTabHelloMessage): Promise<void> => {
        const sent = tell(message);
        isAnnounced = true;
        helloOnItsWay = sent;

        try {
          await sent;
          retryTime = DBX_FIREBASE_EDITOR_TAB_RETRY_TIME;

          // somebody may have switched it off meanwhile
          if (isAnnounced) {
            lastHelloAt = Date.now();
            retryAt = undefined;
          }
        } catch (e) {
          if (isAnnounced) {
            retryAt = Date.now() + retryTime;
            retryTime = Math.min(retryTime * 2, DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME);
            subscriber.next({ isConnected: false });
          }

          throw e;
        } finally {
          helloOnItsWay = helloOnItsWay === sent ? undefined : helloOnItsWay;
          watchClock();
        }

        passOnQuestions();
      };

      // MARK: Goodbye
      /**
       * Says goodbye without the SDK, which waits for its tokens first. A page that closes is gone by then.
       *
       * @param message - The goodbye.
       * @returns Whether the server took it.
       */
      const sendGoodbye = async (message: DbxEditorTabByeMessage): Promise<boolean> => {
        let isTaken = false;

        if (token != null && callModelUrl != null) {
          try {
            // any other header is refused
            const response = await fetch(callModelUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data: onCallInvokeModelParams(editorTabUserIdentity, paramsFor(message), 'tell') }), keepalive: true });
            isTaken = response.ok;
          } catch {
            isTaken = false; // it did not get through
          }
        }

        return isTaken;
      };

      const goodbye = async (message: DbxEditorTabByeMessage): Promise<void> => {
        const lateHello = helloOnItsWay;
        isAnnounced = false;
        lastHelloAt = undefined;
        retryAt = Date.now() + helloTime; // in case it stays open after all, such as when a sign-out fails
        watchClock();

        let isTaken = await sendGoodbye(message);

        if (lateHello != null) {
          await lateHello.catch(() => undefined);
          isTaken = isAnnounced || (await sendGoodbye(message)); // the hello may have come in behind the goodbye
        }

        if (!isTaken) {
          await tell(message);
        }
      };

      // MARK: Listen
      const current: DbxFirebaseEditorTabLinkPage = { hello, goodbye };
      page = current;

      // signing out takes the token away first, and the goodbye still needs it
      const tokenSubscription = authService.currentIdTokenString$.subscribe({ next: (x) => (token = x ?? token), error: () => (token = undefined) });
      const removeLogOutHook = authService.registerBeforeLogOutHook(() => goodbye({ type: 'bye', tab, isOff: true }));

      // the accessor's own stream, since that of the document would hand what it reads to a cache
      const userSubscription = defer(() => editorTabUserCollection.documentAccessor().loadDocumentForId(uid).accessor.stream())
        .pipe(
          tap({
            error: () => {
              isListening = false;
              subscriber.next({ isConnected: false });
            }
          }),
          retry({ delay: (_, count) => timer(Math.min(DBX_FIREBASE_EDITOR_TAB_RETRY_TIME * 2 ** (count - 1), DBX_FIREBASE_EDITOR_TAB_MAX_RETRY_TIME)), resetOnSuccess: true })
        )
        .subscribe((snapshot) => {
          user = snapshot.data();

          if (!isListening) {
            isListening = true;
            subscriber.next({ isConnected: true });
          }

          passOnQuestions();
          watchClock();
        });

      return () => {
        clearTimeout(clock);
        userSubscription.unsubscribe();
        removeLogOutHook();
        page = page === current ? undefined : page;

        // somebody signed out in another tab, or somebody else signed in
        if (isAnnounced) {
          isAnnounced = false;
          void sendGoodbye({ type: 'bye', tab, isOff: true });
        }

        tokenSubscription.unsubscribe();
      };
    });

  return {
    events$: authService.currentUid$.pipe(switchMap((uid) => (uid ? eventsForPerson(uid) : of<DbxEditorTabLinkEvent>({ isConnected: false })))),
    send: async (message) => {
      if (message.type === 'bye') {
        await page?.goodbye(message); // without a person there is nobody to tell
      } else if (page == null) {
        throw new Error('This page is not connected.');
      } else if (message.type === 'hello') {
        await page.hello(message);
      } else {
        await tell({ ...message, answer: withServerTimes(message.answer) });
      }
    }
  };
}
