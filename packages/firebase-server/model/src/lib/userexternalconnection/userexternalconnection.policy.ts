import { type AuthRoleSet, type ErrorMessageOrPartialServerError, type Maybe } from '@dereekb/util';
import { forbiddenError } from '@dereekb/firebase-server';
import {
  isUserExternalConnectionConnectAllowed,
  type UserExternalConnectionAuthRoleRule,
  type UserExternalConnectionCapability,
  type UserExternalConnectionProviderAccess,
  type UserExternalConnectionProviderType,
  type UserExternalConnectionScopePresetKey,
  userExternalConnectionProviderConnectRule
} from '@dereekb/firebase';
import { userExternalConnectionProviderNotAllowedError, userExternalConnectionScopePresetNotAllowedError } from './userexternalconnection.error';
import { type UserExternalConnectionOAuthProviderRegistry } from './oauth/userexternalconnection.oauth.registry';
import { type UserExternalConnectionDataProviderAllowedFunction } from './data/userexternalconnection.data.util';

/**
 * What happens when the external account being connected is already held by a different user.
 *
 * - `block` — refuse the connect. The default, and the only one that is safe without thought.
 * - `transfer` — disconnect the prior holder in the same transaction and connect the new one. Right
 *   when the third-party account is the identity of record and a person may have created a stray
 *   Firebase user by another route.
 * - `allow` — permit both. Correct only for a provider whose accounts are legitimately shared
 *   (a team's shared Zoom account, say), and incompatible with using that provider to sign in.
 */
export type UserExternalConnectionCollisionPolicy = 'block' | 'transfer' | 'allow';

/**
 * What happens when a CONNECT's code exchange grants provider scopes the round trip did not request.
 *
 * - `block` — refuse the connect. Nothing is stored, an existing connection is left exactly as it was, and the
 *   browser returns to the failure url carrying `USER_EXTERNAL_CONNECTION_OVER_GRANTED`. The default.
 * - `allow` — store the connection with what was actually granted (its `ca` then covers more than the preset).
 */
export type UserExternalConnectionOverGrantPolicy = 'block' | 'allow';

/**
 * Per-provider rules the connect and sign-in paths enforce.
 *
 * Declared by the app rather than by the provider adapter: whether two users may share a Discord
 * account, and whether Discord may be used to log in at all, are product decisions, not facts about
 * Discord's API.
 */
