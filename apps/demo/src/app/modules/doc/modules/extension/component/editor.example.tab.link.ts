import { inject } from '@angular/core';
import { DbxFirebaseAuthService } from '@dereekb/dbx-firebase';
import { dbxFirebaseEditorTabLink } from '@dereekb/dbx-firebase/editor';
import { dbxEditorTabHostLink, type DbxEditorTabLink } from '@dereekb/dbx-web/editor';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorTabId } from '@dereekb/util/editor-tab';
import { distinctUntilChanged, map, switchMap, tap } from 'rxjs';

/**
 * The way in for an agent on the editor page: through demo-api while somebody is signed in, and from a host on their computer
 * (`apps/demo/editor-tab.mjs`) while nobody is.
 *
 * An app needs only one of the two, and hands it to `provideDbxEditorTab()` as it is. This page shows both.
 *
 * It has to be called in an injection context.
 *
 * @param tab - The name of this visit of the page.
 * @returns The way in.
 */
export function docExtensionEditorExampleTabLink(tab: DbxEditorTabId): DbxEditorTabLink {
  const serverLink = dbxFirebaseEditorTabLink({ tab });
  const hostLink = dbxEditorTabHostLink({ tab });
  let current: Maybe<DbxEditorTabLink>;

  return {
    events$: inject(DbxFirebaseAuthService).currentUid$.pipe(
      map((uid) => (uid ? serverLink : hostLink)),
      distinctUntilChanged(),
      tap((link) => (current = link)),
      switchMap((link) => link.events$)
    ),
    send: async (message) => current?.send(message)
  };
}
