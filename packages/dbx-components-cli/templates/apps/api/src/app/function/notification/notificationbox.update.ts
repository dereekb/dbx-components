import { type UpdateNotificationBoxParams, type UpdateNotificationBoxRecipientParams, updateNotificationBoxParamsType, updateNotificationBoxRecipientParamsType } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { type APP_CODE_PREFIXUpdateModelFunction } from '../function';

export const notificationBoxUpdate: APP_CODE_PREFIXUpdateModelFunction<UpdateNotificationBoxParams> = withApiDetails({
  inputType: updateNotificationBoxParamsType,
  mcp: {
    // Additive: the update action is a no-op placeholder.
    destructive: false
  },
  fn: async (request) => {
    const { nest, data } = request;

    const updateNotificationBox = await nest.notificationActions.updateNotificationBox(data);
    const notificationBoxDocument = await nest.useModel('notificationBox', {
      request,
      key: data.key,
      roles: 'update',
      use: (x) => x.document
    });

    await updateNotificationBox(notificationBoxDocument);
  }
});

export const notificationBoxRecipient: APP_CODE_PREFIXUpdateModelFunction<UpdateNotificationBoxRecipientParams> = withApiDetails({
  inputType: updateNotificationBoxRecipientParamsType,
  fn: async (request) => {
    const { nest, data } = request;

    const updateNotificationBoxRecipient = await nest.notificationActions.updateNotificationBoxRecipient(data);
    const notificationBoxDocument = await nest.useModel('notificationBox', {
      request,
      key: data.key,
      roles: 'manageRecipients',
      use: (x) => x.document
    });

    await updateNotificationBoxRecipient(notificationBoxDocument);
  }
});
