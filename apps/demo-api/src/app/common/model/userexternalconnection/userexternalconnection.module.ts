import { type InjectionToken, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE } from '@dereekb/microsoft';
import {
  DEMO_DISCORD_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_MICROSOFT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_TRELLO_BOT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_TRELLO_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_USER_EXTERNAL_CONNECTION_DATA_TYPES,
  DEMO_ZOHO_ADMIN_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DemoFirestoreCollections,
  demoUserExternalConnectionAdminRule
} from 'demo-firebase';
import { type UserExternalConnectionSignInDelegate, appUserExternalConnectionModuleMetadata, autoCreateUserSignInDelegate } from '@dereekb/firebase-server/model';
import { DemoApiAuthModule, DemoApiAuthService, DemoApiFirestoreModule } from '../../firebase';

/**
 * Path on the app URL a user is returned to after an external-connection OAuth handoff.
 *
 * Declared in code rather than configured: it is the page the connect action was started from, which
 * is a property of the app's route tree, not of a deployment. The origin comes from the server
 * environment's `appUrl`.
 */
export const DEMO_EXTERNAL_CONNECTION_RETURN_PATH = '/demo/app/settings';

/**
 * Path a user is returned to after a FAILED external-connection OAuth handoff.
 *
 * The same settings page, flagged — without the flag a failed connect is indistinguishable from a
 * successful one to the user.
 */
export const DEMO_EXTERNAL_CONNECTION_FAILURE_RETURN_PATH = `${DEMO_EXTERNAL_CONNECTION_RETURN_PATH}?connect=failed`;

/**
 * Path a user is returned to after a successful SIGN-IN.
 *
 * Deliberately NOT the settings page a connect returns to: someone who just signed in was not on the
 * settings page to begin with, so they land where a freshly signed-in user belongs.
 */
export const DEMO_EXTERNAL_CONNECTION_SIGN_IN_RETURN_PATH = '/demo/app/home';

/**
 * Path a user is returned to after a FAILED sign-in, flagged and carrying the reason code.
 *
 * The LOGIN page rather than the connect failure page: a failed sign-in leaves the browser signed
 * out, and the settings page is auth-gated — sending them there would replace the explanation with a
 * redirect to the login page anyway, minus the reason.
 */
export const DEMO_EXTERNAL_CONNECTION_SIGN_IN_FAILURE_PATH = '/demo/auth/login?signin=failed';

/**
 * NestJS injection token for the demo's {@link UserExternalConnectionSignInDelegate}.
 */
export const DEMO_USER_EXTERNAL_CONNECTION_SIGN_IN_DELEGATE: InjectionToken = 'DEMO_USER_EXTERNAL_CONNECTION_SIGN_IN_DELEGATE';

/**
 * UserExternalConnection model module.
 *
 * NOTE: the private half of the connection pair is provided ONLY here. It is deliberately absent
 * from `DemoFirestoreCollections` and `DemoFirebaseServerActionsContext`, so app code cannot reach
 * the credentials collection except through `UserExternalConnectionServerActions`.
 *
 * The provider-agnostic OAuth `state` coder comes from the module metadata, so every registered
 * provider shares one coder and one secret.
 *
 * Discord is the demo's one SIGN-IN provider: it is the only adapter in the workspace that reads a
 * stable external account id plus an email out of its token exchange, which is what the identity
 * rules below need.
 *
 * `zoho_admin` is the demo's one ADMIN-ONLY and one EXPORTABLE provider: only an admin may connect it,
 * and its access token may be minted out to its owner through `DemoExternalConnectionTokenApiModule`
 * (for `zoho-cli`). The plain `zoho` connection has no policy, so it stays open to every user and its
 * token never leaves the server.
 *
 * `trello_bot` is the second EXPORTABLE provider, and the contrast to `zoho_admin`: it is NOT admin-only
 * (any user may connect the account a bot acts as) and NOT unique (several users may connect the same
 * bot account). The token API's own admin predicate still gates the mint. The plain `trello` connection
 * is a member's own account, so it is unique and never exported.
 *
 * `microsoft` is admin-only, exportable and unique: one Microsoft connection per admin, connected with a
 * Read or Read + Write scope preset and minted out to a CLI under an OIDC scope ceiling.
 */
