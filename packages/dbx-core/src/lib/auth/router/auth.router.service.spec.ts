import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, NEVER, Subject, of, type Observable } from 'rxjs';
import { type AuthRoleSet, MemoryStorageInstance } from '@dereekb/util';
import { type AuthUserIdentifier, type AuthUserState } from '../auth.user';
import { DbxAuthService } from '../service/auth.service';
import { DbxRouterService } from '../../router/router/service/router.service';
import { type DbxRouterTransitionEvent, DbxRouterTransitionEventType } from '../../router/router/transition/transition';
import { DbxAppAuthRoutes } from './auth.router';
import { DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN } from './auth.router.return.url';
import { DbxAppAuthReturnUrlService } from './auth.router.return.url.service';
import { DbxAppAuthRouterService } from './auth.router.service';

class TestDbxAuthService implements DbxAuthService {
  readonly _authUserState = new BehaviorSubject<AuthUserState>('none');
  readonly _onLogOut = new Subject<void>();

  readonly isLoggedIn$ = of(true);
  readonly isOnboarded$ = of(true);
  readonly onLogIn$: Observable<void> = NEVER;
  readonly onLogOut$: Observable<void> = this._onLogOut.asObservable();
  readonly authUserState$ = this._authUserState.asObservable();
  readonly authRoles$ = of<AuthRoleSet>(new Set());
  readonly userIdentifier$: Observable<AuthUserIdentifier> = of('uid');

  async logOut(): Promise<void> {
    this._onLogOut.next();
  }
}

class TestDbxRouterService {
  readonly _params = new BehaviorSubject<Record<string, unknown>>({});
  readonly params$ = this._params.asObservable();
  readonly _transitions = new Subject<DbxRouterTransitionEvent>();
  readonly transitions$ = this._transitions.asObservable();
  readonly go = vi.fn().mockResolvedValue(true);
  readonly isActive = vi.fn().mockReturnValue(false);

  settle(): void {
    this._transitions.next({ type: DbxRouterTransitionEventType.SUCCESS });
  }
}

const APP_REF = { ref: 'app' };

describe('DbxAppAuthRouterService', () => {
  let auth: TestDbxAuthService;
  let router: TestDbxRouterService;
  let returnUrlService: DbxAppAuthReturnUrlService;
  let service: DbxAppAuthRouterService;

  beforeEach(() => {
    auth = new TestDbxAuthService();
    router = new TestDbxRouterService();

    TestBed.configureTestingModule({
      providers: [
        { provide: DbxAuthService, useValue: auth },
        { provide: DbxRouterService, useValue: router },
        { provide: DbxAppAuthRoutes, useValue: { loginRef: { ref: 'auth.login' }, appRef: APP_REF } },
        { provide: DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, useValue: { storage: new MemoryStorageInstance() } }
      ]
    });

    returnUrlService = TestBed.inject(DbxAppAuthReturnUrlService);
    service = TestBed.inject(DbxAppAuthRouterService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe('goToReturnUrlOrApp()', () => {
    it('should prefer the param over the stored value', async () => {
      returnUrlService.set('/stored');
      router._params.next({ target: '/from/param' });

      await service.goToReturnUrlOrApp();

      expect(router.go).toHaveBeenCalledWith({ ref: '/from/param' }, { replace: true });
      expect(returnUrlService.get()).toBeUndefined();
    });

    it('should use the stored value when there is no param, and consume it', async () => {
      returnUrlService.set('/stored?x=1');

      await service.goToReturnUrlOrApp();

      expect(router.go).toHaveBeenCalledWith({ ref: '/stored?x=1' }, { replace: true });
      expect(returnUrlService.get()).toBeUndefined();
    });

    it('should go to the app when there is no return URL', async () => {
      await service.goToReturnUrlOrApp();
      expect(router.go).toHaveBeenCalledWith(APP_REF, undefined);
    });

    it('should ignore an unsafe param', async () => {
      router._params.next({ target: '//evil.com' });

      await service.goToReturnUrlOrApp();

      expect(router.go).toHaveBeenCalledWith(APP_REF, undefined);
    });

    it('should fall back to the stored value when the param is unsafe', async () => {
      returnUrlService.set('/stored');
      router._params.next({ target: 'https://evil.com' });

      await service.goToReturnUrlOrApp();

      expect(router.go).toHaveBeenCalledWith({ ref: '/stored' }, { replace: true });
    });
  });

  describe('logout', () => {
    it('should clear the stored value', () => {
      returnUrlService.set('/stored');
      auth._onLogOut.next();
      expect(returnUrlService.get()).toBeUndefined();
    });
  });

  describe('settle reaction', () => {
    it('should resume the stored value when the user first settles as user after none', () => {
      router.settle(); // as none
      returnUrlService.set('/stored');
      auth._authUserState.next('user');
      router.settle();

      expect(router.go).toHaveBeenCalledWith({ ref: '/stored' }, { replace: true });
      expect(returnUrlService.get()).toBeUndefined();
    });

    it('should do nothing on a second settle as user', () => {
      auth._authUserState.next('user');
      router.settle();
      returnUrlService.set('/stored');
      router.settle();

      expect(router.go).not.toHaveBeenCalled();
      expect(returnUrlService.get()).toBe('/stored');
    });

    it('should resume on the first settle at boot when the user is already signed in', () => {
      returnUrlService.set('/stored');
      auth._authUserState.next('user');
      router.settle();

      expect(router.go).toHaveBeenCalledWith({ ref: '/stored' }, { replace: true });
    });

    it('should keep the value when the user settles as new', () => {
      returnUrlService.set('/stored');
      auth._authUserState.next('new');
      router.settle();

      expect(router.go).not.toHaveBeenCalled();
      expect(returnUrlService.get()).toBe('/stored');
    });

    it('should resume after onboarding, once the user settles as user after new', () => {
      returnUrlService.set('/stored');
      auth._authUserState.next('new');
      router.settle();
      auth._authUserState.next('user');
      router.settle();

      expect(router.go).toHaveBeenCalledWith({ ref: '/stored' }, { replace: true });
    });

    it('should skip and keep the value while auth router effects are disabled', () => {
      service.isAuthRouterEffectsEnabled = false;
      returnUrlService.set('/stored');
      auth._authUserState.next('user');
      router.settle();

      expect(router.go).not.toHaveBeenCalled();
      expect(returnUrlService.get()).toBe('/stored');
    });

    it('should skip and keep the value while the current route is ignored', () => {
      service.addIgnoredRoute('/oauth');
      router.isActive.mockReturnValue(true);
      returnUrlService.set('/stored');
      auth._authUserState.next('user');
      router.settle();

      expect(router.go).not.toHaveBeenCalled();
      expect(returnUrlService.get()).toBe('/stored');
    });

    it('should ignore START events', () => {
      returnUrlService.set('/stored');
      auth._authUserState.next('user');
      router._transitions.next({ type: DbxRouterTransitionEventType.START });

      expect(router.go).not.toHaveBeenCalled();
    });
  });
});
