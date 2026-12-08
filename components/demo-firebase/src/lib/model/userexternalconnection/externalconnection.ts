import {
  CALCOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DISCORD_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  MICROSOFT_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  TRELLO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  ZOHO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  ZOOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  type KnownUserExternalConnectionProviderType,
  type UserExternalConnectionAuthRoleRule,
  type UserExternalConnectionProviderType,
  userExternalConnectionAuthRoleRule
} from '@dereekb/firebase';
import { AUTH_ADMIN_ROLE } from '@dereekb/util';

/**
 * Provider type for the demo app's Cal.com integration.
 *
 * Aliases the shared constant rather than re-declaring the literal: the string is the map key on
 * BOTH halves of the connection pair, so demo-api's OAuth controller and the settings page must use
 * the same one.
 */
export const DEMO_CALCOM_EXTERNAL_CONNECTION_PROVIDER_TYPE: KnownUserExternalConnectionProviderType = CALCOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE;

/**
 * Provider type for the demo app's Zoom integration.
 */
export const DEMO_ZOOM_EXTERNAL_CONNECTION_PROVIDER_TYPE: KnownUserExternalConnectionProviderType = ZOOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE;

/**
 * Provider type for the demo app's Discord integration.
 */
export const DEMO_DISCORD_EXTERNAL_CONNECTION_PROVIDER_TYPE: KnownUserExternalConnectionProviderType = DISCORD_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE;

/**
 * Provider type for the demo app's Zoho integration.
 */
export const DEMO_ZOHO_EXTERNAL_CONNECTION_PROVIDER_TYPE: KnownUserExternalConnectionProviderType = ZOHO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE;

/**
 * Provider type for the demo app's ADMIN Zoho integration: a second Zoho connection, separate from
 * {@link DEMO_ZOHO_EXTERNAL_CONNECTION_PROVIDER_TYPE}, that exists only to be minted out to `zoho-cli`.
 *
 * Same Zoho OAuth client, but its own consent with the wider module scopes the CLI needs, its own
 * controller at `/oauth/zoho_admin`, and its own entry in the connection map — so the server's own
 * least-privilege `zoho` connection is never widened to serve the CLI. Admin-only to connect, and the
 * only demo provider whose access token may leave the server (demo-api's provider policy declares
 * `adminOnly` + `tokenExport` for it).
 */
export const DEMO_ZOHO_ADMIN_EXTERNAL_CONNECTION_PROVIDER_TYPE: UserExternalConnectionProviderType = 'zoho_admin';

/**
 * Provider type for the demo app's Trello integration: a member's own Trello account.
 */
export const DEMO_TRELLO_EXTERNAL_CONNECTION_PROVIDER_TYPE: KnownUserExternalConnectionProviderType = TRELLO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE;

/**
 * Provider type for the demo app's BOT Trello integration: a second Trello connection, separate from
 * {@link DEMO_TRELLO_EXTERNAL_CONNECTION_PROVIDER_TYPE}, to the Trello account a board bot acts as.
 *
 * Same Trello OAuth client, but its own consent with the board scopes a board loop uses, its own
 * controller at `/oauth/trello_bot`, and its own entry in the connection map — so a user's own `trello`
 * connection is never widened or replaced by the bot's. Its access token may be minted out to its owner
 * (demo-api's provider policy declares `tokenExport`), and it is deliberately NOT `adminOnly` and NOT
 * `unique`: several users may each connect the same bot account.
 */
export const DEMO_TRELLO_BOT_EXTERNAL_CONNECTION_PROVIDER_TYPE: UserExternalConnectionProviderType = 'trello_bot';

/**
 * The demo's Microsoft Graph connection: one connection per admin, connected with the Read or the Read +
 * Write scope preset, and minted out to a CLI under the `token.external.microsoft_read` /
 * `token.external.microsoft_admin` OIDC scope ceilings.
 */
export const DEMO_MICROSOFT_EXTERNAL_CONNECTION_PROVIDER_TYPE: KnownUserExternalConnectionProviderType = MICROSOFT_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE;

/**
 * Who "admin" means for the demo's `adminOnly` external connection providers: holders of {@link AUTH_ADMIN_ROLE}.
 *
 * The ONE definition both sides use: demo-api passes it as the UEC module's `adminRule` and as the token predicate's
 * `canMint`, and the demo app passes it to `provideDbxFirebaseExternalConnections({ adminRule })`. An app whose admin
 * is a role of its own (an app-level admin that is not a sys admin) puts that role here instead.
 */
export const demoUserExternalConnectionAdminRule: UserExternalConnectionAuthRoleRule = userExternalConnectionAuthRoleRule({ roles: AUTH_ADMIN_ROLE });
