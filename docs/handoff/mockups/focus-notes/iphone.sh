#!/bin/sh
# Draws the iPhone mock-up (iphone.swift) next to it, or in the folder given.
# Needs a Mac with Xcode 26 or later.
set -e
cd "$(dirname "$0")/../../../.."
bin="$(mktemp -d)/focus-notes"
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos26.0" -o "$bin" \
  ios/Planner/Theme.swift ios/Mac/Colors.swift docs/handoff/mockups/focus-notes/iphone.swift
"$bin" "${1:-docs/handoff/mockups/focus-notes}" ios/Planner/Fonts/JetBrainsMono.ttf
