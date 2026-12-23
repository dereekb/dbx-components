// This file can be replaced during build by using the `fileReplacements` array.
// `ng build` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

import { type DbxFirebaseEnvironmentOptions } from '@dereekb/dbx-firebase';
import { type DbxMapboxEnvironmentOptions } from '@dereekb/dbx-web/mapbox';
// eslint-disable-next-line @nx/enforce-module-boundaries -- firebase.json sits at the workspace root, which Nx treats as its own project
import firebaseInfo from '../../../../firebase.json';

export interface APP_CODE_PREFIXEnvironment {
  /**
   * True if this environment should be treated as production.
   *
   * This should be true for both the staging system and production one, and false for a localhost environment.
   */
  readonly production: boolean;
  /**
   * True if this is a staging app/environment.
   */
  readonly staging: boolean;
  /**
   * True if this is a testing environment (localhost).
   */
  readonly testing: boolean;
  /**
   * Analytics configurations.
   */
  readonly analytics: {
    readonly segment: string;
    readonly hotjar?: string;
    readonly hotjarVersion?: number;
  };
  /**
   * Firebase configurations.
   */
  readonly firebase: DbxFirebaseEnvironmentOptions;
  /**
   * Mapbox configurations.
   */
  readonly mapbox: DbxMapboxEnvironmentOptions;
}

export const base: APP_CODE_PREFIXEnvironment = {
  production: false,
  staging: false,
  testing: false,
  analytics: {
    segment: '' // Analytics only runs when `production` is true: set the keys in environment.prod.ts and environment.staging.ts
  },
  firebase: {
    // 'off' (memory cache) gives the fastest first reads; 'single-tab' / 'multi-tab' add an IndexedDB cache for reloads and offline reads, at the cost of first-read latency for 'multi-tab'.
    firestorePersistence: 'off',
    enabledLoginMethods: ['email', 'google', 'github'],
    // You can find this info at: https://console.firebase.google.com/u/0/project/FIREBASE_STAGING_PROJECT_ID/settings/general/
    // Copy paste to override the below
    // ==
    apiKey: '', // TODO: Put your firebase API key here
    authDomain: '', // TODO: Put your firebase Auth domain here
    projectId: 'FIREBASE_STAGING_PROJECT_ID', // TODO: Put your firebase project id here
    storageBucket: '', // TODO: Put your firebase storage bucket here
    messagingSenderId: '', // TODO: Put your firebase messaging sender id here
    appId: '', // TODO: Put your firebase app id here
    // ==
    // The measurement id is only available if you're using google analytics
    measurementId: '', // TODO: Put your firebase staging measurement id here,
    emulators: {
      ...firebaseInfo.emulators,
      useEmulators: true,
      host: '0.0.0.0'
    }
  },
  mapbox: {
    token: '', // TODO: put your testing mapbox token here that should be configured for localhost
    defaultCenter: [38.12078919594712, -98.18612358507816],
    defaultZoom: 4,
    defaultStyle: 'mapbox://styles/mapbox/streets-v12'
  }
};
