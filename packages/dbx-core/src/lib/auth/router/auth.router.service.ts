import { BehaviorSubject, combineLatest, concatMap, distinctUntilChanged, filter, first, firstValueFrom, map, type Observable, startWith } from 'rxjs';
import { Service, type OnDestroy, inject } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { SubscriptionObject } from '@dereekb/rxjs';
import { goWithRouter } from '../../router/router/service/router.go';
import { DbxRouterService } from '../../router/router/service/router.service';
import { DbxRouterTransitionEventType } from '../../router/router/transition/transition';
import { type SegueRefOrSegueRefRouterLink } from '../../router/segue';
import { type AuthUserState } from '../auth.user';
import { DbxAuthService } from '../service/auth.service';
import { DbxAppAuthRoutes } from './auth.router';
import { DbxAppAuthReturnUrlService } from './auth.router.return.url.service';

/**
 * Angular service that provides programmatic navigation to key authentication-related routes.
 *
 * This service wraps {@link DbxRouterService} and {@link DbxAppAuthRoutes} to offer
 * convenient methods for navigating to login, logout, onboarding, and main app routes.
 * It also manages an `isAuthRouterEffectsEnabled` flag that controls whether
 * {@link DbxAppAuthRouterEffects} should perform automatic navigation on auth events.
 *
 * Routes can be added to the ignored set via {@link addIgnoredRoute} to prevent
 * auth effects from redirecting away from those routes (e.g., OAuth interaction pages).
 *
 * It also resumes the post-login return URL (see {@link DbxAppAuthReturnUrlService}):
 * - {@link goToReturnUrlOrApp} sends the user to the return URL, or to the app when there is none. The login effect and onboarding completion call it.
 * - The first time the router settles with the user fully signed in (`'user'`) after they were not (or at boot), a stored return URL is resumed. This covers sign-ins
 *   that never fire the login effect, such as an OAuth redirect round-trip or a slow boot. It is skipped, and the stored URL kept, while auth router effects are disabled
 *   or the current route is ignored.
 * - Every sign-out clears the stored return URL.
 *
 * @example
 * ```ts
 * @Component({ ... })
 * export class LogoutButtonComponent {
 *   private readonly authRouterService = inject(DbxAppAuthRouterService);
 *
 *   async onLogout() {
 *     await this.authRouterService.goToLoggedOut();
 *   }
 * }
 * ```
 *
 * @see {@link DbxAppAuthRoutes} for the route configuration.
 * @see {@link DbxAppAuthRouterEffects} for automatic navigation on auth state changes.
 */
@Service()
export class DbxAppAuthRouterService implements OnDestroy {
  readonly dbxRouterService = inject(DbxRouterService);
  readonly dbxAppAuthRoutes = inject(DbxAppAuthRoutes);
  readonly dbxAuthService = inject(DbxAuthService);
  readonly dbxAppAuthReturnUrlService = inject(DbxAppAuthReturnUrlService);

  private readonly _isAuthRouterEffectsEnabled = new BehaviorSubject<boolean>(true);
  private readonly _ignoredRoutes = new BehaviorSubject<Set<SegueRefOrSegueRefRouterLink>>(new Set());

  /**
   * Observable of whether auth router effects are currently enabled.
   */
  readonly isAuthRouterEffectsEnabled$ = this._isAuthRouterEffectsEnabled.asObservable();

  /**
   * Observable of the set of route refs that are excluded from auth redirect effects.
   */
  readonly ignoredRoutes$ = this._ignoredRoutes.asObservable();

  /**
   * Observable that emits `true` when the current route is in the ignored set.
   *
   * Combines the ignored route refs with router transition events to re-evaluate
   * whenever the route or the ignored set changes.
   */
  readonly isCurrentRouteIgnoredByAuthEffects$: Observable<boolean> = combineLatest([this._ignoredRoutes, this.dbxRouterService.transitions$.pipe(startWith(undefined))]).pipe(
    map(([ignoredRefs]) => this._checkCurrentRouteIgnored(ignoredRefs)),
    distinctUntilChanged()
  );

  /**
   * Observable that emits `true` when auth router effects should be active for the current route.
   *
   * Combines the enabled flag and the ignored route check.
   */
  readonly shouldAuthEffectsRedirect$: Observable<boolean> = combineLatest([this.isAuthRouterEffectsEnabled$, this.isCurrentRouteIgnoredByAuthEffects$]).pipe(
    map(([enabled, ignored]) => enabled && !ignored),
    distinctUntilChanged()
  );

  private readonly _logOutClearSub = new SubscriptionObject();
  private readonly _settleSub = new SubscriptionObject();

  /**
   * Auth user state at the last successful transition. Undefined until the first one.
   */
  private _lastSettledAuthUserState: Maybe<AuthUserState>;

  constructor() {
    this._logOutClearSub.subscription = this.dbxAuthService.onLogOut$.subscribe(() => this.dbxAppAuthReturnUrlService.clear());

    // not gated by the app context state: a sign-in finished during boot (OAuth redirect) settles while the context is still initializing
    this._settleSub.subscription = this.dbxRouterService.transitions$
      .pipe(
        filter((x) => x.type === DbxRouterTransitionEventType.SUCCESS),
        concatMap(() => combineLatest([this.dbxAuthService.authUserState$, this.shouldAuthEffectsRedirect$]).pipe(first()))
      )
      .subscribe(([authUserState, shouldRedirect]) => this._onSettled(authUserState, shouldRedirect));
  }

