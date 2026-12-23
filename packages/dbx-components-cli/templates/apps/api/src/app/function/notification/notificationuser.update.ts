import { type ResyncNotificationUserParams, type ResyncNotificationUserResult, type UpdateNotificationUserParams, resyncNotificationUserParamsType, updateNotificationUserParamsType } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { AUTH_ADMIN_ROLE } from '@dereekb/util';
import { type APP_CODE_PREFIXUpdateModelFunction } from '../function';

export const notificationUserUpdate: APP_CODE_PREFIXUpdateModelFunction<UpdateNotificationUserParams> = withApiDetails({
  inputType: updateNotificationUserParamsType,
  fn: async (request) => {
    const { nest, data } = request;

    const updateNotificationUser = await nest.notificationActions.updateNotificationUser(data);
    const notificationUserDocument = await nest.useModel('notificationUser', {
      request,
      key: data.key,
      roles: 'update',
      use: (x) => x.document
    });

    await updateNotificationUser(notificationUserDocument);
  }
});

export const notificationUserResync: APP_CODE_PREFIXUpdateModelFunction<ResyncNotificationUserParams, ResyncNotificationUserResult> = withApiDetails({
  inputType: resyncNotificationUserParamsType,
  mcp: {
    // Additive: re-syncs derived recipient data.
    destructive: false,
    visibility: { requiredRoles: [AUTH_ADMIN_ROLE] }
  },
  fn: async (request) => {
    const { nest, data } = request;

    const resyncNotificationUser = await nest.notificationActions.resyncNotificationUser(data);
    const notificationUserDocument = await nest.useModel('notificationUser', {
      request,
      key: data.key,
      roles: 'sync',
      use: (x) => x.document
    });

    return resyncNotificationUser(notificationUserDocument);
  }
});
