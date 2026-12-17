import { type Auth, getAuth } from 'firebase-admin/auth';
import { type App } from 'firebase-admin/app';
import { type FactoryProvider, type InjectionToken, Module, type ModuleMetadata, type Provider } from '@nestjs/common';
import { FIREBASE_APP_TOKEN } from '../firebase/firebase.module';
import { FirebaseServerAuthService } from '../../auth/auth.service';
import { type AdditionalModuleMetadata, mergeModuleMetadata } from '@dereekb/nestjs';

// MARK: Tokens
/**
 * Token to access the Auth for the app.
 */
export const FIREBASE_AUTH_TOKEN: InjectionToken = 'FIREBASE_AUTH_TOKEN';

/**
 * Nest provider module for Firebase that provides a firestore, etc. from the firestore token.
 */
@Module({
  providers: [
    {
      provide: FIREBASE_AUTH_TOKEN,
      useFactory: (app: App) => getAuth(app),
      inject: [FIREBASE_APP_TOKEN]
    }
  ],
  exports: [FIREBASE_AUTH_TOKEN]
})
export class FirebaseServerAuthModule {}

// MARK: AppAuth
/**
 * Simplified provider config that receives only the Firebase Admin Auth instance.
 */
export type ProvideFirebaseServerAuthServiceSimple<T extends FirebaseServerAuthService> = Pick<FactoryProvider<T>, 'provide'> & {
  useFactory: (auth: Auth) => T;
};

/**
 * Provider config for a custom {@link FirebaseServerAuthService} implementation — either a full factory
 * provider or a simplified one that only needs the Auth instance.
 */
export type ProvideFirebaseServerAuthService<T extends FirebaseServerAuthService> = FactoryProvider<T> | ProvideFirebaseServerAuthServiceSimple<T>;

/**
 * Creates NestJS provider entries for a custom {@link FirebaseServerAuthService} implementation.
 *
 * Returns two providers: the concrete service and an alias that maps
 * `FirebaseServerAuthService` to the concrete token, enabling injection by the abstract type.
 *
 * @param provider - The factory provider configuration for the auth service.
 * @returns A tuple containing the configured provider and an alias provider.
 *
 * @example
 * ```typescript
 * const providers = provideFirebaseServerAuthService({
 *   provide: MyAuthService,
 *   useFactory: (auth) => new MyAuthService(auth)
 * });
 * ```
 * @__NO_SIDE_EFFECTS__
 */
export function provideFirebaseServerAuthService<T extends FirebaseServerAuthService>(provider: ProvideFirebaseServerAuthService<T>): [ProvideFirebaseServerAuthService<T>, Provider<T>] {
  return [
    {
      ...provider,
      inject: (provider as FactoryProvider<T>).inject ?? [FIREBASE_AUTH_TOKEN]
    },
    {
      provide: FirebaseServerAuthService,
      useExisting: provider.provide
    }
  ];
}

// MARK: app firebase auth module
export interface FirebaseServerAuthModuleMetadataConfig<T extends FirebaseServerAuthService> extends AdditionalModuleMetadata {
  readonly serviceProvider: ProvideFirebaseServerAuthService<T>;
}

/**
 * Generates NestJS {@link ModuleMetadata} for an app's auth module, including the {@link FirebaseServerAuthModule}
 * import and the custom {@link FirebaseServerAuthService} provider.
 *
 * @param config - The module metadata configuration including the service provider.
 * @returns The merged NestJS module metadata.
 *
 * @Module (firebaseServerAuthModuleMetadata({
 *   serviceProvider: { provide: MyAuthService, useFactory: (auth) => new MyAuthService(auth) }
 * }))
 * export class AppAuthModule {}
 * ```
 *
 * @example
 * ```typescript
 */
export function firebaseServerAuthModuleMetadata<T extends FirebaseServerAuthService>(config: FirebaseServerAuthModuleMetadataConfig<T>): ModuleMetadata {
  return mergeModuleMetadata(
    {
      imports: [FirebaseServerAuthModule],
      exports: [FirebaseServerAuthModule, config.serviceProvider.provide],
      providers: provideFirebaseServerAuthService(config.serviceProvider)
    },
    config
  );
}
