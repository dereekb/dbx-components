import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformSync } from '@swc/core';
import { describe, expect, it } from 'vitest';
import { type OpenRouterTemplateAsyncFunctionConstructor, openRouterTemplateAsyncFunctionConstructor } from './openrouter.template.script.async';

/**
 * The AsyncFunction constructor as this spec sees it. Specs run the TypeScript source natively, so it is never downleveled.
 */
const NATIVE_ASYNC_FUNCTION_CONSTRUCTOR = Object.getPrototypeOf(async function () {
  /* empty */
}).constructor;

const MODULE_FILE = join(import.meta.dirname, 'openrouter.template.script.async.ts');

/**
 * Compiles TypeScript the way the published build ends up compiling it: SWC down to ES5 (@nx/rollup's swc plugin passes no
 * target and the repo has no .swcrc). Emitted as CommonJS only so it can be evaluated here.
 *
 * @param code - The TypeScript source.
 * @returns The ES5 CommonJS output.
 */
function compileToEs5(code: string): string {
  return transformSync(code, { filename: MODULE_FILE, swcrc: false, jsc: { target: 'es5', parser: { syntax: 'typescript' } }, module: { type: 'commonjs' } }).code;
}

/**
 * Evaluates CommonJS output in this realm. Any `require` fails the spec: the module must stay free of runtime imports.
 *
 * @param code - The CommonJS source.
 * @returns The module's exports.
 */
function evaluateCommonJs(code: string): Record<string, unknown> {
  const cjsModule = { exports: {} as Record<string, unknown> };

  new Function('module', 'exports', 'require', code)(cjsModule, cjsModule.exports, (id: string) => {
    throw new Error(`unexpected runtime import: ${id}`);
  });

  return cjsModule.exports;
}

describe('openRouterTemplateAsyncFunctionConstructor()', () => {
  it('should return the native AsyncFunction constructor', () => {
    expect(openRouterTemplateAsyncFunctionConstructor()).toBe(NATIVE_ASYNC_FUNCTION_CONSTRUCTOR);
  });

  it('should return the same constructor on every call', () => {
    expect(openRouterTemplateAsyncFunctionConstructor()).toBe(openRouterTemplateAsyncFunctionConstructor());
  });

  describe('compiled to ES5, as the published build compiles it', () => {
    const compiledModule = evaluateCommonJs(compileToEs5(readFileSync(MODULE_FILE, 'utf8')));
    const lookup = compiledModule['openRouterTemplateAsyncFunctionConstructor'] as () => OpenRouterTemplateAsyncFunctionConstructor;

    it('should still return the native AsyncFunction constructor', () => {
      expect(lookup()).toBe(NATIVE_ASYNC_FUNCTION_CONSTRUCTOR);
    });

    it('should compile and run a script that uses await', async () => {
      const AsyncFunctionConstructor = lookup();
      const fn = new AsyncFunctionConstructor('context', "'use strict';\nconst worker = await context.worker(); return 'Hi ' + worker.firstName;");
      expect(await fn({ worker: async () => ({ firstName: 'Ana' }) })).toBe('Hi Ana');
    });

    it('should turn an async function literal into the plain Function constructor (the downlevel this module avoids)', () => {
      const control = evaluateCommonJs(compileToEs5('export const VALUE = Object.getPrototypeOf(async function () {}).constructor;'));
      expect(control['VALUE']).toBe(Function);
    });
  });
});
