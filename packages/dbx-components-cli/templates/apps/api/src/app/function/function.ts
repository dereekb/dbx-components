import { type INestApplicationContext } from '@nestjs/common';
import { type APP_CODE_PREFIXFirebaseContextAppContext, APP_CODE_PREFIXFirebaseModelServices, type APP_CODE_PREFIXFirebaseModelTypes, APP_CODE_PREFIXFirestoreCollections } from 'FIREBASE_COMPONENTS_NAME';
import {
  onCallHandlerWithNestApplicationFactory,
  onCallHandlerWithNestContextFactory,
  taskQueueFunctionHandlerWithNestContextFactory,
  cloudEventHandlerWithNestContextFactory,
  blockingFunctionHandlerWithNestContextFactory,
  AbstractFirebaseNestContext,
  type OnCallCreateModelFunction,
  type OnCallCreateModelMap,
  type OnCallReadModelFunction,
  type OnCallReadModelMap,
  type OnCallUpdateModelFunction,
  type OnCallUpdateModelMap,
  type OnCallDeleteModelMap,
  type OnCallDeleteModelFunction,
  type OnCallQueryModelFunction,
  type OnCallQueryModelMap,
  type OnCallInvokeModelFunction,
  type OnCallInvokeModelMap,
  onScheduleHandlerWithNestApplicationFactory,
  onScheduleHandlerWithNestContextFactory,
  type OnScheduleWithNestContext,
  type OnCallDevelopmentFunction,
  type OnCallDevelopmentFunctionMap
} from '@dereekb/firebase-server';
import { type OnCallCreateModelResult, type OnCallQueryModelRequestParams } from '@dereekb/firebase';
import { APP_CODE_PREFIXFirebaseServerActionsContext, ExampleServerActions, ProfileServerActions, APP_CODE_PREFIXApiAuthService } from '../common';
import { NotificationInitServerActions, NotificationServerActions, StorageFileServerActions, StorageFileInitServerActions } from '@dereekb/firebase-server/model';
import { runNamedAsyncTasksFunction } from '@dereekb/util';
// @dbx-addon:oidc:api-function:imports

export class APP_CODE_PREFIXApiNestContext extends AbstractFirebaseNestContext<APP_CODE_PREFIXFirebaseContextAppContext, typeof APP_CODE_PREFIXFirebaseModelServices> {
  get actionContext(): APP_CODE_PREFIXFirebaseServerActionsContext {
    return this.nestApplication.get(APP_CODE_PREFIXFirebaseServerActionsContext);
  }

  get authService(): APP_CODE_PREFIXApiAuthService {
    return this.nestApplication.get(APP_CODE_PREFIXApiAuthService);
  }

  get APP_CODE_PREFIX_CAMELFirestoreCollections(): APP_CODE_PREFIXFirestoreCollections {
    return this.nestApplication.get(APP_CODE_PREFIXFirestoreCollections);
  }

  get exampleActions(): ExampleServerActions {
    return this.nestApplication.get(ExampleServerActions);
  }

  get notificationInitActions(): NotificationInitServerActions {
    return this.nestApplication.get(NotificationInitServerActions);
  }

  get notificationActions(): NotificationServerActions {
    return this.nestApplication.get(NotificationServerActions);
  }

  get storageFileServerActions(): StorageFileServerActions {
    return this.nestApplication.get(StorageFileServerActions);
  }

  get storageFileInitActions(): StorageFileInitServerActions {
    return this.nestApplication.get(StorageFileInitServerActions);
  }

  get profileActions(): ProfileServerActions {
    return this.nestApplication.get(ProfileServerActions);
  }

  // @dbx-addon:oidc:api-function:getters

  get firebaseModelsService() {
    return APP_CODE_PREFIXFirebaseModelServices;
  }

  get app(): APP_CODE_PREFIXFirestoreCollections {
    return this.APP_CODE_PREFIX_CAMELFirestoreCollections;
  }
}

