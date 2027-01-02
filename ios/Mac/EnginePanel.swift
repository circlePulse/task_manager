// The menu bar: in the bar, how many are left today, or the running timer; clicked, a small
// panel with the timer's controls, what's next on the calendar, today's tasks still without a
// time (tick them, or start a pomodoro on one), a quick-add box, and the engine's own settings.
import SwiftUI

/// What the menu bar shows (gear → Menu Bar): the icon and count, the icon or count alone, or
/// what's next today; and whether a running timer takes over, with its task's name or without.
enum BarStyle: String, CaseIterable { case iconCount, icon, count, next
    var label: String { switch self { case .iconCount: "Icon and count"; case .icon: "Icon only"; case .count: "Count only"; case .next: "What's next" } }
}

/// Ticks for the menu bar (the label itself mustn't hold a TimelineView: the menu bar re-measures it
/// endlessly). Once a second only while a timer runs; otherwise as each minute starts, which is when
/// "what's next" moves on and, at midnight, when the count becomes the new day's. Also at once when
/// the Mac wakes or its clock or day changes.
@MainActor @Observable final class BarClock {
    static let shared = BarClock()
    private(set) var ticks = 0
    @ObservationIgnored private var timer: Timer?

    private init() {
        for n in [Notification.Name.NSCalendarDayChanged, .NSSystemClockDidChange] {
            NotificationCenter.default.addObserver(forName: n, object: nil, queue: .main) { _ in Task { @MainActor in BarClock.shared.tick() } }
        }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in BarClock.shared.tick() }
        }
        arm()
        follow()
    }

    private func tick() { ticks += 1; arm() }

    /// The next minute's start, for when nothing is counting.
    static func nextMinute(after d: Date) -> Date {
        Date(timeIntervalSinceReferenceDate: (floor(d.timeIntervalSinceReferenceDate / 60) + 1) * 60)
    }

    private func arm() {
        timer?.invalidate()
        if Store.shared.timerPhase == .running {
            timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in Task { @MainActor in BarClock.shared.ticks += 1 } }
        } else {
            let t = Timer(fire: Self.nextMinute(after: Date()), interval: 0, repeats: false) { _ in Task { @MainActor in BarClock.shared.tick() } }
            RunLoop.main.add(t, forMode: .default)
            timer = t
        }
    }

    /// A timer started, paused or stopped: the other pace.
    private func follow() {
        withObservationTracking { _ = Store.shared.timerPhase } onChange: {
            Task { @MainActor in BarClock.shared.arm(); BarClock.shared.follow() }
        }
    }
}

/// In the menu bar itself: always one image, drawn from the icon and the text (a template image,
/// so macOS colours it for the menu bar). Switching between different views here makes macOS lay
/// the status item out in a loop, and an icon inside Text is dropped there.
struct EngineLabel: View {
    @Environment(Store.self) private var store
    @AppStorage("barStyle") private var style = BarStyle.iconCount.rawValue
    @AppStorage("barTimer") private var showTimer = true
    @AppStorage("barTimerName") private var timerName = false
    @AppStorage("barShow") private var barShow = "always"
    private let barClock = BarClock.shared

    var body: some View {
        let c = content
        Image(nsImage: barImage(icon: c.icon, text: c.text))
    }

    private var content: (icon: Bool, text: String) {
        _ = barClock.ticks // drawn again at each tick
        let now = Date()
        if store.timerPhase != .idle && (showTimer || barShow == "timer") {
            let t = clock(store.timerMode == "stopwatch" ? store.elapsed(at: now) : store.remaining(at: now))
            let name = timerName ? store.timerTarget.map { " " + short($0.title) } ?? "" : ""
            return (false, "\(store.timerPhase == .paused ? "⏸" : "▶") \(t)\(name)")
        }
        guard SyncService.shared.userId != nil else { return (true, "") }
        let count = store.leftToday == 0 ? "Done" : "\(store.leftToday)"
        switch BarStyle(rawValue: style) ?? .iconCount {
        case .icon: return (true, "")
        case .count: return (false, count)
        case .next: return nextUp(store, at: now).map { (false, "\(fmtTime($0.start)) \(short($0.title))") } ?? (true, "")
        case .iconCount: return (true, count)
        }
    }
    private func short(_ s: String) -> String { s.count > 18 ? String(s.prefix(17)) + "…" : s }
}

