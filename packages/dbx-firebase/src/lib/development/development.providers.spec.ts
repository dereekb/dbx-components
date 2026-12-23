import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type AuthUserState, DbxAuthService } from '@dereekb/dbx-core';
import { FirebaseDevelopmentFunctions, ScheduledFunctionDevelopmentFunctionTypeEnum } from '@dereekb/firebase';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { provideDbxFirebaseDevelopment, type ProvideDbxFirebaseDevelopmentConfig } from './development.providers';
import { DEFAULT_FIREBASE_DEVELOPMENT_SCHEDULER_ENABLED_TOKEN } from './development.scheduler.service';
import { DbxFirebaseDevelopmentService } from './development.service';

describe('provideDbxFirebaseDevelopment()', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * Starts an app with a signed-in user.
   *
   * @param config - The development config.
   * @param extraProviders - Providers added after the development ones.
   * @returns The mock schedule call to the `dev` function. It never resolves, so the run interval never starts.
   */
  function startSignedInApp(config: ProvideDbxFirebaseDevelopmentConfig, extraProviders: Provider[] = []) {
    const scheduledFunction = vi.fn(() => new Promise(() => undefined));

    TestBed.configureTestingModule({
      providers: [{ provide: DbxAuthService, useValue: { authUserState$: of<AuthUserState>('user') } }, { provide: FirebaseDevelopmentFunctions, useValue: { scheduledFunction } }, provideDbxFirebaseDevelopment(config), ...extraProviders]
    });

    TestBed.inject(DbxFirebaseDevelopmentService); // creating the injector runs the app initializers
    return scheduledFunction;
  }

  it('should start the scheduler when enabled', () => {
    expect(startSignedInApp({ enabled: true })).toHaveBeenCalledWith({ type: ScheduledFunctionDevelopmentFunctionTypeEnum.LIST });
  });

  it('should not call the dev function when disabled', () => {
    expect(startSignedInApp({ enabled: false })).not.toHaveBeenCalled();
  });

  it('should not call the dev function when enabled is not set', () => {
    expect(startSignedInApp({})).not.toHaveBeenCalled();
  });

  it('should not start the scheduler when only the scheduler is turned off', () => {
    expect(startSignedInApp({ enabled: true }, [{ provide: DEFAULT_FIREBASE_DEVELOPMENT_SCHEDULER_ENABLED_TOKEN, useValue: false }])).not.toHaveBeenCalled();
  });
});
