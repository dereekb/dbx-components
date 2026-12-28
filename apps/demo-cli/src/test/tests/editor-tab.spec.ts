import { callModelOverHttp, filterReadOnlyModelScopes } from '@dereekb/dbx-cli';
import { CALL_MODEL_MISSING_OIDC_SCOPE_ERROR_CODE, editorTabUserIdentity, FIRESTORE_SESSION_OIDC_SCOPE, onCallInvokeModelParams, type TellEditorTabUserParams, type TellEditorTabUserResult } from '@dereekb/firebase';
// eslint-disable-next-line @nx/enforce-module-boundaries -- @dereekb/dbx-cli/test is a test-only sibling sub-project; demo-cli specs are the intended consumer.
import { listenOnNestAppForTest } from '@dereekb/dbx-cli/test';
// eslint-disable-next-line @nx/enforce-module-boundaries -- firebase-server/test ships test-only fixtures; same pattern as `withDemoTestCli`.
import { oAuthAuthorizedSuperTestContextFactory } from '@dereekb/firebase-server/test';
// eslint-disable-next-line @nx/enforce-module-boundaries -- @dereekb/util/editor-tab is a published entry of @dereekb/util that is built with it, and has no build target of its own.
import { DBX_EDITOR_TAB_BUSY_CODE, DBX_EDITOR_TAB_NONE_CODE, dbxEditorTabRefused, type DbxEditorTabReply } from '@dereekb/util/editor-tab';
// eslint-disable-next-line @nx/enforce-module-boundaries -- demo-api fixture is intentionally shared with demo-cli specs (see apps/demo-cli/src/test/fixture.ts for the established pattern).
import { type DemoApiFunctionContextFixture, demoApiFunctionContextFactory, demoAuthorizedUserContext, DemoEditorTabPage, type DemoEditorTabPageConfig } from 'demo-api/test';
import { DEFAULT_DEMO_CLI_SCOPES } from '../../lib/env.defaults';
import { withDemoTestCli } from '../fixture';

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

/**
 * What the real login asks for. The scope for the direct session is for admins only, and a person without it is not granted it.
 */
const DEMO_CLI_LOGIN_SCOPES = DEFAULT_DEMO_CLI_SCOPES.split(' ')
  .filter((x) => x !== FIRESTORE_SESSION_OIDC_SCOPE)
  .join(' ');

const demoCliLoginContext = oAuthAuthorizedSuperTestContextFactory({ clientName: 'demo-cli-editor-tab-oauth-context', scopes: DEMO_CLI_LOGIN_SCOPES });
const demoCliReadOnlyLoginContext = oAuthAuthorizedSuperTestContextFactory({ clientName: 'demo-cli-editor-tab-read-only-oauth-context', scopes: filterReadOnlyModelScopes(DEMO_CLI_LOGIN_SCOPES) });

/**
 * Coverage for `editor-tab` from the command to a page and back, over real HTTP: the command asks demo-api, which leaves the question in
 * Firestore, and a {@link DemoEditorTabPage} of the same person answers it.
 */
