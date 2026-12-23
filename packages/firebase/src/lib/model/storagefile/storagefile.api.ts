import { type, type Type } from 'arktype';
import { type TargetModelParams, type OnCallCreateModelResult, type FirestoreModelKey } from '../../common';
import { firestoreModelKeyType, firestoreModelIdType } from '../../common/model/model/model.validator';
import { targetModelParamsType } from '../../common/model/model/model.param';
import { callModelFirebaseFunctionMapFactory, type ModelFirebaseCrudFunction, type FirebaseFunctionTypeConfigMap, type ModelFirebaseCrudFunctionConfigMap, type ModelFirebaseFunctionMap, type ModelFirebaseCreateFunction } from '../../client';
import { type StorageFileSignedDownloadUrl, type StorageFileTypes } from './storagefile';
import { type StorageFileUploadScope } from './storagefile.upload';
import { type StorageFileKey, type StorageFileId, type StorageFilePurpose } from './storagefile.id';
import { type StorageBucketId, type StorageMetadata, type StoragePath, type StorageSlashPath } from '../../common/storage';
import { type ContentDispositionString, type ContentTypeMimeType, type Maybe, type Milliseconds, type SlashPath, type SlashPathFile, type UnixDateTimeMillisecondsNumber, type UnixDateTimeSecondsNumber } from '@dereekb/util';
import { type SendNotificationResult } from '../notification/notification.api';
import { clearable, ARKTYPE_DATE_DTO_TYPE } from '@dereekb/model';

export const DOWNLOAD_MULTIPLE_STORAGE_FILES_MIN_FILES = 1;
export const DOWNLOAD_MULTIPLE_STORAGE_FILES_MAX_FILES = 50;

/**
 * Parameters for directly creating a new StorageFile document (no upload initialization).
 *
 * Typically used server-side or for testing. Validated with {@link createStorageFileParamsType}.
 *
 * @dbxModelApiParams
 */
export interface CreateStorageFileParams {}

export const createStorageFileParamsType = /* @__PURE__ */ type({}) as Type<CreateStorageFileParams>;

/**
 * Parameters for batch-initializing all files found in the uploads folder.
 *
 * Scans the uploads folder (or a custom path) and runs the upload determination/initialization
 * pipeline for each file found. Validated with {@link initializeAllStorageFilesFromUploadsParamsType}.
 *
 * @dbxModelApiParams
 */
export interface InitializeAllStorageFilesFromUploadsParams {
  readonly maxFilesToInitialize?: Maybe<number>;
  readonly folderPath?: Maybe<StorageSlashPath>;
  readonly overrideUploadsFolderPath?: Maybe<StorageSlashPath>;
  /**
   * Whether to expedite processing of each initialized file that ends up queued for it.
   *
   * The same option {@link InitializeStorageFileFromUploadParams} already offers for a single file. Without
   * it a file initialized by this sweep waits for the next `processAllQueuedStorageFiles` pass, which is a
   * whole scheduling tick of latency for a purpose whose processing the uploader is waiting on.
   */
  readonly expediteProcessing?: Maybe<boolean>;
}

export const initializeAllStorageFilesFromUploadsParamsType = /* @__PURE__ */ type({
  'maxFilesToInitialize?': clearable('number'),
  'folderPath?': clearable('string'),
  'overrideUploadsFolderPath?': clearable('string'),
  'expediteProcessing?': clearable('boolean')
}) as Type<InitializeAllStorageFilesFromUploadsParams>;

/**
 * Result of batch upload initialization, reporting visit and success/failure counts.
 */
export interface InitializeAllStorageFilesFromUploadsResult extends OnCallCreateModelResult {
  readonly filesVisited: number;
  readonly initializationsSuccessCount: number;
  readonly initializationsFailureCount: number;
}

/**
 * Parameters for initializing a single StorageFile from an uploaded file at a specific storage path.
 *
 * The file is run through the upload type determination pipeline and, if matched,
 * creates a corresponding StorageFile document. Validated with {@link initializeStorageFileFromUploadParamsType}.
 *
 * @dbxModelApiParams
 */
export interface InitializeStorageFileFromUploadParams extends Pick<StoragePath, 'pathString'> {
  readonly bucketId?: Maybe<StorageBucketId>;
  readonly pathString: StorageSlashPath;
  readonly expediteProcessing?: Maybe<boolean>;
}

