import { type Subscription } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DBX_EDITOR_TAB_HOST_MAX_RETRY_TIME, DBX_EDITOR_TAB_HOST_RETRY_TIME, dbxEditorTabHostLink, DEFAULT_DBX_EDITOR_TAB_HOST_BEAT_TIME } from './editor.tab.host.link';
import { type DbxEditorTabLinkEvent } from './editor.tab.link';

class TestEventSource {
  static readonly CLOSED = 2;
  static readonly all: TestEventSource[] = [];

  onopen?: () => void;
  onmessage?: (event: { readonly data: string }) => void;
  onerror?: () => void;
  readyState = 0;

  constructor(readonly url: string) {
    TestEventSource.all.push(this);
  }

  close(): void {
    this.readyState = TestEventSource.CLOSED;
  }
}

describe('dbxEditorTabHostLink()', () => {
  const QUIET_TIME = DEFAULT_DBX_EDITOR_TAB_HOST_BEAT_TIME * 2.5;
  let events: DbxEditorTabLinkEvent[];
  let subscription: Subscription;

  const sources = () => TestEventSource.all;
  const last = () => TestEventSource.all.at(-1) as TestEventSource;

  function open(url?: string): void {
    subscription = dbxEditorTabHostLink({ tab: 'a b', url }).events$.subscribe((x) => events.push(x));
  }

  beforeEach(() => {
    events = [];
    TestEventSource.all.splice(0);
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', TestEventSource);
  });

  afterEach(() => {
    subscription?.unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should open a stream for its page, and close it', () => {
    const link = dbxEditorTabHostLink({ tab: 'a' });
    expect(sources()).toEqual([]);

    subscription = link.events$.subscribe((x) => events.push(x));
    expect(last().url).toBe('/editor-tab/stream?tab=a');
    last().onopen?.();
    expect(events).toEqual([{ isConnected: true }]);

    subscription.unsubscribe();
    vi.advanceTimersByTime(QUIET_TIME * 2);
    expect(last().readyState).toBe(2);
    expect(sources()).toHaveLength(1);
  });

  it('should pass on questions only', () => {
    open('http://localhost:1/x');
    expect(last().url).toBe('http://localhost:1/x/stream?tab=a%20b');
    const question = { id: 'q', until: 1, request: { type: 'read' } };

    ['{}', 'null', 'no JSON', JSON.stringify(question)].forEach((data) => last().onmessage?.({ data }));

    expect(events).toEqual([{ question }]);
  });

  it('should open the stream again when it hears nothing any more, though nobody said that it closed', () => {
    open();
    last().onopen?.();

    for (let i = 0; i < 5; i += 1) {
      vi.advanceTimersByTime(DEFAULT_DBX_EDITOR_TAB_HOST_BEAT_TIME);
      last().onmessage?.({ data: '{}' });
    }
    expect(sources()).toHaveLength(1);

    vi.advanceTimersByTime(QUIET_TIME);
    expect(sources()).toHaveLength(2);
    expect(sources()[0].readyState).toBe(2);
  });

  it('should leave trying again to the browser, unless that gave up', () => {
    open();
    last().onerror?.();
    vi.advanceTimersByTime(DBX_EDITOR_TAB_HOST_RETRY_TIME);
    expect(sources()).toHaveLength(1);

    last().readyState = 2;
    last().onerror?.();
    vi.advanceTimersByTime(DBX_EDITOR_TAB_HOST_RETRY_TIME);
    expect(sources()).toHaveLength(2);
    expect(events).toEqual([{ isConnected: false }, { isConnected: false }]);
  });

  it('should try less often while there is no host, and as before once there was one', () => {
    const waits: number[] = [];
    open();

    for (let i = 0; i < 5; i += 1) {
      const count = sources().length;
      let wait = 0;
      last().readyState = 2;
      last().onerror?.();

      while (sources().length === count) {
        vi.advanceTimersByTime(1000);
        wait += 1000;
      }
      waits.push(wait);
    }
    expect(waits).toEqual([3000, 6000, 12000, DBX_EDITOR_TAB_HOST_MAX_RETRY_TIME, DBX_EDITOR_TAB_HOST_MAX_RETRY_TIME]);

    last().onopen?.();
    last().readyState = 2;
    last().onerror?.();
    vi.advanceTimersByTime(DBX_EDITOR_TAB_HOST_RETRY_TIME);
    expect(sources()).toHaveLength(7);
  });

  it('should post a message, and let only a short one outlive the page', async () => {
    const post = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', post);
    const link = dbxEditorTabHostLink({ tab: 'a' });

    await link.send({ type: 'bye', tab: 'a' });
    await link.send({ type: 'answer', tab: 'a', question: 'q', answer: { ok: false, refusal: { code: 'X', message: 'No.' } } });

    expect(post.mock.calls[0]).toEqual(['/editor-tab/message', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"type":"bye","tab":"a"}', keepalive: true }]);
    expect(post.mock.calls[1][1].keepalive).toBe(false);
  });

  it('should reject when the host does not take it, without what was in it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 413 }));
    await expect(dbxEditorTabHostLink({ tab: 'a' }).send({ type: 'hello', tab: 'a', title: 'private words' })).rejects.toThrow(/^The host answered 413\.$/);
  });
});
