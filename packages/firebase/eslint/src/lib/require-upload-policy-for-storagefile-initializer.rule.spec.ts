import { describe, it, expect } from 'vitest';
import { Linter } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import { FIREBASE_REQUIRE_UPLOAD_POLICY_FOR_STORAGEFILE_INITIALIZER_RULE } from './require-upload-policy-for-storagefile-initializer.rule';

const RULE_ID = 'dereekb-firebase/require-upload-policy-for-storagefile-initializer';
const T = 'StorageFileInitializeFromUploadServiceInitializer';
const CONFIG_T = 'StorageFileInitializeFromUploadServiceConfig';

/**
 * An initializer literal with no policy.
 */
const MISSING = `{ type: determiner, initialize }`;

/**
 * An initializer literal with a policy.
 */
const SET = `{ type: determiner, uploadPolicy: P, initialize }`;

function buildConfig(): Linter.Config[] {
  return [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: tsParser, parserOptions: { ecmaVersion: 2022, sourceType: 'module' } },
      plugins: { 'dereekb-firebase': { rules: { 'require-upload-policy-for-storagefile-initializer': FIREBASE_REQUIRE_UPLOAD_POLICY_FOR_STORAGEFILE_INITIALIZER_RULE } } as any },
      rules: { [RULE_ID]: 'error' }
    }
  ];
}

function lintCode(code: string): Linter.LintMessage[] {
  const linter = new Linter({ configType: 'flat' });
  const messages = linter.verify(code, buildConfig(), { filename: 'test.ts' });
  expect(messages.filter((m) => m.fatal)).toEqual([]);
  return messages.filter((m) => m.ruleId === RULE_ID);
}

describe('require-upload-policy-for-storagefile-initializer rule', () => {
  describe('uploadPolicy value', () => {
    it('flags a typed initializer with no uploadPolicy, on its type property', () => {
      const errors = lintCode(`const x: ${T} = {\n  type: determiner,\n  initialize\n};`);
      expect(errors).toHaveLength(1);
      expect(errors[0].messageId).toBe('missingUploadPolicy');
      expect(errors[0].line).toBe(2);
      expect(errors[0].endLine).toBe(2);
    });

    it.each([
      ['a policy', `{ type: determiner, uploadPolicy: P, initialize }`],
      ['a shorthand policy', `{ type: determiner, uploadPolicy, initialize }`],
      ['a string-literal key', `{ type: determiner, 'uploadPolicy': P, initialize }`],
      ['null', `{ type: determiner, uploadPolicy: null, initialize }`],
      ['a spread that may set it', `{ ...base, initialize }`]
    ])('allows %s', (_, literal) => {
      expect(lintCode(`const x: ${T} = ${literal};`)).toHaveLength(0);
    });

    it('flags uploadPolicy: undefined', () => {
      expect(lintCode(`const x: ${T} = { type: determiner, uploadPolicy: undefined, initialize };`)).toHaveLength(1);
    });
  });

  describe('where the type is written', () => {
    it.each([
      ['a function return type', `function make(): ${T} { return ${MISSING}; }`, 1],
      ['an arrow function with an expression body', `const make = (): ${T} => (${MISSING});`, 1],
      ['an arrow function with a block body', `const make = (): ${T} => { return ${MISSING}; };`, 1],
      ['a T[] return type', `function make(): ${T}[] { return [${MISSING}]; }`, 1],
      ['a readonly T[] return type', `function make(): readonly ${T}[] { return [${MISSING}]; }`, 1],
      ['an Array<T> variable', `const xs: Array<${T}> = [${MISSING}, ${SET}, ${MISSING}];`, 2],
      ['satisfies', `const x = ${MISSING} satisfies ${T};`, 1],
      ['as const satisfies', `const x = ${MISSING} as const satisfies ${T};`, 1],
      ['an array that satisfies T[]', `const xs = [${MISSING}] satisfies ${T}[];`, 1],
      ['as', `const x = ${MISSING} as ${T};`, 1],
      ['both branches of a conditional', `const x: ${T} = c ? ${MISSING} : ${MISSING};`, 2],
      ['a qualified type name', `const x: model.${T} = ${MISSING};`, 1],
      ['the initializer array of the service call', `storageFileInitializeFromUploadService({ initializer: [${MISSING}] });`, 1],
      ['the initializer array of a typed service config', `const config: ${CONFIG_T} = { initializer: [${MISSING}, ...more] };`, 1]
    ])('flags through %s', (_, code, count) => {
      expect(lintCode(code)).toHaveLength(count);
    });

    it('allows a policy in the initializer array of the service call', () => {
      expect(lintCode(`storageFileInitializeFromUploadService({ initializer: [${SET}] });`)).toHaveLength(0);
    });
  });

  describe('unrelated literals', () => {
    it.each([
      ['a result returned inside initialize', `const x: ${T} = { type: determiner, uploadPolicy: P, initialize: async (input): Promise<StorageFileInitializeFromUploadServiceInitializerResult> => { return { error }; } };`],
      ['a nested return inside a function that returns the type', `function make(): ${T} { const other = () => { return { a: 1 }; }; return ${SET}; }`],
      ['an empty array', `const xs: ${T}[] = [];`],
      ['an array of references', `const xs: ${T}[] = [a, b];`],
      ['another type', `const x: OtherInitializer = ${MISSING};`],
      ['an unrelated object with an initializer array', `const x = { initializer: [${MISSING}] };`],
      ['an unrelated call with an initializer array', `otherService({ initializer: [${MISSING}] });`]
    ])('ignores %s', (_, code) => {
      expect(lintCode(code)).toHaveLength(0);
    });
  });

  it('respects an eslint-disable-next-line comment above the reported line', () => {
    const errors = lintCode(`const x: ${T} = {\n  // eslint-disable-next-line ${RULE_ID}\n  type: determiner,\n  initialize\n};`);
    expect(errors).toHaveLength(0);
  });
});
