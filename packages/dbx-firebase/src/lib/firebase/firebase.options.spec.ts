import { describe, it, expect } from 'vitest';
import { type DbxFirebaseFirestorePersistence, resolveDbxFirebaseFirestorePersistence, type ResolveDbxFirebaseFirestorePersistenceInput } from './firebase.options';

describe('resolveDbxFirebaseFirestorePersistence()', () => {
  const cases: [string, ResolveDbxFirebaseFirestorePersistenceInput, DbxFirebaseFirestorePersistence][] = [
    ['nothing set', {}, 'off'],
    ['the enableIndexedDbPersistence false + enableMultiTabIndexedDbPersistence true pair', { enableIndexedDbPersistence: false, enableMultiTabIndexedDbPersistence: true }, 'off'],
    ['enableIndexedDbPersistence false', { enableIndexedDbPersistence: false }, 'off'],
    ['enableIndexedDbPersistence true', { enableIndexedDbPersistence: true }, 'multi-tab'],
    ['enableIndexedDbPersistence true + enableMultiTabIndexedDbPersistence false', { enableIndexedDbPersistence: true, enableMultiTabIndexedDbPersistence: false }, 'single-tab'],
    ['enableMultiTabIndexedDbPersistence true alone', { enableMultiTabIndexedDbPersistence: true }, 'multi-tab'],
    ['enableMultiTabIndexedDbPersistence false alone', { enableMultiTabIndexedDbPersistence: false }, 'single-tab'],
    ['firestorePersistence over enableIndexedDbPersistence true', { firestorePersistence: 'off', enableIndexedDbPersistence: true, enableMultiTabIndexedDbPersistence: true }, 'off'],
    ['firestorePersistence over enableIndexedDbPersistence false', { firestorePersistence: 'single-tab', enableIndexedDbPersistence: false }, 'single-tab'],
    ['firestorePersistence multi-tab', { firestorePersistence: 'multi-tab' }, 'multi-tab']
  ];

  it.each(cases)('should resolve %s', (_, input, expected) => {
    expect(resolveDbxFirebaseFirestorePersistence(input)).toBe(expected);
  });
});
