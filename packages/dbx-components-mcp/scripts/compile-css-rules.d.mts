/**
 * Type surface of `compile-css-rules.mjs`, for `generate-manifests.mjs` and the specs.
 */

import type { CompiledCssRule } from '@dereekb/dbx-cli';

export interface CompileCoreCssInput {
  /**
   * The SCSS file that has the `core()` mixin.
   */
  readonly coreFile: string;
  readonly nodeModules: string;
}

export interface CompiledCoreCss {
  readonly css: string;
  readonly sourceMap: object;
}

export interface CompileCssRulesInput extends CompileCoreCssInput {
  /**
   * The folder that file names in the result are relative to.
   */
  readonly projectRoot: string;
}

export function compileCoreCss(input: CompileCoreCssInput): CompiledCoreCss;
export function compileCssRules(input: CompileCssRulesInput): Map<string, CompiledCssRule[]>;
