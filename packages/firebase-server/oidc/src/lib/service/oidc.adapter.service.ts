import type { Adapter, AdapterConstructor, AdapterPayload } from 'oidc-provider';
import { type OidcServerFirestoreCollections } from '../model';
import { OIDC_ENTRY_CLIENT_TYPE, type OidcEntry, type OidcEntryDocument, type OidcEntryId, type OidcEntryFirestoreCollection, type OidcEntryType, oidcEntriesByUserCodeQuery, oidcEntriesByUidQuery, oidcEntriesByGrantIdQuery, type FirebaseAuthOwnershipKey } from '@dereekb/firebase';
import { type Maybe, sha256Hex, type UnixDateTimeSecondsNumber, unixDateTimeSecondsNumberForNow, unixDateTimeSecondsNumberToDate } from '@dereekb/util';
import { type OidcEncryptionService } from './oidc.encryption.service';
import { safeToJsDate } from '@dereekb/date';

// MARK: Document Id
/**
 * Model types stored under the id oidc-provider uses. None of these ids is a secret:
 *
 * - `Client`: the public `client_id`.
 * - `Grant`: never accepted as a credential, and the key the grant list and grant revocation use.
 * - `ReplayDetection`: already a SHA-256 hash.
 *
 * Every other type is stored under a hash, including one a later oidc-provider version adds.
 */
export const OIDC_PLAIN_ID_MODEL_NAMES = ['Client', 'Grant', 'ReplayDetection'] as const;

const PLAIN_ID_MODELS: ReadonlySet<string> = new Set(OIDC_PLAIN_ID_MODEL_NAMES);

/**
 * Returns the Firestore document id for an oidc-provider entry.
 *
 * For a token, a code or a session, oidc-provider's id is the secret itself, so the entry is stored under its SHA-256 hash.
 *
 * @param type - The oidc-provider model type.
 * @param id - The id oidc-provider uses, e.g. the token's value.
 * @returns The document id.
 * @__NO_SIDE_EFFECTS__
 */
export function oidcEntryDocumentId(type: OidcEntryType, id: string): OidcEntryId {
  return PLAIN_ID_MODELS.has(type) ? id : sha256Hex(id);
}

// COMPAT: the shape of a generated id. Keeps a JWT access token, which has dots and is never stored, out of the legacy lookup.
const LEGACY_ENTRY_ID_REGEX = /^[\w-]{21,43}$/;

// MARK: Adapter
/**
 * Model types that support grantId-based revocation.
 */
export const GRANTABLE_MODEL_NAMES = ['AccessToken', 'AuthorizationCode', 'RefreshToken', 'DeviceCode', 'BackchannelAuthenticationRequest'] as const;

export type GrantableModelName = (typeof GRANTABLE_MODEL_NAMES)[number];

const GRANTABLE_MODELS: ReadonlySet<string> = new Set(GRANTABLE_MODEL_NAMES);

/**
 * Creates an oidc-provider adapter constructor backed by Firestore via {@link OidcServerFirestoreCollections}.
 *
 * All model types are stored in a single collection, discriminated by the `type` field.
 * A type whose id is a secret (tokens, codes, sessions, interactions) is stored under a hash of that id,
 * see {@link oidcEntryDocumentId}. The payload fields that hold or repeat a secret are encrypted via the
 * {@link OidcEncryptionService}, see `OIDC_ENCRYPTED_PAYLOAD_FIELDS`.
 *
 * @param collections - Firestore collection access for adapter entries.
 * @param encryptionService - Encryption service for sensitive payload fields.
 * @returns An oidc-provider adapter constructor backed by Firestore.
 *
 * @example
 * ```ts
 * const adapter = createAdapterFactory(collections, encryptionService);
 * new Provider('issuer', { adapter });
 * ```
 */