export const initializeStorageFileFromUploadParamsType = /* @__PURE__ */ type({
  'bucketId?': clearable('string'),
  pathString: 'string > 0',
  'expediteProcessing?': clearable('boolean')
}) as Type<InitializeStorageFileFromUploadParams>;

/**
 * Parameters for triggering processing of a specific StorageFile.
 *
 * Which flag is required depends on the file's current processing state. A `FAILED` file
 * restarts with no flag, while a `SUCCESS` file needs `processAgainIfSuccessful` (or
 * `forceRestartProcessing`) — note that a file whose processor ran to completion is `SUCCESS`
 * even when the outcome was a rejection, so re-validating a rejected file normally needs one of
 * those flags. `ARCHIVED` and `DO_NOT_PROCESS` files cannot be processed at all.
 *
 * Validated with {@link processStorageFileParamsType}.
 *
 * @dbxModelApiParams
 */
export interface ProcessStorageFileParams extends TargetModelParams {
  /**
   * Runs the first step of the processing task inline instead of waiting for the scheduled task runner.
   */
  readonly runImmediately?: Maybe<boolean>;
  /**
   * Checks an in-flight `PROCESSING` task immediately, instead of waiting for it to age past the
   * stuck-check throttle.
   */
  readonly checkRetryProcessing?: Maybe<boolean>;
  /**
   * Abandons the file's existing processing task and begins a new one, clearing the completed
   * checkpoints so the flow runs again from the start. For a `PROCESSING` file this is only applied
   * once the retry check runs, so pair it with `checkRetryProcessing` to force a restart while the
   * existing task is still within the stuck-check throttle.
   */
  readonly forceRestartProcessing?: Maybe<boolean>;
  /**
   * Allows processing a file that has already finished processing and is in the `SUCCESS` state.
   */
  readonly processAgainIfSuccessful?: Maybe<boolean>;
}

export const processStorageFileParamsType = targetModelParamsType.merge({
  'runImmediately?': clearable('boolean'),
  'checkRetryProcessing?': clearable('boolean'),
  'forceRestartProcessing?': clearable('boolean'),
  'processAgainIfSuccessful?': clearable('boolean')
}) as Type<ProcessStorageFileParams>;

export interface ProcessStorageFileResult {
  readonly runImmediately: boolean;
  readonly expediteResult: Maybe<SendNotificationResult>;
}

/**
 * Processes all StorageFiles that are queued for processing.
 */
export interface ProcessAllQueuedStorageFilesParams {}

export const processAllQueuedStorageFilesParamsType = /* @__PURE__ */ type({}) as Type<ProcessAllQueuedStorageFilesParams>;

export interface ProcessAllQueuedStorageFilesResult {
  readonly storageFilesVisited: number;
  readonly storageFilesProcessStarted: number;
  readonly storageFilesFailedStarting: number;
}

/**
 * Parameters for updating a StorageFile.
 *
 * @dbxModelApiParams
 */
export interface UpdateStorageFileParams extends TargetModelParams {
  readonly sdat?: Maybe<Date>;
}

export const updateStorageFileParamsType = targetModelParamsType.merge({
  'sdat?': clearable(ARKTYPE_DATE_DTO_TYPE)
}) as Type<UpdateStorageFileParams>;

/**
 * Parameters for deleting a StorageFile.
 *
 * @dbxModelApiParams
 */
export interface DeleteStorageFileParams extends TargetModelParams {
  readonly force?: Maybe<boolean>;
}

export const deleteStorageFileParamsType = targetModelParamsType.merge({
  'force?': clearable('boolean')
}) as Type<DeleteStorageFileParams>;

/**
 * Processes all StorageFiles that are queued for processing.
 */
export interface DeleteAllQueuedStorageFilesParams {}

export const deleteAllQueuedStorageFilesParamsType = /* @__PURE__ */ type({}) as Type<DeleteAllQueuedStorageFilesParams>;

export interface DeleteAllQueuedStorageFilesResult {
  readonly storageFilesVisited: number;
  readonly storageFilesDeleted: number;
  readonly storageFilesFailedDeleting: number;
}

/**
 * Shared download options for StorageFile downloads.
 *
 * Supports custom expiration, content disposition, and content type overrides.
 * Admin downloads (`asAdmin`) allow longer expiration times.
 */
