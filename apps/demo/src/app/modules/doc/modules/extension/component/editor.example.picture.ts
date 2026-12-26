import { type DbxEditorAddress, type DbxEditorBoxesConfig, type DbxEditorNode, type DbxEditorRefused, dbxEditorRefused, type DbxEditorTextConfig, type DbxEditorTool } from '@dereekb/dbx-web/editor';
import { DEFAULT_DBX_LAYOUT_BOX_NEW_BOX, type DbxLayoutBox, type DbxLayoutBoxesValue, moveDbxLayoutBox } from '@dereekb/dbx-web/layout-boxes';
import { type Maybe } from '@dereekb/util';
import { type DocFormLayoutBoxData, type DocFormLayoutBoxKind } from '../../form/component/layoutboxes.example';
import { type DocExtensionEditorExample, type DocExtensionEditorExampleCells, type DocExtensionEditorExampleModel, DocExtensionEditorExampleServer } from './editor.example.server';

// MARK: Picture
/**
 * One box on the example picture. Its id is also its address.
 */
export interface DocExtensionEditorExampleBox {
  readonly id: string;
  readonly kind: DocFormLayoutBoxKind;
  readonly label: string;
  readonly box: DbxLayoutBox;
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
  | { readonly op: 'box.label'; readonly id: string; readonly label: string }
  | { readonly op: 'box.kind'; readonly id: string; readonly kind: DocFormLayoutBoxKind }
  | { readonly op: 'box.add'; readonly kind: DocFormLayoutBoxKind; readonly label: string; readonly box: DbxLayoutBox }
  | { readonly op: 'box.remove'; readonly id: string };

/**
 * The boxes as the picture canvas takes them.
 *
 * @param picture - The picture.
 * @returns The items. Each has its id, so the selection and a drag stay on their box when the list changes.
 */
export function docExtensionEditorExamplePictureItems(picture: DocExtensionEditorExamplePicture): DbxLayoutBoxesValue<DocFormLayoutBoxData> {
  return picture.boxes.map(({ id, box, kind, label }) => ({ id, box, data: { kind, label } }));
}

// MARK: Editing
function docExtensionEditorExamplePictureNodeOf(picture: DocExtensionEditorExamplePicture, address: DbxEditorAddress): Maybe<DbxEditorNode> {
  const box = picture.boxes.find((x) => x.id === address);
  return box == null ? undefined : { address, kind: box.kind, label: box.label };
}

function editDocExtensionEditorExamplePicture(picture: DocExtensionEditorExamplePicture, edit: DocExtensionEditorExamplePictureEdit): DocExtensionEditorExamplePicture | DbxEditorRefused {
  const { boxes, nextNumber } = picture;
  const id = edit.op === 'box.add' ? `box-${nextNumber}` : edit.id;
  const found = boxes.find((x) => x.id === id);
  const change = (next: Partial<DocExtensionEditorExampleBox>): DocExtensionEditorExamplePicture => ({ ...picture, boxes: boxes.map((x) => (x === found ? { ...x, ...next } : x)) });
  let result: DocExtensionEditorExamplePicture | DbxEditorRefused;

  if (edit.op === 'box.add') {
    result = { boxes: [...boxes, { id, kind: edit.kind, label: edit.label, box: edit.box }], nextNumber: nextNumber + 1 };
  } else if (found == null) {
    // when somebody else removed it meanwhile, nothing is left to do for a second Remove
    result = dbxEditorRefused({ code: 'NO_SUCH_BOX', message: 'That box is not on the picture any more.', at: id, isAlreadyDone: edit.op === 'box.remove' });
  } else if (edit.op === 'box.label' && edit.label.trim() === '') {
    result = dbxEditorRefused({ code: 'BOX_NEEDS_LABEL', message: 'A box needs a label.', at: id });
  } else {
    switch (edit.op) {
      case 'box.place':
        result = change({ box: edit.box });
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

    picture.boxes.forEach(({ id, kind, label, box }) => {
      cells[`${id}#kind`] = kind;
      cells[`${id}#label`] = label;
      cells[`${id}#box`] = box;
    });

    return cells;
  },
  documentOf: (cells, { nextNumber }) => ({
    nextNumber,
    boxes: Object.keys(cells)
      .filter((x) => x.endsWith('#kind'))
      .map((x) => x.slice(0, -'#kind'.length))
      .map((id) => ({ id, kind: cells[`${id}#kind`] as DocFormLayoutBoxKind, label: cells[`${id}#label`] as string, box: cells[`${id}#box`] as DbxLayoutBox }))
  }),
  nodeOf: docExtensionEditorExamplePictureNodeOf,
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
export type DocExtensionEditorExamplePictureTool = DbxEditorTool<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit>;

/**
 * The tools of the picture that are only a button.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BUTTON_TOOLS: readonly DocExtensionEditorExamplePictureTool[] = [
  { name: 'box.kind-thing', label: 'Make it a thing', icon: 'category', kinds: ['person'], edits: ({ selection }) => selection.map((x) => ({ op: 'box.kind', id: x.address, kind: 'thing' })) },
  { name: 'box.kind-person', label: 'Make it a person', icon: 'person', kinds: ['thing'], edits: ({ selection }) => selection.map((x) => ({ op: 'box.kind', id: x.address, kind: 'person' })) },
  { name: 'box.remove', label: 'Remove', icon: 'delete', kinds: ['person', 'thing'], edits: ({ selection }) => selection.map((x) => ({ op: 'box.remove', id: x.address })) },
  { name: 'box.add', label: 'Add a box', icon: 'add_box', kinds: ['person', 'thing'], min: 0, edits: () => [{ op: 'box.add', kind: 'thing', label: 'New box', box: DEFAULT_DBX_LAYOUT_BOX_NEW_BOX }] }
];

// MARK: Example
const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE: DocExtensionEditorExamplePicture = {
  nextNumber: 4,
  boxes: [
    { id: 'box-1', kind: 'person', label: 'Ada', box: { x: 0.1, y: 0.35, w: 0.16, h: 0.6 } },
    { id: 'box-2', kind: 'thing', label: 'House', box: { x: 0.57, y: 0.25, w: 0.32, h: 0.5 } },
    { id: 'box-3', kind: 'thing', label: 'Sun', box: { x: 0.75, y: 0.08, w: 0.15, h: 0.24 } }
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
    targets: (picture) => picture.boxes.map((x) => x.id),
    rewrite: (_picture, address, by) => [{ op: 'box.label', id: address, label: `Named by ${by}` }],
    move: (picture, address) => {
      const box = picture.boxes.find((x) => x.id === address)?.box;
      return box == null ? undefined : [{ op: 'box.place', id: address, box: moveDbxLayoutBox(box, { x: box.x > 0.5 ? -0.2 : 0.2, y: 0 }) }];
    }
  };
}
