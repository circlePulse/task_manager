# Opens Planner once (so macOS learns its widgets), then the widget gallery.
S=/tmp/shots; APP="/tmp/app/Planner Native.app"
shot() { screencapture -x $S/$1.png; }
tree() { osascript -l JavaScript - "$1" <<'J' > $S/$2.txt 2>&1
function run(a) {
  const se = Application("System Events"), p = se.processes.byName(a[0]), out = [];
  function walk(e, d) {
    if (d > 14 || out.length > 700) return;
    let r = "", n = "", v = "", q = "";
    try { r = e.role() } catch (_) {} try { n = e.name() || e.description() } catch (_) {} try { v = e.value() } catch (_) {} try { q = e.position() + " " + e.size() } catch (_) {}
    out.push("  ".repeat(d) + [r, n, v, q].join(" | "));
    let k = []; try { k = e.uiElements() } catch (_) {}
    for (const c of k) walk(c, d + 1);
  }
  for (const w of p.windows()) walk(w, 0);
  return out.join("\n");
}
J
}
[ "$PLACE" = project ] && PLACE="$HOME/task_manager/ios/build-mac/Build/Products/Debug"; mkdir -p "$PLACE"
cp -R "$APP" "$PLACE/"; APP="$PLACE/Planner Native.app"; rm -rf /tmp/app
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f -R "$APP"
open "$APP" --args -shotSample YES; sleep 15
/usr/bin/log show --last 40s --info --style compact --predicate 'process == "linkd"' | cut -c1-500 > $S/linkd.txt; wc -l $S/linkd.txt
osascript -e 'tell application "Planner Native" to quit'; sleep 1
pluginkit -mA -p com.apple.widgetkit-extension | grep circlepulse
launchctl print-disabled gui/$(id -u) | grep -iE "notif|chrono|widget"
launchctl print-disabled user/$(id -u) | grep -iE "notif|chrono|widget"
ps -axo pid,command | grep -iE "notificationcenter|chronod|usernoted" | grep -v grep
for d in gui user; do for l in com.apple.notificationcenterui.agent com.apple.notificationcenterui com.apple.chronod com.apple.usernoted; do launchctl enable $d/$(id -u)/$l; done; done
for f in /System/Library/LaunchAgents/com.apple.notificationcenterui*.plist /System/Library/LaunchAgents/com.apple.chronod.plist; do ls $f && launchctl bootstrap gui/$(id -u) $f; done
open -g /System/Library/CoreServices/NotificationCenter.app; sleep 4
ps -axo pid,command | grep -iE "notificationcenter|chronod|usernoted" | grep -v grep
cliclick rc:300,500; sleep 1.5; cliclick m:350,500 m:360,516; sleep 0.5; cliclick c:360,516; sleep 6; shot 1-gallery
osascript -e 'tell application "System Events" to keystroke "Planner"'; sleep 6; shot 2-search
drag() { cliclick -e 60 m:$1,$2 dd:$1,$2 dm:$(( ($1+$3)/2 )),$(( ($2+$4)/2 )) dm:$3,$4 dm:$3,$4 w:400 du:$3,$4; sleep 2; }
scroll() { osascript -l JavaScript -e "ObjC.import('CoreGraphics'); for (let i=0;i<$1;i++) { const e=\$.CGEventCreateScrollWheelEvent(null,0,1,-60); \$.CGEventPost(0,e); delay(0.05) }"; sleep 2; }
menu() { cliclick rc:460,120; sleep 2; shot $1; cliclick kp:esc; sleep 1; }
if [ "$PART" = lists ]; then
  cliclick m:620,500; scroll 6
  drag 751 648 480 120; sleep 6; shot 3-due
  drag 751 447 730 120; sleep 6; shot 3-both
elif [ "$PART" = strip ]; then
  cliclick m:620,500; scroll 6
  drag 495 648 730 120; sleep 6; shot 3-strip
  cliclick m:620,500; scroll 6; shot 3-more
  drag 750 502 480 120; sleep 6; shot 3-inbox
else
  # An older build's Today widget, set to Up next, then the new build in its place.
  drag 752 592 480 120; sleep 8; cliclick kp:esc; sleep 4; shot 3-esc; cliclick c:835,737; sleep 5; shot 3-old
  menu 3-old-menu
  rm -rf "$APP"; cp -R "/tmp/new/Planner Native.app" "$PLACE/"
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f -R "$APP"
  open "$APP" --args -shotSample YES; sleep 20; osascript -e 'tell application "Planner Native" to quit'; sleep 4; shot 5-new
  menu 5-new-menu
fi
shot 9-end
/usr/bin/log show --last 100s --style compact --predicate 'process == "PlannerMacWidgets"' | grep -E "Request|rror" | cut -c1-300 > $S/ext.txt; wc -l $S/ext.txt
