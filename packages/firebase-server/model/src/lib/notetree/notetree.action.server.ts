import {
  type AppNoteTreeConfigServiceRef,
  applyNoteTreePeriodSubjectCountChange,
  type CreateNoteTreeNoteParams,
  createNoteTreeNoteParamsType,
  type DeleteNoteTreeNoteParams,
  deleteNoteTreeNoteParamsType,
  type FirebaseAuthUserId,
  type FirestoreContextReference,
  type FirestoreModelKey,
  type InitializeNoteTreeParams,
  initializeNoteTreeParamsType,
  isNoteTreeNoteChangeAllowed,
  isNoteTreeSubjectAllowedForType,
  isValidNoteTreeOwnerKey,
  NOTE_TREE_PERIOD_MAX_PACKED_LENGTH,
  type NoteTreeConfig,
  type NoteTreeDocument,
  type NoteTreeFirestoreCollections,
  type NoteTreeNote,
  type NoteTreeNoteChange,
  type NoteTreeNoteDocument,
  type NoteTreeNoteId,
  type NoteTreeNoteTypeCode,
  type NoteTreeNoteTypeConfig,
  noteTreeIdForOwner,
  noteTreeNotesForSubjectQuery,
  noteTreeNoteTypeDeletePolicy,
  noteTreeNoteTypeEditPolicy,
  type NoteTreePeriod,
  noteTreePeriodCodeFactory,
  type NoteTreePeriodSubjectCountChangeResult,
  noteTreeSingleNoteId,
  type NoteTreeSubjectKey,
  type Transaction,
  type UpdateNoteTreeNoteParams,
  updateNoteTreeNoteParamsType
} from '@dereekb/firebase';
import { type FirebaseServerActionsContext } from '@dereekb/firebase-server';
import { type TransformAndValidateFunctionResult } from '@dereekb/model';
import { batch, type Maybe } from '@dereekb/util';
import { type InjectionToken } from '@nestjs/common';
import { type NoteTreeLoadSubjectInput, type NoteTreeServerConfigRecordRef, type NoteTreeSubjectInfo } from './notetree.config';
import {
  noteTreeInvalidOwnerKeyError,
  noteTreeInvalidSubjectError,
  noteTreeNotInitializedError,
  noteTreeNotRegisteredError,
  noteTreeNoteBodyInvalidError,
  noteTreeNoteChangeNotAllowedError,
  noteTreeNoteNotFoundError,
  noteTreeNoteTypeNotRegisteredError,
  noteTreeOwnerNotFoundError,
  noteTreePeriodFullError,
  noteTreeSubjectNotFoundError,
  noteTreeSubjectWriteLockedError
} from './notetree.error';

/**
 * NestJS injection token for the {@link BaseNoteTreeServerActionsContext}.
 */
export const BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN: InjectionToken = 'BASE_NOTE_TREE_SERVER_ACTION_CONTEXT';

/**
 * NestJS injection token for the fully assembled {@link NoteTreeServerActionsContext}.
 */
export const NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN: InjectionToken = 'NOTE_TREE_SERVER_ACTION_CONTEXT';

/**
 * Maximum writes per batch when {@link NoteTreeServerActions.syncNoteTreeSubjectEventDate} rewrites a subject's notes.
 */
export const NOTE_TREE_SYNC_EVENT_DATE_BATCH_SIZE = 400;

/**
 * Minimal context providing the Firebase infrastructure and Firestore collections every NoteTree server action needs.
 */
export interface BaseNoteTreeServerActionsContext extends FirebaseServerActionsContext, NoteTreeFirestoreCollections, FirestoreContextReference {}

/**
 * Full context for the NoteTree server actions, adding the app's tree configs and their server hooks.
 */
export interface NoteTreeServerActionsContext extends BaseNoteTreeServerActionsContext, AppNoteTreeConfigServiceRef, NoteTreeServerConfigRecordRef {}

/**
 * Extra input for the note callables, supplied by the callable from the caller's tree roles rather than by the request body.
 */
export interface NoteTreeNoteActionInput {
  /**
   * The caller. Recorded as the author on create and as the last editor on update.
   */
  readonly uid: FirebaseAuthUserId;
  /**
   * Whether the caller holds the tree's `createNote` role.
   */
  readonly canCreateNotes: boolean;
  /**
   * Whether the caller holds the tree's `manageNotes` role.
   */
  readonly canManageNotes: boolean;
}

