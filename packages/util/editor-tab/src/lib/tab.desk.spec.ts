import { type Maybe, type Milliseconds } from '@dereekb/util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type DbxEditorTabQuestion, type DbxEditorTabRefused, type DbxEditorTabReplied, type DbxEditorTabReply, type DbxEditorTabReport, type DbxEditorTabRequest } from './tab';
import { DbxEditorTabDesk, type DbxEditorTabDeskConfig, DEFAULT_DBX_EDITOR_TAB_ANSWER_TIME, DEFAULT_DBX_EDITOR_TAB_REST_TIME, DEFAULT_DBX_EDITOR_TAB_RETURN_TIME } from './tab.desk';

interface TestTabInput {
  readonly usedAt?: string;
  readonly documents?: readonly string[];
  readonly delay?: Milliseconds;
  /**
   * What it says to anything else than `read`.
   */
  readonly refuse?: string;
  readonly refuseRead?: string;
  readonly isAsleep?: boolean;
  readonly isVisible?: boolean;
}

/**
 * A page that is only a function.
 */
class TestTab {
  readonly did: DbxEditorTabRequest[] = [];
  isAsleep: boolean;
  private readonly _queue: DbxEditorTabQuestion[] = [];

  constructor(
    readonly id: string,
    private readonly _desk: DbxEditorTabDesk,
    private readonly _input: TestTabInput
  ) {
    this.isAsleep = _input.isAsleep ?? false;
  }

  on(question: DbxEditorTabQuestion): void {
    if (question.to == null || question.to === this.id) {
      if (this.isAsleep) {
        this._queue.push(question);
      } else {
        setTimeout(() => this._answer(question), this._input.delay ?? 1);
      }
    }
  }

  wake(): void {
    this.isAsleep = false;
    this._queue.splice(0).forEach((x) => this._answer(x));
  }

  private _answer({ id, until, request }: DbxEditorTabQuestion): void {
    if (Date.now() <= until) {
      const { documents = ['d1'], usedAt, isVisible = true, refuse, refuseRead } = this._input;
      const refusal = request.type === 'read' ? refuseRead : refuse;
      const editors = documents.map((document, i) => ({ document, isActive: i === 0 }));
      const isMissing = request.type !== 'read' && (request.document == null ? documents.length === 0 : !documents.includes(request.document));
      let answer: unknown;

      if (refusal != null) {
        answer = { ok: false, refusal: { code: 'X', message: refusal } };
      } else if (isMissing) {
        answer = { ok: false, refusal: { code: 'EDITOR_TAB_NO_DOCUMENT', message: 'It is not open on this page.' } };
      } else {
        answer = { ok: true, report: { tab: this.id, title: `T${this.id}`, at: new Date().toISOString(), usedAt, isVisible, editors } };
      }

      this.did.push(request);
      this._desk.receive({ type: 'answer', tab: this.id, question: id, answer });
    }
  }
}

function makeTestWorld(config?: Partial<DbxEditorTabDeskConfig>) {
  const tabs = new Map<string, TestTab>();
  const asked: DbxEditorTabQuestion[] = [];
  const desk = new DbxEditorTabDesk({
    ...config,
    send: (question) => {
      asked.push(question);
      tabs.forEach((x) => x.on(question));
    }
  });

  const open = (id: string, input: TestTabInput = {}) => {
    const tab = new TestTab(id, desk, input);
    tabs.set(id, tab);
    desk.receive({ type: 'hello', tab: id, title: `T${id}` });
    return tab;
  };

  const close = (id: string, isOff?: boolean) => {
    tabs.delete(id);
    desk.receive({ type: 'bye', tab: id, isOff });
  };

  /**
   * Runs the time until there is an answer, and says how long that took.
   *
   * @param input - What a command sends.
   * @returns The reply and the time.
   */
  const ask = async (input: unknown): Promise<{ readonly reply: DbxEditorTabReply; readonly time: Milliseconds }> => {
    const start = Date.now();
    let reply: Maybe<DbxEditorTabReply>;
    void desk.ask(input).then((x) => (reply = x));

    while (reply == null) {
      await vi.advanceTimersByTimeAsync(1);
    }

    return { reply, time: Date.now() - start };
  };

  const read = (document?: string, tab?: string) => ask({ tab, request: { type: 'read', document } });
  const select = (addresses: readonly string[], document?: string, tab?: string) => ask({ tab, request: { type: 'select', addresses, document } });
  return { desk, asked, open, close, ask, read, select };
}

const tabsOf = (reply: DbxEditorTabReply) => (reply as DbxEditorTabReplied).reports?.map((x: DbxEditorTabReport) => x.tab);
const silentOf = (reply: DbxEditorTabReply) => (reply as DbxEditorTabReplied).silent?.map((x) => x.tab);
const refusalOf = (reply: DbxEditorTabReply) => (reply as DbxEditorTabRefused).refusal;

