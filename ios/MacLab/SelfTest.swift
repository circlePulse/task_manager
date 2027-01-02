// Tries the quick box by itself, off screen: `Quick Box Lab -selfTest <folder>` (debug builds only).
// The box's window can't become the key window and is only ever put behind all others, far below the
// screens, and the app is never active, so nothing shows and your typing stays where it is. Keys, clicks and drags are made here and handed
// straight to the window, never through the system's event queue: any key that comes by the queue is
// someone's own, and the test quits at once, keeping nothing of it. Prints each check, saves pictures
// of the box in the folder, and exits (1 if any failed, 3 if it stopped itself).
// Run it in a time zone where it's early afternoon for the fullest day (scripts/quick-box-test.sh does).
#if DEBUG
import AppKit
import SwiftUI

final class SelfTestApp: NSApplication {
    /// The event being handed over, which the app would otherwise know from its queue.
    nonisolated(unsafe) static var handing: NSEvent?
    override var currentEvent: NSEvent? { Self.handing ?? super.currentEvent }
    override func sendEvent(_ e: NSEvent) {
        if [.keyDown, .keyUp, .flagsChanged].contains(e.type) { SelfTest.quit("a key came that the test didn't send") }
        super.sendEvent(e)
    }
}

/// The box's window, unable to take the keyboard or come on the screen.
final class TestPanel: QuickBoxPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func makeKey() {}
    override func makeMain() {}
    override func makeKeyAndOrderFront(_ sender: Any?) {}
    override func orderFront(_ sender: Any?) {}
    override func orderFrontRegardless() {}
    override func constrainFrameRect(_ r: NSRect, to screen: NSScreen?) -> NSRect { r }
    /// A pretend screen far below the real ones, a pretend pointer, and taps that are only counted.
    static let pretend = NSRect(x: 0, y: -21000, width: 1440, height: 875)
    static var at = NSPoint.zero, taps = 0
    override var pointer: NSPoint { Self.at }
    override func area(at p: NSPoint?) -> NSRect? { Self.pretend }
    override func tap() { Self.taps += 1 }
    override func becomeKey() { SelfTest.quit("the box was given the keyboard") }
    override func giveUpKeys() { SelfTest.quit("the box thought it had the keyboard") }
}

