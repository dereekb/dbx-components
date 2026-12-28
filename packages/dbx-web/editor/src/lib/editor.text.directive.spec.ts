import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { type Maybe } from '@dereekb/util';
import { setTestText, TEST_PAGE, type TestEdit, type TestPage, testPageText, type TestUndo } from '../test/page';
import { TestServer, type TestSource, type TestSourceInput, waitMs } from '../test/server';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorSectionDirective } from './editor.section.directive';
import { type DbxEditorSaveMode, type DbxEditorSession } from './editor.session';
import { type DbxEditorTextConfig, DbxEditorTextDirective } from './editor.text.directive';

const TEXT: DbxEditorTextConfig<TestPage, TestEdit> = {
  read: testPageText,
  // the page takes no text with a question mark, which stands for one it refuses
  editsOf: (section, text) => [setTestText(text.includes('?') ? 'nope' : section, text)]
};

const TRIMMED_TEXT: DbxEditorTextConfig<TestPage, TestEdit> = { ...TEXT, editsOf: (section, text) => [setTestText(section, text.trim())], isSame: (typed, kept) => typed.trim() === kept.trim(), label: 'Edit note' };

@Component({
  template: `
    <div [dbxEditor]="source()" #editor="dbxEditor" [dbxEditorSaveMode]="saveMode()">
      @for (section of editor.session.documentSignal()?.sections ?? []; track section.id) {
        @if (section.slots['text'] !== undefined && !hidden().includes(section.id)) {
          <div [id]="section.id" [dbxEditorSection]="section.id"><span [dbxEditorText]="section.id" [dbxEditorTextConfig]="section.kind === 'heading' ? heading : text"></span></div>
        }
      }
      <textarea class="note" aria-label="Note" [dbxEditorText]="noteOf()" [dbxEditorTextConfig]="note()" #noteText="dbxEditorText"></textarea>
      <p class="why">{{ noteText.refusalSignal()?.message }}</p>
      <button type="button">Elsewhere</button>
    </div>
  `,
  imports: [DbxEditorDirective, DbxEditorSectionDirective, DbxEditorTextDirective]
})
class TestTextEditorComponent {
  readonly source = signal<Maybe<TestSource>>(undefined);
  readonly saveMode = signal<DbxEditorSaveMode>('manual');
  readonly hidden = signal<readonly string[]>([]);
  readonly noteOf = signal<Maybe<string>>('e');
  readonly text = TEXT;
  readonly heading: DbxEditorTextConfig<TestPage, TestEdit> = { ...TEXT, isSingleLine: true, fieldLabel: 'Heading' };
  readonly note = signal(TRIMMED_TEXT);
}

@Component({
  template: `
    <h2><span class="page" [dbxEditorText]="'a'" [dbxEditorTextConfig]="text" [dbxEditorTextValue]="value()"></span></h2>
  `,
  imports: [DbxEditorTextDirective]
})
class TestTextAloneComponent {
  readonly value = signal<Maybe<string>>('Hello');
  readonly text = TEXT;
}

class TestTextEditor {
  constructor(
    readonly fixture: ComponentFixture<TestTextEditorComponent>,
    readonly server: TestServer
  ) {}

  get session(): DbxEditorSession<TestPage, TestEdit, TestUndo> {
    return this.fixture.debugElement.children[0].injector.get(DbxEditorDirective).session as DbxEditorSession<TestPage, TestEdit, TestUndo>;
  }

  get canvas(): DbxEditorCanvas {
    return this.fixture.debugElement.children[0].injector.get(DbxEditorCanvas);
  }

  get undo(): Maybe<string> {
    return this.session.statusSignal().undo;
  }

  get unsaved(): readonly string[] {
    return this.session.statusSignal().unsaved.map((x) => (x.type === 'edit' && x.edits[0].op === 'section.set' ? `${x.edits[0].section}=${x.edits[0].value}` : x.type));
  }

