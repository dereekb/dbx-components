import { type Ng2StateDeclaration } from '@uirouter/angular';
import { DemoGuestbookLayoutComponent } from './container/layout.component';
import { DemoGuestbookListPageComponent } from './container/list.component';
import { DemoGuestbookListPageRightComponent } from './container/list.right.component';
import { DemoGuestbookNotesPageComponent } from './container/notes.component';

export const LAYOUT_STATE: Ng2StateDeclaration = {
  url: '/guestbook',
  name: 'demo.app.guestbook',
  redirectTo: 'demo.app.guestbook.list',
  component: DemoGuestbookLayoutComponent
};

/**
 * Guestbook list page.
 *
 * @dbxRouteModelList guestbook - The published guestbooks shown in the list
 */
export const GUESTBOOK_LIST_STATE: Ng2StateDeclaration = {
  name: 'demo.app.guestbook.list',
  component: DemoGuestbookListPageComponent
};

export const GUESTBOOK_LIST_RIGHT_STATE: Ng2StateDeclaration = {
  url: '/:id',
  name: 'demo.app.guestbook.list.guestbook',
  component: DemoGuestbookListPageRightComponent
};

/**
 * The caller's secret notes across every guestbook they created.
 *
 * @dbxRouteModelList noteTreePeriod - The note period index across the guestbooks the caller created
 */
export const GUESTBOOK_NOTES_STATE: Ng2StateDeclaration = {
  url: '/notes',
  name: 'demo.app.guestbook.notes',
  component: DemoGuestbookNotesPageComponent
};

export const STATES: Ng2StateDeclaration[] = [LAYOUT_STATE, GUESTBOOK_LIST_STATE, GUESTBOOK_LIST_RIGHT_STATE, GUESTBOOK_NOTES_STATE];