export interface DownloadStorageFileOptions {
  readonly expiresAt?: Maybe<Date>;
  readonly expiresIn?: Maybe<Milliseconds>;
  readonly responseDisposition?: Maybe<ContentDispositionString>;
  readonly responseContentType?: Maybe<ContentTypeMimeType>;
  readonly asAdmin?: Maybe<boolean>;
}

/**
 * Parameters for generating a signed download URL for a single StorageFile.
 *
 * Extends {@link DownloadStorageFileOptions} with target model key.
 * Validated with {@link downloadStorageFileParamsType}.
 *
 * @dbxModelApiParams
 */
export interface DownloadStorageFileParams extends TargetModelParams, DownloadStorageFileOptions {}

export const downloadStorageFileParamsType = targetModelParamsType.merge({
  'expiresAt?': clearable(ARKTYPE_DATE_DTO_TYPE),
  'expiresIn?': clearable('number >= 0'),
  'responseDisposition?': clearable('string'),
  'responseContentType?': clearable('string'),
  'asAdmin?': clearable('boolean')
}) as Type<DownloadStorageFileParams>;

/**
 * Result of downloading a StorageFile.
 */
export interface DownloadStorageFileResult {
  readonly url: StorageFileSignedDownloadUrl;
  readonly fileName?: Maybe<string>;
  readonly mimeType?: Maybe<ContentTypeMimeType>;
  readonly expiresAt?: Maybe<UnixDateTimeSecondsNumber>;
}

// MARK: Download Multiple
/**
 * Per-file download options, excluding `asAdmin` which is controlled at the batch level.
 *
 * Each per-file option overrides the corresponding default from the parent {@link DownloadMultipleStorageFilesParams}.
 */
export interface DownloadMultipleStorageFilesFileParams extends TargetModelParams, Omit<DownloadStorageFileOptions, 'asAdmin'> {}

export const downloadMultipleStorageFilesFileParamsType = targetModelParamsType.merge({
  'expiresAt?': clearable(ARKTYPE_DATE_DTO_TYPE),
  'expiresIn?': clearable('number >= 0'),
  'responseDisposition?': clearable('string'),
  'responseContentType?': clearable('string')
}) as Type<DownloadMultipleStorageFilesFileParams>;

/**
 * Success item in a batch download result.
 *
 * Extends the single-file {@link DownloadStorageFileResult} with the document key for correlation.
 */
export interface DownloadMultipleStorageFileSuccessItem extends DownloadStorageFileResult {
  readonly key: StorageFileKey;
}

/**
 * Error item in a batch download result.
 *
 * Includes the document key and a human-readable error message.
 */
export interface DownloadMultipleStorageFileErrorItem {
  readonly key: StorageFileKey;
  readonly error: string;
}

/**
 * Parameters for batch-downloading multiple StorageFiles.
 *
 * Top-level {@link DownloadStorageFileOptions} serve as defaults for all files.
 * Each item in `files` can override per-file options (except `asAdmin`, which is root-level only).
 * Validated with {@link downloadMultipleStorageFilesParamsType}.
 *
 * @example
 * ```ts
 * const params: DownloadMultipleStorageFilesParams = {
 *   expiresIn: 1800000,
 *   files: [
 *     { key: 'storageFile/abc' },
 *     { key: 'storageFile/def', expiresIn: 60000 }
 *   ]
 * };
 * ```
 *
 * @dbxModelApiParams
 */
export interface DownloadMultipleStorageFilesParams extends DownloadStorageFileOptions {
  readonly files: DownloadMultipleStorageFilesFileParams[];
  /**
   * When true, throws on the first download failure instead of collecting it in the errors array.
   */
  readonly throwOnFirstError?: Maybe<boolean>;
}

export const downloadMultipleStorageFilesParamsType = /* @__PURE__ */ type({
  files: downloadMultipleStorageFilesFileParamsType.array().atLeastLength(DOWNLOAD_MULTIPLE_STORAGE_FILES_MIN_FILES).atMostLength(DOWNLOAD_MULTIPLE_STORAGE_FILES_MAX_FILES),
  'expiresAt?': clearable(ARKTYPE_DATE_DTO_TYPE),
  'expiresIn?': clearable('number >= 0'),
  'responseDisposition?': clearable('string'),
  'responseContentType?': clearable('string'),
  'asAdmin?': clearable('boolean'),
  'throwOnFirstError?': clearable('boolean')
}) as Type<DownloadMultipleStorageFilesParams>;

