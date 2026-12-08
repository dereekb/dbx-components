import { type FirebaseLoginMethodType } from '../../../auth/login/login';
import { type AuthRoleSet, type Maybe, type PromiseOrValue, type ReadableError } from '@dereekb/util';
import {
  isUserExternalConnectionConnectAllowed,
  type KnownUserExternalConnectionProviderType,
  USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE,
  type UserExternalConnectionAuthRoleRule,
  type UserExternalConnectionProviderAccess,
  type UserExternalConnectionEntry,
  type UserExternalConnectionEntryMap,
  type UserExternalConnectionProviderType,
  type UserExternalConnectionScopePreset,
  type UserExternalConnectionScopePresetKey,
  userExternalConnectionEntryIsConnected,
  userExternalConnectionProviderConnectRule,
  userExternalConnectionScopePresetForCapabilities
} from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { type DbxActionConfirmConfig } from '@dereekb/dbx-web';

/**
 * Assets used to render a third-party connection row.
 *
 * Mapped from `DbxFirebaseAuthLoginProviderAssets`, with two deliberate differences:
 * - `providerName` is REQUIRED. An unnamed connection row is not renderable, which is what forces
 *   the login registry into its `'<linkText not configured>'` placeholders.
 * - The full-bleed brand color fields are dropped. A brand-colored button is a sign-in affordance;
 *   a settings row uses a normal themed button and carries the brand in its logo tile.
 */
export interface DbxFirebaseExternalConnectionProviderAssets {
  /**
   * Display name of the provider (e.g. "Cal.com", "Zoom").
   */
  readonly providerName: string;
  /**
   * URL of the logo to use.
   */
  readonly logoUrl?: Maybe<string>;
  /**
   * Material icon to use in place of the logo.
   */
  readonly icon?: Maybe<string>;
  /**
   * Short description of what connecting this provider enables.
   */
  readonly description?: Maybe<string>;
  /**
   * Text for the connect action. Defaults to "Connect".
   */
  readonly connectText?: Maybe<string>;
  /**
   * Text for the disconnect action. Defaults to "Disconnect".
   */
  readonly disconnectText?: Maybe<string>;
  /**
   * Optional CSS filter to apply to the logo image (e.g. 'brightness(0) invert(1)').
   */
  readonly logoFilter?: Maybe<string>;
}

/**
 * Navigates the browser to the given url. Exists as a seam so tests (and apps that route through
 * their own navigation service) never need to touch `window.location`.
 *
 * Returns a promise that settles on the outcome of the navigation, NOT on the request to navigate
 * having been made: it resolves once the new page is actually opening, and rejects when it never
 * does. Callers must await it — that is what keeps the connect action working until the authorize
 * page is really on its way, instead of reporting success against a page that has not moved.
 */
export type DbxFirebaseExternalConnectionNavigateFunction = (url: string) => PromiseOrValue<void>;

/**
 * The opaque, short-lived `state` a provider's OAuth handoff carries.
 *
 * It is what tells the server who is connecting, since the top-level navigation to the provider
 * carries no Firebase ID token of its own.
 */
export type DbxFirebaseExternalConnectionAuthorizeState = string;

/**
 * Which handoff a minted {@link DbxFirebaseExternalConnectionAuthorizeState} begins.
 *
 * - `connect` — attach the provider as a DATA connection, with the data scopes.
 * - `link` — make the provider a LOGIN METHOD, with the sign-in scopes.
 */
export type DbxFirebaseExternalConnectionAuthorizeMode = 'connect' | 'link';

/**
 * Options for minting a {@link DbxFirebaseExternalConnectionAuthorizeState}.
 */
export interface DbxFirebaseExternalConnectionAuthorizeStateOptions {
  /**
   * Which handoff the state begins. Defaults to `connect`.
   */
  readonly mode?: Maybe<DbxFirebaseExternalConnectionAuthorizeMode>;
  /**
   * Key of the scope preset to connect with, for a provider that declares presets. Only applies to a
   * `connect`. Absent means the server's default preset for the provider.
   */
  readonly scopePreset?: Maybe<UserExternalConnectionScopePresetKey>;
}

