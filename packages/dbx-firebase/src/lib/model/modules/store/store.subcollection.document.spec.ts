import { inject, Injectable, Injector } from '@angular/core';
import { type MockItemSubItem, type MockItemSubItemDocument, authorizedTestWithMockItemCollection, type MockItem, type MockItemDocument, MockItemCollections, type MockItemPrivate, type MockItemPrivateDocument } from '@dereekb/firebase/test';
import { isLoadingStateLoading, SubscriptionObject } from '@dereekb/rxjs';
import { filter, first, firstValueFrom, of, timeout } from 'rxjs';
import { AbstractDbxFirebaseDocumentStore } from './store.document';
import { AbstractDbxFirebaseDocumentWithParentStore, AbstractSingleItemDbxFirebaseDocument } from './store.subcollection.document';
import { TestBed } from '@angular/core/testing';
import { callbackTest } from '@dereekb/util/test';
import { newWithInjector } from '@dereekb/dbx-core';

@Injectable()
export class TestDbxFirebaseDocumentStore extends AbstractDbxFirebaseDocumentStore<MockItem, MockItemDocument> {
  constructor() {
    super({ firestoreCollection: inject(MockItemCollections).mockItemCollection });
  }
}

@Injectable()
export class TestDbxFirebaseDocumentWithParentStore extends AbstractDbxFirebaseDocumentWithParentStore<MockItemSubItem, MockItem, MockItemSubItemDocument, MockItemDocument> {
  constructor() {
    super({ collectionFactory: inject(MockItemCollections).mockItemSubItemCollectionFactory });
  }
}

@Injectable()
export class TestDbxFirebaseSingleItemDocumentStore extends AbstractSingleItemDbxFirebaseDocument<MockItemPrivate, MockItem, MockItemPrivateDocument, MockItemDocument> {
  constructor() {
    super({ collectionFactory: inject(MockItemCollections).mockItemPrivateCollectionFactory });
  }
}

describe('AbstractDbxFirebaseDocumentWithParentStore', () => {
  authorizedTestWithMockItemCollection((f) => {
    let sub: SubscriptionObject;
    let parentStore: TestDbxFirebaseDocumentStore;
    let store: TestDbxFirebaseDocumentWithParentStore;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: MockItemCollections,
            useValue: f.instance.collections
          }
        ]
      });
    });

    beforeEach(() => {
      const injector = TestBed.inject(Injector);

      store = newWithInjector(TestDbxFirebaseDocumentWithParentStore, injector);
      parentStore = newWithInjector(TestDbxFirebaseDocumentStore, injector);
      sub = new SubscriptionObject();
    });

    afterEach(() => {
      parentStore._destroyNow();
      store._destroyNow();
      sub.destroy();
      TestBed.resetTestingModule();
    });

    describe('with parent store', () => {
      beforeEach(() => {
        store.setParentStore(parentStore);
      });

      it(
        'should not load while a parent is not set.',
        callbackTest((done) => {
          sub.subscription = store.document$.pipe(timeout({ first: 500, with: () => of(false) }), first()).subscribe((result) => {
            expect(result).toBe(false);
            done();
          });
        })
      );

      it('hasRef$ should be false while a parent is not set.', async () => {
        const hasRef = await firstValueFrom(store.hasRef$.pipe(timeout(500)));
        expect(hasRef).toBe(false);
      });

      describe('with an id while the parent has no key', () => {
        beforeEach(() => {
          store.setId('test');
        });

        it('currentDocument$ should emit undefined.', async () => {
          const document = await firstValueFrom(store.currentDocument$.pipe(timeout(500)));
          expect(document).toBeUndefined();
        });

        it('hasRef$ should emit false.', async () => {
          const hasRef = await firstValueFrom(store.hasRef$.pipe(timeout(500)));
          expect(hasRef).toBe(false);
        });

        it('currentExists$ should emit false.', async () => {
          const exists = await firstValueFrom(store.currentExists$.pipe(timeout(500)));
          expect(exists).toBe(false);
        });

        it('snapshotLoadingState$ should be loading.', async () => {
          const state = await firstValueFrom(store.snapshotLoadingState$.pipe(timeout(200)));
          expect(isLoadingStateLoading(state)).toBe(true);
        });

        it('dataLoadingState$ should be loading.', async () => {
          const state = await firstValueFrom(store.dataLoadingState$.pipe(timeout(200)));
          expect(isLoadingStateLoading(state)).toBe(true);
        });

        it('hasRef$ should become true once the parent is keyed.', async () => {
          parentStore.setId('a');
          const hasRef = await firstValueFrom(
            store.hasRef$.pipe(
              filter((x) => x),
              timeout(1000)
            )
          );
          expect(hasRef).toBe(true);
        });

        it('should clear the document when the parent is cleared.', async () => {
          parentStore.setId('a');
          const document = await firstValueFrom(store.document$.pipe(timeout(1000)));
          expect(document.key).toContain('a');

          parentStore.clearRefs();

          const clearedDocument = await firstValueFrom(
            store.currentDocument$.pipe(
              filter((x) => x == null),
              timeout(1000)
            )
          );
          expect(clearedDocument).toBeUndefined();

          const hasRef = await firstValueFrom(store.hasRef$.pipe(timeout(500)));
          expect(hasRef).toBe(false);
        });
      });

      describe('with parent loaded', () => {
        beforeEach(() => {
          parentStore.setId('test');
        });

        it(
          'should load the document.',
          callbackTest((done) => {
            store.setId('test');

            sub.subscription = store.document$.pipe(first()).subscribe((iteration) => {
              expect(iteration).toBeDefined();
              done();
            });
          })
        );
      });
    });
  });
});

describe('AbstractSingleItemDbxFirebaseDocument', () => {
  authorizedTestWithMockItemCollection((f) => {
    let parentStore: TestDbxFirebaseDocumentStore;
    let store: TestDbxFirebaseSingleItemDocumentStore;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: MockItemCollections,
            useValue: f.instance.collections
          }
        ]
      });

      const injector = TestBed.inject(Injector);
      store = newWithInjector(TestDbxFirebaseSingleItemDocumentStore, injector);
      parentStore = newWithInjector(TestDbxFirebaseDocumentStore, injector);
      store.setParentStore(parentStore);
    });

    afterEach(() => {
      parentStore._destroyNow();
      store._destroyNow();
      TestBed.resetTestingModule();
    });

    it('hasRef$ should be false while the parent has no key.', async () => {
      const hasRef = await firstValueFrom(store.hasRef$.pipe(timeout(500)));
      expect(hasRef).toBe(false);
    });

    it('should clear the document when the parent is cleared.', async () => {
      parentStore.setId('a');
      const document = await firstValueFrom(store.document$.pipe(timeout(1000)));
      expect(document).toBeDefined();

      parentStore.clearRefs();

      const clearedDocument = await firstValueFrom(
        store.currentDocument$.pipe(
          filter((x) => x == null),
          timeout(1000)
        )
      );
      expect(clearedDocument).toBeUndefined();
    });
  });
});
