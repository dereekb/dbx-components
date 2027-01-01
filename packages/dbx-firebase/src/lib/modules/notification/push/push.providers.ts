import { type EnvironmentProviders, type Provider, inject, makeEnvironmentProviders, provideAppInitializer } from '@angular/core';
import { DbxFirebasePushNotificationsConfig } from './push.config';
import { DbxFirebasePushDeviceService } from './push.device.service';
import { DbxFirebaseMessagingService } from './push.messaging.service';
import { DbxFirebasePushNotificationService } from './push.notification.service';
import { DbxFirebasePushNotificationPopupService } from './push.popup.service';

/**
 * Whether the push config turns push on.
 *
 * @param config - The push config.
 * @returns False only when `enabled` is explicitly false.
 */
export function isDbxFirebasePushNotificationsEnabled(config: DbxFirebasePushNotificationsConfig): boolean {
  return config.enabled !== false;
}

/**
 * Provides the push services: the config, the DbxFirebaseMessagingService, the DbxFirebasePushDeviceService, the
 * DbxFirebasePushNotificationPopupService and the DbxFirebasePushNotificationService, plus an app initializer that starts the device and notification services.
 *
 * Called by `provideDbxFirebaseNotifications()` when `push` is configured and enabled.
 *
 * @param config - The push config.
 * @returns The environment providers.
 */
export function provideDbxFirebasePushNotifications(config: DbxFirebasePushNotificationsConfig): EnvironmentProviders {
  const providers: (EnvironmentProviders | Provider)[] = [
    { provide: DbxFirebasePushNotificationsConfig, useValue: config },
    DbxFirebaseMessagingService,
    DbxFirebasePushDeviceService,
    DbxFirebasePushNotificationPopupService,
    DbxFirebasePushNotificationService,
    provideAppInitializer(() => {
      inject(DbxFirebasePushDeviceService).init();
      inject(DbxFirebasePushNotificationService).init();
    })
  ];

  return makeEnvironmentProviders(providers);
}
