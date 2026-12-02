import { Logger } from '@nestjs/common';
import type * as admin from 'firebase-admin';
import { type NotificationSendService, type NotificationPushSendService, firestoreNotificationSummarySendService, ignoreSendNotificationPushSendService, ignoreSendNotificationTextSendService, notificationPushSendService } from '@dereekb/firebase-server/model';
import { fcmHttpV1SenderForFirebaseAdminApp, type FirebaseServerEnvService } from '@dereekb/firebase-server';
import { type Maybe } from '@dereekb/util';
import { isTestNodeEnv } from '@dereekb/nestjs';
import { isUsableTwilioServiceConfig, type TwilioService } from '@dereekb/nestjs/twilio';
import { demoNotificationMailgunSendService } from './notification.send.mailgun.service';
import { demoNotificationTwilioSendService } from './notification.send.twilio.service';
import { type DemoFirebaseServerActionsContext } from '../../firebase/action.context';
import { DEMO_API_NOTIFICATION_SUMMARY_ID_FOR_UID } from 'demo-firebase';

/**
 * Assembles the composite NotificationSendService for the demo API,
 * wiring together Mailgun email delivery, Twilio text delivery (or a no-op
 * text service when Twilio is not configured), and Firestore-backed
 * notification summary persistence.
 *
 * Texts are ignored in the testing environment, so tests never send real SMS, and when the environment holds
 * no usable Twilio config, such as the placeholder values of the committed `.env`.
 *
 * Push is not configured in the testing environment (specs install a push send service with `memoryFcmSender()` when they need one),
 * ignored when `NOTIFICATION_PUSH_DISABLED=true` (the committed `.env` default, so local runs accept device registrations without
 * credentials), and otherwise sent through FCM HTTP v1 with the Admin app's credential (`NOTIFICATION_PUSH_DRY_RUN=true` validates only).
 *
 * @param demoFirebaseServerActionsContext - Server actions context providing the Mailgun service and Firestore access.
 * @param twilioService - Twilio service used to send texts.
 * @param firebaseApp - The Firebase Admin app, whose credential sends push notifications.
 * @param envService - The server environment, whose `appUrl` push links resolve against.
 * @returns A fully configured NotificationSendService for the demo app.
 */
export function demoNotificationSendServiceFactory(demoFirebaseServerActionsContext: DemoFirebaseServerActionsContext, twilioService: TwilioService, firebaseApp: admin.app.App, envService: FirebaseServerEnvService): NotificationSendService {
  const { mailgunService } = demoFirebaseServerActionsContext;
  const twilioConfig = twilioService.twilioApi.config;
  const sendTextsWithTwilio = !isTestNodeEnv() && isUsableTwilioServiceConfig(twilioConfig);

  if (sendTextsWithTwilio) {
    new Logger('DemoNotificationSendService').log(`Sending notification texts through Twilio${twilioConfig.messages.sandbox ? ' in sandbox mode' : ''}.`);
  }

  const emailSendService = demoNotificationMailgunSendService(mailgunService);
  const textSendService = sendTextsWithTwilio ? demoNotificationTwilioSendService(twilioService) : ignoreSendNotificationTextSendService();
  const notificationSummarySendService = firestoreNotificationSummarySendService({
    context: demoFirebaseServerActionsContext
  });

  const pushSendService = demoNotificationPushSendService(demoFirebaseServerActionsContext, firebaseApp, envService);

  const notificationSendService: NotificationSendService = {
    emailSendService,
    textSendService,
    notificationSummarySendService,
    pushSendService,
    notificationSummaryIdForUidFunction: DEMO_API_NOTIFICATION_SUMMARY_ID_FOR_UID
  };

  return notificationSendService;
}

/**
 * The demo's push send service. None in the testing environment, the ignore service when `NOTIFICATION_PUSH_DISABLED=true`, otherwise FCM.
 *
 * @param demoFirebaseServerActionsContext - Server actions context providing Firestore access.
 * @param firebaseApp - The Firebase Admin app.
 * @param envService - The server environment.
 * @returns The push send service, or undefined when push is not configured.
 */
export function demoNotificationPushSendService(demoFirebaseServerActionsContext: DemoFirebaseServerActionsContext, firebaseApp: admin.app.App, envService: FirebaseServerEnvService): Maybe<NotificationPushSendService> {
  let pushSendService: Maybe<NotificationPushSendService>;

  if (!isTestNodeEnv()) {
    const logger = new Logger('DemoNotificationSendService');

    if (process.env['NOTIFICATION_PUSH_DISABLED'] === 'true') {
      logger.log('Push notifications are disabled; device registrations are accepted but nothing is sent.');
      pushSendService = ignoreSendNotificationPushSendService();
    } else if (envService.appUrl) {
      const dryRun = process.env['NOTIFICATION_PUSH_DRY_RUN'] === 'true';
      logger.log(`Sending push notifications through FCM${dryRun ? ' in dry-run mode' : ''}.`);
      pushSendService = notificationPushSendService({
        context: demoFirebaseServerActionsContext,
        sender: fcmHttpV1SenderForFirebaseAdminApp(firebaseApp),
        baseUrl: envService.appUrl,
        dryRun
      });
    } else {
      logger.warn('Push notifications are not configured: the server has no appUrl for push links.');
    }
  }

  return pushSendService;
}