@MainActor enum SelfTest {
    static var folder: URL? {
        let a = CommandLine.arguments
        return a.firstIndex(of: "-selfTest").flatMap { a.indices.contains($0 + 1) ? URL(fileURLWithPath: a[$0 + 1]) : nil }
    }
    nonisolated static func quit(_ why: String) -> Never { print("STOPPED: \(why)"); fflush(stdout); exit(3) }
    static var inFront: pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }
    /// Looked at before and after everything sent, and all the time in between.
    static func checkKeyboard() {
        if NSApp.isActive || NSApp.keyWindow != nil || inFront == getpid() { quit("the test came to the front") }
        if let p = panel, p.isKeyWindow || p.isMainWindow || p.canBecomeKey || NSScreen.screens.contains(where: { $0.frame.intersects(p.frame) }) { quit("the box was given the keyboard or put on the screen") }
    }
    /// How clicks are handed over: to the window, through the app, or (last) by the app's own queue.
    static var way = 0
    static func findWay() async {
        await open(.list)
        for w in 0...2 {
            way = w; opened = []
            await click(find("Workout")?.mid)
            if opened == ["Workout"] { print("clicks reach the box (way \(w))"); return }
        }
        print("clicks never reach the box: window \(panel!.windowNumber > 0 ? "listed" : "not listed")")
    }
    /// Straight to the box, not through the queue.
    static func hand(_ e: NSEvent) {
        guard let p = panel else { return }
        checkKeyboard()
        SelfTestApp.handing = e; defer { SelfTestApp.handing = nil }
        if e.type == .keyDown, e.modifierFlags.contains(.command), p.performKeyEquivalent(with: e) { return }
        switch e.type == .keyDown || e.type == .keyUp ? 0 : way {
        case 1: NSApp.sendEvent(e)
        case 2: NSApp.postEvent(e, atStart: false) // only the pointer's, and only to this app
        default: p.sendEvent(e)
        }
        checkKeyboard()
    }
    nonisolated(unsafe) static var panel: TestPanel?
    static var opened: [String] = [], closed = 0, signIns = 0, failed: [String] = [], passed = 0
    static let store = Store.shared
    static let today = startOfDay(Date())

    static func main() {
        let app = SelfTestApp.shared
        app.setActivationPolicy(.prohibited)
        // SwiftUI makes its accessibility tree only once something asks for it.
        app.setValue(true, forAccessibility: "AXEnhancedUserInterface")
        Timer.scheduledTimer(withTimeInterval: 0.02, repeats: true) { _ in MainActor.assumeIsolated { checkKeyboard() } }
        Task { @MainActor in
            await wait(1500) // the app is up
            await run()
            print(failed.isEmpty ? "QUICK BOX: all \(passed) passed" : "QUICK BOX: \(failed.count) failed, \(passed) passed\n" + failed.map { "  - \($0)" }.joined(separator: "\n"))
            exit(failed.isEmpty ? 0 : 1)
        }
        app.run()
    }

    static func expect(_ ok: Bool, _ what: String, _ got: @autoclosure () -> String = "") {
        if ok { passed += 1; print("ok    \(what)") } else { let g = got(); failed.append(what + (g.isEmpty ? "" : " (\(g))")); print("FAIL  \(what)\(g.isEmpty ? "" : " (\(g))")") }
    }
    static func wait(_ ms: Int) async {
        checkKeyboard()
        try? await Task.sleep(for: .milliseconds(ms))
    }

    // MARK: The box

    static func open(_ v: BoxView, dark: Bool = true, closeAfterAdding: Bool = false, signedOut: Bool = false, empty: Bool = false) async {
        opened = []; closed = 0; signIns = 0
        fill()
        if empty { store.tasks = []; store.blocks = []; store.events = [] }
        UserDefaults.standard.set(v.rawValue, forKey: BoxView.key)
        let box = QuickBoxView(look: .solid, onOpen: { opened.append($0.title) }, onClose: { closed += 1 }, signedOut: signedOut, onSignIn: { signIns += 1 }, closeAfterAdding: closeAfterAdding).environment(store)
        let p = TestPanel(box)
        p.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        panel = p
        QuickBoxPanel.shown = p
        p.fit(v) // on the pretend screen, before it's in the window list
        p.level = .normal
        p.orderBack(nil) // a window has to be in the list for clicks to reach it
        checkKeyboard()
        await wait(350)
        if let f = field { p.makeFirstResponder(f); f.currentEditor()?.selectedRange = NSRange(location: (f.stringValue as NSString).length, length: 0) }
        // The accessibility tree fills in a moment after it's first asked for.
        for _ in 0..<40 where !tree().contains(where: { $0.text == "esc" }) || (v != .list && !tree().contains { $0.text == "4 PM" }) { await wait(50) }
        await wait(100)
    }
    static func views(_ v: NSView?) -> [NSView] { v.map { [$0] + $0.subviews.flatMap(views) } ?? [] }
    static var field: NSTextField? { views(panel?.contentView).compactMap { $0 as? NSTextField }.first { $0.isEditable } }
    static var line: String { field?.stringValue ?? "?" }
    static var view: BoxView { .saved }

    static func shot(_ name: String) {
        guard let folder, let v = panel?.contentView, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return }
        v.cacheDisplay(in: v.bounds, to: rep)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? rep.representation(using: .png, properties: [:])?.write(to: folder.appendingPathComponent(name + ".png"))
    }

    /// The box's colour at a point, and whether it has turned greener (the landing block has no words of its own to a screen reader).
    static func colour(_ at: CGPoint) -> NSColor? {
        guard let v = panel?.contentView, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return nil }
        v.cacheDisplay(in: v.bounds, to: rep)
        let k = CGFloat(rep.pixelsWide) / v.bounds.width
        return rep.colorAt(x: Int(at.x * k), y: Int((v.bounds.height - at.y) * k))?.usingColorSpace(.sRGB)
    }
    static func greener(_ at: CGPoint, than old: NSColor?) -> Bool {
        guard let a = colour(at), let old else { return false }
        return (a.greenComponent - a.redComponent) - (old.greenComponent - old.redComponent) > 0.05
    }

    // MARK: What's in it (its accessibility tree: words and where they are, in the window)

    struct Found { let text: String; let role: String; let rect: CGRect; var mid: CGPoint { CGPoint(x: rect.midX, y: rect.midY) } }
    static func tree() -> [Found] {
        var out: [Found] = []
        // SwiftUI's elements answer the accessibility methods without declaring the protocol.
        func ask(_ o: NSObject, _ s: String) -> Any? { o.responds(to: Selector((s))) ? o.perform(Selector((s)))?.takeUnretainedValue() : nil }
        func walk(_ o: Any, _ depth: Int) {
            guard depth < 60, let e = o as? NSObject, let p = panel else { return }
           
            let words = ["accessibilityLabel", "accessibilityValue", "accessibilityTitle"].compactMap { ask(e, $0) as? String }.filter { !$0.isEmpty }
            if let t = words.first?.replacingOccurrences(of: "\u{202F}", with: " ").replacingOccurrences(of: "\u{A0}", with: " "), let r = (e as AnyObject).accessibilityFrame?() { out.append(Found(text: t, role: ask(e, "accessibilityRole") as? String ?? "", rect: p.convertFromScreen(r))) }
            for c in ask(e, "accessibilityChildren") as? [Any] ?? [] { walk(c, depth + 1) }
        }
        if let v = panel?.contentView { walk(v, 0) }
        return out
    }
    static func all(_ text: String) -> [Found] { tree().filter { $0.text.contains(text) } }
    static func find(_ text: String, left: Bool? = nil) -> Found? {
        all(text).filter { f in left.map { $0 == (f.rect.midX < 40 + 390) } ?? true }.min { $0.text.count < $1.text.count }
    }
    /// A time's place on the hours, from the hour labels (window coordinates: up is more).
    static func y(_ m: Int) -> CGFloat? {
        let t = tree()
        for h in 0...24 {
            let l = h % 24 == 0 ? "12 AM" : h == 12 ? "12 PM" : h < 12 ? "\(h) AM" : "\(h - 12) PM"
            if let f = t.first(where: { $0.text == l }), !(h == 24 && m < 720) { return f.rect.midY - CGFloat(m - (h == 0 ? 24 : h) * 60) / 60 * boxHourH }
        }
        return nil
    }
    static var hoursX: CGFloat { view == .both ? 40 + 391 + 58 + 200 : 40 + 58 + 200 }

    // MARK: Keys and the pointer

    static func key(_ chars: String, _ code: UInt16, _ mods: NSEvent.ModifierFlags = []) async {
        guard let p = panel else { return }
        for t in [NSEvent.EventType.keyDown, .keyUp] {
            if let e = NSEvent.keyEvent(with: t, location: .zero, modifierFlags: mods, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: p.windowNumber, context: nil,
                                        characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: code) { hand(e) }
        }
        await wait(40)
    }
    static func type(_ s: String) async { for c in s { await key(String(c), 0) }; await wait(400) }
    static func tab(back: Bool = false) async { await key(back ? "\u{19}" : "\t", 48, back ? .shift : []); await wait(250) }
    static func down() async { await key("\u{F701}", 125, [.function, .numericPad]) }
    static func up() async { await key("\u{F700}", 126, [.function, .numericPad]) }
    static func enter(command: Bool = false) async { await key("\r", 36, command ? .command : []); await wait(200) }
    static func esc() async { await key("\u{1B}", 53); await wait(100) }

    static var presses = 100
    static func mouse(_ t: NSEvent.EventType, _ at: CGPoint) {
        if t == .leftMouseDown { presses += 1 }
        guard let p = panel, let e = NSEvent.mouseEvent(with: t, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: p.windowNumber, context: nil, eventNumber: presses, clickCount: 1, pressure: t == .leftMouseUp ? 0 : 1) else { return }
        hand(e)
    }
    static func click(_ at: CGPoint?) async {
        guard let at else { return }
        mouse(.leftMouseDown, at); await wait(40); mouse(.leftMouseUp, at); await wait(300)
    }
    static func press(_ a: CGPoint, to b: CGPoint) async {
        mouse(.leftMouseDown, a); await wait(40)
        for i in 1...12 { let k = CGFloat(i) / 12; mouse(.leftMouseDragged, CGPoint(x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k)); await wait(16) }
        await wait(80)
    }
    static func release(_ at: CGPoint) async { mouse(.leftMouseUp, at); await wait(300) }

    // MARK: The checks

    static func hm(_ h: Int, _ m: Int = 0) -> Int { h * 60 + m }
    static func block(_ title: String) -> Block? { store.blocks.last { store.task($0.taskId)?.title == title } }
    static func when(_ b: Block?) -> String { b.map { "\(daysBetween(today, $0.start))d \(fmtTime($0.start))–\(fmtTime($0.end))" } ?? "no block" }
    static func isAt(_ b: Block?, _ s: Int, _ e: Int, day: Date = today) -> Bool { b.map { $0.start == at(day, s) && $0.end == at(day, e) } ?? false }

    static func run() async {
        if CommandLine.arguments.contains("-tree") { await open(.both); for f in tree() { print(f.role, f.text, f.rect.integral) }; shot("tree"); return }
        // One part (-part dragging), or all of them.
        let parts: [(String, () async -> Void)] = [("quiet", quiet), ("idle", idle), ("views", views), ("typing", typing), ("dragging", dragging), ("clicking", clicking), ("moving", moving), ("closing", closing), ("choosing", choosing), ("days", days), ("signedout", signedOut), ("sounds", sounds), ("pictures", pictures)]
        let a = CommandLine.arguments, only = a.firstIndex(of: "-part").flatMap { a.indices.contains($0 + 1) ? a[$0 + 1] : nil }
        if let only, ["views", "dragging", "clicking", "days", "signedout"].contains(only) { await findWay() }
        for (n, f) in parts where only == nil || only == n { await f() }
    }

    /// Sends nothing at all: the box is made, and the keyboard and the app in front stay as they were.
    static func quiet() async {
        print("— Quiet")
        await open(.both)
        let front = inFront
        for _ in 0..<60 { checkKeyboard(); await wait(50) }
        expect(!NSApp.isActive && NSApp.keyWindow == nil, "the test app was never active")
        expect(!panel!.isKeyWindow && !panel!.isMainWindow, "the box never held the keyboard or came on the screen")
        expect(inFront == front, "the app in front is the one that was", front == nil ? "unknown at first" : "another app came to the front, not this one")
        expect(field != nil, "the box is made all the same")
    }

    /// How much of a core the box takes while it just sits there.
    static func idle() async {
        print("— Idle")
        func cpu() -> Double { Double(clock()) / Double(CLOCKS_PER_SEC) }
        for v in BoxView.allCases {
            await open(v); await wait(1000)
            let a = cpu(); await wait(2000); let used = (cpu() - a) / 2
            expect(used < 0.05, "\(v.label): the box rests when nothing happens", "\(Int(used * 100))% of a core")
        }
    }

    static func views() async {
        print("— Views")
        await open(.list)
        let mid = panel!.frame.midX, top = panel!.frame.maxY
        shot("list")
        await type("Call")
        await tab(); expect(view == .day && line == "Call", "⇥ from List goes to Day and keeps the line", "\(view) \(line)")
        expect(panel!.frame.width == 720 && abs(panel!.frame.midX - mid) < 1 && panel!.frame.maxY == top, "Day: the window is the box's size, middle and top where they were", "\(panel!.frame)")
        await type(" the"); expect(line == "Call the", "typing after ⇥ goes on from the caret", line)
        await tab(); expect(view == .both, "⇥ from Day goes to Both", "\(view)")
        expect(panel!.frame.width == 1010 && abs(panel!.frame.midX - mid) < 1 && panel!.frame.maxY == top, "Both: wider, middle and top where they were", "\(panel!.frame)")
        await type(" dentist"); expect(line == "Call the dentist", "typing after a second ⇥ goes on too", line)
        await tab(); expect(view == .list && abs(panel!.frame.midX - mid) < 1, "⇥ from Both comes round to List", "\(view)")
        await tab(back: true); expect(view == .both, "⇧⇥ goes back to Both", "\(view)")
        await tab(back: true); expect(view == .day, "⇧⇥ goes back to Day", "\(view)")
        for (v, i) in [(BoxView.both, 2), (.list, 0), (.day, 1)] {
            // While typing in the narrow box the switch is icons, 32 pt each (Both keeps its names).
            let b = tree().filter { $0.text == v.label && $0.rect.minY > panel!.frame.height - 110 }.first
            expect(b != nil, "the switch's \(v.label) is there (\(i))")
            await click(b?.mid)
            expect(view == v && line == "Call the dentist", "clicking \(v.label) goes there and keeps the line", "\(view) \(line)")
            await type("!"); expect(line == "Call the dentist!", "typing after clicking \(v.label) goes on from the caret", line)
            await key("\u{7F}", 51)
            expect(line == "Call the dentist", "⌫ takes it back", line)
        }
        await open(.day)
        let n = minutesOf(Date()), h = panel!.frame.height
        if let ny = y(n) { expect(ny > 80 && ny < h - 200, "today's hours open with now in view", "y \(Int(ny)) of \(Int(h))") } else { expect(false, "the hours are there") }
        shot("day")
    }

    static func typing() async {
        print("— Typing")
        let later = hm(15, 30) > minutesOf(Date())
        for v in [BoxView.day, .both] {
            await open(v)
            await type(v == .both ? "Call the dentist 3:30pm 30m #personal" : "Call the dentist today 3:30pm 30m #personal") // a time alone is today
            shot("typing-\(v.rawValue)")
            let t = tree().filter { $0.text.contains("3:30 PM–4:00 PM") }
            expect(!t.isEmpty, "\(v.label): the line's time shows before it's added", "\(tree().map(\.text).filter { $0.contains("3:30") })")
            await enter()
            let b = block("Call the dentist"), day = later ? today : b.map { startOfDay($0.start) } ?? today
            expect(isAt(b, hm(15, 30), hm(16), day: day), "\(v.label): ↩ adds it at 3:30 for 30 minutes", when(b))
            expect(line == "" && !all("Added").isEmpty, "\(v.label): the line clears and says it was added", line)
            shot("added-\(v.rawValue)")
        }
        await open(.both)
        await type("Study group fri 2pm 1h ics33")
        var fri = addDays(today, 1); while cal.component(.weekday, from: fri) != 6 { fri = addDays(fri, 1) }
        if cal.component(.weekday, from: today) == 6 && hm(14) > minutesOf(Date()) { fri = today }
        expect(!all(fmtDay(fri)).isEmpty, "\u{201C}fri 2pm\u{201D} turns the hours to Friday", fmtDay(fri))
        shot("friday")
        await enter()
        expect(isAt(block("Study group"), hm(14), hm(15), day: fri), "and ↩ adds it there", when(block("Study group")))
        expect(!all(fmtDay(fri)).isEmpty, "the hours stay on the day it was added to")
        await open(.both)
        await type("Quiz prep today 4:15pm 30m")
        shot("side-by-side")
        let w = find("Workout", left: false), q = tree().filter { $0.text.contains("Quiz prep") && $0.rect.midX > 440 }.first
        expect(w != nil && q != nil && abs(w!.rect.minX - q!.rect.minX) > 100, "a typed time that overlaps a block sits beside it", "\(String(describing: w?.rect)) \(String(describing: q?.rect))")
        await open(.both, closeAfterAdding: true)
        await type("Milk"); await enter(); await wait(800)
        expect(closed == 1, "after adding, the box closes (as it did)", "\(closed)")
    }

    static func dragging() async {
        print("— Dragging")
        for v in [BoxView.both, .day] {
            await open(v)
            guard let from = find("Laundry", left: v == .both ? true : nil), let to = y(hm(17)) else { expect(false, "\(v.label): Laundry and 5 PM are there"); continue }
            let p = CGPoint(x: hoursX, y: to), before = colour(CGPoint(x: p.x + 60, y: p.y - 34))
            await press(from.mid, to: p)
            shot("dragging-\(v.rawValue)")
            let shown = tree().contains { $0.text.contains("5:00 PM–6:00 PM") } || greener(CGPoint(x: p.x + 60, y: p.y - 34), than: before)
            expect(panel?.moving == nil, "\(v.label): dragging a task doesn't take hold of the box")
            await release(p)
            expect(shown, "\(v.label): dragging shows the time it would land on")
            expect(isAt(block("Laundry"), hm(17), hm(18)), "\(v.label): dropped on 5 PM, it's blocked there for its hour", when(block("Laundry")))
            expect(opened.isEmpty, "\(v.label): the drag didn't open it", "\(opened)")
            expect(!all("Blocked Laundry").isEmpty, "\(v.label): the foot says so")
        }
        await open(.both)
        if let w = find("Workout", left: false), let a = y(hm(16, 15)), let b = y(hm(17, 30)) {
            await press(CGPoint(x: hoursX, y: a), to: CGPoint(x: hoursX, y: b))
            shot("moving"); await release(CGPoint(x: hoursX, y: b))
            expect(isAt(block("Workout"), hm(17, 15), hm(18, 15)), "a dragged block moves by what the pointer moved, and keeps its length", when(block("Workout")))
            expect(opened.isEmpty, "and doesn't open", "\(opened) \(w.text)")
        } else { expect(false, "Workout is on the hours") }

        await open(.both)
        if let from = find("Laundry", left: true), let y0 = y(hm(15)) {
            let edge = CGPoint(x: hoursX, y: 40 + 32 + 10)
            await press(from.mid, to: CGPoint(x: hoursX, y: y0)); await press2(edge)
            await wait(900)
            let y1 = y(hm(15)) ?? y0
            expect(y1 > y0 + 40, "held near the bottom, the hours scroll", "\(Int(y0)) → \(Int(y1))")
            await press2(CGPoint(x: hoursX, y: panel!.frame.height / 2)); await wait(100)
            let y2 = y(hm(15)) ?? 0; await wait(300)
            expect(abs((y(hm(15)) ?? 0) - y2) < 1, "back in the middle, they stop")
            await esc()
            expect(closed == 0 && block("Laundry") == nil, "esc while dragging lets go, and the box stays open", "closed \(closed), \(when(block("Laundry")))")
            await press2(CGPoint(x: hoursX, y: panel!.frame.height / 2 + 20))
            await release(CGPoint(x: hoursX, y: panel!.frame.height / 2 + 20))
            expect(block("Laundry") == nil && opened.isEmpty, "letting the button go after esc does nothing", when(block("Laundry")))
            if let again = find("Laundry", left: true), let to = y(hm(20)) ?? nil {
                let p = CGPoint(x: hoursX, y: min(max(to, 130), panel!.frame.height - 230))
                await press(again.mid, to: p); await release(p)
                expect(block("Laundry") != nil, "the next drag works again")
            }
            await esc(); expect(closed == 1, "esc with nothing dragged closes the box", "\(closed)")
        }
        await open(.both)
        if let from = find("Laundry", left: true) {
            let off = CGPoint(x: from.mid.x + 30, y: from.mid.y - 60)
            await press(from.mid, to: off); shot("dragging-off"); await release(off)
            expect(block("Laundry") == nil && opened.isEmpty, "let go off the hours, nothing changes", "\(when(block("Laundry"))) \(opened)")
        }
    }
    /// Goes on with a press already under way.
    static func press2(_ p: CGPoint) async { for _ in 0..<3 { mouse(.leftMouseDragged, p); await wait(16) }; await wait(80) }

    static func clicking() async {
        print("— Clicking")
        await open(.both)
        await click(find("Laundry", left: true)?.mid); expect(opened == ["Laundry"], "a click on a row opens it", "\(opened)")
        opened = []; if let a = y(hm(16, 30)) { await click(CGPoint(x: hoursX, y: a)) }; expect(opened == ["Workout"], "a click on a block opens its task", "\(opened)")
        opened = []; await click(find("Final Paper day", left: false)?.mid ?? find("Final Paper", left: false)?.mid); expect(opened == ["Final Paper"], "a click on a multi-day bar opens it", "\(opened)")
        await open(.day)
        await click(find("Laundry")?.mid); expect(opened == ["Laundry"], "a click on a chip opens it", "\(opened)")
        await open(.list)
        await click(find("Workout")?.mid); expect(opened == ["Workout"], "List: a click on a row opens it, as before", "\(opened)")
    }

    /// The box on a pretend screen of its own, far below the real ones.
    static func moving() async {
        print("— Moving the box")
        BoxSpot.saved = BoxSpot()
        await open(.both)
        guard let p = panel else { return }
        let a = TestPanel.pretend, home = BoxSpot.home(a)
        func top() -> NSPoint { NSPoint(x: p.frame.midX, y: p.frame.maxY - QuickBoxPanel.room) }
        /// Take hold at a point of the window and move by steps of the pointer, keeping hold.
        func drag(_ from: CGPoint, _ by: [(CGFloat, CGFloat)]) async {
            let o = p.frame.origin
            TestPanel.at = NSPoint(x: o.x + from.x, y: o.y + from.y)
            mouse(.leftMouseDown, from); await wait(30)
            for (dx, dy) in by {
                TestPanel.at.x += dx; TestPanel.at.y += dy
                mouse(.leftMouseDragged, from); await wait(16)
            }
        }
        func letGo(_ at: CGPoint) async { mouse(.leftMouseUp, at); await wait(60) }
        func field() -> CGPoint { CGPoint(x: 62, y: p.frame.height - 48) }
        func foot() -> CGPoint { CGPoint(x: p.frame.width / 2, y: 54) }
        p.fit(.both)
        expect(abs(top().x - a.midX) < 1 && abs(top().y - home) < 1, "it first opens in the middle, near the top", "\(top())")
        TestPanel.taps = 0
        await drag(field(), [(6, 0)]); expect(abs(top().x - a.midX) < 1 && TestPanel.taps == 0, "a small pull doesn't take it off the middle, and there's no tap", "\(top()) \(TestPanel.taps)")
        await letGo(field())
        await drag(field(), [(-60, -20), (-60, -20)]); await letGo(field())
        let left = top()
        expect(abs(left.x - (a.midX - 120)) < 1.5 && abs(left.y - (home - 40)) < 1.5, "its field moves it", "\(left)")
        expect(TestPanel.taps == 0, "with no tap away from the middle", "\(TestPanel.taps)")
        await type("a"); expect(line == "a", "typing still goes in the field after a drag", line)
        await key("\u{7F}", 51)
        await drag(foot(), [(40, 0), (72, -60)])
        expect(abs(top().x - a.midX) < 1 && TestPanel.taps == 1, "its foot moves it, and near the middle it's drawn in with one tap", "\(top()) \(TestPanel.taps)")
        await letGo(foot())
        expect(BoxSpot.saved.x == 0.5 && BoxSpot.saved.top != nil, "left on the middle line, it keeps to it", "\(BoxSpot.saved)")
        await drag(foot(), [(0, 95)])
        expect(abs(top().y - home) < 1 && TestPanel.taps == 2, "back at its first height it's drawn in, with a tap", "\(top()) \(TestPanel.taps)")
        await letGo(foot())
        expect(BoxSpot.saved == BoxSpot(), "and it's back in its first place", "\(BoxSpot.saved)")
        await drag(foot(), [(-90, -30), (-90, -30)]); await letGo(foot())
        let kept = top(), spot = BoxSpot.saved
        await open(.both); panel?.fit(.both)
        let again = panel.map { NSPoint(x: $0.frame.midX, y: $0.frame.maxY - QuickBoxPanel.room) } ?? .zero
        expect(abs(again.x - kept.x) < 1.5 && abs(again.y - kept.y) < 1.5, "opened again, it's where it was left", "\(again), was \(kept)")
        await tab(); await tab(); await tab()
        let round = panel.map { NSPoint(x: $0.frame.midX, y: $0.frame.maxY - QuickBoxPanel.room) } ?? .zero
        expect(view == .both && abs(round.x - kept.x) < 1.5 && abs(round.y - kept.y) < 1.5, "through the other views and back, it hasn't drifted", "\(round)")
        let still = CGPoint(x: 62, y: (panel?.frame.height ?? 0) - 48)
        mouse(.leftMouseDown, still); await wait(30); mouse(.leftMouseUp, still); await wait(60)
        expect(BoxSpot.saved == spot, "a click on it keeps its place")
        // Left at the edge in the narrow view, the wide one still opens on the screen.
        let edge = BoxSpot(x: 1, top: 0.9).place(NSSize(width: BoxView.both.width, height: QuickBoxPanel.dayHeight), in: a)
        expect(edge.x + BoxView.both.width / 2 <= a.maxX && edge.y - QuickBoxPanel.dayHeight >= a.minY - 1, // (whole points)
               "kept at an edge, the wide view is still all on the screen", "\(edge)")
        let low = BoxSpot(x: 0.5, top: 0.95).place(NSSize(width: BoxView.list.width, height: 420), in: a)
        BoxSpot.saved = BoxSpot(x: 0.5, top: 0.95)
        await open(.list)
        let foot2 = tree().first { $0.text == "esc" }?.rect
        expect(abs((panel?.frame.maxY ?? 0) - QuickBoxPanel.room - low.y) < 1.5 && (panel?.frame.minY ?? 0) + (foot2?.minY ?? -999) >= a.minY, "kept near the bottom, the list opens with all its rows on the screen", "\(String(describing: foot2)) \(String(describing: panel?.frame))")
        BoxSpot.saved = BoxSpot()
    }

    /// How see-through macOS is showing this app's windows, every 10 ms: nil when none is on the list on
    /// screen. All of the app's own, because macOS can fade a window out with a stand-in for it.
    static func watch(for ms: Int) async -> (curve: [Double?], windows: Set<Int>) {
        var out: [Double?] = [], seen: Set<Int> = []
        let until = ProcessInfo.processInfo.systemUptime + Double(ms) / 1000
        while ProcessInfo.processInfo.systemUptime < until {
            let own = (CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []).filter {
                $0[kCGWindowOwnerPID as String] as? pid_t == getpid() && $0[kCGWindowIsOnscreen as String] as? Bool == true
            }
            for w in own {
                if let n = w[kCGWindowNumber as String] as? Int { seen.insert(n) }
                if let d = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: d), onDisplay(r) { quit("a window of the test's was put on the screen") }
            }
            out.append(own.compactMap { $0[kCGWindowAlpha as String] as? Double }.max())
            await wait(10)
        }
        return (out, seen)
    }
    static func onDisplay(_ r: CGRect) -> Bool {
        var ids = [CGDirectDisplayID](repeating: 0, count: 16), n: UInt32 = 0
        CGGetActiveDisplayList(16, &ids, &n)
        return ids.prefix(Int(n)).contains { CGDisplayBounds($0).intersects(r) }
    }
    static func curve(_ a: [Double?]) -> String { a.map { $0.map { String(format: "%.2f", $0) } ?? "–" }.joined(separator: " ") }
    static func fades(_ a: [Double?]) -> Bool { a.contains { $0.map { $0 > 0.05 && $0 < 0.95 } ?? false } }

    /// Opened and closed as it was before it had a fade of its own (macOS choosing, the box dropped at
    /// once), then as it is now, so the two can be compared.
    static func closing() async {
        print("— Opening and closing")
        var openings: [Bool] = []
        for now in [false, true] {
            await open(.both)
            let name = now ? "now" : "before"
            if !now { panel?.animationBehavior = .default }
            panel?.orderOut(nil); await wait(600)
            panel?.orderBack(nil)
            let o = await watch(for: 400)
            print("opening, \(name): \(o.windows.count) window(s): " + curve(o.curve)); openings.append(fades(o.curve))
            await wait(300)
            if now, let p = panel {
                p.leave()
                expect(NSApp.keyWindow == nil && p.leaving && p.ignoresMouseEvents, "closing, it gives up the keys and clicks at once")
                expect(QuickBoxPanel.shown == nil, "and it's forgotten")
            } else { panel?.orderOut(nil) }
            panel = nil // as the app does: only leave() keeps it
            let c = await watch(for: 600)
            print("closing, \(name): \(c.windows.count) window(s): " + curve(c.curve))
            guard now else { continue }
            let mid = c.curve.filter { $0.map { $0 > 0.05 && $0 < 0.95 } ?? false }.count
            expect(mid >= 6 && c.windows.count == 1, "it fades away, slowly enough to see", "\(mid) steps, \(c.windows.count) window(s)")
            expect(c.curve.last == .some(nil), "and it's gone after", curve(c.curve.suffix(3)))
        }
        expect(openings.first == openings.last, "opening fades (or not) as it did", "\(openings)")
    }

    static func choosing() async {
        print("— ↑↓ and ⌘↩")
        for v in [BoxView.both, .day] {
            await open(v)
            let chips = store.dayPlan(today, allSpaces: true).chips
            await down(); await wait(150); shot("chosen-\(v.rawValue)")
            await enter(command: true)
            expect(store.task(chips[0].id).map { store.isDone($0) } == true, "\(v.label): ↓ then ⌘↩ ticks the first task without a time", chips[0].title)
            await open(v)
            for _ in 0...chips.count { await down() }
            await wait(300); shot("chosen-block-\(v.rawValue)")
            await enter(command: true)
            expect(block("Read ch. 3")?.done == true, "\(v.label): past the tasks, ↓ gets to the blocks still to do, and ⌘↩ ticks the block", when(block("Read ch. 3")))
            await open(v)
            for _ in 0...chips.count { await down() }
            await up(); await enter()
            expect(opened == [chips.last!.title], "\(v.label): ↑ goes back, and ↩ opens it", "\(opened) \(chips.last!.title)")
        }
        await open(.list)
        let first = (store.groups(Date(), allSpaces: true).scheduled + store.groups(Date(), allSpaces: true).today)[0]
        await down(); await up(); await enter(command: true)
        expect(store.isDone(store.task(first.id)!), "List: ⌘↩ ticks the chosen task, as before", first.title)
        await open(.list)
        await type("laundry"); await down(); await enter()
        expect(opened == ["Laundry"], "List: type to find, ↓ ↩ opens it", "\(opened)")
    }

    static func days() async {
        print("— Days")
        await open(.both)
        await click(find("Next day")?.mid); expect(!all(fmtDay(addDays(today, 1))).isEmpty, "› goes to tomorrow"); shot("tomorrow")
        await click(find("Next day")?.mid); expect(!all(fmtDay(addDays(today, 2))).isEmpty, "› again, the day after")
        await click(tree().filter { $0.text == "Today" }.first?.mid); expect(!all(fmtDay(today)).isEmpty, "Today comes back")
        await click(find("Previous day")?.mid); expect(!all(fmtDay(addDays(today, -1))).isEmpty, "‹ goes to yesterday")
        await type("x"); await key("\u{7F}", 51); expect(line == "", "typing still goes to the line after the arrows", line)
    }

    static func signedOut() async {
        print("— Signed out")
        let ask = "Sign in to see your tasks here"
        for v in BoxView.allCases {
            await open(v, signedOut: true, empty: true)
            shot("signedout-\(v.rawValue)")
            expect(!all(ask).isEmpty && all("ALL DONE").isEmpty && all("ALL PLACED").isEmpty, "\(v.label): it asks to sign in, and doesn't say all done")
            await enter(); expect(signIns == 1, "\(v.label): ↩ with nothing typed signs in", "\(signIns)")
            await click(find(ask)?.mid); expect(signIns == 2, "\(v.label): so does a click", "\(signIns)")
            await type("Milk"); shot("signedout-typing-\(v.rawValue)"); await enter()
            expect(store.tasks.contains { $0.title == "Milk" } && signIns == 2, "\(v.label): a task can still be added", "\(signIns)")
        }
        await open(.list, dark: false, signedOut: true); shot("signedout-list-light")
        expect(!all(ask).isEmpty && !all("TODAY").isEmpty && !all("esc").isEmpty, "with tasks still here, they show under it, and the foot is there")
        await open(.list, empty: true)
        expect(all(ask).isEmpty && !all("ALL DONE").isEmpty, "signed in with nothing left, it says all done as before")
    }

    /// Which phase ends sound (PhaseSound.swift). Nothing is played.
    static func sounds() async {
        print("— Phase sounds")
        let t = Date(timeIntervalSince1970: 1_800_000_000)
        func s(_ began: Double, _ now: Double) -> Bool { PhaseSound.sounds(t.addingTimeInterval(began), at: t.addingTimeInterval(now)) }
        expect(s(0, 1500), "a pomodoro's end sounds")
        expect(!s(0, 1504), "its end noticed again by the other part doesn't")
        expect(!s(0.0004, 1560), "nor much later, with its start rounded differently")
        expect(s(1500, 1800), "the break after it does")
        expect(s(1810, 3310), "and the next pomodoro")
        expect(s(9000, 20000) && !s(10500, 20005), "two that ran out while the Mac slept make one sound")
        expect(!s(9000, 21000), "an older phase heard of late makes none")
        expect(PhaseSound.notes().count == 44 + 2 * 39690 && NSSound(data: PhaseSound.notes()) != nil, "the sound is one macOS can play")
    }

    static func pictures() async {
        for dark in [true, false] {
            let l = dark ? "dark" : "light"
            for v in BoxView.allCases { await open(v, dark: dark); shot("look-\(v.rawValue)-\(l)") }
            await open(.both, dark: dark); await type("Call the dentist today 3:30pm 30m #personal"); shot("look-typing-\(l)")
        }
    }

    // MARK: A full day

    static func fill() {
        let s = store, d = today
        s.stop(); s.toast = nil; s.toastRun = nil; s.filter = nil
        s.spaces = [Space(id: "uci", name: "UCI", color: Theme.blue, tag: "uci", hex: 0x7FB0FF), Space(id: "iok", name: "Institute", color: Theme.gold, tag: "institute", hex: 0xE6BF5C),
                    Space(id: "me", name: "Personal", color: Theme.teal, tag: "personal", hex: 0x5CD6C0)]
        s.events = [
            CalEvent(id: "e1", title: "ICS 33 lecture", start: at(d, hm(10)), end: at(d, hm(10, 50)), isClass: true, spaceId: "uci"),
            CalEvent(id: "e2", title: "Lunch with Sam", start: at(d, hm(12)), end: at(d, hm(12, 50)), isClass: false, spaceId: "me"),
            CalEvent(id: "e3", title: "Office hours", start: at(d, hm(14, 30)), end: at(d, hm(15, 15)), isClass: false, spaceId: "uci"),
            CalEvent(id: "e4", title: "Fiqh class", start: at(d, hm(18)), end: at(d, hm(19)), isClass: true, spaceId: "iok"),
            CalEvent(id: "e5", title: "Dinner", start: at(d, hm(19, 15)), end: at(d, hm(20)), isClass: false, spaceId: "me", routine: true),
        ]
        s.tasks = [
            PTask(id: "paper", title: "Final Paper", spaceId: "uci", courseId: "rel", doDate: addDays(d, -1), doEnd: addDays(d, 3), due: at(addDays(d, 3), 1439), order: 0),
            PTask(id: "p1", title: "Skeleton outline", spaceId: "uci", courseId: "rel", estimate: 45, parentId: "paper", order: 1),
            PTask(id: "p2", title: "Compile sources", spaceId: "uci", courseId: "rel", estimate: 60, parentId: "paper", order: 2),
            PTask(id: "anki", title: "Anki", spaceId: "iok", doDate: d, doneDays: [d], recurrence: "FREQ=DAILY", estimate: 30, order: 3),
            PTask(id: "quran", title: "Quran", spaceId: "iok", doDate: addDays(d, -9), recurrence: "FREQ=DAILY", estimate: 30, order: 4),
            PTask(id: "ps4", title: "Problem set 4", spaceId: "uci", courseId: "ics", doDate: d, done: true, estimate: 45, order: 5),
            PTask(id: "read", title: "Read ch. 3", spaceId: "uci", courseId: "wr", doDate: d, estimate: 75, order: 6),
            PTask(id: "work", title: "Workout", spaceId: "me", doDate: d, estimate: 60, order: 7),
            PTask(id: "quiz", title: "Lab 2 quiz", spaceId: "uci", courseId: "ics", doDate: d, due: at(d, hm(17, 30)), estimate: 45, order: 8),
            PTask(id: "fiqh8", title: "Review lesson 8", spaceId: "iok", courseId: "fiqh", doDate: d, estimate: 30, order: 9),
            PTask(id: "mail", title: "Email Prof. Reyes", spaceId: "uci", doDate: d, estimate: 15, order: 10),
            PTask(id: "wash", title: "Laundry", spaceId: "me", doDate: d, estimate: 60, order: 11),
            PTask(id: "print", title: "Print slides", spaceId: "uci", doDate: d, estimate: 15, order: 12),
            PTask(id: "home", title: "Call home", spaceId: "me", doDate: d, estimate: 15, order: 13),
            PTask(id: "bag", title: "Pack for the weekend", spaceId: "me", doDate: d, order: 14),
        ]
        s.blocks = [
            Block(id: "b1", taskId: "anki", start: at(d, hm(9)), end: at(d, hm(9, 30)), done: true),
            Block(id: "b2", taskId: "ps4", start: at(d, hm(11)), end: at(d, hm(11, 45)), done: true),
            Block(id: "b3", taskId: "read", start: at(d, hm(13)), end: at(d, hm(14, 15))),
            Block(id: "b4", taskId: "p2", start: at(d, hm(14, 15)), end: at(d, hm(15, 15))),
            Block(id: "b5", taskId: "work", start: at(d, hm(16)), end: at(d, hm(17))),
        ]
        s.entries = [
            Entry(id: "n1", taskId: "anki", start: at(d, hm(9, 2)), end: at(d, hm(9, 31))),
            Entry(id: "n2", taskId: "ps4", start: at(d, hm(11)), end: at(d, hm(11, 41))),
            Entry(id: "n3", taskId: "read", start: at(d, hm(13)), end: at(d, hm(13, 25))),
        ]
        let f = [FocusRange(start: hm(9), end: hm(10)), FocusRange(start: hm(13), end: hm(16))]
        s.focus = Dictionary(uniqueKeysWithValues: (1...7).map { ($0, f) })
    }
}

extension NSApplication {
    /// What a screen reader sets on an app it reads.
    fileprivate func setValue(_ v: Bool, forAccessibility a: String) {
        let s = Selector(("accessibilitySetValue:forAttribute:"))
        if responds(to: s) { perform(s, with: v as NSNumber, with: a as NSString) }
    }
}
#endif
