import { describe, it, expect } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { type Request } from 'express';
import { VapiAiWebhookModule, vapiaiWebhookServiceConfigFactory } from './webhook.vapiai.module';
import { VapiAiWebhookService } from './webhook.vapiai.service';

function makeConfigService(env: Record<string, string>): ConfigService {
  return { get: (key: string) => env[key] } as unknown as ConfigService;
}

/**
 * Creates the webhook service the way an app does on startup.
 *
 * @param env - The environment variables of the app.
 * @returns The webhook service.
 */
async function startWebhookService(env: Record<string, string>): Promise<VapiAiWebhookService> {
  const module = await Test.createTestingModule({ imports: [VapiAiWebhookModule] })
    .overrideProvider(ConfigService)
    .useValue(makeConfigService(env))
    .compile();

  return module.get(VapiAiWebhookService);
}

describe('vapiaiWebhookServiceConfigFactory()', () => {
  it('reads the webhook environment variables', () => {
    const config = vapiaiWebhookServiceConfigFactory(
      makeConfigService({
        VAPI_AI_WEBHOOK_SECRET_TOKEN: 'shared',
        VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN: 'hmac',
        VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE: 'hmac',
        VAPI_AI_WEBHOOK_SIGNATURE_PREFIX: 'sha256='
      })
    );

    expect(config.webhookConfig).toEqual({ secret: 'shared', hmacSecret: 'hmac', verificationType: 'hmac', signaturePrefix: 'sha256=' });
  });

  it.each(['', '   '])('throws when both secrets are unset or blank (%j)', (blank) => {
    expect(() => vapiaiWebhookServiceConfigFactory(makeConfigService({}))).toThrow('No Vapi.ai webhook secret token specified');
    expect(() => vapiaiWebhookServiceConfigFactory(makeConfigService({ VAPI_AI_WEBHOOK_SECRET_TOKEN: blank, VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN: blank }))).toThrow('No Vapi.ai webhook secret token specified');
  });
});

describe('VapiAiWebhookModule', () => {
  it('starts with the values the .env template ships', async () => {
    await expect(startWebhookService({ VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN: 'placeholder', VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE: 'hmac' })).resolves.toBeInstanceOf(VapiAiWebhookService);
  });

  it('does not start with an unknown verification type', async () => {
    await expect(startWebhookService({ VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN: 'hmac-secret-value', VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE: 'placeholder' })).rejects.toThrow('VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE');
  });

  it('does not pass a forged event to the app when the verification type is blank', async () => {
    const service = await startWebhookService({ VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN: 'hmac-secret-value', VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE: '' });
    let handledCount = 0;

    service.configure({}, (x) => {
      x.handleHang(async () => {
        handledCount += 1;
      });
    });

    const body = Buffer.from(JSON.stringify({ message: { type: 'hang' } }));
    const result = await service.updateForWebhook({ headers: {}, body } as unknown as Request, body);

    expect(result.valid).toBe(false);
    expect(result.handled).toBe(false);
    expect(handledCount).toBe(0);
  });
});
