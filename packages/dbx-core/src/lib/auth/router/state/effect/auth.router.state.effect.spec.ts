import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject, type Subscription } from 'rxjs';
import { type Action, Store } from '@ngrx/store';
import { Actions } from '@ngrx/effects';
import { onDbxAppAuth } from '../../../state';
import { DbxAppAuthRouterService } from '../../auth.router.service';
import { DbxAppAuthRouterEffects } from './auth.router.state.effect';

class TestDbxAppAuthRouterService {
  readonly shouldAuthEffectsRedirect$ = new BehaviorSubject<boolean>(true);
  readonly goToReturnUrlOrApp = vi.fn().mockResolvedValue(true);
  readonly goToApp = vi.fn().mockResolvedValue(true);
  readonly goToLogin = vi.fn().mockResolvedValue(true);
}

describe('DbxAppAuthRouterEffects', () => {
  let actions: Subject<Action>;
  let routerService: TestDbxAppAuthRouterService;
  let effects: DbxAppAuthRouterEffects;
  let sub: Subscription;

  beforeEach(() => {
    actions = new Subject<Action>();
    routerService = new TestDbxAppAuthRouterService();

    TestBed.configureTestingModule({
      providers: [DbxAppAuthRouterEffects, { provide: Actions, useValue: new Actions(actions) }, { provide: Store, useValue: {} }, { provide: DbxAppAuthRouterService, useValue: routerService }]
    });

    effects = TestBed.inject(DbxAppAuthRouterEffects);
  });

  afterEach(() => {
    sub?.unsubscribe();
    TestBed.resetTestingModule();
  });

  describe('redirectToOnboardOnLogIn', () => {
    beforeEach(() => {
      sub = effects.redirectToOnboardOnLogIn.subscribe();
    });

    it('should go to the return URL or the app on login', () => {
      actions.next(onDbxAppAuth.DbxAppAuthActions.loggedIn());
      expect(routerService.goToReturnUrlOrApp).toHaveBeenCalledTimes(1);
      expect(routerService.goToApp).not.toHaveBeenCalled();
    });

    it('should not navigate when auth effects should not redirect', () => {
      routerService.shouldAuthEffectsRedirect$.next(false);
      actions.next(onDbxAppAuth.DbxAppAuthActions.loggedIn());
      expect(routerService.goToReturnUrlOrApp).not.toHaveBeenCalled();
    });
  });

  describe('redirectToLoginOnLogout', () => {
    it('should go to the login on logout', () => {
      sub = effects.redirectToLoginOnLogout.subscribe();
      actions.next(onDbxAppAuth.DbxAppAuthActions.loggedOut());
      expect(routerService.goToLogin).toHaveBeenCalledTimes(1);
    });
  });
});
