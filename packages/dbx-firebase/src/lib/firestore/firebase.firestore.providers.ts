import { type EnvironmentProviders, makeEnvironmentProviders, type Provider } from '@angular/core';
import {
  CalendarFirestoreCollections,
  clientFirebaseFirestoreContextFactory,
  EditorTabFirestoreCollections,
  type FirestoreContext,
  type FirestoreContextCacheFactory,
  FormSpaceFirestoreCollections,
  NoteTreeFirestoreCollections,
  NotificationFirestoreCollections,
  StorageFileFirestoreCollections,
  SystemStateFirestoreCollections
} from '@dereekb/firebase';
import { type Maybe, type ClassLikeType } from '@dereekb/util';
import { DBX_FIRESTORE_CONTEXT_TOKEN } from './firebase.firestore';
import { type Firestore } from 'firebase/firestore';
import { FIREBASE_FIRESTORE_TOKEN } from '../firebase/firebase.tokens';

/**
 * Provider factory for the SystemStateFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the SystemStateFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose a `systemStateCollection`.
 */
export function provideSystemStateFirestoreCollections(appCollection: SystemStateFirestoreCollections): SystemStateFirestoreCollections {
  if (!appCollection.systemStateCollection) {
    throw new Error(
      `SystemStateFirestoreCollections could not be provided using the app's app collection. Set provideSystemStateFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement SystemStateFirestoreCollections.`
    );
  }

  return appCollection;
}

/**
 * Provider factory for the NotificationFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the NotificationFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose a `notificationSummaryCollection`.
 */
export function provideNotificationFirestoreCollections(appCollection: NotificationFirestoreCollections): NotificationFirestoreCollections {
  if (!appCollection.notificationSummaryCollection) {
    throw new Error(
      `NotificationFirestoreCollections could not be provided using the app's app collection. Set provideNotificationFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement NotificationFirestoreCollections.`
    );
  }

  return appCollection;
}

/**
 * Provider factory for the StorageFileFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the StorageFileFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose a `storageFileCollection`.
 */
export function provideStorageFileFirestoreCollections(appCollection: StorageFileFirestoreCollections): StorageFileFirestoreCollections {
  if (!appCollection.storageFileCollection) {
    throw new Error(
      `StorageFileFirestoreCollections could not be provided using the app's app collection. Set provideStorageFileFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement StorageFileFirestoreCollections.`
    );
  }

  return appCollection;
}

/**
 * Provider factory for the CalendarFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the CalendarFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose a `calendarCollection`.
 */
export function provideCalendarFirestoreCollections(appCollection: CalendarFirestoreCollections): CalendarFirestoreCollections {
  if (!appCollection.calendarCollection) {
    throw new Error(`CalendarFirestoreCollections could not be provided using the app's app collection. Set provideCalendarFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement CalendarFirestoreCollections.`);
  }

  return appCollection;
}

/**
 * Provider factory for the FormSpaceFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the FormSpaceFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose a `formSpaceCollection`.
 */
export function provideFormSpaceFirestoreCollections(appCollection: FormSpaceFirestoreCollections): FormSpaceFirestoreCollections {
  if (!appCollection.formSpaceCollection) {
    throw new Error(`FormSpaceFirestoreCollections could not be provided using the app's app collection. Set provideFormSpaceFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement FormSpaceFirestoreCollections.`);
  }

  return appCollection;
}

/**
 * Provider factory for the NoteTreeFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the NoteTreeFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose a `noteTreeCollection`.
 */
export function provideNoteTreeFirestoreCollections(appCollection: NoteTreeFirestoreCollections): NoteTreeFirestoreCollections {
  if (!appCollection.noteTreeCollection) {
    throw new Error(`NoteTreeFirestoreCollections could not be provided using the app's app collection. Set provideNoteTreeFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement NoteTreeFirestoreCollections.`);
  }

  return appCollection;
}

/**
 * Provider factory for the EditorTabFirestoreCollections.
 *
 * @param appCollection - The app collection class to use.
 * @returns Provider factory for the EditorTabFirestoreCollections.
 * @throws {Error} When `appCollection` does not expose an `editorTabUserCollection`.
 */
export function provideEditorTabFirestoreCollections(appCollection: EditorTabFirestoreCollections): EditorTabFirestoreCollections {
  if (!appCollection.editorTabUserCollection) {
    throw new Error(`EditorTabFirestoreCollections could not be provided using the app's app collection. Set provideEditorTabFirestoreCollections to false in DbxFirebaseFirestoreCollectionModuleConfig to prevent auto-initialization, or update your app's collection class to implement EditorTabFirestoreCollections.`);
  }

  return appCollection;
}

/**
 * Configuration for provideDbxFirestoreCollection().
 */
