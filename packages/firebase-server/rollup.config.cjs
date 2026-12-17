const { withNx } = require('@nx/rollup/with-nx');

// This project had no "rollupConfig" hook under the executor, so there is no config modifier
// to chain. Options reflect the executor's effective `production` configuration plus the options that
// previously came from the `@nx/rollup:rollup` targetDefault in nx.json.
const options = {
  importPath: '@dereekb/firebase-server',
  main: './src/index.ts',
  outputPath: '../../dist/packages/firebase-server',
  tsConfig: './tsconfig.lib.json',
  project: './package.json',
  compiler: 'swc',
  format: ['esm'],
  external: 'all',
  buildLibsFromSource: false,
  generateExportsField: true,
  optimization: true,
  sourceMap: false,
  extractLicenses: true,
  assets: [
    { glob: 'packages/firebase-server/*.md', input: '.', output: '.' },
    // the agent docs (dbx-claude refs) this package ships
    { glob: '**/*.md', input: 'packages/firebase-server/refs', output: 'refs' },
    // the service definitions (dbx-claude services) this package ships
    { glob: '*.json', input: 'packages/firebase-server/services', output: 'services' },
    { glob: 'LICENSE', input: '.', output: '.' }
  ]
};

module.exports = withNx(options, {});
