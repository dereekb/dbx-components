import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxFirebaseAuthService } from '@dereekb/dbx-firebase';
import { DbxButtonComponent, DbxContentContainerDirective } from '@dereekb/dbx-web';
import { DbxEditorBarComponent, DbxEditorChangeListComponent, DbxEditorDirective, DbxEditorEntryListComponent, DbxEditorFrameComponent, DbxEditorKeysDirective, DbxEditorMoveButtonsComponent, DbxEditorProblemListComponent, DbxEditorTabSwitchComponent, DbxEditorToolPanelComponent } from '@dereekb/dbx-web/editor';
import { map } from 'rxjs';
import { environment } from '../../../../../../environments/environment';
import { DocFeatureExampleComponent } from '../../shared/component/feature.example.component';
import { DocFeatureLayoutComponent } from '../../shared/component/feature.layout.component';
import { DocExtensionEditorExampleControlsComponent } from '../component/editor.example.controls.component';
import { docExtensionEditorExampleDifferenceText, docExtensionEditorExamplePage } from '../component/editor.example.page';
import { DocExtensionEditorExampleNewSectionsComponent, DocExtensionEditorExamplePageComponent, DocExtensionEditorExampleSectionListComponent } from '../component/editor.example.page.component';
import { docExtensionEditorExamplePicture } from '../component/editor.example.picture';
import { DocExtensionEditorExampleBoxListComponent, DocExtensionEditorExamplePictureComponent } from '../component/editor.example.picture.component';
import { DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_TOOLS, DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_TOOLS } from '../component/editor.example.tools.component';
import { DocExtensionEditorExampleUrlDirective } from '../component/editor.example.url.directive';

function docExtensionEditorExampleTabCommands(env: string): string {
  const commands = [`auth setup --env ${env}`, `auth login --env ${env}`, `env use ${env}`, 'editor-tab read', 'editor-tab select packing-text', 'editor-tab --help'].map((x) => `node dist/apps/demo-cli/index.js ${x}`);
  return ['npx nx build demo-cli', ...commands].join('\n');
}

@Component({
  templateUrl: './editor.component.html',
  imports: [
    DbxButtonComponent,
    DbxContentContainerDirective,
    DbxEditorBarComponent,
    DbxEditorChangeListComponent,
    DbxEditorDirective,
    DbxEditorEntryListComponent,
    DbxEditorFrameComponent,
    DbxEditorKeysDirective,
    DbxEditorMoveButtonsComponent,
    DbxEditorProblemListComponent,
    DbxEditorTabSwitchComponent,
    DbxEditorToolPanelComponent,
    DocExtensionEditorExampleBoxListComponent,
    DocExtensionEditorExampleControlsComponent,
    DocExtensionEditorExampleNewSectionsComponent,
    DocExtensionEditorExamplePageComponent,
    DocExtensionEditorExamplePictureComponent,
    DocExtensionEditorExampleSectionListComponent,
    DocExtensionEditorExampleUrlDirective,
    DocFeatureExampleComponent,
    DocFeatureLayoutComponent
  ]
})
export class DocExtensionEditorComponent {
  readonly page = docExtensionEditorExamplePage();
  readonly pageSource = this.page.server.source();
  readonly pageTools = DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_TOOLS;
  readonly differenceText = docExtensionEditorExampleDifferenceText;
  readonly savedPage = toSignal(this.page.server.snapshot$.pipe(map((x) => x.document)));

  readonly picture = docExtensionEditorExamplePicture();
  readonly pictureSource = this.picture.server.source();
  readonly pictureTools = DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_TOOLS;
  readonly savedPicture = toSignal(this.picture.server.snapshot$.pipe(map((x) => x.document)));

  /**
   * The page only answers a command through the server, so it takes somebody who is signed in.
   */
  readonly isSignedInSignal = toSignal(inject(DbxFirebaseAuthService).isLoggedIn$, { initialValue: false });

  /**
   * What to type in a terminal, in the folder of the repository.
   */
  readonly tabCommands = docExtensionEditorExampleTabCommands(environment.production ? 'prod' : 'local');

  readonly isEditingPage = signal(true);
  readonly isEditingPicture = signal(true);
}
