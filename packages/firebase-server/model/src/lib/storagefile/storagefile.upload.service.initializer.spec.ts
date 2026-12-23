import { describe, it, expect, vi } from 'vitest';
import { determineByFilePath, type FirebaseStorageAccessorFile, type StorageFileFirestoreCollection, UPLOADED_FILE_TOO_LARGE_ERROR_CODE } from '@dereekb/firebase';
import { type FirebaseServerStorageService } from '@dereekb/firebase-server';
import { type Maybe } from '@dereekb/util';
import { type StorageFileInitializeFromUploadServiceInitializer, storageFileInitializeFromUploadService, storageFileInitializeFromUploadServiceInitializerResultTransientFailure } from './storagefile.upload.service.initializer';

const TEST_FILE_TYPE = 'test';
const TEST_MAX_FILE_SIZE_BYTES = 1024;

describe('storageFileInitializeFromUploadService()', () => {
  describe('uploadPolicy', () => {
    async function initializeFile(size: number, uploadPolicy: Maybe<StorageFileInitializeFromUploadServiceInitializer['uploadPolicy']>) {
      const getBytes = vi.fn();
      const getMetadata = vi.fn().mockResolvedValue({ size });
      const file = { storagePath: { bucketId: 'bucket', pathString: '/uploads/u/user/test.pdf' }, getBytes, getMetadata } as unknown as FirebaseStorageAccessorFile;

      // the initializer's own result is not under test: a transient failure ends the call without any Firestore access
      const initialize = vi.fn().mockResolvedValue(storageFileInitializeFromUploadServiceInitializerResultTransientFailure(new Error('initialized')));

      const service = storageFileInitializeFromUploadService({
        storageService: {} as FirebaseServerStorageService,
        storageFileCollection: {} as StorageFileFirestoreCollection,
        initializer: [{ type: TEST_FILE_TYPE, determiner: determineByFilePath({ fileType: TEST_FILE_TYPE, match: { targetPath: ['uploads', 'u', true, true] } }), uploadPolicy, initialize }]
      });

      const result = await service.initializeFromUpload({ file });
      return { result, initialize, getBytes, getMetadata };
    }

    it('should permanently fail a file over the limit without initializing or loading it', async () => {
      const { result, initialize, getBytes } = await initializeFile(TEST_MAX_FILE_SIZE_BYTES + 1, { maxFileSizeBytes: TEST_MAX_FILE_SIZE_BYTES });

      expect(result.resultType).toBe('permanent_initializer_failure');
      expect(result.initializationError).toMatchObject({ details: { code: UPLOADED_FILE_TOO_LARGE_ERROR_CODE } });
      expect(initialize).not.toHaveBeenCalled();
      expect(getBytes).not.toHaveBeenCalled();
    });

    it('should initialize a file that is exactly at the limit', async () => {
      const { result, initialize } = await initializeFile(TEST_MAX_FILE_SIZE_BYTES, { maxFileSizeBytes: TEST_MAX_FILE_SIZE_BYTES });

      expect(result.resultType).toBe('initializer_error');
      expect(initialize).toHaveBeenCalledOnce();
    });

    it.each([undefined, null])('should not check the size when the initializer has no policy (%s)', async (uploadPolicy) => {
      const { initialize, getMetadata } = await initializeFile(TEST_MAX_FILE_SIZE_BYTES + 1, uploadPolicy);

      expect(initialize).toHaveBeenCalledOnce();
      expect(getMetadata).not.toHaveBeenCalled();
    });
  });
});
