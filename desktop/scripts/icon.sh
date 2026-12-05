#!/bin/sh
# The Mac icon, rendered from the iPhone's Icon Composer file (ios/Planner/AppIcon.icon) with
# Xcode's ictool, as build/icon.png (1024 px). electron-builder turns it into the .icns.
set -e
cd "$(dirname "$0")/.."
ICTOOL="/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool"
mkdir -p build
"$ICTOOL" ../ios/Planner/AppIcon.icon --export-image --output-file build/icon.png \
  --platform macOS --rendition Default --width 1024 --height 1024 --scale 1
echo "build/icon.png written"
