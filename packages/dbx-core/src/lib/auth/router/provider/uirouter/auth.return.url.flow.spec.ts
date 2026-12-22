import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { APP_BASE_HREF } from '@angular/common';
import { provideUIRouter, type Ng2StateDeclaration } from '@uirouter/angular';
import { type UIRouter as UIRouterType, UIRouter } from '@uirouter/core';
import { BehaviorSubject, Subject, filter, map, type Observable } from 'rxjs';
import { type AuthRole, type AuthRoleSet, type Maybe, MemoryStorageInstance } from '@dereekb/util';
import { type AuthUserIdentifier, type AuthUserState } from '../../../auth.user';
import { DbxAuthService } from '../../../service/auth.service';
import { provideDbxUIRouterService } from '../../../../router/router/provider/uirouter/uirouter.router.service.providers';
import { provideDbxAppAuthRouter } from '../../auth.router.providers';
import { type DbxAppAuthReturnUrlConfig } from '../../auth.router.return.url';
import { DbxAppAuthReturnUrlService } from '../../auth.router.return.url.service';
import { DbxAppAuthRouterService } from '../../auth.router.service';
import { redirectBasedOnAuthUserState } from './redirect';
import { enableHasAuthStateHook } from './state.hook';
import { enableHasAuthRoleHook } from './role.hook';

/**
 * Controllable DbxAuthService. The auth user state stays silent until a value is set, like a slow boot.
 */
class TestDbxAuthService implements DbxAuthService {
  readonly _authUserState = new BehaviorSubject<Maybe<AuthUserState>>(undefined);
  readonly _onLogIn = new Subject<void>();
  readonly _onLogOut = new Subject<void>();

  readonly authUserState$: Observable<AuthUserState> = this._authUserState.pipe(filter((x): x is AuthUserState => x != null));
  readonly isLoggedIn$ = this.authUserState$.pipe(map((x) => x !== 'none'));
  readonly isOnboarded$ = this.authUserState$.pipe(map((x) => x === 'user'));
  readonly authRoles$: Observable<AuthRoleSet> = this.authUserState$.pipe(map((x) => new Set<AuthRole>(x === 'user' ? ['user'] : [])));
  readonly onLogIn$ = this._onLogIn.asObservable();
  readonly onLogOut$ = this._onLogOut.asObservable();
  readonly userIdentifier$: Observable<AuthUserIdentifier> = this.authUserState$.pipe(map(() => 'uid'));

  async logOut(): Promise<void> {
    this._authUserState.next('none');
    this._onLogOut.next();
  }
}

const LAZY_STATE_DATA = { authStates: 'user' };

const STATES: Ng2StateDeclaration[] = [
  { name: 'login', url: '/login?target', redirectTo: 'auth.login' },
  { name: 'auth', url: '/auth?target', data: { authStates: 'none', redirectTo: redirectBasedOnAuthUserState({ new: { ref: 'onboard' }, user: { ref: 'app' } }) } },
  { name: 'auth.login', url: '/login' },
  { name: 'onboard', url: '/onboard?target', data: { authStates: 'new', redirectTo: redirectBasedOnAuthUserState({ user: { ref: 'app' } }) } },
  { name: 'app', url: '/app', redirectTo: 'app.home', data: { authStates: 'user', redirectTo: redirectBasedOnAuthUserState({ new: { ref: 'onboard' } }) } },
  { name: 'app.home', url: '/home' },
  { name: 'app.item', url: '/item/:id?tab' },
  { name: 'admin', url: '/admin', data: { authRoles: ['admin'], redirectTo: { ref: 'app' } } },
  { name: 'member', url: '/member', data: { authRoles: ['user'], redirectTo: { ref: 'app' } } },
  {
    name: 'lazy.**',
    url: '/lazy',
    data: LAZY_STATE_DATA,
    lazyLoad: () =>
      Promise.resolve({
        states: [
          { name: 'lazy', url: '/lazy', data: LAZY_STATE_DATA },
          { name: 'lazy.thing', url: '/thing/:id?x' }
        ]
      })
  }
];

