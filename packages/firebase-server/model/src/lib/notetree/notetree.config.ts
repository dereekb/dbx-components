import { type AppNoteTreeConfigService, type FirestoreCollectionType, type FirestoreModelIdentity, type FirestoreModelKey, type NoteTreeConfig, type NoteTreeNoteChange, type NoteTreeNoteTypeCode, type NoteTreeNoteTypeConfig, type NoteTreeSubjectKey } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';

/**
 * What a {@link NoteTreeServerConfig.loadOwner} hook returns for an existing owner.
 */
export interface NoteTreeOwnerInfo {
  /**
   * Optional ancestor key copied to the tree root and to every period and note doc as `gk`.
   *
   * Fixed when the tree is initialized and never resynced.
   */
  readonly groupKey?: Maybe<FirestoreModelKey>;
}

/**
 * What a {@link NoteTreeServerConfig.loadSubject} hook returns for an existing subject.
 */
export interface NoteTreeSubjectInfo {
  /**
   * The subject's creation date. Drives the period code, so it must never change.
   */
  readonly createdAt: Date;
  /**
   * The subject's event date, stored on the note as `d`.
   */
  readonly eventDate?: Maybe<Date>;
  /**
   * The app's write lock for this type and change. When true, the change is refused.
   */
  readonly writeLocked?: Maybe<boolean>;
}

/**
 * Input for {@link NoteTreeServerConfig.loadOwner}.
 */
export interface NoteTreeLoadOwnerInput {
  readonly ownerKey: FirestoreModelKey;
  readonly config: NoteTreeConfig;
}

/**
 * Input for {@link NoteTreeServerConfig.loadSubject}.
 */
export interface NoteTreeLoadSubjectInput {
  readonly ownerKey: FirestoreModelKey;
  readonly subjectKey: NoteTreeSubjectKey;
  readonly type: NoteTreeNoteTypeCode;
  readonly change: NoteTreeNoteChange;
  readonly config: NoteTreeConfig;
  readonly typeConfig: NoteTreeNoteTypeConfig;
}

/**
 * Server-side hooks for one registered {@link NoteTreeConfig}.
 *
 * The hooks read the app's own collections, so they live on the server and never enter the shared config bundle.
 */
export interface NoteTreeServerConfig {
  /**
   * The owner model type. Must match a registered {@link NoteTreeConfig.ownerIdentity}.
   */
  readonly ownerIdentity: FirestoreModelIdentity;
  /**
   * Called once when the tree is initialized. Returns undefined when the owner does not exist.
   */
  readonly loadOwner: (input: NoteTreeLoadOwnerInput) => Promise<Maybe<NoteTreeOwnerInfo>>;
  /**
   * Called before every callable note write. Returns undefined when the subject does not exist.
   *
   * One subject read serves the period, the event date and the write lock.
   */
  readonly loadSubject: (input: NoteTreeLoadSubjectInput) => Promise<Maybe<NoteTreeSubjectInfo>>;
}

/**
 * Server configs keyed by the owner's collection type.
 */
export type NoteTreeServerConfigRecord = Record<FirestoreCollectionType, NoteTreeServerConfig>;

/**
 * Reference to a {@link NoteTreeServerConfigRecord}.
 */
export interface NoteTreeServerConfigRecordRef {
  readonly noteTreeServerConfigRecord: NoteTreeServerConfigRecord;
}

/**
 * Input for {@link noteTreeServerConfigRecord}.
 */
export interface NoteTreeServerConfigRecordInput {
  readonly serverConfigs: NoteTreeServerConfig[];
  readonly appNoteTreeConfigService: AppNoteTreeConfigService;
}

/**
 * Builds the server config record and checks that it matches the app's registered tree configs one-to-one.
 *
 * @param input - The server configs and the app's config service.
 * @returns The record keyed by the owner's collection type.
 * @throws {Error} When a server config names an unregistered owner, two server configs name the same owner, or a registered config has no server config.
 */
export function noteTreeServerConfigRecord(input: NoteTreeServerConfigRecordInput): NoteTreeServerConfigRecord {
  const { serverConfigs, appNoteTreeConfigService } = input;
  const record: NoteTreeServerConfigRecord = {};

  for (const serverConfig of serverConfigs) {
    const { collectionType } = serverConfig.ownerIdentity;

    if (appNoteTreeConfigService.appNoteTreeConfigRecord[collectionType] == null) {
      throw new Error(`noteTreeServerConfigRecord(): the server config for "${collectionType}" names an owner with no registered NoteTreeConfig.`);
    } else if (record[collectionType] != null) {
      throw new Error(`noteTreeServerConfigRecord(): more than one server config is registered for the owner "${collectionType}".`);
    }

    record[collectionType] = serverConfig;
  }

  for (const config of appNoteTreeConfigService.getAllNoteTreeConfigs()) {
    const { collectionType } = config.ownerIdentity;

    if (record[collectionType] == null) {
      throw new Error(`noteTreeServerConfigRecord(): the NoteTreeConfig for "${collectionType}" has no server config.`);
    }
  }

  return record;
}
