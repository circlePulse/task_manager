# Tries the built Mac app on a cloud Mac against the stand-in cloud. PART: box, clock or sound.
cd "$(dirname "$0")"; D=$PWD; S=/tmp/shots; mkdir -p $S; : > $S/log.txt; touch /tmp/snap
shot() { screencapture -x $S/$1.png; cp /tmp/web.jpg $S/$1-web.jpg 2>/dev/null; }
ui() { osascript -l JavaScript $D/ui.js "$@" 2>/dev/null; }
keys() { osascript -e "tell application \"System Events\" to keystroke \"$1\""; }
code() { osascript -e "tell application \"System Events\" to key code $1 $2"; }
enter() { code 36; }; box() { code 49 "using option down"; }
bar() { ui bar; }
note() { echo "$(date +%T) $*" | tee -a $S/notes.txt; }
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain /tmp/app/cert.pem
CERT=/tmp/app/cert.pem KEY=/tmp/app/key.pem node fake-cloud.cjs & CLOUD=$!
sleep 1; node seed.cjs base
curl -s -o /dev/null -w "cloud over https: %{http_code}\n" https://localhost:8443/auth/v1/user
open "/tmp/app/Planner Native.app"; sleep 10; shot 01-open
note "bar signed out: $(bar)"
# The quick box, signed out: it asks, and ↩ opens the sign-in.
box; sleep 1.5; shot 02-box-signed-out
enter; sleep 2; shot 03-sign-in-window; ui tree > $S/03-tree.txt
keys "a@example.com"; code 48; keys "password"; sleep .5; shot 04-typed; enter; sleep 5; shot 05-native-in
note "bar signed in: $(bar)"
# The window's own sign-in.
at=$(ui AXTextField "you@example.com"); [ -z "$at" ] && at=$(ui AXTextField "Email"); note "email field: $at"
ui tree > $S/06-tree.txt
cliclick c:$at; sleep .5; keys "a@example.com"; code 48; keys "password"; enter; sleep 6; shot 06-window-in

[ "$PART" = box ] || rm /tmp/snap
if [ "$PART" = box ]; then
  box; sleep 1.2; shot 10-box-signed-in
  # Added and opened straight away, the cloud answering at once.
  keys "Buy stamps today"; sleep .6; enter; sleep 1.2
  box; sleep .8; keys "stamps"; sleep .6; code 125; sleep .2; shot 11-found; enter
  sleep .6; shot 12-opened-0.6s; sleep 1.5; shot 13-opened-2s; code 53; sleep .5
  # The same with the cloud out of reach for a few seconds.
  box; sleep .8; keys "Call the plumber today"; sleep .6; kill -STOP $CLOUD; enter; sleep 1.2
  box; sleep .8; keys "plumber"; sleep .6; code 125; sleep .2; enter
  sleep 2; shot 14-slow-cloud-waiting; ui tree | grep -iE "opening|deleted|plumber" > $S/14-words.txt
  kill -CONT $CLOUD; sleep 5; shot 15-slow-cloud-arrived; ui tree | grep -iE "opening|deleted|plumber" > $S/15-words.txt
  head -5 $S/14-words.txt $S/15-words.txt
  node seed.cjs records
elif [ "$PART" = clock ]; then
  # Past the next minute, with no timer on.
  sleep 5; a=$(wc -l < $S/log.txt); note "idle from here, bar: $(bar)"; sleep 75
  note "75 s idle:"; tail -n +$((a+1)) $S/log.txt | cut -d' ' -f2- | sort | uniq -c | tee -a $S/notes.txt
  # A running timer still counts every second, and stops being drawn once it stops.
  node seed.cjs timer 5; sleep 3; shot 20-timer; a=$(wc -l < $S/log.txt); sleep 10
  note "10 s of a timer:"; tail -n +$((a+1)) $S/log.txt | tee -a $S/notes.txt | wc -l
  node seed.cjs stop; sleep 3; note "stopped, bar: $(bar)"; a=$(wc -l < $S/log.txt); sleep 20
  note "20 s after: $(tail -n +$((a+1)) $S/log.txt | grep -c draw) drawn"
  # Midnight, ten seconds off.
  sudo systemsetup -setusingnetworktime off >/dev/null 2>&1
  sudo date "$(date +%m%d)2359$(date +%Y).48"; sleep 4; note "before midnight, bar: $(bar)"; shot 21-before-midnight
  sleep 14; note "after midnight, bar: $(bar)"; shot 22-after-midnight; date
else
  for w in open closed; do
    [ $w = closed ] && { code 13 "using command down"; sleep 1; note "windows now: $(osascript -e 'tell application "System Events" to count windows of process "Planner Native"')"; [ "$(osascript -e 'tell application "System Events" to count windows of process "Planner Native"')" = 0 ] || { at=$(osascript -e 'tell application "System Events" to get position of window 1 of process "Planner Native"' | tr -d ' '); cliclick c:$(( ${at%,*}+22 )),$(( ${at#*,}+26 )); sleep 1; }; shot 30-closed; }
    for i in 1 2 3; do
      echo "--- $w $i" >> $S/log.txt; node seed.cjs timer $(( 54 + i )); sleep 14
      node seed.cjs stop; sleep 24 # longer than the quiet spell after a sound
    done
  done
  grep -E "PHASE|---" $S/log.txt | tee -a $S/notes.txt
  shot 31-end
fi
kill $CLOUD
