import { inject, Injectable, Injector } from '@angular/core';
import { authorizedTestWithMockItemCollection, type MockItem, MockItemCollections, type MockItemDocument } from '@dereekb/firebase/test';
import { type DocumentReference, type DocumentSnapshot } from '@dereekb/firebase';
import { AbstractDbxFirebaseDocumentStore } from './store.document';
import { isLoadingStateLoading, type LoadingState, SubscriptionObject } from '@dereekb/rxjs';
import { filter, first, firstValueFrom, lastValueFrom, of, skip, timeout } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { callbackTest } from '@dereekb/util/test';
import { newWithInjector } from '@dereekb/dbx-core';

@Injectable()
export class TestDbxFirebaseDocumentStore extends AbstractDbxFirebaseDocumentStore<MockItem, MockItemDocument> {
  constructor() {
    super({ firestoreCollection: inject(MockItemCollections).mockItemCollection });
  }
}

describe('AbstractDbxFirebaseDocumentStore', () => {
  authorizedTestWithMockItemCollection((f) => {
    let sub: SubscriptionObject;
    let store: TestDbxFirebaseDocumentStore;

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

      sub = new SubscriptionObject();
      store = newWithInjector(TestDbxFirebaseDocumentStore, injector);
    });

    afterEach(() => {
      sub.destroy();
      store._destroyNow();
      TestBed.resetTestingModule();
    });

    describe('loading a document', () => {
      describe('setId', () => {
        it(
          'should load the document with the input id.',
          callbackTest((done) => {
            const id = 'test';

            store.setId(id);

            sub.subscription = store.document$.pipe(first()).subscribe((document) => {
              expect(document).toBeDefined();
              done();
            });
          })
        );
      });

      describe('setRef', () => {
        let ref: DocumentReference<MockItem>;

        beforeEach(() => {
          const doc = f.instance.mockItemCollection.documentAccessor().loadDocumentForId('test');
          ref = doc.documentRef;
        });

        it(
          'should load the document with the input ref.',
          callbackTest((done) => {
            store.setRef(ref);

            sub.subscription = store.document$.pipe(first()).subscribe((document) => {
              expect(document).toBeDefined();
              expect(document.documentRef.path).toBe(ref.path);
              done();
            });
          })
        );
      });

      it(
        'should not load anything if neither id nor ref are set.',
        callbackTest((done) => {
          sub.subscription = store.document$.pipe(timeout({ first: 100, with: () => of(false) }), first()).subscribe((result) => {
            expect(result).toBe(false);
            sub.destroy();
            store.ngOnDestroy();

            store.state$.pipe();
            done();
          });
        })
      );
    });

    describe('reading the document', () => {
      describe('before loading the document', () => {
        it(
          'documentLoadingState$ should be loading.',
          callbackTest((done) => {
            sub.subscription = store.documentLoadingState$.pipe(first()).subscribe((x) => {
              expect(isLoadingStateLoading(x)).toBe(true);
              done();
            });
          })
        );

        it(
          'snapshotLoadingState$ should be loading.',
          callbackTest((done) => {
            sub.subscription = store.snapshotLoadingState$.pipe(first()).subscribe((x) => {
              expect(isLoadingStateLoading(x)).toBe(true);
              done();
            });
          })
        );

        it(
          'dataLoadingState$ should be loading.',
          callbackTest((done) => {
            sub.subscription = store.dataLoadingState$.pipe(first()).subscribe((x) => {
              expect(isLoadingStateLoading(x)).toBe(true);
              done();
            });
          })
        );
      });

      describe('after loading the document', () => {
        let testDoc: MockItemDocument;

        beforeEach(async () => {
          testDoc = f.instance.mockItemCollection.documentAccessor().newDocument();
          store.setRef(testDoc.documentRef);
        });

        it(
          'documentLoadingState$ should have a document.',
          callbackTest((done) => {
            sub.subscription = store.documentLoadingState$.pipe(first()).subscribe((x) => {
              expect(isLoadingStateLoading(x)).toBe(false);
              expect(x.value).toBeDefined();
              expect(x.value?.documentRef).toStrictEqual(testDoc.documentRef);
              done();
            });
          })
        );

        it(
          'snapshotLoadingState$ should have a snapshot.',
          callbackTest((done) => {
            sub.subscription = store.snapshotLoadingState$
              .pipe(
                filter((x) => !isLoadingStateLoading(x)),
                first()
              )
              .subscribe((x) => {
                expect(isLoadingStateLoading(x)).toBe(false);
                expect(x.value).toBeDefined();
                expect(x.value?.id).toBe(testDoc.id);
                done();
              });
          })
        );

        describe('document does not exists', () => {
          beforeEach(async () => {
            await testDoc.accessor.delete();
          });

          it(
            'should not exist',
            callbackTest((done) => {
              sub.subscription = store.exists$.pipe(first()).subscribe((exists) => {
                expect(exists).toBe(false);
                done();
              });
            })
          );

          it(
            'dataLoadingState$ should return an error state.',
            callbackTest((done) => {
              sub.subscription = store.dataLoadingState$
                .pipe(
                  filter((x) => !isLoadingStateLoading(x)),
                  first()
                )
                .subscribe({
                  next: (state) => {
                    expect(state.error).toBeDefined();
                    done();
                  }
                });
            })
          );
        });

        describe('waitForServerSnapshot', () => {
          beforeEach(() => {
            store.setWaitForServerSnapshot('missing');
          });

          it('should settle a missing document as not existing with a server-confirmed snapshot.', async () => {
            const state = await firstValueFrom(
              store.snapshotLoadingState$.pipe(
                filter((x) => !isLoadingStateLoading(x)),
                timeout(5000)
              )
            );

            expect(state.value?.metadata).toBeDefined();
            expect(state.value?.metadata?.fromCache).toBe(false);
            expect(state.value?.data()).toBeUndefined();

            const exists = await firstValueFrom(store.exists$);
            expect(exists).toBe(false);
          });

          it('should settle an existing document to its data.', async () => {
            await testDoc.accessor.set({ test: true });

            const data = await firstValueFrom(store.data$.pipe(timeout(5000)));
            expect(data.test).toBe(true);
          });
        });

        describe('document exists', () => {
          const testValue = true;

          beforeEach(async () => {
            await testDoc.accessor.set({ test: testValue });
          });

          it(
            'should exist',
            callbackTest((done) => {
              sub.subscription = store.exists$.pipe(first()).subscribe((exists) => {
                expect(exists).toBe(true);
                done();
              });
            })
          );

          describe('re-keying', () => {
            let otherDoc: MockItemDocument;

            beforeEach(async () => {
              otherDoc = f.instance.mockItemCollection.documentAccessor().newDocument();
              await otherDoc.accessor.set({ test: false });
            });

            it('should emit loading immediately and never emit the previous document after a re-key.', async () => {
              const firstState = await firstValueFrom(
                store.snapshotLoadingState$.pipe(
                  filter((x) => !isLoadingStateLoading(x)),
                  timeout(5000)
                )
              );

              expect(firstState.value?.id).toBe(testDoc.id);

              const emissions: LoadingState<DocumentSnapshot<MockItem>>[] = [];

              // skip the replayed state of the first document
              sub.subscription = store.snapshotLoadingState$.pipe(skip(1)).subscribe((x) => emissions.push(x));
              store.setId(otherDoc.id);

              expect(emissions.length).toBeGreaterThan(0);
              expect(isLoadingStateLoading(emissions[0])).toBe(true);

              const otherState = await firstValueFrom(
                store.snapshotLoadingState$.pipe(
                  filter((x) => !isLoadingStateLoading(x)),
                  timeout(5000)
                )
              );

              expect(otherState.value?.id).toBe(otherDoc.id);
              expect(emissions.some((x) => x.value?.id === testDoc.id)).toBe(false);
            });

            it('data$ should not replay the previous document data after a re-key to a missing document.', async () => {
              const data = await firstValueFrom(store.data$.pipe(timeout(5000)));
              expect(data.id).toBe(testDoc.id);

              const missingDoc = f.instance.mockItemCollection.documentAccessor().newDocument();
              store.setId(missingDoc.id);

              const lateData = await firstValueFrom(store.data$.pipe(timeout({ first: 200, with: () => of(null) })));
              expect(lateData).toBeNull();
            });
          });

          describe('clearRefs()', () => {
            it('should be loading and snapshot$ should emit nothing after clearRefs().', async () => {
              await firstValueFrom(
                store.snapshotLoadingState$.pipe(
                  filter((x) => !isLoadingStateLoading(x)),
                  timeout(5000)
                )
              );

              store.clearRefs();

              const state = await firstValueFrom(store.snapshotLoadingState$);
              expect(isLoadingStateLoading(state)).toBe(true);

              const hasRef = await firstValueFrom(store.hasRef$);
              expect(hasRef).toBe(false);

              const snapshot = await firstValueFrom(store.snapshot$.pipe(timeout({ first: 200, with: () => of(null) })));
              expect(snapshot).toBeNull();
            });
          });

          describe('_destroyNow()', () => {
            it('should complete snapshotLoadingState$ and snapshot$.', async () => {
              await firstValueFrom(
                store.snapshotLoadingState$.pipe(
                  filter((x) => !isLoadingStateLoading(x)),
                  timeout(5000)
                )
              );

              const loadingStateCompleted = lastValueFrom(store.snapshotLoadingState$.pipe(timeout(1000)));
              const snapshotCompleted = lastValueFrom(store.snapshot$.pipe(timeout(1000)));

              store._destroyNow();

              await expect(loadingStateCompleted).resolves.toBeDefined();
              await expect(snapshotCompleted).resolves.toBeDefined();
            });
          });

          it(
            'dataLoadingState$ should return a success state',
            callbackTest((done) => {
              sub.subscription = store.dataLoadingState$
                .pipe(
                  filter((x) => !isLoadingStateLoading(x)),
                  first()
                )
                .subscribe({
                  next: (state) => {
                    expect(state.value).toBeDefined();
                    expect(state.value?.test).toBe(testValue);
                    done();
                  }
                });
            })
          );
        });
      });
    });
  });
});
