#!/bin/sh
# Tries the Mac quick box off screen (ios/MacLab/SelfTest.swift): nothing shows on the screen and
# nothing is typed for you. Build the QuickBoxLab scheme (Debug) into ios/build-mac first; the
# pictures go in the folder given (default: a new temporary one). Its parts run side by side, each
# with preferences of its own. It runs in a time zone where it's early afternoon, so the day it
# draws has a morning behind it and an evening ahead.
#   sh scripts/quick-box-test.sh [folder] [part…]
out="${1:-$(mktemp -d)}"
[ $# -gt 0 ] && shift
[ $# -eq 0 ] && set -- idle views typing dragging clicking moving closing choosing days signedout sounds pictures
app="$(cd "$(dirname "$0")/../ios" && pwd)/build-mac/Build/Products/Debug/Quick Box Lab.app"
h=$(date -u +%H); h=$(( 13 - ${h#0} ))
[ $h -gt 12 ] && h=$(( h - 24 ))
if [ $h -ge 0 ]; then tz="Etc/GMT-$h"; else tz="Etc/GMT+$(( -h ))"; fi
mkdir -p "$out"; out="$(cd "$out" && pwd)"
echo "pictures: $out ($tz)"
id=io.circlepulse.planner.quickboxlab
one() {
  # A copy of the lab with a name of its own, so the parts don't change each other's view.
  rm -rf "$out/$1.app"; cp -Rc "$app" "$out/$1.app"
  plutil -replace CFBundleIdentifier -string "$id.$1" "$out/$1.app/Contents/Info.plist"
  # Renamed, a signed build is no longer valid and macOS won't run it: sign the copy again, for this Mac only.
  codesign --force --deep --sign - "$out/$1.app" 2>/dev/null || { echo "couldn't sign the test copy" > "$out/$1.log"; return 1; }
  TZ="$tz" perl -e 'alarm 90; exec @ARGV' "$out/$1.app/Contents/MacOS/Quick Box Lab" -selfTest "$out" -part "$1" > "$out/$1.log" 2>&1
  r=$?
  rm -rf "$out/$1.app"; defaults delete "$id.$1" >/dev/null 2>&1
  return $r
}
show() { grep -v 'sandbox_extension' "$out/$1.log"; }
# First a few seconds that send nothing: it must not take the keyboard or come to the front.
one quiet; r=$?; show quiet
[ $r -eq 0 ] || { echo "Stopped before testing anything."; exit $r; }
[ "$*" = quiet ] && exit 0
pids=""
for p in "$@"; do one "$p" & pids="$pids $!"; done
bad=0; for i in $pids; do wait "$i" || bad=1; done
for p in "$@"; do show "$p"; done
exit $bad