/**
 * Result of a batch StorageFile download.
 *
 * Contains separate arrays for successful downloads and failures.
 * Individual download errors do not fail the entire batch.
 */
export interface DownloadMultipleStorageFilesResult {
  readonly success: DownloadMultipleStorageFileSuccessItem[];
  readonly errors: DownloadMultipleStorageFileErrorItem[];
}

// MARK: Read Metadata
/**
 * Parameters for reading the underlying Cloud Storage object metadata of a single StorageFile.
 *
 * Unlike {@link DownloadStorageFileParams}, no signed URL is minted — only the object's
 * {@link StorageMetadata} (size, md5Hash, generation, content headers, custom metadata, etc.) is returned.
 * `asAdmin` only selects the read role used for permission gating. Validated with {@link readStorageFileMetadataParamsType}.
 *
 * @dbxModelApiParams
 */
export interface ReadStorageFileMetadataParams extends TargetModelParams {
  readonly asAdmin?: Maybe<boolean>;
}

export const readStorageFileMetadataParamsType = targetModelParamsType.merge({
  'asAdmin?': clearable('boolean')
}) as Type<ReadStorageFileMetadataParams>;

/**
 * Result of reading a StorageFile's underlying Cloud Storage object metadata.
 *
 * When the underlying object does not exist, `exists` is false and `metadata` is omitted
 * instead of the call throwing — useful for polling whether an upload has landed.
 */
export interface ReadStorageFileMetadataResult {
  readonly exists: boolean;
  readonly metadata?: Maybe<StorageMetadata>;
}

// MARK: Read Metadata Multiple
/**
 * Per-file parameters for a batch metadata read. Carries only the target model key.
 */
export interface ReadMultipleStorageFilesMetadataFileParams extends TargetModelParams {}

export const readMultipleStorageFilesMetadataFileParamsType = targetModelParamsType.merge({}) as Type<ReadMultipleStorageFilesMetadataFileParams>;

/**
 * Success item in a batch metadata read result.
 *
 * Extends the single-file {@link ReadStorageFileMetadataResult} with the document key for correlation.
 */
export interface ReadMultipleStorageFileMetadataSuccessItem extends ReadStorageFileMetadataResult {
  readonly key: StorageFileKey;
}

/**
 * Error item in a batch metadata read result.
 *
 * Includes the document key and a human-readable error message.
 */
export interface ReadMultipleStorageFileMetadataErrorItem {
  readonly key: StorageFileKey;
  readonly error: string;
}

/**
 * Parameters for batch-reading the Cloud Storage metadata of multiple StorageFiles.
 *
 * `asAdmin` selects the read role for the whole batch. Validated with {@link readMultipleStorageFilesMetadataParamsType}.
 *
 * @dbxModelApiParams
 */
export interface ReadMultipleStorageFilesMetadataParams {
  readonly files: ReadMultipleStorageFilesMetadataFileParams[];
  readonly asAdmin?: Maybe<boolean>;
  /**
   * When true, throws on the first failure instead of collecting it in the errors array.
   */
  readonly throwOnFirstError?: Maybe<boolean>;
}

export const readMultipleStorageFilesMetadataParamsType = /* @__PURE__ */ type({
  files: readMultipleStorageFilesMetadataFileParamsType.array().atLeastLength(DOWNLOAD_MULTIPLE_STORAGE_FILES_MIN_FILES).atMostLength(DOWNLOAD_MULTIPLE_STORAGE_FILES_MAX_FILES),
  'asAdmin?': clearable('boolean'),
  'throwOnFirstError?': clearable('boolean')
}) as Type<ReadMultipleStorageFilesMetadataParams>;

/**
 * Result of a batch StorageFile metadata read.
 *
 * Contains separate arrays for successful reads and failures.
 * Individual read errors do not fail the entire batch.
 */
export interface ReadMultipleStorageFilesMetadataResult {
  readonly success: ReadMultipleStorageFileMetadataSuccessItem[];
  readonly errors: ReadMultipleStorageFileMetadataErrorItem[];
}

