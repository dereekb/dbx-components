import { describe, expect, it } from 'vitest';
import { inferNoteTreeOwnerKey, isNoteTreeNoteTypeCode, isValidNoteTreeOwnerKey, isValidNoteTreeSubjectKey, noteTreeIdForOwner, noteTreeSingleNoteId } from './notetree.id';
import { noteTreeKeyForOwner } from './notetree';

describe('isValidNoteTreeOwnerKey()', () => {
  it('should accept keys with an even number of segments and no underscores', () => {
    expect(isValidNoteTreeOwnerKey('gb/abc')).toBe(true);
    expect(isValidNoteTreeOwnerKey('sg/abc/sgs/def')).toBe(true);
  });

  it('should reject an underscore in an id segment', () => {
    expect(isValidNoteTreeOwnerKey('gb/ab_c')).toBe(false);
  });

  it('should reject a collection name containing an underscore', () => {
    expect(isValidNoteTreeOwnerKey('oidc_e/abc')).toBe(false);
  });

  it('should reject an odd segment count', () => {
    expect(isValidNoteTreeOwnerKey('gb')).toBe(false);
    expect(isValidNoteTreeOwnerKey('gb/abc/gbe')).toBe(false);
  });

  it('should reject empty segments', () => {
    expect(isValidNoteTreeOwnerKey('gb/')).toBe(false);
    expect(isValidNoteTreeOwnerKey('/abc')).toBe(false);
    expect(isValidNoteTreeOwnerKey('')).toBe(false);
  });
});

describe('noteTreeIdForOwner()', () => {
  it('should return the two-way flat key', () => {
    expect(noteTreeIdForOwner('gb/abc')).toBe('gb_abc');
    expect(noteTreeIdForOwner('sg/abc/sgs/def')).toBe('sg_abc_sgs_def');
  });

  it('should throw on an invalid owner key', () => {
    expect(() => noteTreeIdForOwner('gb/ab_c')).toThrow();
    expect(() => noteTreeIdForOwner('gb')).toThrow();
  });

  it('should round trip through inferNoteTreeOwnerKey()', () => {
    const ownerKey = 'sg/abc/sgs/def';
    expect(inferNoteTreeOwnerKey(noteTreeIdForOwner(ownerKey))).toBe(ownerKey);
  });
});

describe('noteTreeKeyForOwner()', () => {
  it('should return the tree key', () => {
    expect(noteTreeKeyForOwner('gb/abc')).toBe('nt/gb_abc');
  });
});

describe('inferNoteTreeOwnerKey()', () => {
  it('should reject an odd segment count, reserved for a future kind suffix', () => {
    expect(() => inferNoteTreeOwnerKey('gb')).toThrow();
    expect(() => inferNoteTreeOwnerKey('sg_a_sgs_b_k')).toThrow();
  });

  it('should reject empty segments', () => {
    expect(() => inferNoteTreeOwnerKey('gb__abc')).toThrow();
  });
});

describe('isNoteTreeNoteTypeCode()', () => {
  it('should accept one ASCII letter or digit', () => {
    expect(isNoteTreeNoteTypeCode('m')).toBe(true);
    expect(isNoteTreeNoteTypeCode('Z')).toBe(true);
    expect(isNoteTreeNoteTypeCode('7')).toBe(true);
  });

  it('should reject anything else', () => {
    expect(isNoteTreeNoteTypeCode('')).toBe(false);
    expect(isNoteTreeNoteTypeCode('ab')).toBe(false);
    expect(isNoteTreeNoteTypeCode('.')).toBe(false);
    expect(isNoteTreeNoteTypeCode('_')).toBe(false);
  });
});

describe('noteTreeSingleNoteId()', () => {
  it('should prefix the subject flat key with the type', () => {
    expect(noteTreeSingleNoteId('m', 'gb/abc/gbe/xyz')).toBe('m_gb_abc_gbe_xyz');
  });
});

describe('isValidNoteTreeSubjectKey()', () => {
  it('should accept a model key', () => {
    expect(isValidNoteTreeSubjectKey('gb/abc/gbe/xyz')).toBe(true);
    expect(isValidNoteTreeSubjectKey('pr/abc')).toBe(true);
  });

  it('should reject reserved characters in the id', () => {
    expect(isValidNoteTreeSubjectKey('gb/abc/gbe/x,y')).toBe(false);
    expect(isValidNoteTreeSubjectKey('gb/abc/gbe/x:y')).toBe(false);
    expect(isValidNoteTreeSubjectKey('gb/abc/gbe/x.y')).toBe(false);
  });

  it('should reject an odd segment count', () => {
    expect(isValidNoteTreeSubjectKey('gb/abc/gbe')).toBe(false);
  });
});
