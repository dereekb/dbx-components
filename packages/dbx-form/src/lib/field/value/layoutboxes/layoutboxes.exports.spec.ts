import { describe, it, expect } from 'vitest';
import * as layoutBoxes from './index';
// the types have no value to look at: this import only compiles while each of them is still exported
import type {
  DbxLayoutBox,
  DbxLayoutBoxCorner,
  DbxLayoutBoxItem,
  DbxLayoutBoxesAddOption,
  DbxLayoutBoxesBoxChange,
  DbxLayoutBoxesCanvasComponentConfig,
  DbxLayoutBoxesCanvasSize,
  DbxLayoutBoxesCapConfig,
  DbxLayoutBoxesCapWarningFunction,
  DbxLayoutBoxesComponentConfig,
  DbxLayoutBoxesItemConfig,
  DbxLayoutBoxesItemConfigFunction,
  DbxLayoutBoxesItemStyle,
  DbxLayoutBoxesItemStyleFunction,
  DbxLayoutBoxesListPosition,
  DbxLayoutBoxesValue,
  NudgeDbxLayoutBoxParams,
  ResizeDbxLayoutBoxParams,
  UpdateDbxLayoutBoxItemBoxParams,
  UpdateDbxLayoutBoxItemDataParams
} from './index';

type ExportedTypes = [
  DbxLayoutBox,
  DbxLayoutBoxCorner,
  DbxLayoutBoxItem,
  DbxLayoutBoxesAddOption,
  DbxLayoutBoxesBoxChange,
  DbxLayoutBoxesCanvasComponentConfig,
  DbxLayoutBoxesCanvasSize,
  DbxLayoutBoxesCapConfig,
  DbxLayoutBoxesCapWarningFunction,
  DbxLayoutBoxesComponentConfig,
  DbxLayoutBoxesItemConfig,
  DbxLayoutBoxesItemConfigFunction,
  DbxLayoutBoxesItemStyle,
  DbxLayoutBoxesItemStyleFunction,
  DbxLayoutBoxesListPosition,
  DbxLayoutBoxesValue,
  NudgeDbxLayoutBoxParams,
  ResizeDbxLayoutBoxParams,
  UpdateDbxLayoutBoxItemBoxParams,
  UpdateDbxLayoutBoxItemDataParams<unknown>
];

describe('layoutboxes exports', () => {
  it.each([
    'DBX_LAYOUT_BOX_CORNERS',
    'DBX_LAYOUT_BOX_MIN_SIDE',
    'DBX_LAYOUT_BOX_NUDGE_SHIFT_STEP',
    'DBX_LAYOUT_BOX_NUDGE_STEP',
    'DBX_LAYOUT_BOX_PRECISION',
    'DEFAULT_DBX_LAYOUT_BOX_NEW_BOX',
    'DEFAULT_DBX_LAYOUT_BOXES_CANVAS_SIZE',
    'AbstractDbxLayoutBoxesItemDirective',
    'DbxLayoutBoxesCanvasComponent',
    'DbxLayoutBoxesComponent',
    'DbxLayoutBoxesItemRef',
    'addDbxLayoutBoxItem',
    'boundDbxLayoutBox',
    'countDbxLayoutBoxItems',
    'dbxLayoutBoxesCanvasAspectRatio',
    'defaultDbxLayoutBoxesCapWarning',
    'isSameDbxLayoutBox',
    'moveDbxLayoutBox',
    'nudgeDbxLayoutBox',
    'removeDbxLayoutBoxItem',
    'resizeDbxLayoutBox',
    'updateDbxLayoutBoxItemBox',
    'updateDbxLayoutBoxItemData'
  ])('should still export %s', (name) => {
    expect((layoutBoxes as Record<string, unknown>)[name]).toBeDefined();
  });

  it('should still export the types', () => {
    const count: ExportedTypes['length'] = 20;
    expect(count).toBe(20);
  });
});
