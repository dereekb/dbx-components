import { DbxAnalyticsService, type DbxAnalyticsServiceConfiguration, DbxAnalyticsSegmentServiceListener, DbxAnalyticsSegmentApiServiceConfig, provideDbxAnalyticsService, provideDbxAnalyticsSegmentApiService } from '@dereekb/dbx-analytics';
import { type ApplicationConfig, inject, type Injector, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { Category, provideUIRouter, type StatesModule, type UIRouter } from '@uirouter/angular';
import { environment } from './environments/environment';
import {
  type AuthTransitionHookOptions,
  DBX_KNOWN_APP_CONTEXT_STATES,
  enableHasAuthRoleHook,
  enableHasAuthStateHook,
  enableIsLoggedInHook,
  provideDbxAppAuth,
  provideDbxAppContextState,
  provideDbxAppEnvironment,
  provideDbxAssetLoader,
  provideDbxFilterStorage,
  provideDbxStorage,
  provideDbxUIRouterService
} from '@dereekb/dbx-core';
import {
  DbxFirebaseAnalyticsUserSource,
  type DbxFirebaseAuthServiceDelegate,
  DbxFirebaseModelEntitiesDebugWidgetComponent,
  type DbxFirebaseModelEntitiesWidgetEntry,
  type DbxFirebaseModelEntitiesWidgetServiceConfig,
  type DbxFirebaseModelTypesServiceConfig,
  type DbxFirebaseModelTypesServiceEntry,
  type DbxFirebaseExternalConnectionProviderEntry,
  DBX_FIREBASE_EXTERNAL_CONNECTION_MICROSOFT_PROVIDER,
  DBX_FIREBASE_EXTERNAL_CONNECTION_TRELLO_PROVIDER,
  DBX_FIREBASE_EXTERNAL_CONNECTION_ZOHO_PROVIDER,
  dbxFirebaseKnownExternalConnectionProvider,
  defaultDbxFirebaseAuthServiceDelegateWithClaimsService,
  provideDbxFirebase,
  provideDbxFirebaseAuthImpersonation,
  provideDbxFirebaseExternalConnections,
  provideDbxFirebaseFormSpaceTypeConfigService,
  provideDbxFirebaseNoteTreeConfigService,
  provideDbxFirebaseLogin
} from '@dereekb/dbx-firebase';
import {
  DBX_WEB_FILE_PREVIEW_SERVICE_ZIP_PRESET_ENTRY,
  DEFAULT_DBX_MCP_CONNECT_CLIENTS,
  GROK_DBX_MCP_CONNECT_CLIENT,
  provideDbxHelpServices,
  provideDbxLinkify,
  provideDbxMcpConnectService,
  provideDbxModelService,
  provideDbxRouterWebUiRouterProviderConfig,
  provideDbxScreenMediaService,
  provideDbxStyleService,
  provideDbxWebFilePreviewServiceEntries,
  provideDbxWebPageTitleService
} from '@dereekb/dbx-web';
import { provideDbxEditorTab } from '@dereekb/dbx-web/editor';
import { dbxFirebaseEditorTabLink } from '@dereekb/dbx-firebase/editor';
import {
  DEMO_AUTH_CLAIMS_SERVICE,
  DEMO_API_AUTH_CLAIMS_ONBOARDED_TOKEN,
  type Guestbook,
  guestbookIdentity,
  guestbookEntryIdentity,
  DEMO_GUESTBOOK_NOTIFICATION_REDIRECT_ENTRY_PREFIX,
  DEMO_GUESTBOOK_ENTRY_NOTIFICATION_REDIRECT_ENTRY_PREFIX,
  DEMO_FIREBASE_FUNCTIONS_CONFIG,
  DemoFirebaseFunctionsGetter,
  DemoFirestoreCollections,
  makeDemoFirebaseFunctions,
  makeDemoFirestoreCollections,
  DEMO_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD,
  DEMO_NOTIFICATION_HEALTH_CHECK_PROBE_THROTTLE_MINUTES,
  DEMO_NOTIFICATION_HEALTH_CHECK_RUN_THROTTLE_MINUTES,
  DEMO_NOTIFICATION_HEALTH_CHECK_VERIFY_THROTTLE_SECONDS,
  DEMO_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE,
  DEMO_OIDC_AVAILABLE_SCOPES,
  DEMO_OIDC_PROVIDER_PROFILE_DETAILS,
  DEMO_OIDC_REDIRECT_URI_SUGGESTIONS,
  DEMO_OIDC_TOKEN_ENDPOINT_AUTH_METHODS,
  DEMO_APP_OAUTH_INTERACTION_PATH,
  DEMO_CALCOM_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_DISCORD_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_ZOHO_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_ZOHO_ADMIN_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_TRELLO_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_MICROSOFT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DEMO_TRELLO_BOT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  demoUserExternalConnectionAdminRule,
  DEMO_FORM_SPACE_TYPE_CONFIG_SERVICE,
  DEMO_NOTE_TREE_CONFIGS,
  ProfileFunctions,
  GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
  GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE
} from 'demo-firebase';
import { type FirestoreContext, type FirestoreModelKey, appNotificationTemplateTypeInfoRecordService, firestoreModelId, firestoreModelKeyCollectionType, firestoreModelKeyParentKey } from '@dereekb/firebase';
import { DemoFirebaseContextService, demoSetupDevelopmentWidget } from 'demo-components';
import { provideDbxFormConfiguration, provideDbxForgeFormFieldDeclarations } from '@dereekb/dbx-form';
import { DBX_FORGE_CALENDAR_FIELD_TYPES } from '@dereekb/dbx-form/calendar';
import { DBX_FORGE_MAPBOX_FIELD_TYPES } from '@dereekb/dbx-form/mapbox';
import { provideDbxMapbox } from '@dereekb/dbx-web/mapbox';
import { provideDbxStyleDemo, provideDbxWebStyleDemo } from '@dereekb/dbx-web/style-demo';
import { provideDbxFormStyleDemo } from '@dereekb/dbx-form/style-demo';
import { provideDbxFirebaseStyleDemo } from '@dereekb/dbx-firebase/style-demo';
import { provideDemoStyleDemo } from './app/modules/doc/modules/examples/component/demo.style.demo.providers';
import { provideDbxFirebaseOidc } from '@dereekb/dbx-firebase/oidc';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { STATES } from './app/app.router';
import { provideDbxCalendar } from '@dereekb/dbx-web/calendar';
import { META_REDUCERS, ROOT_REDUCER } from './app/state/app.state';

// MARK: External Connections
/**
 * Third-party services the demo app offers to connect an account to.
 *
 * Just the provider types demo-api mounts an OAuth controller for: dbx-firebase carries each known
 * provider's presentation and the whole connect flow, so this list is the entire client-side
 * configuration. Pass `dbxFirebaseKnownExternalConnectionProvider({ providerType, assets })` in place
 * of a type to reword one of them.
 *
 * The types come from demo-firebase, because demo-api's OAuth controller writes the same string into
 * the connection entry map.
 *
 * Discord is additionally declared a LOGIN provider — `provideDbxFirebaseExternalConnections` derives
 * the login button from this one entry and registers it with `DbxFirebaseAuthLoginService`, so there
 * is no second place naming Discord. Demo-api has to enable sign-in for it independently; without
 * that the button redirects straight back to the login page. No brand mark: the known provider's
 * `forum` material icon is reused, since the repo carries no Discord asset.
 *
 * `zoho_admin` is a second Zoho connection that exists only to be minted out to `zoho-cli`. It is
 * `adminOnly`: hidden from users the `adminRule` (`demoUserExternalConnectionAdminRule`, passed to
 * `provideDbxFirebaseExternalConnections` below) does not admit, and marked "Admin Only" for those it does.
 * demo-api's provider policy, configured with the same `adminRule`, is what refuses a connect, so the row
 * and the server never disagree about who "admin" is. No `signIn`: an admin-only provider can never be a
 * login method.
 *
 * `trello_bot` is a second Trello connection to the account a board bot acts as, minted out to demo-cli.
 * Unlike `zoho_admin` it is open to every user. It reuses the known Trello presentation, whose lack of a
 * fixed `authorizePath` lets the override route it to `/oauth/trello_bot/authorize`.
 *
 * `microsoft` is admin-only and declares the Read / Read + Write scope presets, so it renders one connect
 * button per preset and a chip naming the preset the current grant covers.
 */
export const DEMO_EXTERNAL_CONNECTION_PROVIDERS: DbxFirebaseExternalConnectionProviderEntry[] = [
  DEMO_CALCOM_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  dbxFirebaseKnownExternalConnectionProvider({
    providerType: DEMO_DISCORD_EXTERNAL_CONNECTION_PROVIDER_TYPE,
    // no loginText: the derived default is already "Continue with Discord", which is how every other
    // button on the login page reads. Only the brand colors are Discord's own
    signIn: { backgroundColor: '#5865F2', textColor: '#FFFFFF' }
  }),
  DEMO_ZOHO_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  {
    ...DBX_FIREBASE_EXTERNAL_CONNECTION_ZOHO_PROVIDER,
    providerType: DEMO_ZOHO_ADMIN_EXTERNAL_CONNECTION_PROVIDER_TYPE,
    adminOnly: true,
    assets: {
      ...DBX_FIREBASE_EXTERNAL_CONNECTION_ZOHO_PROVIDER.assets,
      providerName: 'Zoho (Admin, CLI)',
      description: 'Connect the Zoho account zoho-cli runs as. Its access token can be minted out to demo-cli.'
    }
  },
  DEMO_TRELLO_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  {
    ...DBX_FIREBASE_EXTERNAL_CONNECTION_TRELLO_PROVIDER,
    providerType: DEMO_TRELLO_BOT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
    assets: {
      ...DBX_FIREBASE_EXTERNAL_CONNECTION_TRELLO_PROVIDER.assets,
      providerName: 'Trello (Bot)',
      description: 'Connect the Trello account a bot acts as. Its access token can be minted out to demo-cli.'
    }
  },
  {
    ...DBX_FIREBASE_EXTERNAL_CONNECTION_MICROSOFT_PROVIDER,
    providerType: DEMO_MICROSOFT_EXTERNAL_CONNECTION_PROVIDER_TYPE,
    adminOnly: true
  }
];

// MARK: DbxAnalytics
/**
 * Factory for the Segment API service configuration, activating analytics only in production.
 *
 * @param _injector - Angular injector (unused)
 * @returns Configured Segment API service config.
 */
export function dbxAnalyticsSegmentApiServiceConfigFactory(_injector: Injector): DbxAnalyticsSegmentApiServiceConfig {
  const config = new DbxAnalyticsSegmentApiServiceConfig(environment.analytics.segment);
  config.active = environment.production;
  config.logging = false; // environment.testing;
  return config;
}

/**
 * Factory for the analytics service configuration with Segment listener and Firebase user source.
 *
 * @param injector - Angular injector used to resolve Segment and Firebase analytics dependencies.
 * @returns Configured analytics service configuration.
 */
export function dbxAnalyticsServiceConfigurationFactory(injector: Injector): DbxAnalyticsServiceConfiguration {
  const segmentListener: DbxAnalyticsSegmentServiceListener = injector.get(DbxAnalyticsSegmentServiceListener);
  const dbxFirebaseAnalyticsUserSource: DbxFirebaseAnalyticsUserSource = injector.get(DbxFirebaseAnalyticsUserSource);

  const config: DbxAnalyticsServiceConfiguration = {
    isProduction: environment.production,
    logEvents: environment.testing,
    listeners: [segmentListener],
    userSource: dbxFirebaseAnalyticsUserSource
  };

  return config;
}

// MARK: Router Configs
/**
 * Configures the UIRouter with analytics page view tracking, auth transition hooks, and debug tracing.
 *
 * @param router - The UIRouter instance to configure.
 * @param injector - Angular injector for resolving the analytics service.
 * @param _module - The states module (unused)
 * @returns Undefined.
 */
export function routerConfigFn(router: UIRouter, injector: Injector, _module: StatesModule): any {
  const transitionService = router.transitionService;
  const service: DbxAnalyticsService = injector.get<DbxAnalyticsService>(DbxAnalyticsService);

  transitionService.onSuccess({}, () => {
    // Send a page view on each successful transition.
    service.sendPageView();
  });

  const options: AuthTransitionHookOptions = {
    defaultRedirectTarget: 'demo.login'
  };

  enableHasAuthStateHook(transitionService, { options });
  enableHasAuthRoleHook(transitionService, { options });
  enableIsLoggedInHook(transitionService, { options });

  // In testing, print transitions.
  if (!environment.production) {
    // router.trace.enable(Category.RESOLVE);
    // router.trace.enable(Category.HOOK);
    router.trace.enable(Category.TRANSITION);
    // router.trace.enable(Category.UIVIEW);
    // router.trace.enable(Category.VIEWCONFIG);
  }

  return undefined;
}

// MARK: DbxFirebase
/**
 * Factory for the demo Firebase auth service delegate with claims-based onboarding state.
 *
 * Overrides `sendPasswordReset` and `completePasswordReset` to use the profile CRUD API
 * instead of Firebase's built-in methods.
 *
 * @param injector - Angular injector used to resolve ProfileFunctions.
 * @returns Configured auth service delegate.
 */
export function demoAuthDelegateFactory(injector: Injector): DbxFirebaseAuthServiceDelegate {
  const profileFunctions = injector.get(ProfileFunctions);

  return defaultDbxFirebaseAuthServiceDelegateWithClaimsService({
    claimsService: DEMO_AUTH_CLAIMS_SERVICE,
    addAuthUserStateToRoles: true,
    stateForLoggedInUserToken: (token) => {
      const y = token.claims[DEMO_API_AUTH_CLAIMS_ONBOARDED_TOKEN];
      return y ? 'user' : 'new';
    },
    sendPasswordReset: async (_service, email) => {
      // Forward `email` so a logged-out caller on /demo/auth/login can identify the target user;
      // the server prefers auth.uid when present and falls back to this field otherwise.
      await profileFunctions.profile.updateProfile.resetPassword({ requestReset: true, email });
    },
    completePasswordReset: async (_service, input) => {
      await profileFunctions.profile.updateProfile.resetPassword({
        oobCode: input.oobCode,
        newPassword: input.newPassword
      });
    }
  });
}

/**
 * Registers the demo model types (guestbook) for the Firebase model types service.
 *
 * @returns Configured model types service config.
 */
export function dbxFirebaseModelTypesServiceConfigFactory(): DbxFirebaseModelTypesServiceConfig {
  const guestbook: DbxFirebaseModelTypesServiceEntry<Guestbook> = {
    identity: guestbookIdentity,
    icon: 'list',
    displayInfoFactory: (data) => {
      return {
        title: data.name
      };
    },
    srefBuilder: (_injector: Injector) => (key: FirestoreModelKey) => {
      const id = firestoreModelId(key);

      return {
        ref: 'demo.app.guestbook.list.guestbook',
        refParams: { id }
      };
    }
  };

  const entries: DbxFirebaseModelTypesServiceEntry<any>[] = [guestbook];

  const config: DbxFirebaseModelTypesServiceConfig = {
    entries
  };

  return config;
}

/**
 * Registers the demo entity widgets (guestbook) with a debug component for the model entities widget service.
 *
 * @returns Configured model entities widget service config.
 */
export function dbxFirebaseModelEntitiesWidgetServiceConfigFactory(): DbxFirebaseModelEntitiesWidgetServiceConfig {
  const guestbook: DbxFirebaseModelEntitiesWidgetEntry = {
    identity: guestbookIdentity,
    entityComponentClass: undefined // TODO: ...
  };

  const entries: DbxFirebaseModelEntitiesWidgetEntry[] = [guestbook];

  const config: DbxFirebaseModelEntitiesWidgetServiceConfig = {
    entries,
    debugComponentClass: DbxFirebaseModelEntitiesDebugWidgetComponent
  };

  return config;
}

export const APP_CONFIG: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    // ui-router
    provideUIRouter({
      useHash: false,
      initial: { state: 'root' },
      otherwise: { state: 'root' },
      states: STATES,
      config: routerConfigFn
    }),
    // browser
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Angular animations provider migration to animate.enter/animate.leave requires broader refactoring
    provideAnimationsAsync(),
    // ngRx
    provideEffects(),
    provideStore(ROOT_REDUCER, {
      metaReducers: META_REDUCERS,
      runtimeChecks: {
        strictStateSerializability: true,
        strictActionSerializability: true,
        strictActionTypeUniqueness: true
      }
    }),
    environment.production ? [] : provideStoreDevtools({ maxAge: 25, logOnly: environment.production }),
    // dbx-analytics
    provideDbxAnalyticsSegmentApiService({
      dbxAnalyticsSegmentApiServiceConfigFactory
    }),
    provideDbxAnalyticsService({
      dbxAnalyticsServiceConfigurationFactory
    }),
    // dbx-core
    provideDbxAppEnvironment(environment),
    provideDbxScreenMediaService(),
    provideDbxAppContextState(),
    provideDbxUIRouterService(),
    provideDbxStorage(),
    provideDbxFilterStorage(),
    provideDbxEditorTab((tab) => dbxFirebaseEditorTabLink({ tab })),
    provideDbxAssetLoader(),
    provideDbxAppAuth({
      dbxAppAuthRoutes: {
        loginRef: { ref: 'demo.auth' },
        loggedOutRef: { ref: 'demo.auth.loggedout' },
        appRef: { ref: 'demo.app' }
      },
      activeRoutesToApplyEffects: DBX_KNOWN_APP_CONTEXT_STATES
    }),
    // dbx-web
    provideDbxRouterWebUiRouterProviderConfig(),
    provideDbxStyleService({
      dbxStyleConfig: {
        style: 'doc-app',
        suffixes: new Set(['dark'])
      },
      // Seeds app-registered color templates so they appear alongside the curated set in the style-demo Color Templates section.
      dbxColorServiceConfig: {
        templates: [
          { key: 'demo-brand', config: { color: '#312f7e', contrast: '#ffffff' } },
          { key: 'demo-positive', config: { color: '#1f9b59', contrast: '#ffffff', tone: 18 } },
          { key: 'demo-inverse', config: { color: 'var(--mat-sys-inverse-surface)', contrast: 'var(--mat-sys-inverse-on-surface)' } }
        ]
      }
    }),
    provideDbxMapbox({
      dbxMapboxConfig: environment.mapbox,
      ngxMapboxGLModuleConfig: {
        accessToken: environment.mapbox.token
      }
    }),
    provideDbxLinkify({
      dbxLinkifyServiceConfigFactory: () => ({
        defaultEntry: {
          options: {}
        },
        entries: [{ type: 'no-target', options: { defaultProtocol: 'https' } }]
      })
    }),
    // dbx-web extensions
    provideDbxCalendar(),
    provideDbxModelService(),
    provideDbxWebFilePreviewServiceEntries([DBX_WEB_FILE_PREVIEW_SERVICE_ZIP_PRESET_ENTRY]),
    provideDbxWebPageTitleService({
      rootConfig: { title: 'DbxComponents', description: 'A component library for Angular and Firebase.' }
    }),
    provideDbxHelpServices(),
    // dbx-*/style-demo (Phase 1 styling showcase — disposable demo tooling)
    provideDbxStyleDemo(),
    provideDbxWebStyleDemo(),
    provideDbxFormStyleDemo(),
    provideDbxFirebaseStyleDemo(),
    provideDemoStyleDemo(),
    // dbx-form, form related
    provideDbxFormConfiguration(),
    provideDbxForgeFormFieldDeclarations(...DBX_FORGE_CALENDAR_FIELD_TYPES, ...DBX_FORGE_MAPBOX_FIELD_TYPES),
    // dbx-firebase
    provideDbxFirebase({
      app: {
        dbxFirebaseAppOptions: environment.firebase
      },
      storage: {},
      auth: {
        delegateFactory: demoAuthDelegateFactory,
        authFlow: 'auto'
      },
      functions: {
        functionsGetterToken: DemoFirebaseFunctionsGetter,
        functionsGetterFactory: makeDemoFirebaseFunctions,
        functionsConfigMap: DEMO_FIREBASE_FUNCTIONS_CONFIG
      },
      firestores: {
        appCollectionClass: DemoFirestoreCollections,
        collectionFactory: (firestoreContext: FirestoreContext) => makeDemoFirestoreCollections(firestoreContext),
        provideSystemStateFirestoreCollections: true,
        provideNotificationFirestoreCollections: true,
        provideStorageFileFirestoreCollections: true,
        provideCalendarFirestoreCollections: true,
        provideFormSpaceFirestoreCollections: true,
        provideNoteTreeFirestoreCollections: true,
        provideEditorTabFirestoreCollections: true
      },
      modelContextService: {
        dbxFirebaseModelContextServiceClass: DemoFirebaseContextService
      },
      modelTypesService: {
        dbxFirebaseModelTypesServiceConfigFactory
      },
      modelEntitiesWidgetService: {
        dbxFirebaseModelEntitiesWidgetServiceConfigFactory
      },
      development: {
        enabled: !environment.production,
        developmentWidgetEntries: [demoSetupDevelopmentWidget()]
      },
      notifications: {
        appNotificationTemplateTypeInfoRecordService: appNotificationTemplateTypeInfoRecordService(DEMO_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD),
        // the same constants demo-api hands to notificationServerActions — the server enforces these
        // windows and this only counts down to them, so both sides read them from one place
        healthCheck: {
          probeThrottleMinutes: DEMO_NOTIFICATION_HEALTH_CHECK_PROBE_THROTTLE_MINUTES,
          runThrottleMinutes: DEMO_NOTIFICATION_HEALTH_CHECK_RUN_THROTTLE_MINUTES,
          verifyThrottleSeconds: DEMO_NOTIFICATION_HEALTH_CHECK_VERIFY_THROTTLE_SECONDS
        },
        userSettings: {
          // demo-api sends texts through Twilio, and the text column shows because GBE_C and ORTT are SMS-ready (they list TEXT).
          // A column only shows when a shown template type lists its method, so an app with no SMS-ready type gets no text column,
          // text message switch or phone number for texts without passing [NotificationDeliveryMethod.TEXT] here
          hiddenDeliveryMethods: [],
          textMessageDisclosure: DEMO_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE,
          // app-level texts apply to every settings view, including the guestbook settings dialog
          textPhoneNumberLabel: 'Mobile number',
          textPhoneNumberSaveText: 'Save number',
          phoneNumberPreferredCountries: ['US', 'CA'],
          settingsAnchor: { ref: 'demo.app.notification.settings' },
          // the default: per-type settings are global, and each guestbook only gets an on/off switch
          notificationBoxSettingsMode: 'global'
        },
        // the short link page (demo.app.s). demo-api puts these links in notification texts.
        redirect: {
          defaultFallback: { ref: 'demo.app.notification' },
          prefixes: {
            [DEMO_GUESTBOOK_NOTIFICATION_REDIRECT_ENTRY_PREFIX]: {
              fallback: { ref: 'demo.app.guestbook.list' },
              expiredMessage: 'This notification has expired, but you can still view the other guestbooks.'
            },
            [DEMO_GUESTBOOK_ENTRY_NOTIFICATION_REDIRECT_ENTRY_PREFIX]: {
              fallback: { ref: 'demo.app.guestbook.list' },
              expiredMessage: 'This notification has expired, but you can still view the other guestbooks.'
            }
          },
          // guestbook entries have no page of their own, so a link to one opens its guestbook. Other targets use their registered sref.
          segueRefForEntry: (entry) => (entry.m != null && firestoreModelKeyCollectionType(entry.m) === guestbookEntryIdentity.collectionType ? { ref: 'demo.app.guestbook.list.guestbook', refParams: { id: firestoreModelId(firestoreModelKeyParentKey(entry.m) as FirestoreModelKey) } } : undefined),
          // the page navigates right away, so keep the expired / not-yours message until the person closes it
          snackbarPersistent: true
        },
        // browser push. The VAPID key is set per Firebase project on environment.firebase.vapidKey; without it push shows as
        // "not set up for this build" while the settings still list devices. The worker is served from the site root (see project.json).
        push: {
          optInTemplateTypes: [GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE],
          handlers: [
            {
              notificationTemplateType: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
              // an app reacts to a received push here, e.g. to refresh a store; the click navigation is the default
              onReceived: (push) => console.log('Guestbook entry liked push received.', push.notificationId),
              // shown in a dialog while the app is open, to demo it. The other types use the default snackbar.
              foreground: 'dialog'
            }
          ]
        }
      },
      provideAnalyticsUserEventsListener: true,
      provideStorageFileService: true
    }),
    provideDbxFirebaseLogin({
      enabledLoginMethods: environment.firebase.enabledLoginMethods,
      termsOfServiceUrls: {
        tosUrl: '/tos/terms',
        privacyUrl: '/tos/privacy'
      },
      passwordResetAnchor: { ref: 'demo.auth.reset' }
    }),
    // Enables client-side impersonation ("view as another user"), consumed by dbxAuthImpersonationQuerySync (?imp=<uid>).
    provideDbxFirebaseAuthImpersonation(),
    // The SAME registry demo-api's submit gate reads, so a step the UI checks off is a step the server
    // would not object to. Passing the resolved service rather than the configs array keeps it one registry.
    provideDbxFirebaseFormSpaceTypeConfigService({ service: DEMO_FORM_SPACE_TYPE_CONFIG_SERVICE }),
    provideDbxFirebaseNoteTreeConfigService({ configs: DEMO_NOTE_TREE_CONFIGS }),
    // A sibling of provideDbxFirebase() because it needs an app-supplied provider catalog and depends
    // on provideDbxFirestoreCollection() having run.
    provideDbxFirebaseExternalConnections({
      appCollectionClass: DemoFirestoreCollections,
      // The connect redirect targets the hosting origin that fronts the API, since the OAuth
      // controller is not served by `ng serve`. Undefined in production, where they share an origin.
      authorizeOrigin: environment.externalConnections.authorizeOrigin,
      providers: DEMO_EXTERNAL_CONNECTION_PROVIDERS,
      // the same rule demo-api's UEC module uses, so adminOnly rows show to exactly who the server admits
      adminRule: demoUserExternalConnectionAdminRule
    }),
    provideDbxFirebaseOidc({
      appCollectionClass: DemoFirestoreCollections,
      oidcConfig: {
        availableScopes: DEMO_OIDC_AVAILABLE_SCOPES,
        availableProviderProfiles: DEMO_OIDC_PROVIDER_PROFILE_DETAILS,
        tokenEndpointAuthMethods: DEMO_OIDC_TOKEN_ENDPOINT_AUTH_METHODS,
        oauthInteractionRoute: DEMO_APP_OAUTH_INTERACTION_PATH,
        // Suggest the Claude, ChatGPT, Grok, Cursor, and Grok Bot connector callbacks on the client form's redirect URIs field.
        showMcpClientRedirectUriSuggestions: true,
        redirectUriSuggestions: DEMO_OIDC_REDIRECT_URI_SUGGESTIONS,
        // Production deploys the OIDC issuer at api.components.dereekb.com so cookies are set
        // on the API host directly, bypassing the Firebase Hosting cookie strip. Local stays
        // undefined and OIDC paths remain relative.
        oidcApiOrigin: environment.oidc.apiOrigin,
        // Local development serves the MCP endpoint from the hosting emulator rather than the app's origin. Undefined in
        // production, where it is derived from oidcApiOrigin.
        mcpUrl: environment.oidc.mcpUrl
      }
    }),
    // The AI assistants every dbx-mcp-connect-button shows unless it is given its own: the defaults plus Grok. The server comes from
    // provideDbxFirebaseOidc() above.
    provideDbxMcpConnectService({
      clients: [...DEFAULT_DBX_MCP_CONNECT_CLIENTS, GROK_DBX_MCP_CONNECT_CLIENT]
    }),
    // App initializers
    provideAppInitializer(() => {
      const iconRegistry = inject(MatIconRegistry);
      iconRegistry.setDefaultFontSetClass('material-symbols-outlined');
    })
  ]
};
