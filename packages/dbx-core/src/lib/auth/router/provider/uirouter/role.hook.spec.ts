import { first, firstValueFrom, of } from 'rxjs';
import { hasAuthRoleDecisionPipe, type HasAuthRoleStateData } from './role.hook';
import { callbackTest } from '@dereekb/util/test';

describe('hasAuthRoleDecisionPipe()', () => {
  // several letters each, so a role string that gets split into its letters does not match
  const authRoleA = 'role_a';
  const authRoleB = 'role_b';
  const authRoleC = 'role_c';
  const authRoleALetters = ['r', 'o', 'l', 'e', '_', 'a'];

  describe('single role string', () => {
    const singleRoleStateData: HasAuthRoleStateData = {
      authRoles: authRoleA
    };

    it('should return true if roleA is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(singleRoleStateData)));
      expect(x).toBe(true);
    });

    it('should return false if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(singleRoleStateData)));
      expect(x).toBe(false);
    });

    it('should return false if only the letters of roleA are provided.', async () => {
      const x = await firstValueFrom(of(new Set(authRoleALetters)).pipe(hasAuthRoleDecisionPipe(singleRoleStateData)));
      expect(x).toBe(false);
    });
  });

  describe('single all configuration', () => {
    const singleAllStateData: HasAuthRoleStateData = {
      authRoles: [authRoleA]
    };

    it(
      'should return true if roleA is provided.',
      callbackTest((done) => {
        of(new Set([authRoleA]))
          .pipe(hasAuthRoleDecisionPipe(singleAllStateData), first())
          .subscribe((x) => {
            expect(x).toBe(true);
            done();
          });
      })
    );

    it(
      'should return false if roleA is not provided.',
      callbackTest((done) => {
        of(new Set([]))
          .pipe(hasAuthRoleDecisionPipe(singleAllStateData), first())
          .subscribe((x) => {
            expect(x).toBe(false);
            done();
          });
      })
    );
  });

  describe('multi all configuration', () => {
    const multiAllStateData: HasAuthRoleStateData = {
      authRoles: [authRoleA, authRoleB]
    };

    it('should return true if roleA and roleB is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return false if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(false);
    });
  });

  describe('multi any configuration', () => {
    const multiAllStateData: HasAuthRoleStateData = {
      authRoles: [authRoleA, authRoleB],
      authRolesMode: 'any'
    };

    it('should return true if roleA and roleB is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return true if only roleA is provided and not roleB.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return true if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });
  });

  describe('single config with a single role string', () => {
    const singleRoleConfigStateData: HasAuthRoleStateData = {
      authRoles: {
        authRoles: authRoleA
      }
    };

    it('should return true if roleA is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(singleRoleConfigStateData)));
      expect(x).toBe(true);
    });

    it('should return false if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(singleRoleConfigStateData)));
      expect(x).toBe(false);
    });

    it('should return false if only the letters of roleA are provided.', async () => {
      const x = await firstValueFrom(of(new Set(authRoleALetters)).pipe(hasAuthRoleDecisionPipe(singleRoleConfigStateData)));
      expect(x).toBe(false);
    });
  });

  describe('role string with a multi any config', () => {
    const roleAndConfigStateData: HasAuthRoleStateData = {
      authRoles: [
        authRoleA,
        {
          authRoles: [authRoleB, authRoleC],
          authRolesMode: 'any'
        }
      ]
    };

    it('should return true if roleA and one of the config roles is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleC])).pipe(hasAuthRoleDecisionPipe(roleAndConfigStateData)));
      expect(x).toBe(true);
    });

    it('should return false if only roleA is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(roleAndConfigStateData)));
      expect(x).toBe(false);
    });

    it('should return false if only the config roles are provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB, authRoleC])).pipe(hasAuthRoleDecisionPipe(roleAndConfigStateData)));
      expect(x).toBe(false);
    });
  });

  describe('single config with multi all configuration', () => {
    const multiAllStateData: HasAuthRoleStateData = {
      authRoles: {
        authRoles: [authRoleA, authRoleB],
        authRolesMode: 'all'
      }
    };

    it('should return true if roleA and roleB is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return false if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(false);
    });
  });

  describe('single config with multi any configuration', () => {
    const multiAllStateData: HasAuthRoleStateData = {
      authRoles: {
        authRoles: [authRoleA, authRoleB],
        authRolesMode: 'any'
      }
    };

    it('should return true if roleA and roleB is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return true if only roleA is provided and not roleB.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return true if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });
  });

  describe('multi configs with multi any and all configuration with any', () => {
    const multiAllStateData: HasAuthRoleStateData = {
      authRoles: [
        {
          authRoles: [authRoleA, authRoleB],
          authRolesMode: 'all'
        },
        {
          authRoles: [authRoleA, authRoleB],
          authRolesMode: 'any'
        }
      ],
      authRolesMode: 'any'
    };

    it('should return true if roleA and roleB is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return true if only roleA is provided and not roleB.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return true if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });
  });

  describe('multi configs with multi any and all configuration with all', () => {
    const multiAllStateData: HasAuthRoleStateData = {
      authRoles: [
        {
          authRoles: [authRoleA, authRoleB],
          authRolesMode: 'all'
        },
        {
          authRoles: [authRoleA, authRoleB],
          authRolesMode: 'any'
        }
      ],
      authRolesMode: 'all'
    };

    it('should return true if roleA and roleB is provided.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA, authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(true);
    });

    it('should return false if only roleA is provided and not roleB.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleA])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(false);
    });

    it('should return false if only roleB is provided and not roleA.', async () => {
      const x = await firstValueFrom(of(new Set([authRoleB])).pipe(hasAuthRoleDecisionPipe(multiAllStateData), first()));
      expect(x).toBe(false);
    });
  });
});
