import { describe, expect, it } from 'vitest';
import { applicationDefault } from 'firebase-admin/app';
import { fcmHttpV1Sender } from './fcm.http';
import { FcmApiErrorStatus } from './fcm';

const SMOKE_PROJECT_ID = process.env['FCM_SMOKE_PROJECT_ID'];

/**
 * Staging smoke test, skipped unless FCM_SMOKE_PROJECT_ID is set. Uses Application Default Credentials.
 *
 * A dry-run send to a bogus FID must come back as a parsed FCM error about the target, not an auth error.
 */
describe.skipIf(!SMOKE_PROJECT_ID)('fcmHttpV1Sender() smoke', () => {
  it('should get a parsed target error for a bogus FID on a dry run', async () => {
    const credential = applicationDefault();

    const sender = fcmHttpV1Sender({
      projectId: SMOKE_PROJECT_ID as string,
      quotaProjectId: SMOKE_PROJECT_ID,
      getAccessToken: () => credential.getAccessToken()
    });

    const [result] = await sender.send([{ fid: 'cBogusFidForSmokeTest00' }], { dryRun: true });
    expect(result.success).toBe(false);

    const code = result.success ? undefined : result.error.code;
    expect(code).not.toBe(FcmApiErrorStatus.UNAUTHENTICATED);
    expect(code).not.toBe(FcmApiErrorStatus.PERMISSION_DENIED);
  }, 30000);
});
