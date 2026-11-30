import { Component } from '@angular/core';
import { DbxListTitleGroupDirective, type DbxListTitleGroupTitleDelegate, injectDbxListSectionContentContext, dbxListSectionsFactory, type DbxListSectionsFactory } from '@dereekb/dbx-web';
import { successResult } from '@dereekb/rxjs';
import { map } from 'rxjs';
import { pascalCase } from 'change-case-all';
import { type DocValue } from './item.list';
import { DocItemListComponent } from './item.list.component';

/**
 * Section keys used by the section list demo.
 */
export type DocItemSectionKey = 'first' | 'second' | 'third';

const DOC_ITEM_SECTION_ORDER: DocItemSectionKey[] = ['first', 'second', 'third'];

const DOC_ITEM_SECTION_TITLES: Record<DocItemSectionKey, { readonly title: string; readonly hint: string; readonly icon: string }> = {
  first: { title: 'Paperwork', hint: 'Online · about 15 min', icon: 'description' },
  second: { title: 'Clearances', hint: 'Online · about 20 min', icon: 'verified_user' },
  third: { title: 'Training', hint: 'Online · about 4 hrs', icon: 'school' }
};

/**
 * Returns the demo section for a doc value, based on the number its name starts with.
 *
 * @param value - The doc value.
 * @returns The section key.
 */
export function docItemSectionKeyForValue(value: DocValue): DocItemSectionKey {
  const index = Number(value.name.split('-')[0]);
  let key: DocItemSectionKey;

  if (index < 6) {
    key = 'first';
  } else if (index < 15) {
    key = 'second';
  } else {
    key = 'third';
  }

  return key;
}

/**
 * Creates the sections factory used by the section list demo. Every section's content is a {@link DocItemListSectionContentComponent}.
 *
 * @returns A factory that groups doc values into sections.
 */
export function docItemSectionsFactory(): DbxListSectionsFactory<DocValue> {
  return dbxListSectionsFactory<DocValue, DocItemSectionKey>({
    sectionKeysForValue: docItemSectionKeyForValue,
    sectionInfoForKey: (key, values) => {
      const { title, hint, icon } = DOC_ITEM_SECTION_TITLES[key];
      const starred = values.filter((x) => x.icon === 'star').length;
      return { title, hint, icon, detail: `${starred} of ${values.length} starred`, expanded: key === 'first' };
    },
    contentConfigForSection: () => ({ componentClass: DocItemListSectionContentComponent }),
    sortSections: (a, b) => DOC_ITEM_SECTION_ORDER.indexOf(a.key) - DOC_ITEM_SECTION_ORDER.indexOf(b.key)
  });
}

/**
 * Content of one demo section: an inner doc-item-list of the section's values, grouped by icon with dbxListTitleGroup.
 */
@Component({
  template: `
    <doc-item-list [dbxListTitleGroup]="groupDelegate" [state]="state$"></doc-item-list>
  `,
  imports: [DocItemListComponent, DbxListTitleGroupDirective]
})
export class DocItemListSectionContentComponent {
  readonly context = injectDbxListSectionContentContext<DocValue, DocItemSectionKey>();
  readonly state$ = this.context.values$.pipe(map((values) => successResult(values)));

  readonly groupDelegate: DbxListTitleGroupTitleDelegate<DocValue, string> = {
    groupValueForItem: (item) => item.itemValue.icon,
    dataForGroupValue: (value, items) => ({
      title: pascalCase(value),
      icon: value,
      value,
      hint: `${items.length} items`
    }),
    sortGroupsByData: (a, b) => a.value.localeCompare(b.value)
  };
}
