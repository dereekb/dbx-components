const { withNx } = require('@nx/rollup/with-nx');
const applyVisualizer = require('../../rollup.visualizer.config.cjs');

const options = {
  importPath: '@dereekb/nestjs',
  main: './src/index.ts',
  outputPath: '../../dist/packages/nestjs',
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
    { glob: 'packages/nestjs/README.md', input: '.', output: '.' },
    // the service definitions (dbx-claude services) this package ships
    { glob: '*.json', input: 'packages/nestjs/services', output: 'services' },
    { glob: 'LICENSE', input: '.', output: '.' }
  ]
};

module.exports = (async () => {
  let config = withNx(options, {});
  config = await applyVisualizer(config, options);
  return config;
})();
