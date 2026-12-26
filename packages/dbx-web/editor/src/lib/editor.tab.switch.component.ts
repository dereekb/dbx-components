import { Component, computed, inject, input } from '@angular/core';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { clean } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { DbxEditorTabService } from './editor.tab.service';
import { dbxEditorTimeText } from './editor.text';

/**
 * What the switch calls an agent, unless the app says otherwise.
 */
export const DEFAULT_DBX_EDITOR_TAB_AGENT_NAME = 'An agent';

/**
 * The switch that lets an agent look into this page, such as from a command in a terminal. It is off until somebody turns it on, and then starts as it was left in this browser.
 *
 * It says what an agent can see and do, whether a host is there, and when it asked last. The page answers only while this is drawn, so put it where the editors are. It has the same size whether it is on or off.
 *
 * It needs `provideDbxEditorTab()` for the way in, and `provideDbxStorage()` to remember how it was left.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-tab-switch
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-bar, editor-frame
 * @dbxWebMinimalExample ```html
 * <dbx-editor-tab-switch></dbx-editor-tab-switch>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-tab-switch agentName="The writing assistant"></dbx-editor-tab-switch>
 * ```
 */
@Component({
  selector: 'dbx-editor-tab-switch',
  template: `
    <mat-slide-toggle [checked]="service.isOnSignal()" [aria-describedby]="helpId" (change)="service.setOn($event.checked)">{{ agentNameSignal() }} can see this page</mat-slide-toggle>
    <div class="dbx-editor-tab-switch-help dbx-hint" [id]="helpId">It sees what is selected and what is not saved yet. It can select things and show a proposal. It cannot change anything here.</div>
    <div class="dbx-editor-tab-switch-state dbx-hint" role="status">{{ stateTextSignal() }}</div>
  `,
  host: {
    class: 'dbx-editor-tab-switch'
  },
  imports: [MatSlideToggle]
})
export class DbxEditorTabSwitchComponent {
  readonly service = inject(DbxEditorTabService);

  /**
   * Who can look. It begins the sentence. Defaults to {@link DEFAULT_DBX_EDITOR_TAB_AGENT_NAME}.
   */
  readonly agentName = input<Maybe<string>>();

  readonly helpId = `dbx-editor-tab-switch-help-${this.service.tab}`;
  readonly agentNameSignal = computed(() => this.agentName() || DEFAULT_DBX_EDITOR_TAB_AGENT_NAME);

  readonly stateTextSignal = computed(() => {
    const askedAt = this.service.lastAskedAtSignal();
    let result: string;

    if (this.service.isOnSignal()) {
      const askedText = askedAt == null ? 'Nobody asked yet.' : `Last asked at ${dbxEditorTimeText(askedAt)}.`;
      result = `${this.service.isConnectedSignal() ? 'Connected.' : 'No host answers.'} ${askedText}`;
    } else {
      result = 'Off. Nothing is told.';
    }

    return result;
  });

  constructor() {
    clean(this.service.registerSwitch());
  }
}