  ngOnDestroy(): void {
    this._logOutClearSub.destroy();
    this._settleSub.destroy();
    this._isAuthRouterEffectsEnabled.complete();
    this._ignoredRoutes.complete();
  }

  private _onSettled(authUserState: AuthUserState, shouldRedirect: boolean): void {
    const enteredApp = authUserState === 'user' && this._lastSettledAuthUserState !== 'user';
    this._lastSettledAuthUserState = authUserState;

    if (enteredApp && shouldRedirect) {
      const returnUrl = this.dbxAppAuthReturnUrlService.consume();

      if (returnUrl) {
        void this.dbxRouterService.go({ ref: returnUrl }, { replace: true });
      }
    }
  }

  get hasOnboardingState(): boolean {
    return Boolean(this.dbxAppAuthRoutes.onboardRef);
  }

  // MARK: Effects
  /**
   * Whether or not DbxAppAuthRouterEffects are enabled.
   *
   * @returns Whether auth router effects are currently enabled.
   */
  get isAuthRouterEffectsEnabled(): boolean {
    return this._isAuthRouterEffectsEnabled.value;
  }

  set isAuthRouterEffectsEnabled(enabled: boolean) {
    this._isAuthRouterEffectsEnabled.next(enabled);
  }

  // MARK: Ignored Routes
  /**
   * Adds a route to the ignored set. Auth effects will not redirect
   * when the user is on a route that matches any ignored route.
   *
   * Uses hierarchical matching — adding a parent route (e.g., `'/app/oauth'`)
   * will also ignore all child routes (e.g., `'/app/oauth/login'`).
   *
   * @param ref - The route ref to add to the ignored set.
   */
  addIgnoredRoute(ref: SegueRefOrSegueRefRouterLink): void {
    const current = this._ignoredRoutes.value;
    const next = new Set(current);
    next.add(ref);
    this._ignoredRoutes.next(next);
  }

  /**
   * Removes a route from the ignored set.
   *
   * @param ref - The route ref to remove from the ignored set.
   */
  removeIgnoredRoute(ref: SegueRefOrSegueRefRouterLink): void {
    const current = this._ignoredRoutes.value;
    const next = new Set(current);
    next.delete(ref);
    this._ignoredRoutes.next(next);
  }

  /**
   * Returns `true` if the current route matches any of the ignored routes.
   *
   * @returns Whether the current route is in the ignored set.
   */
  get isCurrentRouteIgnoredByAuthEffects(): boolean {
    return this._checkCurrentRouteIgnored(this._ignoredRoutes.value);
  }

  private _checkCurrentRouteIgnored(ignoredRefs: Set<SegueRefOrSegueRefRouterLink>): boolean {
    let result = false;

    for (const ref of ignoredRefs) {
      if (this.dbxRouterService.isActive(ref)) {
        result = true;
        break;
      }
    }

    return result;
  }

  // MARK: Navigate
  /**
   * Navigates to the login state.
   *
   * @returns
   */
  goToLogin() {
    return goWithRouter(this.dbxRouterService)(this.dbxAppAuthRoutes.loginRef);
  }

  /**
   * Navigates to the logged out state, if it exists, otherwise navigates to the login state.
   *
   * @returns
   */
  goToLoggedOut() {
    return goWithRouter(this.dbxRouterService)(this.dbxAppAuthRoutes.loggedOutRef ?? this.dbxAppAuthRoutes.loginRef);
  }

  /**
   * Navigates to the onboarding state if it is available, otherwise navigates to the app.
   *
   * @returns
   */
  goToOnboarding(): Promise<boolean> {
    return goWithRouter(this.dbxRouterService)(this.dbxAppAuthRoutes.onboardRef ?? this.dbxAppAuthRoutes.appRef);
  }

  /**
   * Navigates to the app state.
   *
   * Always the app home. Use {@link goToReturnUrlOrApp} to send a user who just signed in back to the page they asked for.
   *
   * @returns
   */
  goToApp() {
    return goWithRouter(this.dbxRouterService)(this.dbxAppAuthRoutes.appRef);
  }

  /**
   * Navigates to the post-login return URL, otherwise to the app state.
   *
   * The return URL is a valid return URL param on the current route (`?target` by default), else the stored one. It is consumed, and the
   * navigation replaces the current history entry so the back button does not land on a login page that bounces.
   *
   * Call it when a user finishes signing in or onboarding. If the target refuses the user (for example a new user who still needs to onboard),
   * the auth guard captures it again on the way to onboarding.
   *
   * @returns Whether the navigation succeeded.
   */
  async goToReturnUrlOrApp(): Promise<boolean> {
    const params = await firstValueFrom(this.dbxRouterService.params$);
    const returnUrl = this.dbxAppAuthReturnUrlService.readParam(params) ?? this.dbxAppAuthReturnUrlService.get();
    this.dbxAppAuthReturnUrlService.clear();
    return returnUrl ? this.dbxRouterService.go({ ref: returnUrl }, { replace: true }) : this.goToApp();
  }
}