/**
 * The subject a prepared note write is attached to.
 */
export interface PrepareNoteTreeNoteWriteSubject {
  readonly key: NoteTreeSubjectKey;
  /**
   * The subject's creation date. Picks the period of a new note.
   */
  readonly createdAt: Date;
  /**
   * The subject's event date, written to the note as `d` on create and update.
   *
   * On update, undefined leaves the stored `d` unchanged and null clears it.
   */
  readonly eventDate?: Maybe<Date>;
}

/**
 * Input for {@link NoteTreeServerActions.prepareNoteTreeNoteWriteInTransaction}.
 */
export interface PrepareNoteTreeNoteWriteInTransactionInput {
  readonly transaction: Transaction;
  readonly ownerKey: FirestoreModelKey;
  readonly type: NoteTreeNoteTypeCode;
  readonly subject: PrepareNoteTreeNoteWriteSubject;
  readonly change: NoteTreeNoteChange;
  /**
   * The author of a create, or the actor of an update or delete.
   */
  readonly by: FirebaseAuthUserId;
  /**
   * The note body. Required for create and update.
   */
  readonly body?: Maybe<string>;
  /**
   * The note to update or delete in a thread-mode type. A single-mode type derives the id, and a given id must match it.
   */
  readonly noteId?: Maybe<NoteTreeNoteId>;
  /**
   * Defaults to true, for server-originated writes.
   */
  readonly canCreateNotes?: Maybe<boolean>;
  /**
   * Defaults to false.
   */
  readonly canManageNotes?: Maybe<boolean>;
}

/**
 * A note write whose reads are done, ready to apply in the caller's transaction.
 */
export interface PreparedNoteTreeNoteWrite {
  /**
   * The note's document, bound to the transaction.
   */
  readonly noteTreeNoteDocument: NoteTreeNoteDocument;
  /**
   * The resolved change. A single-mode create of an existing note resolves to `update`.
   */
  readonly change: NoteTreeNoteChange;
  /**
   * Writes the note and its period entry. Call it after every other read in the caller's transaction.
   */
  apply(): Promise<void>;
}

/**
 * Prepares a note write inside a transaction. See {@link NoteTreeServerActions.prepareNoteTreeNoteWriteInTransaction}.
 */
export type PrepareNoteTreeNoteWriteInTransactionFunction = (input: PrepareNoteTreeNoteWriteInTransactionInput) => Promise<PreparedNoteTreeNoteWrite>;

/**
 * Input for {@link NoteTreeServerActions.syncNoteTreeSubjectEventDate}.
 */
export interface SyncNoteTreeSubjectEventDateInput {
  readonly owner: FirestoreModelKey;
  readonly subject: NoteTreeSubjectKey;
  /**
   * The subject's new event date. Null or undefined clears `d`.
   */
  readonly eventDate?: Maybe<Date>;
}

/**
 * Result of {@link NoteTreeServerActions.syncNoteTreeSubjectEventDate}.
 */
export interface SyncNoteTreeSubjectEventDateResult {
  readonly notesUpdated: number;
}

/**
 * The server actions for the NoteTree models.
 *
 * Every note write goes through {@link NoteTreeServerActions.prepareNoteTreeNoteWriteInTransaction}, which writes the
 * note and its period entry in one transaction. Clients never write NoteTree docs.
 *
 * @see {@link noteTreeServerActions} for the concrete implementation factory.
 */