/**
 * Normalizes a mode-or-options argument into {@link DbxFirebaseExternalConnectionAuthorizeStateOptions}.
 *
 * @param modeOrOptions - A bare mode (the original positional argument), the full options, or nothing.
 * @returns The options.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function dbxFirebaseExternalConnectionAuthorizeStateOptions(modeOrOptions: Maybe<DbxFirebaseExternalConnectionAuthorizeMode | DbxFirebaseExternalConnectionAuthorizeStateOptions>): DbxFirebaseExternalConnectionAuthorizeStateOptions {
  return typeof modeOrOptions === 'string' ? { mode: modeOrOptions } : (modeOrOptions ?? {});
}

/**
 * Options for {@link DbxFirebaseExternalConnectionService.connectToProvider}.
 */
export interface DbxFirebaseExternalConnectionConnectOptions {
  /**
   * Key of the scope preset to connect with, for a provider that declares presets. Absent means the
   * server's default preset for the provider.
   */
  readonly scopePreset?: Maybe<UserExternalConnectionScopePresetKey>;
}

/**
 * Mints a fresh {@link DbxFirebaseExternalConnectionAuthorizeState} for a provider.
 */
export type DbxFirebaseExternalConnectionMintAuthorizeStateFunction = () => Promise<DbxFirebaseExternalConnectionAuthorizeState>;

/**
 * Context handed to a provider's custom {@link DbxFirebaseExternalConnectionConnectFunction}.
 */
export interface DbxFirebaseExternalConnectionConnectContext {
  readonly providerType: UserExternalConnectionProviderType;
  readonly provider: DbxFirebaseExternalConnectionProvider;
  /**
   * The authorize url the default behavior would have navigated to, when one could be resolved.
   *
   * WITHOUT the `state` query parameter — the default behavior appends that itself, from
   * {@link mintAuthorizeState}, so a custom handler that skips the mint never pays for one.
   */
  readonly authorizeUrl: Maybe<string>;
  /**
   * Mints the state the authorize request must carry, via an authenticated call.
   *
   * Only needed by a handler that builds its own authorize request; the default behavior does this on
   * its own. Available regardless of the config's `mintAuthorizeState`, since a handler that asks for
   * a state wants one; it throws only when the app never wired the userExternalConnection callables.
   */
  readonly mintAuthorizeState: DbxFirebaseExternalConnectionMintAuthorizeStateFunction;
  /**
   * The scope preset the user picked to connect with, when the provider declares presets.
   *
   * {@link mintAuthorizeState} already carries it into the state; it is here for a handler that wants
   * to show or log it.
   */
  readonly scopePreset?: Maybe<UserExternalConnectionScopePreset>;
  /**
   * Navigates the browser. Use this rather than `window.location` directly, and AWAIT it: it settles
   * on the new page actually opening, which is what holds the connect action in its working state
   * until then.
   */
  readonly navigate: DbxFirebaseExternalConnectionNavigateFunction;
}

/**
 * Starts the connect flow for a provider.
 *
 * The library default already mints the signed `state` and redirects to the authorize url carrying
 * it, which is the whole of what an authorization-code handoff needs. An app supplies this only when
 * the flow itself differs — opening a popup instead of navigating, say. Whatever it does, do NOT
 * append the Firebase ID token to the redirect: the state is what identifies the caller.
 *
 * The returned promise must not resolve before the authorize page is opening, so await the context's
 * `navigate` rather than calling it and returning.
 */
export type DbxFirebaseExternalConnectionConnectFunction = (context: DbxFirebaseExternalConnectionConnectContext) => Promise<void> | void;

/**
 * Registration for one third-party service a user can connect their account to.
 *
 * Mapped from `DbxFirebaseAuthLoginProvider`: `loginMethodType` becomes `providerType` and `assets`
 * carries over. `componentClass` / `registrationComponentClass` / `category` / `allowLinking` /
 * `componentData` are dropped — login needs a component per provider because each calls a different
 * Firebase SDK class, whereas here the only per-provider variation is a URL, which is data.
 */