interface FlowTestContext {
  readonly auth: TestDbxAuthService;
  readonly uiRouter: UIRouterType;
  readonly returnUrlService: DbxAppAuthReturnUrlService;
  readonly authRouterService: DbxAppAuthRouterService;
}

function setup(returnUrl?: DbxAppAuthReturnUrlConfig | false): FlowTestContext {
  // start every test from a URL that matches no state, so the initial sync does not transition
  window.history.replaceState(null, '', '/');

  const auth = new TestDbxAuthService();

  TestBed.configureTestingModule({
    providers: [
      { provide: APP_BASE_HREF, useValue: '/' },
      { provide: DbxAuthService, useValue: auth },
      provideUIRouter({
        states: STATES,
        config: (router) => {
          const options = { defaultRedirectTarget: 'login', timeoutTime: 50 };
          enableHasAuthStateHook(router.transitionService, { options });
          enableHasAuthRoleHook(router.transitionService, { options });
        }
      }),
      provideDbxUIRouterService(),
      provideDbxAppAuthRouter({
        dbxAppAuthRoutes: { loginRef: { ref: 'auth.login' }, appRef: { ref: 'app' } },
        returnUrl: returnUrl === false ? false : { storage: new MemoryStorageInstance(), ...returnUrl }
      })
    ]
  });

  // the auth router service must exist before the first transition, like DbxAppAuthRouterEffects makes it at app init
  const authRouterService = TestBed.inject(DbxAppAuthRouterService);
  const uiRouter = TestBed.inject(UIRouter);
  const returnUrlService = TestBed.inject(DbxAppAuthReturnUrlService);

  return { auth, uiRouter, returnUrlService, authRouterService };
}

async function expectState(uiRouter: UIRouterType, name: string): Promise<void> {
  await vi.waitFor(() => expect(uiRouter.globals.current.name).toBe(name), { timeout: 2000 });
  // let any pending transition (such as a settle resume) start before the caller moves on
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(uiRouter.globals.current.name).toBe(name);
}

const ITEM_URL = '/app/item/42?tab=x#top';