// MARK: Create Signed Upload URL
/**
 * Lower bound for caller-supplied `expiresInMs` on signed-upload-url generation.
 *
 * Anything shorter than 30 seconds is unrealistic for a caller to pick up a
 * URL, perform the PUT, and acknowledge before the URL expires.
 */
export const CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MIN_EXPIRES_IN_MS: Milliseconds = 30 * 1000;

/**
 * Upper bound for caller-supplied `expiresInMs` on signed-upload-url generation.
 *
 * 10 minutes is the longest acceptable window for a one-shot upload URL. Any
 * legitimate caller should be uploading within this window; longer windows
 * increase the blast radius if the URL leaks.
 */
export const CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_EXPIRES_IN_MS: Milliseconds = 10 * 60 * 1000;

/**
 * Default `expiresInMs` applied when the caller does not supply one.
 */
export const DEFAULT_CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_EXPIRES_IN_MS: Milliseconds = 5 * 60 * 1000;

/**
 * Maximum length of a caller-supplied filename. Enforced both at the ArkType
 * layer and again by the handler's sanitizer.
 */
export const CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_FILENAME_LENGTH = 200;

/**
 * Request header that limits the size of a signed upload.
 *
 * Its value is `<min>,<max>` in bytes. Cloud Storage accepts a PUT only when its content size is inside
 * the range.
 *
 * See https://docs.cloud.google.com/storage/docs/xml-api/reference-headers#xgoogcontentlengthrange
 */
export const SIGNED_UPLOAD_URL_CONTENT_LENGTH_RANGE_HEADER = 'x-goog-content-length-range';

/**
 * Parameters for creating a short-lived signed PUT URL for a StorageFile upload.
 *
 * The resulting URL is restricted to a specific {@link StorageFilePurpose}, MIME
 * type, and file size and lands the bytes inside the authenticated caller's
 * `/uploads/u/{uid}/...` namespace. Once uploaded, the existing
 * `StorageFileInitializeFromUploadService` flow picks the file up and creates
 * the matching `StorageFile` document.
 *
 * @dbxModelApiParams
 */
export interface CreateStorageFileSignedUploadUrlParams {
  /**
   * The {@link StorageFilePurpose} to upload as. Must be supported by the
   * app's signed-upload-url policy registry. The chosen policy decides where
   * the file lands and which content-types/sizes are allowed.
   */
  readonly purpose: StorageFilePurpose;
  /**
   * The MIME type the client intends to PUT. Validated against the policy's
   * `allowedMimeTypes` and signed into the URL so GCS rejects any PUT with a
   * different `Content-Type`.
   */
  readonly contentType: ContentTypeMimeType;
  /**
   * Filename to place inside the policy's upload folder. Required when the
   * policy has `requiresFilenameInput: true`. Sanitized server-side — must not
   * contain `/`, `..`, or NUL bytes; capped at
   * {@link CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_FILENAME_LENGTH} chars.
   */
  readonly filename?: Maybe<SlashPathFile>;
  /**
   * Client-declared size in bytes for the upload. Validated against the
   * policy's `maxFileSizeBytes` cap before the URL is signed.
   *
   * This value is only a declaration. The cap on the bytes that are actually
   * sent comes from the signed `x-goog-content-length-range` header in
   * {@link CreateStorageFileSignedUploadUrlResult.requiredHeaders}. A signed
   * URL bypasses `storage.rules`, so the rules do not check its size.
   */
  readonly fileSizeBytes: number;
  /**
   * Lifetime of the signed URL in milliseconds. Clamped to
   * [{@link CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MIN_EXPIRES_IN_MS},
   * {@link CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_EXPIRES_IN_MS}].
   * Defaults to {@link DEFAULT_CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_EXPIRES_IN_MS}
   * when omitted.
   */
  readonly expiresInMs?: Maybe<Milliseconds>;
  /**
   * The model, and optionally the slot within it, this upload belongs to. Required when the resolved
   * policy sets `requiresScopeInput: true` (e.g. a FormSpace upload, which is keyed by space and slot
   * rather than by the uid alone).
   */
  readonly scope?: Maybe<StorageFileUploadScope>;
}

/**
 * Arktype for a {@link StorageFileUploadScope}.
 */
export const storageFileUploadScopeType = /* @__PURE__ */ type({
  id: 'string > 0',
  'subgroup?': clearable('string > 0')
}) as Type<StorageFileUploadScope>;