export interface DbxFirebaseExternalConnectionProvider extends UserExternalConnectionProviderAccess {
  /**
   * Provider type key. MUST match the string the server writes into the connection entry map.
   */
  readonly providerType: UserExternalConnectionProviderType;
  /**
   * Assets for rendering this provider's row.
   */
  readonly assets: DbxFirebaseExternalConnectionProviderAssets;
  /**
   * Path appended to the configured authorize origin to start this provider's OAuth flow.
   *
   * Defaults to the config's `authorizePathFactory` result.
   */
  readonly authorizePath?: Maybe<string>;
  /**
   * Overrides the default redirect-based connect behavior.
   */
  readonly connect?: Maybe<DbxFirebaseExternalConnectionConnectFunction>;
  /**
   * Confirmation shown before disconnecting.
   */
  readonly disconnectConfirm?: Maybe<DbxActionConfirmConfig>;
  /**
   * Confirmation shown before connecting, reconnecting or switching presets.
   *
   * Absent means the connect actions run without asking. Use it for a notice the user must read
   * before the provider's consent page opens, e.g. the Microsoft default's warning about the
   * "Consent on behalf of your organization" checkbox.
   */
  readonly connectConfirm?: Maybe<DbxActionConfirmConfig>;
  /**
   * The copy shown for each reason code a refused connect reported back, keyed by the code.
   *
   * Takes precedence over {@link DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES}. See
   * {@link dbxFirebaseExternalConnectionConnectFailureReadableError}.
   */
  readonly connectErrorMessages?: Maybe<DbxFirebaseExternalConnectionConnectErrorMessages>;
  /**
   * Declares that this provider can also be used to LOG IN, and how its login button renders.
   *
   * Present means the registry derives a `DbxFirebaseAuthLoginProvider` for it, so "Log in with
   * Discord" appears beside Google and email. Absent means connect-only, which is what every provider
   * was before sign-in existed.
   *
   * The server must independently enable sign-in for this provider — a client-side declaration alone
   * gets a redirect straight back to the failure url.
   */
  readonly signIn?: Maybe<DbxFirebaseExternalConnectionSignInConfig>;
  /**
   * Only admins may connect this provider, where "admin" is the app's `adminRule`
   * ({@link DbxFirebaseExternalConnectionsConfig.adminRule}, default `AUTH_ADMIN_ROLE`). Defaults to false.
   *
   * Users the rule does not admit never see its row — not even when they hold an entry for it — and admitted users
   * see it with an "Admin Only" chip. The server's provider policy is still what refuses a connect: declare the
   * provider `adminOnly` there too, and set the same `adminRule` constant on both sides. An admin-only provider must
   * not declare {@link signIn}.
   *
   * Next to {@link canConnect} it only adds the chip.
   */
  readonly adminOnly?: Maybe<boolean>;
  /**
   * Who may see and connect this provider's row, by the user's auth roles. Wins over the app's `adminRule` for
   * {@link adminOnly}; set {@link adminOnly} as well to keep the "Admin Only" chip.
   *
   * Mirror the server policy's `canConnect` for the provider, ideally with the same rule constant.
   */
  readonly canConnect?: Maybe<UserExternalConnectionAuthRoleRule>;
  /**
   * The scope presets a user picks from when connecting, e.g. "Read" and "Read + Write".
   *
   * Present means the row offers one connect action per preset ("Connect: Read"), a connected row
   * offers "Switch to <label>" for each other preset, and a chip shows the preset the connection's
   * granted scopes currently cover. Must mirror the server's `scopePresets` for the provider — the
   * server is what validates the key and decides the requested scopes.
   */
  readonly scopePresets?: Maybe<readonly UserExternalConnectionScopePreset[]>;
}

/**
 * How a provider renders and behaves as a LOGIN button.
 *
 * The brand-color fields {@link DbxFirebaseExternalConnectionProviderAssets} deliberately drops are
 * back here, and for the same reason they were dropped there: a settings row uses a normal themed
 * button, while a sign-in button is a brand affordance. The two surfaces genuinely want different
 * presentation, so they get different asset shapes rather than one compromise.
 */
