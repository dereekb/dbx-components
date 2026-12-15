import { validatePackageServices } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from '../index';

/**
 * Exported constants whose value is not a whole env-var name, each with its reason.
 */
const IGNORE_CONSTANTS: Readonly<Record<string, string>> = {
  LLM_ZENMUX_MANAGEMENT_API_KEY_ENV_VAR: 'a label in messages; @dereekb/llm/zenmux never reads the environment'
};

describe('@dereekb/llm/zenmux package services', () => {
  it('should declare every env-key constant it exports', () => {
    expect(validatePackageServices({ packageRoot: resolve(import.meta.dirname, '../../..'), modules: [entry], ignoreConstants: IGNORE_CONSTANTS })).toEqual([]);
  });
});
