import { type FirebaseApp, deleteApp, initializeApp } from 'firebase/app';
import { connectFunctionsEmulator, type Functions, getFunctions } from 'firebase/functions';
import { afterEach, describe, expect, it } from 'vitest';
import { dbxFirebaseFunctionUrl } from './firebase.function.url';

/**
 * What the SDK itself would call. It is not part of its public types.
 *
 * @param functions - The functions of an app.
 * @returns The address.
 */
function urlOfSdk(functions: Functions): string {
  return (functions as unknown as { _url(name: string): string })._url('callModel');
}

describe('dbxFirebaseFunctionUrl()', () => {
  let app: FirebaseApp;

  function functionsOf(regionOrCustomDomain?: string): Functions {
    app = initializeApp({ projectId: 'demo-test', apiKey: 'x' }, 'firebase.function.url.spec');
    return getFunctions(app, regionOrCustomDomain);
  }

  afterEach(() => deleteApp(app));

  it.each([
    [undefined, 'https://us-central1-demo-test.cloudfunctions.net/callModel'],
    ['europe-west1', 'https://europe-west1-demo-test.cloudfunctions.net/callModel'],
    ['https://app.example.com', 'https://app.example.com/callModel'],
    ['https://app.example.com/fn', 'https://app.example.com/fn/callModel']
  ])('should be the address that the SDK calls for %s', (regionOrCustomDomain, expected) => {
    const functions = functionsOf(regionOrCustomDomain);

    expect(dbxFirebaseFunctionUrl({ functions, name: 'callModel' })).toBe(expected);
    expect(urlOfSdk(functions)).toBe(expected);
  });

  it.each([undefined, 'https://app.example.com'])('should be the address on the emulator that the SDK calls for %s', (regionOrCustomDomain) => {
    const functions = functionsOf(regionOrCustomDomain);
    connectFunctionsEmulator(functions, 'localhost', 9902);

    expect(dbxFirebaseFunctionUrl({ functions, emulatorOrigin: 'http://localhost:9902', name: 'callModel' })).toBe('http://localhost:9902/demo-test/us-central1/callModel');
    expect(urlOfSdk(functions)).toBe('http://localhost:9902/demo-test/us-central1/callModel');
  });
});
