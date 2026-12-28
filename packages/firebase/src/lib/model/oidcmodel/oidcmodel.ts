import { type JsonSerializableObject, type SuggestedString, type Maybe } from '@dereekb/util';
import {
  AbstractFirestoreDocument,
  type CollectionReference,
  type FirestoreCollection,
  type FirestoreContext,
  firestoreModelIdentity,
  snapshotConverterFunctions,
  optionalFirestoreDate,
  optionalFirestoreNumber,
  optionalFirestoreString,
  firestoreString,
  type FirebaseAuthOwnershipKey,
  firestorePassThroughField,
  type FirebaseAuthUserId
} from '../../common';
import { type GrantedDeleteRole, type GrantedReadRole, type GrantedUpdateRole } from '@dereekb/model';

/**
 * Union of model identity types used in the OIDC function map.
 */
export type OidcModelTypes = typeof oidcEntryIdentity;

/**
 * Abstract class providing access to all oidc-related Firestore collections.
 *
 * Implementations provide concrete collection instances wired to a specific {@link FirestoreContext}.
 * Used by both client and server code to access oidc model documents.
 *
 * @see `OidcModelServerActions` in `@dereekb/firebase-server/oidc` for server-side action processing
 *
 * @dbxModelGroup OidcModel
 */
export abstract class OidcModelFirestoreCollections {
  abstract readonly oidcEntryCollection: OidcEntryFirestoreCollection;
}

// MARK: Identity
/**
 * Firestore model identity for {@link OidcEntry} documents.
 *
 * Collection name: `oidcEntry`, short code: `oidc_e`.
 */
export const oidcEntryIdentity = firestoreModelIdentity('oidcEntry', 'oidc_e');

// MARK: Adapter Entry Type
/**
 * Known oidc-provider model types stored in the adapter collection.
 *
 * Used as the discriminator in the {@link OidcEntry.type} field.
 *
 * `DbxCliTokenClaim` is the one entry type NOT owned by oidc-provider: it is written directly by
 * the CLI-token mint endpoint rather than through the adapter, reusing this collection for its
 * `consumed` / `expiresAt` columns and its at-rest payload encryption.
 */
export type OidcEntryType = SuggestedString<
  'Session' | 'AccessToken' | 'AuthorizationCode' | 'RefreshToken' | 'DeviceCode' | 'ClientCredentials' | 'Client' | 'InitialAccessToken' | 'RegistrationAccessToken' | 'Interaction' | 'ReplayDetection' | 'PushedAuthorizationRequest' | 'Grant' | 'BackchannelAuthenticationRequest' | 'DbxCliTokenClaim'
>;

/**
 * Type value for Client adapter entries.
 */
export const OIDC_ENTRY_CLIENT_TYPE: OidcEntryType = 'Client';

/**
 * Type value for the pending CLI-token handoff entries written by `POST /oidc/cli-token`.
 *
 * Not an oidc-provider model: the entry holds a one-time claim code's payload until
 * `POST /oidc/cli-token/claim` consumes it (transactionally, by setting `consumed`), or until
 * `expiresAt` passes. Stored here so it inherits the collection's TTL columns and the adapter's
 * encryption-at-rest conventions instead of needing a new collection.
 */
export const OIDC_ENTRY_CLI_TOKEN_CLAIM_TYPE: OidcEntryType = 'DbxCliTokenClaim';

// MARK: Types
/**
 * oidc-provider adapter entry stored in Firestore.
 *
 * All oidc-provider model types (Session, AccessToken, Client, etc.) are stored in a single collection,
 * discriminated by the {@link type} field. The full oidc-provider payload is serialized as JSON in
 * the {@link payload} field. Fields within the payload that hold a client secret or a secret id (e.g.
 * `client_secret`, or the `jti` of a token) are encrypted at rest.
 *
 * The {@link o} ownership field enables Firestore security rules to restrict reads to the owning user
 * (used primarily for Client entries so users can query their own registered OAuth clients).
 *
 * @dbxModel
 * @dbxModelRead permissions
 * @dbxModelArchetype reference-registry hasChildren=false,hasInheritance=false
 */
