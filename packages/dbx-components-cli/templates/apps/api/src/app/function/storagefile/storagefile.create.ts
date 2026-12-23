import { assertIsAdminInRequest, withApiDetails } from '@dereekb/firebase-server';
import { type APP_CODE_PREFIXCreateModelFunction } from '../function';
import {
  type CreateStorageFileParams,
  type InitializeAllStorageFilesFromUploadsParams,
  type InitializeAllStorageFilesFromUploadsResult,
  type InitializeStorageFileFromUploadParams,
  createStorageFileParamsType,
  initializeAllStorageFilesFromUploadsParamsType,
  initializeStorageFileFromUploadParamsType,
  onCallCreateModelResultWithDocs
} from '@dereekb/firebase';

export const storageFileCreate: APP_CODE_PREFIXCreateModelFunction<CreateStorageFileParams> = withApiDetails({
  inputType: createStorageFileParamsType,
  fn: async (request) => {
    const { nest, data } = request;

    await assertIsAdminInRequest(request);

    const createStorageFile = await nest.storageFileServerActions.createStorageFile(data);
    const result = await createStorageFile();

    return onCallCreateModelResultWithDocs(result);
  }
});

export const storageFileFromUpload: APP_CODE_PREFIXCreateModelFunction<InitializeStorageFileFromUploadParams> = withApiDetails({
  inputType: initializeStorageFileFromUploadParamsType,
  mcp: {
    // Destructive: replaces the resume / slot file and flags the previous one for delete.
    destructive: true
  },
  fn: async (request) => {
    const { nest, data } = request;

    // anyone is allowed to initialize a storage file from an upload, as they may be the ones who uploaded it
    // await assertIsAdminInRequest(request);

    const initializeStorageFileFromUpload = await nest.storageFileServerActions.initializeStorageFileFromUpload(data);
    const result = await initializeStorageFileFromUpload();

    return onCallCreateModelResultWithDocs(result);
  }
});

export const storageFileAllFromUpload: APP_CODE_PREFIXCreateModelFunction<InitializeAllStorageFilesFromUploadsParams, InitializeAllStorageFilesFromUploadsResult> = withApiDetails({
  inputType: initializeAllStorageFilesFromUploadsParamsType,
  mcp: {
    // Destructive: the admin bulk form of fromUpload, which replaces files.
    destructive: true
  },
  fn: async (request) => {
    const { nest, data } = request;

    await assertIsAdminInRequest(request);

    const initializeAllStorageFilesFromUploads = await nest.storageFileServerActions.initializeAllStorageFilesFromUploads(data);
    return initializeAllStorageFilesFromUploads();
  }
});
