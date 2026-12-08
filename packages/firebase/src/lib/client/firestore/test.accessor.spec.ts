import { type DocumentSnapshot } from 'firebase/firestore';
import { filter, first } from 'rxjs';
import { type MockItem, type MockItemDocument, type MockItemFirestoreCollection, mockItemFirestoreCollection, authorizedTestWithMockItemCollection } from '@dereekb/firebase/test';
import { type FirestoreDocumentAccessor } from '../../common';
import { callbackTest } from '@dereekb/util/test';

describe('FirestoreDocumentDataAccessor', () => {
  authorizedTestWithMockItemCollection((f) => {
    let firestoreCollection: MockItemFirestoreCollection;
    let documentAccessor: FirestoreDocumentAccessor<MockItem, MockItemDocument>;
    let document: MockItemDocument;

    beforeEach(async () => {
      firestoreCollection = mockItemFirestoreCollection(f.parent.firestoreContext);
      documentAccessor = firestoreCollection.documentAccessor();
      document = documentAccessor.newDocument();
    });

    describe('get()', () => {
      it('should return a document snapshot even if the item does not exist.', async () => {
        const document = documentAccessor.newDocument();
        expect(document).toBeDefined();

        const snapshot = (await document.accessor.get()) as DocumentSnapshot<MockItem>;
        expect(snapshot).toBeDefined();
        expect(snapshot.exists()).toBe(false);
      });
    });

    describe('stream()', () => {
      it(
        'should return a document snapshot even if the item does not exist.',
        callbackTest((done) => {
          const document = documentAccessor.newDocument();
          expect(document).toBeDefined();

          document.accessor
            .stream()
            .pipe(first())
            .subscribe((snapshot) => {
              expect(snapshot).toBeDefined();
              expect((snapshot as DocumentSnapshot<MockItem>).exists()).toBe(false);
              done();
            });
        })
      );

      it(
        'should emit a server-confirmed snapshot with metadata when listening with includeMetadataChanges.',
        callbackTest((done) => {
          const document = documentAccessor.newDocument();

          document.accessor
            .stream({ includeMetadataChanges: true })
            .pipe(
              filter((snapshot) => snapshot.metadata?.fromCache === false),
              first()
            )
            .subscribe((snapshot) => {
              expect(snapshot.metadata).toBeDefined();
              expect(snapshot.metadata?.fromCache).toBe(false);
              expect((snapshot as DocumentSnapshot<MockItem>).exists()).toBe(false);
              done();
            });
        })
      );
    });

    describe('after creation', () => {
      beforeEach(async () => {
        await document.accessor.set({
          test: false
        });
      });

      describe('stream()', () => {
        it(
          'should return the document snapshot.',
          callbackTest((done) => {
            document.accessor
              .stream()
              .pipe(first())
              .subscribe((snapshot) => {
                expect(snapshot).toBeDefined();
                expect((snapshot as DocumentSnapshot<MockItem>).exists()).toBe(true);
                done();
              });
          })
        );
      });

      describe('get()', () => {
        it('should return the document snapshot.', async () => {
          const snapshot = await document.accessor.get();
          expect(snapshot).toBeDefined();
          expect((snapshot as DocumentSnapshot<MockItem>).exists()).toBe(true);
        });
      });

      describe('delete()', () => {
        it(`should delete the document.`, async () => {
          let snapshot = (await document.accessor.get()) as DocumentSnapshot<MockItem>;
          expect(snapshot.exists()).toBe(true);

          await document.accessor.delete();

          snapshot = (await document.accessor.get()) as DocumentSnapshot<MockItem>;
          expect(snapshot.exists()).toBe(false);
        });
      });

      describe('set()', () => {
        it(`should set the document's data.`, async () => {
          await document.accessor.set({
            test: true
          });

          const snapshot = await document.accessor.get();
          const data = snapshot.data()!;

          expect(data.test).toBe(true);
        });
      });

      describe('update()', () => {
        it(`should update the document's data.`, async () => {
          const value = 'test';

          await document.accessor.update({
            value
          });

          const snapshot = await document.accessor.get();
          const data = snapshot.data()!;

          expect(data.test).toBe(false);
          expect(data.value).toBe(value);
        });
      });
    });
  });
});
