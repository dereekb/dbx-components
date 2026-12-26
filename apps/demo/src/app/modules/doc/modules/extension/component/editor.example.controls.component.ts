import { JsonPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { cleanSubscription } from '@dereekb/dbx-core';
import { DbxButtonComponent, DbxErrorComponent, DbxSectionComponent } from '@dereekb/dbx-web';
import { type DbxEditorAuthor, type DbxEditorChange, type DbxEditorRefusal, DbxEditorSession } from '@dereekb/dbx-web/editor';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { type DocExtensionEditorExample, type DocExtensionEditorExampleServerEditInput, type DocExtensionEditorExampleTrouble } from './editor.example.server';

/**
 * How many of the newest edits are listed.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_LISTED_EDITS = 8;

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
        <dbx-button stroked text="An agent edits it" (buttonClick)="rewrite('agent', false)"></dbx-button>
        <dbx-button stroked text="An agent moves it" (buttonClick)="move('agent', false)"></dbx-button>
        <dbx-button stroked text="An agent proposes an edit" (buttonClick)="rewrite('agent', true)"></dbx-button>
        <dbx-button stroked text="An agent proposes a move" (buttonClick)="move('agent', true)"></dbx-button>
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
  `,
  imports: [DbxButtonComponent, DbxErrorComponent, DbxSectionComponent, JsonPipe]
})
export class DocExtensionEditorExampleControlsComponent<D, E> {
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

  readonly editsSignal = this._editsSignal.asReadonly();
  readonly refusalSignal = this._refusalSignal.asReadonly();
  readonly saveTimeSignal = computed(() => {
    const { server } = this.example();
    return this._saveTimeSignal() ?? server.saveTime;
  });
  readonly applyTimeSignal = computed(() => {
    const { server } = this.example();
    return this._applyTimeSignal() ?? server.applyTime;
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
      hasBackup: backup != null
    };
  });

  constructor() {
    cleanSubscription(this.session.changes$.subscribe((change) => this._editsSignal.update((x) => [listDocExtensionEditorExampleChange(change), ...x].slice(0, DOC_EXTENSION_EDITOR_EXAMPLE_LISTED_EDITS))));
  }

  setSaveTime(time: Milliseconds): void {
    this.example().server.saveTime = time;
    this._saveTimeSignal.set(time);
  }

  setApplyTime(time: Milliseconds): void {
    this.example().server.applyTime = time;
    this._applyTimeSignal.set(time);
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

  private _send(input: DocExtensionEditorExampleServerEditInput<E>): void {
    const refused = input.edits.length === 0 ? undefined : this.example().server.edit(input);
    this._refusalSignal.set(refused?.refusal);
  }
}
