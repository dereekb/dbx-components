import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { type Provider } from 'oidc-provider';
import { type OidcEntryType } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { OIDC_PLAIN_ID_MODEL_NAMES, OidcEncryptionService, oidcEntryDocumentId, OidcService } from '@dereekb/firebase-server/oidc';
import { setupAndPerformFullOAuthFlow, setupAndPerformOAuthFlow, type OAuthTestFlowConfig, type OAuthTestFlowSession, type PerformFullOAuthFlowResult } from '@dereekb/firebase-server/test';
import { type DemoApiFunctionContextFixture, demoApiFunctionContextFactory, demoAuthorizedUserAdminContext } from '../../../test/fixture';

vi.setConfig({ hookTimeout: 40000, testTimeout: 40000 });

/**
 * `offline_access` (with `prompt: 'consent'`, without which the provider drops it) is what makes the
 * provider issue a refresh token, the longest-lived secret in the collection.
 */
const STORAGE_TEST_SCOPES = 'openid profile email demo offline_access model.read';

const TEST_TTL_SECONDS = 600;

/**
 * The parts of an oidc-provider model instance these tests use.
 */
interface ProviderEntry {
  readonly jti: string;
  save(ttl?: number): Promise<string>;
  destroy(): Promise<void>;
}

/**
 * The parts of an oidc-provider model class these tests use.
 *
 * The published types leave out the constructors of several models, and `Interaction` is the one that
 * takes its id as a first argument.
 */
interface ProviderEntryClass<T extends ProviderEntry = ProviderEntry> {
  new (...args: unknown[]): T;
  find(id: string): Promise<Maybe<T>>;
}

/**
 * A stored document as Firestore returns it, with the whole document as text so it can be searched.
 */
interface StoredEntry {
  readonly id: string;
  readonly type: OidcEntryType;
  readonly json: string;
}

/**
 * Creates an id with the shape oidc-provider generates: 43 characters of `A-Z a-z 0-9 _ -`.
 *
 * @returns The random id.
 */
function randomEntryId(): string {
  return randomBytes(32).toString('base64url');
}

function providerEntryClass<T extends ProviderEntry = ProviderEntry>(provider: Provider, type: OidcEntryType): ProviderEntryClass<T> {
  return (provider as unknown as Record<string, ProviderEntryClass<T>>)[type];
}

/**
 * Reads the session id out of the cookies a flow collected.
 *
 * @param session - The flow's session.
 * @returns The value of the `_session` cookie.
 */
function sessionCookieValue(session: OAuthTestFlowSession): string {
  const value = /(?:^|; )_session=([^;]+)/.exec(session.cookieJar.cookieHeader())?.[1];

  if (!value) {
    throw new Error('Expected the flow to have set a session cookie.');
  }

  return value;
}

function uidParam(url: string): string {
  const value = new URL(url, 'http://localhost').searchParams.get('uid');

  if (!value) {
    throw new Error('Expected the interaction URL to carry the interaction id.');
  }

  return value;
}

/**
 * Proves that nothing stored in the `oidcEntry` collection can be used as a credential, so a leaked
 * backup, an export or an over-broad role gives no access.
 *
 * The documents are read WITHOUT the converter, so a field the model does not know still counts, and
 * each one is searched as text, document id included.
 *
 * The other half is that the change logs nobody out: an entry an earlier version stored under its raw
 * id still works, and moves to its hashed id when it is first used.
 */