/// The menu bar item as one template image: the calendar icon, then the text. The same one while it
/// says the same, so a tick that changes nothing doesn't redraw the menu bar.
@MainActor func barImage(icon: Bool, text: String) -> NSImage {
    if let b = lastBarImage, b.icon == icon, b.text == text { return b.image }
    let image = drawBarImage(icon: icon, text: text)
    lastBarImage = (icon, text, image)
    return image
}
@MainActor private var lastBarImage: (icon: Bool, text: String, image: NSImage)?

private func drawBarImage(icon: Bool, text: String) -> NSImage {
    let font = NSFont.monospacedDigitSystemFont(ofSize: 13, weight: .regular)
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: NSColor.black]
    let symbol = icon ? NSImage(systemSymbolName: "calendar.badge.checkmark", accessibilityDescription: "Planner")?
        .withSymbolConfiguration(.init(pointSize: 13, weight: .regular)) : nil
    let textSize = text.isEmpty ? .zero : (text as NSString).size(withAttributes: attrs)
    let gap: CGFloat = symbol != nil && !text.isEmpty ? 4 : 0
    let height: CGFloat = 18
    let width = ceil((symbol?.size.width ?? 0) + gap + textSize.width)
    let img = NSImage(size: NSSize(width: max(width, 1), height: height), flipped: false) { _ in
        var x: CGFloat = 0
        if let symbol {
            symbol.draw(in: NSRect(x: 0, y: (height - symbol.size.height) / 2, width: symbol.size.width, height: symbol.size.height))
            x = symbol.size.width + gap
        }
        if !text.isEmpty { (text as NSString).draw(at: NSPoint(x: x, y: (height - textSize.height) / 2), withAttributes: attrs) }
        return true
    }
    img.isTemplate = true
    img.accessibilityDescription = text.isEmpty ? "Planner" : "Planner: \(text)"
    return img
}

/// This Mac's menu bar choices, kept in the app's defaults; changed in the page's Settings → Menu bar.
@MainActor enum MenuBarPrefs {
    static var d: UserDefaults { .standard }
    /// "always", "timer" (only while a timer runs) or "off".
    static var show: String { d.string(forKey: "barShow") ?? "always" }
    static func current() -> [String: Any] {
        ["show": show, "style": d.string(forKey: "barStyle") ?? BarStyle.iconCount.rawValue,
         "timer": d.object(forKey: "barTimer") as? Bool ?? true, "timerName": d.bool(forKey: "barTimerName"),
         "look": d.string(forKey: "panelLook") ?? PanelLook.auto.rawValue, "login": LoginItem.isOn, "quickBox": QuickBox.enabled]
    }
    static func apply(_ p: [String: Any]) {
        if let v = p["show"] as? String, ["always", "timer", "off"].contains(v) { d.set(v, forKey: "barShow") }
        if let v = p["style"] as? String, BarStyle(rawValue: v) != nil { d.set(v, forKey: "barStyle") }
        if let v = p["timer"] as? Bool { d.set(v, forKey: "barTimer") }
        if let v = p["timerName"] as? Bool { d.set(v, forKey: "barTimerName") }
        if let v = p["look"] as? String, PanelLook(rawValue: v) != nil { d.set(v, forKey: "panelLook") }
        if let v = p["login"] as? Bool { LoginItem.set(v) }
        if let v = p["quickBox"] as? Bool { d.set(v, forKey: "quickBox"); QuickBox.shared.updateShortcut() }
    }
}

/// The next block or event today that hasn't started.
@MainActor func nextUp(_ store: Store, at now: Date) -> (start: Date, title: String)? {
    let b = store.blocks(on: now).filter { !$0.done && $0.start > now }.compactMap { b in store.task(b.taskId).map { (b.start, $0.title) } }
    let e = store.events(on: now).filter { $0.start > now }.map { ($0.start, $0.title) }
    return (b + e).min { $0.0 < $1.0 }
}

