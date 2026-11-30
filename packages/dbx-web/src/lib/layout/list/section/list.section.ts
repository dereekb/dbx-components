import { inject, type Signal, signal, type WritableSignal } from '@angular/core';
import { DBX_INJECTION_COMPONENT_DATA, type DbxInjectionComponentConfig } from '@dereekb/dbx-core';
import { type ArrayOrValue, asArray, type Maybe, type PrimativeKey, type SortCompareFunction } from '@dereekb/util';
import { BehaviorSubject, type Observable } from 'rxjs';

// MARK: Section
/**
 * Unique identifier of a {@link DbxListSection} within its list.
 */
export type DbxListSectionId = string;

/**
 * The header/display info of a {@link DbxListSection}, without its content.
 */
export interface DbxListSectionInfo<D = unknown> {
  /**
   * Unique id of the section within the list. Used to track the section and its expanded state across updates.
   */
  readonly id: DbxListSectionId;
  /**
   * Title shown in the section header.
   */
  readonly title?: Maybe<string>;
  /**
   * Secondary text shown under the title.
   */
  readonly hint?: Maybe<string>;
  /**
   * Text shown on the right side of the header, before the expand chevron. Used for short status text, like "2 of 4 completed".
   */
  readonly detail?: Maybe<string>;
  /**
   * Icon shown at the start of the header.
   */
  readonly icon?: Maybe<string>;
  /**
   * Whether the section starts expanded the first time it is shown.
   *
   * Only read once per section id. Later updates do not change a section the user has already opened or closed.
   */
  readonly expanded?: Maybe<boolean>;
  /**
   * Whether the section header is disabled. A disabled section cannot be toggled.
   */
  readonly disabled?: Maybe<boolean>;
  /**
   * Optional custom header content. Replaces the default icon/title/hint/detail presentation. The expand chevron is still shown.
   */
  readonly headerConfig?: Maybe<DbxInjectionComponentConfig>;
  /**
   * Arbitrary data attached to the section.
   */
  readonly data?: Maybe<D>;
}

/**
 * A single collapsible section shown by a `dbx-list-section-view`.
 *
 * The section's content is created as soon as the section is shown and stays alive while the section is collapsed; expanding/collapsing only shows or hides it.
 */
export interface DbxListSection<D = unknown> extends DbxListSectionInfo<D> {
  /**
   * The section's content. Typically an inner dbx-list that shows the values of this section.
   *
   * Keep this config stable across updates (same object reference) so the content is not re-created; see {@link dbxListSectionsFactory}.
   */
  readonly contentConfig: DbxInjectionComponentConfig;
}

// MARK: Grouping
/**
 * Context passed to the content of a section that was built by {@link dbxListSectionsFactory}.
 *
 * Available to the content component through {@link DBX_INJECTION_COMPONENT_DATA}, or with {@link injectDbxListSectionContentContext}.
 */
export interface DbxListSectionContentContext<T, K extends PrimativeKey = PrimativeKey> {
  /**
   * The section's key.
   */
  readonly key: K;
  /**
   * Signal of the values that belong to this section. Updated in place as the source values change.
   */
  readonly valuesSignal: Signal<T[]>;
  /**
   * Observable of the values that belong to this section. Updated in place as the source values change.
   */
  readonly values$: Observable<T[]>;
}

/**
 * Injects the {@link DbxListSectionContentContext} passed to a section's content component by {@link dbxListSectionsFactory}.
 *
 * Must be called in an injection context of the content component.
 *
 * @returns The section content context.
 */
export function injectDbxListSectionContentContext<T, K extends PrimativeKey = PrimativeKey>(): DbxListSectionContentContext<T, K> {
  return inject(DBX_INJECTION_COMPONENT_DATA) as DbxListSectionContentContext<T, K>;
}

/**
 * Declares how values are grouped into {@link DbxListSection}s ahead of time.
 */
export interface DbxListSectionGroupDelegate<T, K extends PrimativeKey = PrimativeKey, D = unknown> {
  /**
   * Returns the key(s) of the section(s) the value belongs to. A value with more than one key is shown in each of those sections.
   *
   * Values with no key go to {@link otherSectionKey}, or are left out when it is not set.
   */
  readonly sectionKeysForValue: (value: T) => Maybe<ArrayOrValue<K>>;
  /**
   * Section key used for values that have no key. When not set, those values are not shown.
   */
  readonly otherSectionKey?: Maybe<K>;
  /**
   * Returns the header/display info for a section. Called every time the values change, so the info can reflect the current values (counts, progress, etc.).
   *
   * The id defaults to the string form of the key.
   */
  readonly sectionInfoForKey: (key: K, values: T[]) => Omit<DbxListSectionInfo<D>, 'id'> & { readonly id?: Maybe<DbxListSectionId> };
  /**
   * Creates the content config for a section. Called once per section key; the context's values update in place afterwards.
   *
   * The context is also injected into the content component as {@link DBX_INJECTION_COMPONENT_DATA} unless the returned config sets its own data.
   */
  readonly contentConfigForSection: (context: DbxListSectionContentContext<T, K>) => DbxInjectionComponentConfig;
  /**
   * Optional sort for the sections. Defaults to the order each key first appears in the values.
   */
  readonly sortSections?: Maybe<SortCompareFunction<DbxListSectionWithKey<K, D>>>;
}

