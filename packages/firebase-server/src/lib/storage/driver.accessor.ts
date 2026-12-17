import {
  type StorageUploadOptions,
  type FirebaseStorageAccessorDriver,
  type FirebaseStorageAccessorFile,
  type FirebaseStorageAccessorFolder,
  type FirebaseStorage,
  type StoragePath,
  assertStorageUploadOptionsStringFormat,
  type StorageDeleteFileOptions,
  type StorageListFilesOptions,
  storageListFilesResultFactory,
  type StorageListFilesResultFactoryInput,
  type StorageListItemResult,
  type StorageListFilesResult,
  type StorageMetadata,
  type StorageBucketId,
  type StorageCustomMetadata,
  type StorageSlashPath,
  type StorageMoveOptions,
  type StorageListFilesPageToken,
  type ConfigurableStorageMetadata,
  type StorageAccessControlObject
} from '@dereekb/firebase';
import { isTestNodeEnv } from '@dereekb/nestjs';
import { fixMultiSlashesInSlashPath, type Maybe, type PromiseOrValue, type SlashPathFolder, slashPathName, SLASH_PATH_SEPARATOR, toRelativeSlashPathStartType, filterUndefinedValues, objectHasNoKeys } from '@dereekb/util';
import {
  type SaveOptions,
  type CreateWriteStreamOptions,
  type GetFilesOptions,
  type Storage as GoogleCloudStorage,
  type File as GoogleCloudFile,
  type DownloadOptions,
  type GetFilesResponse,
  type FileMetadata,
  type Bucket,
  type MoveFileAtomicOptions,
  type CopyOptions,
  ApiError,
  type GetSignedUrlConfig
} from '@google-cloud/storage';
import { addHours, addMilliseconds } from 'date-fns';
import { isArrayBuffer, isUint8Array } from 'node:util/types';

/**
 * Resolves a Google Cloud Storage {@link Bucket} from a {@link StoragePath}.
 *
 * @param storage - The Google Cloud Storage client instance.
 * @param path - The storage path containing the bucket ID.
 * @returns The resolved Google Cloud Storage bucket.
 */
export function googleCloudStorageBucketForStorageFilePath(storage: GoogleCloudStorage, path: StoragePath): Bucket {
  return storage.bucket(path.bucketId);
}

/**
 * Resolves a Google Cloud Storage {@link GoogleCloudFile} from a {@link StoragePath}.
 *
 * @param storage - The Google Cloud Storage client instance.
 * @param path - The storage path containing bucket ID and file path.
 * @returns The resolved Google Cloud Storage file reference.
 */
export function googleCloudStorageFileForStorageFilePath(storage: GoogleCloudStorage, path: StoragePath): GoogleCloudFile {
  return googleCloudStorageBucketForStorageFilePath(storage, path).file(path.pathString);
}

/**
 * Server-side file accessor type that guarantees stream operations are available.
 */
export type GoogleCloudStorageAccessorFile = FirebaseStorageAccessorFile<GoogleCloudFile> & Required<Pick<FirebaseStorageAccessorFile<GoogleCloudFile>, 'uploadStream' | 'getStream' | 'getPublicUrl'>>;

/**
 * Converts Google Cloud Storage {@link FileMetadata} into the normalized {@link StorageMetadata} format.
 *
 * @param file - The Google Cloud Storage file reference.
 * @param metadata - The raw file metadata from the Google Cloud SDK.
 * @returns Normalized storage metadata.
 */
export function googleCloudFileMetadataToStorageMetadata(file: GoogleCloudFile, metadata: FileMetadata): StorageMetadata {
  const fullPath = file.name;
  const generation = String(metadata.generation ?? file.generation);
  const metageneration = String(metadata.metageneration);
  const size = Number(metadata.size);
  const customMetadata = metadata.metadata as StorageCustomMetadata | undefined;

  return {
    bucket: file.bucket.name,
    fullPath,
    generation,
    metageneration,
    name: file.name,
    size,
    timeCreated: metadata.timeCreated as string,
    updated: metadata.updated as string,
    md5Hash: metadata.md5Hash,
    cacheControl: metadata.cacheControl,
    contentDisposition: metadata.contentDisposition,
    contentEncoding: metadata.contentEncoding,
    contentLanguage: metadata.contentLanguage,
    contentType: metadata.contentType,
    customMetadata
  };
}

