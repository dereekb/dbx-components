import { describe, expect, it, vi } from 'vitest';
import type * as admin from 'firebase-admin';
import { fcmHttpV1Sender, fcmHttpV1SenderForFirebaseAdminApp, type FcmHttpV1Fetch, FCM_HTTP_V1_ERROR_DETAIL_TYPE } from './fcm.http';
import { FcmApiErrorStatus, FcmErrorCode, type FcmMessage, isFcmConfigurationError, isFcmTargetGoneError, isRetryableFcmError } from './fcm';

interface FakeResponseInput {
  readonly status?: number;
  readonly body?: unknown;
  readonly text?: string;
  readonly headers?: Record<string, string>;
}

function fakeResponse(input: FakeResponseInput = {}): Response {
  const status = input.status ?? 200;
  const text = input.text ?? JSON.stringify(input.body ?? { name: 'projects/p/messages/1' });
  const headers = new Headers(input.headers ?? {});
  return { ok: status >= 200 && status < 300, status, headers, text: async () => text } as unknown as Response;
}

function fcmErrorBody(status: string, errorCode?: string) {
  return { error: { code: 400, message: `${status} message`, status, details: errorCode ? [{ '@type': FCM_HTTP_V1_ERROR_DETAIL_TYPE, errorCode }] : [] } };
}

const FID_MESSAGE: FcmMessage = { fid: 'fid-1', data: { a: 'b' }, webpush: { notification: { title: 'Hi' } } };

function makeSender(fetchFn: FcmHttpV1Fetch, extra?: { readonly quotaProjectId?: string; readonly maxParallelRequests?: number; readonly timeoutMs?: number; readonly getAccessToken?: () => Promise<{ access_token: string; expires_in: number }> }) {
  const getAccessToken = extra?.getAccessToken ?? vi.fn(async () => ({ access_token: 'token-1', expires_in: 3600 }));
  const sender = fcmHttpV1Sender({ projectId: 'proj', getAccessToken, fetch: fetchFn, retryDelayMs: 0, quotaProjectId: extra?.quotaProjectId, maxParallelRequests: extra?.maxParallelRequests, timeoutMs: extra?.timeoutMs });
  return { sender, getAccessToken };
}

