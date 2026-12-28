/**
 * One shape for every catalog of the server, so `dbx_search` and `dbx_get` can
 * treat them alike.
 *
 * Each area builds its {@link DbxCatalog} next to the formatter of its lookup
 * tool. `./catalogs.ts` collects them.
 */
import { type Maybe } from '@dereekb/util';
import { catalogEntryId, type CatalogEntryId, type CatalogName } from './catalog-entry.js';

/**
 * One entry of a catalog.
 */
export interface DbxCatalogEntry {
  /**
   * The id, e.g. `model-snapshot-field/firestore-encoded-array`. More than one
   * entry can have the same one: `util/is-date` is in two packages.
   */
  readonly id: CatalogEntryId;
  /**
   * What the entry is called in code: the export, class, token or model.
   */
  readonly name: string;
  /**
   * First paragraph of the description, on one line.
   */
  readonly summary: string;
  /**
   * Other ways to name the entry: its key, selector or enum value.
   */
  readonly aliases: readonly string[];
  readonly tags: readonly string[];
  /**
   * The text to search, with little weight.
   */
  readonly text: string;
  /**
   * A long text to search, with the least weight: the words of a guide say
   * little about what it is for.
   */
  readonly body?: Maybe<string>;
  /**
   * What the entry is a part of. A search shows only the best part.
   */
  readonly partOf?: Maybe<CatalogEntryId>;
  /**
   * Package or app the entry comes from. Tells apart entries with the same id.
   */
  readonly origin?: Maybe<string>;
  /**
   * What the lookup tool of the catalog prints at full depth.
   */
  readonly render: () => string;
}

/**
 * One searchable list of entries.
 */
export interface DbxCatalog {
  /**
   * The first part of the ids.
   */
  readonly name: CatalogName;
  /**
   * Heading of the group in the search results, e.g. `Snapshot fields`.
   */
  readonly title: string;
  /**
   * The tool that searches or browses this catalog alone.
   */
  readonly tool: string;
  /**
   * Maps a word of the query to the word this catalog uses for it. Returns the
   * word itself when there is no other.
   */
  readonly aliasOf?: Maybe<(word: string) => string>;
  readonly load: () => Promise<readonly DbxCatalogEntry[]>;
}

/**
 * Input to {@link createCatalogEntry}.
 */
export interface CreateCatalogEntryInput {
  readonly catalog: CatalogName;
  /**
   * The entry's name in the catalog, for the id. Also searched as an alias.
   */
  readonly key: string;
  /**
   * Defaults to the key.
   */
  readonly name?: Maybe<string>;
  readonly description: string;
  readonly aliases?: Maybe<readonly Maybe<string>[]>;
  readonly tags?: Maybe<readonly Maybe<string>[]>;
  /**
   * Text to search besides the description.
   */
  readonly text?: Maybe<string>;
  readonly body?: Maybe<string>;
  readonly partOf?: Maybe<CatalogEntryId>;
  readonly origin?: Maybe<string>;
  readonly render: () => string;
}

/**
 * Builds a catalog entry from the fields an area has.
 *
 * @param input - The fields. Missing aliases and tags are left out.
 * @returns The entry.
 */
export function createCatalogEntry(input: CreateCatalogEntryInput): DbxCatalogEntry {
  const { catalog, key, description, aliases = [], tags = [], text, body, partOf, origin, render } = input;
  return {
    id: catalogEntryId(catalog, key),
    name: input.name ?? key,
    summary: description
      .trim()
      .split(/\n\s*\n/, 1)[0]
      .replaceAll(/\s+/g, ' '),
    aliases: [key, ...presentValues(aliases)],
    tags: presentValues(tags),
    text: presentValues([description, text]).join('\n'),
    body,
    partOf,
    origin,
    render
  };
}

function presentValues(values: Maybe<readonly Maybe<string>[]>): readonly string[] {
  return (values ?? []).filter((value): value is string => value != null && value.length > 0);
}