/**
 * Creates a {@link GoogleCloudStorageAccessorFile} providing CRUD, streaming, signed URL,
 * and ACL operations for a single file in Google Cloud Storage.
 *
 * Handles emulator-specific edge cases (e.g., signing errors, atomic move fallback).
 *
 * @param storage - The Google Cloud Storage client instance.
 * @param storagePath - The storage path identifying the file's bucket and path.
 * @returns A file accessor with CRUD, streaming, and ACL operations.
 */
export function googleCloudStorageAccessorFile(storage: GoogleCloudStorage, storagePath: StoragePath): GoogleCloudStorageAccessorFile {
  const file = googleCloudStorageFileForStorageFilePath(storage, storagePath);

  function makeDownloadOptions(maxDownloadSizeBytes?: Maybe<number>): DownloadOptions {
    return {
      ...(maxDownloadSizeBytes
        ? {
            // end is inclusive
            end: maxDownloadSizeBytes - 1
          }
        : undefined)
    };
  }

  interface ConfigureMetadataOptions {
    readonly metadata?: ConfigurableStorageMetadata | undefined;
    readonly customMetadata?: StorageCustomMetadata | undefined;
  }

  function _configureMetadata(options: ConfigureMetadataOptions): FileMetadata {
    const customMetadata = filterUndefinedValues({
      ...options.metadata?.customMetadata,
      ...options.customMetadata
    }) as { [key: string]: string };

    return filterUndefinedValues({
      cacheControl: options.metadata?.cacheControl,
      contentDisposition: options.metadata?.contentDisposition,
      contentEncoding: options.metadata?.contentEncoding,
      contentLanguage: options.metadata?.contentLanguage,
      contentType: options.metadata?.contentType,
      metadata: objectHasNoKeys(customMetadata) ? undefined : customMetadata
    });
  }

  function makeUploadOptions(options?: StorageUploadOptions): SaveOptions | CreateWriteStreamOptions {
    let metadata: FileMetadata | undefined;

    if (options != null) {
      metadata = _configureMetadata({
        metadata: {
          ...options.metadata,
          contentType: options.contentType ?? options.metadata?.contentType
        },
        customMetadata: options.customMetadata
      });
    }

    return {
      // non-resumable
      resumable: false,
      // add content type and other custom metadata
      ...(metadata ? { metadata } : undefined)
    };
  }

  function asFileMetadata(metadata: ConfigurableStorageMetadata): FileMetadata {
    return _configureMetadata({ metadata });
  }

  function makeStoragePathForPath(newPath: StorageSlashPath | StoragePath): StoragePath {
    let path: StoragePath;

    if (typeof newPath === 'string') {
      path = {
        bucketId: file.bucket.name,
        pathString: newPath
      };
    } else {
      path = newPath;
    }

    return path;
  }

  async function copy(newPath: StorageSlashPath | StoragePath, options?: MoveFileAtomicOptions) {
    const newStoragePath = makeStoragePathForPath(newPath);
    const newFile: GoogleCloudStorageAccessorFile = googleCloudStorageAccessorFile(storage, newStoragePath);
    return _copyWithFile(newFile, options);
  }

  async function _copyWithFile(newFile: GoogleCloudStorageAccessorFile, options?: MoveFileAtomicOptions) {
    const copyOptions: CopyOptions = {
      ...options
    };

    await file.copy(newFile.reference, copyOptions);
    return newFile;
  }

  /**
   * Configuration for the public ACL.
   */
  const PUBLIC_ACL: StorageAccessControlObject = {
    entity: 'allUsers',
    role: 'READER'
  };

  const accessorFile: GoogleCloudStorageAccessorFile = {
    reference: file,
    storagePath,
    exists: () => file.exists().then((x) => x[0]),
    getDownloadUrl: () => file.getMetadata().then(() => file.publicUrl()),
    getPublicUrl: () => file.publicUrl(),
    getSignedUrl: async (input) => {
      const expires =
        input?.expiresAt ??
        (input?.expiresIn == null
          ? addHours(new Date(), 1) // use expiresIn if provided
          : addMilliseconds(new Date(), input.expiresIn)); // default expiration in 1 hour

      const config: GetSignedUrlConfig = {
        ...input,
        action: input?.action ?? 'read',
        expires,
        expiresIn: undefined, // clear from input
        expiresAt: undefined
      } as GetSignedUrlConfig;

      return file
        .getSignedUrl(config)
        .then((x) => x[0])
        .catch((e) => {
          let publicUrlBackup: string;

          if (e instanceof Error && e.name === 'SigningError' && (isTestNodeEnv() || process.env['FIREBASE_STORAGE_EMULATOR_HOST'])) {
            // NOTE: Signing does not behave properly in the emulator as it is not supported.
            // https://github.com/firebase/firebase-tools/issues/3400

            // we can return the public url instead.
            // This is fine, as in production this file url is protected by ACLs anyways.
            publicUrlBackup = file.publicUrl();
          } else {
            throw e;
          }

          return publicUrlBackup;
        });
    },
    getMetadata: () => file.getMetadata().then((x) => googleCloudFileMetadataToStorageMetadata(file, x[0])),
    setMetadata: (metadata) => file.setMetadata(asFileMetadata(metadata)).then((x) => googleCloudFileMetadataToStorageMetadata(file, x[0])),
    getBytes: (maxDownloadSizeBytes) => file.download(makeDownloadOptions(maxDownloadSizeBytes)).then((x) => x[0]),
    getStream: (maxDownloadSizeBytes) => file.createReadStream(makeDownloadOptions(maxDownloadSizeBytes)),
    upload: async (input, options) => {
      let dataToUpload: PromiseOrValue<Buffer>;

      if (typeof input === 'string') {
        const parsedStringFormat = assertStorageUploadOptionsStringFormat(options);
        const stringFormat = parsedStringFormat === 'raw' ? 'utf-8' : parsedStringFormat;

        if (stringFormat === 'data_url') {
          // TODO(FUTURE): support this later if necessary. Server should really never see this type.
          throw new Error('"data_url" is unsupported.');
        }

        dataToUpload = Buffer.from(input, stringFormat);
      } else {
        if (Buffer.isBuffer(input)) {
          dataToUpload = input;
        } else if (isUint8Array(input)) {
          dataToUpload = Buffer.from(input);
        } else {
          // NOTE: these values shouldn't ever be encountered in the NodeJS environment. May remove later.
          if (isArrayBuffer(input)) {
            dataToUpload = Buffer.from(input);
          } else {
            dataToUpload = input.arrayBuffer().then((x) => Buffer.from(x));
          }
        }
      }

      const data = await dataToUpload;
      return file.save(data, makeUploadOptions(options));
    },
    uploadStream: (options) => file.createWriteStream(makeUploadOptions(options)),
    move: async (newPath: StorageSlashPath | StoragePath, options: StorageMoveOptions) => {
      const newStoragePath = makeStoragePathForPath(newPath);
      const newFile: GoogleCloudStorageAccessorFile = googleCloudStorageAccessorFile(storage, newStoragePath);

      const moveOptions: MoveFileAtomicOptions = {
        ...options
      };

      await file.moveFileAtomic(newFile.reference, moveOptions).catch(async (e) => {
        if (e instanceof ApiError && e.response?.statusMessage === 'Not Implemented') {
          // NOTE: This is not implemented in storage emulator, so it will fail with this error in testing.
          // https://github.com/firebase/firebase-tools/issues/3751

          // we can perform the same task using copy and then deleting this file.
          await copy(newPath, moveOptions);
          await accessorFile.delete();
        } else {
          throw e;
        }
      });

      return newFile;
    },
    copy,
    delete: (options: StorageDeleteFileOptions) => file.delete(options).then(() => undefined),
    isPublic: () => file.isPublic().then((x) => x[0]),
    makePublic: (setPublic) => (setPublic === false ? file.acl.delete({ entity: PUBLIC_ACL.entity }) : file.acl.add(PUBLIC_ACL)).then(() => undefined),
    makePrivate: (options) => file.makePrivate(options).then(() => undefined),
    getAcls: (options) => file.acl.get(options).then((x) => ({ acls: x[0], metadata: x[1] }))
  };

  return accessorFile;
}

