import { inject, type EnvironmentProviders, makeEnvironmentProviders, provideAppInitializer, type Provider } from '@angular/core';
import { AppNotificationTemplateTypeInfoRecordService } from '@dereekb/firebase';
import { DbxFirebaseNotificationTemplateService } from './service/notification.template.service';
import { DbxFirebaseNotificationItemWidgetService } from './service/notificationitem.widget.service';
import { DbxFirebaseNotificationItemDefaultViewComponent } from './component/notificationitem.view.default.component';
import { DbxFirebaseNotificationHealthCheckConfig, DbxFirebaseNotificationHealthCheckPresentationServiceConfig } from './service/healthcheck.presentation';
import { DbxFirebaseNotificationUserSettingsConfig } from './service/notification.settings';
import { DbxFirebaseNotificationRedirectConfig } from './service/notification.redirect';
import { type Maybe } from '@dereekb/util';
import { type DbxWidgetEntry } from '@dereekb/dbx-web';
import { type DbxFirebasePushNotificationsConfig } from './push/push.config';
import { isDbxFirebasePushNotificationsEnabled, provideDbxFirebasePushNotifications } from './push/push.providers';

/**
 * Configuration for DbxFirebaseNotificationModule.
 */
export interface ProvideDbxFirebaseNotificationsConfig {
  readonly appNotificationTemplateTypeInfoRecordService: AppNotificationTemplateTypeInfoRecordService;
  /**
   * The default notification item widget to register with the DbxFirebaseNotificationItemWidgetService.
   *
   * If not defined, will automatically register the default widget.
   *
   * If false, will not register anything.
   */
  readonly defaultNotificationItemWidget?: DbxWidgetEntry['componentClass'] | false;
  /**
   * App-specific presentation entries for notification health check issue codes.
   *
   * Only needed when the app or one of its delivery providers emits issue codes the library does not
   * know about. The health check UI works without this — an unregistered code falls back to a
   * presentation derived from the finding's own status.
   */
  readonly healthCheckPresentation?: Maybe<DbxFirebaseNotificationHealthCheckPresentationServiceConfig>;
  /**
   * Tuning for the notification health check's throttle windows.
   *
   * Only needed when the app configured different windows on its server. The values are enforced there
   * and merely counted down here, so they must be the same on both sides — pass the app's own shared
   * constants rather than repeating the numbers.
   */
  readonly healthCheck?: Maybe<DbxFirebaseNotificationHealthCheckConfig>;
  /**
   * Configuration for the notification user settings UI (`dbx-firebase-notification-user-settings`), such as the delivery
   * method columns and the text message disclosure.
   */
  readonly userSettings?: Maybe<DbxFirebaseNotificationUserSettingsConfig>;
  /**
   * Configuration for the notification short link page (`dbx-firebase-notification-redirect`), such as the fallback page
   * for each link prefix. Required to use that page. The page also needs an `nre` firestore rule that lets a signed-in user read a
   * missing entry (see `DbxFirebaseNotificationRedirectConfig.notOwnerMessage`).
   */
  readonly redirect?: Maybe<DbxFirebaseNotificationRedirectConfig>;
  /**
   * Configuration for browser push notifications. When set (and not `enabled: false`) the push services are provided, and the
   * notification settings and delivery check gain push support.
   *
   * The VAPID key is set per Firebase project on `DbxFirebaseAppOptions.vapidKey`.
   */
  readonly push?: Maybe<DbxFirebasePushNotificationsConfig>;
}

/**
 * Creates EnvironmentProviders that provides a DbxFirebaseNotificationTemplateService, DbxFirebaseNotificationItemWidgetService and AppNotificationTemplateTypeInfoRecordService.
 *
 * @param config - Configuration.
 * @returns EnvironmentProviders.
 */
export function provideDbxFirebaseNotifications(config: ProvideDbxFirebaseNotificationsConfig): EnvironmentProviders {
  const { appNotificationTemplateTypeInfoRecordService, healthCheckPresentation, healthCheck, userSettings, redirect, push } = config;

  const providers: (EnvironmentProviders | Provider)[] = [
    {
      provide: AppNotificationTemplateTypeInfoRecordService,
      useValue: appNotificationTemplateTypeInfoRecordService
    },
    {
      provide: DbxFirebaseNotificationItemWidgetService,
      useClass: DbxFirebaseNotificationItemWidgetService
    },
    {
      provide: DbxFirebaseNotificationTemplateService,
      useClass: DbxFirebaseNotificationTemplateService
    },
    // service initialization
    provideAppInitializer(() => {
      const dbxFirebaseNotificationItemWidgetService = inject(DbxFirebaseNotificationItemWidgetService);

      // register the default widget
      if (config.defaultNotificationItemWidget !== false) {
        const widget = config.defaultNotificationItemWidget ?? DbxFirebaseNotificationItemDefaultViewComponent;

        dbxFirebaseNotificationItemWidgetService.registerDefaultWidget({
          componentClass: widget
        });
      }
    })
  ];

  if (healthCheckPresentation) {
    providers.push({
      provide: DbxFirebaseNotificationHealthCheckPresentationServiceConfig,
      useValue: healthCheckPresentation
    });
  }

  if (healthCheck) {
    providers.push({
      provide: DbxFirebaseNotificationHealthCheckConfig,
      useValue: healthCheck
    });
  }

  if (userSettings) {
    providers.push({
      provide: DbxFirebaseNotificationUserSettingsConfig,
      useValue: userSettings
    });
  }

  if (redirect) {
    providers.push({
      provide: DbxFirebaseNotificationRedirectConfig,
      useValue: redirect
    });
  }

  if (push && isDbxFirebasePushNotificationsEnabled(push)) {
    providers.push(provideDbxFirebasePushNotifications(push));
  }

  return makeEnvironmentProviders(providers);
}