describe('DbxEditorTabDesk', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('read', () => {
    it('should answer as soon as the only page did', async () => {
      const { open, read } = makeTestWorld();
      open('a');

      const { reply, time } = await read();

      expect(tabsOf(reply)).toEqual(['a']);
      expect(silentOf(reply)).toEqual([]);
      expect(time).toBeLessThan(10);
    });

    it('should put the page that was used last first, then one that can be seen', async () => {
      const { open, read } = makeTestWorld();
      open('a', { usedAt: '2026-01-01T10:00:00.000Z' });
      open('b', { usedAt: '2026-01-01T11:00:00.000Z' });
      open('c', { isVisible: false });
      open('d');

      const { reply } = await read();

      expect(tabsOf(reply)).toEqual(['b', 'a', 'd', 'c']);
    });

    it('should answer with the pages that have the document only', async () => {
      const { open, read } = makeTestWorld();
      open('a', { documents: ['d1'] });
      open('b', { documents: ['d1', 'd2'] });

      expect(tabsOf((await read('d2')).reply)).toEqual(['b']);
    });

    it('should say what is open when no page has the document, and who may have it', async () => {
      const { open, read } = makeTestWorld();
      open('a', { documents: ['d1'] });
      open('b', { isAsleep: true });

      const { code, message, at } = refusalOf((await read('d9')).reply);

      expect(code).toBe('EDITOR_TAB_NO_DOCUMENT');
      expect(message).toBe('d9 is open on no page. Open: d1. “Tb” did not answer, and may have it.');
      expect(at).toBe('d9');
    });

    it('should tell many questions at once apart', async () => {
      const { desk, open, asked } = makeTestWorld();
      open('a');
      open('b', { delay: 3 });

      const all = Promise.all(Array.from({ length: 50 }, () => desk.ask({ request: { type: 'read' } })));
      await vi.advanceTimersByTimeAsync(10);

      expect((await all).every((x) => tabsOf(x).length === 2)).toBe(true);
      expect(new Set(asked.map((x) => x.id)).size).toBe(50);
    });
  });

  describe('select', () => {
    it('should go to the page that was used last, and name its page and document', async () => {
      const { asked, open, select } = makeTestWorld();
      const a = open('a', { usedAt: '2026-01-01T12:00:00.000Z', documents: ['d2', 'd1'] });
      const b = open('b', { usedAt: '2026-01-01T11:00:00.000Z' });

      const { reply } = await select(['x']);

      expect(tabsOf(reply)).toEqual(['a']);
      expect(a.did.at(-1)).toEqual({ type: 'select', addresses: ['x'], document: 'd2' });
      expect(b.did.map((x) => x.type)).toEqual(['read']);
      expect(asked.at(-1)?.to).toBe('a');
    });

    it('should go to the page that has the document', async () => {
      const { open, select } = makeTestWorld();
      const a = open('a', { usedAt: '2026-01-01T12:00:00.000Z' });
      const b = open('b', { documents: ['d9'] });

      await select(['x'], 'd9');

      expect(a.did.map((x) => x.type)).toEqual(['read']);
      expect(b.did.at(-1)?.type).toBe('select');
      expect(refusalOf((await select(['x'], 'nope')).reply).code).toBe('EDITOR_TAB_NO_DOCUMENT');
    });

    it('should be refused when the page has no document open', async () => {
      const { open, select } = makeTestWorld();
      open('a', { documents: [] });

      expect(refusalOf((await select(['x'])).reply).code).toBe('EDITOR_TAB_NO_DOCUMENT');
    });

    it('should pass on why the page refused', async () => {
      const { open, select } = makeTestWorld();
      open('a', { refuse: 'Somebody is typing.' });

      expect(refusalOf((await select(['x'])).reply)).toEqual({ code: 'X', message: 'Somebody is typing.' });
    });

    it('should ask the only page at once, and leave its last used document to it', async () => {
      const { asked, open, select } = makeTestWorld();
      const a = open('a', { documents: ['d1', 'd2'] });

      expect(tabsOf((await select(['x'])).reply)).toEqual(['a']);
      expect(a.did).toEqual([{ type: 'select', addresses: ['x'] }]);
      expect(asked.map((x) => x.to)).toEqual(['a']);

      await select(['x'], 'd2');
      expect(a.did.at(-1)).toEqual({ type: 'select', addresses: ['x'], document: 'd2' });
      expect(asked).toHaveLength(2);
      expect(refusalOf((await select(['x'], 'nope')).reply).code).toBe('EDITOR_TAB_NO_DOCUMENT');
    });

    it('should ask only the page that was named', async () => {
      const { open, select } = makeTestWorld();
      open('a', { usedAt: '2026-01-01T12:00:00.000Z' });
      const b = open('b');

      expect(tabsOf((await select(['x'], undefined, 'b')).reply)).toEqual(['b']);
      expect(b.did.map((x) => x.type)).toEqual(['select']);
    });
  });

  describe('a page that does not answer', () => {
    it('should be waited for a moment only, once another one has answered', async () => {
      const { open, read } = makeTestWorld();
      open('a');
      open('b', { isAsleep: true });

      const { reply, time } = await read();

      expect(tabsOf(reply)).toEqual(['a']);
      expect((reply as DbxEditorTabReplied).silent).toEqual([{ tab: 'b', title: 'Tb' }]);
      expect(time).toBeGreaterThanOrEqual(DEFAULT_DBX_EDITOR_TAB_REST_TIME);
      expect(time).toBeLessThan(DEFAULT_DBX_EDITOR_TAB_REST_TIME + 20);
    });

    it('should count as soon as it is awake again', async () => {
      const { open, read } = makeTestWorld();
      open('a');
      const b = open('b', { isAsleep: true });

      await read();
      b.wake();
      const { reply, time } = await read();

      expect(tabsOf(reply)).toEqual(['a', 'b']);
      expect(silentOf(reply)).toEqual([]);
      expect(time).toBeLessThan(10);
    });

    it('should count when it wakes while it is asked', async () => {
      const { open, read } = makeTestWorld();
      open('a');
      const b = open('b', { isAsleep: true });

      setTimeout(() => b.wake(), 500);
      const { reply, time } = await read();

      expect(tabsOf(reply)).toEqual(['a', 'b']);
      expect(time).toBeLessThan(510);
    });

    it('should be named when it is the only one, and leave alone what is over', async () => {
      const { open, select } = makeTestWorld();
      const a = open('a', { isAsleep: true });

      const { reply, time } = await select(['x'], undefined, 'a');
      await vi.advanceTimersByTimeAsync(20);
      a.wake();

      expect(refusalOf(reply).code).toBe('EDITOR_TAB_SILENT');
      expect(refusalOf(reply).message).toContain('“Ta” is open and did not answer.');
      expect(time).toBe(DEFAULT_DBX_EDITOR_TAB_ANSWER_TIME);
      expect(a.did).toEqual([]);
    });

    it('should be listed with its reason when it said one', async () => {
      const { open, read } = makeTestWorld();
      open('a');
      open('b', { refuseRead: 'The answer did not get through.' });

      const { reply } = await read();

      expect((reply as DbxEditorTabReplied).silent).toEqual([{ tab: 'b', title: 'Tb', reason: 'The answer did not get through.' }]);
    });
  });

  describe('a page that goes', () => {
    it('should be refused at once when none is open and none is expected', async () => {
      const { read } = makeTestWorld();

      const first = await read(); // a host that just started expects its pages back
      const second = await read();

      expect(refusalOf(first.reply).code).toBe('EDITOR_TAB_NONE');
      expect(first.time).toBe(DEFAULT_DBX_EDITOR_TAB_RETURN_TIME);
      expect(refusalOf(second.reply).code).toBe('EDITOR_TAB_NONE');
      expect(second.time).toBeLessThan(5);
    });

    it('should be waited for while it loads again', async () => {
      const { open, close, read } = makeTestWorld();
      open('a');
      close('a');

      setTimeout(() => open('a2'), 1200);
      const { reply, time } = await read();

      expect(tabsOf(reply)).toEqual(['a2']);
      expect(time).toBeLessThan(1210);
    });

    it.each([['before'], ['after']])('should not be waited for when it was switched off, also when its stream closes %s it says so', async (order) => {
      const { desk, open, close, read } = makeTestWorld();
      await vi.advanceTimersByTimeAsync(DEFAULT_DBX_EDITOR_TAB_RETURN_TIME);
      const unfollow = desk.follow('a');
      open('a');

      if (order === 'before') {
        unfollow();
        close('a', true);
      } else {
        close('a', true);
        unfollow();
      }

      const { reply, time } = await read();

      expect(refusalOf(reply).code).toBe('EDITOR_TAB_NONE');
      expect(time).toBeLessThan(5);
    });

    it('should end the wait for its answer', async () => {
      const { open, close, read } = makeTestWorld();
      open('a', { isAsleep: true });

      setTimeout(() => close('a'), 30);
      const { reply, time } = await read(undefined, 'a');

      expect(refusalOf(reply).code).toBe('EDITOR_TAB_GONE');
      expect(time).toBeLessThan(40);
    });

    it('should be waited for when all of them load again while they are asked', async () => {
      const { asked, open, close, read, select } = makeTestWorld();
      const loadAgain = (id: string, next: string) => {
        setTimeout(() => close(id), 30);
        setTimeout(() => open(next), 800);
      };

      open('a', { isAsleep: true });
      open('b', { isAsleep: true });
      setTimeout(() => close('b'), 20);
      loadAgain('a', 'a2');
      const first = await read();

      expect(tabsOf(first.reply)).toEqual(['a2']);
      expect(first.time).toBeLessThan(810);
      expect(asked.map((x) => x.to)).toEqual([undefined, 'a2']);

      close('a2');
      open('a3', { isAsleep: true });
      loadAgain('a3', 'a4');
      expect(tabsOf((await select(['x'])).reply)).toEqual(['a4']);
    });

    it('should not be waited for when all of them are switched off while they are asked', async () => {
      const { asked, open, close, read } = makeTestWorld();
      open('a', { isAsleep: true });

      setTimeout(() => close('a', true), 30);
      const { reply, time } = await read();

      expect(refusalOf(reply).code).toBe('EDITOR_TAB_NONE');
      expect(time).toBeLessThan(40);
      expect(asked).toHaveLength(1);
    });

    it('should be told by its name, with what is open now', async () => {
      const { open, close, read } = makeTestWorld();
      open('a');
      close('a');
      open('a2');

      const { code, message, at } = refusalOf((await read(undefined, 'a')).reply);

      expect(code).toBe('EDITOR_TAB_GONE');
      expect(message).toBe('The page a was closed or loaded again, or it was switched off. Open now: a2 “Ta2”.');
      expect(at).toBe('a');
    });

    it('should not be back because of an answer that was on its way', async () => {
      const { desk, open, close } = makeTestWorld();
      open('a');
      close('a');

      desk.receive({ type: 'answer', tab: 'a', question: 'q', answer: { ok: false, refusal: { code: 'X', message: 'Late.' } } });

      expect(desk.tabs).toEqual([]);
    });
  });

  describe('follow()', () => {
    it('should keep a page whose next stream opened before the last one closed', () => {
      const { desk, open } = makeTestWorld();
      const first = desk.follow('a');
      open('a');
      const second = desk.follow('a');

      first();
      first();
      expect(desk.tabs).toEqual(['a']);

      second();
      expect(desk.tabs).toEqual([]);
    });
  });

  describe('a desk for one question', () => {
    it('should put its name in front of the id of each question', async () => {
      const { asked, open, read } = makeTestWorld({ name: 'ask1' });
      open('a');

      await read();
      await read();

      expect(asked.map((x) => x.id)).toEqual(['ask1-1', 'ask1-2']);
    });

    it('should refuse at once when no page is expected', async () => {
      const { asked, read } = makeTestWorld({ leftAt: 0 });

      const { reply, time } = await read();

      expect(refusalOf(reply).code).toBe('EDITOR_TAB_NONE');
      expect(time).toBeLessThan(5);
      expect(asked).toEqual([]);
    });

    it('should wait for the rest of the time only, when a page left a while ago', async () => {
      const { read } = makeTestWorld({ leftAt: Date.now() - 2000 });

      const { reply, time } = await read();

      expect(refusalOf(reply).code).toBe('EDITOR_TAB_NONE');
      expect(time).toBe(DEFAULT_DBX_EDITOR_TAB_RETURN_TIME - 2000);
    });

    it('should take a page that comes back in that time', async () => {
      const { open, read } = makeTestWorld({ leftAt: Date.now() - 2000 });

      setTimeout(() => open('a2'), 500);
      const { reply, time } = await read();

      expect(tabsOf(reply)).toEqual(['a2']);
      expect(time).toBeLessThan(510);
    });

    it('should say that a silent page may be closed when the host cannot know', async () => {
      const { open, read } = makeTestWorld({ isSureOpen: false });
      open('a', { isAsleep: true });

      expect(refusalOf((await read()).reply).message).toBe('“Ta” did not answer. It may be closed, or the browser put it to sleep. Bring it to the front, and ask again.');

      open('b');
      expect(((await read()).reply as DbxEditorTabReplied).silent).toEqual([{ tab: 'a', title: 'Ta', reason: 'it may be closed, or the browser put it to sleep.' }]);
    });
  });

  describe('nonsense', () => {
    it('should be refused', async () => {
      const { desk, asked, open, ask } = makeTestWorld();
      open('a');

      expect([undefined, 1, 'x', {}, { type: 'answer' }, { type: 'x', tab: 'a' }].map((x) => desk.receive(x))).toEqual([false, false, false, false, false, false]);

      for (const input of [undefined, {}, { request: { type: 'eval' } }, { request: { type: 'select' } }, { request: { type: 'read' }, tab: 1 }]) {
        expect(refusalOf((await ask(input)).reply).code).toBe('EDITOR_TAB_BAD_REQUEST');
      }

      expect(asked).toEqual([]);
    });
  });
});
