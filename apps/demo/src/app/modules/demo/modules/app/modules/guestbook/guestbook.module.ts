import { NgModule } from '@angular/core';
import { UIRouterModule } from '@uirouter/angular';
import { STATES } from './guestbook.router';

import { DemoGuestbookListPageRightComponent } from './container/list.right.component';
import { DemoGuestbookListPageComponent } from './container/list.component';
import { DemoGuestbookLayoutComponent } from './container/layout.component';
import { DemoGuestbookViewComponent } from './container/guestbook.view.component';
import { DemoGuestbookEntryPopupComponent } from './container/guestbook.entry.popup.component';
import { DemoGuestbookNotesPageComponent } from './container/notes.component';

@NgModule({
  imports: [
    UIRouterModule.forChild({
      states: STATES
    }),
    DemoGuestbookEntryPopupComponent,
    DemoGuestbookViewComponent,
    DemoGuestbookLayoutComponent,
    DemoGuestbookListPageComponent,
    DemoGuestbookListPageRightComponent,
    DemoGuestbookNotesPageComponent
  ]
})
export class DemoGuestbookModule {}
