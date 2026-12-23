import { describe, expect, it } from 'vitest';
import { firestoreModelIdentity } from '../../common';
import { type NoteTreeConfig, type NoteTreeNoteChangePolicy, type NoteTreeNoteTypeConfig, appNoteTreeConfigService, isNoteTreeNoteChangeAllowed, isNoteTreeSubjectAllowedForType, noteTreeConfigRecord, noteTreeNoteTypeDeletePolicy, noteTreeNoteTypeEditPolicy } from './notetree.config';

const ownerIdentity = firestoreModelIdentity('testOwner', 'to');
const subjectIdentity = firestoreModelIdentity(ownerIdentity, 'testSubject', 'tos');
const otherIdentity = firestoreModelIdentity('testOther', 'tx');

const singleType: NoteTreeNoteTypeConfig = { type: 'm', name: 'Moderation', mode: 'single', maxBodyLength: 100, subjectIdentities: [subjectIdentity] };
const threadType: NoteTreeNoteTypeConfig = { type: 'c', name: 'Comment', mode: 'thread', maxBodyLength: 100, subjectIdentities: [subjectIdentity] };
const config: NoteTreeConfig = { ownerIdentity, name: 'Test', period: { unit: 'month' }, types: [singleType, threadType] };

describe('noteTreeConfigRecord()', () => {
  it('should key configs by the owner collection type', () => {
    expect(noteTreeConfigRecord([config])).toEqual({ to: config });
  });

  it('should throw on a duplicate owner', () => {
    expect(() => noteTreeConfigRecord([config, config])).toThrow();
  });

  it('should throw on a bad type code', () => {
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, type: 'ab' }] }])).toThrow();
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, type: '.' }] }])).toThrow();
  });

  it('should throw on a duplicate type code', () => {
    expect(() => noteTreeConfigRecord([{ ...config, types: [singleType, { ...threadType, type: 'm' }] }])).toThrow();
  });

  it('should throw on no types or more than 9 types', () => {
    expect(() => noteTreeConfigRecord([{ ...config, types: [] }])).toThrow();
    const tooMany = '0123456789'.split('').map((type) => ({ ...threadType, type }));
    expect(() => noteTreeConfigRecord([{ ...config, types: tooMany }])).toThrow();
    expect(() => noteTreeConfigRecord([{ ...config, types: tooMany.slice(0, 9) }])).not.toThrow();
  });

  it('should throw on empty subjectIdentities', () => {
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, subjectIdentities: [] }] }])).toThrow();
  });

  it('should throw on a maxBodyLength out of range', () => {
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, maxBodyLength: 0 }] }])).toThrow();
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, maxBodyLength: 100_001 }] }])).toThrow();
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, maxBodyLength: 1.5 }] }])).toThrow();
    expect(() => noteTreeConfigRecord([{ ...config, types: [{ ...singleType, maxBodyLength: 100_000 }] }])).not.toThrow();
  });
});

describe('policy defaults', () => {
  it('should default single edits to any and thread edits to none', () => {
    expect(noteTreeNoteTypeEditPolicy(singleType)).toBe('any');
    expect(noteTreeNoteTypeEditPolicy(threadType)).toBe('none');
    expect(noteTreeNoteTypeEditPolicy({ ...threadType, edit: 'author' })).toBe('author');
  });

  it('should default deletes to none', () => {
    expect(noteTreeNoteTypeDeletePolicy(singleType)).toBe('none');
    expect(noteTreeNoteTypeDeletePolicy({ delete: 'any' })).toBe('any');
  });
});

describe('isNoteTreeNoteChangeAllowed()', () => {
  const policies: NoteTreeNoteChangePolicy[] = ['none', 'author', 'any'];
  const flags = [false, true];

  policies.forEach((policy) => {
    flags.forEach((isAuthor) => {
      flags.forEach((canCreateNotes) => {
        flags.forEach((canManageNotes) => {
          let expected: boolean;

          if (policy === 'none') {
            expected = false;
          } else if (policy === 'author') {
            expected = (isAuthor && canCreateNotes) || canManageNotes;
          } else {
            expected = canCreateNotes || canManageNotes;
          }

          it(`policy=${policy} isAuthor=${isAuthor} canCreateNotes=${canCreateNotes} canManageNotes=${canManageNotes} -> ${expected}`, () => {
            expect(isNoteTreeNoteChangeAllowed({ policy, isAuthor, canCreateNotes, canManageNotes })).toBe(expected);
          });
        });
      });
    });
  });

  it('should never let a manager change a note under none', () => {
    expect(isNoteTreeNoteChangeAllowed({ policy: 'none', isAuthor: true, canCreateNotes: true, canManageNotes: true })).toBe(false);
  });
});

describe('isNoteTreeSubjectAllowedForType()', () => {
  it('should allow a subject of a registered identity under the owner', () => {
    expect(isNoteTreeSubjectAllowedForType({ config, typeConfig: singleType, ownerKey: 'to/a', subjectKey: 'to/a/tos/b' })).toBe(true);
  });

  it('should refuse a subject under another owner', () => {
    expect(isNoteTreeSubjectAllowedForType({ config, typeConfig: singleType, ownerKey: 'to/a', subjectKey: 'to/ab/tos/b' })).toBe(false);
  });

  it('should refuse a subject of an unregistered identity', () => {
    expect(isNoteTreeSubjectAllowedForType({ config, typeConfig: singleType, ownerKey: 'to/a', subjectKey: 'tx/b' })).toBe(false);
  });

  it('should allow a subject outside the owner when subjectsOutsideOwner is set', () => {
    const outsideType = { ...singleType, subjectIdentities: [otherIdentity] };
    expect(isNoteTreeSubjectAllowedForType({ config: { subjectsOutsideOwner: true }, typeConfig: outsideType, ownerKey: 'to/a', subjectKey: 'tx/b' })).toBe(true);
    expect(isNoteTreeSubjectAllowedForType({ config, typeConfig: outsideType, ownerKey: 'to/a', subjectKey: 'tx/b' })).toBe(false);
  });

  it('should refuse a reserved character in the subject id', () => {
    expect(isNoteTreeSubjectAllowedForType({ config, typeConfig: singleType, ownerKey: 'to/a', subjectKey: 'to/a/tos/b.c' })).toBe(false);
  });
});

describe('appNoteTreeConfigService()', () => {
  const service = appNoteTreeConfigService(noteTreeConfigRecord([config]));

  it('should resolve the config for an owner key and tree id', () => {
    expect(service.noteTreeConfigForOwnerKey('to/a')).toBe(config);
    expect(service.noteTreeConfigForNoteTreeId('to_a')).toBe(config);
    expect(service.getAllNoteTreeConfigs()).toEqual([config]);
  });

  it('should return undefined for unregistered or invalid owners', () => {
    expect(service.noteTreeConfigForOwnerKey('tx/a')).toBeUndefined();
    expect(service.noteTreeConfigForOwnerKey('to/a_b')).toBeUndefined();
    expect(service.noteTreeConfigForNoteTreeId('to')).toBeUndefined();
  });

  it('should resolve a note type config', () => {
    expect(service.noteTreeNoteTypeConfig(config, 'c')).toBe(threadType);
    expect(service.noteTreeNoteTypeConfig(config, 'z')).toBeUndefined();
  });
});
