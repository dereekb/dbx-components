import { type LoadedPackageRef } from '@dereekb/dbx-cli';
import { describe, expect, it } from 'vitest';
import { createGetTool } from '../get.tool.js';
import { createSearchTool } from '../search.tool.js';
import { createCatalogIndex } from './catalog-index.js';
import { createGuideCatalog, MAX_WHOLE_GUIDE_LENGTH } from './guide-catalog.js';

const MODEL_GUIDE = `---
name: new-model
description: Add a Firestore model to an app.
search: [collection, converter]
---

# New \`model\`

Read this first.

## Fields

Pick a factory.

### Arrays

An encoded array keeps each item as a string.

## Rules

See \`firestore-rules\`.
`;

const LONG_GUIDE = `---
name: long
description: A long guide.
---

# Long

The intro.

## First

${'word '.repeat(MAX_WHOLE_GUIDE_LENGTH / 5)}

### Below

Text below.

## Second

Short.
`;

const REFS: readonly LoadedPackageRef[] = [
  { name: 'new-model', content: MODEL_GUIDE, docs: { 'api-steps': '# API steps\n\nWire the call.\n\n## Checks\n\nRun them.', bare: '## Only\n\nA section.' }, packageName: '@dereekb/firebase', packageVersion: '1.2.3' },
  { name: 'long', content: LONG_GUIDE, packageName: '@dereekb/util' }
];

describe('createGuideCatalog()', () => {
  const catalog = createGuideCatalog(REFS);
  const index = createCatalogIndex([catalog]);
  const search = createSearchTool({ index });
  const get = createGetTool({ index });

  async function getGuide(id: string) {
    const { content, isError = false, catalog: outcome } = await get.run({ id });
    return { text: content[0].text, isError, outcome };
  }

  it('should list each doc and each of its sections', async () => {
    const entries = await catalog.load();
    expect(entries.map(({ id, name, summary }) => [id, name, summary])).toEqual([
      ['guide/new-model', 'New model', 'Add a Firestore model to an app.'],
      ['guide/new-model#fields', 'Fields', 'Add a Firestore model to an app.'],
      ['guide/new-model#arrays', 'Arrays', 'Add a Firestore model to an app.'],
      ['guide/new-model#rules', 'Rules', 'Add a Firestore model to an app.'],
      ['guide/new-model/api-steps', 'API steps', 'Wire the call.'],
      ['guide/new-model/api-steps#checks', 'Checks', 'Wire the call.'],
      ['guide/new-model/bare', 'new-model/bare', 'Add a Firestore model to an app.'],
      ['guide/new-model/bare#only', 'Only', 'Add a Firestore model to an app.'],
      ['guide/long', 'Long', 'A long guide.'],
      ['guide/long#first', 'First', 'A long guide.'],
      ['guide/long#below', 'Below', 'A long guide.'],
      ['guide/long#second', 'Second', 'A long guide.']
    ]);
  });

  it.each([
    ['encoded array', 'guide/new-model#arrays'],
    ['converter', 'guide/new-model'],
    ['api-steps', 'guide/new-model/api-steps']
  ])('should answer "%s" with %s', async (query, id) => {
    const { catalog: outcome } = await search.run({ query });
    expect(outcome).toEqual({ served: [id] });
  });

  it('should return a short guide whole, with its sub-docs', async () => {
    const { text } = await getGuide('guide/new-model');
    expect(text).toMatch(/^# New `model`\n\nRead this first\./);
    expect(text).toContain('## Rules');
    expect(text).toContain('Guide from `@dereekb/firebase` 1.2.3.');
    expect(text).toContain('- `guide/new-model/api-steps`: API steps');
  });

  it('should return the intro and the sections of a long guide', async () => {
    const { text, outcome } = await getGuide('guide/long');
    expect(text).toContain('The intro.');
    expect(text).toContain('The whole guide has 8.1k characters.');
    expect(text).toContain('- `#first` First (8.0k)\n  - `#below` Below (22)\n- `#second` Second (17)');
    expect(text).not.toContain('word word');
    expect(outcome).toEqual({ served: ['guide/long'] });
  });

  it('should return a section with those below it', async () => {
    const { text, outcome } = await getGuide('guide/new-model#fields');
    expect(text).toMatch(/^## Fields\n\nPick a factory\.\n\n### Arrays/);
    expect(text).not.toContain('## Rules');
    expect(text).toContain('Part of the guide `guide/new-model` from `@dereekb/firebase` 1.2.3.');
    expect(outcome).toEqual({ served: ['guide/new-model#fields'] });
  });

  it('should find a sub-doc by its own name', async () => {
    expect((await getGuide('guide/api-steps')).outcome).toEqual({ served: ['guide/new-model/api-steps'] });
  });

  it('should offer the sections that look like one that does not exist', async () => {
    const { text, isError } = await getGuide('guide/new-model#rule');
    expect(isError).toBe(true);
    expect(text).toContain('- `guide/new-model#rules`');
  });
});