  one<T extends HTMLElement>(selector: string): T {
    return (this.fixture.nativeElement as HTMLElement).querySelector<T>(selector) as T;
  }

  text(section: string): Maybe<string> {
    return testPageText(this.session.documentSignal(), section);
  }

  /**
   * Puts the caret into a text and replaces it, as typing does. A text on the page keeps its caret at the end.
   *
   * @param selector - The element.
   * @param text - The whole text afterwards.
   */
  type(selector: string, text: string): void {
    const element = this.one(selector);
    element.focus();

    if (element instanceof HTMLTextAreaElement) {
      element.value = text;
    } else {
      element.textContent = text;
      document.getSelection()?.collapse(element.firstChild ?? element, text.length);
    }

    element.dispatchEvent(new Event('input', { bubbles: true }));
  }

  key(selector: string, key: string, init?: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    this.one(selector).dispatchEvent(event);
    return event;
  }

  leave(): Promise<void> {
    this.one('button').focus();
    return this.settle();
  }

  async settle(ms = 10): Promise<void> {
    await waitMs(ms);
    await this.fixture.whenStable();
  }
}

describe('[dbxEditorText]', () => {
  const A = '#a > span';
  const B = '#b > span';
  const NOTE = '.note';
  const opened: ComponentFixture<unknown>[] = [];

  async function open(saveMode: DbxEditorSaveMode, input?: TestSourceInput): Promise<TestTextEditor> {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const server = new TestServer(TEST_PAGE);
    const fixture = TestBed.createComponent(TestTextEditorComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentInstance.saveMode.set(saveMode);
    fixture.componentInstance.source.set(server.source(input));
    opened.push(fixture);

    const x = new TestTextEditor(fixture, server);
    await x.settle();
    return x;
  }

  afterEach(() => {
    opened.splice(0).forEach((x) => {
      x.destroy();
      (x.nativeElement as HTMLElement).remove();
    });
  });

  it('should only draw the text with no editor around', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(TestTextAloneComponent);
    opened.push(fixture);
    await fixture.whenStable();
    const element = (fixture.nativeElement as HTMLElement).querySelector('.page') as HTMLElement;
    expect([element.textContent, element.getAttributeNames(), Array.from(element.classList).sort((a, b) => a.localeCompare(b))]).toEqual(['Hello', ['class'], ['dbx-editor-text', 'page']]);

    fixture.componentInstance.value.set(undefined);
    await fixture.whenStable();
    expect(element.textContent).toBe('');
  });

  it('should make a text on the page one that can be typed in, and leave a field as it is', async () => {
    const x = await open('manual');
    const attributes = (selector: string) => Object.fromEntries(['contenteditable', 'role', 'aria-label', 'aria-multiline'].map((y) => [y, x.one(selector).getAttribute(y)]));
    expect(attributes(A)).toEqual({ contenteditable: 'plaintext-only', role: 'textbox', 'aria-label': 'Heading', 'aria-multiline': 'false' });
    expect(attributes(B)).toEqual({ contenteditable: 'plaintext-only', role: 'textbox', 'aria-label': 'Text', 'aria-multiline': 'true' });
    expect(attributes(NOTE)).toEqual({ contenteditable: null, role: null, 'aria-label': 'Note', 'aria-multiline': null });
    expect([x.one(A).textContent, x.one<HTMLTextAreaElement>(NOTE).value]).toEqual(['A', 'E']);
    await expectNoA11yViolations(x.fixture.nativeElement);
  });

  it('should show each key in the document, and make it one change when it is left', async () => {
    const x = await open('manual');
    x.type(B, 'Be');
    x.type(B, 'Bee');
    await x.settle();
    expect([x.text('b'), x.unsaved, x.session.statusSignal().isDrafting]).toEqual(['Bee', [], true]);

    await x.leave();
    expect([x.text('b'), x.unsaved, x.undo, x.session.statusSignal().isDrafting]).toEqual(['Bee', ['b=Bee'], 'Type text', false]);
  });

  it('should drop what was typed on Escape, and leave the text on the next one', async () => {
    const x = await open('manual');
    x.type(B, 'Bee');
    await x.settle();

    expect(x.key(B, 'Escape').defaultPrevented).toBe(true);
    await x.settle();
    expect([x.text('b'), x.one(B).textContent, document.activeElement === x.one(B)]).toEqual(['B', 'B', true]);

    expect(x.key(B, 'Escape').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(x.one('#b'));

    x.one(NOTE).focus();
    expect(x.key(NOTE, 'Escape').defaultPrevented).toBe(false); // it belongs to what is around the field
    expect([x.unsaved, document.activeElement === x.one(NOTE)]).toEqual([[], true]);
  });

  it('should end a single line on Enter, but not the choice of a word', async () => {
    const x = await open('manual');
    x.type(A, 'Aa');
    expect(x.key(A, 'Enter', { isComposing: true }).defaultPrevented).toBe(false);
    expect(x.key(A, 'Enter').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(x.one('#a'));
    await x.settle();
    expect(x.unsaved).toEqual(['a=Aa']);

    x.type(B, 'Bb');
    expect(x.key(B, 'Enter').defaultPrevented).toBe(false);
  });

  it('should make no change of a text that is typed back to what it was', async () => {
    const x = await open('manual');
    x.type(B, 'Bee');
    await x.settle();
    x.type(B, 'B');
    await x.settle();
    expect([x.session.statusSignal().isDrafting, x.text('b')]).toEqual([false, 'B']);
    await x.leave();
    expect(x.unsaved).toEqual([]);

    x.type(NOTE, 'E '); // the document keeps no space at the end
    await x.settle();
    expect([x.session.statusSignal().isDrafting, x.one<HTMLTextAreaElement>(NOTE).value]).toEqual([false, 'E ']);
    x.type(NOTE, 'E f');
    await x.leave();
    expect([x.unsaved, x.undo]).toEqual([['e=E f'], 'Edit note']);
  });

  it('should keep the caret where it is when the text changes underneath it', async () => {
    const x = await open('manual');
    x.one(B).focus();
    document.getSelection()?.collapse(x.one(B).firstChild, 1);
    x.server.editByOther([setTestText('b', 'Ana wrote this')]);
    await x.settle();
    expect([x.one(B).textContent, document.getSelection()?.focusOffset]).toEqual(['Ana wrote this', 1]);

    const note = x.one<HTMLTextAreaElement>(NOTE);
    note.focus();
    note.setSelectionRange(0, 1);
    x.server.editByOther([setTestText('e', 'Ana too')]);
    await x.settle();
    expect([note.value, note.selectionStart, note.selectionEnd]).toEqual(['Ana too', 0, 1]);
  });

  it('should leave what is typed alone while somebody else writes the same text', async () => {
    const x = await open('manual');
    x.type(B, 'mine');
    x.server.editByOther([setTestText('b', 'Ana')]);
    await x.settle();
    expect(x.one(B).textContent).toBe('mine');
    await x.leave();
    expect([x.text('b'), x.one(B).textContent]).toEqual(['mine', 'mine']);
  });

  it('should go on in another change when a save ends the draft', async () => {
    const x = await open('manual', { applyMs: 15 });
    x.type(B, 'one');
    const saving = x.session.save();
    x.type(B, 'one two');
    await saving;
    await x.settle(60);
    expect([x.server.page.sections[1].slots['text'], x.text('b'), x.one(B).textContent]).toEqual(['one', 'one two', 'one two']);
    await x.leave();
    await x.settle(40);
    expect(x.unsaved).toEqual(['b=one two']);
  });

  it('should also keep what is taken away again while a save works on it', async () => {
    const x = await open('manual', { applyMs: 15 });
    x.type(B, 'Bee');
    const saving = x.session.save();
    x.type(B, 'B'); // as it was before the save, and not as it is after it
    await saving;
    await x.leave();
    await x.settle(60);
    expect([x.server.page.sections[1].slots['text'], x.text('b'), x.one(B).textContent, x.unsaved]).toEqual(['Bee', 'B', 'B', ['b=B']]);
  });

  it('should show the saved text again at once after an Undo of a slow save', async () => {
    const x = await open('each');
    x.server.saveMs = 80;
    x.type(B, 'Bee');
    void x.session.save();
    await x.settle();
    void x.session.undo();
    await x.settle();
    expect([x.text('b'), x.one(B).textContent]).toEqual(['B', 'B']);
    await x.settle(200);
    expect([x.server.page.sections[1].slots['text'], x.session.statusSignal().problems]).toEqual(['B', []]);
  });

  it('should keep a text that was refused until it is typed again or dropped', async () => {
    const x = await open('manual');
    x.type(B, 'why?');
    await x.settle();
    expect([x.one(B).getAttribute('aria-invalid'), x.text('b')]).toEqual(['true', 'B']);
    await x.leave();
    expect([x.one(B).textContent, x.one(B).getAttribute('aria-invalid'), x.text('b'), x.unsaved]).toEqual(['why?', 'true', 'B', []]);

    x.server.editByOther([setTestText('b', 'Ana')]);
    await x.settle();
    expect(x.one(B).textContent).toBe('why?');

    x.type(B, 'why');
    await x.settle();
    expect(x.one(B).hasAttribute('aria-invalid')).toBe(false);
    x.type(B, 'why?');
    await x.leave();
    expect(x.key(B, 'Escape').defaultPrevented).toBe(true);
    await x.settle();
    expect([x.one(B).textContent, x.one(B).hasAttribute('aria-invalid')]).toEqual(['Ana', false]);
  });

  it('should say on the page why a text there is refused, and leave that to the app for a field of the panel', async () => {
    const x = await open('manual');
    const refusals = () => x.canvas.refusalsSignal().map((y) => [y.address, y.element === x.one(B)]);
    x.type(B, 'why?');
    await x.settle();
    expect(refusals()).toEqual([['b', true]]);
    x.key(B, 'Escape');
    await x.settle();
    expect(refusals()).toEqual([]);

    x.fixture.componentInstance.note.set(TEXT);
    await x.settle();
    x.type(NOTE, 'why?');
    await x.settle();
    expect([x.one('.why').textContent === '', refusals()]).toEqual([false, []]);
  });

  it('should say that a field is refused over what something else says, and give that back', async () => {
    const x = await open('manual');
    x.fixture.componentInstance.note.set(TEXT);
    x.one(NOTE).setAttribute('aria-invalid', 'false');
    await x.settle();
    x.type(NOTE, 'why?');
    await x.settle();
    expect(x.one(NOTE).getAttribute('aria-invalid')).toBe('true');
    expect(x.one('.why').textContent).not.toBe('');
    x.key(NOTE, 'Escape');
    await x.settle();
    expect([x.one(NOTE).getAttribute('aria-invalid'), x.one('.why').textContent]).toEqual(['false', '']);
  });

  it('should also keep a refused text when a save ended the draft', async () => {
    const x = await open('manual');
    x.type(B, 'why?');
    await x.session.save();
    await x.settle();
    expect([x.one(B).textContent, x.one(B).getAttribute('aria-invalid'), x.session.statusSignal().isDrafting]).toEqual(['why?', 'true', false]);
  });

  it('should commit what is typed when the text goes, or the field is about something else', async () => {
    const x = await open('manual');
    x.type(B, 'Bee');
    x.fixture.componentInstance.hidden.set(['b']);
    await x.settle();
    expect([x.one(B), x.unsaved]).toEqual([null, ['b=Bee']]);

    x.type(NOTE, 'Eel');
    x.fixture.componentInstance.noteOf.set('d');
    await x.settle();
    expect([x.unsaved, x.one<HTMLTextAreaElement>(NOTE).value]).toEqual([['b=Bee', 'e=Eel'], 'D']);

    x.fixture.componentInstance.noteOf.set(undefined);
    await x.settle();
    expect(x.one<HTMLTextAreaElement>(NOTE).value).toBe('');
    x.type(NOTE, 'nobody');
    await x.leave();
    expect(x.unsaved).toHaveLength(2);
  });

  describe('a text whose field goes, and that does not fit', () => {
    const problemsOf = (x: TestTextEditor) => x.session.statusSignal().problems.map((y) => [y.refusal.code, y.change.type === 'edit' ? y.change.edits : undefined]);

    describe.each<DbxEditorSaveMode>(['manual', 'each'])('in %s mode', (saveMode) => {
      it('should be listed when somebody else removes the thing and its field goes with it', async () => {
        const x = await open(saveMode);
        x.type(NOTE, 'Eel');
        await x.settle();
        x.server.editByOther([{ op: 'section.remove', section: 'e' }]);
        x.fixture.componentInstance.noteOf.set(undefined);
        await x.settle();
        expect(problemsOf(x)).toEqual([['unknown-section', [setTestText('e', 'Eel')]]]);
        expect([x.session.statusSignal().isDrafting, x.unsaved]).toEqual([false, []]);

        await x.session.discard(x.session.statusSignal().problems[0].id);
        expect(problemsOf(x)).toEqual([]);
      });

      it('should stay on the page until it is left, and be listed then', async () => {
        const x = await open(saveMode);
        x.type(B, 'Bee');
        await x.settle();
        x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
        await x.settle();
        expect([x.one(B).textContent, x.one(B).getAttribute('aria-invalid'), problemsOf(x)]).toEqual(['Bee', 'true', []]);

        await x.leave();
        expect(x.one(B)).toBeNull();
        expect(problemsOf(x)).toEqual([['unknown-section', [setTestText('b', 'Bee')]]]);
      });
    });

    it('should stay in a field that is still there, and be listed once that is about something else', async () => {
      const x = await open('manual');
      x.type(NOTE, 'Eel');
      await x.settle();
      x.server.editByOther([{ op: 'section.remove', section: 'e' }]);
      await x.settle();
      await x.leave();
      expect([x.one<HTMLTextAreaElement>(NOTE).value, x.one(NOTE).getAttribute('aria-invalid'), problemsOf(x)]).toEqual(['Eel', 'true', []]);

      x.fixture.componentInstance.noteOf.set('d');
      await x.settle();
      expect([x.one<HTMLTextAreaElement>(NOTE).value, x.one(NOTE).hasAttribute('aria-invalid')]).toEqual(['D', false]);
      expect(problemsOf(x)).toEqual([['unknown-section', [setTestText('e', 'Eel')]]]);
    });

    it('should be listed when it is left in the same moment', async () => {
      const x = await open('manual');
      x.type(B, 'why?');
      x.one('button').focus();
      x.fixture.componentInstance.hidden.set(['b']);
      await x.settle();
      expect(problemsOf(x)).toEqual([['unknown-section', [setTestText('nope', 'why?')]]]);
    });

    it('should not be listed when it was dropped or typed again', async () => {
      const x = await open('manual');
      x.type(B, 'why?');
      await x.leave();
      x.key(B, 'Escape');
      x.type(A, 'why?');
      await x.leave();
      x.type(A, 'why');
      await x.leave();
      x.type(NOTE, 'why?');
      await x.settle();
      x.key(NOTE, 'Escape');
      x.fixture.componentInstance.hidden.set(['a', 'b']);
      x.fixture.componentInstance.noteOf.set('d');
      await x.settle();
      expect([problemsOf(x), x.unsaved]).toEqual([[], ['a=why']]);
    });
  });
});