describe('fcmHttpV1Sender()', () => {
  describe('request', () => {
    it('should post the message to the v1 endpoint with the access token', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const { sender } = makeSender(fetchFn, { quotaProjectId: 'quota-proj' });
      const [result] = await sender.send([FID_MESSAGE]);

      expect(result).toEqual({ success: true, messageId: 'projects/p/messages/1' });
      expect(fetchFn).toHaveBeenCalledTimes(1);

      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe('https://fcm.googleapis.com/v1/projects/proj/messages:send');
      const headers = init.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer token-1');
      expect(headers['x-goog-user-project']).toBe('quota-proj');
      expect(JSON.parse(init.body as string)).toEqual({ message: { fid: 'fid-1', data: { a: 'b' }, webpush: { notification: { title: 'Hi' } } }, validate_only: false });
    });

    it('should send validate_only for a dry run', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const { sender } = makeSender(fetchFn);
      await sender.send([FID_MESSAGE], { dryRun: true });
      expect(JSON.parse(fetchFn.mock.calls[0][1].body as string).validate_only).toBe(true);
    });

    it('should serialize token targets as token', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const { sender } = makeSender(fetchFn);
      await sender.send([{ token: 'tok-1' }]);
      expect(JSON.parse(fetchFn.mock.calls[0][1].body as string).message).toEqual({ token: 'tok-1' });
    });

    it('should not send anything for no messages', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const { sender, getAccessToken } = makeSender(fetchFn);
      expect(await sender.send([])).toEqual([]);
      expect(getAccessToken).not.toHaveBeenCalled();
    });
  });

  describe('access token', () => {
    it('should fetch the token once for two sends', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const { sender, getAccessToken } = makeSender(fetchFn);
      await sender.send([FID_MESSAGE]);
      await sender.send([FID_MESSAGE]);
      expect(getAccessToken).toHaveBeenCalledTimes(1);
    });

    it('should refresh a token within 5 minutes of expiry', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const getAccessToken = vi.fn(async () => ({ access_token: 'short', expires_in: 120 }));
      const { sender } = makeSender(fetchFn, { getAccessToken });
      await sender.send([FID_MESSAGE]);
      await sender.send([FID_MESSAGE]);
      expect(getAccessToken).toHaveBeenCalledTimes(2);
    });

    it('should reject when the token cannot be loaded', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse());
      const { sender } = makeSender(fetchFn, {
        getAccessToken: async () => {
          throw new Error('no creds');
        }
      });
      await expect(sender.send([FID_MESSAGE])).rejects.toThrow('no creds');
    });
  });

  describe('errors', () => {
    it.each([FcmErrorCode.UNREGISTERED, FcmErrorCode.SENDER_ID_MISMATCH, FcmErrorCode.THIRD_PARTY_AUTH_ERROR])('should read the FcmError detail code %s', async (errorCode) => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse({ status: 400, body: fcmErrorBody('INVALID_ARGUMENT', errorCode) }));
      const { sender } = makeSender(fetchFn);
      const [result] = await sender.send([FID_MESSAGE]);
      expect(result.success).toBe(false);
      expect(!result.success && result.error.code).toBe(errorCode);
      expect(!result.success && result.error.httpStatus).toBe(400);
    });

    it.each([
      [404, FcmApiErrorStatus.NOT_FOUND],
      [401, FcmApiErrorStatus.UNAUTHENTICATED]
    ])('should fall back to the error status (%s)', async (status, errorStatus) => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse({ status, body: fcmErrorBody(errorStatus) }));
      const { sender } = makeSender(fetchFn);
      const [result] = await sender.send([FID_MESSAGE]);
      expect(!result.success && result.error.code).toBe(errorStatus);
    });

    it('should derive the code from the HTTP status for a non-JSON body', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse({ status: 429, text: 'Too many requests', headers: { 'Retry-After': '30' } }));
      const { sender } = makeSender(fetchFn);
      const [result] = await sender.send([FID_MESSAGE]);
      expect(!result.success && result.error.code).toBe(FcmErrorCode.QUOTA_EXCEEDED);
      expect(!result.success && result.error.retryAfter).toBe(30);
    });
  });

  describe('retries', () => {
    it('should retry a network error once, then report UNAVAILABLE', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => {
        throw new Error('socket hang up');
      });
      const { sender } = makeSender(fetchFn);
      const [result] = await sender.send([FID_MESSAGE]);
      expect(fetchFn).toHaveBeenCalledTimes(2);
      expect(!result.success && result.error.code).toBe(FcmErrorCode.UNAVAILABLE);
    });

    it('should report a timeout as UNAVAILABLE', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          })
      );
      const { sender } = makeSender(fetchFn, { timeoutMs: 5 });
      const [result] = await sender.send([FID_MESSAGE]);
      expect(fetchFn).toHaveBeenCalledTimes(2);
      expect(!result.success && result.error.code).toBe(FcmErrorCode.UNAVAILABLE);
    });

    it('should retry a 503 once', async () => {
      const fetchFn = vi
        .fn<FcmHttpV1Fetch>()
        .mockResolvedValueOnce(fakeResponse({ status: 503, body: fcmErrorBody('UNAVAILABLE', FcmErrorCode.UNAVAILABLE) }))
        .mockResolvedValueOnce(fakeResponse());
      const { sender } = makeSender(fetchFn);
      const [result] = await sender.send([FID_MESSAGE]);
      expect(fetchFn).toHaveBeenCalledTimes(2);
      expect(result.success).toBe(true);
    });

    it('should not retry a 400', async () => {
      const fetchFn = vi.fn<FcmHttpV1Fetch>(async () => fakeResponse({ status: 400, body: fcmErrorBody('INVALID_ARGUMENT', FcmErrorCode.INVALID_ARGUMENT) }));
      const { sender } = makeSender(fetchFn);
      await sender.send([FID_MESSAGE]);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });
  });

  describe('ordering and concurrency', () => {
    it('should return results in input order and stay within the cap', async () => {
      let inFlight = 0;
      let maxInFlight = 0;

      const fetchFn = vi.fn<FcmHttpV1Fetch>(async (_url, init) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        const fid = JSON.parse(init.body as string).message.fid as string;
        await new Promise((resolve) => setTimeout(resolve, fid === 'fid-0' ? 20 : 1));
        inFlight -= 1;
        return fakeResponse({ body: { name: `name-${fid}` } });
      });

      const { sender } = makeSender(fetchFn, { maxParallelRequests: 2 });
      const messages: FcmMessage[] = [0, 1, 2, 3, 4].map((i) => ({ fid: `fid-${i}` }));
      const results = await sender.send(messages);

      expect(results.map((x) => x.success && x.messageId)).toEqual(['name-fid-0', 'name-fid-1', 'name-fid-2', 'name-fid-3', 'name-fid-4']);
      expect(maxInFlight).toBeLessThanOrEqual(2);
    });
  });
});

describe('fcmHttpV1SenderForFirebaseAdminApp()', () => {
  function fakeApp(options: { projectId?: string; credential?: unknown }): admin.app.App {
    return { options } as unknown as admin.app.App;
  }

  const credential = { getAccessToken: async () => ({ access_token: 't', expires_in: 3600 }) };

  it('should use the app project id', () => {
    expect(() => fcmHttpV1SenderForFirebaseAdminApp(fakeApp({ projectId: 'p', credential }))).not.toThrow();
  });

  it('should fall back to the environment project id', () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'env-project');

    try {
      expect(() => fcmHttpV1SenderForFirebaseAdminApp(fakeApp({ credential }))).not.toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('should throw when there is no project id', () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', '');
    vi.stubEnv('GCLOUD_PROJECT', '');

    try {
      expect(() => fcmHttpV1SenderForFirebaseAdminApp(fakeApp({ credential }))).toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('should throw when the app has no credential', () => {
    expect(() => fcmHttpV1SenderForFirebaseAdminApp(fakeApp({ projectId: 'p' }))).toThrow();
  });
});

describe('fcm error predicates', () => {
  it('should classify gone, configuration and retryable codes', () => {
    expect(isFcmTargetGoneError(FcmErrorCode.UNREGISTERED)).toBe(true);
    expect(isFcmTargetGoneError(FcmApiErrorStatus.NOT_FOUND)).toBe(true);
    expect(isFcmTargetGoneError(FcmErrorCode.INVALID_ARGUMENT)).toBe(false);
    expect(isFcmConfigurationError(FcmErrorCode.THIRD_PARTY_AUTH_ERROR)).toBe(true);
    expect(isFcmConfigurationError(FcmApiErrorStatus.PERMISSION_DENIED)).toBe(true);
    expect(isRetryableFcmError(FcmErrorCode.QUOTA_EXCEEDED)).toBe(true);
    expect(isRetryableFcmError(FcmErrorCode.UNREGISTERED)).toBe(false);
  });
});
