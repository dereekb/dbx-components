import { AUTH_ADMIN_ROLE, type AuthRole, type AuthRoleSet, type IterableOrValue, type Maybe, type SetIncludesMode, iterableToSet, setIncludes } from '@dereekb/util';
import { type UserExternalConnectionProviderType } from './userexternalconnection.id';

// MARK: Auth Role Rule
/**
 * Input to a {@link UserExternalConnectionAuthRoleRule}.
 */
export interface UserExternalConnectionAuthRoleRuleInput {
  /**
   * The provider the caller wants to connect (or link, or mint a token for).
   */
  readonly providerType: UserExternalConnectionProviderType;
  /**
   * The caller's auth roles.
   */
  readonly authRoles: AuthRoleSet;
}

/**
 * Decides who may connect (or link) an external connection provider, from the caller's auth roles.
 *
 * The rule is synchronous and a pure function of the roles, so one rule is safe to share between the server and the
 * browser: declare it once in the app's shared `-firebase` component and pass the same constant to the server module
 * (`appUserExternalConnectionModuleMetadata({ adminRule })` / a policy's `canConnect`) and to the web app
 * (`provideDbxFirebaseExternalConnections({ adminRule })` / an entry's `canConnect`).
 *
 * The server's callables read the roles from the caller's ID token claims, the token mint reads the caller's live roles,
 * and the web app reads them from `DbxFirebaseAuthService.authRoles$`. A rule that needs more than roles belongs in the
 * app's claims service, as a role.
 */
export type UserExternalConnectionAuthRoleRule = (input: UserExternalConnectionAuthRoleRuleInput) => boolean;

/**
 * Config for {@link userExternalConnectionAuthRoleRule}.
 */
export interface UserExternalConnectionAuthRoleRuleConfig {
  /**
   * The roles the rule checks for. A single string is one role. Must not be empty.
   */
  readonly roles: IterableOrValue<AuthRole>;
  /**
   * Whether the caller must hold `any` of the roles or `all` of them.
   *
   * Defaults to `any`.
   */
  readonly mode?: Maybe<SetIncludesMode>;
}

/**
 * Creates a {@link UserExternalConnectionAuthRoleRule} that admits callers holding any (or, with `mode: 'all'`, every)
 * one of the configured roles.
 *
 * @param config - The roles to check for and the match mode.
 * @returns A rule that admits callers holding the configured roles.
 * @throws {Error} When `roles` is empty; an `all` match of nothing would admit everyone.
 *
 * @example
 * ```ts
 * export const appUserExternalConnectionAdminRule = userExternalConnectionAuthRoleRule({ roles: APP_ADMIN_ROLE });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function userExternalConnectionAuthRoleRule(config: UserExternalConnectionAuthRoleRuleConfig): UserExternalConnectionAuthRoleRule {
  const { roles, mode: inputMode } = config;
  const roleSet = iterableToSet(roles);
  const mode = inputMode ?? 'any';

  if (roleSet.size === 0) {
    throw new Error('userExternalConnectionAuthRoleRule() requires at least one role.');
  }

  return ({ authRoles }) => setIncludes(authRoles, roleSet, mode);
}

/**
 * The default `adminRule` on both the server (`appUserExternalConnectionModuleMetadata()`) and the web app
 * (`provideDbxFirebaseExternalConnections()`): admits callers holding {@link AUTH_ADMIN_ROLE}.
 *
 * An app whose admin is not `AUTH_ADMIN_ROLE` sets its own `adminRule` on both sides.
 */
export const defaultUserExternalConnectionAdminRule: UserExternalConnectionAuthRoleRule = userExternalConnectionAuthRoleRule({ roles: AUTH_ADMIN_ROLE });

// MARK: Provider Access
/**
 * Who may connect (or link) a provider. Shared by the server's provider policy and the web app's provider entry, so the
 * fields read the same on both sides.
 */
export interface UserExternalConnectionProviderAccess {
  /**
   * Whether the provider is gated by the app's `adminRule` (default {@link defaultUserExternalConnectionAdminRule}).
   *
   * Ignored for the decision when {@link canConnect} is set.
   */
  readonly adminOnly?: Maybe<boolean>;
  /**
   * Who may connect (or link) the provider, by the caller's auth roles. Wins over {@link adminOnly}.
   */
  readonly canConnect?: Maybe<UserExternalConnectionAuthRoleRule>;
}

/**
 * Input to {@link userExternalConnectionProviderConnectRule}.
 */
export interface UserExternalConnectionProviderConnectRuleInput {
  /**
   * The provider's declared access.
   */
  readonly access: UserExternalConnectionProviderAccess;
  /**
   * The app's admin rule, used for `adminOnly` providers.
   *
   * Defaults to {@link defaultUserExternalConnectionAdminRule}.
   */
  readonly adminRule?: Maybe<UserExternalConnectionAuthRoleRule>;
}

/**
 * Resolves the effective connect rule of a provider: its own `canConnect`, else the app's `adminRule` when it is
 * `adminOnly`, else undefined (anyone may connect).
 *
 * @param input - The provider's access and the app's admin rule.
 * @returns The effective rule, or undefined when anyone may connect.
 */
export function userExternalConnectionProviderConnectRule(input: UserExternalConnectionProviderConnectRuleInput): Maybe<UserExternalConnectionAuthRoleRule> {
  const { access, adminRule } = input;
  let rule: Maybe<UserExternalConnectionAuthRoleRule>;

  if (access.canConnect != null) {
    rule = access.canConnect;
  } else if (access.adminOnly) {
    rule = adminRule ?? defaultUserExternalConnectionAdminRule;
  }

  return rule;
}

/**
 * Input to {@link isUserExternalConnectionConnectAllowed}.
 */
export interface IsUserExternalConnectionConnectAllowedInput {
  /**
   * The provider being checked.
   */
  readonly providerType: UserExternalConnectionProviderType;
  /**
   * The provider's effective connect rule (see {@link userExternalConnectionProviderConnectRule}). Null/undefined means
   * anyone may connect.
   */
  readonly connectRule: Maybe<UserExternalConnectionAuthRoleRule>;
  /**
   * The caller's auth roles. Null/undefined means unknown (e.g. still loading), which refuses a restricted provider.
   */
  readonly authRoles: Maybe<AuthRoleSet>;
}

/**
 * Whether the caller may connect a provider: true when the provider has no rule, otherwise the rule's answer for the
 * caller's roles. Unknown roles refuse a restricted provider.
 *
 * @param input - The provider, its effective rule and the caller's roles.
 * @returns Whether the caller may connect the provider.
 */
export function isUserExternalConnectionConnectAllowed(input: IsUserExternalConnectionConnectAllowedInput): boolean {
  const { providerType, connectRule, authRoles } = input;
  return connectRule == null || (authRoles != null && connectRule({ providerType, authRoles }));
}
