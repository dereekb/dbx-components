import { type AnchorForValueFunction, DbxAnchorComponent, DbxButtonModule, DbxListItemAnchorModifierDirective, DbxListModifierModule, DbxTwoColumnLayoutModule } from '@dereekb/dbx-web';
import { type Guestbook, publishedGuestbooksQuery } from 'demo-firebase';
import { Component, inject, viewChild, type OnInit } from '@angular/core';
import { DemoAppRouterService } from '../../../demo.app.router.service';
import { DemoGuestbookCollectionStoreDirective, DemoGuestbookDocumentStoreDirective, DemoGuestbookListComponent } from 'demo-components';
import { DbxFirebaseCollectionListDirective, DbxFirebaseModelViewedEventDirective } from '@dereekb/dbx-firebase';
import { DbxRouteModelIdDirective } from '@dereekb/dbx-core';
import { UIView } from '@uirouter/angular';
import { type DocumentDataWithIdAndKey } from '@dereekb/firebase';

@Component({
  templateUrl: './list.component.html',
  imports: [
    UIView,
    DbxTwoColumnLayoutModule,
    DemoGuestbookCollectionStoreDirective,
    DemoGuestbookListComponent,
    DbxFirebaseCollectionListDirective,
    DbxListModifierModule,
    DemoGuestbookDocumentStoreDirective,
    DbxRouteModelIdDirective,
    DbxFirebaseModelViewedEventDirective,
    DbxListItemAnchorModifierDirective,
    DbxAnchorComponent,
    DbxButtonModule
  ]
})
export class DemoGuestbookListPageComponent implements OnInit {
  readonly demoAppRouterService = inject(DemoAppRouterService);
  readonly demoGuestbookCollectionStoreDirective = viewChild(DemoGuestbookCollectionStoreDirective);

  readonly guestbookConstraints = publishedGuestbooksQuery({ published: true });

  readonly guestbookListRef = this.demoAppRouterService.guestbookListRef();
  readonly guestbookNotesRef = this.demoAppRouterService.guestbookNotesRef();
  readonly makeGuestbookAnchor: AnchorForValueFunction<DocumentDataWithIdAndKey<Guestbook>> = (doc) => this.demoAppRouterService.guestbookRef(doc.id);

  ngOnInit(): void {
    const x = this.demoGuestbookCollectionStoreDirective();

    x?.setMaxPages(5);
    x?.setItemsPerPage(10);
  }
}
