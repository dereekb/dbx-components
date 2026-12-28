import { type InjectionToken, type ModuleMetadata } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { type Maybe } from '@dereekb/util';
import { BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN, type BaseEditorTabServerActionsContext, EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN, editorTabServerActions, EditorTabServerActions, type EditorTabServerActionsContext } from './editortab.action.server';
import { type EditorTabServerActionsConfig, editorTabServerActionsConfig } from './editortab.config';

/**
 * NestJS injection token for the app's {@link EditorTabServerActionsConfig}.
 */
export const EDITOR_TAB_SERVER_ACTIONS_CONFIG_TOKEN: InjectionToken = 'EDITOR_TAB_SERVER_ACTIONS_CONFIG';

// MARK: Provider Factories
/**
 * Factory that assembles the full {@link EditorTabServerActionsContext}.
 *
 * @param context - The base context providing Firebase infrastructure and collections.
 * @param config - The times and limits.
 * @returns The fully assembled context.
 */
export function editorTabServerActionsContextFactory(context: BaseEditorTabServerActionsContext, config: EditorTabServerActionsConfig): EditorTabServerActionsContext {
  return { ...context, editorTabServerActionsConfig: config };
}

/**
 * Factory that creates an {@link EditorTabServerActions} instance from the assembled context.
 *
 * @param context - The fully assembled EditorTab server actions context.
 * @returns The server actions.
 */
export function editorTabServerActionsFactory(context: EditorTabServerActionsContext) {
  return editorTabServerActions(context);
}

// MARK: App EditorTab Model Module
export interface ProvideAppEditorTabMetadataConfig extends Pick<ModuleMetadata, 'imports' | 'exports' | 'providers'> {
  /**
   * The AppEditorTabModule requires the following dependencies in order to initialize properly:
   * - BaseEditorTabServerActionsContext (BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN)
   *
   * This module declaration makes it easier to import a module that exports those dependencies.
   */
  readonly dependencyModule?: Maybe<Required<ModuleMetadata>['imports']['0']>;
  /**
   * Times and limits that differ from `DEFAULT_EDITOR_TAB_SERVER_ACTIONS_CONFIG`.
   */
  readonly editorTabConfig?: Maybe<Partial<EditorTabServerActionsConfig>>;
}

/**
 * Convenience function used to generate ModuleMetadata for an app's EditorTabModule.
 *
 * By default this module exports:
 * - EditorTabServerActionsContext (EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN)
 * - EditorTabServerActions
 *
 * @param config - The module configuration.
 * @returns The assembled {@link ModuleMetadata} for the EditorTab module.
 */
export function appEditorTabModuleMetadata(config: ProvideAppEditorTabMetadataConfig): ModuleMetadata {
  const { dependencyModule, imports, exports, providers, editorTabConfig } = config;
  const dependencyModuleImport = dependencyModule ? [dependencyModule] : [];

  return {
    imports: [ConfigModule, ...dependencyModuleImport, ...(imports ?? [])],
    exports: [EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN, EditorTabServerActions, ...(exports ?? [])],
    providers: [
      {
        provide: EDITOR_TAB_SERVER_ACTIONS_CONFIG_TOKEN,
        useValue: editorTabServerActionsConfig(editorTabConfig)
      },
      {
        provide: EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN,
        useFactory: editorTabServerActionsContextFactory,
        inject: [BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN, EDITOR_TAB_SERVER_ACTIONS_CONFIG_TOKEN]
      },
      {
        provide: EditorTabServerActions,
        useFactory: editorTabServerActionsFactory,
        inject: [EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN]
      },
      ...(providers ?? [])
    ]
  };
}
