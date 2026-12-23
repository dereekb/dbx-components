import { type Maybe } from '@dereekb/util';

/**
 * The AsyncFunction constructor, typed for template scripts: `new C('context', body)` builds an async function of `context`.
 */
export type OpenRouterTemplateAsyncFunctionConstructor = new (...args: string[]) => (context: object) => Promise<unknown>;

let asyncFunctionConstructor: Maybe<OpenRouterTemplateAsyncFunctionConstructor>;

/**
 * Returns the realm's native AsyncFunction constructor, resolved on first use and cached. Functions it builds are
 * created in the global scope, so they never close over module scope.
 *
 * It is read by evaluating source text rather than from an `async function` written in this file. The published
 * bundles are compiled by SWC to ES5 (@nx/rollup's swc plugin passes no target), which rewrites every `async function`
 * into a generator wrapper — `Object.getPrototypeOf(async function () {}).constructor` then becomes the plain `Function`
 * constructor, and every script that uses `await` fails to compile. No compiler rewrites the inside of a string.
 *
 * Keep this module free of runtime imports: its spec compiles it to ES5 with SWC and evaluates it on its own.
 *
 * @returns The native AsyncFunction constructor.
 */
export function openRouterTemplateAsyncFunctionConstructor(): OpenRouterTemplateAsyncFunctionConstructor {
  if (asyncFunctionConstructor == null) {
    asyncFunctionConstructor = new Function('return Object.getPrototypeOf(async function () {}).constructor')() as OpenRouterTemplateAsyncFunctionConstructor; // NOSONAR typescript:S1523
  }

  return asyncFunctionConstructor;
}