export const createStorageFileSignedUploadUrlParamsType = /* @__PURE__ */ type({
  purpose: 'string > 0',
  contentType: 'string > 0',
  'filename?': clearable(`string > 0 & string <= ${CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_FILENAME_LENGTH}`),
  fileSizeBytes: 'number > 0',
  'expiresInMs?': clearable(`number >= ${CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MIN_EXPIRES_IN_MS} & number <= ${CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_EXPIRES_IN_MS}`),
  'scope?': clearable(storageFileUploadScopeType)
}) as Type<CreateStorageFileSignedUploadUrlParams>;

/**
 * Result of creating a signed upload URL.
 *
 * The caller PUTs the file bytes to {@link uploadUrl} with the headers in
 * {@link requiredHeaders}. The existing initializer flow then picks the file
 * up from {@link uploadPath} and creates the StorageFile document.
 *
 * `modelKeys` is intentionally empty — minting the URL does not create a
 * StorageFile document; the document is created later by the upload-complete
 * pipeline.
 */
export interface CreateStorageFileSignedUploadUrlResult extends OnCallCreateModelResult {
  readonly modelKeys: [];
  /**
   * Short-lived, content-type-pinned PUT URL.
   */
  readonly uploadUrl: string;
  /**
   * The full storage path the URL writes to (inside `/uploads/u/{uid}/...`).
   * Returned so the caller can confirm where the file landed.
   */
  readonly uploadPath: SlashPath;
  /**
   * Unix millisecond timestamp at which the URL expires.
   */
  readonly expiresAt: UnixDateTimeMillisecondsNumber;
  /**
   * Headers the caller MUST send on the PUT. Send every entry with its exact
   * value: each one is part of the signature, so a PUT that leaves one out or
   * changes it is refused.
   *
   * Contains `content-type` and {@link SIGNED_UPLOAD_URL_CONTENT_LENGTH_RANGE_HEADER},
   * which caps the size of the upload at {@link maxFileSizeBytes}.
   *
   * A browser client also needs the bucket's CORS configuration to list these
   * headers under `responseHeader`, or the preflight request fails.
   */
  readonly requiredHeaders: Readonly<Record<string, string>>;
  /**
   * Echo of the policy's `maxFileSizeBytes` cap, for caller-side validation.
   * It is the upper end of the signed size range in {@link requiredHeaders}.
   */
  readonly maxFileSizeBytes: number;
  /**
   * The resolved {@link StorageFilePurpose}.
   */
  readonly purpose: StorageFilePurpose;
}

/**
 * Used for creating or initializing a new StorageFileGroup for a StorageFile.
 *
 * Mainly used for testing. Not exposed to the API.
 *
 * The preferred way is to create a StorageFileGroup through a StorageFile.
 */
export interface CreateStorageFileGroupParams {
  readonly model?: Maybe<FirestoreModelKey>;
  readonly storageFileId?: Maybe<StorageFileId>;
}

export const createStorageFileGroupParamsType = /* @__PURE__ */ type({
  'model?': clearable(firestoreModelKeyType),
  'storageFileId?': clearable(firestoreModelIdType)
}) as Type<CreateStorageFileGroupParams>;

/**
 * Parameters for syncing a StorageFile with its StorageFileGroups.
 *
 * @dbxModelApiParams
 */
export interface SyncStorageFileWithGroupsParams extends TargetModelParams {
  readonly force?: Maybe<boolean>;
}

export const syncStorageFileWithGroupsParamsType = targetModelParamsType.merge({
  'force?': clearable('boolean')
}) as Type<SyncStorageFileWithGroupsParams>;

export interface SyncStorageFileWithGroupsResult {
  readonly storageFilesGroupsCreated: number;
  readonly storageFilesGroupsUpdated: number;
}

export interface SyncAllFlaggedStorageFilesWithGroupsParams {}

export const syncAllFlaggedStorageFilesWithGroupsParamsType = /* @__PURE__ */ type({}) as Type<SyncAllFlaggedStorageFilesWithGroupsParams>;

export interface SyncAllFlaggedStorageFilesWithGroupsResult {
  readonly storageFilesSynced: number;
  readonly storageFilesGroupsCreated: number;
  readonly storageFilesGroupsUpdated: number;
}

