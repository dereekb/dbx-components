import { describe, expect, it } from 'vitest';
import { type DbxEditorLanding, type DbxEditorProposal } from './editor';
import { dbxEditorLandingsOf } from './editor.landing';
import { openTestEditor, type TestEditor } from '../test/editor';
import { addTestText, editTestPage, setTestText, TEST_PAGE, type TestEdit, type TestPage, testPageNodeOf, testPlaceOf, type TestUndo } from '../test/page';
import { waitMs } from '../test/server';

type TestProposal = DbxEditorProposal<TestPage, TestEdit, TestUndo>;

const proposalsOf = (x: TestEditor): readonly TestProposal[] => x.store.proposalsSignal();
const touchedBy = ({ result }: TestProposal) => (result.ok ? result.touched : result.refusal.code);

function landings(edits: readonly TestEdit[], from: TestPage = TEST_PAGE): readonly DbxEditorLanding[] {
  const run = editTestPage(from, edits);
  return run.ok ? dbxEditorLandingsOf({ source: { nodeOf: testPageNodeOf, placeOf: testPlaceOf }, document: from, proposed: run.page, touched: run.touched }) : [];
}

describe('dbxEditorLandingsOf()', () => {
  it('should say where a section that is new would land, and nothing about what lies in it', () => {
    expect(landings([addTestText('n', 'b')])).toEqual([{ address: 'n', container: undefined, followers: ['b', 'row', 'e'] }]);
    expect(landings([addTestText('n')])).toEqual([{ address: 'n', container: undefined, followers: [] }]);
  });

  it('should say where a section that moves would land', () => {
    expect(landings([{ op: 'section.move', section: 'e', container: 'row', before: 'd' }])).toEqual([{ address: 'e', container: 'row', followers: ['d'] }]);
  });

  it('should pass over what is new too when it says what comes after', () => {
    expect(landings([addTestText('n', 'b'), addTestText('m', 'n')]).map((x) => [x.address, x.followers[0]])).toEqual([
      ['n', 'b'],
      ['m', 'b']
    ]);
  });

  it('should leave out what lies in something new', () => {
    const edits: TestEdit[] = [
      { op: 'section.add', section: { id: 'cols', kind: 'columns', slots: {} }, before: 'e' },
      { op: 'section.add', section: { id: 'n', kind: 'text', slots: { text: 'N' } }, container: 'cols' }
    ];
    expect(landings(edits).map((x) => x.address)).toEqual(['cols']);
  });

  it('should not take a change for a move, also when what comes after it goes', () => {
    expect(landings([setTestText('b', 'B2')])).toEqual([]);
    expect(
      landings([
        { op: 'section.hide', section: 'b', hidden: true },
        { op: 'section.remove', section: 'row' }
      ])
    ).toEqual([]);
  });

  it('should end when an app says that two things come after each other', () => {
    const nodeOf = (_page: unknown, address: string) => ({ address, kind: 'text', label: address });
    const placeOf = (_page: unknown, address: string) => ({ before: address === 'a' ? 'b' : 'a' });
    expect(dbxEditorLandingsOf({ source: { nodeOf, placeOf }, document: {}, proposed: {}, touched: ['a'] })).toEqual([]);
  });
});