export interface UserExternalConnectionProviderPolicy extends UserExternalConnectionProviderAccess {
  readonly providerType: UserExternalConnectionProviderType;
  /**
   * At most one Firebase user per external account. Defaults to false.
   *
   * A provider used for SIGN-IN should almost always be unique — otherwise "who is this account?" has
   * more than one answer and the sign-in resolves arbitrarily.
   *
   * Do not turn this on for a provider with existing connections until the `ec` backfill has run:
   * uniqueness is enforced against `ec`, and a document written before that field existed has none.
   */
  readonly unique?: Maybe<boolean>;
  /**
   * The provider may be used to sign in. Defaults to FALSE.
   *
   * Opt-in because enabling it turns `/oauth/<provider>/signin` into an unauthenticated
   * account-creation surface; registering a provider for the connect direction must not silently
   * grant that.
   */
  readonly signIn?: Maybe<boolean>;
  /**
   * A SIGN-IN through this provider also establishes the DATA connection, storing the credentials the
   * sign-in exchange produced. Defaults to FALSE.
   *
   * Off by default because the two grants are not the same grant. A sign-in requests the identity
   * scopes (`identify`, `email`); a data connection requests whatever the integration actually reads.
   * Writing the sign-in's credentials into the data connection therefore REPLACES a broad grant with a
   * narrow one every time the user signs in — silently downgrading a working integration.
   *
   * Turn it on only for an app whose sign-in scopes are a superset of its data scopes, or one that has
   * no data integration and just wants the connection row to show up.
   */
  readonly signInConnects?: Maybe<boolean>;
  /**
   * What to do when `unique` is set and another user already holds the account. Defaults to `block`.
   */
  readonly onCollision?: Maybe<UserExternalConnectionCollisionPolicy>;
  /**
   * Only an admin may connect (or link) this provider, where "admin" is the module's `adminRule`
   * (`appUserExternalConnectionModuleMetadata({ adminRule })`, default `AUTH_ADMIN_ROLE`). Defaults to FALSE.
   *
   * Enforced where the connect/link state is minted (see `assertUserExternalConnectionProviderConnectable()`),
   * by the `read:data` provider filter and by the standard token-mint predicate, all through the resolved
   * policy's `connectRule`. A refused caller is refused exactly as if the provider were not mounted, so the
   * endpoint does not reveal that admin-only providers exist. Disconnecting and unlinking stay open, so a
   * demoted admin can still clean up.
   *
   * Ignored for the decision when {@link canConnect} is set.
   *
   * Incompatible with {@link signIn}: a sign-in is unauthenticated, so the caller's roles are unknowable until
   * a user may already have been created. The registry refuses the combination.
   */
  readonly adminOnly?: Maybe<boolean>;
  /**
   * Who may connect (or link) this provider, by the caller's auth roles. Defaults to none (anyone, unless
   * {@link adminOnly}).
   *
   * Wins over {@link adminOnly}'s admin rule. Enforced and non-disclosing exactly like {@link adminOnly}.
   *
   * Incompatible with {@link signIn} for the same reason as {@link adminOnly}. The registry refuses the
   * combination.
   */
  readonly canConnect?: Maybe<UserExternalConnectionAuthRoleRule>;
  /**
   * The connection's ACCESS token may be minted out to the user it belongs to through the external
   * connection token API (`UserExternalConnectionTokenApiService`). Defaults to FALSE.
   *
   * Opt-in, per provider, because a minted token leaves the server and can be used off-platform with
   * every scope the connection was granted. Only the access token and its metadata leave: never the
   * refresh token or the OAuth client secret. The token API applies its own gates too (an app predicate,
   * an OIDC scope and client allowlist); this flag is the app's declaration that the provider may be
   * exported at all.
   */
  readonly tokenExport?: Maybe<boolean>;
  /**
   * What to do when a CONNECT's code exchange grants scopes beyond what the connect requested. Defaults to `block`.
   *
   * Why it exists: some providers issue every scope the user (or an administrator, for the whole organization)
   * ever consented to, whatever the request named. Microsoft Entra does — so an organization-wide consent, or a
   * user's earlier Read + Write consent that a disconnect never revoked, silently turns a "Read" connect into a
   * Read + Write connection. `block` refuses that connect instead of storing the wider grant.
   *
   * Enforced only when the provider knows what it requested: a resolved scope preset, or the OAuth service's
   * `requestedScopesForScopePreset()`. A provider with neither (no presets) is never checked.
   *
   * Connects only. A sign-in with {@link signInConnects} stores whatever its exchange granted.
   *
   * A scope listed in {@link allowedExtraScopes} is never an over-grant.
   */
  readonly onOverGrant?: Maybe<UserExternalConnectionOverGrantPolicy>;
  /**
   * Provider scopes a grant may carry WITHOUT the connect having requested them, and without counting against a
   * token-mint ceiling. Defaults to none.
   *
   * For READ-ONLY scopes an organization grants tenant-wide. Microsoft Entra puts every consented Graph scope in
   * every token from the app, whatever a request names. So once a tenant admin grants one admin-consent-only scope
   * organization-wide (e.g. `ChannelMessage.Read.All`, so msgraph-cli can read Teams channel messages), every connect
   * carries it, and so does every connection's next refresh. Without this list the connect's over-grant check
   * ({@link onOverGrant}) refuses those connects, and the token mint refuses every connection whose grant then
   * reaches past the caller's ceiling (403 `USER_EXTERNAL_CONNECTION_TOKEN_SCOPE_FORBIDDEN_ERROR`).
   *
   * A listed scope:
   * - is never an over-grant: the connect's over-grant check ignores it;
   * - counts as inside every token-mint ceiling for this provider (`providerScopes`), so a read-only login can still
   *   mint a token that carries it.
   *
   * List READ-ONLY scopes only. A tolerated scope widens what every minted token can do, including one minted under
   * a read-only ceiling, so a write scope here would quietly break that ceiling. A provider that can classify scopes
   * (`isReadOnlyScope`; Microsoft can) stops the app at startup when an entry is not read-only. Other providers'
   * lists are trusted as declared.
   *
   * Compared after the provider's `normalizeScopes`, like the requested, granted and ceiling scopes. For Microsoft,
   * a scope outside `KNOWN_MICROSOFT_GRAPH_SCOPES` keeps its casing, so spell it as Entra does.
   *
   * Deploy the list BEFORE the organization grants the scope. If the grant comes first, every connect is refused, and
   * so is every mint once a connection's next refresh carries the scope.
   */
  readonly allowedExtraScopes?: Maybe<readonly UserExternalConnectionCapability[]>;
}

