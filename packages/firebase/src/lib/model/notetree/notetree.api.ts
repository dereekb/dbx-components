import { type, type Type } from 'arktype';
import { type FirestoreModelKey, type OnCallCreateModelResult, type TargetModelParams } from '../../common';
import { firestoreModelKeyType } from '../../common/model/model/model.validator';
import { targetModelParamsType } from '../../common/model/model/model.param';
import { callModelFirebaseFunctionMapFactory, type FirebaseFunctionTypeConfigMap, type ModelFirebaseCreateFunction, type ModelFirebaseCrudFunctionConfigMap, type ModelFirebaseDeleteFunction, type ModelFirebaseFunctionMap, type ModelFirebaseUpdateFunction } from '../../client';
import { type NoteTreeTypes } from './notetree';
import { type NoteTreeNoteTypeCode, type NoteTreeSubjectKey } from './notetree.id';

/**
 * @module notetree.api
 *
 * ARKTYPE PARAM TYPES plus the callable CRUD map for the NoteTree model.
 *
 * Only notes are callable (create, update, delete). The tree root and the period index are written by the server as
 * a side effect of note writes, so their CRUD entries are `null`.
 */

/**
 * Upper bound of a note body accepted by the param validators. Each note type sets its own, lower `maxBodyLength`.
 */
export const NOTE_TREE_NOTE_BODY_PARAM_MAX_LENGTH = 100_000;

// MARK: Initialize
/**
 * Parameters for initializing an owner's tree root. Server-only: called by the note callables and by app flows before
 * an outer transaction. Not part of the CRUD config.
 */
export interface InitializeNoteTreeParams {
  /**
   * Key of the owner model.
   */
  readonly owner: FirestoreModelKey;
}

export const initializeNoteTreeParamsType = /* @__PURE__ */ type({
  owner: firestoreModelKeyType
}) as Type<InitializeNoteTreeParams>;

// MARK: Create
/**
 * Parameters for creating a note. For a single-mode type, a create of an existing note upserts it.
 *
 * @dbxModelApiParams
 */
export interface CreateNoteTreeNoteParams {
  /**
   * Key of the owner model whose tree holds the note.
   */
  readonly owner: FirestoreModelKey;
  /**
   * Key of the subject the note is attached to.
   */
  readonly subject: NoteTreeSubjectKey;
  /**
   * The note type code.
   */
  readonly type: NoteTreeNoteTypeCode;
  /**
   * The note's text.
   */
  readonly body: string;
}

export const createNoteTreeNoteParamsType = /* @__PURE__ */ type({
  owner: firestoreModelKeyType,
  subject: firestoreModelKeyType,
  type: 'string == 1',
  body: `0 < string <= ${NOTE_TREE_NOTE_BODY_PARAM_MAX_LENGTH}`
}) as Type<CreateNoteTreeNoteParams>;

// MARK: Update
/**
 * Parameters for editing a note's body. `key` is the note's key.
 *
 * @dbxModelApiParams
 */
export interface UpdateNoteTreeNoteParams extends TargetModelParams {
  /**
   * The note's new text.
   */
  readonly body: string;
}

export const updateNoteTreeNoteParamsType = targetModelParamsType.merge({
  body: `0 < string <= ${NOTE_TREE_NOTE_BODY_PARAM_MAX_LENGTH}`
}) as Type<UpdateNoteTreeNoteParams>;

// MARK: Delete
/**
 * Parameters for deleting a note. `key` is the note's key.
 *
 * @dbxModelApiParams
 */
export interface DeleteNoteTreeNoteParams extends TargetModelParams {}

export const deleteNoteTreeNoteParamsType = targetModelParamsType as Type<DeleteNoteTreeNoteParams>;

// MARK: Functions
/**
 * Custom (non-CRUD) function type map for NoteTree. Empty: every callable uses the CRUD pattern.
 */
export type NoteTreeFunctionTypeMap = {};

export const noteTreeFunctionTypeConfigMap: FirebaseFunctionTypeConfigMap<NoteTreeFunctionTypeMap> = {};

/**
 * CRUD function configuration for the NoteTree models. Only notes are callable.
 */
export type NoteTreeModelCrudFunctionsConfig = {
  readonly noteTree: null;
  readonly noteTreePeriod: null;
  readonly noteTreeNote: {
    /**
     * Creates a note, or upserts the subject's single note for a single-mode type.
     */
    create: CreateNoteTreeNoteParams;
    /**
     * Edits a note's body, under the type's edit policy.
     */
    update: UpdateNoteTreeNoteParams;
    /**
     * Deletes a note, under the type's delete policy.
     */
    delete: DeleteNoteTreeNoteParams;
  };
};

export const noteTreeModelCrudFunctionsConfig: ModelFirebaseCrudFunctionConfigMap<NoteTreeModelCrudFunctionsConfig, NoteTreeTypes> = {
  noteTreeNote: ['create', 'update', 'delete']
};

/**
 * Client-side callable function map for the NoteTree models.
 */
export const noteTreeFunctionMap = callModelFirebaseFunctionMapFactory(noteTreeFunctionTypeConfigMap, noteTreeModelCrudFunctionsConfig);

/**
 * Abstract class declaring the NoteTree callables available to the client.
 */
export abstract class NoteTreeFunctions implements ModelFirebaseFunctionMap<NoteTreeFunctionTypeMap, NoteTreeModelCrudFunctionsConfig> {
  abstract noteTreeNote: {
    createNoteTreeNote: ModelFirebaseCreateFunction<CreateNoteTreeNoteParams, OnCallCreateModelResult>;
    updateNoteTreeNote: ModelFirebaseUpdateFunction<UpdateNoteTreeNoteParams>;
    deleteNoteTreeNote: ModelFirebaseDeleteFunction<DeleteNoteTreeNoteParams>;
  };
}
