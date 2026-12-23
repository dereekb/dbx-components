import { type CachedGetter, type ClassType, type Getter, asArray, asGetter, cachedGetter } from '@dereekb/util';
import { type INestApplication, type INestApplicationContext, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import { type App } from 'firebase-admin/app';
import { type FirebaseServerEnvironmentConfig } from '../env/env.config';
import { buildNestServerRootModule, type NestServerRootModuleConfig } from './app.module';

/**
 * A running NestJS server instance backed by Express, paired with a lazy promise getter for the NestJS application context.
 */
export interface NestServer {
  readonly server: express.Express;
  readonly nest: NestAppPromiseGetter;
}

/**
 * Lazy getter that returns a promise resolving to the initialized NestJS application context.
 */
export type NestAppPromiseGetter = Getter<Promise<INestApplicationContext>>;

/**
 * A {@link NestServer} whose getter also tells whether the Nest app was ever created.
 */
interface CachedNestServer extends NestServer {
  readonly nest: CachedGetter<Promise<INestApplication>>;
}

/**
 * Manages the lifecycle of a NestJS server instance for Firebase Cloud Functions.
 *
 * Caches the server per Firebase app name so repeated invocations reuse the same instance.
 */
export interface NestServerInstance<T> {
  /**
   * Root module class of the app.
   */
  readonly moduleClass: ClassType<T>;
  /**
   * Initializes and returns the Nest Server.
   *
   * If already initialized the server will not be initialized again.
   *
   * The Nest app is created right away, except while the Firebase CLI is only listing the app's functions
   * (`FUNCTIONS_CONTROL_API=true`, on a deploy or an emulator start). There it is created by the first `nest()` call.
   */
  initNestServer(firebaseApp: App, env?: NestFirebaseServerEnvironmentConfig): NestServer;
  /**
   * Terminates the nest server for the input app. An app that was never created is not created just to be closed.
   *
   * @param firebaseApp
   */
  removeNestServer(firebaseApp: App): Promise<boolean>;
}

/**
 * Optional hook to customize the NestJS application after creation but before initialization.
 */
export type ConfigureNestServerInstanceFunction = (nestApp: INestApplication) => INestApplication | void;

/**
 * Configuration for creating a {@link NestServerInstance}, including the root module class,
 * global providers, middleware toggles, storage defaults, and app-level options.
 *
 * @example
 * ```typescript
 * const instance = nestServerInstance({
 *   moduleClass: AppModule,
 *   appCheckEnabled: true,
 *   globalApiRoutePrefix: '/api',
 *   configureWebhooks: true
 * });
 * ```
 */
export interface NestServerInstanceConfig<T> extends Omit<NestServerRootModuleConfig, 'firebaseAppGetter'> {
  /**
   * Module to instantiate.
   */
  readonly moduleClass: ClassType<T>;
  /**
   * Additional nest application options.
   */
  readonly applicationOptions?: NestApplicationOptions;
  /**
   * Optional configuration function
   */
  readonly configureNestServerInstance?: ConfigureNestServerInstanceFunction;
}

export interface NestFirebaseServerEnvironmentConfig {
  readonly environment: FirebaseServerEnvironmentConfig;
}

/**
 * Creates a {@link NestServerInstance} that manages NestJS server lifecycle within Firebase Cloud Functions.
 *
 * The returned instance caches servers by Firebase app name, so calling `initNestServer` multiple
 * times with the same app reuses the existing server. The factory wires up Firebase Admin,
 * environment config, storage, AppCheck middleware, and webhook routes based on the config.
 *
 * @param config - Configuration for the NestJS server instance including the root module, providers, and middleware options.
 * @returns A NestServerInstance that manages server lifecycle for the given module class.
 *
 * @example
 * ```typescript
 * const instance = nestServerInstance({ moduleClass: AppModule, appCheckEnabled: true });
 * const { server } = instance.initNestServer(firebaseApp, { environment: envConfig });
 * ```
 */
export function nestServerInstance<T>(config: NestServerInstanceConfig<T>): NestServerInstance<T> {
  const { moduleClass, configureNestServerInstance } = config;
  const serversCache = new Map<string, CachedNestServer>();

  const initNestServer = (firebaseApp: App, env?: NestFirebaseServerEnvironmentConfig): NestServer => {
    const appName = firebaseApp.name;

    let nestServer = serversCache.get(appName);

    if (!nestServer) {
      const server = express();
      const createNestServer = async (expressInstance: express.Express) => {
        const { rootModule, globalApiRoutePrefixConfig } = buildNestServerRootModule({
          ...config,
          modules: [moduleClass, ...asArray(config.modules)],
          firebaseAppGetter: asGetter(firebaseApp),
          envConfig: env?.environment,
          defaultStorageBucket: config.defaultStorageBucket ?? firebaseApp.options.storageBucket,
          appCheckEnabled: config.appCheckEnabled !== false // defaults to true in production
        });

        // NOTE: https://cloud.google.com/functions/docs/writing/http#parsing_http_requests
        const options: NestApplicationOptions = { bodyParser: false }; // firebase already parses the requests

        // NOTE: Nest 12.6 infers NestExpressApplication from the ExpressAdapter, but configureNestServerInstance may return any INestApplication.
        let nestApp: INestApplication = await NestFactory.create(rootModule, new ExpressAdapter(expressInstance), options);

        if (globalApiRoutePrefixConfig?.globalApiRoutePrefix != null) {
          nestApp = nestApp.setGlobalPrefix(globalApiRoutePrefixConfig.globalApiRoutePrefix, globalApiRoutePrefixConfig);
        }

        if (configureNestServerInstance) {
          const configured = configureNestServerInstance(nestApp);

          if (configured) {
            nestApp = configured;
          }
        }

        return nestApp.init();
      };

      const nest = cachedGetter<Promise<INestApplication>>(() =>
        createNestServer(server).catch((err) => {
          console.error('Nest failed startup.', err);
          throw err;
        })
      );

      // The Firebase CLI sets FUNCTIONS_CONTROL_API=true on the process that only lists the app's functions. That process
      // may be missing the app's env values and serves no requests, so it only gets an app if something calls nest().
      // Every other process needs the app now: onRequest({}, server) never calls nest(), so the server would have no routes.
      if (process.env['FUNCTIONS_CONTROL_API'] !== 'true') {
        void nest();
      }

      nestServer = { server, nest };
      serversCache.set(appName, nestServer);
    }

    return nestServer;
  };

  const removeNestServer = async (firebaseApp: App): Promise<boolean> => {
    const appName = firebaseApp.name;
    const nestServer = serversCache.get(appName);
    let removed: Promise<boolean>;

    if (nestServer?.nest.used()) {
      removed = nestServer.nest().then((x) => {
        serversCache.delete(appName);
        return x.close().then(() => true);
      });
    } else {
      // no app was created, so there is nothing to close
      removed = Promise.resolve(serversCache.delete(appName));
    }

    return removed;
  };

  return {
    moduleClass,
    initNestServer,
    removeNestServer
  };
}
