const { withNx } = require('@nx/rollup/with-nx');
const applyVisualizer = require('../../rollup.visualizer.config.cjs');

const options = {
  importPath: '@dereekb/trello',
  main: './src/index.ts',
  outputPath: '../../dist/packages/trello',
  tsConfig: './tsconfig.lib.json',
  project: './package.json',
  compiler: 'swc',
  format: ['esm'],
  external: 'all',
  buildLibsFromSource: false,
  generateExportsField: true,
  optimization: true,
  sourceMap: false,
  namedChunks: false,
  vendorChunk: false,
  extractLicenses: true,
  assets: [
    { glob: 'packages/trello/README.md', input: '.', output: '.' },
    // the agent docs (dbx-claude refs) this package ships; the trello-cli binary also embeds them for `trello-cli docs`
    { glob: '**/*.md', input: 'packages/trello/refs', output: 'refs' },
    // the service definitions (dbx-claude services) this package ships
    { glob: '*.json', input: 'packages/trello/services', output: 'services' },
    { glob: 'LICENSE', input: '.', output: '.' }
  ]
};

module.exports = (async () => {
  let config = withNx(options, {});
  config = await applyVisualizer(config, options);
  return config;
})();