export abstract class NoteTreeServerActions {
  /**
   * Creates the owner's tree root when it is missing. Idempotent.
   *
   * Callables run it before their `useModel` role check, because `useModel` rejects a missing doc.
   */
  abstract initializeNoteTree(params: InitializeNoteTreeParams): Promise<TransformAndValidateFunctionResult<InitializeNoteTreeParams, () => Promise<NoteTreeDocument>>>;
  abstract createNoteTreeNote(params: CreateNoteTreeNoteParams): Promise<TransformAndValidateFunctionResult<CreateNoteTreeNoteParams, (noteTreeDocument: NoteTreeDocument, input: NoteTreeNoteActionInput) => Promise<NoteTreeNoteDocument>>>;
  abstract updateNoteTreeNote(params: UpdateNoteTreeNoteParams): Promise<TransformAndValidateFunctionResult<UpdateNoteTreeNoteParams, (noteTreeNoteDocument: NoteTreeNoteDocument, input: NoteTreeNoteActionInput) => Promise<NoteTreeNoteDocument>>>;
  abstract deleteNoteTreeNote(params: DeleteNoteTreeNoteParams): Promise<TransformAndValidateFunctionResult<DeleteNoteTreeNoteParams, (noteTreeNoteDocument: NoteTreeNoteDocument, input: NoteTreeNoteActionInput) => Promise<void>>>;
  /**
   * Reads everything a note write needs inside the caller's transaction, checks the type's policy, and returns the
   * writes to apply.
   *
   * It does not call the app's hooks or the write lock: the caller already holds the subject and is responsible for
   * authorization and the lock. It fails with NOTE_TREE_NOT_INITIALIZED when the tree root is missing.
   */
  abstract prepareNoteTreeNoteWriteInTransaction(input: PrepareNoteTreeNoteWriteInTransactionInput): Promise<PreparedNoteTreeNoteWrite>;
  /**
   * Rewrites `d` on every note of the subject. Apps call it when a subject's event date changes.
   *
   * Costs one read when the subject has no notes.
   */
  abstract syncNoteTreeSubjectEventDate(input: SyncNoteTreeSubjectEventDateInput): Promise<SyncNoteTreeSubjectEventDateResult>;
}

/**
 * Creates a concrete {@link NoteTreeServerActions} implementation from the given context.
 *
 * @param context - The fully assembled NoteTree server actions context.
 * @returns The server actions.
 */
export function noteTreeServerActions(context: NoteTreeServerActionsContext): NoteTreeServerActions {
  return {
    initializeNoteTree: initializeNoteTreeFactory(context),
    createNoteTreeNote: createNoteTreeNoteFactory(context),
    updateNoteTreeNote: updateNoteTreeNoteFactory(context),
    deleteNoteTreeNote: deleteNoteTreeNoteFactory(context),
    prepareNoteTreeNoteWriteInTransaction: prepareNoteTreeNoteWriteInTransactionFactory(context),
    syncNoteTreeSubjectEventDate: syncNoteTreeSubjectEventDateFactory(context)
  };
}

// MARK: Utility
/**
 * A tree config and one of its note type configs.
 */
interface ResolvedNoteTreeNoteTypeConfig {
  readonly config: NoteTreeConfig;
  readonly typeConfig: NoteTreeNoteTypeConfig;
}

/**
 * Resolves the registered config for an owner key.
 *
 * @param context - The context holding the app's config service.
 * @param ownerKey - The owner key.
 * @returns The owner's tree config.
 * @throws {HttpsError} NOTE_TREE_INVALID_OWNER_KEY when the key cannot become a tree id, or NOTE_TREE_NOT_REGISTERED when its type has no config.
 */
function resolveNoteTreeConfig(context: AppNoteTreeConfigServiceRef, ownerKey: FirestoreModelKey): NoteTreeConfig {
  if (!isValidNoteTreeOwnerKey(ownerKey)) {
    throw noteTreeInvalidOwnerKeyError(ownerKey);
  }

  const config = context.appNoteTreeConfigService.noteTreeConfigForOwnerKey(ownerKey);

  if (config == null) {
    throw noteTreeNotRegisteredError(ownerKey);
  }

  return config;
}

/**
 * Resolves the registered config for an owner key and one of its note types.
 *
 * @param context - The context holding the app's config service.
 * @param ownerKey - The owner key.
 * @param type - The note type code.
 * @returns The tree config and the type config.
 * @throws {HttpsError} NOTE_TREE_NOTE_TYPE_NOT_REGISTERED when the tree has no such type, plus the errors of {@link resolveNoteTreeConfig}.
 */
function resolveNoteTreeNoteTypeConfig(context: AppNoteTreeConfigServiceRef, ownerKey: FirestoreModelKey, type: NoteTreeNoteTypeCode): ResolvedNoteTreeNoteTypeConfig {
  const config = resolveNoteTreeConfig(context, ownerKey);
  const typeConfig = context.appNoteTreeConfigService.noteTreeNoteTypeConfig(config, type);

  if (typeConfig == null) {
    throw noteTreeNoteTypeNotRegisteredError(type);
  }

  return { config, typeConfig };
}

