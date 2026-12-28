import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadServerContext, type DbxComponentsMcpServerContext } from '../server.js';
import { createDbxCatalogs } from './_catalog/catalogs.js';
import { callDbxTool, createDbxTools } from './index.js';
import { type DbxTool } from './types.js';

const APP_MODEL_SOURCE = `import { AbstractFirestoreDocument, type CollectionReference, type FirestoreCollection, type FirestoreContext, firestoreModelIdentity, firestoreString, snapshotConverterFunctions } from '@dereekb/firebase';

export const parkingTicketIdentity = firestoreModelIdentity('parkingTicket', 'pt');

/**
 * A ticket for a parked car.
 *
 * @dbxModel
 */
export interface ParkingTicket {
  /**
   * License plate of the car.
   */
  plate: string;
}

export class ParkingTicketDocument extends AbstractFirestoreDocument<ParkingTicket, ParkingTicketDocument, typeof parkingTicketIdentity> {
  get modelIdentity() {
    return parkingTicketIdentity;
  }
}

export const parkingTicketConverter = snapshotConverterFunctions<ParkingTicket>({
  fields: {
    plate: firestoreString()
  }
});
`;

describe('dbx_search and dbx_get', () => {
  let cwd: string;
  let context: DbxComponentsMcpServerContext;
  let tools: readonly DbxTool[];

  beforeAll(async () => {
    // Only the bundled registries, plus the one model of a small app.
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-search-'));
    const component = join(cwd, 'components', 'lot-firebase');
    const modelFolder = join(component, 'src', 'lib', 'model', 'parkingticket');
    mkdirSync(modelFolder, { recursive: true });
    writeFileSync(join(component, 'package.json'), JSON.stringify({ name: 'lot-firebase' }));
    writeFileSync(join(modelFolder, 'parkingticket.ts'), APP_MODEL_SOURCE);
    context = await loadServerContext({ cwd, quiet: true });
    tools = createDbxTools(context.tools);
  });

  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  async function call(name: string, args: object) {
    const { content, catalog, isError = false } = await callDbxTool(tools, name, args);
    const outcome: { readonly served?: readonly string[]; readonly missed?: string } = { ...catalog };
    return { text: content[0].text, isError, hasOutcome: catalog !== undefined, served: outcome.served ?? [], missed: outcome.missed };
  }

  const search = (query: string, areas?: readonly string[]) => call('dbx_search', { query, ...(areas ? { areas } : {}) });
  const get = (id: string) => call('dbx_get', { id });

  describe('dbx_search', () => {
    it.each([
      ['encoded array field', 'model-snapshot-field/firestore-encoded-array'],
      ['--dbx-primary-color', 'css-token/--dbx-primary-color'],
      ['dbx-flex-fill-0', 'css-utility/dbx-flex-fill-0'],
      ['phone', 'form/phone'],
      ['date', 'form/date'],
      ['firestoreEncodedArray', 'model-snapshot-field/firestore-encoded-array'],
      ['confirm before delete button', 'action-example/button-confirm-delete']
    ])('should answer "%s" with %s first', async (query, id) => {
      const { text, served } = await search(query);
      expect(served[0]).toBe(id);
      expect(text).toContain(`\`dbx_get id="${id}"\``);
    });

    it('should show entries of several catalogs', async () => {
      const { served } = await search('date');
      expect(served).toContain('model-snapshot-field/firestore-date');
      expect(new Set(served.map((id) => id.split('/')[0])).size).toBeGreaterThanOrEqual(4);
      expect(served.length).toBeLessThanOrEqual(15);
    });

    it('should also offer the field for objects when asked for an encoded array', async () => {
      const { served } = await search('encoded array field');
      expect(served).toContain('model-snapshot-field/firestore-object-array');
    });

    it('should find the models of the app', async () => {
      const { text, served } = await search('parking ticket');
      expect(served[0]).toBe('model/ParkingTicket');
      expect(text).toContain('A ticket for a parked car.');
    });

    it.each([
      [['css'], ['css-token', 'css-utility']],
      [['css-token'], ['css-token']],
      [['semantic_type'], ['semantic-type']],
      [['pipe,form'], ['form', 'pipe']]
    ])('should search only %s', async (areas, catalogs) => {
      const { served } = await search('text date color', areas);
      const found = new Set(served.map((id) => id.split('/')[0]));
      expect(served.length).toBeGreaterThan(0);
      expect(Array.from(found).filter((name) => !catalogs.includes(name))).toEqual([]);
    });

    it('should show more of a catalog when it is asked for alone', async () => {
      const { served } = await search('date', ['util']);
      expect(served).toHaveLength(10);
    });

    it('should name the areas when one is unknown', async () => {
      const { text, isError, hasOutcome } = await search('date', ['stylez', 'css']);
      expect(isError).toBe(true);
      expect(hasOutcome).toBe(false);
      expect(text).toContain('Unknown area: `stylez`.');
      expect(text).toContain('css, css-token, css-utility');
    });

    it('should report a query that matches nothing', async () => {
      const { text, isError, missed } = await search('zzzqqq');
      expect(isError).toBe(false);
      expect(text).toContain('Nothing matched `zzzqqq`.');
      expect(missed).toBe('zzzqqq');
    });

    it.each([[{}], [{ query: '  ' }], [{ query: 'date', areas: 'css' }]])('should refuse %j', async (args) => {
      const { text, isError, hasOutcome } = await call('dbx_search', args);
      expect(isError).toBe(true);
      expect(hasOutcome).toBe(false);
      expect(text).toContain('Invalid arguments');
    });
  });

  describe('dbx_get', () => {
    it('should return every entry by its own id, with its name', async () => {
      const problems: string[] = [];
      for (const catalog of createDbxCatalogs(context.tools)) {
        for (const { id, name } of await catalog.load()) {
          const { text, served } = await get(id);
          if (/[\s,]/.test(id) || served.length !== 1 || served[0] !== id || !text.includes(name)) {
            problems.push(id);
          }
        }
      }
      expect(problems).toEqual([]);
    });

    it('should return all entries that share an id', async () => {
      const { text, served } = await get('util/is-date');
      expect(served).toEqual(['util/is-date']);
      expect(text).toContain('2 entries go by this id.');
      expect(text).toContain('From `@dereekb/util`:');
      expect(text).toContain('From `@dereekb/date`:');
    });

    it.each([
      ['ui/list', '# DbxListComponent'],
      ['ui/button', '# DbxButtonComponent'],
      ['UI/List', '# DbxListComponent'],
      ['form/dbxForgeTextField', '`text`'],
      ['css-utility/.dbx-flex-fill-0', '# `.dbx-flex-fill-0`'],
      ['model/pt', '# ParkingTicket']
    ])('should return the entry for %s and not a list', async (id, expected) => {
      const { text, isError, served } = await get(id);
      expect(isError).toBe(false);
      expect(served).toHaveLength(1);
      expect(text).toContain(expected);
    });

    it('should offer the closest ids for a typo', async () => {
      const { text, isError, missed } = await get('form/phne');
      expect(isError).toBe(true);
      expect(text).toContain('- `form/phone`');
      expect(missed).toBe('form/phne');
    });

    it('should point to the search when nothing is close', async () => {
      const { text } = await get('pipe/zzzqqq');
      expect(text).toContain('dbx_search');
      expect(text).toContain('["pipe"]');
    });

    it.each(['firestoreDate', 'stylez/x', 'form/', '/text', ''])('should list the catalogs when "%s" is not an id', async (id) => {
      const { text, isError, hasOutcome } = await get(id);
      expect(isError).toBe(true);
      expect(hasOutcome).toBe(false);
      expect(text).toContain('Catalogs: form, form-example, ui,');
    });

    it('should refuse a call without an id', async () => {
      const { text, isError } = await call('dbx_get', {});
      expect(isError).toBe(true);
      expect(text).toContain('Invalid arguments');
    });
  });

  it('should be the only tools loaded from the start', () => {
    const loaded = tools.filter((tool) => tool.definition._meta?.['anthropic/alwaysLoad'] === true);
    expect(loaded.map((tool) => tool.definition.name)).toEqual(['dbx_search', 'dbx_get']);
  });
});