/**
 * A {@link DbxListSection} paired with the key it was built from.
 */
export interface DbxListSectionWithKey<K extends PrimativeKey = PrimativeKey, D = unknown> {
  readonly key: K;
  readonly section: DbxListSection<D>;
  readonly values: unknown[];
}

/**
 * Function that groups values into {@link DbxListSection}s.
 *
 * Keeps one content config and values signal per section key, so a section's content component is created once and receives updated values in place.
 */
export type DbxListSectionsFactory<T, D = unknown> = (values: T[]) => DbxListSection<D>[];

interface DbxListSectionsFactoryCacheEntry<T, K extends PrimativeKey> {
  readonly valuesSignal: WritableSignal<T[]>;
  readonly values$: BehaviorSubject<T[]>;
  readonly context: DbxListSectionContentContext<T, K>;
  readonly contentConfig: DbxInjectionComponentConfig;
}

/**
 * Creates a {@link DbxListSectionsFactory} from a {@link DbxListSectionGroupDelegate}.
 *
 * Create one factory per list (for example as a component field) and map the list's values through it.
 *
 * @param delegate - Declares how values are grouped into sections.
 * @returns Grouping function that keeps each section's content config stable across updates.
 *
 * @example
 * ```ts
 * readonly sectionsFactory = dbxListSectionsFactory<MyValue, MySectionKey>({
 *   sectionKeysForValue: (x) => x.section,
 *   sectionInfoForKey: (key, values) => ({ title: MY_SECTION_TITLES[key], detail: `${values.length} items` }),
 *   contentConfigForSection: () => ({ componentClass: MySectionContentComponent })
 * });
 *
 * readonly sections$ = this.values$.pipe(map(this.sectionsFactory));
 * ```
 */
export function dbxListSectionsFactory<T, K extends PrimativeKey = PrimativeKey, D = unknown>(delegate: DbxListSectionGroupDelegate<T, K, D>): DbxListSectionsFactory<T, D> {
  const { sectionKeysForValue, otherSectionKey, sectionInfoForKey, contentConfigForSection, sortSections } = delegate;
  const cache = new Map<K, DbxListSectionsFactoryCacheEntry<T, K>>();

  function cacheEntryForKey(key: K): DbxListSectionsFactoryCacheEntry<T, K> {
    let entry = cache.get(key);

    if (!entry) {
      const valuesSignal = signal<T[]>([]);
      const values$ = new BehaviorSubject<T[]>([]);
      const context: DbxListSectionContentContext<T, K> = { key, valuesSignal: valuesSignal.asReadonly(), values$: values$.asObservable() };
      const config = contentConfigForSection(context);
      const contentConfig: DbxInjectionComponentConfig = config.data === undefined ? { ...config, data: context } : config;
      entry = { valuesSignal, values$, context, contentConfig };
      cache.set(key, entry);
    }

    return entry;
  }

  return (values: T[]) => {
    const valuesByKey = new Map<K, T[]>();

    for (const value of values) {
      let keys = asArray(sectionKeysForValue(value) ?? []);

      if (keys.length === 0 && otherSectionKey != null) {
        keys = [otherSectionKey];
      }

      for (const key of new Set(keys)) {
        let keyValues = valuesByKey.get(key);

        if (!keyValues) {
          keyValues = [];
          valuesByKey.set(key, keyValues);
        }

        keyValues.push(value);
      }
    }

    let sectionsWithKeys: DbxListSectionWithKey<K, D>[] = [];

    valuesByKey.forEach((keyValues, key) => {
      const entry = cacheEntryForKey(key);
      entry.valuesSignal.set(keyValues);
      entry.values$.next(keyValues);

      const info = sectionInfoForKey(key, keyValues);
      const section: DbxListSection<D> = { ...info, id: info.id ?? String(key), contentConfig: entry.contentConfig };
      sectionsWithKeys.push({ key, section, values: keyValues });
    });

    if (sortSections) {
      sectionsWithKeys = sectionsWithKeys.sort(sortSections);
    }

    return sectionsWithKeys.map((x) => x.section);
  };
}
