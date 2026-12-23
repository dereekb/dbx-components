import {
  type CombineUploadFileTypeDeterminerConfig,
  combineUploadFileTypeDeterminers,
  copyStoragePath,
  type CreateStorageFileDocumentPairResult,
  type FirebaseStorageAccessorFile,
  limitUploadFileTypeDeterminer,
  STORAGEFILE_RELATED_FILE_METADATA_KEY,
  type StorageFileDocument,
  type StorageFileFirestoreCollection,
  type StorageFileInitializeFromUploadResultType,
  storageFilePurposeAndUserQuery,
  type StorageFilePurposeAndUserQueryInput,
  type StorageFilePurposeUploadPolicy,
  type StoragePath,
  type StoragePathRef,
  type StoredFileReader,
  storedFileReaderFactory,
  type UploadedFileTypeDeterminer,
  type UploadedFileTypeDeterminerResult,
  type UploadedFileTypeIdentifier
} from '@dereekb/firebase';
import { type ArrayOrValue, asArray, asDecisionFunction, type AsyncDecisionFunction, type Maybe, pushItemOrArrayItemsIntoArray } from '@dereekb/util';
import { type StorageFileInitializeFromUploadInput, type StorageFileInitializeFromUploadResult, type StorageFileInitializeFromUploadService } from './storagefile.upload.service';
import { markStorageFileForDeleteTemplate, queryAndFlagStorageFilesForDelete } from './storagefile.util';
import { uploadedFileTooLargeError } from './storagefile.error';
import { type FirebaseServerStorageService } from '@dereekb/firebase-server';

/**
 * Input for a storage file upload initializer, providing the type determination result
 * and the file reader for accessing the uploaded file's content.
 */
export interface StorageFileInitializeFromUploadServiceInitializerInput {
  /**
   * The result of the determiner.
   */
  readonly determinerResult: UploadedFileTypeDeterminerResult;
  /**
   * The uploaded file.
   */
  readonly fileDetailsAccessor: StoredFileReader;
}

/**
 * Union result type from a storage file upload initializer. Can be:
 * - An error result (initialization failed)
 * - A create result (new StorageFile document was created via pair factory)
 * - A document result (StorageFile document was created/found directly)
 */
export type StorageFileInitializeFromUploadServiceInitializerResult = StorageFileInitializeFromUploadServiceInitializerStorageFileErrorResult | StorageFileInitializeFromUploadServiceInitializerCreateStorageFileResult | StorageFileInitializeFromUploadServiceInitializerStorageFileDocumentResult;

export interface StorageFileInitializeFromUploadServiceInitializerStorageFileErrorResult {
  /**
   * The error thrown initializing.
   */
  readonly error: unknown;
  /**
   * If true, the initializer failed permanently and the file should be deleted.
   */
  readonly permanentFailure?: boolean;
  /**
   * The StoragePathRef of the created file if it was created before the error was thrown.
   *
   * It will be deleted.
   */
  readonly createdFile?: Maybe<StoragePathRef>;
}

export interface StorageFileInitializeFromUploadServiceInitializerCreateStorageFileResult {
  /**
   * The result of the createStorageFileDocumentPair function, if a StorageFileDocument was created.
   */
  readonly createStorageFileResult: CreateStorageFileDocumentPairResult;
  /**
   * If set, the initializer will query existing StorageFiles for the user and purpose and flag them for deletion.
   *
   * If true, createStorageFileResult will be used to retrieve the purpose/user. If the result has a purposeSubgroup, it will be used as well.
   */
  readonly flagPreviousForDelete?: Maybe<boolean | StorageFilePurposeAndUserQueryInput>;
}

export interface StorageFileInitializeFromUploadServiceInitializerStorageFileDocumentResult {
  /**
   * The StorageFileDocument, if it was initialized.
   */
  readonly storageFileDocument: StorageFileDocument;
  /**
   * The StoragePathRef of the created file.
   */
  readonly createdFile: StoragePathRef;
  /**
   * If set, the initializer will query existing StorageFiles for the user and purpose and flag them for deletion.
   */
  readonly flagPreviousForDelete?: Maybe<StorageFilePurposeAndUserQueryInput>;
}

/**
 * Convenience factory for creating a permanent failure result, indicating the file
 * should be discarded and any created intermediate files cleaned up.
 *
 * @param error - The error that caused the permanent failure.
 * @param createdFile - Optional path to a file that was created before the error and should be deleted.
 * @returns A permanent failure result with the error and optional created file reference.
 */
