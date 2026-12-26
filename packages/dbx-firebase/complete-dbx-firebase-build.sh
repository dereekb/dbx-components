#!/bin/bash

# Exit immediately if any command fails
set -e

# Copy all .scss files from src to map to respective directories, or creating that directory if it does not exist
sh tools/scripts/copy-package-scss.sh dbx-firebase

# copy the assets folder out of src so it can be accessed
echo "copying dbx-firebase asset files"
cd dist/packages/dbx-firebase
mkdir -p src/assets
cp -r src/assets assets

# delete src
echo "cleaning up dbx-firebase scss files"
rm -r src

echo "copying dbx-firebase license"
cd ../../..
cp LICENSE dist/packages/dbx-firebase
