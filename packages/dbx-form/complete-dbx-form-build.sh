#!/bin/bash

# Exit immediately if any command fails
set -e

# Copy all .scss files from src to map to respective directories, or creating that directory if it does not exist
sh tools/scripts/copy-package-scss.sh dbx-form

# delete src
echo "cleaning up dbx-form scss files"
rm -r dist/packages/dbx-form/src

echo "copying dbx-form license"
cp LICENSE dist/packages/dbx-form
