import { join } from 'node:path';
import baseLibraryConfig from '../../eslint.config.library.mjs';

/**
 * Why no source of this package imports another `@dereekb/*` package, types included.
 */
export const COMFYUI_NO_SIBLING_MESSAGE = 'This package imports no other @dereekb/* package, types included: each of them pins its peers to one exact version, and npm then refuses to install this one beside an older set. It has to install next to any version.';

const NO_SIBLINGS = { regex: '^@dereekb/(?!comfyui(/|$))', message: COMFYUI_NO_SIBLING_MESSAGE };

/**
 * The import bans of one entry's sources (specs are free to import what they need).
 *
 * @param {object} config
 * @param {string} config.dir - the project's root folder (`import.meta.dirname`); the block applies under `<dir>/src`.
 * @param {{ regex: string, message: string }[]} config.bans - bans beside the one on the sibling packages.
 * @param {boolean} config.node - whether the entry may use Node builtins.
 * @returns {object} the flat-config block.
 */
export function comfyuiEntryBoundaryConfig({ dir, bans, node }) {
  return {
    basePath: join(dir, 'src'), // absolute: nx lints from the workspace root, and the parent's lint also sees the child folder
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: [NO_SIBLINGS, ...bans] }],
      ...(node ? {} : { 'import-x/no-nodejs-modules': 'error' })
    }
  };
}

export default [
  ...baseLibraryConfig,
  comfyuiEntryBoundaryConfig({
    dir: import.meta.dirname,
    node: false,
    bans: [{ regex: '^@dereekb/comfyui(/|$)', message: "Import this package's own modules relatively. The root entry never imports /test: that entry is built from this one." }]
  })
];
