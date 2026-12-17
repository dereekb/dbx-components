import admin from 'firebase-admin';
import { type Firestore } from '@google-cloud/firestore';
import { type TestFirestoreContextFactory, makeTestingFirestoreDrivers, type TestFirestoreContext, TestFirestoreContextFixture, type TestFirestoreInstance, makeTestingFirebaseStorageDrivers, type TestFirebaseStorageContext, type TestFirebaseStorageInstance } from '@dereekb/firebase/test';
import { AbstractTestContextFixture, type BuildTestsWithContextFunction, testContextBuilder, type TestContextFactory, type TestContextFixture, useTestContextFixture } from '@dereekb/util/test';
import { googleCloudFirebaseStorageDrivers, googleCloudFirestoreDrivers, googleCloudStorageFromFirebaseAdminStorage } from '@dereekb/firebase-server';
import { GoogleCloudTestFirestoreInstance } from '../firestore/firestore';
import { generateNewProjectId, isAdminEnvironmentInitialized } from './firebase';
import { cachedGetter } from '@dereekb/util';
import { type FirebaseAdminCloudFunctionWrapper, type FirebaseAdminCloudFunctionWrapperSource } from './firebase.function';
import { type Storage as GoogleCloudStorage } from '@google-cloud/storage';
import { GoogleCloudTestFirebaseStorageInstance } from '../storage/storage';
import { type Auth, getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { deleteApp, type App } from 'firebase-admin/app';

/**
 * Configuration for creating a {@link FirebaseAdminTestContextInstance}.
 *
 * Currently empty but exists as an extension point for future per-test configuration.
 */
export interface FirebaseAdminTestConfig {}

/**
 * Provides access to all Firebase Admin services needed during testing.
 *
 * Implementations expose the Admin app, authentication, Firestore, and Cloud Storage
 * along with their corresponding test driver instances and contexts. Also extends
 * {@link FirebaseAdminCloudFunctionWrapperSource} for wrapping Cloud Functions in tests.
 */
export interface FirebaseAdminTestContext extends FirebaseAdminCloudFunctionWrapperSource {
  readonly app: App;
  readonly auth: Auth;
  readonly firestore: Firestore;
  readonly firestoreInstance: TestFirestoreInstance;
  readonly firestoreContext: TestFirestoreContext;
  readonly storage: GoogleCloudStorage;
  readonly storageInstance: TestFirebaseStorageInstance;
  readonly storageContext: TestFirebaseStorageContext;
}

/**
 * Test fixture that implements {@link FirebaseAdminTestContext} by forwarding all property access
 * to the underlying {@link FirebaseAdminTestContextInstance}.
 *
 * Used with {@link firebaseAdminTestBuilder} to provide a stable reference that persists across
 * the setup/teardown lifecycle while the inner instance is created and destroyed per test suite.
 */
export class FirebaseAdminTestContextFixture extends AbstractTestContextFixture<FirebaseAdminTestContextInstance> implements FirebaseAdminTestContext {
  // MARK: FirebaseAdminTestContext (Forwarded)
  get app(): App {
    return this.instance.app;
  }

  get auth(): Auth {
    return this.instance.auth;
  }

  get firestore(): Firestore {
    return this.instance.firestore;
  }

  get firestoreInstance(): TestFirestoreInstance {
    return this.instance.firestoreInstance;
  }

  get firestoreContext(): TestFirestoreContext {
    return this.instance.firestoreContext;
  }

  get storage(): GoogleCloudStorage {
    return this.instance.storage;
  }

  get storageInstance(): TestFirebaseStorageInstance {
    return this.instance.storageInstance;
  }

  get storageContext(): TestFirebaseStorageContext {
    return this.instance.storageContext;
  }

  get fnWrapper() {
    return this.instance.fnWrapper;
  }
}

// MARK: FirebaseAdminTestBuilder
/**
 * Wraps a `firebase-admin` {@link App} and lazily creates test driver instances
 * for Firestore and Cloud Storage.
 *
 * Each instance initializes its own Admin app with a unique project ID, ensuring test isolation
 * when running against Firebase emulators. The Firestore and Storage test instances are created
 * on first access via {@link cachedGetter} so they are only allocated when actually needed.
 *
 * @throws Error if {@link fnWrapper} is accessed, since Cloud Function wrapping requires a
 * subclass (such as one provided by `firebase-functions-test`).
 */
export class FirebaseAdminTestContextInstance implements FirebaseAdminTestContext {
  readonly getTestFirestoreInstance = cachedGetter(() => {
    const drivers = makeTestingFirestoreDrivers(googleCloudFirestoreDrivers());
    return new GoogleCloudTestFirestoreInstance(drivers, this.firestore);
  });

  readonly getTestFirebaseStorageInstance = cachedGetter(() => {
    const drivers = makeTestingFirebaseStorageDrivers(googleCloudFirebaseStorageDrivers());

    const defaultBucketId = this.app.options.storageBucket;
    return new GoogleCloudTestFirebaseStorageInstance(drivers, this.storage, defaultBucketId);
  });

  constructor(readonly app: App) {}

  get auth(): Auth {
    return getAuth(this.app);
  }

  get firestore(): Firestore {
    return getFirestore(this.app);
  }

  get firestoreInstance(): TestFirestoreInstance {
    return this.getTestFirestoreInstance();
  }

  get firestoreContext(): TestFirestoreContext {
    return this.firestoreInstance.firestoreContext;
  }

  get storage(): GoogleCloudStorage {
    return googleCloudStorageFromFirebaseAdminStorage(getStorage(this.app));
  }

  get storageInstance(): TestFirebaseStorageInstance {
    return this.getTestFirebaseStorageInstance();
  }

  get storageContext(): TestFirebaseStorageContext {
    return this.storageInstance.storageContext;
  }

  get fnWrapper(): FirebaseAdminCloudFunctionWrapper {
    throw new Error('wrapCloudFunction is unsupported by this type.');
  }
}

/**
 * Base class for child test context instances that extend a {@link FirebaseAdminTestContextInstance}.
 *
 * Forwards all {@link FirebaseAdminTestContext} properties to the `parent` instance, allowing
 * subclasses to layer additional behavior (e.g., Cloud Function wrapping, custom auth setup)
 * while reusing the parent's Admin app and emulator connections.
 *
 * @typeParam F - The parent instance type, defaults to {@link FirebaseAdminTestContextInstance}.
 */
export abstract class AbstractFirebaseAdminTestContextInstanceChild<F extends FirebaseAdminTestContextInstance = FirebaseAdminTestContextInstance> implements FirebaseAdminTestContext {
  constructor(readonly parent: F) {}

  // MARK: FirebaseAdminTestContext (Forwarded)
  get app(): App {
    return this.parent.app;
  }

  get auth(): Auth {
    return this.parent.auth;
  }

  get firestore(): Firestore {
    return this.parent.firestore;
  }

  get firestoreInstance(): TestFirestoreInstance {
    return this.parent.firestoreInstance;
  }

  get firestoreContext(): TestFirestoreContext {
    return this.parent.firestoreContext;
  }

  get storage(): GoogleCloudStorage {
    return this.parent.storage;
  }

  get storageInstance(): TestFirebaseStorageInstance {
    return this.parent.storageInstance;
  }

  get storageContext(): TestFirebaseStorageContext {
    return this.parent.storageContext;
  }

  get fnWrapper(): FirebaseAdminCloudFunctionWrapper {
    return this.parent.fnWrapper;
  }
}

/**
 * A TestContextBuilderFunction for building firebase test context factories using firebase-admin.
 *
 * This can be used to easily build a testing context that sets up RulesTestEnvironment for tests that sets itself up and tears itself down.
 */
export const firebaseAdminTestBuilder = testContextBuilder<FirebaseAdminTestContextInstance, FirebaseAdminTestContextFixture, FirebaseAdminTestConfig>({
  buildConfig: (input?: Partial<FirebaseAdminTestConfig>) => {
    const config: FirebaseAdminTestConfig = {
      ...input
    };

    return config;
  },
  buildFixture: () => new FirebaseAdminTestContextFixture(),
  setupInstance: async (_config) => {
    if (!isAdminEnvironmentInitialized()) {
      throw new Error('Call initFirebaseAdminTestEnvironment() from @dereekb/firebase-server was not called before using adminFirebaseTestBuilder().');
    }

    const projectId = generateNewProjectId();
    const storageBucket = 'b-' + projectId;
    const app = admin.initializeApp({ projectId, storageBucket });

    return new FirebaseAdminTestContextInstance(app);
  },
  teardownInstance: async (instance, _config) => {
    await deleteApp(instance.app); // clean up the instance
  }
});

export type FirebaseAdminTestContextFactory = TestContextFactory<FirebaseAdminTestContextFixture>;

/**
 * Default {@link FirebaseAdminTestContextFactory} created with an empty config.
 *
 * Use this to quickly set up a Firebase Admin test context in your test suites:
 *
 * @example
 * ```ts
 * firebaseAdminTestContextFactory((f) => {
 *   it('should access firestore', () => {
 *     expect(f.firestore).toBeDefined();
 *   });
 * });
 * ```
 */
export const firebaseAdminTestContextFactory: FirebaseAdminTestContextFactory = firebaseAdminTestBuilder({});

// MARK: Firestore Context
/**
 * Convenience function to build a TestFirestoreContextFactory from a FirebaseAdminTestContextFactory.
 *
 * This is useful for composing child tests that will benefit from the firestore testing context, but want the full app available.
 *
 * @param factory
 * @returns
 */
export function firebaseAdminFirestoreContextFixture(factory: TestContextFactory<TestContextFixture<FirebaseAdminTestContextInstance>>): TestFirestoreContextFactory {
  return (buildTests: BuildTestsWithContextFunction<TestFirestoreContextFixture>) => {
    factory((f) => firebaseAdminFirestoreContextWithFixture(f, buildTests));
  };
}

/**
 * Sets up a {@link TestFirestoreContextFixture} as a child context within an existing
 * {@link FirebaseAdminTestContextInstance} fixture.
 *
 * Unlike {@link firebaseAdminFirestoreContextFixture}, this function operates directly on a fixture
 * reference rather than a factory, making it suitable for composing Firestore tests inside a
 * `describe` block that already has a Firebase Admin context available.
 *
 * @param f - The parent fixture providing the Admin test context instance.
 * @param buildTests - Callback that receives the Firestore fixture and registers test cases.
 */
export function firebaseAdminFirestoreContextWithFixture(f: TestContextFixture<FirebaseAdminTestContextInstance>, buildTests: BuildTestsWithContextFunction<TestFirestoreContextFixture>) {
  useTestContextFixture({
    fixture: new TestFirestoreContextFixture(),
    /**
     * Build tests by passing the fixture to the testing functions.
     *
     * This will inject all tests and sub testing lifecycle items.
     */
    buildTests,
    initInstance: () => f.instance.getTestFirestoreInstance()
  });
}
