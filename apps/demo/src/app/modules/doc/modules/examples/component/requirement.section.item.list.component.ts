import { Component, computed, inject, Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { map, of } from 'rxjs';
import { successResult } from '@dereekb/rxjs';
import {
  AbstractDbxListAccordionViewDirective,
  AbstractDbxListWrapperDirective,
  AbstractDbxValueListViewItemComponent,
  DbxAccordionHeaderHeightDirective,
  DbxChipDirective,
  DbxListAccordionViewComponentImportsModule,
  DbxListTitleGroupDirective,
  DbxListWrapperComponentImportsModule,
  type DbxValueListAccordionViewConfig,
  DEFAULT_DBX_LIST_ACCORDION_VIEW_COMPONENT_CONFIGURATION_TEMPLATE,
  DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  injectDbxListSectionContentContext,
  provideDbxListView
} from '@dereekb/dbx-web';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionPanel, MatExpansionPanelContent, MatExpansionPanelHeader, MatExpansionPanelTitle } from '@angular/material/expansion';
import {
  isRequirementDone,
  makeRequirementSectionItemValues,
  REQUIREMENT_SECTION_DATA,
  REQUIREMENT_STATUS_DATA,
  REQUIREMENT_STATUS_LIST_GROUP_DELEGATE,
  type RequirementSectionItemValue,
  type RequirementSectionItemValueWithSelection,
  type RequirementSectionKey,
  type RequirementStatus,
  requirementSectionKey
} from './requirement.section.item.list';

// MARK: State
/**
 * Holds the requirements of the requirements-by-section example. Provided on the example component, so the rows inside each
 * section (created within the example's tree) inject the same instance.
 */
@Injectable()
export class DocRequirementSectionExampleState {
  private readonly _valuesSignal = signal<RequirementSectionItemValue[]>(makeRequirementSectionItemValues());

  readonly valuesSignal = this._valuesSignal.asReadonly();
  readonly values$ = toObservable(this.valuesSignal);

  readonly totalSignal = computed(() => this.valuesSignal().length);
  readonly completedSignal = computed(() => this.valuesSignal().filter(isRequirementDone).length);
  readonly handledSignal = computed(() => this.valuesSignal().filter((x) => x.status === 'handled').length);
  readonly progressPercentSignal = computed(() => {
    const completed = this.completedSignal();
    const total = this.totalSignal();
    return total > 0 ? Math.round((completed / total) * 100) : 0;
  });

  setStatus(id: string, status: RequirementStatus): void {
    this._valuesSignal.update((values) => values.map((x) => (x.id === id ? { ...x, status } : x)));
  }

  /**
   * Completes the first unfinished requirement, in section order.
   */
  completeNext(): void {
    const next = this.valuesSignal()
      .filter((x) => !isRequirementDone(x))
      .sort((a, b) => REQUIREMENT_SECTION_DATA[requirementSectionKey(a)].sort - REQUIREMENT_SECTION_DATA[requirementSectionKey(b)].sort)[0];

    if (next) {
      this.setStatus(next.id, 'complete');
    }
  }

  reset(): void {
    this._valuesSignal.set(makeRequirementSectionItemValues());
  }
}

// MARK: Inner List
/**
 * Accordion list of the requirements in one section. Pair it with `[dbxListTitleGroup]` to group the rows by status.
 *
 * The host adds `dbx-list-auto-height`, so the list sizes to its rows and only the page scrolls.
 */
@Component({
  selector: 'doc-requirement-item-list',
  template: DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  imports: [DbxListWrapperComponentImportsModule],
  host: {
    class: 'dbx-list-auto-height'
  }
})
export class DocRequirementItemListComponent extends AbstractDbxListWrapperDirective<RequirementSectionItemValue> {
  constructor() {
    super({
      componentClass: DocRequirementItemListViewComponent,
      defaultSelectionMode: 'view'
    });
  }
}

