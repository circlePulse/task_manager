// Temporary: drags with the real mouse in a WKWebView and logs when the page heard and showed it.
import AppKit
import WebKit
let out = CommandLine.arguments[1], base = CommandLine.arguments[2]
let app = NSApplication.shared; app.setActivationPolicy(.regular)
let W = 1010.0, H = 690.0
let w = NSWindow(contentRect: NSRect(x: 40, y: 40, width: W, height: H), styleMask: [.titled], backing: .buffered, defer: false)
let Z = 0.75; var web: WKWebView!
func fresh() { let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent(); web = WKWebView(frame: NSRect(x: 0, y: 0, width: W, height: H), configuration: c); web.pageZoom = Z; w.contentView = web }
fresh()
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
struct Case { let name, view, sel: String; let edge: Bool; let dx: Double; let css: String }
let B = ".col .item.block:not(.live)"
let css: [(String, String)] = [
  ("plain", ""),
  ("layer", ".item.ghost{will-change:transform}"),
  ("nopic", "body>[aria-hidden]{display:none!important}"),
  ("layer-nobg", ".item.ghost{will-change:transform} .col.dropping{background:none}"),
  ("nodots", ".dotted{background-image:none!important}"),
]
var cases = [Case(name: "warm-up", view: "Week", sel: B, edge: false, dx: 0, css: "")]
for r in 1...3 { for (n, c) in (r % 2 == 0 ? css.reversed() : css) { cases.append(Case(name: "week-\(n)-\(r)", view: "Week", sel: B, edge: false, dx: 0, css: c)) } }
func snap(_ n: String) { let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "\(out)/\(n).png"]; try? p.run(); p.waitUntilExit() }
Task { @MainActor in
  print("trusted", AXIsProcessTrusted(), "screen", NSScreen.main!.frame, NSScreen.main!.maximumFramesPerSecond)
  var all: [[String: Any]] = []
  for c in cases {
    fresh(); web.load(URLRequest(url: URL(string: base)!))
    for _ in 0..<60 { try? await Task.sleep(for: .milliseconds(500)); if await js("return !!document.querySelector('.col .item')") as? Bool == true { break } }
    _ = await js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '\(c.view)')?.click()")
    try? await Task.sleep(for: .seconds(2)); _ = await js(rec); _ = await js("const s = document.createElement('style'); s.textContent = '\(c.css)'; document.head.append(s); return 1")
    // A target in the upper middle of the window, on top at its centre.
    guard let r = await js("""
      const H = innerHeight; const l = [...document.querySelectorAll('\(c.sel)')].map((e) => [e, e.getBoundingClientRect()]).filter(([e, r]) => { const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.height > 12 && r.y > 90 && r.bottom < H - 40 && el && (el === e || e.contains(el)); });
      l.sort((a, b) => Math.abs(a[1].y - H / 2) - Math.abs(b[1].y - H / 2)); if (!l.length) return null;
      const [e, r] = l[0]; return [r.x, r.y, r.width, r.height, e.textContent.length, innerWidth, innerHeight];
    """) as? [Double] else { print(c.name, "no target", await js("return innerWidth + 'x' + innerHeight + ' ' + JSON.stringify([...document.querySelectorAll('.col .item, .card')].map(e => { const r = e.getBoundingClientRect(); return [e.className, r.x|0, r.y|0, r.width|0, r.height|0]; }))") ?? "-"); snap(c.name); continue }
    let cr = w.convertToScreen(web.convert(web.bounds, to: nil)), top = NSScreen.screens[0].frame.height - cr.maxY
    let o = CGPoint(x: cr.minX + Z * (r[0] + r[2] / 2 - (c.edge ? 0 : r[2] * 0.2)), y: top + Z * (r[1] + (c.edge ? r[3] - 2 : r[3] * 0.45)))
    print(c.name, r, o, "web", cr)
    if c.name == "week-block" { snap("start") }
    var moves: [[Double]] = []
    await withCheckedContinuation { (k: CheckedContinuation<Void, Never>) in
      Thread.detachNewThread {
        if c.name == "warm-up" { let k = CGPoint(x: cr.minX + 300, y: top - 12); post(.mouseMoved, k); post(.leftMouseDown, k); post(.leftMouseUp, k); usleep(500_000) }
        post(.mouseMoved, o); usleep(300_000); post(.leftMouseDown, o); usleep(120_000)
        let t0 = now(); var i = 0; var q = o
        while true {
          let s = (now() - t0) / 1000; if s > 4 { break }
          q = CGPoint(x: o.x + c.dx * min(1, s / 0.6) * (c.name == "week-across" ? cos(s * 1.5) : 1), y: o.y - 110 * sin(s * 2.4) * min(1, s * 4))
          post(.leftMouseDragged, q); moves.append([now(), (q.y - top) / Z, (q.x - cr.minX) / Z]); i += 1
          usleep(8000)
        }
        usleep(300_000); if c.name.hasSuffix("-1") { snap(c.name) }; usleep(200_000); post(.leftMouseUp, q); usleep(500_000); k.resume()
      }
    }
    let got = await js("return JSON.stringify(window.__r)") as? String ?? "{}"
    all.append(["name": c.name, "moves": moves, "page": got, "rect": r])
    // Esc, in case a menu is up.
  }
  try! JSONSerialization.data(withJSONObject: all).write(to: URL(fileURLWithPath: "\(out)/log.json")); print("done"); exit(0)
}
app.run()