export interface UpdateStorageFileGroupEntryParams {
  readonly s: StorageFileId;
  readonly n?: Maybe<string>;
}

export const updateStorageFileGroupEntryParamsType = /* @__PURE__ */ type({
  s: firestoreModelIdType,
  'n?': clearable('string > 0')
}) as Type<UpdateStorageFileGroupEntryParams>;

/**
 * Parameters for updating a StorageFileGroup.
 *
 * @dbxModelApiParams
 */
export interface UpdateStorageFileGroupParams extends TargetModelParams {
  readonly entries?: Maybe<UpdateStorageFileGroupEntryParams[]>;
}

export const updateStorageFileGroupParamsType = targetModelParamsType.merge({
  'entries?': clearable(updateStorageFileGroupEntryParamsType.array())
}) as Type<UpdateStorageFileGroupParams>;

/**
 * Parameters for regenerating a StorageFileGroup's content.
 *
 * @dbxModelApiParams
 */
export interface RegenerateStorageFileGroupContentParams extends TargetModelParams {
  readonly force?: Maybe<boolean>;
}

export const regenerateStorageFileGroupContentParamsType = targetModelParamsType.merge({
  'force?': clearable('boolean')
}) as Type<RegenerateStorageFileGroupContentParams>;

export interface RegenerateStorageFileGroupContentResult {
  readonly contentStorageFilesFlaggedForProcessing: number;
}

export interface RegenerateAllFlaggedStorageFileGroupsContentParams {}

export const regenerateAllFlaggedStorageFileGroupsContentParamsType = /* @__PURE__ */ type({}) as Type<RegenerateAllFlaggedStorageFileGroupsContentParams>;

export interface RegenerateAllFlaggedStorageFileGroupsContentResult {
  readonly storageFileGroupsUpdated: number;
  readonly contentStorageFilesFlaggedForProcessing: number;
}

/**
 * Used for initializing an uninitialized model like NotificationBox or NotificationSummary.
 */
export interface InitializeStorageFileModelParams extends TargetModelParams {
  readonly throwErrorIfAlreadyInitialized?: Maybe<boolean>;
}

export const initializeStorageFileModelParamsType = targetModelParamsType.merge({
  'throwErrorIfAlreadyInitialized?': clearable('boolean')
}) as Type<InitializeStorageFileModelParams>;

export interface InitializeAllApplicableStorageFileGroupsParams {}

export const initializeAllApplicableStorageFileGroupsParamsType = /* @__PURE__ */ type({}) as Type<InitializeAllApplicableStorageFileGroupsParams>;

export interface InitializeAllApplicableStorageFileGroupsResult {
  readonly storageFileGroupsVisited: number;
  readonly storageFileGroupsSucceeded: number;
  readonly storageFileGroupsFailed: number;
  readonly storageFileGroupsAlreadyInitialized: number;
}

// MARK: Functions
/**
 * Custom (non-CRUD) function type map for StorageFile. Currently empty — all operations use CRUD functions.
 */
export type StorageFileFunctionTypeMap = {};

export const STORAGE_FILE_FUNCTION_TYPE_CONFIG_MAP: FirebaseFunctionTypeConfigMap<StorageFileFunctionTypeMap> = {};

/**
 * CRUD function configuration map for the StorageFile model family.
 *
 * Defines all callable cloud function endpoints for StorageFile and StorageFileGroup,
 * including creation (direct, from upload, batch), processing, sync, download, and deletion.
 *
 * Used by {@link StorageFileFunctions} and {@link storageFileFunctionMap} to generate
 * typed callable function references.
 */
