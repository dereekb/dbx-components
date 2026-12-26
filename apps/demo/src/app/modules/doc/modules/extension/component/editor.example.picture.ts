import { type DbxEditorAddress, type DbxEditorBoxesConfig, type DbxEditorMove, type DbxEditorNode, type DbxEditorRefused, dbxEditorRefused, type DbxEditorTextConfig, type DbxEditorTool } from '@dereekb/dbx-web/editor';
import { DEFAULT_DBX_LAYOUT_BOX_NEW_BOX, type DbxLayoutBox, type DbxLayoutBoxesValue, moveDbxLayoutBox } from '@dereekb/dbx-web/layout-boxes';
import { type Maybe } from '@dereekb/util';
import { type DocFormLayoutBoxData, type DocFormLayoutBoxKind } from '../../form/component/layoutboxes.example';
import { docExtensionEditorExampleOrderBefore } from './editor.example.page';
import { type DocExtensionEditorExample, type DocExtensionEditorExampleCells, type DocExtensionEditorExampleModel, DocExtensionEditorExampleServer } from './editor.example.server';

// MARK: Picture
/**
 * One box on the example picture. Its id is also its address.
 */
export interface DocExtensionEditorExampleBox {
  readonly id: string;
  readonly kind: DocFormLayoutBoxKind;
  readonly label: string;
  /**
   * The box that it lies in. When that one is moved, this one goes along. None = it lies on the picture itself.
   */
  readonly parent?: Maybe<string>;
  readonly box: DbxLayoutBox;
  /**
   * Where it comes in the list. The number on the picture counts along.
   */
  readonly order: number;
}

export interface DocExtensionEditorExamplePicture {
  readonly boxes: readonly DocExtensionEditorExampleBox[];
  /**
   * The number of the next box. It only goes up, also when a box is undone. So no two boxes ever have the same id.
   */
  readonly nextNumber: number;
}

/**
 * The edits of the example picture. An edit says where the box is, not how far it moved. So it means the same when it runs again.
 */
export type DocExtensionEditorExamplePictureEdit =
  | { readonly op: 'box.place'; readonly id: string; readonly box: DbxLayoutBox }
  | { readonly op: 'box.move'; readonly id: string; readonly before?: Maybe<string> }
  | { readonly op: 'box.label'; readonly id: string; readonly label: string }
  | { readonly op: 'box.kind'; readonly id: string; readonly kind: DocFormLayoutBoxKind }
  | { readonly op: 'box.add'; readonly kind: DocFormLayoutBoxKind; readonly label: string; readonly box: DbxLayoutBox }
  | { readonly op: 'box.remove'; readonly id: string };

/**
 * The boxes in the order of the list.
 *
 * @param picture - The picture.
 * @returns The boxes.
 */
export function docExtensionEditorExampleBoxesOf(picture: DocExtensionEditorExamplePicture): readonly DocExtensionEditorExampleBox[] {
  return [...picture.boxes].sort((a, b) => a.order - b.order);
}

/**
 * The boxes as the picture canvas takes them.
 *
 * @param picture - The picture.
 * @returns The items. Each has its id, so the selection and a drag stay on their box when the list changes.
 */
export function docExtensionEditorExamplePictureItems(picture: DocExtensionEditorExamplePicture): DbxLayoutBoxesValue<DocFormLayoutBoxData> {
  return docExtensionEditorExampleBoxesOf(picture).map(({ id, parent, box, kind, label }) => ({ id, parentId: parent, box, data: { kind, label } }));
}

// MARK: Editing
/**
 * How much of the picture is left free above a person. It shows what a refused drag looks like.
 */
const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_SKY = 0.1;

function docExtensionEditorExamplePictureNodeOf(picture: DocExtensionEditorExamplePicture, address: DbxEditorAddress): Maybe<DbxEditorNode> {
  const box = picture.boxes.find((x) => x.id === address);
  const parent = picture.boxes.find((x) => x.id === box?.parent)?.id; // the box around it may be gone
  return box == null ? undefined : { address, kind: box.kind, label: box.label, parent };
}

/**
 * Places a box. What lies in it goes along when it is moved, and stays when it is resized.
 *
 * @param boxes - The boxes.
 * @param id - The box.
 * @param box - Where it goes.
 * @returns The boxes.
 */
function placeDocExtensionEditorExampleBox(boxes: readonly DocExtensionEditorExampleBox[], id: string, box: DbxLayoutBox): readonly DocExtensionEditorExampleBox[] {
  const from = boxes.find((x) => x.id === id)?.box;
  const isMove = from != null && from.w === box.w && from.h === box.h;
  const placed = boxes.map((x) => (x.id === id ? { ...x, box } : x));
  const inside = isMove ? boxes.filter((x) => x.parent === id) : [];
  // counted from where the box was, so nothing moves when the same edit runs again
  return inside.reduce<readonly DocExtensionEditorExampleBox[]>((all, x) => placeDocExtensionEditorExampleBox(all, x.id, moveDbxLayoutBox(x.box, { x: box.x - (from?.x ?? 0), y: box.y - (from?.y ?? 0) })), placed);
}

