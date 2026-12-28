import { createVitestConfig } from '../../vitest.preset.config.mjs';

export default createVitestConfig({
  type: 'angular',
  pathFromRoot: import.meta.dirname,
  projectName: 'dbx-firebase',
  projectSpecificSetupFiles: ['src/test-setup.ts'],
  requiresFirebaseEnvironment: true,
  test: {
    // More than one worker also makes the preset use forks. The default of the Angular plugin is vmThreads with a worker per CPU, all in
    // one process: next to the emulators in CI it ran out of memory, and the process was killed without a word.
    maxWorkers: 3
  }
});