@Component({
  selector: 'doc-requirement-item-list-view',
  template: DEFAULT_DBX_LIST_ACCORDION_VIEW_COMPONENT_CONFIGURATION_TEMPLATE,
  providers: provideDbxListView(DocRequirementItemListViewComponent),
  imports: [DbxListAccordionViewComponentImportsModule]
})
export class DocRequirementItemListViewComponent extends AbstractDbxListAccordionViewDirective<RequirementSectionItemValue> {
  readonly config: DbxValueListAccordionViewConfig<RequirementSectionItemValueWithSelection> = {
    componentClass: DocRequirementItemListItemComponent,
    mapValuesToItemValues: (x) => of(x.map((y) => ({ ...y, key: y.id, itemValue: y }))),
    multi: false
  };
}

/**
 * Expansion panel of one requirement. The header shows the name and a status chip; the body shows the description and
 * buttons that change the status through {@link DocRequirementSectionExampleState}.
 */
@Component({
  selector: 'doc-requirement-item-list-item',
  template: `
    <mat-expansion-panel [dbxAccordionHeaderHeight] [heightText]="nameSignal()" [heightTextLineLength]="40">
      <mat-expansion-panel-header>
        <mat-panel-title>
          <div class="dbx-flex-bar dbx-flex-fill">
            <span class="dbx-flex-fill">{{ nameSignal() }}</span>
            <dbx-chip [color]="statusDataSignal().color" [small]="true">{{ statusDataSignal().title }}</dbx-chip>
          </div>
        </mat-panel-title>
      </mat-expansion-panel-header>
      <ng-template matExpansionPanelContent>
        <p class="dbx-mt0">{{ descriptionSignal() }}</p>
        <div class="dbx-button-wrap-group">
          <button mat-flat-button [disabled]="doneSignal()" (click)="markComplete()">Mark complete</button>
          <button mat-stroked-button [disabled]="statusSignal() === 'action_required'" (click)="flagActionRequired()">Flag action required</button>
        </div>
      </ng-template>
    </mat-expansion-panel>
  `,
  imports: [MatExpansionPanel, MatExpansionPanelHeader, MatExpansionPanelTitle, MatExpansionPanelContent, MatButtonModule, DbxAccordionHeaderHeightDirective, DbxChipDirective]
})
export class DocRequirementItemListItemComponent extends AbstractDbxValueListViewItemComponent<RequirementSectionItemValue> {
  private readonly _state = inject(DocRequirementSectionExampleState);

  readonly nameSignal = computed(() => this.itemValueSignal().name);
  readonly descriptionSignal = computed(() => this.itemValueSignal().description);
  readonly statusSignal = computed(() => this.itemValueSignal().status);
  readonly statusDataSignal = computed(() => REQUIREMENT_STATUS_DATA[this.statusSignal()]);
  readonly doneSignal = computed(() => isRequirementDone(this.itemValueSignal()));

  markComplete(): void {
    this._state.setStatus(this.itemValueSignal().id, 'complete');
  }

  flagActionRequired(): void {
    this._state.setStatus(this.itemValueSignal().id, 'action_required');
  }
}

// MARK: Section Content
/**
 * Content of one requirements section. Reads the section's values from the section content context and renders them in a
 * status-grouped accordion list.
 *
 * Created once per section; the values update in place as requirements change status.
 */
@Component({
  selector: 'doc-requirement-section-content',
  template: `
    <doc-requirement-item-list [dbxListTitleGroup]="statusGroupDelegate" [state]="state$"></doc-requirement-item-list>
  `,
  imports: [DocRequirementItemListComponent, DbxListTitleGroupDirective]
})
export class DocRequirementSectionContentComponent {
  readonly context = injectDbxListSectionContentContext<RequirementSectionItemValue, RequirementSectionKey>();
  readonly statusGroupDelegate = REQUIREMENT_STATUS_LIST_GROUP_DELEGATE;
  readonly state$ = this.context.values$.pipe(map((x) => successResult(x)));
}
