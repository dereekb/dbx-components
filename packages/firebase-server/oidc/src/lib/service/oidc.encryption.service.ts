import { type OidcEntryClientId } from '@dereekb/firebase';
import { Inject, Injectable } from '@nestjs/common';
import { OidcModuleConfig } from '../oidc.config';
import { createAesStringEncryptionProvider } from '@dereekb/nestjs';
import { filterUndefinedValues, selectiveFieldEncryptor, type SelectiveFieldEncryptor, type StringEncryptionProvider, type JsonSerializableObject } from '@dereekb/util';
import type { AdapterPayload } from 'oidc-provider';

// MARK: Encrypted Fields
/**
 * Adapter payload fields that hold a secret and are selectively encrypted at rest.
 *
 * - `client_secret`, `registration_access_token`: on Client entries.
 * - `jti`: the id oidc-provider uses for the entry. For a token, a code or a session that id IS the secret.
 * - `session`: on Interaction entries; holds the session cookie value.
 * - `deviceCode`, `parJti`: on Interaction entries; the ids of a DeviceCode and a PushedAuthorizationRequest.
 * - `returnTo`: on Interaction entries; a URL that contains the interaction id.
 * - `state`: on Session entries; an XSRF secret, and a URL that can contain an interaction id.
 */
export const OIDC_ENCRYPTED_PAYLOAD_FIELDS = ['client_secret', 'registration_access_token', 'jti', 'session', 'deviceCode', 'parJti', 'returnTo', 'state'] as const;

/**
 * Union of adapter payload field names that are selectively encrypted.
 */
export type OidcEncryptedPayloadField = (typeof OIDC_ENCRYPTED_PAYLOAD_FIELDS)[number];

// MARK: Client Payload
/**
 * Loosely-typed adapter payload with known sensitive fields.
 */
export interface OidcClientPayload {
  client_id: OidcEntryClientId;
  client_secret?: string;
  registration_access_token?: string;
  [key: string]: unknown;
}

/**
 * Selective field encryptor for oidc-provider adapter and client payloads.
 *
 * Both adapter payloads and client payloads share the same encrypted fields,
 * so a single encryptor type is used for both.
 */
export type OidcAdapterPayloadEncryptor = SelectiveFieldEncryptor<AdapterPayload, OidcEncryptedPayloadField>;

// MARK: Service
/**
 * Centralized encryption service for OIDC payload fields.
 *
 * Provides a single {@link StringEncryptionProvider} and pre-built selective field encryptors
 * for both the oidc-provider adapter payloads and client CRUD payloads. This avoids
 * duplicating encryption setup across {@link OidcService}, the adapter factory, and
 * the OIDC model server actions.
 */
@Injectable()
export class OidcEncryptionService {
  readonly provider: StringEncryptionProvider;
  readonly adapterPayloadEncryptor: OidcAdapterPayloadEncryptor;

  constructor(@Inject(OidcModuleConfig) config: OidcModuleConfig) {
    this.provider = createAesStringEncryptionProvider(config.jwksKeyConverterConfig.encryptionSecret);

    this.adapterPayloadEncryptor = selectiveFieldEncryptor<AdapterPayload, OidcEncryptedPayloadField>({
      provider: this.provider,
      fields: [...OIDC_ENCRYPTED_PAYLOAD_FIELDS]
    });
  }

  /**
   * Encrypts sensitive fields in an adapter payload and returns it as a {@link JsonSerializableObject}
   * suitable for storing directly in Firestore.
   *
   * @param payload - The adapter payload to encrypt.
   * @returns The encrypted payload as a JSON-serializable object.
   */
  encryptAdapterPayload(payload: AdapterPayload): JsonSerializableObject {
    const filtered = filterUndefinedValues(payload);
    return this.adapterPayloadEncryptor.encrypt(filtered);
  }

  /**
   * Decrypts sensitive fields in a Firestore-stored payload object back to an {@link AdapterPayload}.
   *
   * @param payload - The encrypted Firestore-stored payload.
   * @returns The decrypted adapter payload.
   */
  decryptAdapterPayload(payload: JsonSerializableObject): AdapterPayload {
    return this.adapterPayloadEncryptor.decrypt(payload as any);
  }
}