export interface DbxFirebaseExternalConnectionSignInConfig {
  /**
   * Text on the login button. Defaults to `Continue with <providerName>`.
   *
   * "Continue with", not "Log in with", to match every provider in
   * `DEFAULT_FIREBASE_LOGIN_PROVIDERS`: the same button is shown to a returning user and to someone
   * signing up for the first time, and the server decides which it turns out to be — so wording that
   * commits to one of the two is wrong half the time.
   */
  readonly loginText?: Maybe<string>;
  /**
   * Material icon shown in place of the logo.
   */
  readonly loginIcon?: Maybe<string>;
  /**
   * Text on the LINK button, e.g. "Connect Discord". Defaults to `Connect <providerName>`.
   *
   * The link button makes the provider a login method for an already-signed-in user. Deliberately
   * worded like the connect row's button because to a user they are the same kind of action; the
   * sections they sit under are what distinguish them.
   */
  readonly linkText?: Maybe<string>;
  /**
   * Text on the UNLINK button. Defaults to `Disconnect <providerName>`.
   */
  readonly unlinkText?: Maybe<string>;
  /**
   * Brand background color for the button.
   */
  readonly backgroundColor?: Maybe<string>;
  /**
   * Brand text color for the button.
   */
  readonly textColor?: Maybe<string>;
  /**
   * Path appended to the authorize origin to start the sign-in flow.
   *
   * Defaults to {@link DEFAULT_EXTERNAL_CONNECTION_SIGN_IN_PATH_FACTORY}, mirroring how
   * `authorizePath` defaults.
   */
  readonly signInPath?: Maybe<string>;
  /**
   * The login method type this provider registers under. Defaults to the `providerType`.
   *
   * Legal with no type changes at all: `FirebaseLoginMethodType` is a bare string, so a custom
   * `'discord'` method is as valid as `'google'`.
   */
  readonly loginMethodType?: Maybe<FirebaseLoginMethodType>;
  /**
   * App path the sign-in should return to, sent as `returnPath` and validated server-side against the
   * app's allowlist. A path the server does not allow is dropped, not honored.
   */
  readonly returnPath?: Maybe<string>;
}

/**
 * One provider an app offers, as declared in its configuration.
 *
 * A KNOWN provider type is the whole entry: the library already carries its presentation, so flagging
 * a service on is naming it. Every app that connects to Discord shows the same Discord row, and the
 * asset copy is not what varies between downstream apps — the server's OAuth controller is.
 *
 * Pass a full provider to register a service the library has no defaults for, or
 * {@link dbxFirebaseKnownExternalConnectionProvider} to start from a known one and patch it.
 */
export type DbxFirebaseExternalConnectionProviderEntry = KnownUserExternalConnectionProviderType | DbxFirebaseExternalConnectionProvider;

/**
 * Configuration for the external connection registry.
 *
 * Declared as an abstract class so it is its own injection token (the newer style, as
 * `DbxFirebaseOidcConfig`). Unlike login there is no library-supplied default catalog for an
 * `InjectionToken`-with-`useFactory` shape to override, and the registry needs more than a list.
 */
export abstract class DbxFirebaseExternalConnectionsConfig {
  /**
   * The providers the app registers, as known provider types and/or fully-declared providers.
   */
  abstract readonly providers: DbxFirebaseExternalConnectionProviderEntry[];
  /**
   * Which providers are enabled. Pass `true` (the default) to enable every registered provider.
   */
  readonly enabledProviders?: Maybe<UserExternalConnectionProviderType[] | true>;
  /**
   * Whether the connect flow mints a signed `state` and carries it on the authorize request.
   * Defaults to true.
   *
   * This is what identifies the connecting user to the server, since a top-level navigation carries
   * no Firebase ID token: the app's own authorize endpoint bounces a stateless request straight to
   * the failure url. Turn it off only for an endpoint that mints its own state, and note that doing
   * so means no authenticated call is made before the redirect.
   */
  readonly mintAuthorizeState?: Maybe<boolean>;
  /**
   * Origin the authorize paths are resolved against (e.g. the hosting origin that fronts the API).
   *
   * When undefined the authorize path is used as-is, which is the correct behavior when the app and
   * the OAuth controller share an origin.
   */
  readonly authorizeOrigin?: Maybe<string>;
  /**
   * Builds the default authorize path for a provider that does not declare its own.
   *
   * Defaults to {@link DEFAULT_EXTERNAL_CONNECTION_AUTHORIZE_PATH_FACTORY}.
   */
  readonly authorizePathFactory?: Maybe<(providerType: UserExternalConnectionProviderType) => string>;
  /**
   * Navigation seam used by the default connect behavior.
   *
   * Defaults to {@link DEFAULT_EXTERNAL_CONNECTION_NAVIGATE_FUNCTION}. An override owns the same
   * contract: settle only once the new page is actually opening.
   */
  readonly navigate?: Maybe<DbxFirebaseExternalConnectionNavigateFunction>;
  /**
   * Who "admin" means for `adminOnly` provider rows.
   *
   * Defaults to `defaultUserExternalConnectionAdminRule` (`AUTH_ADMIN_ROLE`). The server twin is
   * `appUserExternalConnectionModuleMetadata({ adminRule })`: declare the rule once in the app's shared `-firebase`
   * component and pass the same constant to both.
   */
  readonly adminRule?: Maybe<UserExternalConnectionAuthRoleRule>;
}

