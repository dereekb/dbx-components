import { describe, expect, it, vi } from 'vitest';
import { userExternalConnectionAuthRoleRule } from '@dereekb/firebase';
import { type FirebaseServerAuthData, type FirebaseServerAuthService } from '@dereekb/firebase-server';
import { type AuthRole } from '@dereekb/util';
import { userExternalConnectionProviderPolicyRegistry } from '../userexternalconnection.policy';
import { userExternalConnectionTokenAuthRolePredicate } from './userexternalconnection.token.predicate';

describe('userExternalConnectionTokenAuthRolePredicate()', () => {
  const APP_ADMIN = 'app_admin';
  const OTHER_ROLE = 'other_role';
  const ADMIN_ONLY = 'zoho_admin';
  const OPEN = 'trello_bot';
  const OWN_RULE = 'own_rule';
  const UID = 'caller-uid';
  const auth = { uid: UID } as FirebaseServerAuthData;

  const adminRule = userExternalConnectionAuthRoleRule({ roles: APP_ADMIN });
  const policyRegistry = userExternalConnectionProviderPolicyRegistry(
    [
      { providerType: ADMIN_ONLY, adminOnly: true, tokenExport: true },
      { providerType: OPEN, tokenExport: true },
      { providerType: OWN_RULE, tokenExport: true, canConnect: userExternalConnectionAuthRoleRule({ roles: OTHER_ROLE }) }
    ],
    { adminRule }
  );

  function makeAuthService(roles: AuthRole[]) {
    const loadRoles = vi.fn(async () => new Set(roles));
    const userContext = vi.fn(() => ({ loadRoles }));
    const authService = { userContext } as unknown as Pick<FirebaseServerAuthService, 'userContext'>;
    return { authService, userContext, loadRoles };
  }

  async function mint(roles: AuthRole[], providerType: string, canMint = adminRule) {
    const { authService } = makeAuthService(roles);
    const predicate = userExternalConnectionTokenAuthRolePredicate({ authService, canMint });
    return predicate({ auth, providerType, policy: policyRegistry.policyForProviderType(providerType) });
  }

  it('should let an app admin who is not a sys admin mint an adminOnly provider', async () => {
    expect(await mint([APP_ADMIN], ADMIN_ONLY)).toBe(true);
  });

  it('should refuse a non-admin', async () => {
    expect(await mint(['user'], ADMIN_ONLY)).toBe(false);
  });

  it('should refuse by canMint on a provider that is open to connect', async () => {
    expect(await mint(['user'], OPEN)).toBe(false);
    expect(await mint([APP_ADMIN], OPEN)).toBe(true);
  });

  it('should refuse by the provider canConnect even when canMint passes', async () => {
    // a demoted user who kept a restricted connection
    expect(await mint([APP_ADMIN], OWN_RULE)).toBe(false);
    expect(await mint([APP_ADMIN, OTHER_ROLE], OWN_RULE)).toBe(true);
  });

  it('should load the caller roles once, by uid', async () => {
    const { authService, userContext, loadRoles } = makeAuthService([APP_ADMIN]);
    const predicate = userExternalConnectionTokenAuthRolePredicate({ authService, canMint: adminRule });
    await predicate({ auth, providerType: ADMIN_ONLY, policy: policyRegistry.policyForProviderType(ADMIN_ONLY) });

    expect(userContext).toHaveBeenCalledTimes(1);
    expect(userContext).toHaveBeenCalledWith(UID);
    expect(loadRoles).toHaveBeenCalledTimes(1);
  });
});