export function createAdapterFactory(collections: OidcServerFirestoreCollections, encryptionService: OidcEncryptionService): AdapterConstructor {
  class FirestoreAdapter implements Adapter {
    private readonly collection: OidcEntryFirestoreCollection;

    constructor(readonly name: string) {
      this.collection = collections.oidcEntryCollection;
    }

    async upsert(id: string, payload: AdapterPayload, expiresIn: UnixDateTimeSecondsNumber): Promise<void> {
      // Set ownership key for Client entries so firestore rules can restrict reads by owner.
      // The firestoreOwnerKey is passed through the payload metadata by OidcClientService.
      const o: Maybe<FirebaseAuthOwnershipKey> = this.name === OIDC_ENTRY_CLIENT_TYPE ? (payload['firestoreOwnerKey'] as string | undefined) : undefined;

      // oidc-provider uses `accountId` as the user identifier on Grant, AccessToken,
      // RefreshToken, etc. — `payload.uid` is only populated on Session/Interaction.
      // Fall back to `accountId` so the indexed `uid` column works for all entry types.
      const uid = payload.uid ?? payload.accountId;

      // oidc-provider stores the OAuth client id as `clientId` on every grantable
      // model (Grant, AccessToken, RefreshToken, AuthorizationCode, DeviceCode, etc.).
      // Client entries themselves use `client_id` in the payload, so we read both.
      const clientId = payload.clientId ?? payload.client_id;

      // Derive a stable `createdAt` from the payload so it survives upserts
      // (e.g. `consume`). Grant/AccessToken/RefreshToken/AuthorizationCode all
      // inherit `iat` (epoch seconds) from BaseToken; Client entries use
      // `created_at` (ISO string).
      const iat = payload.iat;
      const createdAtIso = payload['created_at'] as string | undefined;
      let createdAt: Maybe<Date>;

      if (typeof iat === 'number') {
        createdAt = unixDateTimeSecondsNumberToDate(iat);
      } else if (createdAtIso) {
        createdAt = safeToJsDate(createdAtIso);
      }

      const data: OidcEntry = {
        type: this.name,
        payload: encryptionService.encryptAdapterPayload(payload),
        o,
        uid,
        grantId: payload.grantId,
        clientId,
        userCode: payload.userCode,
        consumed: payload.consumed as number | undefined,
        ...(createdAt ? { createdAt } : undefined),
        ...(expiresIn ? { expiresAt: unixDateTimeSecondsNumberToDate(unixDateTimeSecondsNumberForNow() + expiresIn) } : undefined)
      };

      await this._documentForId(id).accessor.set(data, { merge: true });
    }

    async find(id: string): Promise<AdapterPayload | undefined> {
      const data = (await this._documentForId(id).snapshotData()) ?? (await this._moveLegacyEntry(id));
      return data?.type === this.name ? this._toPayload(data) : undefined;
    }

    async findByUserCode(userCode: string): Promise<AdapterPayload | undefined> {
      const results = await this.collection.query(oidcEntriesByUserCodeQuery(this.name, userCode)).getDocs();
      return results.empty ? undefined : this._toPayload(results.docs[0].data());
    }

    async findByUid(uid: string): Promise<AdapterPayload | undefined> {
      const results = await this.collection.query(oidcEntriesByUidQuery(this.name, uid)).getDocs();
      return results.empty ? undefined : this._toPayload(results.docs[0].data());
    }

    async consume(id: string): Promise<void> {
      const now = unixDateTimeSecondsNumberForNow();
      const doc = this._documentForId(id);
      const snapshot = await doc.accessor.get();
      const data = snapshot.data();

      if (data) {
        const payload = encryptionService.decryptAdapterPayload(data.payload);
        payload.consumed = now;

        await doc.accessor.set({ consumed: now, payload: encryptionService.encryptAdapterPayload(payload) } as Partial<OidcEntry>, { merge: true });
      }
    }

    async destroy(id: string): Promise<void> {
      await this._documentForId(id).accessor.delete();
    }

    async revokeByGrantId(grantId: string): Promise<void> {
      if (GRANTABLE_MODELS.has(this.name)) {
        const results = await this.collection.query(oidcEntriesByGrantIdQuery(this.name, grantId)).getDocs();

        if (!results.empty) {
          await Promise.all(
            results.docs.map((snapshot) => {
              const doc = this.collection.documentAccessor().loadDocumentForId(snapshot.id);
              return doc.accessor.delete();
            })
          );
        }
      }
    }

    private _documentForId(id: string): OidcEntryDocument {
      return this.collection.documentAccessor().loadDocumentForId(oidcEntryDocumentId(this.name, id));
    }

    /**
     * Moves an entry an earlier version stored under its raw id to its hashed id, and returns it.
     *
     * COMPAT: remove once every app has run this version for longer than its refresh token and session lifetimes.
     *
     * @param id - The id oidc-provider uses.
     * @returns The entry now stored under the hashed id, or undefined when there is none.
     */
    private async _moveLegacyEntry(id: string): Promise<Maybe<OidcEntry>> {
      let result: Maybe<OidcEntry>;

      if (!PLAIN_ID_MODELS.has(this.name) && LEGACY_ENTRY_ID_REGEX.test(id)) {
        result = await this.collection.firestoreContext.runTransaction(async (transaction) => {
          const documentAccessor = this.collection.documentAccessorForTransaction(transaction);
          const document = documentAccessor.loadDocumentForId(oidcEntryDocumentId(this.name, id));
          const legacyDocument = documentAccessor.loadDocumentForId(id);
          const [data, legacyData] = await Promise.all([document.snapshotData(), legacyDocument.snapshotData()]);

          // a parallel request may have moved the entry since the read that missed
          let entry: Maybe<OidcEntry> = data;

          if (data == null && legacyData?.type === this.name) {
            const payload = encryptionService.decryptAdapterPayload(legacyData.payload);

            // SECURITY: `id` may be the document id of a hashed entry, read from a copy of the database.
            // Only an entry whose own payload names this id was stored under it.
            if (payload.jti === id) {
              entry = { ...legacyData, payload: encryptionService.encryptAdapterPayload(payload) };

              // a new document, not a merge over the old one, which would keep the plaintext fields
              await document.accessor.set(entry);
              await legacyDocument.accessor.delete();
            }
          }

          return entry;
        });
      }

      return result;
    }

    /**
     * Converts a Firestore document into an oidc-provider payload,
     * returning `undefined` if the entry has expired.
     *
     * @param data - The Firestore document data to convert.
     * @returns The decrypted adapter payload, or undefined if the entry has expired.
     */
    private _toPayload(data: OidcEntry): AdapterPayload | undefined {
      let expiresDate: Date | undefined;
      if (data.expiresAt) {
        expiresDate = data.expiresAt instanceof Date ? data.expiresAt : (data.expiresAt as { toDate(): Date }).toDate();
      }
      const isExpired = expiresDate != null && expiresDate < new Date();
      return isExpired ? undefined : encryptionService.decryptAdapterPayload(data.payload);
    }
  }

  return FirestoreAdapter;
}
