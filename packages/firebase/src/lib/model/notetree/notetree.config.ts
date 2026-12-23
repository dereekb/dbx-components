import { type Maybe } from '@dereekb/util';
import { type FirestoreCollectionType, type FirestoreModelIdentity, type FirestoreModelKey, FIRESTORE_COLLECTION_NAME_SEPARATOR, firestoreModelKeyCollectionType } from '../../common';
import { type NoteTreeId, type NoteTreeNoteTypeCode, type NoteTreeSubjectKey, NOTE_TREE_ID_SEPARATOR, isNoteTreeNoteTypeCode, isValidNoteTreeOwnerKey, isValidNoteTreeSubjectKey } from './notetree.id';
import { type NoteTreePeriodConfig } from './notetree.period';

/**
 * @module notetree.config
 *
 * App registration of NoteTrees: which owner models have a tree, their period config, and the note types each tree
 * holds. Data and pure functions only, so it is safe in client bundles. The server-side hooks (`loadOwner`,
 * `loadSubject`) live in `@dereekb/firebase-server/model`.
 */

/**
 * Most note types a tree may register.
 */
export const NOTE_TREE_MAX_NOTE_TYPES = 9;

/**
 * Largest `maxBodyLength` a note type may configure.
 */
export const NOTE_TREE_NOTE_MAX_BODY_LENGTH_LIMIT = 100_000;

/**
 * How a note type stores notes on a subject.
 *
 * - `single`: one editable note per subject. A create of an existing note upserts it.
 * - `thread`: an append-only list of notes per subject.
 */
export type NoteTreeNoteMode = 'single' | 'thread';

/**
 * Who may edit or delete an existing note.
 *
 * - `none`: nobody, not even a manager.
 * - `author`: the note's author (when they can still create notes), or a manager.
 * - `any`: anyone who can create notes, or a manager.
 */
export type NoteTreeNoteChangePolicy = 'none' | 'author' | 'any';

/**
 * A change to a note.
 */
export type NoteTreeNoteChange = 'create' | 'update' | 'delete';

/**
 * Configuration of one note type in a tree.
 */
export interface NoteTreeNoteTypeConfig {
  /**
   * One-character code. Matches {@link NOTE_TREE_NOTE_TYPE_CODE_REGEX}.
   */
  readonly type: NoteTreeNoteTypeCode;
  readonly name: string;
  readonly description?: Maybe<string>;
  /**
   * Required: `single` keeps one editable note per subject, `thread` keeps an append-only list.
   */
  readonly mode: NoteTreeNoteMode;
  /**
   * Longest allowed body. Between 1 and {@link NOTE_TREE_NOTE_MAX_BODY_LENGTH_LIMIT}.
   */
  readonly maxBodyLength: number;
  /**
   * Edit policy. Defaults to `any` for single-mode types and `none` for threads.
   */
  readonly edit?: Maybe<NoteTreeNoteChangePolicy>;
  /**
   * Delete policy. Defaults to `none`.
   */
  readonly delete?: Maybe<NoteTreeNoteChangePolicy>;
  /**
   * Model types notes of this type may be attached to, matched on `collectionType`. At least one.
   */
  readonly subjectIdentities: FirestoreModelIdentity[];
}

/**
 * Configuration of the tree of one owner model type.
 */
export interface NoteTreeConfig {
  /**
   * The owner model type. Registry key: `ownerIdentity.collectionType` (e.g. `'gb'`, `'sg/sgs'`).
   */
  readonly ownerIdentity: FirestoreModelIdentity;
  readonly name: string;
  readonly period: NoteTreePeriodConfig;
  /**
   * The tree's note types. Between 1 and {@link NOTE_TREE_MAX_NOTE_TYPES}, with unique codes.
   */
  readonly types: NoteTreeNoteTypeConfig[];
  /**
   * Whether subjects may sit outside the owner. By default a subject key must start with `${ownerKey}/`.
   */
  readonly subjectsOutsideOwner?: Maybe<boolean>;
}

/**
 * Record of {@link NoteTreeConfig} keyed by the owner's collection type.
 */
export type NoteTreeConfigRecord = Record<FirestoreCollectionType, NoteTreeConfig>;

/**
 * Asserts that a {@link NoteTreeConfig} is well-formed.
 *
 * @param config - The config to check.
 * @throws {Error} On a bad or duplicate type code, more than {@link NOTE_TREE_MAX_NOTE_TYPES} types, no types, an empty
 * `subjectIdentities`, or a `maxBodyLength` out of range.
 */
