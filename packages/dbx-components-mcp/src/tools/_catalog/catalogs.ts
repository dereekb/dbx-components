/**
 * The catalogs of the server.
 *
 * Lists that are read from an app folder the caller names (routes, fixtures, API
 * calls, assets) are not in here: they stay with their own tools.
 */
import {
  type ActionRegistry,
  type AuthRegistry,
  type CssUtilityRegistry,
  type DbxDocsUiExamplesRegistry,
  type FilterRegistry,
  type ForgeFieldRegistry,
  type LoadedPackageRef,
  type ModelSnapshotFieldRegistry,
  type PipeRegistry,
  type SemanticTypeRegistry,
  type TokenRegistry,
  type UiComponentRegistry,
  type UtilRegistry
} from '@dereekb/dbx-cli';
import type { ModelFirebaseIndexRegistry } from '@dereekb/dbx-cli/firestore-indexes';
import { type Maybe } from '@dereekb/util';
import { createActionExampleCatalog } from '../action-examples.tool.js';
import { createModelArchetypeCatalog } from '../archetype-lookup.tool.js';
import { createArtifactCatalog } from '../artifact-file-convention.tool.js';
import { createAuthClaimCatalog } from '../auth-claim-lookup.tool.js';
import { createAuthRoleCatalog } from '../auth-role-lookup.tool.js';
import { createAuthScopeCatalog } from '../auth-scope-lookup.tool.js';
import { createCssUtilityCatalog } from '../css-class-lookup.tool.js';
import { createCssTokenCatalog } from '../css-token-lookup/index.js';
import { createRuleCatalog } from '../explain-rule.tool.js';
import { createFormExampleCatalog } from '../form-examples.tool.js';
import { createActionCatalog } from '../lookup-action.tool.js';
import { createFilterCatalog } from '../lookup-filter.tool.js';
import { createFormCatalog } from '../lookup-form.tool.js';
import { createModelFirebaseIndexCatalog } from '../lookup-model-firebase-index.tool.js';
import { createModelSnapshotFieldCatalog } from '../lookup-model-snapshot-field.tool.js';
import { createModelCatalog } from '../lookup-model.tool.js';
import { createPipeCatalog } from '../lookup-pipe.tool.js';
import { createUiCatalog } from '../lookup-ui.tool.js';
import { createUtilCatalog } from '../lookup-util.tool.js';
import { createSemanticTypeCatalog } from '../semantic-type-lookup.formatter.js';
import { createUiExampleCatalog } from '../ui-examples.tool.js';
import { type DbxCatalog } from './catalog.js';
import { createGuideCatalog } from './guide-catalog.js';

/**
 * Input to {@link createDbxCatalogs}. The catalog of a missing registry is left out.
 */
export interface CreateDbxCatalogsInput {
  readonly semanticTypeRegistry?: Maybe<SemanticTypeRegistry>;
  readonly forgeFieldRegistry?: Maybe<ForgeFieldRegistry>;
  readonly pipeRegistry?: Maybe<PipeRegistry>;
  readonly utilRegistry?: Maybe<UtilRegistry>;
  readonly modelSnapshotFieldRegistry?: Maybe<ModelSnapshotFieldRegistry>;
  readonly modelFirebaseIndexRegistry?: Maybe<ModelFirebaseIndexRegistry>;
  readonly uiComponentRegistry?: Maybe<UiComponentRegistry>;
  readonly dbxDocsUiExamplesRegistry?: Maybe<DbxDocsUiExamplesRegistry>;
  readonly actionRegistry?: Maybe<ActionRegistry>;
  readonly filterRegistry?: Maybe<FilterRegistry>;
  readonly tokenRegistry?: Maybe<TokenRegistry>;
  readonly cssUtilityRegistry?: Maybe<CssUtilityRegistry>;
  readonly authRegistry?: Maybe<AuthRegistry>;
  readonly packageRefs?: Maybe<readonly LoadedPackageRef[]>;
  /**
   * Root of the workspace whose own models are listed. Defaults to the working directory.
   */
  readonly cwd?: Maybe<string>;
}

/**
 * Lists every catalog there is data for. Nothing is read until a catalog is used.
 *
 * @param input - The loaded registries.
 * @returns The catalogs. When hits of two catalogs are equally good, the earlier catalog comes first.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createDbxCatalogs(input: CreateDbxCatalogsInput): readonly DbxCatalog[] {
  function forRegistry<T>(registry: Maybe<T>, ...factories: readonly ((registry: T) => DbxCatalog)[]): readonly DbxCatalog[] {
    return registry == null ? [] : factories.map((factory) => factory(registry));
  }

  return [
    ...forRegistry(input.forgeFieldRegistry, createFormCatalog),
    createFormExampleCatalog(),
    ...forRegistry(input.uiComponentRegistry, createUiCatalog),
    createUiExampleCatalog(input.dbxDocsUiExamplesRegistry),
    createModelCatalog(input.cwd ?? process.cwd()),
    ...forRegistry(input.modelSnapshotFieldRegistry, createModelSnapshotFieldCatalog),
    ...forRegistry(input.modelFirebaseIndexRegistry, createModelFirebaseIndexCatalog),
    createModelArchetypeCatalog(),
    ...forRegistry(input.actionRegistry, createActionCatalog),
    createActionExampleCatalog(),
    ...forRegistry(input.filterRegistry, createFilterCatalog),
    ...forRegistry(input.pipeRegistry, createPipeCatalog),
    ...forRegistry(input.utilRegistry, createUtilCatalog),
    ...forRegistry(input.semanticTypeRegistry, createSemanticTypeCatalog),
    ...forRegistry(input.tokenRegistry, createCssTokenCatalog),
    ...forRegistry(input.cssUtilityRegistry, createCssUtilityCatalog),
    ...forRegistry(input.authRegistry, createAuthClaimCatalog, createAuthRoleCatalog, createAuthScopeCatalog),
    createArtifactCatalog(),
    createRuleCatalog(),
    ...forRegistry(input.packageRefs, createGuideCatalog)
  ];
}
