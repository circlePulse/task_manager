# Builds the test widget one way, places it on the desktop and changes its setting.
S=/tmp/shots; mkdir -p $S; shot() { screencapture -x $S/$1.png; }
cd .github/mini && xcodegen > /dev/null && xcodebuild -project Mini.xcodeproj -scheme Mini -destination 'platform=macOS' -derivedDataPath /tmp/dd VARIANT=$VARIANT CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= build | grep -E "error:|BUILD"
P="$HOME/mini"; mkdir -p "$P"; cp -R /tmp/dd/Build/Products/Debug/Minitest.app "$P/"; rm -rf /tmp/dd
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f -R "$P/Minitest.app"
open "$P/Minitest.app"; sleep 12; osascript -e 'tell application "Minitest" to quit'
for d in gui user; do for l in com.apple.notificationcenterui.agent com.apple.notificationcenterui com.apple.chronod com.apple.usernoted; do launchctl enable $d/$(id -u)/$l; done; done
for f in /System/Library/LaunchAgents/com.apple.notificationcenterui*.plist /System/Library/LaunchAgents/com.apple.chronod.plist; do ls $f && launchctl bootstrap gui/$(id -u) $f; done
open -g /System/Library/CoreServices/NotificationCenter.app; sleep 4
ps -axo pid,command | grep -iE "notificationcenter|chronod|usernoted" | grep -v grep
drag() { cliclick -e 60 m:$1,$2 dd:$1,$2 dm:$(( ($1+$3)/2 )),$(( ($2+$4)/2 )) dm:$3,$4 dm:$3,$4 w:400 du:$3,$4; sleep 2; }
cliclick rc:300,500; sleep 1.5; cliclick m:350,500 m:360,516; sleep 0.5; cliclick c:360,516; sleep 6
osascript -e 'tell application "System Events" to keystroke "Minitest"'; sleep 6; shot 1-gallery
drag 495 378 480 120; shot 2-placed
sleep 7; cliclick c:835,737; sleep 6; shot 3-done
cliclick rc:460,120; sleep 2; cliclick m:520,128 m:530,131; sleep 0.4; cliclick c:530,131; sleep 5; shot 4-edit
cliclick c:680,187; sleep 3; shot 5-choices
cliclick m:705,245 m:714,251; sleep 0.4; cliclick c:714,251; sleep 3; shot 6-chosen
cliclick c:676,90; sleep 8; shot 7-after
/usr/bin/log show --last 90s --info --style compact --predicate 'process == "MiniWidget"' | cut -c1-500 > $S/ext.txt
grep -E "MINI got|Programming|choice" $S/ext.txt
