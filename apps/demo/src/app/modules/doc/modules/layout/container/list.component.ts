import { type ClickableAnchor, completeOnDestroy } from '@dereekb/dbx-core';
import {
  listItemModifier,
  type ListItemModifier,
  type ListSelectionState,
  type AnchorForValueFunction,
  type DbxValueListGridItemViewGridSizeConfig,
  type DbxListSelectionMode,
  type DbxValueListItemDecisionFunction,
  dbxValueListItemDecisionFunction,
  type DbxListTitleGroupTitleDelegate,
  DbxContentContainerDirective,
  DbxContentDirective,
  DbxButtonSpacerDirective,
  DbxValueListGridSizeDirective,
  DbxValueListItemModifierDirective,
  DbxListItemAnchorModifierDirective,
  DbxListItemIsSelectedModifierDirective,
  DbxListItemDisableRippleModifierDirective,
  DbxListItemSingleSelectionModifierDirective,
  DbxListTitleGroupDirective,
  DbxListDragDropDirective,
  DbxListEmptyContentComponent,
  DbxListSectionListComponent,
  type DbxListSection
} from '@dereekb/dbx-web';
import { type CustomDocValue, DocCustomItemListComponent } from './../component/item.list.custom.component';
import { type ListLoadingState, mapLoadingStateResults, successResult, beginLoading } from '@dereekb/rxjs';
import { BehaviorSubject, map, switchMap, startWith, type Observable, delay, of } from 'rxjs';
import { ChangeDetectorRef, Component, type OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type DocValue, type DocValueWithSelection, makeDocValues } from '../component/item.list';
import { type Maybe, takeFront } from '@dereekb/util';
import { pascalCase } from 'change-case-all';
import { DocFeatureLayoutComponent } from '../../shared/component/feature.layout.component';
import { DocFeatureExampleComponent } from '../../shared/component/feature.example.component';
import { MatButton } from '@angular/material/button';

import { JsonPipe } from '@angular/common';
import { DocItemListComponent } from '../component/item.list.component';
import { DocSelectionItemListComponent } from '../component/item.list.selection.component';
import { DocItemListGridComponent } from '../component/item.list.grid.component';
import { DocItemListAccordionComponent } from '../component/item.list.accordion.component';
import { docItemSectionsFactory } from '../component/item.list.section.component';

@Component({
  templateUrl: './list.component.html',
  imports: [
    DbxContentContainerDirective,
    DbxContentDirective,
    DocFeatureLayoutComponent,
    DocFeatureExampleComponent,
    MatButton,
    DbxButtonSpacerDirective,
    DocItemListComponent,
    DocItemListGridComponent,
    DocItemListAccordionComponent,
    DbxListSectionListComponent,
    DocSelectionItemListComponent,
    DocCustomItemListComponent,
    DbxValueListGridSizeDirective,
    DbxValueListItemModifierDirective,
    DbxListItemAnchorModifierDirective,
    DbxListItemIsSelectedModifierDirective,
    DbxListItemDisableRippleModifierDirective,
    DbxListItemSingleSelectionModifierDirective,
    DbxListTitleGroupDirective,
    DbxListDragDropDirective,
    DbxListEmptyContentComponent,
    JsonPipe
  ]
})
export class DocLayoutListComponent implements OnInit {
  readonly cdRef = inject(ChangeDetectorRef);

  readonly numberToLoadPerUpdate = 50;

  clickedItem?: CustomDocValue;
  clickedItemPlain?: CustomDocValue;

  selectionState?: ListSelectionState<DocValue>;

  private _values = completeOnDestroy(new BehaviorSubject<DocValue[]>([]));
  private _selectionMode = completeOnDestroy(new BehaviorSubject<Maybe<DbxListSelectionMode>>('view'));

  readonly selectionMode$ = this._selectionMode.asObservable();
  readonly selectionModeSignal = toSignal(this.selectionMode$, { initialValue: 'view' as Maybe<DbxListSelectionMode> });

