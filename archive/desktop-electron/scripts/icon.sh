#!/bin/sh
# The Mac icon, rendered from the iPhone's Icon Composer file (ios/Planner/AppIcon.icon) with
# Xcode's ictool, as build/icon.png (1024 px). electron-builder turns it into the .icns.
set -e
cd "$(dirname "$0")/.."
ICTOOL="/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool"
mkdir -p build
"$ICTOOL" ../ios/Planner/AppIcon.icon --export-image --output-file build/icon.png \
  --platform macOS --rendition Default --width 1024 --height 1024 --scale 1
# Mac icons sit inside a margin (824 px of 1024), so it matches the others in the Dock.
sips -Z 824 build/icon.png >/dev/null
sips --padToHeightWidth 1024 1024 build/icon.png >/dev/null
echo "build/icon.png written"
