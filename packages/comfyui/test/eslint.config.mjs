import baseLibraryConfig from '../../../eslint.config.library.mjs';
import { comfyuiEntryBoundaryConfig } from '../eslint.config.mjs';

// a Node entry: the fake server listens on 127.0.0.1
export default [
  ...baseLibraryConfig,
  comfyuiEntryBoundaryConfig({
    dir: import.meta.dirname,
    node: true,
    bans: [
      { regex: '^@dereekb/comfyui/test(/|$)', message: "Import this entry's own modules relatively." },
      { regex: '^(vitest(/|$)|@vitest/)', message: 'The fake never loads a test runner: it must run outside vitest and needs no vitest peer.' }
    ]
  })
];