/**
 * Default authorize path for a provider: `/oauth/<providerType>/authorize`.
 *
 * @param providerType - The provider to build a path for.
 * @returns The authorize path.
 */
export const DEFAULT_EXTERNAL_CONNECTION_AUTHORIZE_PATH_FACTORY = (providerType: UserExternalConnectionProviderType) => `/oauth/${providerType}/authorize`;

/**
 * Default sign-in path for a provider: `/oauth/<providerType>/signin`.
 *
 * @param providerType - The provider to build a path for.
 * @returns The sign-in path.
 */
export const DEFAULT_EXTERNAL_CONNECTION_SIGN_IN_PATH_FACTORY = (providerType: UserExternalConnectionProviderType) => `/oauth/${providerType}/signin`;

/**
 * Default ticket-exchange path for a provider: `/oauth/<providerType>/token`.
 *
 * @param providerType - The provider to build a path for.
 * @returns The token path.
 */
export const DEFAULT_EXTERNAL_CONNECTION_TOKEN_PATH_FACTORY = (providerType: UserExternalConnectionProviderType) => `/oauth/${providerType}/token`;

/**
 * Query parameter the completed sign-in returns its ticket on. Must match the server's.
 */
export const EXTERNAL_CONNECTION_SIGN_IN_TICKET_PARAM = 'ticket';

/**
 * Query parameter a FAILED sign-in returns its reason code on. Must match the server's
 * `USER_EXTERNAL_CONNECTION_SIGN_IN_ERROR_PARAM`.
 *
 * The value is one of the server's allowlisted `USER_EXTERNAL_CONNECTION_SIGN_IN_*` codes — an app
 * maps it to its own copy rather than rendering anything the server said.
 */
export const EXTERNAL_CONNECTION_SIGN_IN_ERROR_PARAM = 'signInError';

/**
 * Query parameter a REFUSED connect returns its reason code on. Must match the server's
 * `USER_EXTERNAL_CONNECTION_CONNECT_ERROR_PARAM`.
 *
 * The value is one of the server's allowlisted connect codes (`USER_EXTERNAL_CONNECTION_CONNECT_REPORTABLE_ERROR_CODES`),
 * e.g. `USER_EXTERNAL_CONNECTION_OVER_GRANTED`. Other connect failures return to the bare failure url.
 */
export const EXTERNAL_CONNECTION_CONNECT_ERROR_PARAM = 'connectError';

/**
 * Query parameter a REFUSED connect returns the provider type on, beside {@link EXTERNAL_CONNECTION_CONNECT_ERROR_PARAM}.
 * Must match the server's `USER_EXTERNAL_CONNECTION_CONNECT_ERROR_PROVIDER_PARAM`.
 */
export const EXTERNAL_CONNECTION_CONNECT_ERROR_PROVIDER_PARAM = 'connectErrorProvider';

// MARK: Connect Failure
/**
 * A refused connect, as reported on the connect failure redirect.
 */
export interface DbxFirebaseExternalConnectionConnectFailure {
  /**
   * The provider the refused connect was for.
   */
  readonly providerType: UserExternalConnectionProviderType;
  /**
   * The server's allowlisted reason code, e.g. `USER_EXTERNAL_CONNECTION_OVER_GRANTED`.
   */
  readonly errorCode: string;
}

/**
 * The copy shown for each reason code a refused connect reported back, keyed by the code.
 */
export type DbxFirebaseExternalConnectionConnectErrorMessages = Readonly<Partial<Record<string, string>>>;

/**
 * The library's copy for each reason code a refused connect can report, used when the provider declares
 * none of its own for the code.
 */