describe('DbxEditorStore proposals', () => {
  it('should work out what accepting each pending entry would come to', async () => {
    const x = await openTestEditor('manual');
    x.server.editByOther([setTestText('b', 'B2')], 'claude', true);
    x.server.editByOther([addTestText('n', 'e')], 'claude', true);
    await waitMs(5);

    expect(proposalsOf(x).map((y) => [y.entry.id, touchedBy(y), y.landings.map((z) => z.followers), y.isShown])).toEqual([
      ['e-1', ['b/text'], [], false],
      ['e-2', ['n', 'n/text'], [['e']], false]
    ]);
    expect(x.layout).toBe('a b row(c d) e'); // nothing changed
    expect(x.unsavedCount).toBe(0);
    x.close();
  });

  it('should have no landings from a source that cannot say where things are', async () => {
    const x = await openTestEditor('manual', { hasNoPlaces: true });
    x.server.editByOther([addTestText('n', 'e')], 'claude', true);
    await waitMs(5);

    expect(proposalsOf(x).map((y) => [touchedBy(y), y.landings])).toEqual([[['n', 'n/text'], []]]);
    x.close();
  });

  it('should work them out again when the document changes, and say when one does not fit any more', async () => {
    const x = await openTestEditor('manual');
    x.server.editByOther([setTestText('b', 'B2')], 'claude', true);
    await waitMs(5);
    await x.store.commit({ edits: [{ op: 'section.remove', section: 'b' }] });
    await waitMs(5);
    expect(proposalsOf(x).map(touchedBy)).toEqual(['unknown-section']);

    await x.store.undo();
    await waitMs(5);
    expect(proposalsOf(x).map(touchedBy)).toEqual([['b/text']]);
    x.close();
  });

  it('should not work them out for each step of a draft', async () => {
    const x = await openTestEditor('manual');
    x.server.editByOther([setTestText('b', 'B2')], 'claude', true);
    await waitMs(5);
    const before = proposalsOf(x);
    const draft = x.store.beginDraft();
    draft.update([setTestText('e', 'E1')]);
    await waitMs(5);
    draft.update([setTestText('e', 'E2')]);
    await waitMs(5);

    expect(x.text('e')).toBe('E2');
    expect(proposalsOf(x)).toBe(before);
    await draft.commit();
    await waitMs(5);
    expect(proposalsOf(x)).not.toBe(before);
    x.close();
  });

  it('should leave out one that an unsaved change accepts, and bring it back with Undo', async () => {
    const x = await openTestEditor('manual');
    x.server.editByOther([setTestText('b', 'B2')], 'claude', true);
    await waitMs(5);
    await x.store.accept(proposalsOf(x)[0].entry);
    await waitMs(5);
    expect(proposalsOf(x)).toEqual([]);

    await x.store.undo();
    await waitMs(5);
    expect(proposalsOf(x).map(touchedBy)).toEqual([['b/text']]);
    x.close();
  });

  it('should get to every one of them while the document keeps changing', async () => {
    const x = await openTestEditor('manual', { applyMs: 5 });
    ['a', 'b', 'e'].forEach((y) => x.server.editByOther([setTestText(y, `${y}2`)], 'claude', true));

    for (let i = 0; i < 8; i += 1) {
      await x.store.commit({ edits: [setTestText('d', `D${i}`)], answerWhen: 'shown' });
    }

    expect(proposalsOf(x)).toHaveLength(3);
    x.close();
  });
});