func clock(_ t: TimeInterval) -> String {
    let s = max(0, Int(t.rounded()))
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
}

/// Opens this app's window, on a task if given.
@MainActor func openInPlanner(task id: String? = nil) { MainWindow.shared.show(task: id) }

/// The panel that opens from the menu bar.
struct EnginePanel: View {
    var look: PanelLook? = nil
    var framed = false
    @AppStorage("panelLook") private var savedLook = PanelLook.auto.rawValue
    @Environment(\.colorScheme) private var scheme
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            header
            if !sync.configured {
                Text("This build has no Supabase settings, so it can't sync.").font(.callout).foregroundStyle(.secondary)
            } else if sync.userId == nil {
                VStack(alignment: .leading, spacing: 8) {
                    Text(sync.ready ? "Sign in with your Planner account to see your day here." : "Starting…").font(.callout).foregroundStyle(Theme.muted)
                    if sync.ready { Button("Sign In…") { SignInWindow.show() } }
                }
            } else {
                if store.timerPhase != .idle { TimerCard() }
                QuickAddBox()
                UpNext()
                TodayList()
            }
            if let t = store.toast { ToastLine(toast: t) }
            Divider()
            HStack {
                Button { openInPlanner() } label: { Label("Open Planner", systemImage: "macwindow").foregroundStyle(Theme.accentInk) }
                Spacer()
                Text(syncLine).font(.mono(10)).foregroundStyle(Theme.faint)
            }
            .buttonStyle(.borderless)
        }
        .padding(14)
        .frame(width: 340)
        // Planner's own colours (Theme.swift): its page colour, ink and green accent, in light and dark.
        .foregroundStyle(Theme.ink)
        .tint(Theme.accent)
        .environment(\.panelLook, currentLook)
        .modifier(PanelBackground(look: currentLook, framed: framed))
    }

    private var currentLook: PanelLook { (look ?? PanelLook(rawValue: savedLook) ?? .auto).resolved(scheme) }

    private var header: some View {
        HStack(alignment: .firstTextBaseline) {
            Text("Today").font(.headline)
            if sync.userId != nil {
                Text(store.leftToday == 0 ? "ALL DONE" : "\(store.leftToday) LEFT").font(.mono(10.5, .semibold)).foregroundStyle(Theme.accentInk)
                    .padding(.horizontal, 7).padding(.vertical, 2).background(Theme.focus, in: Capsule()).overlay(Capsule().stroke(Theme.focusBorder))
            }
            Spacer()
            Menu {
                Button("Sync Now") { Task { await sync.sync() } }.disabled(sync.userId == nil)
                Button("Quick Box  ⌥Space") { QuickBox.shared.show() }
                Button("Settings…") { MainWindow.shared.showSettings("menubar") }
                Divider()
                if let email = sync.email {
                    Text("Signed in as \(email)")
                    Button("Sign Out") { Task { await sync.signOut() } }
                } else if sync.configured {
                    Button("Sign In…") { SignInWindow.show() }
                }
                Divider()
                Button("Quit Planner") { NSApp.terminate(nil) }
            } label: { Image(systemName: "gearshape").foregroundStyle(Theme.muted) }
            .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
        }
    }

    private var syncLine: String {
        switch sync.status {
        case .syncing: return "Syncing…"
        case .offline: return "Offline"
        case .error: return "Sync problem"
        case .local: return sync.userId == nil ? "" : "Not syncing"
        case .synced:
            guard let t = sync.lastSynced else { return "Synced" }
            return Date().timeIntervalSince(t) < 60 ? "Synced just now" : "Synced " + RelativeDateTimeFormatter().localizedString(for: t, relativeTo: Date())
        }
    }
}

