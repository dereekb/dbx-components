import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxInjectionComponent } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { MatIcon } from '@angular/material/icon';
import { of } from 'rxjs';
import { type DbxValueListItem } from '../list.view.value';
import { AbstractDbxValueListViewDirective } from '../list.view.value.directive';
import { AbstractDbxValueListViewItemComponent } from '../list.view.value.item.directive';
import { DbxValueListViewContentComponent, type DbxValueListViewConfig, DEFAULT_VALUE_LIST_VIEW_CONTENT_COMPONENT_TRACK_BY_FUNCTION } from '../list.view.value.component';
import { type DbxValueListItemGroup } from '../group/list.view.value.group';
import { flattenAccordionGroups } from '../accordion/list.accordion.view.component';
import { type DbxListSection } from './list.section';
import { DbxListSectionExpansionState } from './list.section.expansion';

// MARK: Config
/**
 * Appearance of a {@link DbxListSectionViewComponent}.
 *
 * - `flat`: sections are rows split by a divider (default).
 * - `outlined`: each section header is drawn as an outlined, rounded card with a gap between cards. The expanded content appears below the card, outside its border.
 * - `card`: like `outlined`, each section header is drawn as an outlined, rounded band with a clear background (it is a button, so it is taller, 48px by default), an all-caps title with the hint beside it, and the detail and chevron at the right. The expanded content appears below the band, outside its border. Matches the header of the `card` appearance of `dbxListTitleGroup`.
 */
export type DbxListSectionViewAppearance = 'flat' | 'outlined' | 'card';

/**
 * Configuration for a {@link DbxListSectionViewComponent}.
 *
 * The item component defaults to {@link DbxListSectionItemComponent}, and the values are mapped to items keyed by their section id.
 */
export interface DbxListSectionViewConfig<D = unknown> extends Omit<DbxValueListViewConfig<DbxListSection<D>>, 'componentClass' | 'mapValuesToItemValues'>, Partial<Pick<DbxValueListViewConfig<DbxListSection<D>>, 'componentClass' | 'mapValuesToItemValues'>> {
  /**
   * Whether more than one section can be open at a time. Defaults to true.
   */
  readonly multi?: Maybe<boolean>;
  /**
   * How the sections are drawn. Defaults to `'flat'`.
   */
  readonly appearance?: Maybe<DbxListSectionViewAppearance>;
}

/**
 * Full value list view config used by {@link DbxListSectionViewComponent}.
 */
export type DbxListSectionValueListViewConfig<D = unknown> = DbxValueListViewConfig<DbxListSection<D>> & Pick<DbxListSectionViewConfig<D>, 'multi' | 'appearance'>;

/**
 * Fills in the defaults of a {@link DbxListSectionViewConfig}.
 *
 * @param config - The section view config.
 * @returns The full value list view config used to render the sections.
 */
export function dbxListSectionViewValueListConfig<D>(config: DbxListSectionViewConfig<D>): DbxListSectionValueListViewConfig<D> {
  return {
    ...config,
    componentClass: config.componentClass ?? DbxListSectionItemComponent,
    mapValuesToItemValues: config.mapValuesToItemValues ?? ((sections) => of(sections.map((section) => ({ key: section.id, itemValue: section, disabled: section.disabled ?? undefined }))))
  };
}

// MARK: Item
let dbxListSectionItemComponentIdCounter = 0;

/**
 * Default item component of a {@link DbxListSectionViewComponent}. Renders a clickable section header and the section's content below it.
 *
 * The content is created right away and stays alive while collapsed; expanding/collapsing only shows or hides it.
 */
@Component({
  selector: 'dbx-list-section-item',
  template: `
    <button type="button" class="dbx-list-section-header" [attr.aria-expanded]="expandedSignal()" [attr.aria-controls]="contentId" [disabled]="disabledSignal()" (click)="toggle()">
      @if (sectionSignal().headerConfig; as headerConfig) {
        <div class="dbx-list-section-header-content">
          <dbx-injection [config]="headerConfig"></dbx-injection>
        </div>
      } @else {
        @if (sectionSignal().icon; as icon) {
          <mat-icon class="dbx-list-section-header-icon">{{ icon }}</mat-icon>
        }
        <span class="dbx-list-section-header-content">
          @if (sectionSignal().title; as title) {
            <span class="dbx-list-section-title">{{ title }}</span>
          }
          @if (sectionSignal().hint; as hint) {
            <span class="dbx-list-section-hint">{{ hint }}</span>
          }
        </span>
        @if (sectionSignal().detail; as detail) {
          <span class="dbx-list-section-detail">{{ detail }}</span>
        }
      }
      <mat-icon class="dbx-list-section-chevron">expand_more</mat-icon>
    </button>
    <div class="dbx-list-section-content" role="region" [id]="contentId" [class.dbx-list-section-content-hidden]="!expandedSignal()">
      <dbx-injection [config]="sectionSignal().contentConfig"></dbx-injection>
    </div>
  `,
  host: {
    class: 'dbx-list-section',
    '[class.dbx-list-section-expanded]': 'expandedSignal()',
    '[class.dbx-list-section-collapsed]': '!expandedSignal()',
    '[class.dbx-list-section-disabled]': 'disabledSignal()'
  },
  imports: [DbxInjectionComponent, MatIcon]
})
export class DbxListSectionItemComponent<D = unknown> extends AbstractDbxValueListViewItemComponent<DbxListSection<D>> {
  readonly expansionState = inject(DbxListSectionExpansionState);
  readonly contentId = `dbx-list-section-content-${dbxListSectionItemComponentIdCounter++}`;