  readonly state$: Observable<ListLoadingState<DocValue>> = this._values.pipe(
    switchMap((x) => {
      return of(successResult(x)).pipe(delay(Math.random() * 500 + 500), startWith<ListLoadingState<DocValue>>({ loading: true, value: takeFront(x, x.length - this.numberToLoadPerUpdate) }));
    })
  );

  readonly stateWithSelection$: Observable<ListLoadingState<DocValueWithSelection>> = this.state$.pipe(
    map((x) =>
      mapLoadingStateResults(x, {
        mapValue: (values) =>
          values.map((x: DocValue) => {
            const item: DocValueWithSelection = { ...x, selected: Math.random() > 0.5, key: x.name, disabled: Math.random() > 0.8 };
            return item;
          })
      })
    )
  );

  readonly stateWithAnchors$: Observable<ListLoadingState<CustomDocValue>> = this.state$.pipe(
    map((x) =>
      mapLoadingStateResults(x, {
        mapValue: (values) =>
          values.map((x, i) => {
            const n = i % 4;
            let anchor: Maybe<ClickableAnchor>;
            const disabled = Math.random() > 0.5;

            if (n === 0) {
              // only plain anchors pass through their clicks to item clicked.
              anchor = {};
            } else if (n === 1) {
              anchor = {
                onClick: () => {
                  this.clickedItem = x;
                  this.cdRef.detectChanges();
                }
              };
            } else if (n === 2) {
              anchor = {
                ref: '.',
                target: '_'
              };
            } else {
              anchor = {
                url: 'https://github.com/dereekb/dbx-components',
                target: '_'
              };
            }

            return { ...x, disabled, anchor };
          })
      })
    )
  );

  readonly sectionDocValues = makeDocValues(24);
  readonly sectionsState$: Observable<ListLoadingState<DbxListSection>> = of(successResult(docItemSectionsFactory()(this.sectionDocValues)));
  readonly singleSectionsState$: Observable<ListLoadingState<DbxListSection>> = of(successResult(docItemSectionsFactory()(this.sectionDocValues)));

  readonly statePermanentlyLoading$: Observable<ListLoadingState<any>> = of(beginLoading());
  readonly stateWithNonEmptyResult$: Observable<ListLoadingState<DocValue>> = of(
    successResult<DocValue[]>([
      { name: 'A', icon: 'warning' },
      { name: 'B', icon: 'person' }
    ])
  );

  readonly statePermanentlyLoadingWithEmptyResult$: Observable<ListLoadingState<any>> = of({ ...successResult([]), ...beginLoading() });
  readonly statePermanentlyLoadingAfterEmptyResult$: Observable<ListLoadingState<any>> = this.statePermanentlyLoading$.pipe(startWith(successResult([])));
  readonly statePermanentlyLoadingAfterNonEmptyResult$: Observable<ListLoadingState<DocValue>> = of({
    ...successResult<DocValue[]>([
      { name: 'A', icon: 'warning' },
      { name: 'B', icon: 'person' }
    ]),
    ...beginLoading()
  });
  readonly statePermanentlyLoadingAfterEmptyResultWithEmptyValue$: Observable<ListLoadingState<any>> = this.statePermanentlyLoadingWithEmptyResult$.pipe(startWith(successResult([])));
  readonly emptyResult$: Observable<ListLoadingState<any>> = of(successResult([]));

  readonly staticState$: Observable<ListLoadingState<DocValue>> = of(successResult(this.makeValues()));

  readonly dragDropListValues = signal<DocValue[]>(makeDocValues(20));
  readonly dragDropListStateSignal = computed(() => successResult(this.dragDropListValues()));
  readonly dragDropGridValues = signal<DocValue[]>(makeDocValues(20));
  readonly dragDropGridStateSignal = computed(() => successResult(this.dragDropGridValues()));
  readonly dragDropGridDisabled = signal(false);

