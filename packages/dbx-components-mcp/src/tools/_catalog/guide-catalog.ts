/**
 * The `guide` catalog: the docs ("package refs") that the `@dereekb/*` packages
 * of the app ship, so their text fits the installed version.
 *
 * A doc is an entry, and so is each of its sections. A search ranks the sections
 * and shows the best one of each doc. `dbx_get` returns a short doc whole. Of a
 * long one it returns the intro and the list of its sections.
 */
import { type DocsSectionSlice, extractDocsTitle, type LoadedPackageRef, parseDocsFrontmatter, readDocsFrontmatterList, sliceDocsSections } from '@dereekb/dbx-cli';
import { type Maybe } from '@dereekb/util';
import { catalogEntryId } from './catalog-entry.js';
import { createCatalogEntry, type DbxCatalog, type DbxCatalogEntry } from './catalog.js';

/**
 * Most characters of a doc that comes whole. Same limit as in dbx-claude.
 */
export const MAX_WHOLE_GUIDE_LENGTH = 8000;

/**
 * One file of a ref.
 */
interface GuideDoc {
  /**
   * `<ref>`, or `<ref>/<sub-doc>`.
   */
  readonly key: string;
  /**
   * The last part of the key, which finds a sub-doc without its ref.
   */
  readonly shortKey: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly body: string;
}

/**
 * Creates the catalog of the docs that packages ship.
 *
 * @param refs - The docs, read by `loadPackageRefs`.
 * @returns The catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createGuideCatalog(refs: readonly LoadedPackageRef[]): DbxCatalog {
  return {
    name: 'guide',
    title: 'Guides',
    tool: 'dbx_search areas=["guide"]',
    load: async () => refs.flatMap(createGuideEntries)
  };
}

function createGuideEntries(ref: LoadedPackageRef): readonly DbxCatalogEntry[] {
  const root = readGuideDoc(ref.content, { key: ref.name, shortKey: ref.name });
  const subDocs = Object.entries(ref.docs ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([doc, content]) => readGuideDoc(content, { key: `${ref.name}/${doc}`, shortKey: doc, fallbackDescription: root.description }));
  const version = ref.packageVersion ? ` ${ref.packageVersion}` : '';
  const source = `\`${ref.packageName}\`${version}`;
  const partOf = `Part of the guide \`guide/${root.key}\` from ${source}.`;
  const rootFooter = [`Guide from ${source}.`, ...(subDocs.length > 0 ? ['', 'Sub-docs:', '', ...subDocs.map(({ key, title }) => `- \`guide/${key}\`: ${title}`)] : [])].join('\n');

  return [...createDocEntries(root, { origin: ref.packageName, docFooter: rootFooter, partFooter: partOf }), ...subDocs.flatMap((doc) => createDocEntries(doc, { origin: ref.packageName, docFooter: partOf, partFooter: partOf }))];
}

interface ReadGuideDocOptions {
  readonly key: string;
  readonly shortKey: string;
  /**
   * Description for a doc that says nothing before its first section.
   */
  readonly fallbackDescription?: Maybe<string>;
}

function readGuideDoc(content: string, { key, shortKey, fallbackDescription }: ReadGuideDocOptions): GuideDoc {
  const { values, body } = parseDocsFrontmatter(content);
  const { description } = values;
  const firstParagraph = sliceDocsSections(body)
    .intro.split(/\n\s*\n/)
    .find((x) => x.trim().length > 0 && !x.trimStart().startsWith('#'));

  return {
    key,
    shortKey,
    title: plainTitle(extractDocsTitle(body) ?? key),
    description: (typeof description === 'string' && description) || firstParagraph || fallbackDescription || '',
    tags: readDocsFrontmatterList(values['search']) ?? [],
    body: body.trim()
  };
}

interface CreateDocEntriesInput {
  readonly origin: string;
  /**
   * Last lines of the doc.
   */
  readonly docFooter: string;
  /**
   * Last lines of a section.
   */
  readonly partFooter: string;
}

function createDocEntries(doc: GuideDoc, { origin, docFooter, partFooter }: CreateDocEntriesInput): readonly DbxCatalogEntry[] {
  const { key, shortKey, title, description, tags, body } = doc;
  const { intro, sections } = sliceDocsSections(body);
  const shared = { catalog: 'guide', description, tags, origin, partOf: catalogEntryId('guide', key) } as const;

  return [
    createCatalogEntry({
      ...shared,
      key,
      name: title,
      aliases: [shortKey],
      body: intro,
      render: () => [body.length <= MAX_WHOLE_GUIDE_LENGTH || sections.length === 0 ? body : formatOutline(doc, intro, sections), '---', docFooter].join('\n\n')
    }),
    ...sections.map((section) =>
      createCatalogEntry({
        ...shared,
        key: `${key}#${section.id}`,
        name: plainTitle(section.title),
        text: title,
        body: section.ownText,
        render: () => [section.text, '---', partFooter].join('\n\n')
      })
    )
  ];
}

function formatOutline({ key, body }: GuideDoc, intro: string, sections: readonly DocsSectionSlice[]): string {
  const rows = sections.map(({ id, title, depth, text }) => `${depth === 3 ? '  ' : ''}- \`#${id}\` ${title} (${formatSize(text)})`);
  return [intro, '## Sections', `The whole guide has ${formatSize(body)} characters. Add a section to the id to read it, e.g. \`guide/${key}#${sections[0].id}\`. A section comes with those below it.`, rows.join('\n')].join('\n\n');
}

function formatSize(text: string): string {
  return text.length < 1000 ? `${text.length}` : `${(text.length / 1000).toFixed(1)}k`;
}

/**
 * Removes the code marks of a heading, since the name of an entry is shown as code.
 *
 * @param title - The heading.
 * @returns The heading without backticks.
 */
function plainTitle(title: string): string {
  return title.replaceAll('`', '');
}
