import { validatePackageServices } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from '../index';
import * as webhookVapiConfig from './webhook/webhook.vapi.config';

describe('@dereekb/nestjs/vapiai package services', () => {
  it('should declare every env-key constant it exports', () => {
    expect(validatePackageServices({ packageRoot: resolve(import.meta.dirname, '../../..'), modules: [entry, webhookVapiConfig] })).toEqual([]);
  });
});
