import { type UserExternalConnectionAuthRoleRule } from '@dereekb/firebase';
import { type FirebaseServerAuthService } from '@dereekb/firebase-server';
import { isUserExternalConnectionConnectAllowedByPolicy } from '../userexternalconnection.policy';
import { type UserExternalConnectionTokenPredicate } from './userexternalconnection.token.config';

/**
 * Config for {@link userExternalConnectionTokenAuthRolePredicate}.
 */
export interface UserExternalConnectionTokenAuthRolePredicateConfig {
  /**
   * The app's auth service.
   *
   * The predicate reads the caller's LIVE roles (`userContext(uid).loadRoles()`): the mint's OIDC access token carries
   * no account claims.
   */
  readonly authService: Pick<FirebaseServerAuthService, 'userContext'>;
  /**
   * Who may mint at all, for every provider (the demo and HelloSubs pass their admin rule).
   *
   * Required. Pass `() => true` only to let every connected user borrow their own token.
   */
  readonly canMint: UserExternalConnectionAuthRoleRule;
}

/**
 * Creates the standard `USER_EXTERNAL_CONNECTION_TOKEN_PREDICATE`: the caller's live roles must satisfy `canMint` AND
 * the provider policy's `connectRule` (its `canConnect`, or the module's `adminRule` when it is `adminOnly`).
 *
 * The roles are loaded once per mint, so a demoted user stops minting at once, including from a restricted connection
 * they kept.
 *
 * The connect rule comes from the module's {@link UserExternalConnectionProviderPolicyRegistry}, so the token module's
 * dependency module must export the same registry the connect gates use (`appUserExternalConnectionModuleMetadata()`
 * does).
 *
 * @param config - The auth service and the mint rule.
 * @returns The token predicate.
 *
 * @example
 * ```ts
 * {
 *   provide: USER_EXTERNAL_CONNECTION_TOKEN_PREDICATE,
 *   useFactory: (authService: AppAuthService) => userExternalConnectionTokenAuthRolePredicate({ authService, canMint: appUserExternalConnectionAdminRule }),
 *   inject: [AppAuthService]
 * }
 * ```
 */
export function userExternalConnectionTokenAuthRolePredicate(config: UserExternalConnectionTokenAuthRolePredicateConfig): UserExternalConnectionTokenPredicate {
  const { authService, canMint } = config;

  return async ({ auth, providerType, policy }) => {
    const authRoles = await authService.userContext(auth.uid).loadRoles();
    return canMint({ providerType, authRoles }) && isUserExternalConnectionConnectAllowedByPolicy({ policy, authRoles });
  };
}
