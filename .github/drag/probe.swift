// Temporary: drags with the real mouse in a WKWebView and logs when the page heard and showed it.
import AppKit
import WebKit
let out = CommandLine.arguments[1], base = CommandLine.arguments[2]
let app = NSApplication.shared; app.setActivationPolicy(.regular)
let W = 1010.0, H = 690.0
let w = NSWindow(contentRect: NSRect(x: 40, y: 40, width: W, height: H), styleMask: [.titled], backing: .buffered, defer: false)
let web = WKWebView(frame: .zero); w.contentView = web
w.setFrameOrigin(NSPoint(x: 5, y: 8)); w.makeKeyAndOrderFront(nil); app.activate()
func js(_ s: String) async -> Any? { do { return try await web.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page) } catch { print("JS", error); return nil } }
let rec = """
if (!window.__r) { window.__r = { ev: [], fr: [], g: [] };
const t = () => performance.timeOrigin + performance.now();
for (const k of ['dragstart','drag','dragenter','dragover','dragend','drop','pointermove','pointercancel','pointerup','mousedown']) addEventListener(k, (e) => window.__r.ev.push([k, t(), e.clientY, e.clientX]), true);
let last = ''; const f = () => { window.__r.fr.push(t());
 const g = document.querySelector('.item.ghost, .item.resizing'); const r = g && g.getBoundingClientRect();
 const s = r ? r.top + ',' + r.bottom + ',' + r.left : ''; if (s !== last) { last = s; window.__r.g.push([t(), r ? r.top : null, r ? r.bottom : null, r ? r.left : null]); }
 requestAnimationFrame(f); }; f(); }
"""
func post(_ type: CGEventType, _ p: CGPoint) { let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)!; e.setIntegerValueField(.mouseEventClickState, value: 1); e.post(tap: .cghidEventTap) }
func now() -> Double { Date().timeIntervalSince1970 * 1000 }
struct Case { let name, view, sel: String; let edge: Bool; let dx: Double }
let cases = [
  Case(name: "week-block", view: "Week", sel: ".col .item.block", edge: false, dx: 0),
  Case(name: "week-across", view: "Week", sel: ".col .item.block", edge: false, dx: 200),
  Case(name: "week-edge", view: "Week", sel: ".col .item.block", edge: true, dx: 0),
  Case(name: "day-block", view: "Day", sel: ".col .item.block", edge: false, dx: 0),
  Case(name: "day-edge", view: "Day", sel: ".col .item.block", edge: true, dx: 0),
  Case(name: "day-task", view: "Day", sel: ".card[draggable=true]", edge: false, dx: 480),
]
func snap(_ n: String) { let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "\(out)/\(n).png"]; try? p.run(); p.waitUntilExit() }
Task { @MainActor in
  print("trusted", AXIsProcessTrusted(), "screen", NSScreen.main!.frame, NSScreen.main!.maximumFramesPerSecond)
  var all: [[String: Any]] = []
  for c in cases {
    web.load(URLRequest(url: URL(string: base)!))
    for _ in 0..<60 { try? await Task.sleep(for: .milliseconds(500)); if await js("return !!document.querySelector('.col .item')") as? Bool == true { break } }
    _ = await js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '\(c.view)')?.click()")
    try? await Task.sleep(for: .seconds(2)); _ = await js(rec)
    // A target in the upper middle of the window, on top at its centre.
    guard let r = await js("""
      const H = innerHeight; const l = [...document.querySelectorAll('\(c.sel)')].map((e) => [e, e.getBoundingClientRect()]).filter(([e, r]) => { const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.height > 12 && r.y > 90 && r.bottom < H - 40 && el && (el === e || e.contains(el)); });
      l.sort((a, b) => Math.abs(a[1].y - H / 2) - Math.abs(b[1].y - H / 2)); if (!l.length) return null;
      const [e, r] = l[0]; return [r.x, r.y, r.width, r.height, e.textContent.length, innerWidth, innerHeight];
    """) as? [Double] else { print(c.name, "no target", await js("return innerWidth + 'x' + innerHeight + ' ' + JSON.stringify([...document.querySelectorAll('.col .item, .card')].map(e => { const r = e.getBoundingClientRect(); return [e.className, r.x|0, r.y|0, r.width|0, r.height|0]; }))") ?? "-"); snap(c.name); continue }
    let cr = w.convertToScreen(web.convert(web.bounds, to: nil)), top = NSScreen.screens[0].frame.height - cr.maxY
    let o = CGPoint(x: cr.minX + r[0] + r[2] / 2 - (c.edge ? 0 : r[2] * 0.2), y: top + r[1] + (c.edge ? r[3] - 2 : r[3] * 0.45))
    print(c.name, r, o, "web", cr)
    if c.name == "week-block" { snap("start") }
    var moves: [[Double]] = []
    await withCheckedContinuation { (k: CheckedContinuation<Void, Never>) in
      Thread.detachNewThread {
        post(.mouseMoved, o); usleep(300_000); post(.leftMouseDown, o); usleep(120_000)
        let t0 = now(); var i = 0; var q = o
        while true {
          let s = (now() - t0) / 1000; if s > 4 { break }
          q = CGPoint(x: o.x + c.dx * min(1, s / 0.6) * (c.name == "week-across" ? cos(s * 1.5) : 1), y: o.y + 160 * sin(s * 2.4) * min(1, s * 4))
          post(.leftMouseDragged, q); moves.append([now(), q.y - top, q.x - cr.minX]); i += 1
          if i == 60 { DispatchQueue.main.async { snap(c.name) } }
          usleep(8000)
        }
        usleep(400_000); post(.leftMouseUp, q); usleep(500_000); k.resume()
      }
    }
    let got = await js("return JSON.stringify(window.__r)") as? String ?? "{}"
    all.append(["name": c.name, "moves": moves, "page": got, "rect": r])
    // Esc, in case a menu is up.
  }
  try! JSONSerialization.data(withJSONObject: all).write(to: URL(fileURLWithPath: "\(out)/log.json")); print("done"); exit(0)
}
app.run()
