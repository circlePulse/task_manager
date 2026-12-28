#!/bin/sh
# Draws the iPhone notes mock-ups (iphone-notes-add.swift) next to it, or in the folder given.
# Needs a Mac with Xcode 26 or later.
set -e
cd "$(dirname "$0")/../../.."
bin="$(mktemp -d)/iphone-notes-add"
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos26.0" -o "$bin" \
  ios/Planner/Theme.swift ios/Mac/Colors.swift docs/handoff/mockups/iphone-notes-add.swift
"$bin" "${1:-docs/handoff/mockups}" ios/Planner/Fonts/JetBrainsMono.ttf