/**
 * The policy applied to a provider the app declared nothing for.
 *
 * Every field is the restrictive option: an unlisted provider behaves exactly as it did before
 * policies existed (shared accounts permitted, connect-only), so adding the registry changes no
 * existing app's behavior. `onOverGrant`'s `block` only bites a provider that declares what it requested
 * (scope presets — Microsoft, new in v14.26).
 */
export const DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY: Omit<Required<UserExternalConnectionProviderPolicy>, 'providerType'> = {
  unique: false,
  signIn: false,
  signInConnects: false,
  onCollision: 'block',
  adminOnly: false,
  canConnect: null,
  tokenExport: false,
  onOverGrant: 'block',
  allowedExtraScopes: []
};

/**
 * Resolves the {@link UserExternalConnectionProviderPolicy} for a provider.
 *
 * An abstract class so it is its own injection token. Optional to provide — a missing registry reads
 * as "every provider takes the default policy".
 */
export abstract class UserExternalConnectionProviderPolicyRegistry {
  abstract readonly policyForProviderType: (providerType: UserExternalConnectionProviderType) => UserExternalConnectionResolvedProviderPolicy;
}

/**
 * A policy with every optional field resolved, so enforcement sites never re-apply defaults.
 */
export interface UserExternalConnectionResolvedProviderPolicy {
  readonly providerType: UserExternalConnectionProviderType;
  readonly unique: boolean;
  readonly signIn: boolean;
  readonly signInConnects: boolean;
  readonly onCollision: UserExternalConnectionCollisionPolicy;
  readonly adminOnly: boolean;
  /**
   * The provider's declared {@link UserExternalConnectionProviderPolicy.canConnect} rule, if any.
   */
  readonly canConnect: Maybe<UserExternalConnectionAuthRoleRule>;
  /**
   * The provider's EFFECTIVE connect rule: its own `canConnect`, else the registry's `adminRule` when it is
   * `adminOnly`, else null (anyone may connect).
   *
   * The connect, data, `create` and token-mint gates read this field (through
   * {@link isUserExternalConnectionConnectAllowedByPolicy}) and never `adminOnly`.
   */
  readonly connectRule: Maybe<UserExternalConnectionAuthRoleRule>;
  readonly tokenExport: boolean;
  readonly onOverGrant: UserExternalConnectionOverGrantPolicy;
  readonly allowedExtraScopes: readonly UserExternalConnectionCapability[];
}

/**
 * Registry-wide configuration for {@link userExternalConnectionProviderPolicyRegistry}.
 */
export interface UserExternalConnectionProviderPolicyRegistryConfig {
  /**
   * Who "admin" means for `adminOnly` providers.
   *
   * Defaults to `defaultUserExternalConnectionAdminRule` (`AUTH_ADMIN_ROLE`). Declare it once in the app's shared
   * component and pass the same constant to `provideDbxFirebaseExternalConnections({ adminRule })`.
   */
  readonly adminRule?: Maybe<UserExternalConnectionAuthRoleRule>;
}