  readonly count$ = this.state$.pipe(map((x) => x.value?.length ?? 0));
  readonly countSignal = toSignal(this.count$, { initialValue: 0 });

  clickedModifiedAnchorItem?: CustomDocValue;

  readonly inputDbxListItemModifier: ListItemModifier<CustomDocValue> = listItemModifier('test', (item) => {
    item.anchor = {
      onClick: () => {
        this.clickedModifiedAnchorItem = item.itemValue;
        this.cdRef.detectChanges();
      }
    };
  });

  makeClickAnchor: AnchorForValueFunction<CustomDocValue> = (itemValue) => {
    return {
      onClick: () => {
        this.clickedModifiedAnchorItem = itemValue;
        this.cdRef.detectChanges();
      }
    };
  };

  readonly isSelectedModifierFunction: DbxValueListItemDecisionFunction<DocValue> = dbxValueListItemDecisionFunction((_value: DocValue) => {
    return true; // all are selected.
  });

  readonly customGridSize: Partial<DbxValueListGridItemViewGridSizeConfig> = {
    columns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: '25px'
  };

  readonly docValueGroupDelegate: DbxListTitleGroupTitleDelegate<DocValue, string> = {
    groupValueForItem: (item) => item.itemValue.icon,
    dataForGroupValue: (value, items) => ({
      title: pascalCase(value) + ' Group',
      icon: value,
      value,
      hint: `Items with the "${value}" icon (${items.length} items).`
    }),
    sortGroupsByData: (a, b) => a.value.localeCompare(b.value)
  };

  readonly dbxListTitleGroupDelegate: DbxListTitleGroupTitleDelegate<CustomDocValue, 'click' | 'ref' | 'url' | 'plain' | 'none'> = {
    groupValueForItem: (item) => {
      const anchor = item.anchor;
      let result: 'click' | 'ref' | 'url' | 'plain' | 'none' = 'none';

      if (anchor) {
        if (anchor.url) {
          result = 'url';
        } else if (anchor.ref) {
          result = 'ref';
        } else if (anchor.onClick) {
          result = 'click';
        } else {
          result = 'plain';
        }
      }

      return result;
    },
    dataForGroupValue: (value, _items) => ({
      title: pascalCase(value) + ' Group',
      icon: value === 'plain' ? undefined : 'group_work',
      value,
      hint: `This is the subtitle text/"hint" for this (${value}) group. It can be configured as needed.`
    }),
    sortGroupsByData: (a, b) => {
      return a.value.localeCompare(b.value);
    }
  };

  /**
   * Same grouping as dbxListTitleGroupDelegate, drawn with the card appearance: a tinted all-caps header band with the hint beside the title and a detail at the right.
   */
  readonly dbxListTitleGroupCardDelegate: DbxListTitleGroupTitleDelegate<CustomDocValue, 'click' | 'ref' | 'url' | 'plain' | 'none'> = {
    ...this.dbxListTitleGroupDelegate,
    appearance: 'card',
    dataForGroupValue: (value, items) => ({
      title: value,
      value,
      hint: 'Grouped by anchor type',
      detail: `${items.length} ${items.length === 1 ? 'item' : 'items'}`
    })
  };

  ngOnInit(): void {
    this.loadMore();
  }

  loadMore() {
    this._values.next(this._values.value.concat(this.makeValues()));
  }

  setSelectionMode(selectionMode: DbxListSelectionMode) {
    this._selectionMode.next(selectionMode);
  }

  onSelectionChange(event: ListSelectionState<DocValue>) {
    this.selectionState = event;
  }

  onPlainClick(value: CustomDocValue) {
    this.clickedItemPlain = value;
  }

  makeValues() {
    return makeDocValues(this.numberToLoadPerUpdate);
  }

  dragDropFirstNames(values: DocValue[]): string {
    return values
      .slice(0, 3)
      .map((x) => x.name.split('-')[0])
      .join(', ');
  }

  disableAllRipples = () => true;
}