export interface ProvideDbxFirebaseFirestoreCollectionConfig<T> {
  /**
   * The app collection class to use.
   */
  readonly appCollectionClass: ClassLikeType<T>;
  /**
   * The collection factory to use.
   */
  readonly collectionFactory: (context: FirestoreContext) => T;
  /**
   * Whether or not to provide the SystemStateFirestoreCollections.
   *
   * True by default.
   */
  readonly provideSystemStateFirestoreCollections?: boolean;
  /**
   * Whether or not to provide the NotificationFirestoreCollections.
   *
   * False by default.
   */
  readonly provideNotificationFirestoreCollections?: boolean;
  /**
   * Whether or not to provide the StorageFileFirestoreCollections.
   *
   * False by default.
   */
  readonly provideStorageFileFirestoreCollections?: boolean;
  /**
   * Whether or not to provide the CalendarFirestoreCollections.
   *
   * False by default.
   */
  readonly provideCalendarFirestoreCollections?: boolean;
  /**
   * Whether or not to provide the FormSpaceFirestoreCollections.
   *
   * False by default.
   */
  readonly provideFormSpaceFirestoreCollections?: boolean;
  /**
   * Whether or not to provide the NoteTreeFirestoreCollections.
   *
   * False by default.
   */
  readonly provideNoteTreeFirestoreCollections?: boolean;
  /**
   * Whether or not to provide the EditorTabFirestoreCollections, which `dbxFirebaseEditorTabLink()` of `@dereekb/dbx-firebase/editor` needs.
   *
   * False by default.
   */
  readonly provideEditorTabFirestoreCollections?: boolean;
  /**
   * Optional cache factory to enable collection-level caching.
   *
   * When provided, the Firestore context will create a {@link FirestoreContextCache}
   * that provides TTL-based caching for document reads across all collections.
   *
   * @example
   * ```ts
   * import { inMemoryFirestoreContextCacheFactory } from '@dereekb/firebase';
   *
   * provideDbxFirestoreCollection({
   *   appCollectionClass: MyCollections,
   *   collectionFactory: (ctx) => new MyCollections(ctx),
   *   firestoreContextCacheFactory: inMemoryFirestoreContextCacheFactory()
   * });
   * ```
   */
  readonly firestoreContextCacheFactory?: Maybe<FirestoreContextCacheFactory>;
}

/**
 * Creates EnvironmentProviders for the DBX_FIRESTORE_CONTEXT_TOKEN, appCollectionClass, and optionally the SystemStateFirestoreCollections and NotificationFirestoreCollections.
 *
 * @param config - Configuration for the providers.
 * @returns EnvironmentProviders.
 */
export function provideDbxFirestoreCollection<T>(config: ProvideDbxFirebaseFirestoreCollectionConfig<T>): EnvironmentProviders {
  const params = config.firestoreContextCacheFactory ? { firestoreContextCacheFactory: config.firestoreContextCacheFactory } : undefined;

  const providers: Provider[] = [
    {
      provide: DBX_FIRESTORE_CONTEXT_TOKEN,
      useFactory: (firestore: Firestore) => clientFirebaseFirestoreContextFactory(firestore, params),
      deps: [FIREBASE_FIRESTORE_TOKEN]
    },
    {
      provide: config.appCollectionClass,
      useFactory: config.collectionFactory,
      deps: [DBX_FIRESTORE_CONTEXT_TOKEN]
    }
  ];

  if (config.provideSystemStateFirestoreCollections !== false) {
    providers.push({
      /**
       * Provide SystemStateFirestoreCollections via the app collections class and using SystemStateFirestoreCollections.
       */
      provide: SystemStateFirestoreCollections,
      useFactory: provideSystemStateFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  if (config.provideNotificationFirestoreCollections) {
    providers.push({
      provide: NotificationFirestoreCollections,
      useFactory: provideNotificationFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  if (config.provideStorageFileFirestoreCollections) {
    providers.push({
      provide: StorageFileFirestoreCollections,
      useFactory: provideStorageFileFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  if (config.provideCalendarFirestoreCollections) {
    providers.push({
      provide: CalendarFirestoreCollections,
      useFactory: provideCalendarFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  if (config.provideFormSpaceFirestoreCollections) {
    providers.push({
      provide: FormSpaceFirestoreCollections,
      useFactory: provideFormSpaceFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  if (config.provideNoteTreeFirestoreCollections) {
    providers.push({
      provide: NoteTreeFirestoreCollections,
      useFactory: provideNoteTreeFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  if (config.provideEditorTabFirestoreCollections) {
    providers.push({
      provide: EditorTabFirestoreCollections,
      useFactory: provideEditorTabFirestoreCollections,
      deps: [config.appCollectionClass]
    });
  }

  return makeEnvironmentProviders(providers);
}