/**
 * Asserts the subject key is well formed, of an allowed model type, and under the owner unless the config opts out.
 *
 * @param input - The resolved configs, owner key and subject key.
 * @throws {HttpsError} NOTE_TREE_INVALID_SUBJECT when the subject is not allowed.
 */
function assertNoteTreeNoteSubject(input: ResolvedNoteTreeNoteTypeConfig & { readonly ownerKey: FirestoreModelKey; readonly subjectKey: NoteTreeSubjectKey }): void {
  if (!isNoteTreeSubjectAllowedForType(input)) {
    throw noteTreeInvalidSubjectError(input.subjectKey);
  }
}

/**
 * Asserts the body trims to non-empty and fits the type's maximum length.
 *
 * @param body - The note body.
 * @param typeConfig - The note type config.
 * @throws {HttpsError} NOTE_TREE_NOTE_BODY_INVALID when the body is missing, blank, or too long.
 */
function assertNoteTreeNoteBody(body: Maybe<string>, typeConfig: Pick<NoteTreeNoteTypeConfig, 'maxBodyLength'>): asserts body is string {
  if (body == null || body.trim().length === 0 || body.length > typeConfig.maxBodyLength) {
    throw noteTreeNoteBodyInvalidError(typeConfig.maxBodyLength);
  }
}

/**
 * Calls the app's `loadSubject` hook and applies its answer.
 *
 * @param context - The context holding the server config record.
 * @param input - The hook input.
 * @returns The subject info.
 * @throws {HttpsError} NOTE_TREE_SUBJECT_NOT_FOUND when the hook finds no subject, or NOTE_TREE_SUBJECT_WRITE_LOCKED when the subject is locked.
 */
async function loadNoteTreeSubjectForChange(context: NoteTreeServerConfigRecordRef, input: NoteTreeLoadSubjectInput): Promise<NoteTreeSubjectInfo> {
  const serverConfig = context.noteTreeServerConfigRecord[input.config.ownerIdentity.collectionType];
  const subject = await serverConfig.loadSubject(input);

  if (subject == null) {
    throw noteTreeSubjectNotFoundError(input.subjectKey);
  } else if (subject.writeLocked) {
    throw noteTreeSubjectWriteLockedError(input.subjectKey, input.type);
  }

  return subject;
}

// MARK: Actions
/**
 * Factory for the `initializeNoteTree` action.
 *
 * Returns the existing root without calling the owner hook. Otherwise it loads the owner, then creates the root in a
 * transaction only if it is still missing, so two concurrent callers create one root.
 *
 * @param context - The NoteTree server actions context.
 * @returns An async transform-and-validate function that gets or creates the owner's tree root.
 */
export function initializeNoteTreeFactory(context: NoteTreeServerActionsContext) {
  const { firestoreContext, noteTreeCollection, noteTreeServerConfigRecord, firebaseServerActionTransformFunctionFactory } = context;

  return firebaseServerActionTransformFunctionFactory(initializeNoteTreeParamsType, async (params) => {
    const { owner: ownerKey } = params;
    const config = resolveNoteTreeConfig(context, ownerKey);
    const noteTreeId = noteTreeIdForOwner(ownerKey);

    return async () => {
      const exists = await noteTreeCollection.documentAccessor().loadDocumentForId(noteTreeId).exists();

      if (!exists) {
        const owner = await noteTreeServerConfigRecord[config.ownerIdentity.collectionType].loadOwner({ ownerKey, config });

        if (owner == null) {
          throw noteTreeOwnerNotFoundError(ownerKey);
        }

        await firestoreContext.runTransaction(async (transaction) => {
          const noteTreeDocumentInTransaction = noteTreeCollection.documentAccessorForTransaction(transaction).loadDocumentForId(noteTreeId);
          const existing = await noteTreeDocumentInTransaction.snapshotData();

          if (existing == null) {
            await noteTreeDocumentInTransaction.create({ o: ownerKey, gk: owner.groupKey, cat: new Date() });
          }
        });
      }

      // a fresh document, so no cached "missing" snapshot from the exists() check leaks to the caller
      return noteTreeCollection.documentAccessor().loadDocumentForId(noteTreeId);
    };
  });
}

