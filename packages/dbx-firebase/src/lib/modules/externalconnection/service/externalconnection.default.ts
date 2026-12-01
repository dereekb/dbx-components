import {
  type KnownUserExternalConnectionProviderType,
  CALCOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  DISCORD_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  MICROSOFT_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  MICROSOFT_USER_EXTERNAL_CONNECTION_SCOPE_PRESETS,
  TRELLO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  ZOHO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  ZOOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE,
  type UserExternalConnectionScopePreset
} from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { type DbxActionConfirmConfig } from '@dereekb/dbx-web';
import {
  type DbxFirebaseExternalConnectionConnectErrorMessages,
  type DbxFirebaseExternalConnectionConnectFunction,
  type DbxFirebaseExternalConnectionProvider,
  type DbxFirebaseExternalConnectionProviderAssets,
  type DbxFirebaseExternalConnectionProviderEntry,
  type DbxFirebaseExternalConnectionSignInConfig
} from './externalconnection';

/**
 * Default presentation for Cal.com.
 *
 * `icon` is a Material Symbols name throughout these defaults: the brand logo set the login registry
 * pulls from covers Firebase's own auth providers only, so a real mark for any of these services
 * would need a new asset. An app that has one passes `assets.logoUrl` instead.
 */
export const DBX_FIREBASE_EXTERNAL_CONNECTION_CALCOM_PROVIDER: DbxFirebaseExternalConnectionProvider = {
  providerType: CALCOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  assets: {
    providerName: 'Cal.com',
    icon: 'event',
    description: 'Schedule and manage bookings from your Cal.com account.'
  }
};

/**
 * Default presentation for Zoom.
 */
export const DBX_FIREBASE_EXTERNAL_CONNECTION_ZOOM_PROVIDER: DbxFirebaseExternalConnectionProvider = {
  providerType: ZOOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  assets: {
    providerName: 'Zoom',
    icon: 'videocam',
    description: 'Create and manage Zoom meetings.'
  }
};

/**
 * Default presentation for Discord.
 */
export const DBX_FIREBASE_EXTERNAL_CONNECTION_DISCORD_PROVIDER: DbxFirebaseExternalConnectionProvider = {
  providerType: DISCORD_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  assets: {
    providerName: 'Discord',
    icon: 'forum',
    description: 'Link your Discord account.'
  }
};

/**
 * Default presentation for Zoho.
 */
export const DBX_FIREBASE_EXTERNAL_CONNECTION_ZOHO_PROVIDER: DbxFirebaseExternalConnectionProvider = {
  providerType: ZOHO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  assets: {
    providerName: 'Zoho',
    icon: 'work',
    description: 'Connect your Zoho account.'
  }
};

/**
 * Default presentation for Trello.
 *
 * Declares no `signIn` and no `authorizePath`: Trello is a data connection only, and leaving the path to
 * the registry default lets a second instance (e.g. `trello_bot`) follow its overridden provider type to
 * `/oauth/<providerType>/authorize`.
 */
export const DBX_FIREBASE_EXTERNAL_CONNECTION_TRELLO_PROVIDER: DbxFirebaseExternalConnectionProvider = {
  providerType: TRELLO_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  assets: {
    providerName: 'Trello',
    icon: 'view_kanban',
    description: 'Connect your Trello account.'
  }
};

/**
 * Default presentation for Microsoft (Microsoft Graph).
 *
 * Declares the default Read / Read + Write scope presets, so the connect list renders one connect
 * button per preset and a chip naming the preset the current grant covers. An app whose server declares
 * its own presets mirrors them through `dbxFirebaseKnownExternalConnectionProvider({ scopePresets })`.
 *
 * Also declares a `connectConfirm` notice telling administrators to leave Microsoft's "Consent on behalf of
 * your organization" checkbox unticked (Entra offers no way to hide it), and the copy for a connect the
 * server refused as over-granted. To drop the notice, spread this constant and set `connectConfirm` to
 * `undefined` — `dbxFirebaseKnownExternalConnectionProvider` treats an undefined override as "keep the known one".
 */
export const DBX_FIREBASE_EXTERNAL_CONNECTION_MICROSOFT_PROVIDER: DbxFirebaseExternalConnectionProvider = {
  providerType: MICROSOFT_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE,
  assets: {
    providerName: 'Microsoft',
    icon: 'mail',
    description: 'Connect your Microsoft 365 account to read your mail, calendar, files and Planner tasks.'
  },
  scopePresets: MICROSOFT_USER_EXTERNAL_CONNECTION_SCOPE_PRESETS,
  connectConfirm: {
    title: 'Connect Microsoft',
    prompt: 'If you are a Microsoft 365 administrator, Microsoft may show a "Consent on behalf of your organization" checkbox. Leave it unticked: ticking it gives this app the same access for every user in your organization, without asking them.',
    confirmText: 'Continue to Microsoft'
  },
  connectErrorMessages: {
    [USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE]:
      "Microsoft granted more access than the option you picked, so the connection was not saved. This happens when this app already holds consent for more: an earlier connection (disconnecting or switching does not remove Microsoft's consent), or an administrator consenting for your whole organization. Remove the extra access, then connect again. You can revoke your own consent at https://myapps.microsoft.com (the app → Manage your application → Revoke permissions). An administrator removes an organization-wide consent in Microsoft Entra (Enterprise apps → the app → Permissions → Admin consent → Revoke permission)."
  }
};

