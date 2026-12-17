import { createVitestConfig } from '../../../vitest.preset.config.mjs';
import { resolve } from 'node:path';

// `@dereekb/dbx-cli` is narrowed to the pure, dependency-free route-model-tag grammar module so the
// rule's tests don't load the full dbx-cli barrel (ts-morph / yargs / nestjs). Mirrors the bundle
// alias in `rollup.alias-internal.config.ts`; both expose the same `parseRouteModelTag` grammar.
const baseConfigFn = createVitestConfig({
  type: 'node',
  pathFromRoot: import.meta.dirname,
  projectName: 'dbx-cli-eslint'
});

// Exact-match entry placed FIRST: the preset's own `@dereekb/dbx-cli` entry (the full barrel) is also an exact
// match, so whichever comes first wins. A string `find` would also rewrite `@dereekb/dbx-cli/<subpath>` imports.
const GRAMMAR_ALIAS = { find: /^@dereekb\/dbx-cli$/, replacement: resolve(import.meta.dirname, '../src/lib/route/route-model-tag.ts') };

export default (configEnv: Parameters<typeof baseConfigFn>[0]) => {
  const base = baseConfigFn(configEnv);
  return {
    ...base,
    resolve: {
      ...base.resolve,
      // The preset's `resolve.alias` is an array of `{ find, replacement }` entries. Spreading it into an object
      // literal turns it into `{ 0: …, 1: … }` and silently drops every `@dereekb/*` path mapping.
      alias: [GRAMMAR_ALIAS, ...(Array.isArray(base.resolve?.alias) ? base.resolve.alias : [])]
    }
  };
};
