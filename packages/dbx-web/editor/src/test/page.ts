import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorChange, type DbxEditorMove, type DbxEditorNode, type DbxEditorRefused, dbxEditorRefused } from '../lib/editor';

/**
 * A small page model for the specs: sections in order, one kind of which holds other sections.
 *
 * The place of a section is its own two fields, `container` and `order`. So two people who move two sections never touch the same place.
 */
export type TestSectionKind = 'heading' | 'text' | 'photo' | 'columns';

export interface TestSection {
  readonly id: string;
  readonly kind: TestSectionKind;
  readonly container?: Maybe<string>;
  readonly order: number;
  readonly hidden?: Maybe<boolean>;
  readonly slots: Readonly<Record<string, string>>;
}

export interface TestPage {
  readonly sections: readonly TestSection[];
}

export interface TestPlace {
  readonly container?: Maybe<string>;
  readonly before?: Maybe<string>;
}

export type TestEdit =
  | { readonly op: 'section.set'; readonly section: string; readonly slot: string; readonly value: string }
  | { readonly op: 'section.hide'; readonly section: string; readonly hidden: boolean }
  | ({ readonly op: 'section.move'; readonly section: string } & TestPlace)
  | ({ readonly op: 'section.add'; readonly section: Pick<TestSection, 'id' | 'kind' | 'slots'> } & TestPlace)
  | { readonly op: 'section.remove'; readonly section: string };

/**
 * What one place held before a change, and what it must still hold for the change to be taken back.
 */
export interface TestUndoCell {
  readonly at: string;
  readonly before?: unknown;
  readonly after?: unknown;
}

export type TestUndo = readonly TestUndoCell[];

export interface TestPageRun {
  readonly ok: true;
  readonly page: TestPage;
  readonly undo: TestUndo;
  readonly touched: readonly DbxEditorAddress[];
}

export type TestPageRunResult = TestPageRun | DbxEditorRefused;

// MARK: Reading
/**
 * The sections that lie directly in one place, in order.
 *
 * @param page - The page.
 * @param container - What holds them. None = the page itself.
 * @returns The sections.
 */
export function testSectionsIn(page: TestPage, container?: Maybe<string>): TestSection[] {
  return page.sections.filter((x) => (x.container ?? undefined) === (container ?? undefined)).sort((a, b) => a.order - b.order);
}

/**
 * The order of a page as text, such as `a b row(c d) e`.
 *
 * @param page - The page.
 * @returns The text.
 */
export function testPageLayout(page: TestPage): string {
  return testSectionsIn(page)
    .map((x) =>
      x.kind === 'columns'
        ? `${x.id}(${testSectionsIn(page, x.id)
            .map((y) => y.id)
            .join(' ')})`
        : x.id
    )
    .join(' ');
}

/**
 * The text of a section.
 *
 * @param page - The page.
 * @param section - The section.
 * @returns The text. None = there is no such section, or it has none.
 */
export function testPageText(page: Maybe<TestPage>, section: string): Maybe<string> {
  return page?.sections.find((x) => x.id === section)?.slots['text'];
}

/**
 * What an address names: a section such as `a`, or a slot in it such as `a/text`.
 *
 * @param page - The page.
 * @param address - The address.
 * @returns The node.
 */
export function testPageNodeOf(page: TestPage, address: DbxEditorAddress): Maybe<DbxEditorNode> {
  const [id, slot] = address.split('/');
  const section = page.sections.find((x) => x.id === id);
  let result: Maybe<DbxEditorNode>;

  if (section != null && slot == null) {
    result = { address, kind: section.kind, label: `${section.kind} ${id}`, parent: section.container };
  } else if (section?.slots[slot] != null) {
    result = { address, kind: `${section.kind}.${slot}`, label: slot, parent: id };
  }

  return result;
}

// MARK: Comparing
type TestCells = Record<string, unknown>;

/**
 * Every place of a page with its value. `a` is where section a is, `a/text` its text, and what follows a dot belongs to the section itself.
 *
 * @param page - The page.
 * @returns The places.
 */
