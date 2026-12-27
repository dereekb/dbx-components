import { type INestApplicationContext } from '@nestjs/common';
import { type DemoFirebaseContextAppContext, demoFirebaseModelServices, type DemoFirebaseModelTypes, DemoFirestoreCollections } from 'demo-firebase';
import {
  taskQueueFunctionHandlerWithNestContextFactory,
  cloudEventHandlerWithNestContextFactory,
  blockingFunctionHandlerWithNestContextFactory,
  AbstractFirebaseNestContext,
  type OnCallUpdateModelFunction,
  type OnCallUpdateModelMap,
  type OnCallDeleteModelMap,
  type OnCallDeleteModelFunction,
  type OnCallCreateModelFunction,
  type OnCallCreateModelMap,
  type OnCallQueryModelFunction,
  type OnCallQueryModelMap,
  type OnCallInvokeModelFunction,
  type OnCallInvokeModelMap,
  type OnScheduleWithNestContext,
  type OnCallDevelopmentFunction,
  type OnCallDevelopmentFunctionMap,
  type OnCallReadModelFunction,
  type OnCallReadModelMap,
  onCallHandlerWithNestContextFactory,
  onCallHandlerWithNestApplicationFactory,
  onScheduleHandlerWithNestApplicationFactory,
  onScheduleHandlerWithNestContextFactory
} from '@dereekb/firebase-server';
import { type OnCallCreateModelResult, type OnCallQueryModelRequestParams } from '@dereekb/firebase';
import { ProfileServerActions, GuestbookServerActions, DemoApiAuthService, DemoFirebaseServerActionsContext } from '../common';
import {
  CalendarServerActions,
  EditorTabServerActions,
  FormSpaceServerActions,
  NoteTreeServerActions,
  NotificationInitServerActions,
  NotificationServerActions,
  StorageFileInitServerActions,
  StorageFileServerActions,
  UserExternalConnectionAccessor,
  UserExternalConnectionOAuthProviderRegistry,
  UserExternalConnectionProviderPolicyRegistry,
  UserExternalConnectionReader,
  UserExternalConnectionServerActions,
  UserExternalConnectionStateCoder
} from '@dereekb/firebase-server/model';
import { UserExternalConnectionCalcomUserContextService } from '@dereekb/firebase-server/calcom';
import { OidcModelServerActions } from '@dereekb/firebase-server/oidc';
import { OPENROUTER_PROMPT_SERVICE_TOKEN, OPENROUTER_RUN_TASK_SERVICE_TOKEN, OpenRouterPromptServerActions, type OpenRouterPromptService, type OpenRouterRunTaskService } from '@dereekb/openrouter/firebase-server';
import { runNamedAsyncTasksFunction, SECONDS_IN_MINUTE } from '@dereekb/util';

/**
 * The top-level NestJS context for our callModel functions.
 *
 * Contains all the services and actions that are registered in the app.
 */
export class DemoApiNestContext extends AbstractFirebaseNestContext<DemoFirebaseContextAppContext, typeof demoFirebaseModelServices> {
  get actionContext(): DemoFirebaseServerActionsContext {
    return this.nestApplication.get(DemoFirebaseServerActionsContext);
  }

  get authService(): DemoApiAuthService {
    return this.nestApplication.get(DemoApiAuthService);
  }

  get demoFirestoreCollections(): DemoFirestoreCollections {
    return this.nestApplication.get(DemoFirestoreCollections);
  }

  get notificationInitActions(): NotificationInitServerActions {
    return this.nestApplication.get(NotificationInitServerActions);
  }

  get notificationActions(): NotificationServerActions {
    return this.nestApplication.get(NotificationServerActions);
  }

  get profileActions(): ProfileServerActions {
    return this.nestApplication.get(ProfileServerActions);
  }

  get guestbookActions(): GuestbookServerActions {
    return this.nestApplication.get(GuestbookServerActions);
  }

  get storageFileServerActions(): StorageFileServerActions {
    return this.nestApplication.get(StorageFileServerActions);
  }

  get storageFileInitActions(): StorageFileInitServerActions {
    return this.nestApplication.get(StorageFileInitServerActions);
  }

  get formSpaceServerActions(): FormSpaceServerActions {
    return this.nestApplication.get(FormSpaceServerActions);
  }

  get calendarServerActions(): CalendarServerActions {
    return this.nestApplication.get(CalendarServerActions);
  }

  get noteTreeServerActions(): NoteTreeServerActions {
    return this.nestApplication.get(NoteTreeServerActions);
  }

  get editorTabServerActions(): EditorTabServerActions {
    return this.nestApplication.get(EditorTabServerActions);
  }

  get oidcModelServerActions(): OidcModelServerActions {
    return this.nestApplication.get(OidcModelServerActions);
  }

  get userExternalConnectionStateCoder(): UserExternalConnectionStateCoder {
    return this.nestApplication.get(UserExternalConnectionStateCoder);
  }

  get userExternalConnectionOAuthRegistry(): UserExternalConnectionOAuthProviderRegistry {
    return this.nestApplication.get(UserExternalConnectionOAuthProviderRegistry);
  }

  /**
   * The app's per-provider connection policies (`adminOnly`, `tokenExport`, sign-in, uniqueness), as
   * declared in `UserExternalConnectionModule`.
   *
   * @returns The provider policy registry.
   */
  get userExternalConnectionProviderPolicyRegistry(): UserExternalConnectionProviderPolicyRegistry {
    return this.nestApplication.get(UserExternalConnectionProviderPolicyRegistry);
  }

