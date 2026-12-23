import { inject, type EnvironmentProviders, makeEnvironmentProviders, provideAppInitializer, type Provider } from '@angular/core';
import { DbxFirebaseDevelopmentWidgetService, DEFAULT_FIREBASE_DEVELOPMENT_WIDGET_PROVIDERS_TOKEN } from './development.widget.service';
import { DbxFirebaseDevelopmentService, DEFAULT_FIREBASE_DEVELOPMENT_ENABLED_TOKEN } from './development.service';
import { DbxFirebaseDevelopmentSchedulerService } from './development.scheduler.service';
import { type DbxFirebaseDevelopmentWidgetEntry } from './development.widget';
import { developmentFirebaseServerSchedulerWidgetEntry } from './development.scheduler.widget.component';

/**
 * Configuration for provideDbxFirebaseDevelopment().
 */
export interface ProvideDbxFirebaseDevelopmentConfig {
  /**
   * Whether or not to automatically add the developmentFirebaseServerSchedulerWidgetEntry() to the developmentWidgetEntries.
   *
   * Defaults to true.
   */
  readonly addDevelopmentSchedulerWidget?: boolean;
  /**
   * Widgets to add to the DbxFirebaseDevelopmentWidgetService module.
   *
   * Configured via the DEFAULT_FIREBASE_DEVELOPMENT_WIDGET_PROVIDERS_TOKEN.
   */
  readonly developmentWidgetEntries?: DbxFirebaseDevelopmentWidgetEntry[];
  /**
   * Whether or not the development module is currently enabled.
   *
   * Defaults to false. Unless it is true, the development popup can't be opened and the scheduler never starts.
   *
   * Corresponds to DEFAULT_FIREBASE_DEVELOPMENT_ENABLED_TOKEN.
   */
  readonly enabled?: boolean;
}

/**
 * Creates providers for DbxFirebaseDevelopmentSchedulerService, DbxFirebaseDevelopmentWidgetService, and DbxFirebaseDevelopmentService.
 *
 * @param config
 * @returns
 */
export function provideDbxFirebaseDevelopment(config: ProvideDbxFirebaseDevelopmentConfig): EnvironmentProviders {
  const { developmentWidgetEntries: inputEntries, enabled, addDevelopmentSchedulerWidget } = config;
  const entries = [...(inputEntries ?? [])];

  if (addDevelopmentSchedulerWidget !== false) {
    entries.push(developmentFirebaseServerSchedulerWidgetEntry());
  }

  const providers: (EnvironmentProviders | Provider)[] = [
    // config
    {
      provide: DEFAULT_FIREBASE_DEVELOPMENT_WIDGET_PROVIDERS_TOKEN,
      useValue: entries
    },
    {
      provide: DEFAULT_FIREBASE_DEVELOPMENT_ENABLED_TOKEN,
      useValue: enabled
    },
    // services
    DbxFirebaseDevelopmentService,
    DbxFirebaseDevelopmentSchedulerService,
    DbxFirebaseDevelopmentWidgetService
  ];

  // The scheduler calls the `dev` function as soon as a user signs in, and then runs every scheduled function once a minute.
  if (enabled) {
    providers.push(provideAppInitializer(() => inject(DbxFirebaseDevelopmentSchedulerService).init()));
  }

  return makeEnvironmentProviders(providers);
}