function editDocExtensionEditorExamplePicture(picture: DocExtensionEditorExamplePicture, edit: DocExtensionEditorExamplePictureEdit): DocExtensionEditorExamplePicture | DbxEditorRefused {
  const { boxes, nextNumber } = picture;
  const id = edit.op === 'box.add' ? `box-${nextNumber}` : edit.id;
  const found = boxes.find((x) => x.id === id);
  const orderBefore = (before?: Maybe<string>) =>
    docExtensionEditorExampleOrderBefore(
      docExtensionEditorExampleBoxesOf(picture).filter((x) => x !== found),
      before
    );
  const change = (next: Partial<DocExtensionEditorExampleBox>): DocExtensionEditorExamplePicture => ({ ...picture, boxes: boxes.map((x) => (x === found ? { ...x, ...next } : x)) });
  let result: DocExtensionEditorExamplePicture | DbxEditorRefused;

  if (edit.op === 'box.add') {
    result = { boxes: [...boxes, { id, kind: edit.kind, label: edit.label, box: edit.box, order: orderBefore() }], nextNumber: nextNumber + 1 };
  } else if (found == null) {
    // when somebody else removed it meanwhile, nothing is left to do for a second Remove
    result = dbxEditorRefused({ code: 'NO_SUCH_BOX', message: 'That box is not on the picture any more.', at: id, isAlreadyDone: edit.op === 'box.remove' });
  } else if (edit.op === 'box.label' && edit.label.trim() === '') {
    result = dbxEditorRefused({ code: 'BOX_NEEDS_LABEL', message: 'A box needs a label.', at: id });
  } else if (edit.op === 'box.place' && edit.box.y < DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_SKY && found.kind === 'person') {
    result = dbxEditorRefused({ code: 'PERSON_IN_SKY', message: 'A person cannot fly. Leave some sky above.', at: id });
  } else if (edit.op === 'box.move' && edit.before != null && (edit.before === id || !boxes.some((x) => x.id === edit.before))) {
    result = dbxEditorRefused({ code: 'NO_SUCH_PLACE', message: 'The box it should go before is not there any more.', at: edit.before });
  } else {
    switch (edit.op) {
      case 'box.place':
        result = { ...picture, boxes: placeDocExtensionEditorExampleBox(boxes, id, edit.box) };
        break;
      case 'box.move':
        result = change({ order: orderBefore(edit.before) });
        break;
      case 'box.label':
        result = change({ label: edit.label });
        break;
      case 'box.kind':
        result = change({ kind: edit.kind });
        break;
      case 'box.remove':
        result = { ...picture, boxes: boxes.filter((x) => x !== found) };
        break;
    }
  }

  return result;
}

export const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MODEL: DocExtensionEditorExampleModel<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit> = {
  edit: editDocExtensionEditorExamplePicture,
  cellsOf: (picture) => {
    const cells: DocExtensionEditorExampleCells = {};

    picture.boxes.forEach(({ id, kind, label, parent, box, order }) => {
      cells[`${id}#kind`] = kind;
      cells[`${id}#label`] = label;
      cells[`${id}#parent`] = parent;
      cells[`${id}#box`] = box;
      cells[`${id}#order`] = order;
    });

    return cells;
  },
  documentOf: (cells, { nextNumber }) => ({
    nextNumber,
    boxes: Object.keys(cells)
      .filter((x) => x.endsWith('#kind'))
      .map((x) => x.slice(0, -'#kind'.length))
      .map((id) => ({ id, kind: cells[`${id}#kind`] as DocFormLayoutBoxKind, label: cells[`${id}#label`] as string, parent: cells[`${id}#parent`] as Maybe<string>, box: cells[`${id}#box`] as DbxLayoutBox, order: cells[`${id}#order`] as number }))
  }),
  nodeOf: docExtensionEditorExamplePictureNodeOf,
  editsForMove: (picture, { address, container, before }: DbxEditorMove) => {
    const isAllowed = container == null && before !== address && docExtensionEditorExamplePictureNodeOf(picture, address) != null;
    return isAllowed ? [{ op: 'box.move', id: address, before }] : undefined;
  },
  namesNewThings: true
};