export function storageFileInitializeFromUploadServiceInitializerResultPermanentFailure(error: unknown, createdFile?: Maybe<StoragePathRef>): StorageFileInitializeFromUploadServiceInitializerResult {
  return {
    error,
    permanentFailure: true,
    createdFile
  };
}

/**
 * Convenience factory for creating a TRANSIENT failure result, indicating the initializer could not
 * finish for a reason that may not recur.
 *
 * The difference from a permanent failure is what happens to the SOURCE upload: a permanent failure
 * discards it, while a transient one leaves it in place for the next sweep to retry. Any intermediate
 * file named by `createdFile` is deleted either way, so a retry never finds a half-written destination.
 *
 * Use this for infrastructure — a contended transaction, a storage blip — and reserve the permanent
 * result for a decision that no retry will reverse.
 *
 * @param error - The error that caused the failure.
 * @param createdFile - Optional path to a file that was created before the error and should be deleted.
 * @returns A transient failure result with the error and optional created file reference.
 */
export function storageFileInitializeFromUploadServiceInitializerResultTransientFailure(error: unknown, createdFile?: Maybe<StoragePathRef>): StorageFileInitializeFromUploadServiceInitializerResult {
  return {
    error,
    permanentFailure: false,
    createdFile
  };
}

/**
 * Processes the input details accessor and returns the results.
 */
export type StorageFileInitializeFromUploadServiceInitializerFunction = (input: StorageFileInitializeFromUploadServiceInitializerInput) => Promise<StorageFileInitializeFromUploadServiceInitializerResult>;

export interface StorageFileInitializeFromUploadServiceInitializer {
  /**
   * The file type(s) identifier that this processor handles.
   */
  readonly type: ArrayOrValue<UploadedFileTypeIdentifier>;
  /**
   * A determiner that is paired with the processor.
   *
   * Determiners defined here are modified to ONLY respond to the types specified in the `type` property. This means that
   * if the determiner returns a separate type, that result will be altered to be null, instead of returned as a match.
   */
  readonly determiner?: Maybe<UploadedFileTypeDeterminer>;
  /**
   * The upload policy of the files this initializer handles.
   *
   * When set, the size of the stored file is read from its metadata and compared with the policy's
   * `maxFileSizeBytes` before `initialize()` is called. A larger file is a permanent failure: it is
   * never loaded, and the upload is deleted.
   *
   * Set this for any initializer that loads the file. It applies to every file that reaches the
   * uploads folder, not only to those sent through a signed upload url.
   *
   * Set it to `null` to state that no limit is wanted, or that `initialize()` checks the size itself.
   * The `dereekb-firebase/require-upload-policy-for-storagefile-initializer` lint rule reports an
   * initializer that leaves it out.
   */
  readonly uploadPolicy?: Maybe<Pick<StorageFilePurposeUploadPolicy, 'maxFileSizeBytes'>>;
  /**
   * Handles the initialization of the StorageFileDocument from the uploaded file.
   */
  readonly initialize: StorageFileInitializeFromUploadServiceInitializerFunction;
}

export interface StorageFileInitializeFromUploadServiceConfig {
  /**
   * If true, will validate that all processor file types have at least one corresponding determiner.
   */
  readonly validate?: boolean;
  /**
   * The UploadedFileTypeDeterminer(s) to use for determining the upload type of each uploaded file.
   *
   * They will be combined together with determiners from the processors.
   */
  readonly determiner?: Maybe<ArrayOrValue<UploadedFileTypeDeterminer>>;
  /**
   * The FirebaseStorageService to use for retrieving/updating files.
   */
  readonly storageService: FirebaseServerStorageService;
  /**
   * StorageFilleFirestoreCollection used for retrieving existing StorageFiles for marking them as deleted.
   */
  readonly storageFileCollection: StorageFileFirestoreCollection;
  /**
   * Configuration for combining the determiners.
   *
   * Defaults to:
   * - completeSearchOnFirstMatch: true
   */
  readonly combineDeterminersConfig?: Maybe<CombineUploadFileTypeDeterminerConfig>;
  /**
   * Optional function to check if the file is allowed to be initialized.
   */
  readonly checkFileIsAllowedToBeInitialized?: Maybe<AsyncDecisionFunction<FirebaseStorageAccessorFile>>;
  /**
   * If true, throws an error if the created file cannot be updated to link to a StorageFileRelatedFileMetadata.
   */
  readonly requireStorageFileRelatedFileMetadataBeSet?: Maybe<boolean>;
  /**
   * List of handlers for NotificationTaskTypes.
   */
  readonly initializer: StorageFileInitializeFromUploadServiceInitializer[];
}

