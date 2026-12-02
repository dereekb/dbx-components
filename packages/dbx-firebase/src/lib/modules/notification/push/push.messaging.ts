import { InjectionToken } from '@angular/core';
import { type FirebaseApp } from 'firebase/app';
import type { MessagePayload, Messaging, RegisterOptions } from 'firebase/messaging';

/**
 * The subset of the `firebase/messaging` module used by the push services.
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
}

/**
 * Loads the {@link DbxFirebaseMessagingApi}.
 */
export type DbxFirebaseMessagingApiLoader = () => Promise<DbxFirebaseMessagingApi>;

/**
 * Default loader. Lazy-imports `firebase/messaging` so apps that never use push never load it.
 *
 * @returns The firebase/messaging module.
 */
export const defaultDbxFirebaseMessagingApiLoader: DbxFirebaseMessagingApiLoader = () => import('firebase/messaging');

/**
 * Provides the {@link DbxFirebaseMessagingApiLoader}. Specs replace it with a fake.
 */
export const DBX_FIREBASE_MESSAGING_API_LOADER = new InjectionToken<DbxFirebaseMessagingApiLoader>('DbxFirebaseMessagingApiLoader');
