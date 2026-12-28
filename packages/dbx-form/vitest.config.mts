import { createVitestConfig } from '../../vitest.preset.config.mjs';

export default createVitestConfig({
  type: 'angular',
  pathFromRoot: import.meta.dirname,
  projectName: 'dbx-form',
  projectSpecificSetupFiles: ['src/test-setup.ts'],
  printConsoleTrace: false,
  test: {
    // The default of the Angular plugin is vmThreads with a worker per CPU, all in one process, and its workers crashed in CI
    // ("Worker exited unexpectedly"). A fork gives its memory back after each file.
    pool: 'forks',
    maxWorkers: 3
  }
});