/// The running timer: what it counts toward, the time, and its buttons.
struct TimerCard: View {
    @Environment(Store.self) private var store
    var body: some View {
        let up = store.timerMode == "stopwatch"
        let target = store.timerTarget
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Circle().fill(target?.color ?? Theme.gray).frame(width: 7, height: 7)
                Text(target?.title ?? "Free timer").font(.callout.weight(.medium)).lineLimit(1)
                Spacer()
                Text(up ? "TIMER" : store.timerPhaseName == "work" ? "FOCUS" : "BREAK").font(.mono(10, .semibold)).foregroundStyle(Theme.accentInk)
            }
            HStack(alignment: .center) {
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    Text(clock(up ? store.elapsed(at: ctx.date) : store.remaining(at: ctx.date)))
                        .font(.mono(26, .medium)).monospacedDigit()
                        .foregroundStyle(store.timerPhase == .paused ? Theme.muted : Theme.ink)
                }
                Spacer()
                Button { store.timerPhase == .running ? store.pause() : store.resume(); Task { await SyncService.shared.sync() } } label: {
                    Image(systemName: store.timerPhase == .running ? "pause.fill" : "play.fill")
                }.help(store.timerPhase == .running ? "Pause" : "Resume")
                if let id = store.timerTask {
                    Button { store.toggle(id); store.stop(); Task { await SyncService.shared.sync() } } label: { Image(systemName: "checkmark") }
                        .help("Done: stop and tick it off").buttonStyle(.borderedProminent).tint(Theme.badge)
                }
                Button { store.stop(); Task { await SyncService.shared.sync() } } label: { Image(systemName: "stop.fill") }.help("Stop")
            }
            .buttonStyle(.bordered).controlSize(.small)
        }
        .padding(10)
        .modifier(PanelCard(tint: Theme.accent))
    }
}

/// Add a task with the same words as everywhere else ("read ch 3 due wed", "call home fri 7pm").
struct QuickAddBox: View {
    @Environment(Store.self) private var store
    @State private var text = ""
    var body: some View {
        let p = text.trimmingCharacters(in: .whitespaces).isEmpty ? nil : parseQuickAdd(text, store: store)
        VStack(alignment: .leading, spacing: 4) {
            TextField("Add a task…", text: $text)
                .textFieldStyle(.roundedBorder)
                .onSubmit {
                    guard let p, !p.title.isEmpty else { return }
                    if p.event { guard store.addEvent(p) else { return } } else { store.add(p) }
                    store.say("Added \"\(p.title)\"")
                    text = ""
                    Task { await SyncService.shared.sync() }
                }
            if let p, !p.title.isEmpty, let s = summary(p) {
                Text(s).font(.mono(10.5)).foregroundStyle(Theme.accentInk).lineLimit(1)
            }
        }
    }
    /// What the line will make, beyond its title.
    private func summary(_ p: Parsed) -> String? {
        var bits: [String] = []
        if let c = store.course(p.courseId) { bits.append(c.name) } else if let s = store.space(p.spaceId) { bits.append(s.name) }
        if p.event { bits.append(p.recurrence != nil ? "routine" : "event") }
        if let b = p.firstStart { bits.append("\(doLabel(b)) \(fmtTime(b))") } else if let d = p.doDate { bits.append("do \(doLabel(d).lowercased())") }
        if let r = describeRepeat(p.recurrence, nil, p.doDate) { bits.append(r.lowercased()) }
        if let d = p.due { bits.append("due \(doLabel(d).lowercased())") }
        if let e = p.estimate { bits.append("~\(fmtMinutes(e))") }
        return bits.isEmpty ? nil : bits.joined(separator: " · ")
    }
}