/**
 * Server-side folder accessor type for Google Cloud Storage.
 */
export type GoogleCloudStorageAccessorFolder = FirebaseStorageAccessorFolder<GoogleCloudFile>;

export interface GoogleCloudListResult {
  readonly files: GoogleCloudFile[];
  readonly nextQuery?: GetFilesOptions;
  readonly apiResponse: GoogleCloudStorageListApiResponse;
}

export interface GoogleCloudStorageListApiResponse {
  readonly prefixes?: SlashPathFolder[];
  readonly items?: GoogleCloudStorageListApiResponseItem[];
}

export interface GoogleCloudStorageListApiResponseItem extends Pick<StorageMetadata, 'size' | 'generation' | 'metageneration' | 'contentDisposition' | 'contentType' | 'timeCreated' | 'updated' | 'contentEncoding' | 'md5Hash' | 'cacheControl'> {
  readonly kind: '#storage#object';
  /**
   * For the api response, the name is actually the full path in the bucket.
   */
  readonly name: string;
  readonly bucket: StorageBucketId;
}

export const googleCloudStorageListFilesResultFactory = storageListFilesResultFactory({
  hasItems(result: GoogleCloudListResult): boolean {
    return Boolean(result.apiResponse.items ?? result.apiResponse.prefixes);
  },
  hasNext: (result: GoogleCloudListResult) => {
    return result.nextQuery != null;
  },
  nextPageTokenFromResult(result: GoogleCloudListResult): Maybe<StorageListFilesPageToken> {
    return result.nextQuery?.pageToken;
  },
  next({ options, folder }: StorageListFilesResultFactoryInput<GoogleCloudStorage>, result: GoogleCloudListResult): Promise<StorageListFilesResult> {
    return folder.list({ ...options, ...result.nextQuery });
  },
  file(storage: GoogleCloudStorage, fileResult: StorageListItemResult): FirebaseStorageAccessorFile {
    return googleCloudStorageAccessorFile(storage, fileResult.storagePath);
  },
  folder(storage: GoogleCloudStorage, folderResult: StorageListItemResult): FirebaseStorageAccessorFolder {
    return googleCloudStorageAccessorFolder(storage, folderResult.storagePath);
  },
  filesFromResult(result: GoogleCloudListResult): StorageListItemResult[] {
    const items = result.apiResponse.items ?? [];
    return items.map((x) => ({ raw: x, name: slashPathName(x.name), storagePath: { bucketId: x.bucket, pathString: x.name } }));
  },
  foldersFromResult(result: GoogleCloudListResult, folder: FirebaseStorageAccessorFolder): StorageListItemResult[] {
    const items = result.apiResponse.prefixes ?? [];
    return items.map((prefix) => ({ raw: prefix, name: slashPathName(prefix), storagePath: { bucketId: folder.storagePath.bucketId, pathString: prefix } }));
  }
});