function cellsOf(page: TestPage): TestCells {
  const cells: TestCells = {};

  page.sections.forEach((x) => {
    cells[x.id] = { container: x.container ?? null, order: x.order };
    cells[`${x.id}.is`] = { kind: x.kind };
    cells[`${x.id}.hidden`] = x.hidden === true;
    Object.entries(x.slots).forEach(([slot, value]) => (cells[`${x.id}/${slot}`] = value));
  });

  return cells;
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function addressOfCell(cell: string): DbxEditorAddress {
  return cell.split('.')[0];
}

/**
 * The places where two pages differ.
 *
 * @param before - One page.
 * @param after - The other.
 * @returns The places, with what each held.
 */
export function testPageDifferences(before: TestPage, after: TestPage): (TestUndoCell & { readonly address: DbxEditorAddress })[] {
  const a = cellsOf(before);
  const b = cellsOf(after);
  return Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
    .filter((x) => !isSame(a[x], b[x]))
    .map((x) => ({ at: x, address: addressOfCell(x), before: a[x], after: b[x] }));
}

// MARK: Editing
function orderFor(page: TestPage, moved: string, place: TestPlace): number {
  const rest = testSectionsIn(page, place.container).filter((x) => x.id !== moved);
  const index = place.before == null ? rest.length : rest.findIndex((x) => x.id === place.before);
  const previous = rest[index - 1]?.order;
  const next = rest[index]?.order;
  let result: number;

  if (previous == null) {
    result = next == null ? 1 : next - 1;
  } else {
    result = next == null ? previous + 1 : (previous + next) / 2;
  }

  return result;
}

function refusalForPlace(page: TestPage, section: Pick<TestSection, 'id' | 'kind'>, { container, before }: TestPlace): Maybe<DbxEditorRefused> {
  const holder = container == null ? undefined : page.sections.find((x) => x.id === container);
  let result: Maybe<DbxEditorRefused>;

  if (container != null && holder?.kind !== 'columns') {
    result = dbxEditorRefused({ code: 'no-such-container', message: 'It cannot go there.', at: container });
  } else if (container != null && section.kind === 'columns') {
    result = dbxEditorRefused({ code: 'no-nesting', message: 'Columns cannot go into columns.', at: section.id });
  } else if (before === section.id) {
    result = dbxEditorRefused({ code: 'no-such-place', message: 'It is there already.', at: section.id });
  } else if (before != null && !testSectionsIn(page, container).some((x) => x.id === before)) {
    result = dbxEditorRefused({ code: 'no-such-place', message: 'The section it should go before is not there any more.', at: before });
  }

  return result;
}

function editOnce(page: TestPage, edit: TestEdit): TestPage | DbxEditorRefused {
  const id = edit.op === 'section.add' ? edit.section.id : edit.section;
  const found = page.sections.find((x) => x.id === id);
  const change = (next: Partial<TestSection>): TestPage => ({ sections: page.sections.map((x) => (x.id === id ? { ...x, ...next } : x)) });
  let result: TestPage | DbxEditorRefused;

  if (edit.op === 'section.add') {
    const refused = found == null ? refusalForPlace(page, edit.section, edit) : dbxEditorRefused({ code: 'exists', message: 'That section is on the page already.', at: id });
    result = refused ?? { sections: [...page.sections, { ...edit.section, container: edit.container ?? undefined, order: orderFor(page, id, edit) }] };
  } else if (found == null) {
    result = dbxEditorRefused({ code: 'unknown-section', message: 'That section is not on the page any more.', at: id });
  } else {
    switch (edit.op) {
      case 'section.set':
        result = found.slots[edit.slot] == null ? dbxEditorRefused({ code: 'locked', message: 'That cannot be changed here.', at: id }) : change({ slots: { ...found.slots, [edit.slot]: edit.value } });
        break;
      case 'section.hide':
        result = change({ hidden: edit.hidden });
        break;
      case 'section.move':
        result = refusalForPlace(page, found, edit) ?? change({ container: edit.container ?? undefined, order: orderFor(page, id, edit) });
        break;
      case 'section.remove':
        result = { sections: page.sections.filter((x) => x.id !== id && x.container !== id) };
        break;
    }
  }

  return result;
}

/**
 * Runs edits on a page: all of them or none.
 *
 * @param page - The page.
 * @param edits - The edits.
 * @returns The new page, or why not.
 */
export function editTestPage(page: TestPage, edits: readonly TestEdit[]): TestPageRunResult {
  let working = page;
  let refused: Maybe<DbxEditorRefused>;

  for (const edit of edits) {
    const next = refused ?? editOnce(working, edit);

    if ('ok' in next) {
      refused = next;
    } else {
      working = next;
    }
  }

  return refused ?? runOf(page, working);
}

function runOf(before: TestPage, after: TestPage): TestPageRun {
  const differences = testPageDifferences(before, after);
  return { ok: true, page: after, undo: differences.map((x) => ({ at: x.at, before: x.before, after: x.after })), touched: Array.from(new Set(differences.map((x) => x.address))) };
}

/**
 * Takes a change back, unless one of its places holds something else by now.
 *
 * @param page - The page.
 * @param undo - What the change answered.
 * @returns The new page, or why not.
 */
export function revertTestPage(page: TestPage, undo: TestUndo): TestPageRunResult {
  const cells = cellsOf(page);
  const changed = undo.find((x) => !isSame(cells[x.at], x.after));
  let result: TestPageRunResult;

  if (changed == null) {
    undo.forEach((x) => {
      if (x.before === undefined) {
        delete cells[x.at];
      } else {
        cells[x.at] = x.before;
      }
    });

    result = runOf(page, pageOf(cells, page));
  } else {
    result = dbxEditorRefused({ code: 'changed-since', message: 'Somebody changed it since, so it stays as it is.', at: addressOfCell(changed.at) });
  }

  return result;
}

function pageOf(cells: TestCells, like: TestPage): TestPage {
  const ids = Object.keys(cells)
    .filter((x) => x.endsWith('.is'))
    .map((x) => x.slice(0, -'.is'.length));
  const known = like.sections.map((x) => x.id).filter((x) => ids.includes(x));

  return {
    sections: [...known, ...ids.filter((x) => !known.includes(x))].map((id): TestSection => {
      const { container, order } = cells[id] as { readonly container: Maybe<string>; readonly order: number };
      const { kind } = cells[`${id}.is`] as { readonly kind: TestSectionKind };
      const slots = Object.fromEntries(
        Object.entries(cells)
          .filter(([x]) => x.startsWith(`${id}/`))
          .map(([x, value]) => [x.slice(id.length + 1), value as string])
      );

      return { id, kind, ...(container == null ? undefined : { container }), order, ...(cells[`${id}.hidden`] ? { hidden: true } : undefined), slots };
    })
  };
}

/**
 * Runs any change the editor makes.
 *
 * @param page - The page.
 * @param change - The change.
 * @returns The new page, or why not.
 */
export function runTestChange(page: TestPage, change: DbxEditorChange<TestEdit, TestUndo>): TestPageRunResult {
  let result: TestPageRunResult;

  switch (change.type) {
    case 'edit':
      result = editTestPage(page, change.edits);
      break;
    case 'accept':
      result = editTestPage(page, change.entry.edits);
      break;
    case 'revert':
      result = revertTestPage(page, change.entry.undo ?? []);
      break;
  }

  return result;
}

/**
 * The edits that move a section.
 *
 * @param page - The page.
 * @param move - The section and the place.
 * @returns The edits. None = it may not go there.
 */
export function testEditsForMove(page: TestPage, move: DbxEditorMove): Maybe<readonly TestEdit[]> {
  const edits: readonly TestEdit[] = [{ op: 'section.move', section: move.address, container: move.container, before: move.before }];
  return editTestPage(page, edits).ok ? edits : undefined;
}

/**
 * Where a section is. A slot has no place of its own.
 *
 * @param page - The page.
 * @param address - The address.
 * @returns The place.
 */
export function testPlaceOf(page: TestPage, address: DbxEditorAddress): Maybe<TestPlace> {
  const section = page.sections.find((x) => x.id === address);
  const beside = section == null ? [] : testSectionsIn(page, section.container);
  return section == null ? undefined : { container: section.container, before: beside[beside.indexOf(section) + 1]?.id };
}

// MARK: Fixtures
/**
 * `a b row(c d) e`
 */
export const TEST_PAGE: TestPage = {
  sections: [
    { id: 'a', kind: 'heading', order: 1, slots: { text: 'A' } },
    { id: 'b', kind: 'text', order: 2, slots: { text: 'B' } },
    { id: 'row', kind: 'columns', order: 3, slots: {} },
    { id: 'c', kind: 'photo', container: 'row', order: 1, slots: { photo: 'p1' } },
    { id: 'd', kind: 'text', container: 'row', order: 2, slots: { text: 'D' } },
    { id: 'e', kind: 'text', order: 4, slots: { text: 'E' } }
  ]
};

/**
 * An edit that sets the text of a section.
 *
 * @param section - The section.
 * @param value - The text.
 * @returns The edit.
 */
export function setTestText(section: string, value: string): TestEdit {
  return { op: 'section.set', section, slot: 'text', value };
}

/**
 * An edit that adds a text section.
 *
 * @param id - Its id, which is its text too.
 * @param before - What comes right after it. None = it goes last.
 * @returns The edit.
 */
export function addTestText(id: string, before?: Maybe<string>): TestEdit {
  return { op: 'section.add', section: { id, kind: 'text', slots: { text: id } }, before };
}