  readonly sectionSignal = this.itemValueSignal;
  readonly sectionIdSignal = computed(() => this.sectionSignal().id);
  readonly expandedSignal = this.expansionState.isExpandedSignal(this.sectionIdSignal);
  readonly disabledSignal = computed(() => Boolean(this.itemSignal().disabled || this.sectionSignal().disabled));

  constructor() {
    super();

    effect(() => {
      const section = this.sectionSignal();
      untracked(() => this.expansionState.registerSection(section));
    });
  }

  toggle(): void {
    if (!this.disabledSignal()) {
      this.expansionState.toggle(this.sectionIdSignal());
    }
  }
}

// MARK: Content
/**
 * Content view of a {@link DbxListSectionViewComponent}. Renders each section item in order (with any outer group headers/footers) and holds the sections' expanded state.
 *
 * Does not use mat-accordion; each section's content is always created and is shown/hidden when the section is toggled.
 */
@Component({
  selector: 'dbx-list-section-view-content',
  template: `
    @for (entry of flatEntriesSignal(); track entry.trackId) {
      @switch (entry.type) {
        @case ('group-header') {
          <div class="dbx-list-view-group dbx-list-view-group-header" [class]="entry.cssClasses">
            <dbx-injection [config]="entry.headerConfig"></dbx-injection>
          </div>
        }
        @case ('item') {
          <dbx-injection [config]="entry.item.config"></dbx-injection>
        }
        @case ('separator') {
          <div class="dbx-list-view-item-separator">
            <dbx-injection [config]="entry.separatorConfig"></dbx-injection>
          </div>
        }
        @case ('group-footer') {
          <div class="dbx-list-view-group dbx-list-view-group-footer">
            <dbx-injection [config]="entry.footerConfig"></dbx-injection>
          </div>
        }
      }
    }
  `,
  host: {
    class: 'dbx-list-section-view',
    '[class.dbx-list-sticky-headers]': 'stickyHeaders()',
    '[class.dbx-list-section-view-outlined]': "appearance() === 'outlined'",
    '[class.dbx-list-section-view-card]': "appearance() === 'card'"
  },
  providers: [DbxListSectionExpansionState],
  imports: [DbxInjectionComponent]
})
export class DbxListSectionViewContentComponent<D = unknown, I extends DbxValueListItem<DbxListSection<D>> = DbxValueListItem<DbxListSection<D>>> extends DbxValueListViewContentComponent<DbxListSection<D>, I> {
  readonly expansionState = inject(DbxListSectionExpansionState);

  readonly multi = input<Maybe<boolean>>();
  readonly appearance = input<Maybe<DbxListSectionViewAppearance>>();

  readonly trackByFunctionSignal = toSignal(this.trackBy$, { initialValue: DEFAULT_VALUE_LIST_VIEW_CONTENT_COMPONENT_TRACK_BY_FUNCTION });

  readonly flatEntriesSignal = computed(() => {
    const groups = this.groupsSignal() ?? [];
    const trackByFn = this.trackByFunctionSignal();
    return flattenAccordionGroups<DbxListSection<D>, I>(groups as DbxValueListItemGroup<unknown, DbxListSection<D>, I>[], trackByFn, this.separatorConfig());
  });

  constructor() {
    super();

    effect(() => {
      const multi = this.multi();
      untracked(() => this.expansionState.setMulti(multi));
    });
  }
}

// MARK: View
/**
 * Renders a list of {@link DbxListSection}s. Each section has a header that expands/collapses its content when clicked, and the content
 * is an injected component — typically an inner dbx-list with the section's values.
 *
 * Requires a parent {@link DbxListView} context. For a ready-made list, use `dbx-list-section-list`.
 *
 * @dbxWebComponent
 * @dbxWebSlug list-section-view
 * @dbxWebCategory list
 * @dbxWebRelated list, list-view, list-accordion-view
 * @dbxWebSkillRefs dbx__ref__dbx-component-patterns
 * @dbxWebMinimalExample ```html
 * <dbx-list-section-view [config]="sectionViewConfig"></dbx-list-section-view>
 * ```
 *
 * @example
 * ```html
 * <dbx-list-section-view [config]="{ multi: false, appearance: 'outlined' }"></dbx-list-section-view>
 * ```
 */
@Component({
  selector: 'dbx-list-section-view',
  template: `
    <dbx-list-section-view-content [items]="itemsSignal()" [multi]="config().multi" [appearance]="config().appearance" [emitAllClicks]="config().emitAllClicks" [stickyHeaders]="config().stickyHeaders ?? false" [separatorConfig]="config().separatorConfig"></dbx-list-section-view-content>
  `,
  imports: [DbxListSectionViewContentComponent]
})
export class DbxListSectionViewComponent<D = unknown> extends AbstractDbxValueListViewDirective<DbxListSection<D>, DbxValueListItem<DbxListSection<D>>, unknown, DbxListSectionValueListViewConfig<D>> {}
