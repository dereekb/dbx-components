import { validatePackageServices } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from '../index';

/**
 * Exported constants whose value is not a whole env-var name, each with its reason.
 */
const IGNORE_CONSTANTS: Readonly<Record<string, string>> = {
  ZOHO_API_URL_CONFIG_KEY: 'suffix fragment: zohoConfigServiceReaderFunction reads ZOHO_<SERVICE>_<KEY>, then ZOHO_<KEY>',
  ZOHO_ORG_ID_CONFIG_KEY: 'suffix fragment: zohoConfigServiceReaderFunction reads ZOHO_<SERVICE>_<KEY>, then ZOHO_<KEY>',
  ZOHO_ANALYTICS_ORG_ID_CONFIG_KEY: 'suffix fragment: zohoConfigServiceReaderFunction reads ZOHO_<SERVICE>_<KEY>, then ZOHO_<KEY>'
};

describe('@dereekb/zoho/nestjs package services', () => {
  it('should declare every env-key constant it exports', () => {
    expect(validatePackageServices({ packageRoot: resolve(import.meta.dirname, '../../..'), modules: [entry], ignoreConstants: IGNORE_CONSTANTS })).toEqual([]);
  });
});