export const mapAPP_CODE_PREFIXApiNestContext = (nest: INestApplicationContext) => new APP_CODE_PREFIXApiNestContext(nest);
export const onCallWithAPP_CODE_PREFIXNest = onCallHandlerWithNestApplicationFactory();
export const onCallWithAPP_CODE_PREFIXNestContext = onCallHandlerWithNestContextFactory(onCallWithAPP_CODE_PREFIXNest, mapAPP_CODE_PREFIXApiNestContext);

export const onScheduleWithAPP_CODE_PREFIXNest = onScheduleHandlerWithNestApplicationFactory();
export const onScheduleWithAPP_CODE_PREFIXNestContext = onScheduleHandlerWithNestContextFactory(onScheduleWithAPP_CODE_PREFIXNest, mapAPP_CODE_PREFIXApiNestContext);

export const cloudEventWithAPP_CODE_PREFIXNestContext = cloudEventHandlerWithNestContextFactory(mapAPP_CODE_PREFIXApiNestContext);
export const blockingEventWithAPP_CODE_PREFIXNestContext = blockingFunctionHandlerWithNestContextFactory(mapAPP_CODE_PREFIXApiNestContext);
export const taskqueueEventWithAPP_CODE_PREFIXNestContext = taskQueueFunctionHandlerWithNestContextFactory(mapAPP_CODE_PREFIXApiNestContext);

// MARK: CRUD Functions
export type APP_CODE_PREFIXCreateModelFunction<I, O extends OnCallCreateModelResult = OnCallCreateModelResult> = OnCallCreateModelFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallCreateModelMap = OnCallCreateModelMap<APP_CODE_PREFIXApiNestContext, APP_CODE_PREFIXFirebaseModelTypes>;

export type APP_CODE_PREFIXReadModelFunction<I, O = void> = OnCallReadModelFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallReadModelMap = OnCallReadModelMap<APP_CODE_PREFIXApiNestContext, APP_CODE_PREFIXFirebaseModelTypes>;

export type APP_CODE_PREFIXUpdateModelFunction<I, O = void> = OnCallUpdateModelFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallUpdateModelMap = OnCallUpdateModelMap<APP_CODE_PREFIXApiNestContext, APP_CODE_PREFIXFirebaseModelTypes>;

export type APP_CODE_PREFIXDeleteModelFunction<I, O = void> = OnCallDeleteModelFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallDeleteModelMap = OnCallDeleteModelMap<APP_CODE_PREFIXApiNestContext, APP_CODE_PREFIXFirebaseModelTypes>;

export type APP_CODE_PREFIXQueryModelFunction<I extends OnCallQueryModelRequestParams, O> = OnCallQueryModelFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallQueryModelMap = OnCallQueryModelMap<APP_CODE_PREFIXApiNestContext, APP_CODE_PREFIXFirebaseModelTypes>;

export type APP_CODE_PREFIXInvokeModelFunction<I, O = unknown> = OnCallInvokeModelFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallInvokeModelMap = OnCallInvokeModelMap<APP_CODE_PREFIXApiNestContext, APP_CODE_PREFIXFirebaseModelTypes>;

// MARK: Schedule Functions
export type APP_CODE_PREFIXScheduleFunction = OnScheduleWithNestContext<APP_CODE_PREFIXApiNestContext>;

export const runAPP_CODE_PREFIXScheduledTasks = runNamedAsyncTasksFunction<object>({
  onTaskSuccess: (task, value) => {
    if (value) {
      console.log(value);
    }
  },
  onTaskFailure: (task, error) => {
    console.error(`Task ${task.name} failed with error:`, error);
  },
  defaultOptions: {
    sequential: true // tasks should be run sequentially
  }
});

// MARK: Development Functions
export type APP_CODE_PREFIXDevelopmentFunction<I = unknown, O = void> = OnCallDevelopmentFunction<APP_CODE_PREFIXApiNestContext, I, O>;
export type APP_CODE_PREFIXOnCallDevelopmentFunctionMap = OnCallDevelopmentFunctionMap<APP_CODE_PREFIXApiNestContext>;
