import { type DbxEditorAddress, type DbxEditorDifferenceTextFunction, type DbxEditorMove, type DbxEditorNode, type DbxEditorPlace, type DbxEditorRefused, dbxEditorRefused, type DbxEditorTextConfig, type DbxEditorTool, defaultDbxEditorDifferenceText } from '@dereekb/dbx-web/editor';
import { type Maybe } from '@dereekb/util';
import { type DocExtensionEditorExample, type DocExtensionEditorExampleCells, type DocExtensionEditorExampleModel, DocExtensionEditorExampleServer } from './editor.example.server';

// MARK: Page
export type DocExtensionEditorExampleSectionKind = 'heading' | 'text' | 'photo' | 'columns';

export const DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS: readonly DocExtensionEditorExampleSectionKind[] = ['heading', 'text', 'photo', 'columns'];

/**
 * The address of the footer. It is a part of every page, and no section: it cannot be moved, hidden or removed, and it takes only texts.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER: DbxEditorAddress = 'footer';

/**
 * One section of the example page.
 *
 * Its place is its own two fields, `container` and `order`. So two people who move two sections never touch the same place.
 */
export interface DocExtensionEditorExampleSection {
  readonly id: string;
  readonly kind: DocExtensionEditorExampleSectionKind;
  /**
   * The columns it lies in, or the footer. None = the page itself.
   */
  readonly container?: Maybe<string>;
  readonly order: number;
  /**
   * For columns: whether the first section is a tall one, with the others stacked beside it.
   */
  readonly tall?: Maybe<boolean>;
  readonly hidden?: Maybe<boolean>;
  readonly text?: Maybe<string>;
  readonly photo?: Maybe<DocExtensionEditorExamplePhotoId>;
}

export interface DocExtensionEditorExamplePage {
  readonly sections: readonly DocExtensionEditorExampleSection[];
}

export interface DocExtensionEditorExamplePlace {
  readonly container?: Maybe<string>;
  readonly before?: Maybe<string>;
}

/**
 * The edits of the example page. They name sections by id and hold values, so a command or an agent can send the same ones.
 */
export type DocExtensionEditorExamplePageEdit =
  | { readonly op: 'section.text'; readonly section: string; readonly text: string }
  | { readonly op: 'section.photo'; readonly section: string; readonly photo: DocExtensionEditorExamplePhotoId }
  | { readonly op: 'section.hide'; readonly section: string; readonly hidden: boolean }
  | ({ readonly op: 'section.move'; readonly section: string } & DocExtensionEditorExamplePlace)
  | ({ readonly op: 'section.add'; readonly section: string; readonly kind: DocExtensionEditorExampleSectionKind } & DocExtensionEditorExamplePlace)
  | { readonly op: 'section.remove'; readonly section: string };

// MARK: Photos
export type DocExtensionEditorExamplePhotoId = 'hills' | 'harbor' | 'desert';

export interface DocExtensionEditorExamplePhoto {
  readonly id: DocExtensionEditorExamplePhotoId;
  readonly label: string;
  readonly url: string;
}