export const DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES: DbxFirebaseExternalConnectionConnectErrorMessages = {
  [USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE]: 'The provider granted more access than the option you picked, so the connection was not saved. Remove the access this app already holds with the provider, then connect again.'
};

/**
 * Fallback message for a reported reason code that neither the provider nor the library has copy for.
 */
export const DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGE = 'The connection did not complete.';

/**
 * Input for {@link dbxFirebaseExternalConnectionConnectFailureReadableError}.
 */
export interface DbxFirebaseExternalConnectionConnectFailureReadableErrorInput {
  /**
   * The refused connect.
   */
  readonly failure: DbxFirebaseExternalConnectionConnectFailure;
  /**
   * The registered provider the failure is for, when there is one.
   */
  readonly provider?: Maybe<DbxFirebaseExternalConnectionProvider>;
}

/**
 * Builds the error a refused connect renders as.
 *
 * The message is the provider's `connectErrorMessages` entry for the code, else the library default for it,
 * else a generic line — prefixed with the provider's name, or with its type when the provider is not registered.
 *
 * @param input - The refused connect and the provider it was for.
 * @returns The error to render, carrying the reason code.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function dbxFirebaseExternalConnectionConnectFailureReadableError(input: DbxFirebaseExternalConnectionConnectFailureReadableErrorInput): ReadableError {
  const { failure, provider } = input;
  const { providerType, errorCode } = failure;
  const providerName = provider?.assets.providerName ?? providerType;
  const message = provider?.connectErrorMessages?.[errorCode] ?? DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES[errorCode] ?? DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGE;

  return {
    code: errorCode,
    message: `${providerName}: ${message}`
  };
}

/**
 * `sessionStorage` key the in-flight sign-in's PKCE verifier is held under.
 *
 * `sessionStorage`, not `localStorage`: the verifier is scoped to the tab that started the flow and
 * must not outlive it. It is the single secret proving the returning page is the one that began the
 * sign-in, so a verifier shared across tabs would weaken exactly what it exists to establish.
 */
export const EXTERNAL_CONNECTION_SIGN_IN_VERIFIER_STORAGE_KEY = 'dbx.externalconnection.signin.verifier';

// MARK: Rows
/**
 * Presentation status of a connection row.
 */
export type DbxFirebaseExternalConnectionRowStatus = 'loading' | 'connected' | 'notConnected' | 'error';

/**
 * One provider's row, as rendered on the settings page.
 */
export interface DbxFirebaseExternalConnectionRow {
  readonly providerType: UserExternalConnectionProviderType;
  readonly assets: DbxFirebaseExternalConnectionProviderAssets;
  /**
   * The user's entry for this provider, when there is one.
   */
  readonly entry?: Maybe<UserExternalConnectionEntry>;
  readonly status: DbxFirebaseExternalConnectionRowStatus;
  /**
   * Whether this provider is currently enabled. A disabled provider the user is still connected to
   * is retained as a row so it can be disconnected.
   */
  readonly enabled: boolean;
  /**
   * Whether the provider is declared `adminOnly`. Drives the "Admin Only" chip; whether the row is shown at all is
   * decided by the provider's connect rule.
   */
  readonly adminOnly: boolean;
  /**
   * The provider's scope presets, when it declares any.
   */
  readonly scopePresets?: Maybe<readonly UserExternalConnectionScopePreset[]>;
  /**
   * The largest preset the entry's granted scopes fully cover — the connection's "current access".
   * Absent when the provider declares no presets or the grant covers none of them.
   */
  readonly scopePreset?: Maybe<UserExternalConnectionScopePreset>;
}

/**
 * An action rendered on a connection row.
 *
 * Rows take an ARRAY of these because the `error` status wants both Reconnect and Disconnect.
 */
export interface DbxFirebaseExternalConnectionActionConfig {
  readonly label: string;
  readonly icon?: Maybe<string>;
  readonly confirm?: Maybe<DbxActionConfirmConfig>;
  readonly handler: WorkUsingContext;
}

/**
 * One rendered list item: a row plus the actions currently available for it.
 *
 * The actions are paired with the row here rather than derived by the item component because building them needs
 * the connect/disconnect handlers, which belong to the container that owns the stores.
 */
export interface DbxFirebaseExternalConnectionListItemValue {
  readonly row: DbxFirebaseExternalConnectionRow;
  readonly actions?: Maybe<DbxFirebaseExternalConnectionActionConfig[]>;
}