describe('post-login return URL flow', () => {
  afterEach(() => {
    TestBed.inject(UIRouter).dispose();
    TestBed.resetTestingModule();
    window.history.replaceState(null, '', '/');
  });

  it('(a) should return a logged-out user to the deep link after login', async () => {
    const { auth, uiRouter, returnUrlService, authRouterService } = setup();
    auth._authUserState.next('none');

    uiRouter.urlService.url(ITEM_URL);
    await expectState(uiRouter, 'auth.login');

    expect(uiRouter.globals.params['target']).toBe(ITEM_URL);
    expect(uiRouter.urlService.url()).toBe(`/auth/login?target=${encodeURIComponent(ITEM_URL)}`);
    expect(returnUrlService.get()).toBe(ITEM_URL);

    auth._authUserState.next('user');
    await authRouterService.goToReturnUrlOrApp();
    await expectState(uiRouter, 'app.item');

    expect(uiRouter.globals.params['id']).toBe('42');
    expect(uiRouter.globals.params['tab']).toBe('x');
    expect(uiRouter.urlService.url()).toBe(ITEM_URL);
    expect(returnUrlService.get()).toBeUndefined();
  });

  it('(b) should return a new user to the deep link after onboarding', async () => {
    const { auth, uiRouter, returnUrlService, authRouterService } = setup();
    auth._authUserState.next('none');

    uiRouter.urlService.url(ITEM_URL);
    await expectState(uiRouter, 'auth.login');

    // sign-up: the login effect sends the new user to the return URL, which the app gate turns away to onboarding
    auth._authUserState.next('new');
    await authRouterService.goToReturnUrlOrApp();
    await expectState(uiRouter, 'onboard');

    expect(uiRouter.globals.params['target']).toBe(ITEM_URL);
    expect(returnUrlService.get()).toBe(ITEM_URL);

    // onboarding completes
    auth._authUserState.next('user');
    await authRouterService.goToReturnUrlOrApp();
    await expectState(uiRouter, 'app.item');

    expect(uiRouter.globals.params['id']).toBe('42');
    expect(returnUrlService.get()).toBeUndefined();
  });

  it('(c) should resume the target of a signed-in user turned away from the login page', async () => {
    const { auth, uiRouter, returnUrlService } = setup();
    auth._authUserState.next('user');

    uiRouter.urlService.url(`/login?target=${encodeURIComponent('/app/item/7')}`);
    await expectState(uiRouter, 'app.item');

    expect(uiRouter.globals.params['id']).toBe('7');
    expect(returnUrlService.get()).toBeUndefined();
  });

  it('(d) should capture and resume the full URL of a lazy deep link', async () => {
    const { auth, uiRouter, returnUrlService, authRouterService } = setup();
    auth._authUserState.next('none');

    uiRouter.urlService.url('/lazy/thing/9?x=1');
    await expectState(uiRouter, 'auth.login');

    expect(returnUrlService.get()).toBe('/lazy/thing/9?x=1');

    auth._authUserState.next('user');
    await authRouterService.goToReturnUrlOrApp();
    await expectState(uiRouter, 'lazy.thing');

    expect(uiRouter.globals.params['id']).toBe('9');
    expect(uiRouter.globals.params['x']).toBe('1');
  });

  it('(e) should capture the deep link when the auth state times out, and resume once the user settles', async () => {
    const { auth, uiRouter, returnUrlService } = setup();

    uiRouter.urlService.url(ITEM_URL);
    await vi.waitFor(() => expect(returnUrlService.get()).toBe(ITEM_URL), { timeout: 2000 });

    // the auth state finally arrives as an already signed-in user
    auth._authUserState.next('user');
    await expectState(uiRouter, 'app.item');

    expect(uiRouter.globals.params['id']).toBe('42');
    expect(returnUrlService.get()).toBeUndefined();
  });

  it('(f) should ignore a malicious target', async () => {
    const { auth, uiRouter, returnUrlService, authRouterService } = setup();
    auth._authUserState.next('none');

    uiRouter.urlService.url(`/login?target=${encodeURIComponent('//evil.com')}`);
    await expectState(uiRouter, 'auth.login');
    expect(returnUrlService.get()).toBeUndefined();

    auth._authUserState.next('user');
    await authRouterService.goToReturnUrlOrApp();
    await expectState(uiRouter, 'app.home');
  });

  it('(g) should not capture when a signed-in user is refused by role', async () => {
    const { auth, uiRouter, returnUrlService } = setup();
    auth._authUserState.next('user');

    uiRouter.urlService.url('/admin');
    await expectState(uiRouter, 'app.home');

    expect(returnUrlService.get()).toBeUndefined();
  });

  it('(h) should clear the stored URL on logout', async () => {
    const { auth, uiRouter, returnUrlService } = setup();
    auth._authUserState.next('none');

    uiRouter.urlService.url(ITEM_URL);
    await expectState(uiRouter, 'auth.login');
    expect(returnUrlService.get()).toBe(ITEM_URL);

    await auth.logOut();
    expect(returnUrlService.get()).toBeUndefined();
  });

  it('(i) should do nothing when the return URL is turned off', async () => {
    const { auth, uiRouter, returnUrlService, authRouterService } = setup(false);
    auth._authUserState.next('none');

    uiRouter.urlService.url(ITEM_URL);
    await expectState(uiRouter, 'auth.login');

    expect(uiRouter.globals.params['target']).toBeFalsy();
    expect(returnUrlService.get()).toBeUndefined();

    auth._authUserState.next('user');
    await authRouterService.goToReturnUrlOrApp();
    await expectState(uiRouter, 'app.home');
  });

  it('(j) should let a signed-in user into a state that requires a role they have', async () => {
    const { auth, uiRouter } = setup();
    auth._authUserState.next('user');

    uiRouter.urlService.url('/member');
    await expectState(uiRouter, 'member');
  });
});