export interface OidcEntry {
  /**
   * The oidc-provider model type (e.g., 'Session', 'AccessToken', 'Client').
   *
   * @dbxModelVariable type
   */
  type: OidcEntryType;
  /**
   * Serialized JSON of the full oidc-provider AdapterPayload.
   *
   * The payload structure varies by model type. Sensitive fields may be
   * selectively encrypted (prefixed with `$`) when encryption is configured.
   *
   * @dbxModelVariable payload
   */
  payload: JsonSerializableObject;
  /**
   * Ownership key for Firestore security rules.
   *
   * Set to the Firebase Auth UID of the user who created this entry.
   * Used primarily on Client entries to allow users to query their own OAuth clients.
   *
   * @dbxModelVariable ownerKey
   */
  o?: Maybe<FirebaseAuthOwnershipKey>;
  /**
   * User identifier. Extracted from the payload for indexed queries.
   *
   * @dbxModelVariable uid
   */
  uid?: Maybe<FirebaseAuthUserId>;
  /**
   * Grant identifier for revocation support. Extracted from the payload for indexed queries.
   *
   * @dbxModelVariable grantId
   */
  grantId?: Maybe<string>;
  /**
   * OAuth client identifier. Extracted from the payload for indexed queries
   * (e.g. listing or revoking every grant/token issued to a particular client).
   *
   * @dbxModelVariable clientId
   */
  clientId?: Maybe<string>;
  /**
   * User code for device flow. Extracted from the payload for indexed queries.
   *
   * @dbxModelVariable userCode
   */
  userCode?: Maybe<string>;
  /**
   * Epoch timestamp when this entry was consumed. Extracted from the payload for indexed queries.
   *
   * @dbxModelVariable consumedAt
   */
  consumed?: Maybe<number>;
  /**
   * When this entry was created. Derived from `payload.iat` on grantable
   * tokens (AccessToken, RefreshToken, AuthorizationCode, Grant, etc.) and
   * from `payload.created_at` on Client entries.
   *
   * Enables Firestore-level `orderBy` and date-range queries (e.g. "grants
   * issued in the last 7 days") without parsing the payload.
   *
   * @dbxModelVariable createdAt
   */
  createdAt?: Maybe<Date>;
  /**
   * When this entry expires.
   *
   * @dbxModelVariable expiresAt
   */
  expiresAt?: Maybe<Date>;
}

export type OidcEntryRoles = GrantedReadRole | GrantedUpdateRole | GrantedDeleteRole;

/**
 * Firestore document wrapper for {@link OidcEntry}.
 */
export class OidcEntryDocument extends AbstractFirestoreDocument<OidcEntry, OidcEntryDocument, typeof oidcEntryIdentity> {
  get modelIdentity() {
    return oidcEntryIdentity;
  }
}

// MARK: Converter
/**
 * Firestore snapshot converter for {@link OidcEntry} documents.
 */
export const oidcEntryConverter = snapshotConverterFunctions<OidcEntry>({
  fields: {
    type: firestoreString<OidcEntryType>({ default: 'unknown' }),
    payload: firestorePassThroughField(),
    o: optionalFirestoreString(),
    uid: optionalFirestoreString(),
    grantId: optionalFirestoreString(),
    clientId: optionalFirestoreString(),
    userCode: optionalFirestoreString(),
    consumed: optionalFirestoreNumber(),
    createdAt: optionalFirestoreDate(),
    expiresAt: optionalFirestoreDate()
  }
});

// MARK: Collection
/**
 * Typed Firestore collection for {@link OidcEntry} documents.
 */
export type OidcEntryFirestoreCollection = FirestoreCollection<OidcEntry, OidcEntryDocument>;

/**
 * Configuration for creating an {@link OidcEntryFirestoreCollection}.
 */
export interface OidcEntryFirestoreCollectionConfig {
  readonly firestoreContext: FirestoreContext;
}

/**
 * Returns the Firestore {@link CollectionReference} for {@link OidcEntry} documents.
 *
 * @param context - The Firestore context to use.
 * @returns The CollectionReference for OidcEntry documents.
 */
export function oidcEntryCollectionReference(context: FirestoreContext): CollectionReference<OidcEntry> {
  return context.collection(oidcEntryIdentity.collectionName);
}

/**
 * Creates an {@link OidcEntryFirestoreCollection} from the given configuration.
 *
 * @param config - The Firestore context and collection configuration.
 * @returns A configured OidcEntryFirestoreCollection.
 */
export function oidcEntryFirestoreCollection(config: OidcEntryFirestoreCollectionConfig): OidcEntryFirestoreCollection {
  const { firestoreContext } = config;

  return firestoreContext.firestoreCollection({
    modelIdentity: oidcEntryIdentity,
    converter: oidcEntryConverter,
    collection: oidcEntryCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new OidcEntryDocument(accessor, documentAccessor),
    firestoreContext
  });
}
