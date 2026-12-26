import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { type Maybe } from '@dereekb/util';
import { openTestEditor, type OpenTestEditorInput, type TestEditor } from '../test/editor';
import { setTestText, type TestEdit, type TestPage } from '../test/page';
import { waitMs } from '../test/server';
import { type DbxEditorDragChange, type DbxEditorDragDraft, dbxEditorDragDraft } from './editor.drag.draft';
import { type DbxEditorSaveMode } from './editor.session';

const KEYS_REST = 30;

interface TestDragChange extends DbxEditorDragChange {
  readonly x: number;
}

describe('dbxEditorDragDraft()', () => {
  const opened: TestEditor[] = [];

  async function open(saveMode: DbxEditorSaveMode, input?: OpenTestEditorInput) {
    const editor = await openTestEditor(saveMode, input);
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const drag: DbxEditorDragDraft<TestDragChange> = runInInjectionContext(injector, () =>
      dbxEditorDragDraft<TestPage, TestEdit, TestDragChange>({
        session: editor.store,
        // a thing that is dragged past 100 is one the page does not know
        editsOf: (_document, { id, x }) => [setTestText(x > 100 ? 'nope' : id, `${x}`)],
        labelOf: (document, id) => `Drag ${document.sections.find((y) => y.id === id)?.kind}`,
        keysRest: KEYS_REST
      })
    );

    opened.push(editor);
    return { editor, drag, injector };
  }

  const saved = (editor: TestEditor) => editor.changes.map((x) => (x.type === 'edit' ? x.edits.map((y) => (y.op === 'section.set' ? `${y.section}=${y.value}` : y.op)).join() : x.type));

  afterEach(() => opened.splice(0).forEach((x) => x.close()));

  it('should make a drag one change, and show each step before it is in the document', async () => {
    const { editor, drag } = await open('manual', { applyMs: 5 });

    drag.move({ id: 'a', x: 1 });
    expect([drag.movingSignal(), editor.text('a'), editor.status.isDrafting]).toEqual([{ id: 'a', x: 1 }, 'A', true]);
    drag.move({ id: 'a', x: 2 });
    await waitMs(20);
    expect(editor.text('a')).toBe('2');

    drag.drop({ id: 'a', x: 3 });
    expect(drag.movingSignal()).toEqual({ id: 'a', x: 3 }); // it stays where it was let go
    await waitMs(20);
    expect([drag.movingSignal(), editor.text('a'), saved(editor), editor.changes[0].label]).toEqual([undefined, '3', ['a=3'], 'Drag heading']);
  });

  it('should make a key that is held down one change, once it rests', async () => {
    const { editor, drag } = await open('each');

    for (let x = 1; x <= 5; x += 1) {
      drag.drop({ id: 'a', x });
      await waitMs(KEYS_REST / 3);
    }

    expect([saved(editor), drag.movingSignal()?.x]).toEqual([[], 5]);
    await waitMs(KEYS_REST * 3);
    expect([saved(editor), editor.serverText('a')]).toEqual([['a=5'], '5']);

    drag.drop({ id: 'a', x: 6 });
    drag.drop({ id: 'b', x: 1 }); // another thing does not wait for the rest of the first one
    await waitMs(KEYS_REST * 3);
    expect(saved(editor)).toEqual(['a=5', 'a=6', 'b=1']);
  });

  it('should put it back at once when the drag is given up, or an Undo takes it', async () => {
    const { editor, drag } = await open('manual');

    drag.move({ id: 'a', x: 1 });
    await waitMs(1);
    drag.cancel();
    expect([drag.movingSignal(), editor.text('a'), editor.status.isDrafting]).toEqual([undefined, 'A', false]);

    drag.drop({ id: 'a', x: 2 });
    await waitMs(1);
    void editor.store.undo();
    expect([drag.movingSignal(), editor.text('a')]).toEqual([undefined, 'A']);
    await waitMs(KEYS_REST * 2);
    expect(saved(editor)).toEqual([]);

    drag.drop({ id: 'a', x: 2 }); // the same place again is a new step
    await waitMs(KEYS_REST * 2);
    expect(saved(editor)).toEqual(['a=2']);
  });

  it('should go on with another change when a save ends the draft in the middle of a drag', async () => {
    const { editor, drag } = await open('manual', { applyMs: 10 });

    drag.move({ id: 'a', x: 1 });
    void editor.store.save();
    drag.drop({ id: 'a', x: 2 }); // let go while the save works on it
    await waitMs(60);
    expect([saved(editor), editor.text('a'), drag.movingSignal()]).toEqual([['a=1', 'a=2'], '2', undefined]);
  });

  it('should make no change of letting go right where a save ended the draft', async () => {
    const { editor, drag } = await open('manual');

    drag.move({ id: 'a', x: 1 });
    await editor.store.save();
    expect(drag.movingSignal()).toBeUndefined();
    drag.drop({ id: 'a', x: 1 });
    await waitMs(KEYS_REST * 2);
    expect(saved(editor)).toEqual(['a=1']);
  });

  it('should say why it was refused until the next step', async () => {
    const { editor, drag } = await open('manual');

    drag.move({ id: 'a', x: 1 });
    drag.move({ id: 'a', x: 101 });
    await waitMs(5);
    expect([drag.refusalSignal()?.code, editor.text('a')]).toEqual(['unknown-section', '1']);

    drag.drop({ id: 'a', x: 101 });
    await waitMs(5);
    expect([drag.refusalSignal()?.code, editor.text('a'), drag.movingSignal()]).toEqual(['unknown-section', 'A', undefined]);

    drag.move({ id: 'a', x: 2 });
    await waitMs(5);
    expect(drag.refusalSignal()).toBeUndefined();

    drag.drop({ id: 'a', x: 101 });
    await waitMs(5);
    drag.clearRefusal();
    expect(drag.refusalSignal()).toBeUndefined();
  });

  it('should keep it where it is when its edits could not be run, and make them with the next step', async () => {
    const { editor, drag } = await open('manual');
    const source = editor.server.source();
    let isBroken = false;
    editor.store.setSource({ ...source, apply: (input) => (isBroken ? Promise.reject(new Error('no connection')) : source.apply(input)) });
    await waitMs(1);

    drag.move({ id: 'a', x: 1 });
    await waitMs(1);
    isBroken = true;
    drag.drop({ id: 'a', x: 2 });
    await waitMs(5);
    expect([drag.refusalSignal()?.message, drag.movingSignal()?.x, saved(editor)]).toEqual(['no connection', 2, []]);

    isBroken = false;
    drag.drop({ id: 'a', x: 3 });
    await waitMs(KEYS_REST * 2);
    expect([drag.refusalSignal(), drag.movingSignal(), saved(editor)]).toEqual([undefined, undefined, ['a=3']]);
  });

  it('should commit what is still being moved when its part of the page goes', async () => {
    const { editor, drag, injector } = await open('manual');
    drag.drop({ id: 'a', x: 1 });
    injector.destroy();
    await waitMs(5);
    expect(saved(editor)).toEqual(['a=1']);
  });

  it('should do nothing for a thing with no id, or with no editor around', async () => {
    const { editor, drag } = await open('manual');
    drag.move({ x: 1 });
    drag.drop({ x: 1 });
    expect([drag.movingSignal(), editor.status.isDrafting]).toEqual([undefined, false]);

    const labels: Maybe<string>[] = [];
    const alone = TestBed.runInInjectionContext(() => dbxEditorDragDraft<TestPage, TestEdit, TestDragChange>({ editsOf: () => [], labelOf: (_document, id) => labels[labels.push(id) - 1] ?? '' }));
    alone.move({ id: 'a', x: 1 });
    alone.drop({ id: 'a', x: 2 });
    alone.cancel();
    expect([alone.movingSignal(), alone.refusalSignal(), labels]).toEqual([undefined, undefined, []]);
  });
});
