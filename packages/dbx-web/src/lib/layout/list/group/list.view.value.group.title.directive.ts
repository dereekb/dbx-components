import { Directive, input, type StaticProvider } from '@angular/core';
import { type DbxValueListItem, type DbxValueListItemConfig } from '../list.view.value';
import { type DbxValueListItemGroup, type DbxValueListViewGroupDelegate, type DbxValueListViewGroupValuesFunction, provideDbxValueListViewGroupDelegate } from './list.view.value.group';
import { map } from 'rxjs';
import { type Building, type Maybe, type PrimativeKey, asArray, compareWithMappedValuesFunction, makeValuesGroupMap } from '@dereekb/util';
import { DBX_LIST_TITLE_GROUP_CARD_CSS_CLASS, type DbxListTitleGroupData, type DbxListTitleGroupTitleDelegate } from './list.view.value.group.title';
import { toObservable } from '@angular/core/rxjs-interop';
import { DbxListTitleGroupHeaderComponent, DBX_LIST_TITLE_GROUP_DATA } from './list.view.value.group.title.header.component';

/**
 * Directive that groups list items into titled sections based on a {@link DbxListTitleGroupTitleDelegate}.
 * Automatically provides itself as a {@link DbxValueListViewGroupDelegate} so list views can consume the grouping.
 *
 * @example
 * ```html
 * <dbx-list-view [dbxListTitleGroup]="myGroupDelegate" [config]="listViewConfig"></dbx-list-view>
 * ```
 */
@Directive({
  selector: '[dbxListTitleGroup]',
  providers: [provideDbxValueListViewGroupDelegate(DbxListTitleGroupDirective)]
})
export class DbxListTitleGroupDirective<T, O extends PrimativeKey = PrimativeKey, D extends DbxListTitleGroupData<O> = DbxListTitleGroupData<O>, I extends DbxValueListItem<T> = DbxValueListItem<T>> implements DbxValueListViewGroupDelegate<D, T, I> {
  readonly delegate = input<Maybe<DbxListTitleGroupTitleDelegate<T, O, D, I>>>(undefined, { alias: 'dbxListTitleGroup' });

  private readonly _delegate$ = toObservable(this.delegate);

  readonly groupValues: DbxValueListViewGroupValuesFunction<D, T, I, unknown, unknown> = (items: DbxValueListItemConfig<T, I>[]) => {
    return this._delegate$.pipe(
      map((delegate) => {
        let groups: DbxValueListItemGroup<D, T, I>[];

        if (delegate == null) {
          groups = [
            {
              id: '_',
              data: { value: null as unknown, title: '' } as D,
              items
            }
          ];
        } else {
          const groupsValuesMap = makeValuesGroupMap(items, delegate.groupValueForItem);
          const { sortGroupsByData, cssClasses: inputCssClasses } = delegate;
          const cssClassesForAllGroups = delegate.appearance === 'card' ? [...asArray(inputCssClasses ?? []), DBX_LIST_TITLE_GROUP_CARD_CSS_CLASS] : (inputCssClasses ?? []);

          const componentClass = delegate.headerComponentClass ?? DbxListTitleGroupHeaderComponent;
          const { dataForGroupValue, footerComponentClass } = delegate;

          groups = Array.from(groupsValuesMap.entries()).map(([value, items]) => {
            const data = dataForGroupValue(value as O, items);
            (data as Building<D>).value = value as O;
            const cssClasses = data.cssClasses ? [...asArray(cssClassesForAllGroups), ...asArray(data.cssClasses)] : cssClassesForAllGroups;

            const providers: StaticProvider[] = [
              {
                provide: DBX_LIST_TITLE_GROUP_DATA,
                useValue: data
              }
            ];

            // dbx-injection ignores providers when comparing configs but compares data, so passing the group data as data re-creates the
            // header and footer whenever the group's data changes, such as the item count in its title, instead of keeping their first data.
            const group: DbxValueListItemGroup<D, T, I> = {
              id: String(value),
              data,
              items,
              headerConfig: { componentClass, providers, data },
              footerConfig: footerComponentClass ? { componentClass: footerComponentClass, providers, data } : undefined,
              cssClasses
            };

            return group;
          });

          if (sortGroupsByData) {
            groups.sort(compareWithMappedValuesFunction((x) => x.data, sortGroupsByData));
          }
        }

        return groups;
      })
    );
  };
}