function docExtensionEditorExamplePhoto(id: DocExtensionEditorExamplePhotoId, label: string, shapes: string): DocExtensionEditorExamplePhoto {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90">${shapes}</svg>`;
  return { id, label, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
}

export const DOC_EXTENSION_EDITOR_EXAMPLE_PHOTOS: readonly DocExtensionEditorExamplePhoto[] = [
  docExtensionEditorExamplePhoto('hills', 'Green hills', '<rect width="160" height="90" fill="#bfe3ff"/><circle cx="126" cy="22" r="10" fill="#ffd166"/><ellipse cx="50" cy="92" rx="90" ry="40" fill="#7fb069"/><ellipse cx="130" cy="96" rx="80" ry="36" fill="#5a9367"/>'),
  docExtensionEditorExamplePhoto(
    'harbor',
    'Boats in a harbor',
    '<rect width="160" height="90" fill="#ffd9c0"/><rect y="52" width="160" height="38" fill="#3d7ea6"/><path d="M30 60h36l-6 12H36z" fill="#8d4f3a"/><path d="M48 22v36H28z" fill="#ffffff"/><path d="M96 56h44l-8 14h-28z" fill="#c0392b"/><path d="M118 14v40h24z" fill="#fff4e0"/>'
  ),
  docExtensionEditorExamplePhoto('desert', 'Desert at dusk', '<rect width="160" height="90" fill="#7b5ea7"/><circle cx="40" cy="46" r="12" fill="#ff9f68"/><path d="M0 62l50-14 50 16 60-20v46H0z" fill="#d98c5f"/><path d="M0 76l70-10 90 12v12H0z" fill="#b5651d"/>')
];

/**
 * The photo with an id.
 *
 * @param id - The id.
 * @returns The photo, or the first one when none has the id.
 */
export function docExtensionEditorExamplePhotoOf(id: Maybe<string>): DocExtensionEditorExamplePhoto {
  return DOC_EXTENSION_EDITOR_EXAMPLE_PHOTOS.find((x) => x.id === id) ?? DOC_EXTENSION_EDITOR_EXAMPLE_PHOTOS[0];
}

// MARK: Reading
/**
 * The sections that lie directly in one place, in order.
 *
 * @param page - The page.
 * @param container - The columns that hold them, or the footer. None = the page itself.
 * @returns The sections, hidden ones too.
 */
export function docExtensionEditorExampleSectionsIn(page: DocExtensionEditorExamplePage, container?: Maybe<string>): DocExtensionEditorExampleSection[] {
  return page.sections.filter((x) => (x.container ?? undefined) === (container ?? undefined)).sort((a, b) => a.order - b.order);
}

/**
 * The section an address names, or that holds what it names.
 *
 * @param page - The page.
 * @param address - The address.
 * @returns The section.
 */
export function docExtensionEditorExampleSectionOf(page: DocExtensionEditorExamplePage, address: Maybe<DbxEditorAddress>): Maybe<DocExtensionEditorExampleSection> {
  const id = address?.split('/')[0];
  return page.sections.find((x) => x.id === id);
}

/**
 * The columns on the page that a section could go into.
 *
 * @param page - The page.
 * @param address - The section.
 * @returns The columns, without the ones that hold it already.
 */
export function docExtensionEditorExampleOtherColumns(page: DocExtensionEditorExamplePage, address: Maybe<DbxEditorAddress>): DocExtensionEditorExampleSection[] {
  const container = docExtensionEditorExampleSectionOf(page, address)?.container;
  return docExtensionEditorExampleSectionsIn(page).filter((x) => x.kind === 'columns' && !x.hidden && x.id !== container);
}

/**
 * What a person calls a section.
 *
 * @param section - The section.
 * @returns The label, cut when it is long.
 */
export function labelOfDocExtensionEditorExampleSection({ kind, text, photo, tall }: DocExtensionEditorExampleSection): string {
  let label: string;

  switch (kind) {
    case 'photo':
      label = docExtensionEditorExamplePhotoOf(photo).label;
      break;
    case 'columns':
      label = tall ? 'Tall columns' : 'Columns';
      break;
    default:
      label = text?.trim() || (kind === 'heading' ? 'Empty heading' : 'Empty text');
      break;
  }

  return label.length > 40 ? `${label.slice(0, 39)}…` : label;
}

// MARK: New Section
/**
 * What the address of a new section begins with, while it is on no page yet.
 */
const DOC_EXTENSION_EDITOR_EXAMPLE_NEW = 'new';

/**
 * The address of a new section, for dragging one into the page from outside of the document.
 *
 * It names the id that the section will have. So once the page has it, the same address names the section itself, and the editor selects it after the drop.
 *
 * @param kind - The kind of the section.
 * @returns The address, such as `new/text/text-mf3k2`. Each call makes another one.
 */
export function docExtensionEditorExampleNewSectionAddress(kind: DocExtensionEditorExampleSectionKind): DbxEditorAddress {
  return `${DOC_EXTENSION_EDITOR_EXAMPLE_NEW}/${kind}/${kind}-${Date.now().toString(36)}`;
}

/**
 * Reads an address of {@link docExtensionEditorExampleNewSectionAddress}.
 *
 * @param address - The address.
 * @returns The id and the kind of the section. None = the address names something else.
 */
function docExtensionEditorExampleNewSectionOf(address: DbxEditorAddress): Maybe<Pick<DocExtensionEditorExampleSection, 'id' | 'kind'>> {
  const [start, name, id] = address.split('/');
  const kind = start === DOC_EXTENSION_EDITOR_EXAMPLE_NEW ? DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS.find((x) => x === name) : undefined;
  return kind == null || !id ? undefined : { id, kind };
}

// MARK: Nodes
/**
 * `text-1` names a section, `text-1/text` the text in it, `footer` the footer, and `new/text/text-2` a new section that is dragged into the page.
 *
 * @param page - The page.
 * @param address - The address.
 * @returns What it names.
 */
function docExtensionEditorExamplePageNodeOf(page: DocExtensionEditorExamplePage, address: DbxEditorAddress): Maybe<DbxEditorNode> {
  const [, slot] = address.split('/');
  const section = docExtensionEditorExampleSectionOf(page, address);
  const added = docExtensionEditorExampleNewSectionOf(address);
  let result: Maybe<DbxEditorNode>;

  if (address === DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER) {
    result = { address, kind: 'footer', label: 'Footer' };
  } else if (added != null) {
    result = docExtensionEditorExamplePageNodeOf(page, added.id) ?? { address, kind: added.kind, label: `New ${added.kind}` };
  } else if (section != null && slot == null) {
    result = { address, kind: section.kind, label: labelOfDocExtensionEditorExampleSection(section), parent: section.container };
  } else if (section != null && slot === 'text' && section.text != null) {
    result = { address, kind: `${section.kind}.text`, label: 'Text', parent: section.id };
  }

  return result;
}

// MARK: Editing
function orderForDocExtensionEditorExamplePlace(page: DocExtensionEditorExamplePage, moved: string, { container, before }: DocExtensionEditorExamplePlace): number {
  return docExtensionEditorExampleOrderBefore(
    docExtensionEditorExampleSectionsIn(page, container).filter((x) => x.id !== moved),
    before
  );
}

/**
 * The number that puts a thing between two others. So nothing else gets another number, and two people who move two things do not meet.
 *
 * @param rest - The other things, in order.
 * @param before - The one it goes before. None = at the end.
 * @returns The number.
 */
export function docExtensionEditorExampleOrderBefore(rest: readonly { readonly id: string; readonly order: number }[], before: Maybe<string>): number {
  const index = before == null ? rest.length : rest.findIndex((x) => x.id === before);
  const next = rest[index]?.order;
  const previous = rest[index - 1]?.order ?? (next == null ? 0 : next - 2);
  return next == null ? previous + 1 : (previous + next) / 2;
}

function refusalForDocExtensionEditorExamplePlace(page: DocExtensionEditorExamplePage, section: Pick<DocExtensionEditorExampleSection, 'id' | 'kind'>, { container, before }: DocExtensionEditorExamplePlace): Maybe<DbxEditorRefused> {
  let result: Maybe<DbxEditorRefused>;

  if (container === DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER && section.kind !== 'text') {
    result = dbxEditorRefused({ code: 'ONLY_TEXT', message: 'The footer takes only text.', at: section.id });
  } else if (container != null && section.kind === 'columns') {
    result = dbxEditorRefused({ code: 'NO_COLUMNS_IN_COLUMNS', message: 'Columns cannot go into columns.', at: section.id });
  } else if (container != null && container !== DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER && !page.sections.some((x) => x.id === container && x.kind === 'columns')) {
    result = dbxEditorRefused({ code: 'NO_SUCH_CONTAINER', message: 'Those columns are not on the page any more.', at: container });
  } else if (before === section.id || (before != null && !docExtensionEditorExampleSectionsIn(page, container).some((x) => x.id === before))) {
    result = dbxEditorRefused({ code: 'NO_SUCH_PLACE', message: 'The section it should go before is not there any more.', at: before });
  }

  return result;
}

const DOC_EXTENSION_EDITOR_EXAMPLE_NEW_SECTIONS: Readonly<Record<DocExtensionEditorExampleSectionKind, Pick<DocExtensionEditorExampleSection, 'text' | 'photo'>>> = {
  heading: { text: 'New heading' },
  text: { text: 'New text' },
  photo: { photo: 'hills' },
  columns: {}
};

function editDocExtensionEditorExamplePage(page: DocExtensionEditorExamplePage, edit: DocExtensionEditorExamplePageEdit): DocExtensionEditorExamplePage | DbxEditorRefused {
  const found = page.sections.find((x) => x.id === edit.section);
  const change = (next: Partial<DocExtensionEditorExampleSection>): DocExtensionEditorExamplePage => ({ sections: page.sections.map((x) => (x === found ? { ...x, ...next } : x)) });
  let result: DocExtensionEditorExamplePage | DbxEditorRefused;

  if (edit.op === 'section.add') {
    const { section: id, kind, container } = edit;
    const refused = found == null ? refusalForDocExtensionEditorExamplePlace(page, { id, kind }, edit) : dbxEditorRefused({ code: 'EXISTS', message: 'That section is on the page already.', at: id });
    result = refused ?? { sections: [...page.sections, { id, kind, container, order: orderForDocExtensionEditorExamplePlace(page, id, edit), ...DOC_EXTENSION_EDITOR_EXAMPLE_NEW_SECTIONS[kind] }] };
  } else if (edit.section === DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER) {
    result = dbxEditorRefused({ code: 'FOOTER', message: 'The footer is a part of every page. Only the texts in it can change.', at: edit.section });
  } else if (found == null) {
    result = dbxEditorRefused({ code: 'NO_SUCH_SECTION', message: 'That section is not on the page any more.', at: edit.section });
  } else {
    switch (edit.op) {
      case 'section.text':
        result = found.text == null ? dbxEditorRefused({ code: 'NO_TEXT', message: 'That section has no text.', at: found.id }) : change({ text: edit.text });
        break;
      case 'section.photo':
        result = found.photo == null ? dbxEditorRefused({ code: 'NO_PHOTO', message: 'That section has no photo.', at: found.id }) : change({ photo: edit.photo });
        break;
      case 'section.hide':
        result = change({ hidden: edit.hidden });
        break;
      case 'section.move':
        result = refusalForDocExtensionEditorExamplePlace(page, found, edit) ?? change({ container: edit.container, order: orderForDocExtensionEditorExamplePlace(page, found.id, edit) });
        break;
      case 'section.remove':
        result = { sections: page.sections.filter((x) => x !== found && x.container !== found.id) };
        break;
    }
  }

  return result;
}

function cellsOfDocExtensionEditorExamplePage(page: DocExtensionEditorExamplePage): DocExtensionEditorExampleCells {
  const cells: DocExtensionEditorExampleCells = {};

  page.sections.forEach(({ id, kind, container, order, tall, hidden, text, photo }) => {
    cells[`${id}#kind`] = kind;
    cells[`${id}#place`] = { container: container ?? null, order };
    cells[`${id}#hidden`] = hidden === true;

    if (tall != null) {
      cells[`${id}#tall`] = tall;
    }

    if (text != null) {
      cells[`${id}/text`] = text;
    }

    if (photo != null) {
      cells[`${id}#photo`] = photo;
    }
  });

  return cells;
}

function docExtensionEditorExamplePageOf(cells: DocExtensionEditorExampleCells): DocExtensionEditorExamplePage {
  const ids = Object.keys(cells)
    .filter((x) => x.endsWith('#kind'))
    .map((x) => x.slice(0, -'#kind'.length));

  return {
    sections: ids.map((id) => ({
      id,
      kind: cells[`${id}#kind`] as DocExtensionEditorExampleSectionKind,
      ...(cells[`${id}#place`] as Pick<DocExtensionEditorExampleSection, 'container' | 'order'>),
      tall: cells[`${id}#tall`] as Maybe<boolean>,
      hidden: cells[`${id}#hidden`] as boolean,
      text: cells[`${id}/text`] as Maybe<string>,
      photo: cells[`${id}#photo`] as Maybe<DocExtensionEditorExamplePhotoId>
    }))
  };
}

/**
 * The edits of a move, or why the section cannot go there. That sentence shows at the pointer before the drop, and below the section after it.
 *
 * A new section is added there. The same rule says where it can go.
 *
 * @param page - The page.
 * @param move - The section and its new place.
 * @returns The edits, or why not. None = it is no section.
 */
function docExtensionEditorExampleEditsForMove(page: DocExtensionEditorExamplePage, { address, container, before }: DbxEditorMove): Maybe<readonly DocExtensionEditorExamplePageEdit[] | DbxEditorRefused> {
  const added = docExtensionEditorExampleNewSectionOf(address);
  const found = page.sections.find((x) => x.id === (added?.id ?? address));
  const section = found ?? added;
  let result: Maybe<readonly DocExtensionEditorExamplePageEdit[] | DbxEditorRefused>;

  if (section != null) {
    const { id, kind } = section;
    const place = { container, before };
    result = refusalForDocExtensionEditorExamplePlace(page, section, place) ?? [found == null ? { op: 'section.add', section: id, kind, ...place } : { op: 'section.move', section: id, ...place }];
  }

  return result;
}

/**
 * What a drop is called in Undo and in the lists. A new section is added, and not moved.
 *
 * @param _page - The page.
 * @param move - The section and its new place.
 * @returns The label. None = "Move" and the label of the section.
 */
function labelForDocExtensionEditorExampleMove(_page: DocExtensionEditorExamplePage, move: DbxEditorMove): Maybe<string> {
  const added = docExtensionEditorExampleNewSectionOf(move.address);
  return added == null ? undefined : `Add a ${added.kind}`;
}

/**
 * Where a section is. A hidden one counts too, since it is in the document.
 *
 * @param page - The page.
 * @param address - The section.
 * @returns The place. None = it is no section.
 */
function docExtensionEditorExamplePlaceOf(page: DocExtensionEditorExamplePage, address: DbxEditorAddress): Maybe<DbxEditorPlace> {
  const section = page.sections.find((x) => x.id === address);
  const beside = section == null ? [] : docExtensionEditorExampleSectionsIn(page, section.container);
  return section == null ? undefined : { container: section.container, before: beside[beside.indexOf(section) + 1]?.id };
}

/**
 * Says what a change made different. The number that keeps the order says nothing to a person.
 *
 * @param difference - What is different.
 * @returns The text.
 */
export const docExtensionEditorExampleDifferenceText: DbxEditorDifferenceTextFunction = (difference) => {
  let result: string;

  switch (difference.label) {
    case 'Place':
      result = 'Moved';
      break;
    case 'Hidden':
      result = difference.after === true ? 'Hidden from the page' : 'Shown again';
      break;
    default:
      result = defaultDbxEditorDifferenceText(difference);
      break;
  }

  return result;
};

export const DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_MODEL: DocExtensionEditorExampleModel<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit> = {
  edit: editDocExtensionEditorExamplePage,
  cellsOf: cellsOfDocExtensionEditorExamplePage,
  documentOf: docExtensionEditorExamplePageOf,
  nodeOf: docExtensionEditorExamplePageNodeOf,
  editsForMove: docExtensionEditorExampleEditsForMove,
  labelForMove: labelForDocExtensionEditorExampleMove,
  placeOf: docExtensionEditorExamplePlaceOf
};

// MARK: Text
/**
 * How a text of the page is typed in, right where it stands.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_TEXT: DbxEditorTextConfig<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit> = {
  read: (page, section) => docExtensionEditorExampleSectionOf(page, section)?.text,
  editsOf: (section, text) => [{ op: 'section.text', section, text }]
};

/**
 * Enter ends a heading.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_HEADING_TEXT: DbxEditorTextConfig<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit> = { ...DOC_EXTENSION_EDITOR_EXAMPLE_TEXT, fieldLabel: 'Heading', isSingleLine: true };

// MARK: Tools
export type DocExtensionEditorExamplePageTool = DbxEditorTool<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit>;

/**
 * The tools of the page that are only a button.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_BUTTON_TOOLS: readonly DocExtensionEditorExamplePageTool[] = [
  {
    name: 'section.hide',
    label: 'Hide',
    icon: 'visibility_off',
    kinds: DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS,
    max: 10,
    show: ({ document, selection }) => selection.some((x) => docExtensionEditorExampleSectionOf(document, x.address)?.hidden !== true),
    edits: ({ selection }) => selection.map((x) => ({ op: 'section.hide', section: x.address, hidden: true }))
  },
  {
    name: 'section.remove',
    label: 'Remove',
    icon: 'delete',
    kinds: DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS,
    edits: ({ selection }) => selection.map((x) => ({ op: 'section.remove', section: x.address }))
  }
];

// MARK: Example
const DOC_EXTENSION_EDITOR_EXAMPLE_PAGE: DocExtensionEditorExamplePage = {
  sections: [
    { id: 'title', kind: 'heading', order: 1, text: 'A weekend outdoors' },
    { id: 'intro', kind: 'text', order: 2, text: 'Click a section to select it. Type in a text to change it, or drag a section by its handle.' },
    { id: 'row', kind: 'columns', order: 3 },
    { id: 'row-photo', kind: 'photo', container: 'row', order: 1, photo: 'hills' },
    { id: 'row-text', kind: 'text', container: 'row', order: 2, text: 'This text lies beside a photo. Both can leave the columns, and other sections can go in.' },
    { id: 'packing', kind: 'heading', order: 4, text: 'What to bring' },
    { id: 'packing-text', kind: 'text', order: 5, text: 'Water, a map and something warm.' },
    { id: 'photo', kind: 'photo', order: 6, photo: 'harbor' },
    { id: 'stay', kind: 'heading', order: 7, text: 'Where to stay' },
    { id: 'huts', kind: 'columns', order: 8, tall: true },
    { id: 'huts-photo', kind: 'photo', container: 'huts', order: 1, photo: 'desert' },
    { id: 'huts-near', kind: 'text', container: 'huts', order: 2, text: 'The near hut has eight beds and a stove.' },
    { id: 'huts-far', kind: 'text', container: 'huts', order: 3, text: 'The far hut is two hours on, with a view over the valley.' },
    { id: 'huts-camp', kind: 'text', container: 'huts', order: 4, text: 'Tents are fine beside both.' },
    { id: 'way', kind: 'heading', order: 9, text: 'The way there' },
    { id: 'way-train', kind: 'text', order: 10, text: 'The first train leaves at seven, and the last one back at nine.' },
    { id: 'way-photo', kind: 'photo', order: 11, photo: 'hills' },
    { id: 'way-bus', kind: 'text', order: 12, text: 'A bus goes from the station to the first hut.' },
    { id: 'contact', kind: 'text', container: DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER, order: 1, text: 'Questions? Write to us before you pack.' }
  ]
};

/**
 * Opens a new example page.
 *
 * @returns The example.
 */
export function docExtensionEditorExamplePage(): DocExtensionEditorExample<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit> {
  return {
    remove: (_page, address) => [{ op: 'section.remove', section: address }],
    server: new DocExtensionEditorExampleServer('doc-extension-editor-page', DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_MODEL, DOC_EXTENSION_EDITOR_EXAMPLE_PAGE),
    // right above it, in the same columns
    add: (page, address) => {
      const section = docExtensionEditorExampleSectionOf(page, address);
      return [{ op: 'section.add', section: `text-${Date.now().toString(36)}`, kind: 'text', container: section?.container, before: section?.id }];
    },
    targets: (page) => page.sections.filter((x) => x.text != null).map((x) => x.id),
    rewrite: (page, address, by) => {
      const section = docExtensionEditorExampleSectionOf(page, address);
      let edit: DocExtensionEditorExamplePageEdit;

      if (section?.text != null) {
        edit = { op: 'section.text', section: section.id, text: `Written by ${by} at ${new Date().toLocaleTimeString()}` };
      } else if (section?.photo == null) {
        edit = { op: 'section.hide', section: section?.id ?? address, hidden: true };
      } else {
        edit = { op: 'section.photo', section: section.id, photo: section.photo === 'desert' ? 'hills' : 'desert' };
      }

      return [edit];
    },
    // out of the columns to the top of the page, or into the first columns, or to the top
    move: (page, address) => {
      const section = docExtensionEditorExampleSectionOf(page, address);
      const columns = docExtensionEditorExampleSectionsIn(page).find((x) => x.kind === 'columns');
      const first = docExtensionEditorExampleSectionsIn(page).find((x) => x.id !== section?.id);
      const isIntoColumns = section?.container == null && section?.kind !== 'columns' && columns != null;
      return [{ op: 'section.move', section: section?.id ?? address, container: isIntoColumns ? columns.id : undefined, before: isIntoColumns ? undefined : first?.id }];
    }
  };
}
