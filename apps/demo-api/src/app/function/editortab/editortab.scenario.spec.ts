import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeCallableRequestTest, expectFailAssertHttpErrorServerErrorCode } from '@dereekb/firebase-server/test';
import { EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN, editorTabServerActions, type EditorTabServerActions, editorTabServerActionsConfig, type EditorTabServerActionsConfig, type EditorTabServerActionsContext } from '@dereekb/firebase-server/model';
import { assertSnapshotData } from '@dereekb/firebase-server';
import { type AskEditorTabUserParams, EDITOR_TAB_ANSWER_TOO_LARGE_ERROR_CODE, EDITOR_TAB_MESSAGE_INVALID_ERROR_CODE, type EditorTabUserDocument, editorTabUserIdentity, onCallInvokeModelParams, type TellEditorTabUserResult } from '@dereekb/firebase';
import { MS_IN_HOUR, MS_IN_MINUTE, waitForMs } from '@dereekb/util';
import { expectFail, expectSuccessfulFail } from '@dereekb/util/test';
import { DBX_EDITOR_TAB_BAD_REQUEST_CODE, DBX_EDITOR_TAB_BUSY_CODE, DBX_EDITOR_TAB_GONE_CODE, DBX_EDITOR_TAB_NONE_CODE, DBX_EDITOR_TAB_SILENT_CODE, type DbxEditorTabMessage, dbxEditorTabRefused, type DbxEditorTabReply, type DbxEditorTabRequest } from '@dereekb/util/editor-tab';
import { logger } from 'firebase-functions';
import { type DemoApiAuthorizedUserTestContextFixture, demoApiFunctionContextFactory, demoAuthorizedUserContext } from '../../../test/fixture';
import { DemoEditorTabPage, type DemoEditorTabPageConfig } from '../../../test/editortab.page';
import { demoCallModel } from '../model/crud.functions';

/**
 * Everything that is written to the console.
 *
 * `firebase-functions` keeps the console's functions for itself when it loads, and in CI the specs of a worker share their modules, so an
 * earlier spec may have loaded it already. What it keeps is replaced too.
 */