/// The rest of today's calendar: blocks and events not over yet, by time.
struct UpNext: View {
    @Environment(Store.self) private var store
    private struct Item: Identifiable { let id: String; let start: Date; let end: Date; let title: String; let color: Color; let taskId: String? }
    var body: some View {
        let now = Date()
        let blocks = store.blocks(on: now).filter { !$0.done && $0.end > now }.compactMap { b in
            store.task(b.taskId).map { Item(id: b.id, start: b.start, end: b.end, title: $0.title, color: store.color(of: store.task($0.parentId) ?? $0), taskId: $0.id) }
        }
        let events = store.events(on: now).filter { $0.end > now }.map { e in
            Item(id: "e\(e.id)\(e.start)", start: e.start, end: e.end, title: e.title, color: store.space(e.spaceId)?.color ?? Theme.gray, taskId: nil)
        }
        let items = (blocks + events).sorted { $0.start < $1.start }.prefix(4)
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                SectionTitle("Up next")
                ForEach(Array(items)) { i in
                    Button { if let id = i.taskId { openInPlanner(task: id) } else { openInPlanner() } } label: {
                        HStack(spacing: 8) {
                            Text(i.start <= now ? "NOW" : fmtTime(i.start)).font(.mono(11)).foregroundStyle(i.start <= now ? Theme.accentInk : Theme.muted).frame(width: 64, alignment: .leading)
                            RoundedRectangle(cornerRadius: 1).fill(i.color).frame(width: 2.5, height: 14)
                            Text(i.title).lineLimit(1)
                            Spacer(minLength: 0)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
        }
    }
}

/// Today's tasks with no time yet: tick one off, start a pomodoro on it, or open it.
struct TodayList: View {
    @Environment(Store.self) private var store
    @State private var hover: String?
    var body: some View {
        let todo = store.groups(Date(), allSpaces: true).today
        VStack(alignment: .leading, spacing: 4) {
            SectionTitle(todo.isEmpty ? "No time yet · none" : "No time yet · \(todo.count)")
            ForEach(todo.prefix(8)) { t in
                HStack(spacing: 8) {
                    Button { store.toggle(t.id); Task { await SyncService.shared.sync() } } label: { CheckBox(checked: store.isDone(t)) }
                        .buttonStyle(.plain)
                    RoundedRectangle(cornerRadius: 1).fill(store.color(of: store.task(t.parentId) ?? t)).frame(width: 2.5, height: 14)
                    Button { openInPlanner(task: t.id) } label: {
                        Text((t.parentId == nil ? "" : "↳ ") + t.title).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                    if hover == t.id {
                        Button { store.start(taskId: t.id); Task { await SyncService.shared.sync() } } label: { Image(systemName: "play.fill").font(.caption) }
                            .buttonStyle(.borderless).help("Start a pomodoro")
                    }
                }
                .onHover { hover = $0 ? t.id : (hover == t.id ? nil : hover) }
            }
            if todo.count > 8 {
                Button("+\(todo.count - 8) more in Planner") { openInPlanner() }.buttonStyle(.borderless).font(.caption)
            }
        }
    }
}


/// The store's latest message ("Done: Final Paper"), with its button (Undo) if it has one.
struct ToastLine: View {
    @Environment(Store.self) private var store
    let toast: Toast
    var body: some View {
        HStack {
            Text(toast.line).font(.callout).lineLimit(2)
            Spacer()
            if let more = toast.more, store.toastMore != nil { Button(more) { store.runToastMore() }.buttonStyle(.borderless) }
            if let action = toast.action, store.toastRun != nil {
                Button(action) { store.toastRun?(); store.toast = nil }.buttonStyle(.borderless)
            }
        }
        .padding(8).modifier(PanelCard())
    }
}

/// Launch with -mockLooks YES: the panel three ways side by side, for choosing a look.
struct LookMock: View {
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    var body: some View {
        HStack(alignment: .top, spacing: 28) {
            ForEach([PanelLook.solid, .glass, .smoked], id: \.rawValue) { look in
                VStack(alignment: .leading, spacing: 10) {
                    Text(look.label).font(.mono(12, .semibold)).foregroundStyle(.white).shadow(radius: 3)
                    EnginePanel(look: look, framed: true).environment(store).environment(sync)
                }
            }
        }
        .padding(32)
        // Something like a desktop picture behind, so the glass has something to show through.
        .background {
            MeshGradient(width: 3, height: 3, points: [
                [0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.4, 0.6], [1, 0.5], [0, 1], [0.5, 1], [1, 1],
            ], colors: [
                Color(hex: 0x1D3B6E), Color(hex: 0x3E7CB1), Color(hex: 0xE39B4C),
                Color(hex: 0x2B6E4F), Color(hex: 0xC4553D), Color(hex: 0x7A4E9C),
                Color(hex: 0x0F2A2A), Color(hex: 0xD9B44A), Color(hex: 0x23305E),
            ])
        }
    }
}
