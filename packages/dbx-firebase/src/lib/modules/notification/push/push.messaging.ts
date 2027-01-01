import { InjectionToken } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { type FirebaseApp } from 'firebase/app';
import type { MessagePayload, Messaging, RegisterOptions } from 'firebase/messaging';

/**
 * The subset of the `firebase/messaging` and `firebase/installations` modules used by the push services.
 *
 * Only the FID APIs are used (`register` / `onRegistered` / `unregister` / `onUnregistered`), never the deprecated `getToken` / `deleteToken`.
 */
export interface DbxFirebaseMessagingApi {
  isSupported(): Promise<boolean>;
  getMessaging(app?: FirebaseApp): Messaging;
  register(messaging: Messaging, options?: RegisterOptions): Promise<void>;
  unregister(messaging: Messaging): Promise<void>;
  onRegistered(messaging: Messaging, next: (fid: string) => void): () => void;
  onUnregistered(messaging: Messaging, next: (fid: string) => void): () => void;
  onMessage(messaging: Messaging, next: (payload: MessagePayload) => void): () => void;
  /**
   * Deletes the app's Firebase installation, so the next registration gets a new FID. Comes from `firebase/installations`.
   */
  deleteInstallation(app: FirebaseApp): Promise<void>;
}

/**
 * The parts of the Firebase app's component container that {@link disableFirebaseFunctionsMessagingToken} uses. The SDK leaves them out of its
 * public types.
 */
interface FirebaseAppWithMessagingInternal {
  readonly container?: {
    getProvider(name: 'messaging-internal'): {
      getImmediate(options: { readonly optional: true }): Maybe<{ getToken: () => Promise<Maybe<string>> }>;
    };
  };
}

/**
 * Stops `firebase/functions` from replacing the app's FID registration with a legacy FCM token.
 *
 * Once `firebase/messaging` is loaded and notifications are allowed, every callable request asks it for a legacy token, to send as the
 * `Firebase-Instance-ID-Token` header. An installation is registered with FCM either by FID or by token, never both, so creating that token
 * makes FCM answer `UNREGISTERED` for the FID. Registering the device and sending a test are themselves callables, so the device was dead
 * before its first push.
 *
 * Callables leave the header out when there is no token.
 *
 * @see https://github.com/firebase/firebase-js-sdk/issues/10135 - Remove this once that is fixed.
 *
 * @param app - The Firebase app. Call this right after `firebase/messaging` loads.
 */
export function disableFirebaseFunctionsMessagingToken(app: FirebaseApp): void {
  // the same object firebase/functions holds, since the container creates one per app
  const messagingInternal = (app as FirebaseApp & FirebaseAppWithMessagingInternal).container?.getProvider('messaging-internal').getImmediate({ optional: true });

  if (messagingInternal) {
    messagingInternal.getToken = () => Promise.resolve(undefined);
  }
}

/**
 * Loads the {@link DbxFirebaseMessagingApi} for the Firebase app.
 */
export type DbxFirebaseMessagingApiLoader = (app: FirebaseApp) => Promise<DbxFirebaseMessagingApi>;

/**
 * Default loader. Lazy-imports `firebase/messaging` and `firebase/installations`, so apps that never use push never load them.
 *
 * Also calls {@link disableFirebaseFunctionsMessagingToken}, so callables do not break the registration.
 *
 * @param app - The Firebase app.
 * @returns The messaging API.
 */
export const defaultDbxFirebaseMessagingApiLoader: DbxFirebaseMessagingApiLoader = async (app) => {
  const loadMessaging = import('firebase/messaging').then((x) => {
    disableFirebaseFunctionsMessagingToken(app); // not after both imports: a callable may already be waiting for messaging
    return x;
  });
  const [messaging, installations] = await Promise.all([loadMessaging, import('firebase/installations')]);
  return { ...messaging, deleteInstallation: (x) => installations.deleteInstallations(installations.getInstallations(x)) };
};

/**
 * Provides the {@link DbxFirebaseMessagingApiLoader}. Specs replace it with a fake.
 */
export const DBX_FIREBASE_MESSAGING_API_LOADER = new InjectionToken<DbxFirebaseMessagingApiLoader>('DbxFirebaseMessagingApiLoader');
