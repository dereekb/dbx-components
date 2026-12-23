import { describe, it, expect } from 'vitest';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { Storage } from '@google-cloud/storage';
import { type StorageFilePurposeUploadPolicy } from '@dereekb/firebase';
import { firebaseServerActionsContext, googleCloudStorageAccessorFile } from '@dereekb/firebase-server';
import { createStorageFileSignedUploadUrlFactory, type StorageFileServerActionsContext } from './storagefile.action.server';

const TEST_BUCKET_ID = 'test-bucket';
const TEST_CONTENT_TYPE = 'application/pdf';
const TEST_POLICY: StorageFilePurposeUploadPolicy = {
  purpose: 'test',
  allowedMimeTypes: [TEST_CONTENT_TYPE],
  maxFileSizeBytes: 2048,
  buildUploadPath: ({ uid }) => `/uploads/u/${uid}/test.pdf`,
  requiresFilenameInput: false
};

// Signs offline with a throwaway key. This proves what the signature covers, not what Cloud Storage does with it.
describe('createStorageFileSignedUploadUrlFactory()', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the deprecation is about credentials from an untrusted source; this key is generated above
  const storage = new Storage({ projectId: 'test', credentials: { client_email: 'test@test.iam.gserviceaccount.com', private_key: privateKey } });

  const createSignedUploadUrl = createStorageFileSignedUploadUrlFactory({
    ...firebaseServerActionsContext(),
    storageService: { file: ({ pathString }: { readonly pathString: string }) => googleCloudStorageAccessorFile(storage, { bucketId: TEST_BUCKET_ID, pathString }) },
    storageFileSignedUploadPolicies: [TEST_POLICY]
  } as unknown as StorageFileServerActionsContext);

  async function signTestUpload() {
    const sign = await createSignedUploadUrl({ purpose: TEST_POLICY.purpose, contentType: TEST_CONTENT_TYPE, fileSizeBytes: 1 });
    return sign({ uid: 'user' });
  }

  /**
   * Checks the url's signature against a PUT that sends the given extension headers, as Cloud Storage does for a V2 signature.
   *
   * @param uploadUrl - The signed url.
   * @param extensionHeaders - The canonical `x-goog-` header lines of the request.
   * @returns True if the signature covers exactly that request.
   */
  function isSignatureValidForPut(uploadUrl: string, extensionHeaders: string): boolean {
    const { pathname, searchParams } = new URL(uploadUrl);
    const stringToSign = ['PUT', '', TEST_CONTENT_TYPE, searchParams.get('Expires'), `${extensionHeaders}${pathname}`].join('\n');
    return createVerify('RSA-SHA256')
      .update(stringToSign)
      .verify(publicKey, searchParams.get('Signature') as string, 'base64');
  }

  it('should return the content type and the size range as required headers', async () => {
    const { requiredHeaders, maxFileSizeBytes } = await signTestUpload();

    expect(requiredHeaders).toEqual({ 'content-type': TEST_CONTENT_TYPE, 'x-goog-content-length-range': '0,2048' });
    expect(maxFileSizeBytes).toBe(2048);
  });

  it('should sign the size range', async () => {
    const { uploadUrl } = await signTestUpload();

    expect(isSignatureValidForPut(uploadUrl, 'x-goog-content-length-range:0,2048\n')).toBe(true);
    expect(isSignatureValidForPut(uploadUrl, '')).toBe(false); // the header is left out
    expect(isSignatureValidForPut(uploadUrl, 'x-goog-content-length-range:0,4096\n')).toBe(false); // the header is changed
  });
});
