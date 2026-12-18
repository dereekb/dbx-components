import { type InjectionToken, type ModuleMetadata } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { type Maybe } from '@dereekb/util';
import { AppNoteTreeConfigService, appNoteTreeConfigService, type NoteTreeConfig, noteTreeConfigRecord } from '@dereekb/firebase';
import { BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN, type BaseNoteTreeServerActionsContext, NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN, noteTreeServerActions, NoteTreeServerActions, type NoteTreeServerActionsContext } from './notetree.action.server';
import { type NoteTreeServerConfig, noteTreeServerConfigRecord } from './notetree.config';

/**
 * NestJS injection token for the app's `NoteTreeConfig[]` registry.
 *
 * Apps bind this token via {@link appNoteTreeModuleMetadata} by passing `noteTreeConfigs`.
 */
export const NOTE_TREE_CONFIGS_TOKEN: InjectionToken = 'NOTE_TREE_CONFIGS';

/**
 * NestJS injection token for the app's `NoteTreeServerConfig[]`, built by `noteTreeServerConfigsFactory`.
 */
export const NOTE_TREE_SERVER_CONFIGS_TOKEN: InjectionToken = 'NOTE_TREE_SERVER_CONFIGS';

// MARK: Provider Factories
/**
 * Factory that builds the app's {@link AppNoteTreeConfigService} from its registered configs.
 *
 * @param noteTreeConfigs - The app's tree configs.
 * @returns The service.
 */
export function appNoteTreeConfigServiceFactory(noteTreeConfigs: NoteTreeConfig[]): AppNoteTreeConfigService {
  return appNoteTreeConfigService(noteTreeConfigRecord(noteTreeConfigs));
}

/**
 * Factory that assembles the full {@link NoteTreeServerActionsContext}.
 *
 * @param context - The base context providing Firebase infrastructure and collections.
 * @param appNoteTreeConfigServiceInstance - The app's tree config service.
 * @param serverConfigs - The app's server hooks, one per registered tree config.
 * @returns The fully assembled context.
 * @throws {Error} When the server configs do not match the registered tree configs one-to-one.
 */
export function noteTreeServerActionsContextFactory(context: BaseNoteTreeServerActionsContext, appNoteTreeConfigServiceInstance: AppNoteTreeConfigService, serverConfigs: NoteTreeServerConfig[]): NoteTreeServerActionsContext {
  return {
    ...context,
    appNoteTreeConfigService: appNoteTreeConfigServiceInstance,
    noteTreeServerConfigRecord: noteTreeServerConfigRecord({ serverConfigs, appNoteTreeConfigService: appNoteTreeConfigServiceInstance })
  };
}

/**
 * Factory that creates a {@link NoteTreeServerActions} instance from the assembled context.
 *
 * @param context - The fully assembled NoteTree server actions context.
 * @returns The server actions.
 */
export function noteTreeServerActionsFactory(context: NoteTreeServerActionsContext) {
  return noteTreeServerActions(context);
}

// MARK: App NoteTree Model Module
export interface ProvideAppNoteTreeMetadataConfig<C extends BaseNoteTreeServerActionsContext = BaseNoteTreeServerActionsContext> extends Pick<ModuleMetadata, 'imports' | 'exports' | 'providers'> {
  /**
   * The AppNoteTreeModule requires the following dependencies in order to initialize properly:
   * - BaseNoteTreeServerActionsContext (BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN)
   *
   * This module declaration makes it easier to import a module that exports those dependencies.
   */
  readonly dependencyModule?: Maybe<Required<ModuleMetadata>['imports']['0']>;
  /**
   * The app's tree configs. Bound to {@link NOTE_TREE_CONFIGS_TOKEN}.
   */
  readonly noteTreeConfigs: NoteTreeConfig[];
  /**
   * Builds the server hooks, one per tree config. Receives the base context, so the hooks can read the app's own
   * collections when the app's base context provides them.
   */
  readonly noteTreeServerConfigsFactory: (context: C) => NoteTreeServerConfig[];
}

/**
 * Convenience function used to generate ModuleMetadata for an app's NoteTreeModule.
 *
 * By default this module exports:
 * - NoteTreeServerActionsContext (NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN)
 * - NoteTreeServerActions
 * - AppNoteTreeConfigService
 *
 * @param config - The module configuration.
 * @returns The assembled {@link ModuleMetadata} for the NoteTree module.
 */
export function appNoteTreeModuleMetadata<C extends BaseNoteTreeServerActionsContext = BaseNoteTreeServerActionsContext>(config: ProvideAppNoteTreeMetadataConfig<C>): ModuleMetadata {
  const { dependencyModule, imports, exports, providers, noteTreeConfigs, noteTreeServerConfigsFactory } = config;
  const dependencyModuleImport = dependencyModule ? [dependencyModule] : [];

  return {
    imports: [ConfigModule, ...dependencyModuleImport, ...(imports ?? [])],
    exports: [NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN, NoteTreeServerActions, AppNoteTreeConfigService, ...(exports ?? [])],
    providers: [
      {
        provide: NOTE_TREE_CONFIGS_TOKEN,
        useValue: noteTreeConfigs
      },
      {
        provide: NOTE_TREE_SERVER_CONFIGS_TOKEN,
        useFactory: noteTreeServerConfigsFactory,
        inject: [BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN]
      },
      {
        provide: AppNoteTreeConfigService,
        useFactory: appNoteTreeConfigServiceFactory,
        inject: [NOTE_TREE_CONFIGS_TOKEN]
      },
      {
        provide: NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN,
        useFactory: noteTreeServerActionsContextFactory,
        inject: [BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN, AppNoteTreeConfigService, NOTE_TREE_SERVER_CONFIGS_TOKEN]
      },
      {
        provide: NoteTreeServerActions,
        useFactory: noteTreeServerActionsFactory,
        inject: [NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN]
      },
      ...(providers ?? [])
    ]
  };
}
