import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, inject } from '@angular/core';
import { By } from '@angular/platform-browser';
import { type FormConfig, DynamicFormLogger, NoopLogger } from '@ng-forge/dynamic-forms';
import { firstValueFrom, of } from 'rxjs';
import { waitForMs, type Maybe } from '@dereekb/util';
import type { ObservableOrValue } from '@dereekb/rxjs';
import { provideDbxForgeFormFieldDeclarations } from '../../forge.providers';
import { provideDbxFormConfiguration } from '../../../form.providers';
import { DbxForgeFormComponent } from '../../form/forge.component';
import { DbxForgeFormContext, provideDbxForgeFormContext } from '../../form/forge.context';
import { DbxFormSourceDirective } from '../../../form/io/form.input.directive';
import { dbxForgeTextEditorField } from './texteditor.field';
import { DbxForgeTextEditorFieldComponent } from './texteditor.field.component';

// MARK: Interfaces
interface TestTextEditorFormValue {
  readonly text?: Maybe<string>;
}

// MARK: Test Host
@Component({
  template: `
    <dbx-forge [dbxFormSource]="source$ ?? undefined"></dbx-forge>
  `,
  imports: [DbxForgeFormComponent, DbxFormSourceDirective],
  providers: [provideDbxForgeFormContext()]
})
class TestForgeTextEditorHostComponent {
  readonly context = inject(DbxForgeFormContext) as DbxForgeFormContext<TestTextEditorFormValue>;

  source$: Maybe<ObservableOrValue<Maybe<Partial<TestTextEditorFormValue>>>>;
}

// MARK: Helpers
const TEST_PROVIDERS = [provideDbxForgeFormFieldDeclarations(), provideDbxFormConfiguration(), { provide: DynamicFormLogger, useClass: NoopLogger }];
const TEST_HTML = '<p>Hello <strong>world</strong></p>';

function createTextEditorConfig(required = false): FormConfig {
  return {
    fields: [dbxForgeTextEditorField({ key: 'text', label: 'Text', required }) as any]
  };
}

function editorElement(fixture: ComponentFixture<unknown>): Maybe<HTMLElement> {
  return fixture.nativeElement.querySelector('.ProseMirror');
}

/**
 * Waits past the field's 50 ms write-back, and past the update it causes in the editor.
 *
 * @param fixture - The fixture to settle.
 */
async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await waitForMs(300);
  fixture.detectChanges();
  await fixture.whenStable();
}

/**
 * Waits for the lazily loaded editor to render, then settles.
 *
 * The editor has to be found first. It can take over a second to render on a busy machine, and a fixed wait would then
 * check the value before the field had the chance to overwrite it.
 *
 * @param fixture - The fixture to wait on.
 * @returns The rendered field component.
 */
async function waitForEditor(fixture: ComponentFixture<unknown>): Promise<DbxForgeTextEditorFieldComponent> {
  fixture.detectChanges();

  for (let i = 0; i < 300 && !editorElement(fixture); i += 1) {
    await waitForMs(10);
  }

  await settle(fixture);
  return fixture.debugElement.query(By.directive(DbxForgeTextEditorFieldComponent)).componentInstance;
}

// MARK: Tests
describe('DbxForgeTextEditorFieldComponent', () => {
  let fixture: ComponentFixture<TestForgeTextEditorHostComponent>;
  let host: TestForgeTextEditorHostComponent;
  let context: DbxForgeFormContext<TestTextEditorFormValue>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TestForgeTextEditorHostComponent],
      providers: TEST_PROVIDERS
    });

    fixture = TestBed.createComponent(TestForgeTextEditorHostComponent);
    host = fixture.componentInstance;
    context = host.context;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const currentText = async () => (await firstValueFrom(context.currentValue())).text;

  it('should keep a value that is set before the editor renders', async () => {
    host.source$ = of({ text: TEST_HTML });
    context.config = createTextEditorConfig();
    await waitForEditor(fixture);

    expect(await currentText()).toBe(TEST_HTML);
    expect(editorElement(fixture)?.textContent).toBe('Hello world');
  });

  it('should keep a value that is set after the editor renders', async () => {
    context.config = createTextEditorConfig();
    await waitForEditor(fixture);

    context.setValue({ text: TEST_HTML });
    await settle(fixture);

    expect(await currentText()).toBe(TEST_HTML);
    expect(editorElement(fixture)?.textContent).toBe('Hello world');
  });

  it('should write an edit to the form', async () => {
    host.source$ = of({ text: TEST_HTML });
    context.config = createTextEditorConfig();
    const { view } = (await waitForEditor(fixture)).editor;

    view.dispatch(view.state.tr.insertText('Oh. ', 1));
    await settle(fixture);

    expect(await currentText()).toBe('<p>Oh. Hello <strong>world</strong></p>');
  });

  it('should be invalid when a required editor is emptied', async () => {
    host.source$ = of({ text: TEST_HTML });
    context.config = createTextEditorConfig(true);
    const { view } = (await waitForEditor(fixture)).editor;
    expect((await firstValueFrom(context.stream$)).isComplete).toBe(true);

    view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
    await settle(fixture);

    expect(await currentText()).toBeUndefined();
    expect((await firstValueFrom(context.stream$)).isComplete).toBe(false);
  });

  it('should keep a new line that is added to an empty editor', async () => {
    context.config = createTextEditorConfig();
    const { view } = (await waitForEditor(fixture)).editor;

    view.dispatch(view.state.tr.split(1));
    await settle(fixture);

    expect(editorElement(fixture)?.querySelectorAll('p').length).toBe(2);
  });
});
