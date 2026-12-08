import { Component } from '@angular/core';
import { DbxContentContainerDirective } from '@dereekb/dbx-web';
import { DocFeatureLayoutComponent } from '../../shared/component/feature.layout.component';
import { DocListStandardExampleComponent } from '../examples/list.standard.example.component';
import { DocListProgressExampleComponent } from '../examples/list.progress.example.component';
import { DocListAnchorButtonExampleComponent } from '../examples/list.anchor-button.example.component';
import { DocListAnchorRowModifierExampleComponent } from '../examples/list.anchor-row-modifier.example.component';
import { DocListDetailItemExampleComponent } from '../examples/list.detail-item.example.component';
import { DocListDetailItemGroupedTodoExampleComponent } from '../examples/list.detail-item.grouped-todo.example.component';
import { DocListSectionRequirementsExampleComponent } from '../examples/list.section.requirements.example.component';
import { DocListGroupCardRequirementsExampleComponent } from '../examples/list.group-card.requirements.example.component';

@Component({
  templateUrl: './list.component.html',
  imports: [
    DbxContentContainerDirective,
    DocFeatureLayoutComponent,
    DocListStandardExampleComponent,
    DocListProgressExampleComponent,
    DocListAnchorButtonExampleComponent,
    DocListAnchorRowModifierExampleComponent,
    DocListDetailItemExampleComponent,
    DocListDetailItemGroupedTodoExampleComponent,
    DocListSectionRequirementsExampleComponent,
    DocListGroupCardRequirementsExampleComponent
  ]
})
export class DocExamplesListComponent {}
