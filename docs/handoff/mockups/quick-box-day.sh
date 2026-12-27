#!/bin/sh
# Draws the quick box day view mock-ups (quick-box-day.swift) next to it. Needs a Mac with Xcode 26.
set -e
cd "$(dirname "$0")/../../.."
bin="$(mktemp -d)/quick-box-day"
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos26.0" -o "$bin" \
  ios/Planner/Theme.swift ios/Mac/Colors.swift docs/handoff/mockups/quick-box-day.swift
"$bin" docs/handoff/mockups ios/Planner/Fonts/JetBrainsMono.ttf