// MARK: Drafts
/**
 * How a box is moved and resized.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BOXES: DbxEditorBoxesConfig<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit> = {
  editsOf: (_picture, { id, box }) => [{ op: 'box.place', id, box }],
  labelOf: (picture, id) => `Move ${docExtensionEditorExamplePictureNodeOf(picture, id)?.label ?? 'box'}`
};

/**
 * How the label of a box is typed.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_LABEL: DbxEditorTextConfig<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit> = {
  read: (picture, address) => picture.boxes.find((x) => x.id === address)?.label,
  editsOf: (id, label) => [{ op: 'box.label', id, label }],
  label: 'Type label',
  isSingleLine: true
};

// MARK: Tools
function placeDocExtensionEditorExampleBoxes(picture: DocExtensionEditorExamplePicture, selection: readonly DbxEditorNode[], leftOf: (box: DbxLayoutBox) => number): readonly DocExtensionEditorExamplePictureEdit[] {
  const selected = new Set(selection.map((x) => x.address));
  return picture.boxes.filter((x) => selected.has(x.id)).map(({ id, box }) => ({ op: 'box.place', id, box: { ...box, x: leftOf(box) } }));
}

export type DocExtensionEditorExamplePictureTool = DbxEditorTool<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit>;

/**
 * How many boxes a tool takes at once.
 */
const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MAX_BOXES = 20;

/**
 * The tools of the picture that are only a button. A tool has the name of its edit, so some have the same one.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BUTTON_TOOLS: readonly DocExtensionEditorExamplePictureTool[] = [
  { name: 'box.kind', label: 'Make it a thing', icon: 'category', kinds: ['person'], max: DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MAX_BOXES, edits: ({ selection }) => selection.map((x) => ({ op: 'box.kind', id: x.address, kind: 'thing' })) },
  { name: 'box.kind', label: 'Make it a person', icon: 'person', kinds: ['thing'], max: DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MAX_BOXES, edits: ({ selection }) => selection.map((x) => ({ op: 'box.kind', id: x.address, kind: 'person' })) },
  { name: 'box.place', label: 'Move to the left edge', icon: 'align_horizontal_left', kinds: ['person', 'thing'], max: DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MAX_BOXES, edits: ({ document, selection }) => placeDocExtensionEditorExampleBoxes(document, selection, () => 0) },
  { name: 'box.place', label: 'Move to the right edge', icon: 'align_horizontal_right', kinds: ['person', 'thing'], max: DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MAX_BOXES, edits: ({ document, selection }) => placeDocExtensionEditorExampleBoxes(document, selection, ({ w }) => 1 - w) },
  { name: 'box.remove', label: 'Remove', icon: 'delete', kinds: ['person', 'thing'], max: DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MAX_BOXES, edits: ({ selection }) => selection.map((x) => ({ op: 'box.remove', id: x.address })) },
  { name: 'box.add', label: 'Add a box', icon: 'add_box', kinds: ['person', 'thing'], min: 0, edits: () => [{ op: 'box.add', kind: 'thing', label: 'New box', box: DEFAULT_DBX_LAYOUT_BOX_NEW_BOX }] }
];

// MARK: Example
const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE: DocExtensionEditorExamplePicture = {
  nextNumber: 7,
  boxes: [
    { id: 'box-1', kind: 'person', label: 'Ada', order: 1, box: { x: 0.1, y: 0.35, w: 0.16, h: 0.6 } },
    { id: 'box-2', kind: 'thing', label: 'House', order: 2, box: { x: 0.57, y: 0.25, w: 0.32, h: 0.5 } },
    { id: 'box-3', kind: 'thing', label: 'Sun', order: 3, box: { x: 0.75, y: 0.08, w: 0.15, h: 0.24 } },
    { id: 'box-4', kind: 'thing', label: 'Door', order: 4, parent: 'box-2', box: { x: 0.7, y: 0.55, w: 0.06, h: 0.2 } },
    { id: 'box-5', kind: 'thing', label: 'Door knob', order: 5, parent: 'box-4', box: { x: 0.745, y: 0.645, w: 0.008, h: 0.014 } },
    { id: 'box-6', kind: 'thing', label: 'Horizon', order: 6, box: { x: 0, y: 0.745, w: 1, h: 0.01 } }
  ]
};

/**
 * Opens a new example picture.
 *
 * @returns The example.
 */
export function docExtensionEditorExamplePicture(): DocExtensionEditorExample<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit> {
  return {
    server: new DocExtensionEditorExampleServer('doc-extension-editor-picture', DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_MODEL, DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE),
    targets: (picture) => docExtensionEditorExampleBoxesOf(picture).map((x) => x.id),
    add: () => [{ op: 'box.add', kind: 'thing', label: 'Bird', box: { x: 0.35, y: 0.1, w: 0.1, h: 0.1 } }],
    remove: (_picture, address) => [{ op: 'box.remove', id: address }],
    rewrite: (_picture, address, by) => [{ op: 'box.label', id: address, label: `Named by ${by}` }],
    move: (picture, address) => {
      const box = picture.boxes.find((x) => x.id === address)?.box;
      return box == null ? undefined : [{ op: 'box.place', id: address, box: moveDbxLayoutBox(box, { x: box.x > 0.5 ? -0.2 : 0.2, y: 0 }) }];
    }
  };
}
