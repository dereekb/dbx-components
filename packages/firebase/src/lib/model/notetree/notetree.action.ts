import { type AsyncFirebaseFunctionCreateAction, type AsyncFirebaseFunctionDeleteAction, type AsyncFirebaseFunctionUpdateAction, type FirebaseFunctionCreateAction, type FirebaseFunctionDeleteAction, type FirebaseFunctionUpdateAction } from '../../common';
import { type NoteTreeNoteDocument } from './notetree';

/**
 * @module notetree.action
 *
 * Type aliases for NoteTreeNote server action functions, following the same pattern as the FormSpace and Calendar
 * actions. See `@dereekb/firebase-server/model` for the implementations.
 *
 * @template P - the parameter type for the action
 */

/**
 * Synchronous create action targeting a {@link NoteTreeNoteDocument}.
 */
export type NoteTreeNoteCreateAction<P extends object> = FirebaseFunctionCreateAction<P, NoteTreeNoteDocument>;

/**
 * Async create action targeting a {@link NoteTreeNoteDocument}.
 */
export type AsyncNoteTreeNoteCreateAction<P extends object> = AsyncFirebaseFunctionCreateAction<P, NoteTreeNoteDocument>;

/**
 * Synchronous update action targeting a {@link NoteTreeNoteDocument}.
 */
export type NoteTreeNoteUpdateAction<P extends object> = FirebaseFunctionUpdateAction<P, NoteTreeNoteDocument>;

/**
 * Async update action targeting a {@link NoteTreeNoteDocument}.
 */
export type AsyncNoteTreeNoteUpdateAction<P extends object> = AsyncFirebaseFunctionUpdateAction<P, NoteTreeNoteDocument>;

/**
 * Synchronous delete action targeting a {@link NoteTreeNoteDocument}.
 */
export type NoteTreeNoteDeleteAction<P extends object> = FirebaseFunctionDeleteAction<P, NoteTreeNoteDocument>;

/**
 * Async delete action targeting a {@link NoteTreeNoteDocument}.
 */
export type AsyncNoteTreeNoteDeleteAction<P extends object> = AsyncFirebaseFunctionDeleteAction<P, NoteTreeNoteDocument>;
