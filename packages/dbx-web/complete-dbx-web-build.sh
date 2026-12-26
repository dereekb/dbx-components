#!/bin/bash

# Exit immediately if any command fails
set -e

# Copy all .scss files from src to map to respective directories, or creating that directory if it does not exist
sh tools/scripts/copy-package-scss.sh dbx-web

# delete src
echo "cleaning up dbx-web scss files"
rm -r dist/packages/dbx-web/src

echo "copying dbx-web license"
cp LICENSE dist/packages/dbx-web

# ng-packagr writes a `.npmignore` that excludes ALL nested package.json files.
# The rollup-built eslint subpath needs its own to ship: it carries that entry
# point's `peerDependencies` and its `"type": "module"` declaration, which is
# what makes `eslint/index.esm.js` an unambiguous ES module for Node.
# Whitelist `eslint/package.json` so it ships in the npm tarball.
echo "preserving dbx-web/eslint/package.json in npm publish"
NPMIGNORE_FILE=dist/packages/dbx-web/.npmignore
if ! grep -q '^!eslint/package.json$' "$NPMIGNORE_FILE"; then
  printf '\n!eslint/package.json\n' >> "$NPMIGNORE_FILE"
fi
