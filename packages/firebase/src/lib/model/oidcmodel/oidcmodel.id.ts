import { type FirestoreModelId, type FirestoreModelKey } from '../../common';

/**
 * Document ID for an OidcEntry.
 *
 * NOTE: This id may include dashes or underscores, so this type is not compatable with TwoWayFlatFirestoreModelKey usage.
 *
 * For Client and Grant entries this is the id oidc-provider assigned. For tokens, codes, sessions and
 * interactions that id is a secret, so the document is stored under its SHA-256 hash instead.
 */
export type OidcEntryId = FirestoreModelId;

/**
 * Full Firestore model key path for an OidcEntry document.
 */
export type OidcEntryKey = FirestoreModelKey;