export type StorageFileModelCrudFunctionsConfig = {
  readonly storageFile: {
    create: {
      _: CreateStorageFileParams;
      fromUpload: InitializeStorageFileFromUploadParams;
      allFromUpload: [InitializeAllStorageFilesFromUploadsParams, InitializeAllStorageFilesFromUploadsResult];
      signedUploadUrl: [CreateStorageFileSignedUploadUrlParams, CreateStorageFileSignedUploadUrlResult];
    };
    update: {
      _: UpdateStorageFileParams;
      process: [ProcessStorageFileParams, ProcessStorageFileResult];
      syncWithGroups: [SyncStorageFileWithGroupsParams, SyncStorageFileWithGroupsResult];
    };
    read: {
      download: [DownloadStorageFileParams, DownloadStorageFileResult];
      downloadMultiple: [DownloadMultipleStorageFilesParams, DownloadMultipleStorageFilesResult];
      metadata: [ReadStorageFileMetadataParams, ReadStorageFileMetadataResult];
      metadataMultiple: [ReadMultipleStorageFilesMetadataParams, ReadMultipleStorageFilesMetadataResult];
    };
    delete: {
      _: DeleteStorageFileParams;
    };
  };
  readonly storageFileGroup: {
    update: {
      _: UpdateStorageFileGroupParams;
      regenerateContent: [RegenerateStorageFileGroupContentParams, RegenerateStorageFileGroupContentResult];
    };
  };
};

export const STORAGE_FILE_MODEL_CRUD_FUNCTIONS_CONFIG: ModelFirebaseCrudFunctionConfigMap<StorageFileModelCrudFunctionsConfig, StorageFileTypes> = {
  storageFile: ['create:_,fromUpload,allFromUpload,signedUploadUrl' as any, 'update:_,process,syncWithGroups' as any, 'delete:_', 'read:download,downloadMultiple,metadata,metadataMultiple' as any],
  storageFileGroup: ['update:_,regenerateContent']
};

/**
 * Abstract class defining all callable StorageFile cloud functions.
 *
 * Implement this in your app module to wire up the function endpoints.
 * Use {@link storageFileFunctionMap} to create a client-side callable map.
 */
export abstract class StorageFileFunctions implements ModelFirebaseFunctionMap<StorageFileFunctionTypeMap, StorageFileModelCrudFunctionsConfig> {
  abstract storageFile: {
    createStorageFile: {
      create: ModelFirebaseCreateFunction<CreateStorageFileParams, OnCallCreateModelResult>;
      fromUpload: ModelFirebaseCreateFunction<InitializeStorageFileFromUploadParams, OnCallCreateModelResult>;
      allFromUpload: ModelFirebaseCrudFunction<InitializeAllStorageFilesFromUploadsParams, InitializeAllStorageFilesFromUploadsResult>;
      signedUploadUrl: ModelFirebaseCreateFunction<CreateStorageFileSignedUploadUrlParams, CreateStorageFileSignedUploadUrlResult>;
    };
    updateStorageFile: {
      update: ModelFirebaseCrudFunction<UpdateStorageFileParams>;
      process: ModelFirebaseCrudFunction<ProcessStorageFileParams, ProcessStorageFileResult>;
      syncWithGroups: ModelFirebaseCrudFunction<SyncStorageFileWithGroupsParams, SyncStorageFileWithGroupsResult>;
    };
    readStorageFile: {
      download: ModelFirebaseCrudFunction<DownloadStorageFileParams, DownloadStorageFileResult>;
      downloadMultiple: ModelFirebaseCrudFunction<DownloadMultipleStorageFilesParams, DownloadMultipleStorageFilesResult>;
      metadata: ModelFirebaseCrudFunction<ReadStorageFileMetadataParams, ReadStorageFileMetadataResult>;
      metadataMultiple: ModelFirebaseCrudFunction<ReadMultipleStorageFilesMetadataParams, ReadMultipleStorageFilesMetadataResult>;
    };
    deleteStorageFile: {
      delete: ModelFirebaseCrudFunction<DeleteStorageFileParams>;
    };
  };
  abstract storageFileGroup: {
    updateStorageFileGroup: {
      update: ModelFirebaseCrudFunction<UpdateStorageFileGroupParams>;
      regenerateContent: ModelFirebaseCrudFunction<RegenerateStorageFileGroupContentParams, RegenerateStorageFileGroupContentResult>;
    };
  };
}

/**
 * Client-side callable function map factory for all StorageFile and StorageFileGroup CRUD operations.
 *
 * @example
 * ```ts
 * const functions = storageFileFunctionMap(callableFactory);
 * const result = await functions.storageFile.createStorageFile.fromUpload({ pathString: 'uploads/u/123/avatar.png' });
 * ```
 */
export const storageFileFunctionMap = callModelFirebaseFunctionMapFactory(STORAGE_FILE_FUNCTION_TYPE_CONFIG_MAP, STORAGE_FILE_MODEL_CRUD_FUNCTIONS_CONFIG);