/**
 * Factory for {@link NoteTreeServerActions.prepareNoteTreeNoteWriteInTransaction}.
 *
 * Reads, in order: the tree root, the note (except for a thread create), and the period doc when the note count changes.
 * All writes happen in `apply()`.
 *
 * @param context - The NoteTree server actions context.
 * @returns The prepare function.
 */
export function prepareNoteTreeNoteWriteInTransactionFactory(context: NoteTreeServerActionsContext): PrepareNoteTreeNoteWriteInTransactionFunction {
  const { noteTreeCollection, noteTreePeriodCollectionFactory, noteTreeNoteCollectionFactory } = context;

  return async (input: PrepareNoteTreeNoteWriteInTransactionInput) => {
    const { transaction, ownerKey, type, subject, by, body, noteId } = input;
    const canCreateNotes = input.canCreateNotes ?? true;
    const canManageNotes = input.canManageNotes ?? false;
    const { config, typeConfig } = resolveNoteTreeNoteTypeConfig(context, ownerKey, type);

    assertNoteTreeNoteSubject({ config, typeConfig, ownerKey, subjectKey: subject.key });

    if (input.change !== 'delete') {
      assertNoteTreeNoteBody(body, typeConfig);
    }

    // MARK: Read the root
    const noteTreeDocument = noteTreeCollection.documentAccessorForTransaction(transaction).loadDocumentForId(noteTreeIdForOwner(ownerKey));
    const noteTree = await noteTreeDocument.snapshotData();

    if (noteTree == null) {
      throw noteTreeNotInitializedError(ownerKey);
    }

    // MARK: Read the note
    const noteAccessor = noteTreeNoteCollectionFactory(noteTreeDocument).documentAccessorForTransaction(transaction);
    let noteTreeNoteDocument: NoteTreeNoteDocument;
    let existing: Maybe<NoteTreeNote>;

    if (typeConfig.mode === 'single') {
      const singleNoteId = noteTreeSingleNoteId(type, subject.key);

      if (noteId != null && noteId !== singleNoteId) {
        throw noteTreeNoteNotFoundError();
      }

      noteTreeNoteDocument = noteAccessor.loadDocumentForId(singleNoteId);
      existing = await noteTreeNoteDocument.snapshotData();
    } else if (input.change === 'create') {
      noteTreeNoteDocument = noteAccessor.newDocument();
    } else {
      if (noteId == null) {
        throw noteTreeNoteNotFoundError();
      }

      noteTreeNoteDocument = noteAccessor.loadDocumentForId(noteId);
      existing = await noteTreeNoteDocument.snapshotData();
    }

    if (existing != null && (existing.m !== subject.key || existing.t !== type)) {
      throw noteTreeNoteNotFoundError();
    }

    // MARK: Policy
    let change: NoteTreeNoteChange = input.change;

    if (change === 'create' && existing != null) {
      change = 'update'; // single-mode upsert
    } else if (change !== 'create' && existing == null) {
      throw noteTreeNoteNotFoundError();
    }

    let allowed: boolean;

    if (change === 'create') {
      allowed = canCreateNotes;
    } else {
      const policy = change === 'update' ? noteTreeNoteTypeEditPolicy(typeConfig) : noteTreeNoteTypeDeletePolicy(typeConfig);
      allowed = isNoteTreeNoteChangeAllowed({ policy, isAuthor: existing?.cby === by, canCreateNotes, canManageNotes });
    }

    if (!allowed) {
      throw noteTreeNoteChangeNotAllowedError(change);
    }

    // MARK: Read the period
    const periodCode = existing?.p ?? noteTreePeriodCodeFactory(config.period)(subject.createdAt);
    const periodDocument = noteTreePeriodCollectionFactory(noteTreeDocument).documentAccessorForTransaction(transaction).loadDocumentForId(periodCode);
    let countChange = 0;

    if (change === 'create') {
      countChange = 1;
    } else if (change === 'delete') {
      countChange = -1;
    }

    let period: Maybe<NoteTreePeriod>;
    let periodChange: Maybe<NoteTreePeriodSubjectCountChangeResult>;

    if (countChange !== 0) {
      period = await periodDocument.snapshotData();
      periodChange = applyNoteTreePeriodSubjectCountChange({ period, type, subjectKey: subject.key, change: countChange });

      if (periodChange.packedLength > NOTE_TREE_PERIOD_MAX_PACKED_LENGTH) {
        throw noteTreePeriodFullError(periodCode);
      }
    }

    // MARK: Writes
    const apply = async () => {
      const now = new Date();

      switch (change) {
        case 'create':
          await noteTreeNoteDocument.create({ m: subject.key, t: type, p: periodCode, o: noteTree.o, gk: noteTree.gk, b: body as string, d: subject.eventDate, cat: now, cby: by, uat: now, uby: by });
          break;
        case 'update':
          await noteTreeNoteDocument.update({ b: body as string, d: subject.eventDate, uat: now, uby: by });
          break;
        case 'delete':
          await noteTreeNoteDocument.accessor.delete();
          break;
      }

      if (periodChange != null) {
        if (period == null) {
          await periodDocument.create({ o: noteTree.o, gk: noteTree.gk, p: periodCode, k: periodChange.k, g: periodChange.g });
        } else {
          await periodDocument.update({ k: periodChange.k, g: periodChange.g });
        }
      }
    };

    return { noteTreeNoteDocument, change, apply };
  };
}

