import { type Request } from 'express';
import { type VapiAiWebhookSecretToken, type VapiApiWebhookEventVerificationType } from '../vapiai.type';
import { type RawVapiAiWebhookEvent, type UntypedVapiAiWebhookEvent } from './webhook.vapiai';
import { isNotBlankString, type Maybe } from '@dereekb/util';
import { createHmac } from 'node:crypto';
import { VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN_ENV_VAR, VAPI_AI_WEBHOOK_SECRET_TOKEN_ENV_VAR, VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE_ENV_VAR } from './webhook.vapi.config';

export interface VapiApiWebhookEventVerificationConfig {
  /**
   * Secret token to use for verification.
   *
   * A blank value is treated as not provided.
   */
  readonly secret?: Maybe<VapiAiWebhookSecretToken>;
  /**
   * Secret token to use for HMAC verification.
   *
   * If not provided, defaults to secret. A blank value is treated as not provided.
   */
  readonly hmacSecret?: Maybe<VapiAiWebhookSecretToken>;
  /**
   * HMAC signature prefix
   *
   * Should match the prefix configured in the Vapi console
   */
  readonly signaturePrefix?: Maybe<string>;
  /**
   * Explicit verification type.
   *
   * If not provided, defaults to hmac if hmac secret is provided, else secret. A blank value is treated as not provided.
   */
  readonly verificationType?: Maybe<VapiApiWebhookEventVerificationType>;
}

export interface VapiAiWebhookEventVerificationResult {
  readonly valid: boolean;
  readonly event: UntypedVapiAiWebhookEvent;
}

/**
 * Function that verifies a VapiAi webhook event.
 */
export type VapiAiWebhookEventVerifier = (req: Request, rawBody: Buffer) => Promise<VapiAiWebhookEventVerificationResult>;

/**
 * Creates a verifier for Vapi AI webhook events.
 *
 * Supports secret token, HMAC SHA-256, and no-op verification modes based on the provided configuration.
 *
 * Fails closed: requests are only accepted without verification when the type is explicitly `none`.
 *
 * @param config - The verification configuration including secret tokens, verification type, and signature prefix.
 * @returns A VapiAiWebhookEventVerifier function that validates incoming webhook requests.
 * @throws {Error} If the verification type is unknown, or its secret is not set.
 */
export function vapiAiWebhookEventVerifier(config: VapiApiWebhookEventVerificationConfig): VapiAiWebhookEventVerifier {
  const { verificationType: inputVerificationType, secret: inputSecret, hmacSecret: inputHmacSecret, signaturePrefix: inputSignaturePrefix } = config;

  // an env file line such as "KEY=" sets an empty string, which must never be used as a key
  const secret = isNotBlankString(inputSecret) ? inputSecret : undefined;
  const hmacSecret = isNotBlankString(inputHmacSecret) ? inputHmacSecret : undefined;

  const verificationType = inputVerificationType?.trim() || (hmacSecret == null ? 'secret' : 'hmac'); // default to secret always, never default to none
  const secretToken = (verificationType === 'hmac' ? (hmacSecret ?? secret) : secret) ?? '';
  const signaturePrefix = inputSignaturePrefix ?? '';

  interface VerifyInput {
    readonly request: Request;
    readonly requestBodyString: string;
  }

  function verifyNone(_input: VerifyInput) {
    return true;
  }

  function verifySecret(input: VerifyInput) {
    const { request } = input;
    const headers = request.headers;
    const vapiSecret = headers['x-vapi-secret'];

    return vapiSecret === secretToken;
  }

  function verifyHmac(input: VerifyInput) {
    const { request, requestBodyString } = input;
    const headers = request.headers;
    const timestamp = headers['x-timestamp'];
    const vapiSignature = headers['x-signature'];

    const message = `${timestamp}.${requestBodyString}`;
    const hashForVerify = createHmac('sha256', secretToken).update(message).digest('hex');
    const signature = `${signaturePrefix}${hashForVerify}`;

    return vapiSignature === signature;
  }

  let verify: (input: VerifyInput) => boolean;

  switch (verificationType) {
    case 'hmac':
      verify = verifyHmac;
      break;
    case 'secret':
      verify = verifySecret;
      break;
    case 'none':
      verify = verifyNone;
      break;
    default:
      // the value is not printed, as it may be a secret set on the wrong key
      throw new Error(`Unknown Vapi.ai webhook verification type specified. ${VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE_ENV_VAR} must be "hmac" or "secret" ("none" turns verification off).`);
  }

  if (!secretToken && verificationType !== 'none') {
    const secretEnvVars = verificationType === 'hmac' ? `${VAPI_AI_WEBHOOK_HMAC_SECRET_TOKEN_ENV_VAR} or ${VAPI_AI_WEBHOOK_SECRET_TOKEN_ENV_VAR}` : VAPI_AI_WEBHOOK_SECRET_TOKEN_ENV_VAR;
    throw new Error(`No Vapi.ai webhook secret token specified for "${verificationType}" verification. Set ${secretEnvVars}.`);
  }

  return async (request: Request, _rawBody: Buffer) => {
    const requestBodyString = String(request.body);
    const valid = verify({ request, requestBodyString });
    const requestBody = JSON.parse(requestBodyString) as RawVapiAiWebhookEvent;

    const result: VapiAiWebhookEventVerificationResult = {
      valid,
      event: requestBody.message
    };

    return result;
  };
}