export function assertNoteTreeConfig(config: NoteTreeConfig): void {
  const name = config.ownerIdentity.collectionType;
  const fail = (message: string) => {
    throw new Error(`assertNoteTreeConfig(): NoteTree config for "${name}" ${message}`);
  };

  if (config.types.length === 0) {
    fail('has no note types.');
  } else if (config.types.length > NOTE_TREE_MAX_NOTE_TYPES) {
    fail(`has ${config.types.length} note types. The limit is ${NOTE_TREE_MAX_NOTE_TYPES}.`);
  }

  const codes = new Set<NoteTreeNoteTypeCode>();

  config.types.forEach((typeConfig) => {
    if (!isNoteTreeNoteTypeCode(typeConfig.type)) {
      fail(`has an invalid note type code "${typeConfig.type}". Codes are one ASCII letter or digit.`);
    } else if (codes.has(typeConfig.type)) {
      fail(`has a duplicate note type code "${typeConfig.type}".`);
    }

    codes.add(typeConfig.type);

    if (!Number.isInteger(typeConfig.maxBodyLength) || typeConfig.maxBodyLength < 1 || typeConfig.maxBodyLength > NOTE_TREE_NOTE_MAX_BODY_LENGTH_LIMIT) {
      fail(`note type "${typeConfig.type}" has maxBodyLength ${typeConfig.maxBodyLength}. It must be an integer from 1 to ${NOTE_TREE_NOTE_MAX_BODY_LENGTH_LIMIT}.`);
    }

    if (typeConfig.subjectIdentities.length === 0) {
      fail(`note type "${typeConfig.type}" has no subjectIdentities.`);
    }
  });
}

/**
 * Validates the configs and indexes them by owner collection type.
 *
 * @param configs - The app's tree configs.
 * @returns A record keyed by the owner's collection type.
 * @throws {Error} When a config fails {@link assertNoteTreeConfig}, or two configs name the same owner type.
 *
 * @example
 * ```ts
 * const record = noteTreeConfigRecord([DEMO_GUESTBOOK_NOTE_TREE_CONFIG]);
 * ```
 */
export function noteTreeConfigRecord(configs: NoteTreeConfig[]): NoteTreeConfigRecord {
  const record: NoteTreeConfigRecord = {};

  configs.forEach((config) => {
    const key = config.ownerIdentity.collectionType;

    if (record[key] != null) {
      throw new Error(`noteTreeConfigRecord(): duplicate NoteTree owner type in record: ${key}`);
    }

    assertNoteTreeConfig(config);
    record[key] = config;
  });

  return record;
}

/**
 * Returns a note type's edit policy, resolving the default (`any` for single, `none` for thread).
 *
 * @param typeConfig - The note type config.
 * @returns The edit policy.
 */
export function noteTreeNoteTypeEditPolicy(typeConfig: Pick<NoteTreeNoteTypeConfig, 'mode' | 'edit'>): NoteTreeNoteChangePolicy {
  return typeConfig.edit ?? (typeConfig.mode === 'single' ? 'any' : 'none');
}

/**
 * Returns a note type's delete policy, resolving the default (`none`).
 *
 * @param typeConfig - The note type config.
 * @returns The delete policy.
 */
export function noteTreeNoteTypeDeletePolicy(typeConfig: Pick<NoteTreeNoteTypeConfig, 'delete'>): NoteTreeNoteChangePolicy {
  return typeConfig.delete ?? 'none';
}

/**
 * Input for {@link isNoteTreeNoteChangeAllowed}.
 */
export interface IsNoteTreeNoteChangeAllowedInput {
  readonly policy: NoteTreeNoteChangePolicy;
  /**
   * Whether the actor wrote the note.
   */
  readonly isAuthor: boolean;
  /**
   * Whether the actor holds the tree's `createNote` role.
   */
  readonly canCreateNotes: boolean;
  /**
   * Whether the actor holds the tree's `manageNotes` role.
   */
  readonly canManageNotes: boolean;
}

/**
 * Returns whether an actor may edit or delete a note under the given policy.
 *
 * - `none` → never.
 * - `author` → the author who can still create notes, or a manager.
 * - `any` → anyone who can create notes, or a manager.
 *
 * @param input - The policy and the actor's standing.
 * @returns Whether the change is allowed.
 */
export function isNoteTreeNoteChangeAllowed(input: IsNoteTreeNoteChangeAllowedInput): boolean {
  const { policy, isAuthor, canCreateNotes, canManageNotes } = input;
  let allowed: boolean;

  switch (policy) {
    case 'author':
      allowed = (isAuthor && canCreateNotes) || canManageNotes;
      break;
    case 'any':
      allowed = canCreateNotes || canManageNotes;
      break;
    default:
      allowed = false;
      break;
  }

  return allowed;
}