describe('DbxEditorStore.showProposal()', () => {
  async function openWithProposals(saveMode: 'each' | 'manual' = 'manual'): Promise<TestEditor> {
    const x = await openTestEditor(saveMode);
    x.server.editByOther([setTestText('b', 'B2')], 'claude', true);
    x.server.editByOther([addTestText('n', 'e')], 'claude', true);
    await waitMs(5);
    return x;
  }

  it('should draw the page as it would be, and change nothing', async () => {
    const x = await openWithProposals();
    expect(await x.store.showProposal('e-2')).toBe(true);
    expect(x.layout).toBe('a b row(c d) n e');
    expect(proposalsOf(x).map((y) => y.isShown)).toEqual([false, true]);
    expect(x.store.nodeOf('n')?.label).toBe('text n');
    expect(x.unsavedCount).toBe(0);
    expect(x.store.hasUnsavedSignal()).toBe(false);

    expect(await x.store.showProposal()).toBe(false);
    expect(x.layout).toBe('a b row(c d) e');
    x.close();
  });

  it('should answer false for an entry that is not pending or does not fit, and leave the page', async () => {
    const x = await openWithProposals();
    await x.store.commit({ edits: [{ op: 'section.remove', section: 'b' }] });
    expect(await x.store.showProposal('e-1')).toBe(false);
    expect(await x.store.showProposal('e-9')).toBe(false);
    expect(x.layout).toBe('a row(c d) e');
    x.close();
  });

  it('should move nothing on the page when the one on show is accepted', async () => {
    const x = await openWithProposals('each');
    await x.store.showProposal('e-2');
    const from = x.shown.length;
    expect((await x.store.accept(proposalsOf(x)[1].entry)).ok).toBe(true);
    await waitMs(20);

    expect(x.shown.slice(from).every((y) => y.sections.some((z) => z.id === 'n'))).toBe(true);
    expect(x.serverLayout).toBe('a b row(c d) n e');
    expect(proposalsOf(x).map((y) => [y.entry.id, y.isShown])).toEqual([['e-1', false]]);
    x.close();
  });

  it.each<[string, (x: TestEditor) => unknown, string]>([
    ['an edit', (x) => x.store.commit({ edits: [setTestText('a', 'A2')] }), 'a b row(c d) e'],
    ['a draft', (x) => x.store.beginDraft().update([setTestText('a', 'A2')]), 'a b row(c d) e'],
    ['a move', (x) => x.store.move({ address: 'a' }), 'b row(c d) e a'],
    ['Undo', (x) => x.store.undo(), 'a b row(c d) e'],
    ['a decline', (x) => x.store.decline(proposalsOf(x)[1].entry), 'a b row(c d) e']
  ])('should end with %s', async (_name, act, layout) => {
    const x = await openWithProposals();
    await x.store.showProposal('e-2');
    await act(x);
    await waitMs(5);
    expect(proposalsOf(x).some((y) => y.isShown)).toBe(false);
    expect(x.layout).toBe(layout);
    x.close();
  });

  it('should make an open draft a change first', async () => {
    const x = await openWithProposals();
    x.store.beginDraft().update([setTestText('a', 'A2')]);
    expect(await x.store.showProposal('e-2')).toBe(true);
    expect([x.text('a'), x.layout, x.unsavedCount]).toEqual(['A2', 'a b row(c d) n e', 1]);
    x.close();
  });

  it('should follow what somebody else changes meanwhile, and end when it does not fit any more', async () => {
    const x = await openWithProposals();
    await x.store.showProposal('e-1');
    x.server.editByOther([setTestText('a', 'A9')]);
    await waitMs(5);
    expect([x.text('a'), x.text('b')]).toEqual(['A9', 'B2']);

    x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
    await waitMs(5);
    expect(x.layout).toBe('a row(c d) e');
    expect(proposalsOf(x).some((y) => y.isShown)).toBe(false);
    x.close();
  });
});

describe('DbxEditorStore differences', () => {
  const listed = (x: TestEditor) => x.store.differencesSignal().map((y) => [y.at, y.state, y.node?.label, y.parent?.address]);

  it('should list what the unsaved changes make different, and nothing once it is saved', async () => {
    const x = await openTestEditor('manual');
    expect(listed(x)).toEqual([]);
    await x.store.commit({ edits: [setTestText('d', 'D2')] });
    await x.store.commit({ edits: [{ op: 'section.remove', section: 'a' }] });
    await x.store.commit({ edits: [addTestText('n')] });
    await waitMs(5);

    expect(listed(x)).toEqual(
      expect.arrayContaining([
        ['d/text', 'changed', 'text', 'd'],
        ['a', 'removed', 'heading a', undefined],
        ['a/text', 'removed', 'text', 'a'],
        ['n', 'added', 'text n', undefined]
      ])
    );
    expect(x.store.differencesSignal().find((y) => y.at === 'd/text')).toMatchObject({ before: 'D', after: 'D2' });

    await x.store.save();
    expect(listed(x)).toEqual([]);
    x.close();
  });

  it('should leave out the open draft, and what was undone or changed back', async () => {
    const x = await openTestEditor('manual');
    const draft = x.store.beginDraft();
    draft.update([setTestText('b', 'B2')]);
    await waitMs(5);
    expect(listed(x)).toEqual([]);

    await draft.commit();
    await waitMs(5);
    expect(listed(x)).toEqual([['b/text', 'changed', 'text', 'b']]);

    await x.store.commit({ edits: [setTestText('b', 'B')] });
    await waitMs(5);
    expect(listed(x)).toEqual([]);

    await x.store.undo();
    await waitMs(5);
    expect(listed(x)).toEqual([['b/text', 'changed', 'text', 'b']]);
    await x.store.undo();
    expect(listed(x)).toEqual([]);
    x.close();
  });

  it('should compare with what somebody else saved meanwhile', async () => {
    const x = await openTestEditor('manual');
    await x.store.commit({ edits: [setTestText('b', 'B2')] });
    x.server.editByOther([setTestText('b', 'B9')]);
    await waitMs(5);
    expect(x.store.differencesSignal()).toEqual([expect.objectContaining({ at: 'b/text', before: 'B9', after: 'B2' })]);
    x.close();
  });
});