/**
 * Creates a {@link StorageFileInitializeFromUploadService} from the provided configuration.
 *
 * Combines file type determiners with type-specific initializers to form a complete
 * upload processing pipeline. When a file is uploaded:
 *
 * 1. The combined determiner identifies the file type
 * 2. If the corresponding initializer has an `uploadPolicy`, a file over the policy's size limit is refused
 * 3. The initializer processes the file (copies, creates Firestore document, etc.)
 * 4. The created file is linked back to the StorageFile document via custom metadata
 * 5. Optionally, previous files for the same purpose/user are flagged for deletion
 *
 * @param config - Service configuration including determiners, initializers, and storage references.
 * @returns A {@link StorageFileInitializeFromUploadService} with type detection and upload initialization.
 *
 * @example
 * ```ts
 * const service = storageFileInitializeFromUploadService({
 *   storageService,
 *   storageFileCollection,
 *   initializer: [
 *     {
 *       type: 'image',
 *       uploadPolicy: IMAGE_UPLOAD_POLICY,
 *       determiner: imageDeterminer,
 *       initialize: processImage
 *     }
 *   ]
 * });
 * ```
 */
export function storageFileInitializeFromUploadService(config: StorageFileInitializeFromUploadServiceConfig): StorageFileInitializeFromUploadService {
  const { storageService, storageFileCollection, initializer: inputInitializers, determiner: inputDeterminers, validate, checkFileIsAllowedToBeInitialized: inputCheckFileIsAllowedToBeInitialized, requireStorageFileRelatedFileMetadataBeSet } = config;

  const allDeterminers: UploadedFileTypeDeterminer[] = [];
  const initializers: Record<UploadedFileTypeIdentifier, StorageFileInitializeFromUploadServiceInitializer> = {};
  const detailsAccessorFactory = storedFileReaderFactory();

  if (inputDeterminers) {
    pushItemOrArrayItemsIntoArray(allDeterminers, inputDeterminers);
  }

  // iterate initializers
  inputInitializers.forEach((initializer) => {
    const { type: inputTypes, determiner: inputDeterminer } = initializer;
    const types = asArray(inputTypes);

    types.forEach((type) => {
      initializers[type] = initializer;
    });

    if (inputDeterminer) {
      const wrappedDeterminer = limitUploadFileTypeDeterminer(inputDeterminer, types);
      allDeterminers.push(wrappedDeterminer);
    }
  });

  const determiner = combineUploadFileTypeDeterminers({
    determiners: allDeterminers,
    completeSearchOnFirstMatch: true,
    ...config.combineDeterminersConfig
  });

  // validate initializers
  if (validate) {
    const allInitializerTypes = Object.keys(initializers);
    const allDeterminerTypes = new Set(determiner.getPossibleFileTypes());

    // all initializer types should have a corresponding determiner
    allInitializerTypes.forEach((type) => {
      if (!allDeterminerTypes.has(type)) {
        throw new Error(`Initializer type ${type} does not have a corresponding determiner.`);
      }
    });
  }

  async function determineUploadFileType(input: StorageFileInitializeFromUploadInput): Promise<Maybe<UploadedFileTypeDeterminerResult>> {
    const { file } = input;
    const fileDetailsAccessor = detailsAccessorFactory(file);
    return determiner.determine(fileDetailsAccessor);
  }

  async function initializeWithInitializer(initializer: StorageFileInitializeFromUploadServiceInitializer, input: StorageFileInitializeFromUploadServiceInitializerInput): Promise<StorageFileInitializeFromUploadServiceInitializerResult> {
    const maxFileSizeBytes = initializer.uploadPolicy?.maxFileSizeBytes;
    let tooLargeError: Maybe<unknown>;

    if (maxFileSizeBytes != null) {
      const { size } = await input.fileDetailsAccessor.loadFileMetadata();

      if (size > maxFileSizeBytes) {
        tooLargeError = uploadedFileTooLargeError(size, maxFileSizeBytes);
      }
    }

    return tooLargeError == null ? initializer.initialize(input) : storageFileInitializeFromUploadServiceInitializerResultPermanentFailure(tooLargeError);
  }

  return {
    checkFileIsAllowedToBeInitialized: inputCheckFileIsAllowedToBeInitialized ?? asDecisionFunction(true),
    determineUploadFileType,
    // eslint-disable-next-line sonarjs/cognitive-complexity
    initializeFromUpload: async (input: StorageFileInitializeFromUploadInput) => {
      const determinerResult = await determineUploadFileType(input);

      let resultType: StorageFileInitializeFromUploadResultType;
      let createdFilePath: StoragePath;
      let storageFileDocument: Maybe<StorageFileDocument>;
      let processorError: Maybe<unknown>;
      let previousStorageFilesFlaggedForDeletion: Maybe<number>;

      if (determinerResult) {
        const { input: fileDetailsAccessor } = determinerResult;
        resultType = 'success';

        const initializer = initializers[determinerResult.type];
        if (initializer) {
          try {
            const initializerResult = await initializeWithInitializer(initializer, { determinerResult, fileDetailsAccessor });

            if ((initializerResult as StorageFileInitializeFromUploadServiceInitializerStorageFileErrorResult).error) {
              const { error, permanentFailure, createdFile } = initializerResult as StorageFileInitializeFromUploadServiceInitializerStorageFileErrorResult;

              processorError = error;

              if (permanentFailure) {
                resultType = 'permanent_initializer_failure';
              } else {
                resultType = 'initializer_error';
              }

              // delete the created file
              if (createdFile != null) {
                await storageService
                  .file(createdFile.storagePath)
                  .delete()
                  .catch(() => 0);
              }
            } else {
              let flagPreviousForDelete: Maybe<StorageFilePurposeAndUserQueryInput>;

              if ((initializerResult as StorageFileInitializeFromUploadServiceInitializerCreateStorageFileResult).createStorageFileResult) {
                const { createStorageFileResult, flagPreviousForDelete: flagPreviousForDeleteResult } = initializerResult as StorageFileInitializeFromUploadServiceInitializerCreateStorageFileResult;

                createdFilePath = copyStoragePath(createStorageFileResult.storageFile);
                storageFileDocument = createStorageFileResult.storageFileDocument;

                if (flagPreviousForDeleteResult) {
                  if (typeof flagPreviousForDeleteResult === 'object') {
                    flagPreviousForDelete = flagPreviousForDeleteResult;
                  } else {
                    const { p, pg, u } = createStorageFileResult.storageFile;

                    if (!p || !u) {
                      throw new Error('initializeFromUpload(): flagPreviousForDelete=true requires that the created StorageFile have a purpose (p) and user (u).');
                    }

                    flagPreviousForDelete = {
                      purpose: p,
                      purposeSubgroup: pg,
                      user: u
                    };
                  }
                }
              } else {
                createdFilePath = copyStoragePath((initializerResult as StorageFileInitializeFromUploadServiceInitializerStorageFileDocumentResult).createdFile.storagePath);
                storageFileDocument = (initializerResult as StorageFileInitializeFromUploadServiceInitializerStorageFileDocumentResult).storageFileDocument;
                flagPreviousForDelete = (initializerResult as StorageFileInitializeFromUploadServiceInitializerStorageFileDocumentResult).flagPreviousForDelete;
              }

              // sanitize the returned value, incase the result comes from a transaction
              if (storageFileDocument) {
                storageFileDocument = storageFileCollection.documentAccessor().loadDocumentFrom(storageFileDocument);
              }

              // set the metadata on the associated file
              try {
                const createdFile = storageService.file(createdFilePath);
                const fileMetadata = await createdFile.getMetadata();

                await createdFile.setMetadata({
                  customMetadata: {
                    ...fileMetadata.customMetadata,
                    [STORAGEFILE_RELATED_FILE_METADATA_KEY]: storageFileDocument.id
                  }
                });
              } catch (e) {
                // failed to set the metadata. It isn't strictly necessary, so don't throw an error unless configured to always throw an error
                if (requireStorageFileRelatedFileMetadataBeSet) {
                  // mark the created item for delete
                  await storageFileDocument.update(markStorageFileForDeleteTemplate());

                  // throw the exception
                  throw e;
                }
              }

              // if flagPreviousForDelete is set, flag the previous storage files for deletion
              if (flagPreviousForDelete) {
                const flagForDeleteResult = await queryAndFlagStorageFilesForDelete({
                  storageFileCollection,
                  constraints: storageFilePurposeAndUserQuery(flagPreviousForDelete),
                  skipDeleteForKeys: [storageFileDocument.key]
                });

                previousStorageFilesFlaggedForDeletion = flagForDeleteResult.queuedForDeleteCount;
              }
            }
          } catch (e) {
            resultType = 'initializer_error';
            processorError = e;
          }
        } else {
          resultType = 'no_initializer_configured';
        }
      } else {
        resultType = 'no_determiner_match';
      }

      const result: StorageFileInitializeFromUploadResult = {
        resultType,
        storageFileDocument,
        initializationError: processorError,
        previousStorageFilesFlaggedForDeletion
      };

      return result;
    }
  };
}