/**
 * Factory for the `createNoteTreeNote` action.
 *
 * Checks the type, subject and body before any read, then calls the app's `loadSubject` hook with the write lock,
 * then prepares and applies the write in one transaction. A single-mode type upserts.
 *
 * @param context - The NoteTree server actions context.
 * @returns An async transform-and-validate function that creates a note in the given tree.
 */
export function createNoteTreeNoteFactory(context: NoteTreeServerActionsContext) {
  const { firestoreContext, noteTreeNoteCollectionFactory, firebaseServerActionTransformFunctionFactory } = context;
  const prepareNoteTreeNoteWriteInTransaction = prepareNoteTreeNoteWriteInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(createNoteTreeNoteParamsType, async (params) => {
    const { owner: ownerKey, subject: subjectKey, type, body } = params;
    const { config, typeConfig } = resolveNoteTreeNoteTypeConfig(context, ownerKey, type);

    assertNoteTreeNoteSubject({ config, typeConfig, ownerKey, subjectKey });
    assertNoteTreeNoteBody(body, typeConfig);

    const noteTreeId = noteTreeIdForOwner(ownerKey);

    return async (noteTreeDocument: NoteTreeDocument, input: NoteTreeNoteActionInput) => {
      if (noteTreeDocument.id !== noteTreeId) {
        // the callable authorized a different tree than the one the params name
        throw noteTreeInvalidOwnerKeyError(ownerKey);
      }

      const subject = await loadNoteTreeSubjectForChange(context, { ownerKey, subjectKey, type, change: 'create', config, typeConfig });

      const noteId = await firestoreContext.runTransaction(async (transaction) => {
        const prepared = await prepareNoteTreeNoteWriteInTransaction({
          transaction,
          ownerKey,
          type,
          subject: { key: subjectKey, createdAt: subject.createdAt, eventDate: subject.eventDate ?? null },
          change: 'create',
          by: input.uid,
          body,
          canCreateNotes: input.canCreateNotes,
          canManageNotes: input.canManageNotes
        });

        await prepared.apply();
        return prepared.noteTreeNoteDocument.id;
      });

      return noteTreeNoteCollectionFactory(noteTreeDocument).documentAccessor().loadDocumentForId(noteId);
    };
  });
}

/**
 * Input for {@link changeExistingNoteTreeNote}.
 */
interface ChangeExistingNoteTreeNoteInput {
  readonly noteTreeNoteDocument: NoteTreeNoteDocument;
  readonly input: NoteTreeNoteActionInput;
  readonly change: Exclude<NoteTreeNoteChange, 'create'>;
  readonly body?: Maybe<string>;
}

/**
 * Updates or deletes an existing note: reads it for its subject and type, calls the app's `loadSubject` hook with the
 * write lock, then prepares and applies the change in one transaction.
 *
 * @param context - The NoteTree server actions context.
 * @param prepareNoteTreeNoteWriteInTransaction - The shared prepare function.
 * @param changeInput - The note, the caller and the change.
 */