/**
 * Resolves a declared policy against {@link DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY}.
 *
 * @param providerType - The provider being resolved.
 * @param policy - The app's declaration for it, when there is one.
 * @param config - Registry-wide configuration, such as the `adminRule` for `adminOnly` providers.
 * @returns The policy with every field populated.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function resolveUserExternalConnectionProviderPolicy(providerType: UserExternalConnectionProviderType, policy?: Maybe<UserExternalConnectionProviderPolicy>, config?: Maybe<UserExternalConnectionProviderPolicyRegistryConfig>): UserExternalConnectionResolvedProviderPolicy {
  const adminOnly = policy?.adminOnly ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.adminOnly ?? false;
  const canConnect = policy?.canConnect ?? null;
  const connectRule = userExternalConnectionProviderConnectRule({ access: { adminOnly, canConnect }, adminRule: config?.adminRule }) ?? null;

  return {
    providerType,
    // `??` alone is not enough: an explicitly-null field is a legal `Maybe` and must fall back too
    unique: policy?.unique ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.unique ?? false,
    signIn: policy?.signIn ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.signIn ?? false,
    signInConnects: policy?.signInConnects ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.signInConnects ?? false,
    onCollision: policy?.onCollision ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.onCollision ?? 'block',
    adminOnly,
    canConnect,
    connectRule,
    tokenExport: policy?.tokenExport ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.tokenExport ?? false,
    onOverGrant: policy?.onOverGrant ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.onOverGrant ?? 'block',
    allowedExtraScopes: policy?.allowedExtraScopes ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.allowedExtraScopes ?? []
  };
}

/**
 * Creates a {@link UserExternalConnectionProviderPolicyRegistry} from the app's declarations.
 *
 * @param policies - The per-provider policies the app declares. Providers absent from the list take
 *   the default policy.
 * @param config - Registry-wide configuration, such as the `adminRule` for `adminOnly` providers.
 * @returns The registry.
 * @throws {Error} When a policy is restricted (`adminOnly` or `canConnect`) and also `signIn`.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function userExternalConnectionProviderPolicyRegistry(policies?: Maybe<readonly UserExternalConnectionProviderPolicy[]>, config?: Maybe<UserExternalConnectionProviderPolicyRegistryConfig>): UserExternalConnectionProviderPolicyRegistry {
  const declared = policies ?? [];
  const restrictedSignIn = declared.find((x) => (x.adminOnly || x.canConnect != null) && x.signIn);

  if (restrictedSignIn) {
    throw new Error(`UserExternalConnectionProviderPolicy for "${restrictedSignIn.providerType}" is restricted (adminOnly or canConnect) and signIn. A sign-in is unauthenticated, so a provider restricted by the caller's roles cannot be used to sign in.`);
  }

  const map = new Map<UserExternalConnectionProviderType, UserExternalConnectionProviderPolicy>(declared.map((x) => [x.providerType, x]));
  return { policyForProviderType: (providerType) => resolveUserExternalConnectionProviderPolicy(providerType, map.get(providerType), config) };
}

/**
 * Resolves a provider's policy, treating a missing registry as "all defaults".
 *
 * The registry is optional, so every enforcement site would otherwise repeat this fallback.
 *
 * @param registry - The registry, when the app provided one.
 * @param providerType - The provider to resolve.
 * @returns The resolved policy.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function userExternalConnectionPolicyForProviderType(registry: Maybe<UserExternalConnectionProviderPolicyRegistry>, providerType: UserExternalConnectionProviderType): UserExternalConnectionResolvedProviderPolicy {
  return registry ? registry.policyForProviderType(providerType) : resolveUserExternalConnectionProviderPolicy(providerType);
}

// MARK: Connectable
/**
 * Input for {@link isUserExternalConnectionConnectAllowedByPolicy}.
 */
export interface IsUserExternalConnectionConnectAllowedByPolicyInput {
  /**
   * The provider's resolved policy.
   */
  readonly policy: Pick<UserExternalConnectionResolvedProviderPolicy, 'providerType' | 'connectRule'>;
  /**
   * The caller's auth roles. Null/undefined refuses a restricted provider.
   */
  readonly authRoles: Maybe<AuthRoleSet>;
}

/**
 * Whether the caller's roles satisfy the provider policy's effective `connectRule`.
 *
 * The single server-side evaluator: the connect assert, the data filter, the `create` gate and the standard
 * token-mint predicate all call it.
 *
 * @param input - The resolved policy and the caller's roles.
 * @returns Whether the caller may connect the provider, ignoring whether it is mounted.
 */