/**
 * Creates a {@link GoogleCloudStorageAccessorFolder} that supports checking folder existence
 * and listing files/subfolders with pagination.
 *
 * @param storage - The Google Cloud Storage client instance.
 * @param storagePath - The storage path identifying the folder's bucket and prefix.
 * @returns A folder accessor with existence checking and listing operations.
 */
export function googleCloudStorageAccessorFolder(storage: GoogleCloudStorage, storagePath: StoragePath): GoogleCloudStorageAccessorFolder {
  const bucket = googleCloudStorageBucketForStorageFilePath(storage, storagePath);
  const file = bucket.file(storagePath.pathString);

  const folder: GoogleCloudStorageAccessorFolder = {
    reference: file,
    storagePath,
    exists: async () => folder.list({ maxResults: 1 }).then((x) => x.hasItems()),
    list: (options?: StorageListFilesOptions) => {
      const { maxResults, pageToken, includeNestedResults: listAll } = options ?? {};

      const listOptions: GetFilesOptions = {
        ...(maxResults == null ? {} : { maxResults }),
        ...(pageToken == null ? {} : { pageToken }),
        autoPaginate: false,
        versions: false,
        ...(listAll
          ? {
              prefix: toRelativeSlashPathStartType(fixMultiSlashesInSlashPath(storagePath.pathString + '/'))
            }
          : {
              // includeTrailingDelimiter: true,
              delimiter: SLASH_PATH_SEPARATOR,
              prefix: toRelativeSlashPathStartType(fixMultiSlashesInSlashPath(storagePath.pathString + '/')) // make sure the folder always ends with a slash
            })
      };

      return bucket.getFiles(listOptions).then((x: GetFilesResponse) => {
        const files = x[0];
        const nextQuery = x[1];
        const apiResponse = x[2];

        const result: GoogleCloudListResult = {
          files: files,
          nextQuery,
          apiResponse: apiResponse as object
        };

        return googleCloudStorageListFilesResultFactory({ storage, folder, options }, result);
      });
    }
  };

  return folder;
}

/**
 * Creates a {@link FirebaseStorageAccessorDriver} for Google Cloud Storage (Admin SDK).
 *
 * @returns A server-side storage accessor driver for Google Cloud Storage.
 *
 * @example
 * ```typescript
 * const driver = googleCloudStorageFirebaseStorageAccessorDriver();
 * ```
 */
export function googleCloudStorageFirebaseStorageAccessorDriver(): FirebaseStorageAccessorDriver {
  return {
    type: 'server',
    file: (storage: FirebaseStorage, path: StoragePath) => googleCloudStorageAccessorFile(storage as GoogleCloudStorage, path),
    folder: (storage: FirebaseStorage, path: StoragePath) => googleCloudStorageAccessorFolder(storage as GoogleCloudStorage, path)
  };
}
