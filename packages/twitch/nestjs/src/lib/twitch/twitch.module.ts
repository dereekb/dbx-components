import { type ModuleMetadata } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TwitchEventSubService } from '../eventsub/twitch.eventsub.service';
import { TwitchApi } from './twitch.api';
import { TWITCH_ACCESS_TOKEN_ENV_VAR, TWITCH_CLIENT_ID_ENV_VAR, TwitchServiceConfig } from './twitch.config';

/**
 * Default factory function for creating TwitchServiceConfig from ConfigService.
 *
 * Reads `TWITCH_CLIENT_ID` and `TWITCH_ACCESS_TOKEN` from the environment. A static token expires after about 4 hours, so
 * an app that keeps running provides its own TwitchServiceConfig with a refreshing `authProvider` instead.
 *
 * @param configService - The NestJS ConfigService.
 * @returns A validated TwitchServiceConfig.
 */
export function twitchServiceConfigFactory(configService: ConfigService): TwitchServiceConfig {
  const config: TwitchServiceConfig = {
    twitch: {
      clientId: configService.get<string>(TWITCH_CLIENT_ID_ENV_VAR) as string,
      accessToken: configService.get<string>(TWITCH_ACCESS_TOKEN_ENV_VAR) as string
    }
  };

  TwitchServiceConfig.assertValidConfig(config);
  return config;
}

export interface ProvideAppTwitchMetadataConfig extends Pick<ModuleMetadata, 'imports' | 'exports' | 'providers'> {}

/**
 * Convenience function used to generate ModuleMetadata for an app's TwitchModule.
 *
 * A provider passed in `config` for TwitchServiceConfig replaces the default one.
 *
 * @param config - Optional additional module metadata overrides.
 * @returns Module metadata for the Twitch module.
 *
 * @example
 * ```ts
 * // an app whose token refreshes itself
 * @Module(
 *   appTwitchModuleMetadata({
 *     providers: [
 *       {
 *         provide: TwitchServiceConfig,
 *         useFactory: async () => ({ twitch: await twitchRefreshingAuth({ clientId, clientSecret, tokenCache: twitchTokenFileCache({ filePath }) }) })
 *       }
 *     ]
 *   })
 * )
 * export class TwitchModule {}
 * ```
 */
export function appTwitchModuleMetadata(config?: ProvideAppTwitchMetadataConfig): ModuleMetadata {
  const { imports, exports, providers } = config ?? {};

  return {
    imports: [ConfigModule, ...(imports ?? [])],
    exports: [TwitchApi, TwitchEventSubService, ...(exports ?? [])],
    providers: [
      {
        provide: TwitchServiceConfig,
        inject: [ConfigService],
        useFactory: twitchServiceConfigFactory
      },
      TwitchApi,
      TwitchEventSubService,
      ...(providers ?? [])
    ]
  };
}
