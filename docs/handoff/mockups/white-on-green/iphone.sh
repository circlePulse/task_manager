#!/bin/sh
# Draws the iPhone pieces (iphone.swift) into the folder given, or build/ next to it. Needs a Mac with Xcode 26 or later.
set -e
cd "$(dirname "$0")/../../../.."
out="${1:-docs/handoff/mockups/white-on-green/build}"; mkdir -p "$out"
bin="$(mktemp -d)/white-on-green"
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos26.0" -o "$bin" \
  ios/Planner/Theme.swift ios/Mac/Colors.swift docs/handoff/mockups/white-on-green/iphone.swift
"$bin" "$out" ios/Planner/Fonts/JetBrainsMono.ttf