demoApiFunctionContextFactory((f: DemoApiFunctionContextFixture) => {
  describe('OIDC token storage', () => {
    demoAuthorizedUserAdminContext({ f }, (u) => {
      let provider: Provider;

      beforeEach(async () => {
        const app = await f.loadInitializedNestApplication();
        provider = await app.get(OidcService).getProvider();
      });

      // MARK: Helpers
      async function loadStoredEntries(): Promise<StoredEntry[]> {
        const collection = f.instance.demoFirestoreCollections.oidcEntryCollection.collection as unknown as FirebaseFirestore.CollectionReference;
        const { docs } = await collection.withConverter(null).get();
        return docs.map((doc) => ({ id: doc.id, type: doc.get('type') as OidcEntryType, json: JSON.stringify({ id: doc.id, data: doc.data() }) }));
      }

      function entryDocument(documentId: string) {
        return f.instance.demoFirestoreCollections.oidcEntryCollection.documentAccessor().loadDocumentForId(documentId);
      }

      /**
       * Asserts that an entry of the type is stored for the value, and that no document shows the value.
       *
       * The first half matters: without it, "not found" would also pass on an empty collection.
       */
      async function expectStoredButNotReadable(type: OidcEntryType, value: string): Promise<void> {
        const entries = await loadStoredEntries();

        expect(entries.find((x) => x.id === oidcEntryDocumentId(type, value))?.type).toBe(type);
        expect(entries.filter((x) => x.json.includes(value))).toEqual([]);
      }

      /**
       * Turns a stored entry back into what an earlier version wrote: the raw id, and a payload that shows it.
       */
      async function storeAsLegacyEntry(type: OidcEntryType, value: string): Promise<void> {
        const app = await f.loadInitializedNestApplication();
        const document = entryDocument(oidcEntryDocumentId(type, value));
        const data = await document.snapshotData();

        if (data == null) {
          throw new Error(`Expected a stored ${type} entry.`);
        }

        await entryDocument(value).accessor.set({ ...data, payload: { ...app.get(OidcEncryptionService).decryptAdapterPayload(data.payload) } });
        await document.accessor.delete();

        // the search has to be able to find a readable value, or every "not readable" assertion proves nothing
        const readable = (await loadStoredEntries()).filter((x) => x.json.includes(value));
        expect(readable.map((x) => x.id)).toEqual([value]);
        expect(readable[0].json).toContain(`"jti":"${value}"`);
      }

      async function performFullFlow(config?: Pick<OAuthTestFlowConfig, 'tokenEndpointAuthMethod'>): Promise<PerformFullOAuthFlowResult & { readonly refreshToken: string }> {
        const app = await f.loadInitializedNestApplication();
        const flow = await setupAndPerformFullOAuthFlow(app, u.uid, { scopes: STORAGE_TEST_SCOPES, clientName: 'demo-storage-oauth-context', prompt: 'consent', ...config });

        if (!flow.refreshToken) {
          throw new Error('Expected the flow to issue a refresh token.');
        }

        return { ...flow, refreshToken: flow.refreshToken };
      }

      async function refreshWith(session: OAuthTestFlowSession, refreshToken: string): Promise<request.Response> {
        const app = await f.loadInitializedNestApplication();
        return request(app.getHttpServer()).post('/oidc/token').type('form').send({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: session.client.client_id,
          client_secret: session.client.client_secret
        });
      }

      async function getUserinfo(accessToken: string): Promise<request.Response> {
        const app = await f.loadInitializedNestApplication();
        return request(app.getHttpServer()).get('/oidc/me').set('Authorization', `Bearer ${accessToken}`);
      }

      async function grantIdOf(accessToken: string): Promise<string> {
        const grantId = (await provider.AccessToken.find(accessToken))?.grantId;

        if (!grantId) {
          throw new Error('Expected the access token to carry a grantId.');
        }

        return grantId;
      }

      // MARK: Tests
      describe('a real login leaves nothing readable', () => {
        it('hides the login interaction id', async () => {
          const app = await f.loadInitializedNestApplication();
          const { authResponse } = await setupAndPerformOAuthFlow(app, undefined, { scopes: STORAGE_TEST_SCOPES, stopAtStage: 'auth' });

          await expectStoredButNotReadable('Interaction', uidParam(authResponse.headers['location']));
        });

        it('hides the authorization code and the session cookie value', async () => {
          const app = await f.loadInitializedNestApplication();
          const { callbackUrl, session } = await setupAndPerformOAuthFlow(app, u.uid, { scopes: STORAGE_TEST_SCOPES, prompt: 'consent', stopAtStage: 'callback' });

          await expectStoredButNotReadable('AuthorizationCode', callbackUrl!.searchParams.get('code')!);
          await expectStoredButNotReadable('Session', sessionCookieValue(session));
        });

        it('hides every access token and refresh token, before and after a refresh', async () => {
          // a public client, because the provider rotates its refresh token on every exchange. That leaves
          // two stored refresh tokens, the first one consumed.
          const flow = await performFullFlow({ tokenEndpointAuthMethod: 'none' });
          const refreshed = await refreshWith(flow.session, flow.refreshToken);

          expect(refreshed.status).toBe(200);
          expect(refreshed.body.refresh_token).not.toBe(flow.refreshToken);

          await expectStoredButNotReadable('AccessToken', flow.accessToken);
          await expectStoredButNotReadable('AccessToken', refreshed.body.access_token);
          await expectStoredButNotReadable('RefreshToken', flow.refreshToken);
          await expectStoredButNotReadable('RefreshToken', refreshed.body.refresh_token);

          expect((await getUserinfo(refreshed.body.access_token)).status).toBe(200);
        });
      });

      describe('every type', () => {
        interface EntryTypeCase {
          readonly type: OidcEntryType;
          /**
           * Set for a type that takes its lifetime on `save()` instead of as a property.
           */
          readonly saveTtl?: number;
          readonly properties: Record<string, unknown>;
        }

        const tokenProperties = { clientId: 'some-client', grantId: 'some-grant', scope: 'openid', expiresIn: TEST_TTL_SECONDS };

        const ENTRY_TYPE_CASES: EntryTypeCase[] = [
          { type: 'Session', saveTtl: TEST_TTL_SECONDS, properties: { state: { secret: 'some-secret' } } },
          { type: 'AccessToken', properties: tokenProperties },
          { type: 'AuthorizationCode', properties: { ...tokenProperties, redirectUri: 'https://example.com/callback' } },
          { type: 'RefreshToken', properties: tokenProperties },
          { type: 'DeviceCode', properties: { ...tokenProperties, userCode: 'BCDF-GHJK', params: { scope: 'openid' }, deviceInfo: {} } },
          { type: 'ClientCredentials', properties: { clientId: 'some-client', scope: 'demo', expiresIn: TEST_TTL_SECONDS } },
          { type: 'InitialAccessToken', properties: { expiresIn: TEST_TTL_SECONDS } },
          { type: 'RegistrationAccessToken', properties: { clientId: 'some-client', expiresIn: TEST_TTL_SECONDS } },
          { type: 'PushedAuthorizationRequest', saveTtl: TEST_TTL_SECONDS, properties: { request: 'some-request' } },
          { type: 'BackchannelAuthenticationRequest', properties: { ...tokenProperties, params: { scope: 'openid' } } }
        ];

        it.each(ENTRY_TYPE_CASES)('$type: is stored, found and destroyed without showing its value', async ({ type, saveTtl, properties }) => {
          const Model = providerEntryClass(provider, type);
          const entry = new Model({ ...(type === 'InitialAccessToken' ? undefined : { accountId: u.uid }), ...properties });

          await entry.save(saveTtl);
          const value = entry.jti;

          await expectStoredButNotReadable(type, value);
          expect((await Model.find(value))?.jti).toBe(value);

          await entry.destroy();

          expect(await Model.find(value)).toBeUndefined();
          expect((await loadStoredEntries()).filter((x) => x.type === type)).toEqual([]);
        });

        it('Interaction: also hides the session, the device code, the pushed request and its own URL', async () => {
          interface InteractionEntry extends ProviderEntry {
            readonly session?: Maybe<{ readonly cookie?: string }>;
            readonly deviceCode?: string;
            readonly parJti?: string;
            readonly returnTo?: string;
          }

          const Session = providerEntryClass(provider, 'Session');
          const Interaction = providerEntryClass<InteractionEntry>(provider, 'Interaction');

          const session = new Session({ accountId: u.uid, loginTs: Math.floor(Date.now() / 1000) });
          await session.save(TEST_TTL_SECONDS);

          const id = randomEntryId();
          const deviceCode = randomEntryId();
          const parJti = randomEntryId();
          const returnTo = `https://example.com/oidc/auth/${id}`;

          const interaction = new Interaction(id, { session, deviceCode, parJti, returnTo, prompt: { name: 'login', reasons: [], details: {} }, params: { scope: 'openid' }, cid: 'some-cid' });
          await interaction.save(TEST_TTL_SECONDS);

          await expectStoredButNotReadable('Interaction', id);
          await expectStoredButNotReadable('Session', session.jti);

          const json = (await loadStoredEntries()).map((x) => x.json).join('\n');
          expect(json).not.toContain(deviceCode);
          expect(json).not.toContain(parJti);

          const found = await Interaction.find(id);
          expect(found?.jti).toBe(id);
          expect(found?.session?.cookie).toBe(session.jti);
          expect(found?.deviceCode).toBe(deviceCode);
          expect(found?.parJti).toBe(parJti);
          expect(found?.returnTo).toBe(returnTo);

          await interaction.destroy();
          expect(await Interaction.find(id)).toBeUndefined();
        });

        it('DeviceCode: a lookup by user code returns the raw value, and saving it again adds no document', async () => {
          const userCode = 'BCDF-GHJK';
          const DeviceCode = providerEntryClass(provider, 'DeviceCode');
          const deviceCode = new DeviceCode({ ...tokenProperties, userCode, params: { scope: 'openid' }, deviceInfo: {} });
          await deviceCode.save();

          const found = await provider.DeviceCode.findByUserCode(userCode);
          expect(found?.jti).toBe(deviceCode.jti);

          await found!.save();

          expect((await loadStoredEntries()).filter((x) => x.type === 'DeviceCode')).toHaveLength(1);
          await expectStoredButNotReadable('DeviceCode', deviceCode.jti);
        });
      });

      describe('what a reader of the database gets is not a credential', () => {
        it('finds nothing by the document id of a hashed entry', async () => {
          await performFullFlow();

          const plainTypes = new Set<string>(OIDC_PLAIN_ID_MODEL_NAMES);
          const hashedEntries = (await loadStoredEntries()).filter((x) => !plainTypes.has(x.type));

          expect(new Set(hashedEntries.map((x) => x.type))).toEqual(new Set(['Session', 'AuthorizationCode', 'AccessToken', 'RefreshToken']));

          for (const { id, type } of hashedEntries) {
            expect(await providerEntryClass(provider, type).find(id)).toBeUndefined();
          }

          // and the attempts moved nothing
          expect((await loadStoredEntries()).map((x) => x.id)).toEqual(expect.arrayContaining(hashedEntries.map((x) => x.id)));
        });

        it('rejects a document id as an access token and as a refresh token', async () => {
          const flow = await performFullFlow();

          expect((await getUserinfo(oidcEntryDocumentId('AccessToken', flow.accessToken))).status).toBe(401);

          const refreshed = await refreshWith(flow.session, oidcEntryDocumentId('RefreshToken', flow.refreshToken));
          expect(refreshed.status).toBe(400);
          expect(refreshed.body.error).toBe('invalid_grant');

          // the tokens themselves still work
          expect((await getUserinfo(flow.accessToken)).status).toBe(200);
        });

        it('refuses an entry whose payload does not name the id it is stored under, and leaves it alone', async () => {
          // A hash is 64 characters and already fails the shape check of the legacy lookup. This id has
          // the shape of a raw one, so only the `jti` comparison can refuse it.
          const flow = await performFullFlow();
          const documentId = randomEntryId();
          const data = await entryDocument(oidcEntryDocumentId('AccessToken', flow.accessToken)).snapshotData();
          await entryDocument(documentId).accessor.set(data!);

          expect(await provider.AccessToken.find(documentId)).toBeUndefined();
          expect((await getUserinfo(documentId)).status).toBe(401);

          expect(await entryDocument(documentId).exists()).toBe(true);
          expect(await entryDocument(oidcEntryDocumentId('AccessToken', documentId)).exists()).toBe(false);
        });
      });

      describe('entries from an earlier version', () => {
        it('exchanges an old refresh token and removes the readable entry', async () => {
          const flow = await performFullFlow();
          await storeAsLegacyEntry('RefreshToken', flow.refreshToken);

          const refreshed = await refreshWith(flow.session, flow.refreshToken);
          expect(refreshed.status).toBe(200);
          expect(refreshed.body.access_token).toBeDefined();

          expect(await entryDocument(flow.refreshToken).exists()).toBe(false);
          await expectStoredButNotReadable('RefreshToken', flow.refreshToken);
        });

        it('continues an old session without a new login', async () => {
          const app = await f.loadInitializedNestApplication();
          const { session } = await performFullFlow();
          const sessionId = sessionCookieValue(session);
          await storeAsLegacyEntry('Session', sessionId);

          // Sent by hand with the browser's cookies: the flow helper leaves them out of the authorization
          // request, so the provider would ask for a login whatever the adapter finds.
          const authResponse = await request(app.getHttpServer())
            .get('/oidc/auth')
            .query({
              client_id: session.client.client_id,
              redirect_uri: session.client.redirectUri,
              response_type: 'code',
              scope: 'openid profile email demo',
              code_challenge: createHash('sha256').update(randomEntryId()).digest('base64url'),
              code_challenge_method: 'S256',
              state: 'test-state'
            })
            .set('Cookie', session.cookieJar.cookieHeader())
            .redirects(0);

          // straight back to the client with a code: no login screen and no consent screen
          const location = authResponse.headers['location'];
          expect(location.startsWith(session.client.redirectUri)).toBe(true);
          expect(new URL(location).searchParams.get('code')).toBeTruthy();

          expect(await entryDocument(sessionId).exists()).toBe(false);
          await expectStoredButNotReadable('Session', sessionId);
        });

        it('serves two parallel requests for one old access token and leaves one entry', async () => {
          const { accessToken } = await performFullFlow();
          await storeAsLegacyEntry('AccessToken', accessToken);

          const found = await Promise.all([provider.AccessToken.find(accessToken), provider.AccessToken.find(accessToken)]);
          expect(found.map((x) => x?.jti)).toEqual([accessToken, accessToken]);

          expect((await loadStoredEntries()).filter((x) => x.type === 'AccessToken').map((x) => x.id)).toEqual([oidcEntryDocumentId('AccessToken', accessToken)]);
          await expectStoredButNotReadable('AccessToken', accessToken);
        });

        it('revokes an old token that was never used after the upgrade', async () => {
          const app = await f.loadInitializedNestApplication();
          const { accessToken } = await performFullFlow();
          const grantId = await grantIdOf(accessToken);
          await storeAsLegacyEntry('AccessToken', accessToken);

          await app.get(OidcService).revokeGrant(grantId);

          expect(await entryDocument(accessToken).exists()).toBe(false);
          expect(await provider.AccessToken.find(accessToken)).toBeUndefined();
        });

        it('does not find or move an old refresh token as an access token', async () => {
          const { refreshToken } = await performFullFlow();
          await storeAsLegacyEntry('RefreshToken', refreshToken);

          expect(await provider.AccessToken.find(refreshToken)).toBeUndefined();
          expect(await entryDocument(refreshToken).exists()).toBe(true);
          expect(await entryDocument(oidcEntryDocumentId('AccessToken', refreshToken)).exists()).toBe(false);

          expect((await provider.RefreshToken.find(refreshToken))?.jti).toBe(refreshToken);
        });
      });

      describe('ids that are not a secret', () => {
        it('stores a client under its client_id and a grant under its grant id', async () => {
          const { accessToken, session } = await performFullFlow();
          const grantId = await grantIdOf(accessToken);

          expect((await entryDocument(session.client.client_id).snapshotData())?.type).toBe('Client');
          expect((await entryDocument(grantId).snapshotData())?.type).toBe('Grant');
        });
      });
    });
  });
});