const { written } = await vi.hoisted(async () => {
  const written: string[] = [];

  (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).forEach((method) => {
    const write = console[method].bind(console);

    console[method] = (...args: unknown[]) => {
      written.push(args.map((x) => (x instanceof Error ? `${x.stack} ${JSON.stringify(x)}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
      write(...args);
    };
  });

  const { createRequire } = await import('node:module');
  const loggerPath = createRequire(import.meta.url).resolve('firebase-functions/logger');
  const { debug, info, log, warn, error } = console;

  // the package has a copy for `require` and one for `import`, and exports neither of these files
  for (const path of ['./common.js', '../esm/logger/common.mjs']) {
    const { UNPATCHED_CONSOLE } = await import(new URL(path, `file://${loggerPath}`).href);
    Object.assign(UNPATCHED_CONSOLE, { debug, info, log, warn, error });
  }

  return { written };
});

/**
 * Stands for what somebody typed and did not save.
 */
const MARKER = 'marker-of-an-unsaved-text';

/**
 * Asserts the call fails with the server error code and holds no {@link MARKER}, then lets the test continue.
 *
 * @param fn - The call expected to fail.
 * @param code - The expected server error code.
 * @returns A promise that resolves once the failure is verified.
 */
async function expectErrorWithoutMarker(fn: () => Promise<unknown>, code: string): Promise<void> {
  const caught: unknown = await fn().then(
    () => undefined,
    (e: unknown) => e
  );

  expect(`${caught} ${JSON.stringify(caught)}`).not.toContain(MARKER);

  await expectSuccessfulFail(() =>
    expectFail(async () => {
      throw caught;
    }, expectFailAssertHttpErrorServerErrorCode(code))
  );
}

demoApiFunctionContextFactory((f) => {
  describeCallableRequestTest('editortab.scenario', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
    demoAuthorizedUserContext({ f }, (u) => {
      demoAuthorizedUserContext({ f }, (other) => {
        const pages: DemoEditorTabPage[] = [];

        const collections = () => f.demoFirestoreCollections;
        const userDocument = (user: DemoApiAuthorizedUserTestContextFixture = u): EditorTabUserDocument => collections().editorTabUserCollection.documentAccessor().loadDocumentForId(user.uid);
        const openAskIds = async () => (await collections().editorTabAskCollection.query().getDocs()).docs.map((x) => x.id);
        const isUserThere = async (user = u) => userDocument(user).accessor.exists();

        /**
         * The server actions with short times, for what has to run out.
         *
         * @param config - The times.
         * @returns The actions.
         */
        function actionsWith(config: Partial<EditorTabServerActionsConfig>): EditorTabServerActions {
          const context = f.instance.get<EditorTabServerActionsContext>(EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN);
          return editorTabServerActions({ ...context, editorTabServerActionsConfig: editorTabServerActionsConfig(config) });
        }

        const shortActions = () => actionsWith({ answerTime: 700, restTime: 200, returnTime: 1500 });

        async function askWith(actions: EditorTabServerActions, request: DbxEditorTabRequest, tab?: string): Promise<DbxEditorTabReply> {
          const askEditorTabUser = await actions.askEditorTabUser({ request: JSON.stringify(request), tab });
          return askEditorTabUser(userDocument());
        }

        function askRaw(params: AskEditorTabUserParams, user = u): Promise<DbxEditorTabReply> {
          return user.callWrappedFunction(demoCallModelWrappedFn, onCallInvokeModelParams(editorTabUserIdentity, params, 'ask')) as Promise<DbxEditorTabReply>;
        }

        const ask = (request: DbxEditorTabRequest, tab?: string, user = u) => askRaw({ request: JSON.stringify(request), tab }, user);

        function tellRaw(message: string, user = u): Promise<TellEditorTabUserResult> {
          return user.callWrappedFunction(demoCallModelWrappedFn, onCallInvokeModelParams(editorTabUserIdentity, { message }, 'tell')) as Promise<TellEditorTabUserResult>;
        }

        const tell = (message: DbxEditorTabMessage, user = u) => tellRaw(JSON.stringify(message), user);

        async function openPage(config: Partial<DemoEditorTabPageConfig> & Pick<DemoEditorTabPageConfig, 'tab'>, user = u): Promise<DemoEditorTabPage> {
          const page = new DemoEditorTabPage({ user: userDocument(user), tell: (message) => tell(message, user), ...config });
          pages.push(page);
          await page.open();
          return page;
        }

        /**
         * Nothing of an ask stays behind.
         */
        async function expectNothingLeft(): Promise<void> {
          expect(await openAskIds()).toEqual([]);
          expect((await userDocument().snapshotData())?.q ?? []).toEqual([]);
        }

        beforeEach(() => {
          written.length = 0;
        });

        afterEach(async () => {
          pages.splice(0).forEach((x) => x.crash());
          expect(written.join('\n')).not.toContain(MARKER);
        });

        it('sees what firebase-functions writes too', () => {
          logger.info('a line of the logger');
          expect(written.join('\n')).toContain('a line of the logger');
        });

        describe('one page', () => {
          it('answers a read with its report, and nothing stays behind', async () => {
            const page = await openPage({ tab: 'aaaaaa', title: 'Weekly menu' });
            const reply = await ask({ type: 'read' });

            expect(reply.ok).toBe(true);
            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['aaaaaa']);
            expect(reply.ok && reply.reports[0].editors[0].document).toBe('pages/menu');
            expect(page.asked).toEqual([{ type: 'read' }]);
            await expectNothingLeft();

            const user = await assertSnapshotData(userDocument());
            expect(user.uid).toBe(u.uid);
            expect(user.p.map((x) => x.n)).toEqual(['Weekly menu']);
          });

          it('gets select and show at once, with what they name', async () => {
            const page = await openPage({ tab: 'aaaaaa' });

            expect((await ask({ type: 'select', addresses: ['s1', 's2'] })).ok).toBe(true);
            expect((await ask({ type: 'show', proposal: 'p1' })).ok).toBe(true);
            expect(page.asked).toEqual([
              { type: 'select', addresses: ['s1', 's2'] },
              { type: 'show', proposal: 'p1' }
            ]);
            await expectNothingLeft();
          });

          it('hands on what the page refuses', async () => {
            await openPage({ tab: 'aaaaaa', answer: () => dbxEditorTabRefused({ code: DBX_EDITOR_TAB_BUSY_CODE, message: `Somebody is typing in ${MARKER}.` }) });
            const reply = await ask({ type: 'select', addresses: ['s1'] });

            expect(reply.ok).toBe(false);
            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_BUSY_CODE);
            await expectNothingLeft();
          });

          it('answers two asks at the same time', async () => {
            const page = await openPage({ tab: 'aaaaaa' });
            const [a, b] = await Promise.all([ask({ type: 'read' }), ask({ type: 'select', addresses: ['s1'] })]);

            expect([a.ok, b.ok]).toEqual([true, true]);
            expect(page.asked).toHaveLength(2);
            await expectNothingLeft();
          });

          it('cuts off a long title, and keeps the last 20 pages', async () => {
            const tellEditorTabUser = async (message: DbxEditorTabMessage) => (await f.editorTabServerActions.tellEditorTabUser({ message: JSON.stringify(message) }))(userDocument());

            for (let i = 0; i < 22; i += 1) {
              await tellEditorTabUser({ type: 'hello', tab: `tab${i}`, title: 'x'.repeat(300) });
            }

            const { p } = await assertSnapshotData(userDocument());
            expect(p).toHaveLength(20);
            expect(p[0].t).toBe('tab2');
            expect(p[19].n).toHaveLength(200);
          });
        });

        describe('two pages', () => {
          const usedAt = (minutesAgo: number) => new Date(Date.now() - minutesAgo * MS_IN_MINUTE);

          it('both answer a read, the one that was used last first', async () => {
            await openPage({ tab: 'aaaaaa', usedAt: usedAt(5) });
            await openPage({ tab: 'bbbbbb', usedAt: usedAt(1), document: 'pages/drinks' });
            const reply = await ask({ type: 'read' });

            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['bbbbbb', 'aaaaaa']);
            await expectNothingLeft();
          });

          it('all get their answers in when they answer at the same moment', async () => {
            const tabs = ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd'];

            for (const tab of tabs) {
              await openPage({ tab });
            }

            for (let i = 0; i < 5; i += 1) {
              const reply = await ask({ type: 'read' });
              expect(reply.ok && reply.reports.map((x) => x.tab).sort()).toEqual(tabs);
              expect(reply.ok && reply.silent).toEqual([]);
            }

            await expectNothingLeft();
          });

          it('only the one that was used last gets a select', async () => {
            const a = await openPage({ tab: 'aaaaaa', usedAt: usedAt(5) });
            const b = await openPage({ tab: 'bbbbbb', usedAt: usedAt(1), document: 'pages/drinks' });
            const reply = await ask({ type: 'select', addresses: ['s1'] });

            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['bbbbbb']);
            expect(a.asked).toEqual([{ type: 'read' }]);
            expect(b.asked).toEqual([{ type: 'read' }, { type: 'select', document: 'pages/drinks', addresses: ['s1'] }]);
            await expectNothingLeft();
          });

          it('finds the page by its name and by its document', async () => {
            const a = await openPage({ tab: 'aaaaaa', usedAt: usedAt(5) });
            const b = await openPage({ tab: 'bbbbbb', usedAt: usedAt(1), document: 'pages/drinks' });

            const byTab = await ask({ type: 'show' }, 'aaaaaa');
            expect(byTab.ok && byTab.reports.map((x) => x.tab)).toEqual(['aaaaaa']);
            expect(b.asked).toEqual([]);

            const byDocument = await ask({ type: 'select', document: 'pages/menu', addresses: ['s1'] });
            expect(byDocument.ok && byDocument.reports.map((x) => x.tab)).toEqual(['aaaaaa']);
            expect(a.asked.at(-1)).toEqual({ type: 'select', document: 'pages/menu', addresses: ['s1'] });

            const gone = await ask({ type: 'read' }, 'cccccc');
            expect(!gone.ok && gone.refusal.code).toBe(DBX_EDITOR_TAB_GONE_CODE);
            await expectNothingLeft();
          });
        });

        describe('nobody there', () => {
          it('says so at once, and writes nothing', async () => {
            const start = Date.now();
            const reply = await ask({ type: 'read' });

            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_NONE_CODE);
            expect(Date.now() - start).toBeLessThan(3000); // the time for a page that loads again is 8 s
            expect(await isUserThere()).toBe(false);
            await expectNothingLeft();
          });

          it('does not wait for a page that was switched off, and forgets the person', async () => {
            const page = await openPage({ tab: 'aaaaaa' });
            await page.close(true);
            expect(await isUserThere()).toBe(false);

            const start = Date.now();
            const reply = await ask({ type: 'read' });
            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_NONE_CODE);
            expect(Date.now() - start).toBeLessThan(3000);
          });

          it('waits for a page that is loading again', async () => {
            const page = await openPage({ tab: 'aaaaaa' });
            await page.close();

            const asking = ask({ type: 'read' });
            await waitForMs(500);
            await openPage({ tab: 'bbbbbb' });

            const reply = await asking;
            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['bbbbbb']);
            await expectNothingLeft();
          });

          it('gives up on a page that does not come back', async () => {
            const page = await openPage({ tab: 'aaaaaa' });
            await page.close();

            const reply = await askWith(shortActions(), { type: 'read' });
            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_NONE_CODE);
            await expectNothingLeft();
          });

          it('does not see the page of another person', async () => {
            const page = await openPage({ tab: 'aaaaaa' }, other);
            const reply = await ask({ type: 'read' });

            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_NONE_CODE);
            expect(page.asked).toEqual([]);

            const named = await ask({ type: 'read' }, 'aaaaaa');
            expect(!named.ok && named.refusal.code).toBe(DBX_EDITOR_TAB_GONE_CODE);
            expect(page.asked).toEqual([]);
          });
        });

        describe('a page that does not answer', () => {
          it('is named, and the question is gone', async () => {
            const page = await openPage({ tab: 'aaaaaa', title: 'Weekly menu', answer: () => undefined });
            const reply = await askWith(shortActions(), { type: 'read' });

            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_SILENT_CODE);
            expect(!reply.ok && reply.refusal.message).toContain('It may be closed');
            expect(page.asked).toHaveLength(1);
            await expectNothingLeft();
          });

          it('does not hold up the others', async () => {
            await openPage({ tab: 'aaaaaa', answer: () => undefined });
            await openPage({ tab: 'bbbbbb' });
            const reply = await askWith(shortActions(), { type: 'read' });

            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['bbbbbb']);
            expect(reply.ok && reply.silent.map((x) => x.tab)).toEqual(['aaaaaa']);
            await expectNothingLeft();
          });

          it('ends the ask at once when it is switched off in the middle', async () => {
            const page = await openPage({ tab: 'aaaaaa', answer: () => undefined });
            const asking = ask({ type: 'read' });
            await vi.waitFor(() => expect(page.asked).toHaveLength(1));

            const start = Date.now();
            await page.close(true);
            const reply = await asking;

            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_NONE_CODE);
            expect(Date.now() - start).toBeLessThan(3000); // the answer time is 8 s
            expect(await isUserThere()).toBe(false); // the ask took its question out of an empty document
            await expectNothingLeft();
          });

          it('is asked again under its new name when it loads again in the middle', async () => {
            const page = await openPage({ tab: 'aaaaaa', answer: () => undefined });
            const asking = ask({ type: 'read' });
            await vi.waitFor(() => expect(page.asked).toHaveLength(1));

            await page.close();
            await waitForMs(300);
            const next = await openPage({ tab: 'bbbbbb' });
            const reply = await asking;

            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['bbbbbb']);
            expect(next.asked).toEqual([{ type: 'read' }]);
            await expectNothingLeft();
          });
        });

        describe('answers that do not count', () => {
          /**
           * Starts an ask whose page stays silent, and gives the id of its question.
           *
           * @returns The question, and the ask.
           */
          async function askASilentPage() {
            const page = await openPage({ tab: 'aaaaaa', answer: () => undefined });
            const asking = askWith(shortActions(), { type: 'read' });
            const question = await vi.waitFor(async () => {
              const { q } = await assertSnapshotData(userDocument());
              expect(q).toHaveLength(1);
              return q[0].i;
            });

            return { page, asking, question };
          }

          it('are the ones of another person, also when they know the question', async () => {
            const { page, asking, question } = await askASilentPage();
            const answer = { ok: true, report: page.report() } as const;

            const { isTaken } = await tell({ type: 'answer', tab: 'aaaaaa', question, answer }, other);
            expect(isTaken).toBe(false);

            const reply = await asking;
            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_SILENT_CODE);
            await expectNothingLeft();
          });

          it('are the ones that come late, and nothing stays of them', async () => {
            const { page, asking, question } = await askASilentPage();
            await asking;

            const before = Date.now();
            const result = await tell({ type: 'answer', tab: 'aaaaaa', question, answer: { ok: true, report: { ...page.report(), title: MARKER } } });
            expect(result.isTaken).toBe(false);
            expect(result.at).toBeGreaterThanOrEqual(before);
            await expectNothingLeft();
          });

          it('are the ones to a question that no server made', async () => {
            const answer = dbxEditorTabRefused({ code: 'X', message: MARKER });
            const results = await Promise.all(['nobody-1', 'a/b-1', '', 'x'].filter(Boolean).map((question) => tell({ type: 'answer', tab: 'aaaaaa', question, answer })));

            expect(results.map((x) => x.isTaken)).toEqual([false, false, false]);
            await expectNothingLeft();
          });
        });

        describe('refusals', () => {
          it('refuses a message that nobody understands, without saying what it was', async () => {
            const bodies = [MARKER, `{"type":"${MARKER}"`, JSON.stringify({ type: MARKER, tab: 'aaaaaa' }), JSON.stringify({ type: 'answer', tab: 'aaaaaa', question: 'q-1', answer: { text: MARKER } }), JSON.stringify({ type: 'hello', tab: MARKER.repeat(20) })];

            for (const body of bodies) {
              await expectErrorWithoutMarker(() => tellRaw(body), EDITOR_TAB_MESSAGE_INVALID_ERROR_CODE);
            }

            expect(await isUserThere()).toBe(false);
          });

          it('refuses a body of the wrong type, without saying what it was', async () => {
            await expectErrorWithoutMarker(() => tellRaw({ type: MARKER } as unknown as string), 'VALIDATION_ERROR');
            await expectErrorWithoutMarker(() => askRaw({ request: { type: MARKER } as unknown as string }), 'VALIDATION_ERROR');
            await expectErrorWithoutMarker(() => askRaw({ request: '{"type":"read"}', tab: [MARKER] as unknown as string }), 'VALIDATION_ERROR');
          });

          it('replies to a request that nobody understands, and asks no page', async () => {
            const page = await openPage({ tab: 'aaaaaa' });

            for (const request of [MARKER, `{"type":"${MARKER}"}`, '{"type":"select"}', '']) {
              const reply = await askRaw({ request });
              expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_BAD_REQUEST_CODE);
              expect(JSON.stringify(reply)).not.toContain(MARKER);
            }

            expect(page.asked).toEqual([]);
            await expectNothingLeft();
          });

          it('refuses an answer that is too large, and takes the short one that says so', async () => {
            const page: DemoEditorTabPage = await openPage({ tab: 'aaaaaa', answer: () => ({ ok: true, report: { ...page.report(), title: MARKER + 'x'.repeat(950 * 1024) } }) });
            const asking = ask({ type: 'read' });
            await vi.waitFor(() => expect(page.told).toHaveLength(1), { timeout: 4000 });

            await expectErrorWithoutMarker(() => page.told[0], EDITOR_TAB_ANSWER_TOO_LARGE_ERROR_CODE);

            const { q } = await assertSnapshotData(userDocument());
            const { isTaken } = await tell({ type: 'answer', tab: 'aaaaaa', question: q[0].i, answer: dbxEditorTabRefused({ code: 'X', message: 'It may be too large.' }) });
            expect(isTaken).toBe(true);

            const reply = await asking;
            expect(!reply.ok && reply.refusal.message).toBe('It may be too large.');
            await expectNothingLeft();
          });

          it('takes an answer of 800 KB', async () => {
            const page: DemoEditorTabPage = await openPage({ tab: 'aaaaaa', answer: () => ({ ok: true, report: { ...page.report(), title: MARKER + 'x'.repeat(800 * 1024) } }) });
            const reply = await ask({ type: 'read' });

            expect(reply.ok && reply.reports[0].title.startsWith(MARKER)).toBe(true);
            await expectNothingLeft();
          });
        });

        describe('expiry', () => {
          const pageAt = (tab: string, overAt: Date) => ({ t: tab, n: 'Weekly menu', e: overAt });

          it('does not ask a page over its time', async () => {
            await userDocument().accessor.set({ uid: u.uid, p: [pageAt('aaaaaa', new Date(Date.now() - 1000))], q: [], e: new Date(Date.now() - 1000) });
            const reply = await ask({ type: 'read' });
            expect(!reply.ok && reply.refusal.code).toBe(DBX_EDITOR_TAB_NONE_CODE);
          });

          it('drops pages and questions that are over with the next hello', async () => {
            const past = new Date(Date.now() - MS_IN_MINUTE);
            await userDocument().accessor.set({ uid: u.uid, p: [pageAt('aaaaaa', past)], q: [{ i: 'old-1', r: '{"type":"read"}', at: past, ms: 1000 }], e: past });
            await tell({ type: 'hello', tab: 'bbbbbb', title: 'Weekly menu' });

            const { p, q, e } = await assertSnapshotData(userDocument());
            expect(p.map((x) => x.t)).toEqual(['bbbbbb']);
            expect(q).toEqual([]);
            expect(e.getTime()).toBe(p[0].e.getTime());
          });

          it('sweeps what is over and nothing else', async () => {
            const past = new Date(Date.now() - 1000);
            const soon = new Date(Date.now() + MS_IN_HOUR);
            const askAccessor = collections().editorTabAskCollection.documentAccessor();
            const [overAsk, openAsk] = [askAccessor.newDocument(), askAccessor.newDocument()];

            await userDocument().accessor.set({ uid: u.uid, p: [pageAt('aaaaaa', past)], q: [], e: past });
            await userDocument(other).accessor.set({ uid: other.uid, p: [pageAt('bbbbbb', soon)], q: [], e: soon });
            await overAsk.accessor.set({ uid: u.uid, a: [MARKER], e: past });
            await openAsk.accessor.set({ uid: u.uid, a: [], e: soon });

            const result = await f.editorTabServerActions.deleteAllEditorTabsThatAreOver();

            expect(result).toEqual({ editorTabUsersDeleted: 1, editorTabAsksDeleted: 1 });
            expect(await isUserThere()).toBe(false);
            expect(await isUserThere(other)).toBe(true);
            expect(await openAskIds()).toEqual([openAsk.id]);
          });
        });

        it('deletes everything when an ask fails in the middle', async () => {
          await openPage({ tab: 'aaaaaa', answer: () => undefined });
          const context = f.instance.get<EditorTabServerActionsContext>(EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN);
          let count = 0;

          // the first transaction gets through, and is reported as failed
          const firestoreContext = Object.assign(Object.create(context.firestoreContext), {
            runTransaction: async (fn: Parameters<typeof context.firestoreContext.runTransaction>[0]) => {
              const result = await context.firestoreContext.runTransaction(fn);
              count += 1;

              if (count === 1) {
                throw new Error('the write failed');
              }

              return result;
            }
          });

          const askEditorTabUser = await editorTabServerActions({ ...context, firestoreContext }).askEditorTabUser({ request: '{"type":"read"}' });
          await expect(askEditorTabUser(userDocument())).rejects.toThrow('the write failed');
          expect(count).toBe(2);
          await expectNothingLeft();
        });
      });
    });
  });
});