async function changeExistingNoteTreeNote(context: NoteTreeServerActionsContext, prepareNoteTreeNoteWriteInTransaction: PrepareNoteTreeNoteWriteInTransactionFunction, changeInput: ChangeExistingNoteTreeNoteInput): Promise<void> {
  const { noteTreeNoteDocument, input, change, body } = changeInput;
  const note = await noteTreeNoteDocument.snapshotData();

  if (note == null) {
    throw noteTreeNoteNotFoundError();
  }

  const ownerKey = noteTreeNoteDocument.ownerKey;
  const { config, typeConfig } = resolveNoteTreeNoteTypeConfig(context, ownerKey, note.t);

  if (change === 'update') {
    assertNoteTreeNoteBody(body, typeConfig);
  }

  const subject = await loadNoteTreeSubjectForChange(context, { ownerKey, subjectKey: note.m, type: note.t, change, config, typeConfig });

  await context.firestoreContext.runTransaction(async (transaction) => {
    const prepared = await prepareNoteTreeNoteWriteInTransaction({
      transaction,
      ownerKey,
      type: note.t,
      subject: { key: note.m, createdAt: subject.createdAt, eventDate: subject.eventDate ?? null },
      change,
      by: input.uid,
      body,
      noteId: noteTreeNoteDocument.id,
      canCreateNotes: input.canCreateNotes,
      canManageNotes: input.canManageNotes
    });

    await prepared.apply();
  });
}

/**
 * Factory for the `updateNoteTreeNote` action. Edits follow the type's edit policy.
 *
 * @param context - The NoteTree server actions context.
 * @returns An async transform-and-validate function that edits a note's body.
 */
export function updateNoteTreeNoteFactory(context: NoteTreeServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory } = context;
  const prepareNoteTreeNoteWriteInTransaction = prepareNoteTreeNoteWriteInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(updateNoteTreeNoteParamsType, async (params) => {
    const { body } = params;

    return async (noteTreeNoteDocument: NoteTreeNoteDocument, input: NoteTreeNoteActionInput) => {
      await changeExistingNoteTreeNote(context, prepareNoteTreeNoteWriteInTransaction, { noteTreeNoteDocument, input, change: 'update', body });
      return noteTreeNoteDocument;
    };
  });
}

/**
 * Factory for the `deleteNoteTreeNote` action. Deletes follow the type's delete policy.
 *
 * @param context - The NoteTree server actions context.
 * @returns An async transform-and-validate function that deletes a note and decrements its period entry.
 */
export function deleteNoteTreeNoteFactory(context: NoteTreeServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory } = context;
  const prepareNoteTreeNoteWriteInTransaction = prepareNoteTreeNoteWriteInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(deleteNoteTreeNoteParamsType, async () => {
    return async (noteTreeNoteDocument: NoteTreeNoteDocument, input: NoteTreeNoteActionInput) => {
      await changeExistingNoteTreeNote(context, prepareNoteTreeNoteWriteInTransaction, { noteTreeNoteDocument, input, change: 'delete' });
    };
  });
}

/**
 * Factory for {@link NoteTreeServerActions.syncNoteTreeSubjectEventDate}.
 *
 * @param context - The NoteTree server actions context.
 * @returns The sync function.
 */
export function syncNoteTreeSubjectEventDateFactory(context: NoteTreeServerActionsContext) {
  const { firestoreContext, noteTreeCollection, noteTreeNoteCollectionFactory } = context;

  return async (input: SyncNoteTreeSubjectEventDateInput): Promise<SyncNoteTreeSubjectEventDateResult> => {
    const { owner: ownerKey, subject: subjectKey } = input;
    resolveNoteTreeConfig(context, ownerKey);

    const noteTreeDocument = noteTreeCollection.documentAccessor().loadDocumentForId(noteTreeIdForOwner(ownerKey));
    const noteCollection = noteTreeNoteCollectionFactory(noteTreeDocument);
    const noteDocuments = await noteCollection.queryDocument(noteTreeNotesForSubjectQuery(subjectKey)).getDocs();
    const d = input.eventDate ?? null; // null clears the field; undefined would be dropped from the update

    for (const noteDocumentsBatch of batch(noteDocuments, NOTE_TREE_SYNC_EVENT_DATE_BATCH_SIZE)) {
      const writeBatch = firestoreContext.batch();
      const writeBatchAccessor = noteCollection.documentAccessorForTransaction(writeBatch);
      await Promise.all(noteDocumentsBatch.map((x) => writeBatchAccessor.loadDocumentFrom(x).update({ d })));
      await writeBatch.commit();
    }

    return { notesUpdated: noteDocuments.length };
  };
}