  get userExternalConnectionActions(): UserExternalConnectionServerActions {
    return this.nestApplication.get(UserExternalConnectionServerActions);
  }

  get userExternalConnectionAccessor(): UserExternalConnectionAccessor {
    return this.nestApplication.get(UserExternalConnectionAccessor);
  }

  get userExternalConnectionReader(): UserExternalConnectionReader {
    return this.nestApplication.get(UserExternalConnectionReader);
  }

  /**
   * The Cal.com sibling of {@link userExternalConnectionReader}: a uid in, a Cal.com API instance
   * acting as that user out.
   *
   * Cal.com manages its own token refresh, so this is the surface to use for Cal.com calls — NOT
   * `userExternalConnectionReader`'s `readUsableUserExternalConnectionCredentials()`, which would
   * refresh a second time and spend a rotated refresh token twice.
   *
   * @returns The app's Cal.com user context service.
   */
  get userExternalConnectionCalcomUserContextService(): UserExternalConnectionCalcomUserContextService {
    return this.nestApplication.get(UserExternalConnectionCalcomUserContextService);
  }

  get openRouterPromptActions(): OpenRouterPromptServerActions {
    return this.nestApplication.get(OpenRouterPromptServerActions);
  }

  get openRouterPromptService(): OpenRouterPromptService {
    return this.nestApplication.get(OPENROUTER_PROMPT_SERVICE_TOKEN);
  }

  get openRouterRunTaskService(): OpenRouterRunTaskService {
    return this.nestApplication.get(OPENROUTER_RUN_TASK_SERVICE_TOKEN);
  }

  get firebaseModelsService() {
    return demoFirebaseModelServices;
  }

  get app(): DemoFirestoreCollections {
    return this.demoFirestoreCollections;
  }
}

export const mapDemoApiNestContext = (nest: INestApplicationContext) => new DemoApiNestContext(nest);
export const onCallWithDemoNest = onCallHandlerWithNestApplicationFactory();
export const onCallWithDemoNestContext = onCallHandlerWithNestContextFactory(onCallWithDemoNest, mapDemoApiNestContext);

export const onScheduleWithDemoNest = onScheduleHandlerWithNestApplicationFactory({
  timeoutSeconds: 10 * SECONDS_IN_MINUTE, // 10 minute timeout default
  maxInstances: 1 // only one instance allowed for scheduled functions
});

export const onScheduleWithDemoNestContext = onScheduleHandlerWithNestContextFactory(onScheduleWithDemoNest, mapDemoApiNestContext);
export const cloudEventWithDemoNestContext = cloudEventHandlerWithNestContextFactory(mapDemoApiNestContext);
export const blockingEventWithDemoNestContext = blockingFunctionHandlerWithNestContextFactory(mapDemoApiNestContext);
export const taskqueueEventWithDemoNestContext = taskQueueFunctionHandlerWithNestContextFactory(mapDemoApiNestContext);

// MARK: CRUD Functions
/**
 * All model types available in callModel CRUD maps.
 */
export type DemoCallModelTypes = DemoFirebaseModelTypes;

export type DemoCreateModelFunction<I, O extends OnCallCreateModelResult = OnCallCreateModelResult> = OnCallCreateModelFunction<DemoApiNestContext, I, O>;
export type DemoOnCallCreateModelMap = OnCallCreateModelMap<DemoApiNestContext, DemoCallModelTypes>;

export type DemoReadModelFunction<I, O> = OnCallReadModelFunction<DemoApiNestContext, I, O>;
export type DemoOnCallReadModelMap = OnCallReadModelMap<DemoApiNestContext, DemoCallModelTypes>;

export type DemoUpdateModelFunction<I, O = void> = OnCallUpdateModelFunction<DemoApiNestContext, I, O>;
export type DemoOnCallUpdateModelMap = OnCallUpdateModelMap<DemoApiNestContext, DemoCallModelTypes>;

export type DemoDeleteModelFunction<I, O = void> = OnCallDeleteModelFunction<DemoApiNestContext, I, O>;
export type DemoOnCallDeleteModelMap = OnCallDeleteModelMap<DemoApiNestContext, DemoCallModelTypes>;

export type DemoQueryModelFunction<I extends OnCallQueryModelRequestParams, O> = OnCallQueryModelFunction<DemoApiNestContext, I, O>;
export type DemoOnCallQueryModelMap = OnCallQueryModelMap<DemoApiNestContext, DemoCallModelTypes>;

export type DemoInvokeModelFunction<I, O = unknown> = OnCallInvokeModelFunction<DemoApiNestContext, I, O>;
export type DemoOnCallInvokeModelMap = OnCallInvokeModelMap<DemoApiNestContext, DemoCallModelTypes>;

// MARK: Schedule Functions
export type DemoScheduleFunction = OnScheduleWithNestContext<DemoApiNestContext>;

export const runDemoScheduledTasks = runNamedAsyncTasksFunction<object>({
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
export type DemoDevelopmentFunction<I = unknown, O = void> = OnCallDevelopmentFunction<DemoApiNestContext, I, O>;
export type DemoOnCallDevelopmentFunctionMap = OnCallDevelopmentFunctionMap<DemoApiNestContext>;
