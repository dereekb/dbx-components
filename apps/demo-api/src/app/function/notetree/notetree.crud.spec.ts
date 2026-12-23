import { describeCallableRequestTest, expectFailAssertHttpErrorServerErrorCode } from '@dereekb/firebase-server/test';
import { assertSnapshotData } from '@dereekb/firebase-server';
import { type PrepareNoteTreeNoteWriteInTransactionInput } from '@dereekb/firebase-server/model';
import { expectFail, expectSuccessfulFail, itShouldFail } from '@dereekb/util/test';
import {
  type CreateNoteTreeNoteParams,
  type DeleteNoteTreeNoteParams,
  expandNoteTreePeriod,
  FORBIDDEN_ERROR_CODE,
  type FirestoreModelKey,
  NOTE_TREE_INVALID_SUBJECT_ERROR_CODE,
  NOTE_TREE_NOT_INITIALIZED_ERROR_CODE,
  NOTE_TREE_NOT_REGISTERED_ERROR_CODE,
  NOTE_TREE_NOTE_BODY_INVALID_ERROR_CODE,
  NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE,
  NOTE_TREE_NOTE_TYPE_NOT_REGISTERED_ERROR_CODE,
  NOTE_TREE_SUBJECT_NOT_FOUND_ERROR_CODE,
  NOTE_TREE_SUBJECT_WRITE_LOCKED_ERROR_CODE,
  type NoteTreeDocument,
  noteTreeIdForOwner,
  noteTreeNoteIdentity,
  type NoteTreeNoteTypeCode,
  noteTreeNotesForSubjectAndTypeQuery,
  noteTreeNotesForSubjectQuery,
  noteTreePeriodCodeFactory,
  noteTreeSingleNoteId,
  noteTreeSubjectNoteCount,
  type OnCallCreateModelResult,
  onCallCreateModelParams,
  onCallDeleteModelParams,
  onCallUpdateModelParams,
  type UpdateNoteTreeNoteParams
} from '@dereekb/firebase';
import { DEMO_GUESTBOOK_NOTE_TREE_COMMENT_NOTE_TYPE, DEMO_GUESTBOOK_NOTE_TREE_CONFIG, DEMO_GUESTBOOK_NOTE_TREE_MODERATION_NOTE_TYPE } from 'demo-firebase';
import { type DemoApiAuthorizedUserTestContextFixture, demoApiFunctionContextFactory, demoAuthorizedUserAdminContext, demoAuthorizedUserContext, demoGuestbookContext, demoGuestbookEntryContext } from '../../../test/fixture';
import { demoCallModel } from '../model/crud.functions';

const M = DEMO_GUESTBOOK_NOTE_TREE_MODERATION_NOTE_TYPE;
const C = DEMO_GUESTBOOK_NOTE_TREE_COMMENT_NOTE_TYPE;
const monthPeriodCode = noteTreePeriodCodeFactory(DEMO_GUESTBOOK_NOTE_TREE_CONFIG.period);

/**
 * Asserts the call fails with the server error code, then lets the test continue.
 *
 * {@link expectFail} reports success by throwing an ExpectedFailError that only {@link itShouldFail} catches, so a
 * failure checked partway through a test (or before a second check) is wrapped in {@link expectSuccessfulFail}.
 *
 * @param fn - The call expected to fail.
 * @param code - The expected server error code.
 * @returns A promise that resolves once the failure is verified.
 */
function expectServerErrorCodeAndContinue(fn: () => Promise<unknown>, code: string): Promise<void> {
  return expectSuccessfulFail(() => expectFail(fn, expectFailAssertHttpErrorServerErrorCode(code)));
}

