import { type DbxEditorTabId, type DbxEditorTabQuestion } from '@dereekb/dbx-web/editor-tab';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { Observable } from 'rxjs';
import { type DbxEditorTabLink, type DbxEditorTabLinkEvent } from './editor.tab.link';

/**
 * Where the routes of the host are, unless the app says otherwise.
 */
export const DEFAULT_DBX_EDITOR_TAB_HOST_URL = '/editor-tab';

/**
 * How often the host has to write something to the stream. After a restart of the host, a page behind a proxy is back in two and a half times that.
 */
export const DEFAULT_DBX_EDITOR_TAB_HOST_BEAT_TIME: Milliseconds = 5000;

/**
 * How long to wait before a stream that nobody answers is tried again. It doubles each time, up to {@link DBX_EDITOR_TAB_HOST_MAX_RETRY_TIME}.
 */
export const DBX_EDITOR_TAB_HOST_RETRY_TIME: Milliseconds = 3000;

/**
 * The longest wait before a stream is tried again.
 */
export const DBX_EDITOR_TAB_HOST_MAX_RETRY_TIME: Milliseconds = 15000;

/**
 * How many times the beat may be missed before the stream counts as dead.
 */
const DBX_EDITOR_TAB_HOST_MISSED_BEATS = 2.5;

/**
 * Config of {@link dbxEditorTabHostLink}.
 */
export interface DbxEditorTabHostLinkConfig {
  readonly tab: DbxEditorTabId;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_TAB_HOST_URL}.
   */
  readonly url?: Maybe<string>;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_TAB_HOST_BEAT_TIME}.
   */
  readonly beatTime?: Maybe<Milliseconds>;
}

/**
 * The way in from a host on the same computer, over plain HTTP.
 *
 * | Route | |
 * |---|---|
 * | `GET <url>/stream?tab=` | server-sent events. Each question is one `data:` line of JSON |
 * | `POST <url>/message` | takes a message of the page as JSON |
 *
 * The host has to write `data: {}` to the stream at least every 5 s. A proxy in between can keep a stream open whose host is gone, and nothing tells the page. So when it hears nothing for a while, it opens the stream again. A comment line does not count, since a page cannot see it.
 *
 * It opens a stream of its own. An app that has one open already writes its own link instead.
 *
 * @param config - The page, and where the host is.
 * @returns The way in.
 */
export function dbxEditorTabHostLink(config: DbxEditorTabHostLinkConfig): DbxEditorTabLink {
  const { tab, url: inputUrl, beatTime } = config;
  const url = inputUrl ?? DEFAULT_DBX_EDITOR_TAB_HOST_URL;
  const quietTime = (beatTime ?? DEFAULT_DBX_EDITOR_TAB_HOST_BEAT_TIME) * DBX_EDITOR_TAB_HOST_MISSED_BEATS;

  const readQuestion = (data: string): Maybe<DbxEditorTabQuestion> => {
    let result: Maybe<Partial<DbxEditorTabQuestion>>;

    try {
      result = JSON.parse(data);
    } catch {
      result = undefined; // not from such a host
    }

    return result?.id == null ? undefined : (result as DbxEditorTabQuestion);
  };

  return {
    events$: new Observable<DbxEditorTabLinkEvent>((subscriber) => {
      let retryTime = DBX_EDITOR_TAB_HOST_RETRY_TIME;
      let source: Maybe<EventSource>;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const openIn = (time: Milliseconds) => {
        clearTimeout(timer);
        timer = setTimeout(open, time);
      };

      const open = () => {
        source?.close();
        const next = new EventSource(`${url}/stream?tab=${encodeURIComponent(tab)}`);
        source = next;

        next.onopen = () => {
          retryTime = DBX_EDITOR_TAB_HOST_RETRY_TIME;
          openIn(quietTime);
          subscriber.next({ isConnected: true });
        };

        next.onmessage = ({ data }) => {
          const question = readQuestion(data as string);
          openIn(quietTime);

          if (question != null) {
            subscriber.next({ question });
          }
        };

        next.onerror = () => {
          subscriber.next({ isConnected: false });

          // otherwise the browser tries again by itself
          if (next.readyState === EventSource.CLOSED) {
            openIn(retryTime);
            retryTime = Math.min(retryTime * 2, DBX_EDITOR_TAB_HOST_MAX_RETRY_TIME);
          }
        };

        openIn(quietTime);
      };

      open();

      return () => {
        clearTimeout(timer);
        source?.close();
      };
    }),
    send: async (message) => {
      // a browser lets only a short body outlive its page, and an answer nobody waits for need not
      const response = await fetch(`${url}/message`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(message), keepalive: message.type !== 'answer' });

      if (!response.ok) {
        throw new Error(`The host answered ${response.status}.`);
      }
    }
  };
}