demoApiFunctionContextFactory((f: DemoApiFunctionContextFixture) => {
  describe('demo-cli editor-tab', () => {
    demoAuthorizedUserContext({ f }, (u) => {
      const pages: DemoEditorTabPage[] = [];

      async function openPage(accessToken: string, uid: string, config: Partial<DemoEditorTabPageConfig> & Pick<DemoEditorTabPageConfig, 'tab'>): Promise<DemoEditorTabPage> {
        const { apiBaseUrl } = await listenOnNestAppForTest({ app: await f.loadInitializedNestApplication(), apiPrefix: 'api' });

        const page = new DemoEditorTabPage({
          user: f.demoFirestoreCollections.editorTabUserCollection.documentAccessor().loadDocumentForId(uid),
          tell: (message) => callModelOverHttp<TellEditorTabUserParams, TellEditorTabUserResult>({ apiBaseUrl, accessToken, params: onCallInvokeModelParams(editorTabUserIdentity, { message: JSON.stringify(message) }, 'tell') }),
          ...config
        });

        pages.push(page);
        await page.open();
        return page;
      }

      afterEach(() => {
        pages.splice(0).forEach((x) => x.crash());
      });

      demoCliLoginContext({ f, u }, (oauth) => {
        withDemoTestCli({ f, oauth }, ({ runCli }) => {
          it('should read an open page', async () => {
            const page = await openPage(oauth.accessToken, u.uid, { tab: 'first1', title: 'Weekly menu' });
            const result = await runCli(['editor-tab', 'read']);

            expect(result.error).toBeUndefined();
            expect(result.exitCode).toBeUndefined();
            expect(result.stdoutText).toContain(page.document);
            expect(result.stdoutText).toContain('Page first1 “Weekly menu”');
            expect(result.stderrText).toBe('');
          });

          it('should print the answer of the server as it came with --json', async () => {
            await openPage(oauth.accessToken, u.uid, { tab: 'first1' });
            const reply = JSON.parse((await runCli(['editor-tab', 'read', '--json'])).stdoutText) as DbxEditorTabReply;

            expect(reply.ok && reply.reports.map((x) => x.tab)).toEqual(['first1']);
          });

          it('should hand the page what to select and to show', async () => {
            const page = await openPage(oauth.accessToken, u.uid, { tab: 'first1' });

            expect((await runCli(['editor-tab', 'select', 'soup', 'bread'])).exitCode).toBeUndefined();
            expect((await runCli(['editor-tab', 'show', 'p1', '--document', page.document])).exitCode).toBeUndefined();
            expect(page.asked).toEqual(
              [
                { type: 'select', addresses: ['soup', 'bread'] },
                { type: 'show', document: page.document, proposal: 'p1' }
              ].map((x) => expect.objectContaining(x))
            );
          });

          it('should pass on what the page refuses, and end with 1', async () => {
            await openPage(oauth.accessToken, u.uid, { tab: 'first1', answer: () => dbxEditorTabRefused({ code: DBX_EDITOR_TAB_BUSY_CODE, message: 'Somebody is typing.' }) });
            const result = await runCli(['editor-tab', 'select', 'soup']);

            expect(result.exitCode).toBe(1);
            expect(result.stdoutText).toBe('');
            expect(result.stderrText).toBe(`Somebody is typing. (${DBX_EDITOR_TAB_BUSY_CODE})\n`);
          });

          it('should end with 3 when nobody is there', async () => {
            const result = await runCli(['editor-tab', 'read']);

            expect(result.exitCode).toBe(3);
            expect(result.stderrText).toContain(DBX_EDITOR_TAB_NONE_CODE);
          });

          demoAuthorizedUserContext({ f }, (other) => {
            demoCliLoginContext({ f, u: other }, (otherOauth) => {
              it('should not see the page of another person', async () => {
                const page = await openPage(otherOauth.accessToken, other.uid, { tab: 'other1' });

                expect((await runCli(['editor-tab', 'read'])).exitCode).toBe(3);

                const named = await runCli(['editor-tab', 'read', '--tab', 'other1', '--document', page.document]);
                expect(named.exitCode).toBe(3);
                expect(`${named.stdoutText}${named.stderrText}`).not.toContain('Weekly menu');
                expect(page.asked).toEqual([]);
              });
            });
          });
        });
      });

      demoCliReadOnlyLoginContext({ f, u }, (oauth) => {
        withDemoTestCli({ f, oauth }, ({ runCli }) => {
          it('should not look with a login that is cut down to reading', async () => {
            const result = await runCli(['editor-tab', 'read']);

            expect(result.exitCode).toBe(1);
            expect(JSON.parse(result.stdoutText)).toMatchObject({ ok: false, code: 'AUTH_FORBIDDEN', serverCode: CALL_MODEL_MISSING_OIDC_SCOPE_ERROR_CODE });
          });
        });
      });
    });
  });
});