demoApiFunctionContextFactory((f) => {
  describeCallableRequestTest('notetree.crud', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
    demoAuthorizedUserContext({ f }, (u) => {
      demoAuthorizedUserAdminContext({ f }, (admin) => {
        demoAuthorizedUserContext({ f }, (stranger) => {
          demoGuestbookContext({ f, createdBy: u }, (g) => {
            demoGuestbookEntryContext({ f, u, g }, (gbe) => {
              const collections = () => f.demoFirestoreCollections;
              const noteTreeDocument = (): NoteTreeDocument => collections().noteTreeCollection.documentAccessor().loadDocumentForId(noteTreeIdForOwner(g.documentKey));
              const noteAccessor = () => collections().noteTreeNoteCollectionFactory(noteTreeDocument()).documentAccessor();
              const periodAccessor = () => collections().noteTreePeriodCollectionFactory(noteTreeDocument()).documentAccessor();
              const entryCreatedAt = async () => (await assertSnapshotData(gbe.document)).createdAt;
              const entryPrefix = () => `${g.documentKey}/gbe`;

              async function createNote(caller: DemoApiAuthorizedUserTestContextFixture, params: Partial<CreateNoteTreeNoteParams> & { readonly type: NoteTreeNoteTypeCode; readonly body: string }): Promise<FirestoreModelKey> {
                const fullParams: CreateNoteTreeNoteParams = { owner: g.documentKey, subject: gbe.documentKey, ...params };
                const result = (await caller.callWrappedFunction(demoCallModelWrappedFn, onCallCreateModelParams(noteTreeNoteIdentity, fullParams))) as OnCallCreateModelResult;
                expect(result.modelKeys).toHaveLength(1);
                return result.modelKeys[0];
              }

              function updateNote(caller: DemoApiAuthorizedUserTestContextFixture, key: FirestoreModelKey, body: string) {
                const params: UpdateNoteTreeNoteParams = { key, body };
                return caller.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(noteTreeNoteIdentity, params));
              }

              function deleteNote(caller: DemoApiAuthorizedUserTestContextFixture, key: FirestoreModelKey) {
                const params: DeleteNoteTreeNoteParams = { key };
                return caller.callWrappedFunction(demoCallModelWrappedFn, onCallDeleteModelParams(noteTreeNoteIdentity, params));
              }

              async function initializeTree() {
                const initializeNoteTree = await f.noteTreeServerActions.initializeNoteTree({ owner: g.documentKey });
                return initializeNoteTree();
              }

              async function prepareAndApply(input: Omit<PrepareNoteTreeNoteWriteInTransactionInput, 'transaction'>) {
                return collections().firestoreContext.runTransaction(async (transaction) => {
                  const prepared = await f.noteTreeServerActions.prepareNoteTreeNoteWriteInTransaction({ ...input, transaction });
                  await prepared.apply();
                  return prepared;
                });
              }

              describe('NoteTreeNote', () => {
                describe('create', () => {
                  describe('single mode', () => {
                    it('should initialize the tree and create the note and its period entry', async () => {
                      const key = await createNote(u, { type: M, body: 'moderation note' });
                      const createdAt = await entryCreatedAt();
                      const periodCode = monthPeriodCode(createdAt);

                      const noteTree = await assertSnapshotData(noteTreeDocument());
                      expect(noteTree.o).toBe(g.documentKey);
                      expect(noteTree.gk).toBe(`pr/${u.uid}`);

                      const noteId = noteTreeSingleNoteId(M, gbe.documentKey);
                      expect(noteId).toBe(`m_gb_${g.document.id}_gbe_${u.uid}`);
                      expect(key).toBe(`nt/${noteTreeIdForOwner(g.documentKey)}/ntn/${noteId}`);

                      const note = await assertSnapshotData(noteAccessor().loadDocumentForId(noteId));
                      expect(note.m).toBe(gbe.documentKey);
                      expect(note.t).toBe(M);
                      expect(note.p).toBe(periodCode);
                      expect(note.o).toBe(g.documentKey);
                      expect(note.gk).toBe(`pr/${u.uid}`);
                      expect(note.b).toBe('moderation note');
                      expect(note.d ?? undefined).toBeUndefined();
                      expect(note.cby).toBe(u.uid);
                      expect(note.uby).toBe(u.uid);
                      expect(note.cat).toBeDefined();
                      expect(note.uat.getTime()).toBe(note.cat.getTime());

                      const period = await assertSnapshotData(periodAccessor().loadDocumentForId(periodCode));
                      expect(period.p).toBe(periodCode);
                      expect(period.o).toBe(g.documentKey);
                      expect(period.gk).toBe(`pr/${u.uid}`);
                      expect(period.k).toEqual([entryPrefix()]);
                      expect(period.g[M]).toBe(`0:${u.uid}`);
                      expect(noteTreeSubjectNoteCount(expandNoteTreePeriod(period), gbe.documentKey, M)).toBe(1);
                    });

                    it('should upsert on a second create, keeping the author and the period entry', async () => {
                      const key = await createNote(u, { type: M, body: 'first' });
                      const first = await assertSnapshotData(noteAccessor().loadDocumentForKey(key));

                      const secondKey = await createNote(admin, { type: M, body: 'second' });
                      expect(secondKey).toBe(key);

                      const second = await assertSnapshotData(noteAccessor().loadDocumentForKey(key));
                      expect(second.b).toBe('second');
                      expect(second.cby).toBe(u.uid);
                      expect(second.cat.getTime()).toBe(first.cat.getTime());
                      expect(second.uby).toBe(admin.uid);
                      expect(second.uat.getTime()).toBeGreaterThanOrEqual(first.uat.getTime());

                      const period = await assertSnapshotData(periodAccessor().loadDocumentForId(second.p));
                      expect(period.g[M]).toBe(`0:${u.uid}`);
                    });
                  });

                  describe('thread mode', () => {
                    it('should create one doc per note and count them in the period entry', async () => {
                      await createNote(u, { type: C, body: 'one' });
                      await createNote(u, { type: C, body: 'two' });
                      await createNote(u, { type: C, body: 'three' });

                      const period = await assertSnapshotData(periodAccessor().loadDocumentForId(monthPeriodCode(await entryCreatedAt())));
                      expect(period.g[C]).toBe(`0:${u.uid}.3`);

                      const notes = await collections().noteTreeNoteCollectionFactory(noteTreeDocument()).query(noteTreeNotesForSubjectAndTypeQuery(gbe.documentKey, C)).getDocs();
                      expect(notes.docs.map((x) => x.data().b)).toEqual(['one', 'two', 'three']);
                    });
                  });

                  describe('period', () => {
                    it("should file the note under the period of the subject's creation date", async () => {
                      const createdAt = new Date('2025-03-15T12:00:00.000Z');
                      await gbe.document.update({ createdAt });

                      const key = await createNote(u, { type: M, body: 'old entry' });
                      const note = await assertSnapshotData(noteAccessor().loadDocumentForKey(key));
                      expect(note.p).toBe('2025-03');

                      const period = await assertSnapshotData(periodAccessor().loadDocumentForId('2025-03'));
                      expect(period.g[M]).toBe(`0:${u.uid}`);
                    });
                  });

                  describe('errors', () => {
                    itShouldFail('when a single-mode body is longer than the type allows', async () => {
                      await expectFail(() => createNote(u, { type: M, body: 'x'.repeat(1001) }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_BODY_INVALID_ERROR_CODE));
                    });

                    itShouldFail('when the body is only whitespace', async () => {
                      await expectFail(() => createNote(u, { type: M, body: '   ' }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_BODY_INVALID_ERROR_CODE));
                    });

                    itShouldFail('when the type is not registered', async () => {
                      await expectFail(() => createNote(u, { type: 'z', body: 'unknown type' }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_TYPE_NOT_REGISTERED_ERROR_CODE));
                    });

                    itShouldFail('when the subject is not an allowed subject type', async () => {
                      await expectFail(() => createNote(u, { type: M, body: 'profile subject', subject: `pr/${u.uid}` }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_INVALID_SUBJECT_ERROR_CODE));
                    });

                    itShouldFail('when the subject is an entry of another guestbook', async () => {
                      await expectFail(() => createNote(u, { type: M, body: 'other guestbook', subject: `gb/notthisguestbook/gbe/${u.uid}` }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_INVALID_SUBJECT_ERROR_CODE));
                    });

                    itShouldFail('when the owner has no registered tree config', async () => {
                      await expectFail(() => createNote(u, { type: M, body: 'profile owner', owner: `pr/${u.uid}`, subject: `pr/${u.uid}/prp/${u.uid}` }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOT_REGISTERED_ERROR_CODE));
                    });

                    itShouldFail('when the subject does not exist', async () => {
                      await expectFail(() => createNote(u, { type: M, body: 'missing entry', subject: `${g.documentKey}/gbe/missingentry` }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_SUBJECT_NOT_FOUND_ERROR_CODE));
                    });

                    itShouldFail('when the caller is not the guestbook creator', async () => {
                      await expectFail(() => createNote(stranger, { type: M, body: 'stranger' }), expectFailAssertHttpErrorServerErrorCode(FORBIDDEN_ERROR_CODE));
                    });
                  });
                });

                describe('policies', () => {
                  it('should allow the creator to edit their own comment', async () => {
                    const key = await createNote(u, { type: C, body: 'mine' });
                    await updateNote(u, key, 'mine, edited');

                    const note = await assertSnapshotData(noteAccessor().loadDocumentForKey(key));
                    expect(note.b).toBe('mine, edited');
                    expect(note.uby).toBe(u.uid);
                  });

                  itShouldFail("when the creator edits the admin's comment", async () => {
                    const key = await createNote(admin, { type: C, body: 'admin comment' });
                    await expectFail(() => updateNote(u, key, 'not mine'), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE));
                  });

                  it("should allow the admin to edit the creator's comment", async () => {
                    const key = await createNote(u, { type: C, body: 'creator comment' });
                    await updateNote(admin, key, 'managed');

                    const note = await assertSnapshotData(noteAccessor().loadDocumentForKey(key));
                    expect(note.b).toBe('managed');
                    expect(note.cby).toBe(u.uid);
                    expect(note.uby).toBe(admin.uid);
                  });

                  itShouldFail('when deleting a comment', async () => {
                    const key = await createNote(u, { type: C, body: 'permanent' });
                    await expectServerErrorCodeAndContinue(() => deleteNote(u, key), NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE);
                    await expectFail(() => deleteNote(admin, key), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE));
                  });

                  it('should allow the creator to delete their moderation note and drop its period entry', async () => {
                    const key = await createNote(u, { type: M, body: 'to delete' });
                    const periodCode = monthPeriodCode(await entryCreatedAt());

                    await deleteNote(u, key);

                    const exists = await noteAccessor().loadDocumentForKey(key).exists();
                    expect(exists).toBe(false);

                    const period = await assertSnapshotData(periodAccessor().loadDocumentForId(periodCode));
                    expect(period.g[M]).toBeUndefined();
                    expect(noteTreeSubjectNoteCount(expandNoteTreePeriod(period), gbe.documentKey)).toBe(0);
                  });

                  itShouldFail('when a stranger updates a note', async () => {
                    const key = await createNote(u, { type: C, body: 'private' });
                    await expectFail(() => updateNote(stranger, key, 'stranger edit'), expectFailAssertHttpErrorServerErrorCode(FORBIDDEN_ERROR_CODE));
                  });

                  describe('server action matrix', () => {
                    const subject = async () => ({ key: gbe.documentKey, createdAt: await entryCreatedAt() });

                    beforeEach(async () => {
                      await initializeTree();
                    });

                    itShouldFail('to create without canCreateNotes', async () => {
                      await expectFail(() => prepareAndApply({ ownerKey: g.documentKey, type: C, subject: { key: gbe.documentKey, createdAt: new Date() }, change: 'create', by: u.uid, body: 'nope', canCreateNotes: false }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE));
                    });

                    it('should let a non-author note-writer edit a moderation note (edit: any) but not delete it (delete: author)', async () => {
                      const s = await subject();
                      await prepareAndApply({ ownerKey: g.documentKey, type: M, subject: s, change: 'create', by: u.uid, body: 'by u' });
                      await prepareAndApply({ ownerKey: g.documentKey, type: M, subject: s, change: 'update', by: 'someoneelse', body: 'edited by another', canCreateNotes: true });

                      const note = await assertSnapshotData(noteAccessor().loadDocumentForId(noteTreeSingleNoteId(M, gbe.documentKey)));
                      expect(note.b).toBe('edited by another');

                      await expectServerErrorCodeAndContinue(() => prepareAndApply({ ownerKey: g.documentKey, type: M, subject: s, change: 'delete', by: 'someoneelse', canCreateNotes: true }), NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE);
                    });

                    it("should let a manager delete another author's moderation note", async () => {
                      const s = await subject();
                      await prepareAndApply({ ownerKey: g.documentKey, type: M, subject: s, change: 'create', by: u.uid, body: 'by u' });
                      const deleted = await prepareAndApply({ ownerKey: g.documentKey, type: M, subject: s, change: 'delete', by: 'manager', canCreateNotes: false, canManageNotes: true });
                      expect(deleted.change).toBe('delete');
                    });

                    itShouldFail('when the author edits a comment without canCreateNotes', async () => {
                      const s = await subject();
                      const created = await prepareAndApply({ ownerKey: g.documentKey, type: C, subject: s, change: 'create', by: u.uid, body: 'comment' });
                      await expectFail(() => prepareAndApply({ ownerKey: g.documentKey, type: C, subject: s, change: 'update', by: u.uid, body: 'edit', noteId: created.noteTreeNoteDocument.id, canCreateNotes: false }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE));
                    });

                    itShouldFail('when a manager deletes a comment (delete: none)', async () => {
                      const s = await subject();
                      const created = await prepareAndApply({ ownerKey: g.documentKey, type: C, subject: s, change: 'create', by: u.uid, body: 'comment' });
                      await expectFail(() => prepareAndApply({ ownerKey: g.documentKey, type: C, subject: s, change: 'delete', by: 'manager', noteId: created.noteTreeNoteDocument.id, canManageNotes: true }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE));
                    });
                  });
                });

                describe('write lock', () => {
                  it('should freeze moderation notes but keep the comment thread open while the guestbook is locked', async () => {
                    const key = await createNote(u, { type: M, body: 'before lock' });
                    await g.document.update({ locked: true });

                    await expectServerErrorCodeAndContinue(() => createNote(u, { type: M, body: 'after lock' }), NOTE_TREE_SUBJECT_WRITE_LOCKED_ERROR_CODE);
                    await expectServerErrorCodeAndContinue(() => updateNote(u, key, 'after lock'), NOTE_TREE_SUBJECT_WRITE_LOCKED_ERROR_CODE);

                    const commentKey = await createNote(u, { type: C, body: 'still open' });
                    const comment = await assertSnapshotData(noteAccessor().loadDocumentForKey(commentKey));
                    expect(comment.b).toBe('still open');
                  });
                });

                describe('transaction composition', () => {
                  it("should land the note and the caller's own write in one transaction", async () => {
                    await initializeTree();
                    const createdAt = await entryCreatedAt();
                    const { firestoreContext, guestbookCollection } = collections();

                    await firestoreContext.runTransaction(async (transaction) => {
                      const guestbookDocument = guestbookCollection.documentAccessorForTransaction(transaction).loadDocumentForKey(g.documentKey);
                      const guestbook = await guestbookDocument.snapshotData();
                      expect(guestbook).toBeDefined();

                      const prepared = await f.noteTreeServerActions.prepareNoteTreeNoteWriteInTransaction({ transaction, ownerKey: g.documentKey, type: C, subject: { key: gbe.documentKey, createdAt }, change: 'create', by: u.uid, body: 'composed' });
                      await guestbookDocument.update({ name: 'composed name' });
                      await prepared.apply();
                    });

                    const guestbook = await assertSnapshotData(g.document);
                    expect(guestbook.name).toBe('composed name');

                    const notes = await collections().noteTreeNoteCollectionFactory(noteTreeDocument()).query(noteTreeNotesForSubjectQuery(gbe.documentKey)).getDocs();
                    expect(notes.docs.map((x) => x.data().b)).toEqual(['composed']);

                    const period = await assertSnapshotData(periodAccessor().loadDocumentForId(monthPeriodCode(createdAt)));
                    expect(period.g[C]).toBe(`0:${u.uid}`);
                  });

                  it('should leave neither the note nor the period entry when the transaction throws', async () => {
                    await initializeTree();
                    const createdAt = await entryCreatedAt();

                    await expect(
                      collections().firestoreContext.runTransaction(async (transaction) => {
                        const prepared = await f.noteTreeServerActions.prepareNoteTreeNoteWriteInTransaction({ transaction, ownerKey: g.documentKey, type: C, subject: { key: gbe.documentKey, createdAt }, change: 'create', by: u.uid, body: 'rolled back' });
                        await prepared.apply();
                        throw new Error('forced rollback');
                      })
                    ).rejects.toThrow('forced rollback');

                    const notes = await collections().noteTreeNoteCollectionFactory(noteTreeDocument()).query(noteTreeNotesForSubjectQuery(gbe.documentKey)).getDocs();
                    expect(notes.docs).toHaveLength(0);

                    const periodExists = await periodAccessor().loadDocumentForId(monthPeriodCode(createdAt)).exists();
                    expect(periodExists).toBe(false);
                  });

                  itShouldFail('to prepare a write before the tree is initialized', async () => {
                    const createdAt = await entryCreatedAt();
                    await expectFail(() => prepareAndApply({ ownerKey: g.documentKey, type: C, subject: { key: gbe.documentKey, createdAt }, change: 'create', by: u.uid, body: 'too early' }), expectFailAssertHttpErrorServerErrorCode(NOTE_TREE_NOT_INITIALIZED_ERROR_CODE));
                  });
                });

                describe('syncNoteTreeSubjectEventDate()', () => {
                  it("should update d on every note of the subject, and clear it when the hook's event date is absent", async () => {
                    const moderationKey = await createNote(u, { type: M, body: 'moderation' });
                    const commentKey = await createNote(u, { type: C, body: 'comment' });
                    const eventDate = new Date('2026-06-01T00:00:00.000Z');

                    const result = await f.noteTreeServerActions.syncNoteTreeSubjectEventDate({ owner: g.documentKey, subject: gbe.documentKey, eventDate });
                    expect(result.notesUpdated).toBe(2);

                    const moderation = await assertSnapshotData(noteAccessor().loadDocumentForKey(moderationKey));
                    const comment = await assertSnapshotData(noteAccessor().loadDocumentForKey(commentKey));
                    expect(moderation.d?.getTime()).toBe(eventDate.getTime());
                    expect(comment.d?.getTime()).toBe(eventDate.getTime());

                    // the demo hook returns no event date, so the next write through a callable clears d
                    await updateNote(u, commentKey, 'comment, edited');
                    const edited = await assertSnapshotData(noteAccessor().loadDocumentForKey(commentKey));
                    expect(edited.d ?? undefined).toBeUndefined();
                  });

                  it('should report no updates for a subject with no notes', async () => {
                    await initializeTree();
                    const result = await f.noteTreeServerActions.syncNoteTreeSubjectEventDate({ owner: g.documentKey, subject: `${g.documentKey}/gbe/nonotes`, eventDate: new Date() });
                    expect(result.notesUpdated).toBe(0);
                  });
                });
              });
            });
          });
        });
      });
    });
  });
});