@Module(
  appUserExternalConnectionModuleMetadata({
    dependencyModule: DemoApiFirestoreModule,
    appCollectionsToken: DemoFirestoreCollections,
    imports: [ConfigModule, DemoApiAuthModule],
    // the connection data (`uecd`) types: Microsoft mail signatures, read by msgraph-cli as server defaults. The
    // encryption key is derived from USER_EXTERNAL_CONNECTION_ENCRYPTION_SECRET, so no new secret is needed.
    dataTypes: DEMO_USER_EXTERNAL_CONNECTION_DATA_TYPES,
    // who "admin" means for the adminOnly policies below; the demo app passes the same rule to provideDbxFirebaseExternalConnections()
    adminRule: demoUserExternalConnectionAdminRule,
    providerPolicies: [
      {
        providerType: DEMO_DISCORD_EXTERNAL_CONNECTION_PROVIDER_TYPE,
        // one Discord account is one demo account: sharing it would make the sign-in lookup, which
        // takes the first match, pick arbitrarily between the users holding it
        unique: true,
        signIn: true,
        // deliberately NOT signInConnects: the demo requests narrow identity scopes for a sign-in and
        // its own data scopes for a connect, so a login must not overwrite the data connection with the
        // narrower grant. It is also what makes the settings page's two Discord buttons independently
        // meaningful — one manages the login link, the other the connected app
        onCollision: 'block'
      },
      {
        providerType: DEMO_ZOHO_ADMIN_EXTERNAL_CONNECTION_PROVIDER_TYPE,
        // the connection carries Zoho module scopes for the CLI, so only an admin may consent to it.
        // Enforced where the connect state is minted (`read:authorizeState`).
        adminOnly: true,
        // the reason this connection exists: its access token is minted out to zoho-cli. The token API
        // adds its own gates on top (admin predicate, `token.external` scope, allowlisted OIDC client).
        tokenExport: true
      },
      {
        providerType: DEMO_TRELLO_EXTERNAL_CONNECTION_PROVIDER_TYPE,
        // one Trello account is one demo user. Not exported and no sign-in: the member's own account
        // is a data connection only
        unique: true
      },
      {
        providerType: DEMO_TRELLO_BOT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
        // the reason this connection exists: its access token is minted out to the bot's runner
        tokenExport: true,
        // stated rather than defaulted: several users may each connect the same bot account. Also
        // deliberately NOT adminOnly, unlike zoho_admin — a board bot is not an org administrator
        unique: false
      },
      {
        providerType: DEMO_MICROSOFT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
        // minted out to msgraph-cli, capped by the token.external.microsoft_read / _admin OIDC scope
        // ceilings (see DemoExternalConnectionTokenApiModule); Microsoft cannot narrow, so a grant
        // wider than the caller's ceiling is refused
        tokenExport: true,
        // the connection reads an org mailbox, so only an admin may consent to it
        adminOnly: true,
        // one Microsoft account is one demo user
        unique: true,
        // stated rather than defaulted: Entra issues every consented Graph scope, so a connect that comes back
        // wider than its preset (an org-wide or never-revoked consent) is refused rather than stored
        onOverGrant: 'block',
        // a tenant admin may grant ChannelMessage.Read.All organization-wide, so msgraph-cli can read Teams channel
        // messages. Entra then puts it in every token, so the over-grant check and every mint ceiling tolerate it.
        // Read-only: the Microsoft adapter refuses a write scope here at startup
        allowedExtraScopes: [MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE]
      }
    ],
    signIn: {
      authServiceToken: DemoApiAuthService,
      delegateToken: DEMO_USER_EXTERNAL_CONNECTION_SIGN_IN_DELEGATE,
      // stated rather than left to the default: a Discord email matching an existing demo account
      // must REJECT the sign-in, not adopt the account. The remedy is to recover that email, sign in
      // with it, and connect Discord from settings — which is the connect flow.
      allowVerifiedEmailLinking: false
    },
    providers: [
      {
        provide: DEMO_USER_EXTERNAL_CONNECTION_SIGN_IN_DELEGATE,
        // open registration: anyone who can authenticate at Discord gets a demo account. The email
        // requirement is passed explicitly even though it is the default, so the knob is visible.
        useFactory: (): UserExternalConnectionSignInDelegate => autoCreateUserSignInDelegate({ requireEmailToCreateUser: 'verified' })
      }
    ]
  })
)
export class UserExternalConnectionModule {}