/**
 * Input for {@link isNoteTreeSubjectAllowedForType}.
 */
export interface IsNoteTreeSubjectAllowedForTypeInput {
  readonly config: Pick<NoteTreeConfig, 'subjectsOutsideOwner'>;
  readonly typeConfig: Pick<NoteTreeNoteTypeConfig, 'subjectIdentities'>;
  readonly ownerKey: FirestoreModelKey;
  readonly subjectKey: NoteTreeSubjectKey;
}

/**
 * Returns whether notes of a type may be attached to the subject: a valid subject key, of one of the type's subject
 * identities, under the owner unless the tree allows subjects outside it.
 *
 * @param input - The tree config, type config, owner and subject.
 * @returns Whether the subject is allowed.
 */
export function isNoteTreeSubjectAllowedForType(input: IsNoteTreeSubjectAllowedForTypeInput): boolean {
  const { config, typeConfig, ownerKey, subjectKey } = input;
  let allowed = false;

  if (isValidNoteTreeSubjectKey(subjectKey)) {
    const collectionType = firestoreModelKeyCollectionType(subjectKey);
    const isAllowedIdentity = typeConfig.subjectIdentities.some((x) => x.collectionType === collectionType);
    const isUnderOwner = config.subjectsOutsideOwner === true || subjectKey.startsWith(`${ownerKey}${FIRESTORE_COLLECTION_NAME_SEPARATOR}`);
    allowed = isAllowedIdentity && isUnderOwner;
  }

  return allowed;
}

/**
 * Runtime service for resolving the {@link NoteTreeConfig} of an owner or tree.
 *
 * Built from a {@link NoteTreeConfigRecord} via {@link appNoteTreeConfigService}.
 */
export abstract class AppNoteTreeConfigService {
  /**
   * All registered configs, keyed by owner collection type.
   */
  abstract readonly appNoteTreeConfigRecord: NoteTreeConfigRecord;

  /**
   * Returns every registered config.
   */
  abstract getAllNoteTreeConfigs(): NoteTreeConfig[];

  /**
   * Returns the config registered for the owner's model type, if any.
   *
   * @param ownerKey - The owner's model key.
   */
  abstract noteTreeConfigForOwnerKey(ownerKey: FirestoreModelKey): Maybe<NoteTreeConfig>;

  /**
   * Returns the config of the tree with the given id, if its owner type is registered.
   *
   * @param noteTreeId - The tree id.
   */
  abstract noteTreeConfigForNoteTreeId(noteTreeId: NoteTreeId): Maybe<NoteTreeConfig>;

  /**
   * Returns the config of one note type of a tree, if registered.
   *
   * @param config - The tree config.
   * @param type - The note type code.
   */
  abstract noteTreeNoteTypeConfig(config: NoteTreeConfig, type: NoteTreeNoteTypeCode): Maybe<NoteTreeNoteTypeConfig>;
}

/**
 * Reference to an {@link AppNoteTreeConfigService} instance, for dependency injection.
 */
export interface AppNoteTreeConfigServiceRef {
  readonly appNoteTreeConfigService: AppNoteTreeConfigService;
}

/**
 * Creates an {@link AppNoteTreeConfigService} from the given record.
 *
 * @param appNoteTreeConfigRecord - The app's complete NoteTree registry.
 * @returns The service.
 *
 * @example
 * ```ts
 * const service = appNoteTreeConfigService(noteTreeConfigRecord(DEMO_NOTE_TREE_CONFIGS));
 * const config = service.noteTreeConfigForOwnerKey('gb/abc');
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function appNoteTreeConfigService(appNoteTreeConfigRecord: NoteTreeConfigRecord): AppNoteTreeConfigService {
  const noteTreeConfigForOwnerKey = (ownerKey: FirestoreModelKey): Maybe<NoteTreeConfig> => {
    const collectionType = isValidNoteTreeOwnerKey(ownerKey) ? firestoreModelKeyCollectionType(ownerKey) : undefined;
    return collectionType ? appNoteTreeConfigRecord[collectionType] : undefined;
  };

  return {
    appNoteTreeConfigRecord,
    getAllNoteTreeConfigs: () => Object.values(appNoteTreeConfigRecord),
    noteTreeConfigForOwnerKey,
    noteTreeConfigForNoteTreeId: (noteTreeId: NoteTreeId) => noteTreeConfigForOwnerKey(noteTreeId.split(NOTE_TREE_ID_SEPARATOR).join(FIRESTORE_COLLECTION_NAME_SEPARATOR)),
    noteTreeNoteTypeConfig: (config: NoteTreeConfig, type: NoteTreeNoteTypeCode) => config.types.find((x) => x.type === type)
  };
}
