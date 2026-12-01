import { type DemoScheduleFunction, runDemoScheduledTasks } from '../function.context';

export const notificationHourlyUpdateSchedule: DemoScheduleFunction = async (request) => {
  console.log('notificationHourlyUpdateSchedule - running');

  await runDemoScheduledTasks({
    initializeAllApplicableNotificationBoxes: async () => {
      const initializeAllApplicableNotificationBoxes = await request.nest.notificationInitActions.initializeAllApplicableNotificationBoxes({});
      const initializeNotificationBoxesResult = await initializeAllApplicableNotificationBoxes();
      return { initializeNotificationBoxesResult };
    },
    initializeAllApplicableNotificationSummaries: async () => {
      const initializeAllApplicableNotificationSummaries = await request.nest.notificationInitActions.initializeAllApplicableNotificationSummaries({});
      const initializeNotificationSummariesResult = await initializeAllApplicableNotificationSummaries();
      return { initializeNotificationSummariesResult };
    },
    // sync the NotificationUser box configs that are still flagged before sending, so sends read synced boxes
    resyncAllNotificationUsers: async () => {
      const resyncAllNotificationUsersResult = await request.nest.notificationActions.resyncAllNotificationUsers();
      return { resyncAllNotificationUsersResult };
    },
    sendQueuedNotifications: async () => {
      const sendQueuedNotifications = await request.nest.notificationActions.sendQueuedNotifications({});
      const sendQueuedNotificationsResult = await sendQueuedNotifications();
      return { sendQueuedNotificationsResult };
    },
    // repair NotificationTaskBot entries whose run went missing, after the queue had its chance to run them
    repairAllNotificationTaskBots: async () => {
      const repairAllNotificationTaskBotsResult = await request.nest.notificationActions.repairAllNotificationTaskBots();

      if (repairAllNotificationTaskBotsResult.entriesStalled > 0) {
        // an example of alerting on stalled runs; notificationTaskBotsStalledQuery() lists every stalled bot
        console.warn(`notificationHourlyUpdateSchedule - ${repairAllNotificationTaskBotsResult.entriesStalled} NotificationTaskBot entries were newly marked stalled.`);
      }

      return { repairAllNotificationTaskBotsResult };
    },
    // delete sent Notifications past their retention window, and every expired NotificationRedirectEntry (short link)
    cleanupSentNotifications: async () => {
      const cleanupSentNotifications = await request.nest.notificationActions.cleanupSentNotifications({});
      const cleanupSentNotificationsResult = await cleanupSentNotifications();
      return { cleanupSentNotificationsResult };
    },
    // remove push devices not refreshed for 270 days, keeping each user's device list in step
    cleanupStaleNotificationPushDevices: async () => {
      const cleanupStaleNotificationPushDevices = request.nest.notificationActions.cleanupStaleNotificationPushDevices();
      const cleanupStaleNotificationPushDevicesResult = await cleanupStaleNotificationPushDevices();
      return { cleanupStaleNotificationPushDevicesResult };
    }
  });

  console.log('notificationHourlyUpdateSchedule - done');
};
