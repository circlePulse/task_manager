# Temporary: switches and a log for finding out when a held block turns into a drag. Not for release.
import re
def sub(p, pairs):
    s = open(p).read()
    for a, b in pairs:
        assert s.count(a) == 1, (p, s.count(a), a); s = s.replace(a, b)
    open(p, 'w').write(s)
T = 'ios/Planner/TodayView.swift'; S = 'ios/Planner/Store.swift'
sub(S, [
 ('func beginBlockDrag(_ id: String) {', 'func beginBlockDrag(_ id: String) { xlog("lift block");'),
 ('func beginEventDrag(_ e: CalEvent) {', 'func beginEventDrag(_ e: CalEvent) { xlog("lift event");'),
 ('func beginDrag(_ id: String) {', 'func beginDrag(_ id: String) { xlog("lift task");'),
 ('        guard !draggingTask else { return }\n        draggingTask = true; dragReachedCalendar = true', '        guard !draggingTask else { return }\n        xlog("over calendar"); draggingTask = true; dragReachedCalendar = true'),
 ('    func dragEnded(_ key: String) {\n', '    func dragEnded(_ key: String) {\n        xlog("item let go: \\(key.prefix(5))")\n'),
])
open(S, 'a').write('''
func xflag(_ k: String) -> Bool { UserDefaults.standard.bool(forKey: k) }
func xlog(_ s: String) {
    let line = String(format: "%.2f  ", ProcessInfo.processInfo.systemUptime) + s + "\\n"
    if let h = FileHandle(forWritingAtPath: "/tmp/xdrag.log") { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close() } else { try? line.write(toFile: "/tmp/xdrag.log", atomically: false, encoding: .utf8) }
}
struct XMenu: ViewModifier {
    let store: Store, e: CalEvent
    func body(content: Content) -> some View { if xflag("xNoMenu") { content } else { content.contextMenu { EventMenuItems(store: store, e: e) } } }
}
''')
sub(T, [
 ('.contextMenu { EventMenuItems(store: store, e: e) }', '.modifier(XMenu(store: store, e: e))'),
 ('                    dropped: { id, loc in\n', '                    dropped: { id, loc in\n                        xlog("dropped \\(id ?? "nil")")\n'),
 ('        g.minimumPressDuration = 0.35\n', '        g.minimumPressDuration = 0.35; g.isEnabled = !xflag("xNoHold"); g.delegate = context.coordinator\n'),
 ('    func handleUIGestureRecognizerAction(_ g: UILongPressGestureRecognizer, context: Context) {\n        let p = context.converter.localLocation\n',
  '''    func makeCoordinator(converter: CoordinateSpaceConverter) -> Gate { Gate() }
    final class Gate: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool { !xflag("xGate") }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { xflag("xBoth") }
    }
    func handleUIGestureRecognizerAction(_ g: UILongPressGestureRecognizer, context: Context) {
        let p = context.converter.localLocation
        if g.state != .changed { xlog("hold-to-add state \\(g.state.rawValue)") }
'''),
])
runs = [('Block', 'Final Paper', f, h) for f in ['', 'xNoHold'] for h in (0.6, 1.0, 2.5)] + [('Block', 'Final Paper', 'xGate', 1.0), ('Block', 'Final Paper', 'xBoth', 1.0)] \
     + [('Event', 'Dentist', '', 0.6), ('Event', 'Dentist', 'xNoMenu', 0.6), ('Event', 'Dentist', 'xNoMenu', 1.0), ('Event', 'Dentist', 'xNoHold', 1.0)]
out = '''import XCTest
final class ProbeTests: XCTestCase {
    func log(_ s: String) { let p = "/tmp/xdrag.log"; let old = (try? String(contentsOfFile: p, encoding: .utf8)) ?? ""; try? (old + s + "\\n").write(toFile: p, atomically: true, encoding: .utf8) }
    func go(_ kind: String, _ title: String, _ flag: String, _ hold: Double) {
        let app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotDetent", "small", "-stripFolded", "YES", "-shotZoom", "34", "-shotDayOffset", kind == "Block" ? "1" : "0"] + (kind == "Block" ? [] : ["-shotMenus", "YES"]) + (flag.isEmpty ? [] : ["-" + flag, "YES"])
        app.launch(); sleep(5)
        log("== \\(kind) \\(flag) held \\(hold)")
        let t = app.staticTexts[title].firstMatch, was = t.frame.minY
        t.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: hold, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.55)), withVelocity: .slow, thenHoldForDuration: 1)
        let now = app.staticTexts[title].firstMatch
        log("   -> menu open: \\(app.buttons["Duplicate block"].exists || app.buttons["Duplicate"].exists), moved by \\(now.exists ? now.frame.minY - was : -1)")
    }
'''
for i, (k, t, f, h) in enumerate(runs): out += f'    func test{i:02d}() {{ go("{k}", "{t}", "{f}", {h}) }}\n'
open('ios/UITests/ProbeTests.swift', 'w').write(out + '}\n')
