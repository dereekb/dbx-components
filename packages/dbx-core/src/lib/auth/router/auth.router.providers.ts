import { type EnvironmentProviders, type Provider, makeEnvironmentProviders } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { DbxAppAuthRoutes } from './auth.router';
import { DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, type DbxAppAuthReturnUrlConfig } from './auth.router.return.url';

/**
 * Configuration for {@link provideDbxAppAuthRouter}.
 *
 * @see {@link DbxAppAuthRoutes} for the route definitions.
 */
export interface ProvideDbxAppAuthRouterConfig {
  /**
   * The concrete {@link DbxAppAuthRoutes} instance that defines the application's auth-related routes
   * (login, logout, onboarding, and main app).
   */
  readonly dbxAppAuthRoutes: DbxAppAuthRoutes;
  /**
   * Post-login return URL configuration. `false` turns the feature off.
   *
   * The feature is on by default: when a built-in auth guard sends a user who is not signed in yet to log in, the URL they asked for is
   * stored, and the user is sent back to it after login (see {@link DbxAppAuthRouterService.goToReturnUrlOrApp}).
   *
   * Declare the param (`?target` by default) on the login state, on any alias state the default redirect target goes through, and on the
   * onboarding state, so the target shows in the URL and survives a new tab. Storage works without it.
   */
  readonly returnUrl?: Maybe<DbxAppAuthReturnUrlConfig | false>;
}

/**
 * Creates Angular `EnvironmentProviders` that register the {@link DbxAppAuthRoutes} configuration.
 *
 * This makes the auth routes available for injection throughout the application,
 * primarily consumed by {@link DbxAppAuthRouterService} for programmatic navigation.
 *
 * @param config - Configuration containing the auth routes to register.
 * @returns Angular `EnvironmentProviders` for the auth router.
 *
 * @see {@link provideDbxAppAuth} for the all-in-one provider that includes this.
 *
 * @example
 * ```ts
 * provideDbxAppAuthRouter({
 *   dbxAppAuthRoutes: {
 *     loginRef: '/auth/login',
 *     appRef: '/app'
 *   }
 * });
 * ```
 */
export function provideDbxAppAuthRouter(config: ProvideDbxAppAuthRouterConfig): EnvironmentProviders {
  const { dbxAppAuthRoutes, returnUrl } = config;

  const providers: Provider[] = [
    {
      provide: DbxAppAuthRoutes,
      useValue: dbxAppAuthRoutes
    }
  ];

  if (returnUrl != null) {
    providers.push({
      provide: DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN,
      useValue: returnUrl === false ? { enabled: false } : returnUrl
    });
  }

  return makeEnvironmentProviders(providers);
}