/**
 * Derives a row's presentation status from its entry.
 *
 * @param entry - The user's entry for the provider, if any.
 * @returns The row status.
 */
export function dbxFirebaseExternalConnectionRowStatusForEntry(entry: Maybe<UserExternalConnectionEntry>): DbxFirebaseExternalConnectionRowStatus {
  let result: DbxFirebaseExternalConnectionRowStatus;

  if (userExternalConnectionEntryIsConnected(entry)) {
    result = 'connected';
  } else if (entry?.st === 'error') {
    result = 'error';
  } else {
    result = 'notConnected';
  }

  return result;
}

/**
 * Input for {@link dbxFirebaseExternalConnectionRows}.
 */
export interface DbxFirebaseExternalConnectionRowsInput {
  /**
   * Every registered provider, in registration order.
   */
  readonly providers: DbxFirebaseExternalConnectionProvider[];
  /**
   * The provider types that are currently enabled.
   */
  readonly enabledProviderTypes: UserExternalConnectionProviderType[];
  /**
   * The user's per-provider entries, or null while still loading.
   */
  readonly entries: Maybe<UserExternalConnectionEntryMap>;
  /**
   * Whether the connection document is still loading.
   */
  readonly loading?: Maybe<boolean>;
  /**
   * The current user's auth roles. Undefined means not resolved yet, which hides restricted rows.
   */
  readonly authRoles?: Maybe<AuthRoleSet>;
  /**
   * Who "admin" means for `adminOnly` providers. Defaults to `defaultUserExternalConnectionAdminRule`.
   */
  readonly adminRule?: Maybe<UserExternalConnectionAuthRoleRule>;
  /**
   * Whether the current user is an admin.
   *
   * Only read when {@link authRoles} is not passed: an `adminOnly` provider without its own `canConnect` is then
   * shown only when true, and a provider with its own `canConnect` is dropped (its rule cannot run without roles).
   *
   * @deprecated Pass {@link authRoles} and {@link adminRule} instead.
   */
  readonly isAdmin?: Maybe<boolean>;
}

/**
 * Builds the rows to render.
 *
 * The row set is the union of the enabled providers and any registered provider the user still has
 * an entry for, so a provider that has since been disabled can still be disconnected. A restricted provider
 * (`canConnect`, or `adminOnly` with the `adminRule`) is dropped for a user its rule does not admit, even one holding
 * an entry for it, and while the user's roles are still unknown.
 *
 * @param input - The registry state plus the user's entries.
 * @returns The rows, in registration order.
 */
export function dbxFirebaseExternalConnectionRows(input: DbxFirebaseExternalConnectionRowsInput): DbxFirebaseExternalConnectionRow[] {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the deprecated isAdmin is still honored when authRoles is absent
  const { providers, enabledProviderTypes, entries, loading, authRoles, adminRule, isAdmin } = input;
  const enabled = new Set(enabledProviderTypes);
  const useDeprecatedIsAdmin = authRoles == null && isAdmin != null;

  function isAllowed(provider: DbxFirebaseExternalConnectionProvider): boolean {
    const connectRule = userExternalConnectionProviderConnectRule({ access: provider, adminRule });
    let allowed: boolean;

    if (useDeprecatedIsAdmin) {
      allowed = connectRule == null || (provider.canConnect == null && isAdmin === true);
    } else {
      allowed = isUserExternalConnectionConnectAllowed({ providerType: provider.providerType, connectRule, authRoles });
    }

    return allowed;
  }

  return providers
    .filter((x) => (enabled.has(x.providerType) || entries?.[x.providerType] != null) && isAllowed(x))
    .map((provider) => {
      const entry = entries?.[provider.providerType];

      const scopePresets = provider.scopePresets?.length ? provider.scopePresets : undefined;

      return {
        providerType: provider.providerType,
        assets: provider.assets,
        entry,
        status: loading ? ('loading' as const) : dbxFirebaseExternalConnectionRowStatusForEntry(entry),
        enabled: enabled.has(provider.providerType),
        adminOnly: provider.adminOnly === true,
        scopePresets,
        scopePreset: userExternalConnectionScopePresetForCapabilities({ presets: scopePresets, capabilities: entry?.ca })
      };
    });
}
