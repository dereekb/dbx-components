import { Injectable, inject } from '@angular/core';
import { AbstractDbxFirebaseDocumentStore, firebaseDocumentStoreCreateFunction, firebaseDocumentStoreUpdateFunction } from '@dereekb/dbx-firebase';
import { DemoFirestoreCollections, type Guestbook, type GuestbookDocument, GuestbookFunctions } from 'demo-firebase';
import { distinctUntilChanged, map, shareReplay } from 'rxjs';

@Injectable()
export class GuestbookDocumentStore extends AbstractDbxFirebaseDocumentStore<Guestbook, GuestbookDocument> {
  readonly guestbookFunctions = inject(GuestbookFunctions);

  constructor() {
    super({ firestoreCollection: inject(DemoFirestoreCollections).guestbookCollection });
  }

  readonly createGuestbook = firebaseDocumentStoreCreateFunction(this, this.guestbookFunctions.guestbook.createGuestbook);

  /**
   * Locks or unlocks this guestbook. Creator or admin only; callers pass `{ locked }`.
   */
  readonly setLocked = firebaseDocumentStoreUpdateFunction(this, this.guestbookFunctions.guestbook.updateGuestbook.setLocked);

  /**
   * Whether the guestbook is locked. False until the guestbook loads.
   */
  readonly locked$ = this.currentData$.pipe(
    map((x) => x?.locked ?? false),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * The uid of the guestbook's creator, or undefined until the guestbook loads.
   */
  readonly createdBy$ = this.currentData$.pipe(
    map((x) => x?.cby),
    distinctUntilChanged(),
    shareReplay(1)
  );
}
