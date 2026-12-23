import {
  firestoreModelIdentity,
  type CollectionReference,
  AbstractFirestoreDocument,
  AbstractFirestoreDocumentWithParent,
  snapshotConverterFunctions,
  firestoreString,
  firestoreDate,
  type FirestoreCollection,
  type UserRelatedById,
  type FirestoreContext,
  type SingleItemFirestoreCollection,
  type CollectionGroup,
  type FirestoreCollectionGroup,
  type UserRelated,
  copyUserRelatedDataAccessorFactoryFunction,
  firestoreUID
} from '@dereekb/firebase';
import { type GrantedReadRole } from '@dereekb/model';

/**
 * Firestore collections of the profile model group.
 *
 * @dbxModelGroup Profile
 */
export interface ProfileFirestoreCollections {
  profileCollection: ProfileFirestoreCollection;
  profilePrivateCollectionFactory: ProfilePrivateFirestoreCollectionFactory;
  profilePrivateCollectionGroup: ProfilePrivateFirestoreCollectionGroup;
}

export type ProfileTypes = typeof profileIdentity | typeof profilePrivateIdentity;

// MARK: Profile
export const profileIdentity = firestoreModelIdentity('profile', 'pr');

/**
 * A user's profile, keyed by the user's uid.
 *
 * @dbxModel
 * @dbxModelRead owner
 */
export interface Profile extends UserRelated, UserRelatedById {
  /**
   * Unique username.
   */
  username: string;
  /**
   * Last date the profile was updated at.
   */
  updatedAt: Date;
}

export type ProfileRoles = 'owner' | GrantedReadRole;

export class ProfileDocument extends AbstractFirestoreDocument<Profile, ProfileDocument, typeof profileIdentity> {
  get modelIdentity() {
    return profileIdentity;
  }
}

export const profileConverter = snapshotConverterFunctions<Profile>({
  fields: {
    uid: firestoreUID(),
    username: firestoreString({ default: '', defaultBeforeSave: null }),
    updatedAt: firestoreDate({ saveDefaultAsNow: true })
  }
});

export const profileAccessorFactory = copyUserRelatedDataAccessorFactoryFunction<Profile>();

export function profileCollectionReference(context: FirestoreContext): CollectionReference<Profile> {
  return context.collection(profileIdentity.collectionName);
}

export type ProfileFirestoreCollection = FirestoreCollection<Profile, ProfileDocument>;

export function profileFirestoreCollection(firestoreContext: FirestoreContext): ProfileFirestoreCollection {
  return firestoreContext.firestoreCollection({
    modelIdentity: profileIdentity,
    converter: profileConverter,
    accessorFactory: profileAccessorFactory,
    collection: profileCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new ProfileDocument(accessor, documentAccessor),
    firestoreContext
  });
}

// MARK: Profile Private
export const profilePrivateIdentity = firestoreModelIdentity(profileIdentity, 'profilePrivate', 'prp');

/**
 * Private profile data. Read and written only by the server.
 *
 * @dbxModel
 * @dbxModelServerOnly
 */
export interface ProfilePrivate {
  /**
   * Date the profile was created at.
   */
  createdAt: Date;
}

export type ProfilePrivateRoles = 'owner' | GrantedReadRole;

export class ProfilePrivateDocument extends AbstractFirestoreDocumentWithParent<Profile, ProfilePrivate, ProfilePrivateDocument, typeof profilePrivateIdentity> {
  get modelIdentity() {
    return profilePrivateIdentity;
  }
}

export const profilePrivateConverter = snapshotConverterFunctions<ProfilePrivate>({
  fields: {
    createdAt: firestoreDate({ saveDefaultAsNow: true })
  }
});

export function profilePrivateCollectionReferenceFactory(context: FirestoreContext): (profile: ProfileDocument) => CollectionReference<ProfilePrivate> {
  return (profile: ProfileDocument) => {
    return context.subcollection(profile.documentRef, profilePrivateIdentity.collectionName);
  };
}

export type ProfilePrivateFirestoreCollection = SingleItemFirestoreCollection<ProfilePrivate, Profile, ProfilePrivateDocument, ProfileDocument>;
export type ProfilePrivateFirestoreCollectionFactory = (parent: ProfileDocument) => ProfilePrivateFirestoreCollection;

export function profilePrivateFirestoreCollectionFactory(firestoreContext: FirestoreContext): ProfilePrivateFirestoreCollectionFactory {
  const factory = profilePrivateCollectionReferenceFactory(firestoreContext);

  return (parent: ProfileDocument) => {
    return firestoreContext.singleItemFirestoreCollection({
      modelIdentity: profilePrivateIdentity,
      converter: profilePrivateConverter,
      collection: factory(parent),
      makeDocument: (accessor, documentAccessor) => new ProfilePrivateDocument(accessor, documentAccessor),
      firestoreContext,
      parent
    });
  };
}

export function profilePrivateCollectionReference(context: FirestoreContext): CollectionGroup<ProfilePrivate> {
  return context.collectionGroup(profilePrivateIdentity.collectionName);
}

export type ProfilePrivateFirestoreCollectionGroup = FirestoreCollectionGroup<ProfilePrivate, ProfilePrivateDocument>;

export function profilePrivateFirestoreCollectionGroup(firestoreContext: FirestoreContext): ProfilePrivateFirestoreCollectionGroup {
  return firestoreContext.firestoreCollectionGroup({
    modelIdentity: profilePrivateIdentity,
    converter: profilePrivateConverter,
    queryLike: profilePrivateCollectionReference(firestoreContext),
    makeDocument: (accessor, documentAccessor) => new ProfilePrivateDocument(accessor, documentAccessor),
    firestoreContext
  });
}
