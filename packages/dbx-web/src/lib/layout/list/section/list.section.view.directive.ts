import { Component, computed, Directive, inject, input, NgModule } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { AbstractDbxListViewDirective } from '../list.view.directive';
import { provideDbxListView } from '../list.view';
import { AbstractDbxListWrapperDirective, DbxListWrapperComponentImportsModule, DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE } from '../list.directive';
import { type DbxListSection } from './list.section';
import { DbxListSectionViewComponent, type DbxListSectionValueListViewConfig, type DbxListSectionViewAppearance, type DbxListSectionViewConfig, dbxListSectionViewValueListConfig } from './list.section.view.component';

/**
 * Default template string for section list view components. Renders a `dbx-list-section-view` with a `config` binding.
 */
export const DEFAULT_DBX_LIST_SECTION_VIEW_COMPONENT_CONFIGURATION_TEMPLATE = '<dbx-list-section-view [config]="config"></dbx-list-section-view>';

export const DBX_LIST_SECTION_VIEW_COMPONENT_IMPORTS_AND_EXPORTS = [DbxListSectionViewComponent];

/**
 * Convenience module that imports and exports {@link DbxListSectionViewComponent}.
 */
@NgModule({
  exports: DBX_LIST_SECTION_VIEW_COMPONENT_IMPORTS_AND_EXPORTS,
  imports: DBX_LIST_SECTION_VIEW_COMPONENT_IMPORTS_AND_EXPORTS
})
export class DbxListSectionViewComponentImportsModule {}

/**
 * Abstract base directive for section list views. Extend this to build a custom section list view with its own {@link DbxListSectionViewConfig}.
 */
@Directive()
export abstract class AbstractDbxListSectionViewDirective<D = unknown> extends AbstractDbxListViewDirective<DbxListSection<D>> {
  abstract readonly config: DbxListSectionValueListViewConfig<D>;
}

// MARK: Ready-made List
/**
 * Ready-made list of {@link DbxListSection}s. Pass the sections as the list's `state`.
 *
 * Each section's header expands/collapses its content. The contents are all created up front and stay alive while collapsed.
 *
 * @dbxWebComponent
 * @dbxWebSlug list-section-list
 * @dbxWebCategory list
 * @dbxWebRelated list-section-view, list
 * @dbxWebSkillRefs dbx__ref__dbx-component-patterns
 * @dbxWebMinimalExample ```html
 * <dbx-list-section-list [state]="sectionsState$"></dbx-list-section-list>
 * ```
 *
 * @example
 * ```html
 * <dbx-list-section-list [state]="sectionsState$" [multi]="false" appearance="outlined"></dbx-list-section-list>
 * ```
 */
@Component({
  selector: 'dbx-list-section-list',
  template: DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  imports: [DbxListWrapperComponentImportsModule]
})
export class DbxListSectionListComponent<D = unknown> extends AbstractDbxListWrapperDirective<DbxListSection<D>> {
  /**
   * Whether more than one section can be open at a time. Defaults to true.
   */
  readonly multi = input<Maybe<boolean>>();

  /**
   * How the sections are drawn. Defaults to `'flat'`.
   */
  readonly appearance = input<Maybe<DbxListSectionViewAppearance>>();

  constructor() {
    super({
      componentClass: DbxListSectionListViewComponent,
      defaultSelectionMode: 'view'
    });
  }
}

/**
 * View used by {@link DbxListSectionListComponent}.
 */
@Component({
  selector: 'dbx-list-section-list-view',
  template: '<dbx-list-section-view [config]="configSignal()"></dbx-list-section-view>',
  providers: provideDbxListView(DbxListSectionListViewComponent),
  imports: [DbxListSectionViewComponent]
})
export class DbxListSectionListViewComponent<D = unknown> extends AbstractDbxListViewDirective<DbxListSection<D>> {
  private readonly _sectionList = inject(DbxListSectionListComponent, { optional: true });

  readonly configSignal = computed(() => {
    const config: DbxListSectionViewConfig<D> = { multi: this._sectionList?.multi(), appearance: this._sectionList?.appearance() };
    return dbxListSectionViewValueListConfig<D>(config);
  });
}
