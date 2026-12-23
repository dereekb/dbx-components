import { assertFails, assertSucceeds, readFirestoreRulesFile } from '@dereekb/firebase/test';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { type FirebaseStorage, ref, uploadBytes, type UploadResult } from 'firebase/storage';
import { USER_AVATAR_UPLOADS_MAX_FILE_SIZE_BYTES, userAvatarUploadsFilePath } from 'FIREBASE_COMPONENTS_NAME';

const OWNER_UID = 'rulestestowner';
const OTHER_UID = 'rulestestother';

describe('storage.rules', () => {
  let environment: RulesTestEnvironment;

  beforeAll(async () => {
    environment = await initializeTestEnvironment({
      projectId: 'API_APP_NAME-storage-rules-test',
      storage: { rules: readFirestoreRulesFile({ from: import.meta.url, fileName: 'storage.rules' }) }
    });
  });

  afterAll(async () => {
    await environment.cleanup();
  });

  describe('/uploads/u/{uid}/avatar.img', () => {
    function uploadOwnerAvatar(input: { readonly asUid: string; readonly size: number; readonly contentType: string }): Promise<UploadResult> {
      const storage = environment.authenticatedContext(input.asUid).storage() as unknown as FirebaseStorage;
      return uploadBytes(ref(storage, userAvatarUploadsFilePath(OWNER_UID)), new Uint8Array(input.size), { contentType: input.contentType });
    }

    it('should allow a user to upload their own image', async () => {
      await assertSucceeds(uploadOwnerAvatar({ asUid: OWNER_UID, size: 1024, contentType: 'image/png' }));
    });

    it('should deny an image over the size limit', async () => {
      await assertFails(uploadOwnerAvatar({ asUid: OWNER_UID, size: USER_AVATAR_UPLOADS_MAX_FILE_SIZE_BYTES + 1, contentType: 'image/png' }));
    });

    it('should deny a file that is not an image', async () => {
      await assertFails(uploadOwnerAvatar({ asUid: OWNER_UID, size: 1024, contentType: 'text/plain' }));
    });

    it("should deny uploading another user's avatar", async () => {
      await assertFails(uploadOwnerAvatar({ asUid: OTHER_UID, size: 1024, contentType: 'image/png' }));
    });
  });
});
