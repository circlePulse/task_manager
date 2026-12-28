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
open "$APP" --args -shotSample YES; sleep 10
osascript -e 'tell application "Planner Native" to quit'; sleep 1
pluginkit -mA -p com.apple.widgetkit-extension | grep circlepulse
cliclick rc:300,500; sleep 1.5; cliclick c:360,516; sleep 5; shot 1-gallery
osascript -e 'tell application "System Events" to get name of every process whose background only is false'
tree NotificationCenter tree-gallery
osascript -e 'tell application "System Events" to keystroke "Planner"'; sleep 4; shot 2-search
tree NotificationCenter tree-search; wc -l $S/*.txt
