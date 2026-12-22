import { describe, it, expect } from 'vitest';
import { type Request } from 'express';
import { createHmac } from 'node:crypto';
import { type VapiApiWebhookEventVerificationType } from '../vapiai.type';
import { vapiAiWebhookEventVerifier, type VapiApiWebhookEventVerificationConfig } from './webhook.vapiai.verify';

const SECRET = 'shared-secret-value';
const HMAC_SECRET = 'hmac-secret-value';
const TIMESTAMP = '1700000000';
const BODY = JSON.stringify({ message: { type: 'hang' } });

function makeRequest(headers: Record<string, string> = {}): Request {
  return { headers, body: Buffer.from(BODY) } as unknown as Request;
}

function makeSignedRequest(key: string, signaturePrefix = ''): Request {
  const signature = createHmac('sha256', key).update(`${TIMESTAMP}.${BODY}`).digest('hex');
  return makeRequest({ 'x-timestamp': TIMESTAMP, 'x-signature': `${signaturePrefix}${signature}` });
}

async function isAccepted(config: VapiApiWebhookEventVerificationConfig, request: Request): Promise<boolean> {
  const { valid } = await vapiAiWebhookEventVerifier(config)(request, request.body as Buffer);
  return valid;
}

describe('vapiAiWebhookEventVerifier()', () => {
  it('returns the event of the request body', async () => {
    const request = makeRequest({ 'x-vapi-secret': SECRET });
    const result = await vapiAiWebhookEventVerifier({ secret: SECRET })(request, request.body as Buffer);
    expect(result).toEqual({ valid: true, event: { type: 'hang' } });
  });

  describe('secret verification', () => {
    it('is the default when only the shared secret is set', async () => {
      expect(await isAccepted({ secret: SECRET }, makeRequest({ 'x-vapi-secret': SECRET }))).toBe(true);
    });

    it('rejects a wrong or missing x-vapi-secret header', async () => {
      const config: VapiApiWebhookEventVerificationConfig = { secret: SECRET, verificationType: 'secret' };
      expect(await isAccepted(config, makeRequest({ 'x-vapi-secret': 'not-the-secret' }))).toBe(false);
      expect(await isAccepted(config, makeRequest())).toBe(false);
    });
  });

  describe('hmac verification', () => {
    it('is the default when the HMAC secret is set', async () => {
      const config: VapiApiWebhookEventVerificationConfig = { secret: SECRET, hmacSecret: HMAC_SECRET };
      expect(await isAccepted(config, makeSignedRequest(HMAC_SECRET))).toBe(true);
      expect(await isAccepted(config, makeRequest({ 'x-vapi-secret': SECRET }))).toBe(false);
    });

    it('rejects a wrong or missing signature', async () => {
      const config: VapiApiWebhookEventVerificationConfig = { hmacSecret: HMAC_SECRET, verificationType: 'hmac' };
      expect(await isAccepted(config, makeSignedRequest('not-the-secret'))).toBe(false);
      expect(await isAccepted(config, makeRequest())).toBe(false);
    });

    it('signs with the shared secret when no HMAC secret is set', async () => {
      expect(await isAccepted({ secret: SECRET, verificationType: 'hmac' }, makeSignedRequest(SECRET))).toBe(true);
    });

    it('requires the configured signature prefix', async () => {
      const config: VapiApiWebhookEventVerificationConfig = { hmacSecret: HMAC_SECRET, signaturePrefix: 'sha256=' };
      expect(await isAccepted(config, makeSignedRequest(HMAC_SECRET, 'sha256='))).toBe(true);
      expect(await isAccepted(config, makeSignedRequest(HMAC_SECRET))).toBe(false);
    });
  });

  describe('none', () => {
    it('accepts every request, but only when set explicitly', async () => {
      expect(await isAccepted({ verificationType: 'none' }, makeRequest())).toBe(true);
    });
  });

  describe.each(['', '   '])('blank value %j', (blank) => {
    it('is treated as an unset verification type', async () => {
      const config: VapiApiWebhookEventVerificationConfig = { hmacSecret: HMAC_SECRET, verificationType: blank as VapiApiWebhookEventVerificationType };
      expect(await isAccepted(config, makeRequest())).toBe(false);
      expect(await isAccepted(config, makeSignedRequest(HMAC_SECRET))).toBe(true);
    });

    it('is treated as an unset HMAC secret, so the shared secret is used', async () => {
      const config: VapiApiWebhookEventVerificationConfig = { secret: SECRET, hmacSecret: blank };
      expect(await isAccepted(config, makeSignedRequest(blank))).toBe(false);
      expect(await isAccepted(config, makeRequest({ 'x-vapi-secret': SECRET }))).toBe(true);
    });

    it('is refused as the only secret', () => {
      expect(() => vapiAiWebhookEventVerifier({ secret: blank, hmacSecret: blank })).toThrow('No Vapi.ai webhook secret token specified');
      expect(() => vapiAiWebhookEventVerifier({ secret: blank, hmacSecret: blank, verificationType: 'hmac' })).toThrow('No Vapi.ai webhook secret token specified');
    });
  });

  it.each(['placeholder', 'HMAC', 'toString'])('refuses the unknown verification type %j', (verificationType) => {
    expect(() => vapiAiWebhookEventVerifier({ secret: SECRET, hmacSecret: HMAC_SECRET, verificationType: verificationType as VapiApiWebhookEventVerificationType })).toThrow('VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE');
  });

  it('does not print an unknown verification type, which may be a misplaced secret', () => {
    expect(() => vapiAiWebhookEventVerifier({ secret: SECRET, verificationType: HMAC_SECRET as VapiApiWebhookEventVerificationType })).toThrow(expect.objectContaining({ message: expect.not.stringContaining(HMAC_SECRET) }));
  });

  it('refuses secret verification when only the HMAC secret is set', () => {
    // the shared secret would be empty, and an empty x-vapi-secret header would match it
    expect(() => vapiAiWebhookEventVerifier({ hmacSecret: HMAC_SECRET, verificationType: 'secret' })).toThrow('VAPI_AI_WEBHOOK_SECRET_TOKEN');
  });
});
