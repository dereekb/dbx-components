import type { ExamplePattern } from '../form-patterns.js';

export const FORM_PATTERN_TAG_PICKER: ExamplePattern = {
  slug: 'tag-picker',
  name: 'Tag picker',
  summary: 'Multi-select searchable chips over a string tag list.',
  usesFormSlugs: ['searchable-string-chip', 'searchable-chip', 'pickable-chip'],
  snippets: {
    minimal: `dbxForgeSearchableStringChipField({
  key: 'tags',
  props: { search: (text) => searchTags(text), displayForValue: (values) => of(values.map((x) => ({ ...x, label: x.value }))) }
})`,
    brief: `const tagField = dbxForgeSearchableStringChipField({
  key: 'tags',
  label: 'Tags',
  hint: 'Type to search or add a new tag',
  props: {
    search: (text) => searchTags(text),
    displayForValue: (values) => of(values.map((x) => ({ ...x, label: x.value })))
  }
});`,
    full: `import { dbxForgeSearchableStringChipField, dbxForgeTextField } from '@dereekb/dbx-form';
import { type FormConfig } from '@ng-forge/dynamic-forms';
import { type Observable, map, of } from 'rxjs';

export function articleFormConfig(searchTags: (text: string) => Observable<string[]>): FormConfig {
  return {
    fields: [
      dbxForgeTextField({ key: 'title', required: true }),
      dbxForgeSearchableStringChipField({
        key: 'tags',
        label: 'Tags',
        hint: 'Type to search or add a new tag',
        props: {
          search: (text) => searchTags(text).pipe(map((tags) => tags.map((value) => ({ value })))),
          displayForValue: (values) => of(values.map((x) => ({ ...x, label: x.value })))
        }
      })
    ]
  };
}

export interface ArticleValue {
  readonly title: string;
  readonly tags?: string[];
}`
  },
  notes: 'Switch to `dbxForgeSearchableChipField<T>()` when your tags are objects rather than strings. Use `dbxForgePickableChipField<T>()` for a static (non-searched) option set.'
};
