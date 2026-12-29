import { InjectionToken } from '@angular/core';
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
 * Loads the {@link DbxFirebaseMessagingApi}.
 */
export type DbxFirebaseMessagingApiLoader = () => Promise<DbxFirebaseMessagingApi>;

/**
 * Default loader. Lazy-imports `firebase/messaging` and `firebase/installations`, so apps that never use push never load them.
 *
 * @returns The messaging API.
 */
export const defaultDbxFirebaseMessagingApiLoader: DbxFirebaseMessagingApiLoader = async () => {
  const [messaging, installations] = await Promise.all([import('firebase/messaging'), import('firebase/installations')]);
  return { ...messaging, deleteInstallation: (app) => installations.deleteInstallations(installations.getInstallations(app)) };
};

/**
 * Provides the {@link DbxFirebaseMessagingApiLoader}. Specs replace it with a fake.
 */
export const DBX_FIREBASE_MESSAGING_API_LOADER = new InjectionToken<DbxFirebaseMessagingApiLoader>('DbxFirebaseMessagingApiLoader');
