import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authorizedTestWithMockItemCollection } from '@dereekb/firebase/test';
import {
  firestoreModelIdentity,
  type FirestoreContext,
  type NoteTreeConfig,
  type NoteTreeDocument,
  NoteTreeFirestoreCollections,
  NoteTreeFunctions,
  noteTreeFirestoreCollection,
  noteTreeIdForOwner,
  noteTreeNoteFirestoreCollectionFactory,
  noteTreeNoteFirestoreCollectionGroup,
  noteTreeNotesForSubjectAndTypeQuery,
  noteTreePeriodFirestoreCollectionFactory,
  noteTreePeriodFirestoreCollectionGroup,
  noteTreeSubjectNoteCount,
  type NoteTreeNote,
  type NoteTreePeriod
} from '@dereekb/firebase';
import { isLoadingStateFinishedLoading } from '@dereekb/rxjs';
import { newWithInjector } from '@dereekb/dbx-core';
import { filter, first, firstValueFrom, map, of, timeout } from 'rxjs';
import { NoteTreeDocumentStore } from './notetree.document.store';
import { NoteTreePeriodDocumentStore } from './notetreeperiod.document.store';
import { NoteTreePeriodCollectionStore } from './notetreeperiod.collection.store';
import { NoteTreeNoteCollectionStore } from './notetreenote.collection.store';
import { NoteTreeNoteDocumentStore } from './notetreenote.document.store';
import { provideDbxFirebaseNoteTreeConfigService } from '../notetree.providers';

const TEST_OWNER_IDENTITY = firestoreModelIdentity('testNoteTreeOwner', 'gb');
const TEST_SUBJECT_IDENTITY = firestoreModelIdentity(TEST_OWNER_IDENTITY, 'testNoteTreeSubject', 'gbe');

const TEST_CONFIG: NoteTreeConfig = {
  ownerIdentity: TEST_OWNER_IDENTITY,
  name: 'Test Notes',
  period: { unit: 'month' },
  types: [
    { type: 'm', name: 'Moderation Note', mode: 'single', maxBodyLength: 1000, edit: 'any', delete: 'author', subjectIdentities: [TEST_SUBJECT_IDENTITY] },
    { type: 'c', name: 'Comment', mode: 'thread', maxBodyLength: 500, edit: 'author', delete: 'none', subjectIdentities: [TEST_SUBJECT_IDENTITY] }
  ]
};

let uniqueCounter = 0;

function uniqueId(prefix: string): string {
  uniqueCounter += 1;
  return `${prefix}${Date.now().toString(36)}${uniqueCounter}`;
}

function makeNoteTreeCollections(context: FirestoreContext): NoteTreeFirestoreCollections {
  return {
    noteTreeCollection: noteTreeFirestoreCollection(context),
    noteTreePeriodCollectionFactory: noteTreePeriodFirestoreCollectionFactory(context),
    noteTreePeriodCollectionGroup: noteTreePeriodFirestoreCollectionGroup(context),
    noteTreeNoteCollectionFactory: noteTreeNoteFirestoreCollectionFactory(context),
    noteTreeNoteCollectionGroup: noteTreeNoteFirestoreCollectionGroup(context)
  };
}

function timeoutToFalse<T>(ms = 500) {
  return timeout<T, boolean>({ first: ms, with: () => of(false) });
}

