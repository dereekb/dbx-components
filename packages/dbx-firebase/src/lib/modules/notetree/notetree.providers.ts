import { type EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { AppNoteTreeConfigService, appNoteTreeConfigService, type NoteTreeConfig, noteTreeConfigRecord } from '@dereekb/firebase';

/**
 * Configuration for {@link provideDbxFirebaseNoteTreeConfigService}.
 *
 * Either the app's already-built service, or the configs to build one from. An app that exports a single registry —
 * the one its API also reads — should pass that, so the client and the server cannot drift apart.
 */
export interface ProvideDbxFirebaseNoteTreeConfigServiceConfig {
  readonly service?: AppNoteTreeConfigService;
  readonly configs?: readonly NoteTreeConfig[];
}

/**
 * Provides the app's {@link AppNoteTreeConfigService} to the client.
 *
 * The registry is pure data shared with the server: the same `NoteTreeConfig` list the API enforces tells the UI each
 * note type's mode, edit and delete policies, body length and period unit. `NoteTreeDocumentStore.noteTreeConfig$`
 * reads it.
 *
 * Optional. Without it `noteTreeConfig$` emits undefined and every other part of the NoteTree stores works as before.
 *
 * @param config - The service, or the configs to build one from.
 * @returns The environment providers.
 * @throws {Error} When neither a service nor any configs are given.
 *
 * @example
 * ```ts
 * providers: [provideDbxFirebaseNoteTreeConfigService({ configs: DEMO_NOTE_TREE_CONFIGS })]
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function provideDbxFirebaseNoteTreeConfigService(config: ProvideDbxFirebaseNoteTreeConfigServiceConfig): EnvironmentProviders {
  const { service, configs } = config;

  if (service == null && configs == null) {
    throw new Error('provideDbxFirebaseNoteTreeConfigService(): pass either a service or the configs to build one from.');
  }

  const useValue = service ?? appNoteTreeConfigService(noteTreeConfigRecord([...(configs as NoteTreeConfig[])]));

  return makeEnvironmentProviders([
    {
      provide: AppNoteTreeConfigService,
      useValue
    }
  ]);
}