/**
 * The library's provider for each known third-party service, keyed by provider type.
 *
 * Every service the workspace ships a server-side OAuth adapter for appears here, so an app that
 * mounts one of those controllers has nothing to declare on the client beyond naming it.
 */
export const DBX_FIREBASE_KNOWN_EXTERNAL_CONNECTION_PROVIDERS: Record<KnownUserExternalConnectionProviderType, DbxFirebaseExternalConnectionProvider> = {
  calcom: DBX_FIREBASE_EXTERNAL_CONNECTION_CALCOM_PROVIDER,
  zoom: DBX_FIREBASE_EXTERNAL_CONNECTION_ZOOM_PROVIDER,
  discord: DBX_FIREBASE_EXTERNAL_CONNECTION_DISCORD_PROVIDER,
  zoho: DBX_FIREBASE_EXTERNAL_CONNECTION_ZOHO_PROVIDER,
  trello: DBX_FIREBASE_EXTERNAL_CONNECTION_TRELLO_PROVIDER,
  microsoft: DBX_FIREBASE_EXTERNAL_CONNECTION_MICROSOFT_PROVIDER
};

/**
 * Config for {@link dbxFirebaseKnownExternalConnectionProvider}.
 */
export interface DbxFirebaseKnownExternalConnectionProviderConfig {
  /**
   * The known provider to start from.
   */
  readonly providerType: KnownUserExternalConnectionProviderType;
  /**
   * Asset values to merge over the known provider's, so an app can reword one line without
   * restating the rest.
   */
  readonly assets?: Maybe<Partial<DbxFirebaseExternalConnectionProviderAssets>>;
  /**
   * Overrides the known provider's authorize path.
   */
  readonly authorizePath?: Maybe<string>;
  /**
   * Overrides the default redirect-based connect behavior.
   */
  readonly connect?: Maybe<DbxFirebaseExternalConnectionConnectFunction>;
  /**
   * Confirmation shown before disconnecting.
   */
  readonly disconnectConfirm?: Maybe<DbxActionConfirmConfig>;
  /**
   * Overrides the confirmation shown before connecting, reconnecting or switching presets.
   *
   * An undefined value keeps the known provider's. To drop a known confirm (e.g. the Microsoft
   * notice), spread the library constant and set `connectConfirm: undefined` instead.
   */
  readonly connectConfirm?: Maybe<DbxActionConfirmConfig>;
  /**
   * Overrides the copy shown for each reason code a refused connect reports. Replaces the known
   * provider's messages as a whole.
   */
  readonly connectErrorMessages?: Maybe<DbxFirebaseExternalConnectionConnectErrorMessages>;
  /**
   * Turns the known provider into a LOGIN provider too.
   *
   * No known provider declares one — a connectable service is not automatically a login provider, and
   * the server must independently enable sign-in for it. This is how an app opts in without
   * hand-spreading the library const.
   */
  readonly signIn?: Maybe<DbxFirebaseExternalConnectionSignInConfig>;
  /**
   * Overrides the known provider's scope presets — e.g. to mirror a server that declared its own
   * presets for the provider. Must match the server's presets.
   */
  readonly scopePresets?: Maybe<readonly UserExternalConnectionScopePreset[]>;
}

/**
 * Builds a provider from a known one, with the given overrides applied.
 *
 * @param config - The known provider to start from, plus the values to override.
 * @returns The provider to register.
 * @throws {Error} When there is no known provider for the given type.
 */
export function dbxFirebaseKnownExternalConnectionProvider(config: DbxFirebaseKnownExternalConnectionProviderConfig): DbxFirebaseExternalConnectionProvider {
  const { providerType, assets, authorizePath, connect, disconnectConfirm, connectConfirm, connectErrorMessages, signIn, scopePresets } = config;
  const known = DBX_FIREBASE_KNOWN_EXTERNAL_CONNECTION_PROVIDERS[providerType];

  if (known == null) {
    throw new Error(`dbxFirebaseKnownExternalConnectionProvider(): there is no known provider for "${providerType}".`);
  }

  return {
    ...known,
    assets: { ...known.assets, ...assets },
    authorizePath: authorizePath ?? known.authorizePath,
    connect: connect ?? known.connect,
    disconnectConfirm: disconnectConfirm ?? known.disconnectConfirm,
    connectConfirm: connectConfirm ?? known.connectConfirm,
    connectErrorMessages: connectErrorMessages ?? known.connectErrorMessages,
    signIn: signIn ?? known.signIn,
    scopePresets: scopePresets ?? known.scopePresets
  };
}

/**
 * Resolves a configured entry to the provider to register.
 *
 * @param entry - A known provider type, or a fully-declared provider.
 * @returns The provider to register.
 * @throws {Error} When the entry names a provider type the library has no defaults for.
 */
export function dbxFirebaseExternalConnectionProviderForEntry(entry: DbxFirebaseExternalConnectionProviderEntry): DbxFirebaseExternalConnectionProvider {
  let result: DbxFirebaseExternalConnectionProvider;

  if (typeof entry === 'string') {
    const known = DBX_FIREBASE_KNOWN_EXTERNAL_CONNECTION_PROVIDERS[entry];

    if (known == null) {
      throw new Error(`dbxFirebaseExternalConnectionProviderForEntry(): there is no known provider for "${entry}". Declare the provider instead of naming it.`);
    }

    result = known;
  } else {
    result = entry;
  }

  return result;
}
