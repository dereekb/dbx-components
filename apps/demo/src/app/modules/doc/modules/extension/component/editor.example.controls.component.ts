import { JsonPipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { cleanSubscription } from '@dereekb/dbx-core';
import { DbxButtonComponent, DbxErrorComponent, DbxSectionComponent } from '@dereekb/dbx-web';
import { type DbxEditorAuthor, DbxEditorCanvas, type DbxEditorChange, type DbxEditorRefusal, DbxEditorSession } from '@dereekb/dbx-web/editor';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { type DocExtensionEditorExample, type DocExtensionEditorExampleServerEditInput, type DocExtensionEditorExampleTrouble } from './editor.example.server';

/**
 * How many of the newest edits are listed.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_LISTED_EDITS = 8;

/**
 * How much of the newest news is listed.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_LISTED_NEWS = 5;

/**
 * How long after the start of a drag somebody else removes what is dragged.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_REMOVE_AFTER: Milliseconds = 1000;

interface DocExtensionEditorExampleListedEdit {
  readonly title: string;
  readonly text: string;
}

function listDocExtensionEditorExampleChange<E>(change: DbxEditorChange<E>): DocExtensionEditorExampleListedEdit {
  const edits = change.type === 'edit' ? change.edits : change.entry.edits;
  return { title: `${change.type}: ${change.label ?? 'no label'} (${change.by})`, text: edits.map((x) => JSON.stringify(x)).join('\n') };
}

/**
 * What stands beside an example: what goes wrong, what others do meanwhile, the named edit of each gesture, and the state of the session.
 *
 * What others do goes to the server and never to the editor. It needs the address of a thing and values, and no browser.
 */
@Component({
  selector: 'doc-extension-editor-example-controls',
  template: `
    <dbx-section [h]="4" header="Somebody else, or an agent" [hint]="'They work on the server, by address: ' + (targetSignal() ?? 'nothing')">
      <div class="dbx-button-wrap-group">
        <dbx-button stroked text="Somebody else edits this place" (buttonClick)="rewrite('somebody', false)"></dbx-button>
        <dbx-button stroked text="Somebody else edits another place" (buttonClick)="rewriteOther('somebody')"></dbx-button>
        <dbx-button stroked text="Somebody else moves it" (buttonClick)="move('somebody', false)"></dbx-button>
        <dbx-button stroked text="Somebody else removes it during the next drag" [raised]="removesDraggedSignal()" (buttonClick)="toggleRemovesDragged()"></dbx-button>
        <dbx-button stroked text="An agent edits it" (buttonClick)="rewrite('agent', false)"></dbx-button>
        <dbx-button stroked text="An agent moves it" (buttonClick)="move('agent', false)"></dbx-button>
        <dbx-button stroked text="An agent proposes an edit" (buttonClick)="rewrite('agent', true)"></dbx-button>
        <dbx-button stroked text="An agent proposes a move" (buttonClick)="move('agent', true)"></dbx-button>
        <dbx-button stroked text="An agent proposes something new" (buttonClick)="add('agent', true)"></dbx-button>
      </div>
      <dbx-error [error]="refusalSignal()"></dbx-error>
    </dbx-section>
    <dbx-section [h]="4" header="How long answers take">
      <div class="dbx-button-wrap-group">
        @for (time of times; track time) {
          <dbx-button [text]="'Saving: ' + time + ' ms'" [raised]="saveTimeSignal() === time" (buttonClick)="setSaveTime(time)"></dbx-button>
        }
      </div>
      <div class="dbx-button-wrap-group">
        @for (time of times; track time) {
          <dbx-button [text]="'Each edit: ' + time + ' ms'" [raised]="applyTimeSignal() === time" (buttonClick)="setApplyTime(time)"></dbx-button>
        }
      </div>
    </dbx-section>
    <dbx-section [h]="4" header="The next save">
      <div class="dbx-button-wrap-group">
        @for (trouble of troubles; track trouble.text) {
          <dbx-button stroked [text]="trouble.text" (buttonClick)="setTrouble(trouble.trouble)"></dbx-button>
        }
      </div>
    </dbx-section>
    <dbx-section [h]="4" header="A save that was made on an older document" hint="Let saving take 2000 ms, change something, and let somebody else edit the same place before it is saved.">
      <div class="dbx-button-wrap-group">
        <dbx-button text="The server answers with the newer one" [raised]="!takesOlderSavesSignal()" (buttonClick)="setTakesOlderSaves(false)"></dbx-button>
        <dbx-button text="The server takes it" [raised]="takesOlderSavesSignal()" (buttonClick)="setTakesOlderSaves(true)"></dbx-button>
      </div>
    </dbx-section>
    <dbx-section [h]="4" header="What somebody else changed" hint="The newest first. The page marks it for a moment, in another color than the own changes.">
      @for (news of newsSignal(); track $index) {
        <p class="doc-editor-news">{{ news }}</p>
      } @empty {
        <p class="dbx-hint">Nobody else changed anything yet.</p>
      }
    </dbx-section>
    <dbx-section [h]="4" header="The named edit of each gesture" hint="The newest first. An agent sends the same ones.">
      @for (edit of editsSignal(); track $index) {
        <p class="dbx-pb1">{{ edit.title }}</p>
        <pre class="doc-editor-output doc-editor-edit">{{ edit.text }}</pre>
      } @empty {
        <p class="dbx-hint">Nothing was changed yet.</p>
      }
    </dbx-section>
    <dbx-section [h]="4" header="The session">
      <pre class="doc-editor-output doc-editor-state">{{ stateSignal() | json }}</pre>
    </dbx-section>
  `,
  styles: `
    :host {
      display: block;
    }

    .doc-editor-output {
      margin: 0 0 0.5rem;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .doc-editor-news {
      margin: 0;
    }
  `,
  imports: [DbxButtonComponent, DbxErrorComponent, DbxSectionComponent, JsonPipe]
})
export class DocExtensionEditorExampleControlsComponent<D, E> {
  private readonly _canvas = inject(DbxEditorCanvas);

  readonly session = inject(DbxEditorSession) as DbxEditorSession<D, E>;

  readonly example = input.required<DocExtensionEditorExample<D, E>>();

  readonly times: readonly Milliseconds[] = [0, 300, 2000];
  readonly troubles: readonly { readonly text: string; readonly trouble: DocExtensionEditorExampleTrouble }[] = [
    { text: 'The next save fails', trouble: 'offline' },
    { text: 'The answer of the next save gets lost', trouble: 'lost-answer' },
    { text: 'The next save is refused', trouble: 'refused' }
  ];

  private readonly _editsSignal = signal<readonly DocExtensionEditorExampleListedEdit[]>([]);
  private readonly _refusalSignal = signal<Maybe<DbxEditorRefusal>>(undefined);
  private readonly _saveTimeSignal = signal<Maybe<Milliseconds>>(undefined);
  private readonly _applyTimeSignal = signal<Maybe<Milliseconds>>(undefined);
  private readonly _takesOlderSavesSignal = signal<Maybe<boolean>>(undefined);
  private readonly _newsSignal = signal<readonly string[]>([]);
  private readonly _removesDraggedSignal = signal(false);

  readonly editsSignal = this._editsSignal.asReadonly();
  readonly refusalSignal = this._refusalSignal.asReadonly();
  readonly newsSignal = this._newsSignal.asReadonly();
  readonly removesDraggedSignal = this._removesDraggedSignal.asReadonly();
  readonly saveTimeSignal = computed(() => {
    const { server } = this.example();
    return this._saveTimeSignal() ?? server.saveTime;
  });
  readonly applyTimeSignal = computed(() => {
    const { server } = this.example();
    return this._applyTimeSignal() ?? server.applyTime;
  });
  readonly takesOlderSavesSignal = computed(() => {
    const { server } = this.example();
    return this._takesOlderSavesSignal() ?? server.takesOlderSaves;
  });

  /**
   * What is selected, or the first thing that can be edited.
   */
  readonly targetSignal = computed(() => {
    const document = this.session.documentSignal();
    const selected = this.session.selectionSignal().at(-1)?.address;
    const { targets } = this.example();
    const first = document == null ? undefined : targets(document)[0];
    return selected ?? first;
  });

  readonly stateSignal = computed(() => {
    const { saveMode, save, savedBy, unsaved, problems, replaced, backup, isDrafting, undo, redo } = this.session.statusSignal();

    return {
      revision: this.session.loadingStateSignal().value?.revision,
      savedBy,
      selection: this.session.selectionSignal().map((x) => x.address),
      saveMode,
      save,
      unsaved: unsaved.length,
      isDrafting,
      undo,
      redo,
      problems: problems.map((x) => x.refusal.message),
      replaced: replaced.flatMap((x) => x.at),
      proposals: this.session.proposalsSignal().map(({ entry, result, isShown }) => `${entry.id}: ${result.ok ? result.touched.join(', ') : result.refusal.message}${isShown ? ' (on show)' : ''}`),
      differences: this.session.differencesSignal().length,
      backupVisits: backup?.visits ?? 0
    };
  });

  constructor() {
    effect((onCleanup) => {
      const dragged = this._canvas.draggedSignal();

      if (dragged != null && untracked(this.removesDraggedSignal)) {
        const timer = setTimeout(() => {
          const { server, remove } = this.example();
          this._removesDraggedSignal.set(false);
          this._send({ edits: remove(server.document, dragged), by: 'somebody', label: 'Remove', propose: false });
        }, DOC_EXTENSION_EDITOR_EXAMPLE_REMOVE_AFTER);
        onCleanup(() => clearTimeout(timer));
      }
    });

    cleanSubscription(this.session.changes$.subscribe((change) => this._editsSignal.update((x) => [listDocExtensionEditorExampleChange(change), ...x].slice(0, DOC_EXTENSION_EDITOR_EXAMPLE_LISTED_EDITS))));
    cleanSubscription(this.session.news$.subscribe(({ at, savedBy }) => this._newsSignal.update((x) => [`${savedBy ?? 'Somebody'} changed ${at.join(', ')}`, ...x].slice(0, DOC_EXTENSION_EDITOR_EXAMPLE_LISTED_NEWS))));
  }

  toggleRemovesDragged(): void {
    this._removesDraggedSignal.update((x) => !x);
  }

  setSaveTime(time: Milliseconds): void {
    this.example().server.saveTime = time;
    this._saveTimeSignal.set(time);
  }

  setApplyTime(time: Milliseconds): void {
    this.example().server.applyTime = time;
    this._applyTimeSignal.set(time);
  }

  setTakesOlderSaves(takesOlderSaves: boolean): void {
    this.example().server.takesOlderSaves = takesOlderSaves;
    this._takesOlderSavesSignal.set(takesOlderSaves);
  }

  setTrouble(trouble: DocExtensionEditorExampleTrouble): void {
    this.example().server.trouble = trouble;
  }

  // MARK: Others
  rewrite(by: DbxEditorAuthor, propose: boolean): void {
    const { server, rewrite } = this.example();
    const target = this.targetSignal();
    this._send({ edits: target == null ? [] : rewrite(server.document, target, by), by, label: 'Edit', propose });
  }

  rewriteOther(by: DbxEditorAuthor): void {
    const { server, rewrite, targets } = this.example();
    const other = targets(server.document).find((x) => x !== this.targetSignal());
    this._send({ edits: other == null ? [] : rewrite(server.document, other, by), by, label: 'Edit', propose: false });
  }

  move(by: DbxEditorAuthor, propose: boolean): void {
    const { server, move } = this.example();
    const target = this.targetSignal();
    this._send({ edits: (target == null ? undefined : move(server.document, target)) ?? [], by, label: 'Move', propose });
  }

  add(by: DbxEditorAuthor, propose: boolean): void {
    const { server, add } = this.example();
    this._send({ edits: add(server.document, this.targetSignal() ?? ''), by, label: 'Add', propose });
  }

  private _send(input: DocExtensionEditorExampleServerEditInput<E>): void {
    const refused = input.edits.length === 0 ? undefined : this.example().server.edit(input);
    this._refusalSignal.set(refused?.refusal);
  }
}