describe('NoteTree stores', () => {
  authorizedTestWithMockItemCollection((f) => {
    let collections: NoteTreeFirestoreCollections;
    let createNoteTreeNote: ReturnType<typeof vi.fn>;
    let updateNoteTreeNote: ReturnType<typeof vi.fn>;
    let deleteNoteTreeNote: ReturnType<typeof vi.fn>;
    let destroyables: { _destroyNow(): void }[];

    function configure(withConfig = false) {
      TestBed.configureTestingModule({
        providers: [{ provide: NoteTreeFirestoreCollections, useValue: collections }, { provide: NoteTreeFunctions, useValue: { noteTreeNote: { createNoteTreeNote, updateNoteTreeNote, deleteNoteTreeNote } } }, ...(withConfig ? [provideDbxFirebaseNoteTreeConfigService({ configs: [TEST_CONFIG] })] : [])]
      });
    }

    function make<T extends { _destroyNow(): void }>(type: new () => T): T {
      const store = newWithInjector(type, TestBed.inject(Injector));
      destroyables.push(store);
      return store;
    }

    function treeDocument(ownerKey: string): NoteTreeDocument {
      return collections.noteTreeCollection.documentAccessor().loadDocumentForId(noteTreeIdForOwner(ownerKey));
    }

    async function seedTree(ownerKey: string, gk?: string): Promise<NoteTreeDocument> {
      const tree = treeDocument(ownerKey);
      await tree.accessor.set({ o: ownerKey, gk, cat: new Date() });
      return tree;
    }

    async function seedPeriod(tree: NoteTreeDocument, ownerKey: string, period: Pick<NoteTreePeriod, 'p' | 'k' | 'g'> & { gk?: string }): Promise<void> {
      await collections.noteTreePeriodCollectionFactory(tree).documentAccessor().loadDocumentForId(period.p).accessor.set({ o: ownerKey, gk: period.gk, p: period.p, k: period.k, g: period.g });
    }

    async function seedNote(tree: NoteTreeDocument, note: Pick<NoteTreeNote, 'm' | 't' | 'b'> & { cat: Date }): Promise<string> {
      const document = collections.noteTreeNoteCollectionFactory(tree).documentAccessor().newDocument();
      await document.accessor.set({ m: note.m, t: note.t, p: '2026-12', o: 'gb/x', b: note.b, cat: note.cat, cby: 'u1', uat: note.cat, uby: 'u1' });
      return document.key;
    }

    beforeEach(() => {
      collections = makeNoteTreeCollections(f.parent.firestoreContext);
      createNoteTreeNote = vi.fn().mockResolvedValue({ modelKeys: ['nt/x/ntn/y'] });
      updateNoteTreeNote = vi.fn().mockResolvedValue(undefined);
      deleteNoteTreeNote = vi.fn().mockResolvedValue(undefined);
      destroyables = [];
    });

    afterEach(() => {
      destroyables.forEach((x) => x._destroyNow());
      TestBed.resetTestingModule();
    });

    describe('NoteTreeDocumentStore', () => {
      let ownerKey: string;
      let store: NoteTreeDocumentStore;

      beforeEach(() => {
        configure();
        ownerKey = `gb/${uniqueId('o')}`;
        store = make(NoteTreeDocumentStore);
      });

      it('should key the store by the owner key.', async () => {
        store.setOwnerKey(ownerKey);
        expect(await firstValueFrom(store.id$)).toBe(noteTreeIdForOwner(ownerKey));
        expect(await firstValueFrom(store.ownerKey$)).toBe(ownerKey);
      });

      it('should leave the store without a key for an invalid owner key.', async () => {
        store.setOwnerKey('oidc_e/x');
        const result = await firstValueFrom(
          store.document$.pipe(
            map(() => true),
            timeoutToFalse()
          )
        );
        expect(result).toBe(false);
      });

      it('should report the root as missing before it is created.', async () => {
        store.setOwnerKey(ownerKey);
        expect(await firstValueFrom(store.exists$)).toBe(false);
      });

      it('should create a note with the owner injected and keep its own key.', async () => {
        store.setOwnerKey(ownerKey);
        const subject = `${ownerKey}/gbe/u1`;
        await firstValueFrom(store.createNoteTreeNote({ subject, type: 'c', body: 'hello' }).pipe(filter(isLoadingStateFinishedLoading)));

        expect(createNoteTreeNote).toHaveBeenCalledWith({ owner: ownerKey, subject, type: 'c', body: 'hello' });
        expect(await firstValueFrom(store.id$)).toBe(noteTreeIdForOwner(ownerKey));
      });

      describe('periodExpansionsForCodes()', () => {
        it('should stream the existing periods for the codes.', async () => {
          store.setOwnerKey(ownerKey);
          const tree = await seedTree(ownerKey);
          const subjectKey = `${ownerKey}/gbe/u1`;
          await seedPeriod(tree, ownerKey, { p: '2026-12', k: [`${ownerKey}/gbe`], g: { m: '0:u1', c: '0:u1.3' } });

          const expansions$ = store.periodExpansionsForCodes(['2026-11', '2026-12']);
          const first = await firstValueFrom(expansions$);
          expect(first.length).toBe(1);
          expect(noteTreeSubjectNoteCount(first, subjectKey, 'm')).toBe(1);
          expect(noteTreeSubjectNoteCount(first, subjectKey, 'c')).toBe(3);

          await seedPeriod(tree, ownerKey, { p: '2026-11', k: [`${ownerKey}/gbe`], g: { c: '0:u1' } });
          const second = await firstValueFrom(expansions$.pipe(filter((x) => x.length === 2)));
          expect(noteTreeSubjectNoteCount(second, subjectKey, 'c')).toBe(4);
        });

        it('should emit an empty array for no codes.', async () => {
          store.setOwnerKey(ownerKey);
          expect(await firstValueFrom(store.periodExpansionsForCodes([]))).toEqual([]);
        });
      });

      it('should emit undefined for the config without a config service.', async () => {
        store.setOwnerKey(ownerKey);
        expect(await firstValueFrom(store.noteTreeConfig$)).toBeUndefined();
      });
    });

    describe('NoteTreeDocumentStore with a config service', () => {
      it('should emit the registered config.', async () => {
        configure(true);
        const store = make(NoteTreeDocumentStore);
        store.setOwnerKey(`gb/${uniqueId('o')}`);
        const config = await firstValueFrom(store.noteTreeConfig$);
        expect(config?.name).toBe('Test Notes');
      });
    });

    describe('child stores', () => {
      let ownerKey: string;
      let tree: NoteTreeDocument;
      let treeStore: NoteTreeDocumentStore;

      beforeEach(async () => {
        configure();
        ownerKey = `gb/${uniqueId('o')}`;
        tree = await seedTree(ownerKey);
        treeStore = make(NoteTreeDocumentStore);
        treeStore.setOwnerKey(ownerKey);
      });

      describe('NoteTreePeriodDocumentStore', () => {
        it('should decode the period.', async () => {
          await seedPeriod(tree, ownerKey, { p: '2026-12', k: [`${ownerKey}/gbe`], g: { m: '0:u1', c: '0:u1.3' } });
          const store = make(NoteTreePeriodDocumentStore);
          store.setParentStore(treeStore);
          store.setId('2026-12');

          const expansion = await firstValueFrom(store.expansion$.pipe(filter((x) => x != null)));
          expect(expansion?.periodCode).toBe('2026-12');
          expect(noteTreeSubjectNoteCount(expansion ?? [], `${ownerKey}/gbe/u1`, 'c')).toBe(3);
          expect(await firstValueFrom(store.periodCode$.pipe(filter((x) => x != null)))).toBe('2026-12');
        });
      });

      describe('NoteTreePeriodCollectionStore', () => {
        it('should list only the parent tree periods in parent mode.', async () => {
          const otherOwnerKey = `gb/${uniqueId('o')}`;
          const otherTree = await seedTree(otherOwnerKey);
          await seedPeriod(tree, ownerKey, { p: '2026-12', k: [`${ownerKey}/gbe`], g: { c: '0:u1' } });
          await seedPeriod(otherTree, otherOwnerKey, { p: '2026-12', k: [`${otherOwnerKey}/gbe`], g: { c: '0:u1' } });

          const store = make(NoteTreePeriodCollectionStore);
          store.setParentStore(treeStore);
          store.setConstraints([]);

          const data = await firstValueFrom(store.allDocumentData$.pipe(filter((x) => x.length > 0)));
          expect(data.map((x) => x.o)).toEqual([ownerKey]);
        });

        it('should list the periods across trees for a group key.', async () => {
          const gk = `pr/${uniqueId('u')}`;
          const otherGk = `pr/${uniqueId('u')}`;
          const secondOwnerKey = `gb/${uniqueId('o')}`;
          const thirdOwnerKey = `gb/${uniqueId('o')}`;
          const firstTree = await seedTree(ownerKey, gk);
          const secondTree = await seedTree(secondOwnerKey, gk);
          const thirdTree = await seedTree(thirdOwnerKey, otherGk);
          await seedPeriod(firstTree, ownerKey, { p: '2026-12', gk, k: [`${ownerKey}/gbe`], g: { c: '0:u1.2' } });
          await seedPeriod(secondTree, secondOwnerKey, { p: '2026-11', gk, k: [`${secondOwnerKey}/gbe`], g: { m: '0:u2' } });
          await seedPeriod(thirdTree, thirdOwnerKey, { p: '2026-12', gk: otherGk, k: [`${thirdOwnerKey}/gbe`], g: { c: '0:u3' } });

          const store = make(NoteTreePeriodCollectionStore);
          store.setGroupKey(gk);

          const data = await firstValueFrom(store.allDocumentData$.pipe(filter((x) => x.length > 0)));
          expect(data.map((x) => x.o).sort()).toEqual([ownerKey, secondOwnerKey].sort());

          const expansions = await firstValueFrom(store.expansions$.pipe(filter((x) => x.length > 0)));
          expect(noteTreeSubjectNoteCount(expansions, `${ownerKey}/gbe/u1`, 'c')).toBe(2);
          expect(noteTreeSubjectNoteCount(expansions, `${secondOwnerKey}/gbe/u2`, 'm')).toBe(1);
        });

        it('should stay idle without a group key.', async () => {
          const store = make(NoteTreePeriodCollectionStore);
          store.setGroupKey(undefined);
          const result = await firstValueFrom(
            store.firestoreIteration$.pipe(
              map(() => true),
              timeoutToFalse(),
              first()
            )
          );
          expect(result).toBe(false);
        });
      });

      describe('NoteTreeNoteCollectionStore', () => {
        it('should list the notes of a subject and type, oldest first.', async () => {
          const subject = `${ownerKey}/gbe/u1`;
          const otherSubject = `${ownerKey}/gbe/u2`;
          const secondKey = await seedNote(tree, { m: subject, t: 'c', b: 'second', cat: new Date('2026-12-02T00:00:00Z') });
          const firstKey = await seedNote(tree, { m: subject, t: 'c', b: 'first', cat: new Date('2026-12-01T00:00:00Z') });
          await seedNote(tree, { m: subject, t: 'm', b: 'moderation', cat: new Date('2026-12-01T00:00:00Z') });
          await seedNote(tree, { m: otherSubject, t: 'c', b: 'other', cat: new Date('2026-12-01T00:00:00Z') });

          const store = make(NoteTreeNoteCollectionStore);
          store.setParentStore(treeStore);
          store.setConstraints(noteTreeNotesForSubjectAndTypeQuery(subject, 'c'));

          const data = await firstValueFrom(store.allDocumentData$.pipe(filter((x) => x.length > 0)));
          expect(data.map((x) => x.key)).toEqual([firstKey, secondKey]);
        });
      });

      describe('NoteTreeNoteDocumentStore', () => {
        let noteKey: string;
        let store: NoteTreeNoteDocumentStore;

        beforeEach(async () => {
          noteKey = await seedNote(tree, { m: `${ownerKey}/gbe/u1`, t: 'c', b: 'hello', cat: new Date() });
          store = make(NoteTreeNoteDocumentStore);
          store.setParentStore(treeStore);
          store.setKey(noteKey);
        });

        it('should update the note with its key injected.', async () => {
          await firstValueFrom(store.updateNoteTreeNote({ body: 'edited' }).pipe(filter(isLoadingStateFinishedLoading)));
          expect(updateNoteTreeNote).toHaveBeenCalledWith({ key: noteKey, body: 'edited' });
        });

        it('should delete the note with its key injected and clear the refs.', async () => {
          await firstValueFrom(store.deleteNoteTreeNote({}).pipe(filter(isLoadingStateFinishedLoading)));
          expect(deleteNoteTreeNote).toHaveBeenCalledWith({ key: noteKey });
          expect(await firstValueFrom(store.hasRef$)).toBe(false);
        });
      });
    });
  });
});