export function isUserExternalConnectionConnectAllowedByPolicy(input: IsUserExternalConnectionConnectAllowedByPolicyInput): boolean {
  const { policy, authRoles } = input;
  return isUserExternalConnectionConnectAllowed({ providerType: policy.providerType, connectRule: policy.connectRule, authRoles });
}

/**
 * Input for {@link assertUserExternalConnectionProviderConnectable}.
 */
export interface AssertUserExternalConnectionProviderConnectableInput {
  /**
   * The app's mounted OAuth flows.
   */
  readonly oauthRegistry: UserExternalConnectionOAuthProviderRegistry;
  /**
   * The app's provider policies, when it declared any.
   */
  readonly policyRegistry?: Maybe<UserExternalConnectionProviderPolicyRegistry>;
  readonly providerType: UserExternalConnectionProviderType;
  /**
   * The caller's auth roles; pass `authRolesInRequest(request)` (`@dereekb/firebase-server`).
   *
   * Checked against the provider policy's `connectRule`. Null/undefined refuses a restricted provider, unless only the
   * deprecated {@link isAdmin} is passed.
   */
  readonly authRoles?: Maybe<AuthRoleSet>;
  /**
   * Whether the caller is an admin, by the app's own definition.
   *
   * Only read when {@link authRoles} is not passed: an `adminOnly` provider without its own `canConnect` then admits
   * `isAdmin === true`, and a provider with its own `canConnect` is refused (its rule cannot run without roles).
   *
   * @deprecated Pass {@link authRoles} and set the module's `adminRule` instead.
   */
  readonly isAdmin?: Maybe<boolean>;
  /**
   * The scope preset the connect asks for, when it named one (`ReadUserExternalConnectionAuthorizeStateParams.scopePreset`).
   *
   * Asserted to be one of the mounted provider's declared presets. Absent skips the check — the
   * provider's default preset (if any) then applies.
   */
  readonly scopePreset?: Maybe<UserExternalConnectionScopePresetKey>;
}

/**
 * Asserts the caller may begin connecting (or linking) a provider: the app has an OAuth flow mounted
 * for it, and the caller's roles satisfy the provider policy's `connectRule` (its `canConnect`, or the
 * module's `adminRule` when it is `adminOnly`).
 *
 * Meant for the place the connect/link state is minted — every later step of the handoff is bound to
 * that state, so this one check covers the whole flow.
 *
 * A refused caller gets the SAME error as a provider that is not mounted, so the endpoint does not
 * reveal which restricted providers exist. The rule is checked before the scope preset, so a refused
 * caller cannot probe presets either.
 *
 * @param input - The registries, provider and the caller's roles.
 * @returns The provider's resolved policy.
 * @throws {HttpsError} A precondition-conflict error (`USER_EXTERNAL_CONNECTION_PROVIDER_NOT_ALLOWED`) when the provider is not mounted or the caller's roles do not satisfy its connect rule, or a bad-request error when the requested scope preset is not one the provider declares.
 */
export function assertUserExternalConnectionProviderConnectable(input: AssertUserExternalConnectionProviderConnectableInput): UserExternalConnectionResolvedProviderPolicy {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the deprecated isAdmin is still honored when authRoles is absent
  const { oauthRegistry, policyRegistry, providerType, authRoles, isAdmin, scopePreset } = input;
  oauthRegistry.assertHasAuthorizeFlowForProviderType(providerType);

  const policy = userExternalConnectionPolicyForProviderType(policyRegistry, providerType);
  let allowed: boolean;

  if (authRoles == null && isAdmin != null) {
    // deprecated path: behaves as before for adminOnly, fails closed for a provider with its own rule
    allowed = policy.connectRule == null || (policy.canConnect == null && policy.adminOnly && isAdmin === true);
  } else {
    allowed = isUserExternalConnectionConnectAllowedByPolicy({ policy, authRoles });
  }

  if (!allowed) {
    throw userExternalConnectionProviderNotAllowedError(providerType);
  }

  // checked after the rule, so a refused caller probing presets learns nothing about restricted providers
  if (scopePreset != null && oauthRegistry.serviceForProviderType(providerType)?.scopePresetForKey(scopePreset) == null) {
    throw userExternalConnectionScopePresetNotAllowedError(providerType, scopePreset);
  }

  return policy;
}

