#!/bin/bash

# Copies every .scss file under dist/packages/<package>/src up into the same relative path under dist/packages/<package>.
# Run from the workspace root: sh tools/scripts/copy-package-scss.sh <package>
#
# The caller owns deleting src afterwards, so a non-zero exit here keeps the source files in place.
#
# Each calling project's `build` target lists this file in its `inputs`, since it sits outside the project root.

# Exit immediately if any command fails
set -e

package="${1:?usage: copy-package-scss.sh <package>}"

echo "copying $package scss files"
cd "dist/packages/$package/src"

# Find and copy each .scss file, while echoing the action.
# The inner shell does not inherit `set -e`, and without it a failed copy is hidden by the echo that follows it.
find * -type f -name "*.scss" -exec sh -c '
  set -e
  for filepath; do
    dest_dir="../$(dirname "$filepath")"
    dest_path="../$filepath"
    mkdir -p "$dest_dir"
    cp "$filepath" "$dest_path"
    echo "Copied src/$filepath to $dest_path"
  done
' sh {} +
