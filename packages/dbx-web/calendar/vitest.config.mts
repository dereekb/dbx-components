import { createVitestConfig } from '../../../vitest.preset.config.mjs';

export default createVitestConfig({
  type: 'angular',
  pathFromRoot: import.meta.dirname,
  projectName: 'dbx-web-calendar',
  projectSpecificSetupFiles: ['src/test-setup.ts'],
  test: {
    // `positioning@3.x` ships an ESM bundle inside a CommonJS package, which crashes
    // Vitest's default loader. The calendar component spec mounts the real component, which
    // transitively imports angular-calendar → positioning. Inline both to let Vite transform
    // them like ESM (same fix as dbx-form-calendar).
    server: {
      deps: {
        inline: ['positioning', 'angular-calendar']
      }
    }
  }
});