/**
 * Input for the non-throwing connectable helpers ({@link isUserExternalConnectionProviderConnectableFunction},
 * {@link hasConnectableUserExternalConnectionProvider}, {@link assertHasConnectableUserExternalConnectionProvider}).
 */
export interface UserExternalConnectionProviderConnectableInput {
  /**
   * The app's mounted OAuth flows.
   */
  readonly oauthRegistry: UserExternalConnectionOAuthProviderRegistry;
  /**
   * The app's provider policies, when it declared any.
   */
  readonly policyRegistry?: Maybe<UserExternalConnectionProviderPolicyRegistry>;
  /**
   * The caller's auth roles; pass `authRolesInRequest(request)` (`@dereekb/firebase-server`). Null/undefined refuses
   * restricted providers.
   */
  readonly authRoles: Maybe<AuthRoleSet>;
}

/**
 * Input for {@link isUserExternalConnectionProviderConnectable}.
 */
export interface IsUserExternalConnectionProviderConnectableInput extends UserExternalConnectionProviderConnectableInput {
  readonly providerType: UserExternalConnectionProviderType;
}

/**
 * Whether the caller may connect a provider: it is mounted and the caller's roles satisfy its policy's
 * `connectRule`. The non-throwing twin of {@link assertUserExternalConnectionProviderConnectable}, without the
 * scope preset check.
 *
 * @param input - The registries, provider and the caller's roles.
 * @returns Whether the provider is mounted and the caller may connect it.
 */
export function isUserExternalConnectionProviderConnectable(input: IsUserExternalConnectionProviderConnectableInput): boolean {
  const { oauthRegistry, policyRegistry, providerType, authRoles } = input;
  return oauthRegistry.hasAuthorizeFlowForProviderType(providerType) && isUserExternalConnectionConnectAllowedByPolicy({ policy: userExternalConnectionPolicyForProviderType(policyRegistry, providerType), authRoles });
}

/**
 * Creates the `read:data` provider filter (`isProviderAllowed`): admits a provider only when it is mounted and the
 * caller may connect it, so a refused provider is hidden exactly like an unmounted one.
 *
 * @param input - The registries and the caller's roles.
 * @returns A {@link UserExternalConnectionDataProviderAllowedFunction}.
 */
export function isUserExternalConnectionProviderConnectableFunction(input: UserExternalConnectionProviderConnectableInput): UserExternalConnectionDataProviderAllowedFunction {
  return (providerType) => isUserExternalConnectionProviderConnectable({ ...input, providerType });
}

/**
 * Whether the caller may connect at least one mounted provider.
 *
 * @param input - The registries and the caller's roles.
 * @returns True when any mounted provider is connectable by the caller.
 */
export function hasConnectableUserExternalConnectionProvider(input: UserExternalConnectionProviderConnectableInput): boolean {
  const isConnectable = isUserExternalConnectionProviderConnectableFunction(input);
  return Array.from(input.oauthRegistry.providerTypes).some(isConnectable);
}

/**
 * The `create` gate: asserts the caller may connect at least one mounted provider, so `create` admits exactly the
 * callers the connect gate admits.
 *
 * The error names no provider.
 *
 * @param input - The registries and the caller's roles.
 * @param messageOrError - Optional override for the error message.
 * @throws {HttpsError} A forbidden (403, `FORBIDDEN`) error when no mounted provider is connectable by the caller.
 */
export function assertHasConnectableUserExternalConnectionProvider(input: UserExternalConnectionProviderConnectableInput, messageOrError?: Maybe<ErrorMessageOrPartialServerError>): void {
  if (!hasConnectableUserExternalConnectionProvider(input)) {
    throw forbiddenError(messageOrError ?? 'No external connection provider is available to this user.');
  }
}
