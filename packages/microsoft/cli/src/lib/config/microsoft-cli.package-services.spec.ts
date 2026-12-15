import { validatePackageServices } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as cliConfig from './cli.config';

describe('@dereekb/microsoft/cli package services', () => {
  it('should declare every env-key constant it exports', () => {
    expect(validatePackageServices({ packageRoot: resolve(import.meta.dirname, '../../../..'), modules: [cliConfig] })).toEqual([]);
  });
});
