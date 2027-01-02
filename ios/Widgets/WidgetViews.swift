// How the widgets and the Live Activity look. Kept apart from PlannerWidgets.swift (the widget
// extension's entry point) so the app's debug build can draw them too, for screenshots.
import SwiftUI
import WidgetKit
import AppIntents

// MARK: - Look

/// A few of the app's colours (src/styles/tokens.css), light and dark.
extension Color {
    init(hex: UInt32) { self.init(red: Double((hex >> 16) & 255) / 255, green: Double((hex >> 8) & 255) / 255, blue: Double(hex & 255) / 255) }
    init(lightHex light: UInt32, darkHex dark: UInt32) {
        #if os(iOS)
        func c(_ v: UInt32) -> UIColor { UIColor(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
        #else
        func c(_ v: UInt32) -> NSColor { NSColor(srgbRed: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
        self.init(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? c(dark) : c(light) })
        #endif
    }
}

enum W {
    static let bg = Color(lightHex: 0xFCFCFC, darkHex: 0x171717)
    static let ink = Color(lightHex: 0x171717, darkHex: 0xEDEDED)
    static let muted = Color(lightHex: 0x5F5F5F, darkHex: 0xA1A1A1)
    static let line = Color(lightHex: 0xD0D0D0, darkHex: 0x4A4A4A)
    static let accent = Color(lightHex: 0x1C9A62, darkHex: 0x3ECF8E)
    static let accentInk = Color(lightHex: 0x0B7A4B, darkHex: 0x3ECF8E)
    static let btn = Color(hex: 0x0B7A4B)
    /// The quieter buttons beside a green one: a grey fill and its icon, readable in light and dark.
    static let chip = Color(lightHex: 0xE4E4E4, darkHex: 0x3C3C3C)
    static let chipInk = Color(lightHex: 0x171717, darkHex: 0xFFFFFF)
    static func mono(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font { .custom("JetBrains Mono", size: size).weight(weight) }
    /// "2:00", the way the laptop writes times in lists.
    static func time(_ d: Date) -> String { d.formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute()) }
    /// "30m", "1h", "1h 30m".
    static func length(_ m: Int) -> String { m < 60 ? "\(m)m" : m % 60 == 0 ? "\(m / 60)h" : "\(m / 60)h \(m % 60)m" }
    /// The mask that fades a long title out: well before a time on the right, or at the edge.
    /// A title that fits is never touched by it (it ends before the fade starts).
    static func fade(beforeTime time: String?) -> some View {
        GeometryReader { g in
            let w = g.size.width
            // A time is about 6.3pt a character at 10.5pt mono; the title is gone 3pt before it.
            let clear = time.map { max(0, w - CGFloat($0.count) * 6.3 - 3) } ?? w
            let solid = max(0, clear - 22)
            LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: w > 0 ? solid / w : 0), .init(color: .clear, location: w > 0 ? clear / w : 1)],
                           startPoint: .leading, endPoint: .trailing)
        }
    }
}

// MARK: - The list widget

struct ListEntry: TimelineEntry {
    let date: Date
    let glance: Glance
    let list: GlanceList
    /// Only the medium size uses it.
    let layout: MediumLayout

    init(date: Date, glance: Glance, list: GlanceList, layout: MediumLayout = .count) {
        self.date = date; self.glance = glance; self.list = list; self.layout = layout
    }
}

struct ListWidgetView: View {
    let entry: ListEntry
    /// Passed in (not read from the environment) so the app's debug gallery can draw both.
    var family: WidgetFamily = .systemSmall
    /// The Lock Screen's wide widget (iPhone only).
    private var isLock: Bool {
        #if os(iOS)
        family == .accessoryRectangular
        #else
        false
        #endif
    }
    private var items: [GlanceTask] { entry.glance.items(entry.list.kind, room: isLock ? 2 : 3) }

    var body: some View {
        Group {
            if isLock { lock } else if family == .systemMedium { MediumWidgetView(entry: entry) } else { small }
        }
        .widgetURL(URL(string: "\(plannerScheme)://today"))
        .containerBackground(for: .widget) { W.bg }
    }

    // Home Screen: the list's name and how many are left, then three tasks spread over the rest of
    // the height, so nothing is squeezed under the title.
    private var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(entry.list.name).font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                Spacer(minLength: 4)
                // Up next counts everything left today: its scheduled tasks plus those in Today.
                Text("\(timed ? entry.glance.left ?? items.count + entry.glance.items(.today).count : items.count)").font(.system(size: 22, weight: .bold)).foregroundStyle(W.accent)
            }
            .padding(.bottom, 4)
            if items.isEmpty && !entry.glance.allDone(entry.list.kind) {
                RestNote(g: entry.glance, kind: entry.list.kind).padding(.top, 4)
                Spacer(minLength: 0)
            } else if items.isEmpty {
                // S3: all done, then tomorrow's first.
                HStack(spacing: 5) {
                    Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(W.accent)
                    Text("All done today").font(.system(size: 14, weight: .semibold)).foregroundStyle(W.ink)
                }
                .padding(.top, 4)
                if let tm = entry.glance.tomorrow, let first = tm.first {
                    Text("TOMORROW").font(W.mono(10, .semibold)).foregroundStyle(W.muted).padding(.top, smallDoneGap)
                    HStack(spacing: 4) {
                        if let s = first.start { Text(W.time(s)).font(W.mono(12, .medium)).fixedSize() }
                        Text(first.title).font(.system(size: 14)).lineLimit(1)
                    }
                    .foregroundStyle(W.ink)
                    Text("\(tm.count) planned").font(.system(size: 12)).foregroundStyle(W.muted)
                }
                Spacer(minLength: 0)
            } else {
                ForEach(items.prefix(3)) { t in
                    row(t).frame(maxHeight: .infinity)
                }
                if items.count < 3 { ForEach(0..<(3 - items.count), id: \.self) { _ in Color.clear.frame(maxHeight: .infinity) } }
            }
        }
    }

    /// A circle in the space's colour, then the title with the whole width (no time: the Home
    /// Screen widget is for what's left, the calendar says when).
    private var timed: Bool { entry.list.kind == .upNext }

    private func row(_ t: GlanceTask) -> some View {
        HStack(spacing: 10) {
            Button(intent: ToggleTaskIntent(id: t.id)) {
                Circle().stroke(Color(space: t.hex).opacity(0.9), lineWidth: 1.6).frame(width: 19, height: 19)
                    .contentShape(Rectangle().inset(by: -6))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Done: \(t.title)")
            Button(intent: OpenTaskIntent(id: t.id)) {
                // A title too long for the row runs on under the time and fades out before it
                // (no ellipsis); without a time it fades at the edge.
                let time = timed ? t.start : nil
                let title = VStack(alignment: .leading, spacing: 0) {
                    if let p = t.parent { Text("\(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted).lineLimit(1) }
                    Text(t.title).font(.system(size: timed ? 14 : 15, weight: .medium)).foregroundStyle(W.ink).lineLimit(1)
                }
                .fixedSize()
                // Up next: each one's time.
                let clock = time.map { Text(W.time($0)).font(W.mono(10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                // When it fits, as it is; when it doesn't, faded.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 3) { title; Spacer(minLength: 0); clock }
                    ZStack(alignment: .trailing) {
                        title.frame(minWidth: 0, maxWidth: .infinity, alignment: .leading).clipped().mask(W.fade(beforeTime: time.map(W.time)))
                        clock
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }

    // Lock Screen: one tint, so shapes do the work. The list and count, then two tasks.
    private var lock: some View {
        VStack(alignment: .leading, spacing: 1) {
            // The list's name, and on its right how many are left today (as the app counts them).
            HStack(alignment: .firstTextBaseline) {
                Text(entry.list.name).font(.system(size: 15, weight: .bold))
                    .widgetAccentable()
                Spacer(minLength: 4)
                if !items.isEmpty || entry.glance.anyLeft { Text("\(timed || items.isEmpty ? entry.glance.left ?? items.count : items.count) left").font(.system(size: 13, weight: .medium)).foregroundStyle(.secondary).fixedSize() }
            }
            // L1: nothing left.
            if items.isEmpty && !entry.glance.allDone(entry.list.kind) {
                Text(RestNote.message(entry.list.kind)).font(.system(size: 15)).lineLimit(1)
                if let t = entry.glance.upNext(room: 1).first {
                    HStack(spacing: 4) {
                        if let s = t.start { Text(W.time(s)).font(W.mono(13, .medium)).fixedSize() }
                        Text(t.title).font(.system(size: 15)).lineLimit(1)
                    }
                }
            } else if items.isEmpty { Label("All done for today", systemImage: "checkmark").font(.system(size: 15)) }
            ForEach(items.prefix(2)) { t in
                HStack(spacing: 5) {
                    Button(intent: ToggleTaskIntent(id: t.id)) { Image(systemName: "circle").font(.system(size: 15)) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Done: \(t.title)")
                    Button(intent: OpenTaskIntent(id: t.id)) {
                        HStack(spacing: 4) {
                            if timed, let s = t.start { Text(W.time(s)).font(W.mono(13, .medium)).fixedSize() }
                            // Too long: it fades out at the edge, as on the Home Screen.
                            let title = Text(t.title).font(.system(size: 15)).lineLimit(1).fixedSize()
                            ViewThatFits(in: .horizontal) {
                                HStack(spacing: 0) { title; Spacer(minLength: 0) }
                                title.frame(minWidth: 0, maxWidth: .infinity, alignment: .leading).clipped().mask(W.fade(beforeTime: nil))
                            }
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

/// An empty list while something is still left today: says so, then what's next and how many are
/// left. (Today is empty when everything left has a time.)
struct RestNote: View {
    let g: Glance
    let kind: GlanceListKind
    /// Beside Up next, which already shows what's next.
    var short = false

    static func message(_ kind: GlanceListKind) -> String {
        switch kind {
        case .today: "The rest is scheduled"
        case .upNext: "Nothing scheduled"
        case .dueSoon: "Nothing due soon"
        case .inbox: "Inbox is empty"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(Self.message(kind)).font(.system(size: short ? 13 : 14, weight: .semibold)).foregroundStyle(short ? W.muted : W.ink)
                .lineLimit(short ? 2 : 1).minimumScaleFactor(0.8)
            if !short, let t = g.upNext(room: 1).first {
                Text("NEXT").font(W.mono(10, .semibold)).foregroundStyle(W.muted).padding(.top, 14)
                Button(intent: OpenTaskIntent(id: t.id)) {
                    HStack(spacing: 4) {
                        if let s = t.start { Text(W.time(s)).font(W.mono(12, .medium)).fixedSize() }
                        Text(t.title).font(.system(size: 14)).lineLimit(1)
                    }
                    .foregroundStyle(W.ink)
                }
                .buttonStyle(.plain)
                if let n = g.left, n > 0 { Text("\(n) left today").font(.system(size: 12)).foregroundStyle(W.muted) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The space between "All done today" and "TOMORROW" on the small widget.
nonisolated(unsafe) var smallDoneGap: CGFloat = 22

// MARK: - The medium widget

/// The Start button. In full colour it's a filled green capsule; when iOS tints or clears the Home
/// Screen it draws everything in one shade, which would turn the fill and the words the same
/// colour, so there it's an outline with the words in that shade.
struct StartLabel: View {
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        let label = Label("Start", systemImage: "play.fill").font(.system(size: 13, weight: .semibold))
            .padding(.horizontal, 12).padding(.vertical, 6)
        if mode == .fullColor {
            label.foregroundStyle(.white).background(W.btn, in: Capsule())
        } else {
            label.foregroundStyle(.primary).overlay(Capsule().stroke(.primary, lineWidth: 1.5)).widgetAccentable()
        }
    }
}

/// A round icon button (the pomodoro beside Start; Pause beside Done), outlined when iOS tints
/// the Home Screen.
struct RoundIcon: View {
    @Environment(\.widgetRenderingMode) private var mode
    let icon: String, label: String
    var body: some View {
        let img = Image(systemName: icon).font(.system(size: 13, weight: .semibold)).frame(width: 29, height: 29)
        Group {
            if mode == .fullColor { img.foregroundStyle(W.chipInk).background(W.chip, in: Circle()) }
            else { img.foregroundStyle(.primary).overlay(Circle().stroke(.primary, lineWidth: 1.5)).widgetAccentable() }
        }
        .accessibilityLabel(label)
    }
}
/// The pomodoro button beside Start.
struct PomodoroLabel: View {
    var body: some View { RoundIcon(icon: "timer", label: "Start a pomodoro") }
}

/// Pause/Resume and Done under a running timer: smaller than Start, so both fit.
struct SmallPill: View {
    @Environment(\.widgetRenderingMode) private var mode
    let text: String, icon: String, filled: Bool
    var body: some View {
        let label = Label(text, systemImage: icon).font(.system(size: 12, weight: .semibold)).lineLimit(1).fixedSize()
            .padding(.horizontal, 9).padding(.vertical, 6)
        if mode == .fullColor { label.foregroundStyle(filled ? .white : W.chipInk).background(filled ? W.btn : W.chip, in: Capsule()) }
        else { label.foregroundStyle(.primary).overlay(Capsule().stroke(.primary, lineWidth: 1.5)).widgetAccentable() }
    }
}

/// A timer's time under the title: a pomodoro's time left, or an open-ended timer's time so far;
/// ticking while it runs, still and grey while paused.
struct TimerTime: View {
    let t: GlanceTimer
    var body: some View {
        Group {
            if t.paused {
                let s = Int(t.left)
                Text(String(format: "%d:%02d", s / 60, s % 60) + (t.countsUp ? " so far" : " left"))
            } else if t.countsUp {
                Text(timerInterval: t.started...t.started.addingTimeInterval(24 * 3600), countsDown: false)
            } else {
                Text(timerInterval: Date.now...max(Date.now, t.ends), countsDown: true)
            }
        }
        .font(W.mono(15, .semibold)).foregroundStyle(t.paused ? W.muted : W.accentInk).lineLimit(1)
    }
}

/// Four layouts, picked in the widget's settings: count and list, Up next beside Today, the next
/// block large with Start, and today's day strip.
struct MediumWidgetView: View {
    let entry: ListEntry
    private var g: Glance { entry.glance }
    private var now: Date { entry.date }
    /// Up next, filled from Today up to the rows this layout shows.
    private var next: [GlanceTask] { g.upNext(room: [MediumLayout.count: 4, .twoLists: 3, .nextBig: 5, .dayStrip: 2][entry.layout] ?? 4) }
    private var today: [GlanceTask] { g.items(.today) }
    /// What this widget is called when its layout doesn't say (all done).
    private var name: String {
        switch entry.layout {
        case .count: entry.list.name
        case .twoLists: "Both lists"
        case .nextBig: "Next task"
        case .dayStrip: "Day strip"
        }
    }

    var body: some View {
        // Nothing left today (on Up next or Today): every layout shows the all-done view, under its
        // own name.
        if g.allDone(entry.list.kind) {
            allDone
        } else {
            layout
        }
    }

    @ViewBuilder private var layout: some View {
        switch entry.layout {
        case .count: count
        case .twoLists: twoLists
        case .nextBig: nextBig
        case .dayStrip: dayStrip
        }
    }

    // A circle to tick, then the title (and parent), fading before the time; a ↻ if it repeats.
    private func row(_ t: GlanceTask, size: CGFloat = 14, time: Bool = true, oneLine: Bool = false) -> some View {
        HStack(spacing: 9) {
            Button(intent: ToggleTaskIntent(id: t.id)) {
                Circle().stroke(Color(space: t.hex).opacity(0.9), lineWidth: 1.6).frame(width: 18, height: 18).contentShape(Rectangle().inset(by: -6))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Done: \(t.title)")
            Button(intent: OpenTaskIntent(id: t.id)) {
                let clock = (time ? t.start : nil).map { Text(W.time($0)).font(W.mono(10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                let title = Group {
                    if oneLine {
                        (Text(t.parent.map { "\($0) › " } ?? "").font(.system(size: 11)).foregroundColor(W.muted) + Text(t.title).font(.system(size: size, weight: .medium)).foregroundColor(W.ink)).lineLimit(1)
                    } else {
                        VStack(alignment: .leading, spacing: 0) {
                            if let p = t.parent { Text("\(p) ›").font(.system(size: 10)).foregroundStyle(W.muted).lineLimit(1) }
                            Text(t.title).font(.system(size: size, weight: .medium)).foregroundStyle(W.ink).lineLimit(1)
                        }
                    }
                }
                .fixedSize()
                HStack(spacing: 4) {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 3) { title; Spacer(minLength: 0); clock }
                        ZStack(alignment: .trailing) {
                            title.frame(minWidth: 0, maxWidth: .infinity, alignment: .leading).clipped().mask(W.fade(beforeTime: time ? t.start.map(W.time) : nil))
                            clock
                        }
                    }
                    if t.repeats == true { Image(systemName: "repeat").font(.system(size: 11, weight: .semibold)).foregroundStyle(W.muted) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .frame(maxHeight: .infinity)
    }

    /// M3b: a narrow "all done" column, then tomorrow's first three.
    private var allDone: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(name.uppercased()).font(W.mono(10, .semibold)).foregroundStyle(W.muted).lineLimit(1).minimumScaleFactor(0.7)
                Image(systemName: "checkmark").font(.system(size: 28, weight: .bold)).foregroundStyle(W.accent)
                Text("All done").font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                if let d = g.done, d > 0 { Text("\(d) today").font(.system(size: 12)).foregroundStyle(W.muted) }
                Spacer(minLength: 0)
            }
            .frame(width: 84, alignment: .leading)
            Rectangle().fill(W.muted.opacity(0.3)).frame(width: 1)
            VStack(alignment: .leading, spacing: 3) {
                Text("TOMORROW").font(W.mono(10, .semibold)).foregroundStyle(W.muted)
                if let tm = g.tomorrow, !tm.isEmpty {
                    ForEach(tm.prefix(3)) { t in
                        HStack(spacing: 5) {
                            if let s = t.start { Text(W.time(s)).font(W.mono(12, .medium)).fixedSize() }
                            Text(t.title).font(.system(size: 14)).lineLimit(1)
                        }
                        .foregroundStyle(W.ink)
                    }
                } else { Text("Nothing planned yet").font(.system(size: 13)).foregroundStyle(W.muted) }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    // A · How many are left on the left, four of the chosen list on the right.
    private var count: some View {
        let list = entry.list
        let items = g.items(list.kind, room: 4)
        let timed = list.kind == .upNext
        return HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                Image(systemName: timed ? "clock" : "list.bullet").font(.system(size: 17, weight: .semibold)).foregroundStyle(W.accent)
                    .frame(width: 36, height: 36).background(W.accent.opacity(0.15), in: Circle())
                Spacer(minLength: 0)
                Text("\(timed ? g.left ?? items.count : items.count)").font(.system(size: 36, weight: .bold)).foregroundStyle(W.ink).minimumScaleFactor(0.6)
                Text(list.name).font(.system(size: 14, weight: .bold)).foregroundStyle(W.ink).lineLimit(1)
            }
            .frame(width: 76, alignment: .leading)
            if items.isEmpty {
                RestNote(g: g, kind: list.kind).frame(maxHeight: .infinity, alignment: .top)
            } else {
                VStack(spacing: 0) {
                    ForEach(items.prefix(4)) { row($0, time: timed) }
                    if items.count < 4 { ForEach(0..<(4 - items.count), id: \.self) { _ in Color.clear.frame(maxHeight: .infinity) } }
                }
            }
        }
    }

    // B · Up next on the left, Today on the right.
    private var twoLists: some View {
        HStack(alignment: .top, spacing: 12) {
            column("Up next", g.left ?? next.count, next, timed: true)
            Rectangle().fill(W.line).frame(width: 1)
            column("Today", today.count, today, timed: false)
        }
    }
    private func column(_ name: String, _ n: Int, _ items: [GlanceTask], timed: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(name).font(.system(size: 13, weight: .bold)).foregroundStyle(W.ink)
                Spacer(minLength: 4)
                Text("\(n)").font(.system(size: 17, weight: .bold)).foregroundStyle(W.accent)
            }
            if items.isEmpty {
                RestNote(g: g, kind: timed ? .upNext : .today, short: true).padding(.top, 6)
                Spacer(minLength: 0)
            } else {
                // The same row as the small widget: parent above, time on the right, fading before it.
                ForEach(items.prefix(3)) { row($0, size: 13, time: timed) }
                if items.count < 3 { ForEach(0..<(3 - items.count), id: \.self) { _ in Color.clear.frame(maxHeight: .infinity) } }
            }
        }
        .frame(maxWidth: .infinity)
    }

    // C · The next block large, with Start; the following four on the right.
    private var nextBig: some View {
        // The big one is always the next; with a timer running (or paused) on it, it shows the timer.
        let big = next.first
        let timed = g.timer.flatMap { tm in big?.id == tm.taskId ? big : nil }
        let rest = Array(next.filter { $0.id != big?.id }.prefix(4))
        return HStack(spacing: 14) {
            if let t = big {
                VStack(alignment: .leading, spacing: 2) {
                    if let tm = g.timer, timed != nil {
                        // Its timer: what kind, then the time ticking under the title.
                        HStack(spacing: 4) {
                            Image(systemName: tm.countsUp ? "stopwatch" : "timer").font(.system(size: 10, weight: .bold))
                            Text(tm.paused ? "PAUSED" : tm.countsUp ? "TIMER" : tm.onBreak ? "BREAK" : "POMODORO · \(tm.minutes)M")
                        }
                        .font(W.mono(10.5, .semibold)).foregroundStyle(tm.paused ? W.muted : W.accentInk)
                    } else {
                        Text(t.start.map { "NEXT · \(W.time($0))" } ?? "NEXT").font(W.mono(10.5, .semibold)).foregroundStyle(W.accentInk)
                    }
                    if let p = t.parent { Text("\(p) ›").font(.system(size: 11)).foregroundStyle(W.muted).lineLimit(1) }
                    Button(intent: OpenTaskIntent(id: t.id)) {
                        Text(t.title).font(.system(size: 19, weight: .bold)).foregroundStyle(W.ink).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.leading)
                    }
                    .buttonStyle(.plain)
                    if let tm = g.timer, timed != nil { TimerTime(t: tm) } else {
                        Text(when(t)).font(.system(size: 11.5)).foregroundStyle(W.muted).lineLimit(1)
                    }
                    Spacer(minLength: 4)
                    if let tm = g.timer, timed != nil {
                        // Pause (or Resume) as a round button on the left, then Done, spaced as
                        // Start and the pomodoro button are.
                        HStack(spacing: 6) {
                            Button(intent: PauseTimerIntent()) { RoundIcon(icon: tm.paused ? "play.fill" : "pause.fill", label: tm.paused ? "Resume" : "Pause") }.buttonStyle(.plain)
                            Button(intent: FinishTimerIntent()) { SmallPill(text: "Done", icon: "checkmark", filled: true) }.buttonStyle(.plain)
                        }
                    } else {
                        // Start: an open-ended timer; the round button beside it, a pomodoro. Either
                        // switches over from a timer running on another task.
                        HStack(spacing: 6) {
                            Button(intent: StartTimerIntent(id: t.id)) { StartLabel() }.buttonStyle(.plain)
                            Button(intent: StartPomodoroIntent(id: t.id)) { PomodoroLabel() }.buttonStyle(.plain)
                        }
                    }
                }
                .frame(width: 140, alignment: .leading)
                VStack(spacing: 0) {
                    ForEach(rest) { row($0, size: 13) }
                    if rest.count < 4 { ForEach(0..<(4 - rest.count), id: \.self) { _ in Color.clear.frame(maxHeight: .infinity) } }
                }
            } else { allDone }
        }
    }

    /// "in 32 min · 30m", "now · until 1:00", or the class when it has no time.
    private func when(_ t: GlanceTask) -> String {
        guard let s = t.start else { return t.label ?? "" }
        let len = t.end.map { " · " + W.length(Int($0.timeIntervalSince(s) / 60)) } ?? ""
        if s <= now { return "now" + (t.end.map { " · until \(W.time($0))" } ?? "") }
        let m = Int(s.timeIntervalSince(now) / 60)
        return (m < 60 ? "in \(max(1, m)) min" : "in \(W.length(m))") + len
    }

    // D · Today's hours as a bar with each block and now on it, then the next two.
    private var dayStrip: some View {
        let blocks = g.blocks ?? []
        let first = min(9, blocks.map { Calendar.current.component(.hour, from: $0.start) }.min() ?? 9)
        let last = max(22, (blocks.map { Calendar.current.component(.hour, from: $0.end) + 1 }.max() ?? 22))
        let day = Calendar.current.startOfDay(for: now)
        func x(_ d: Date, _ w: CGFloat) -> CGFloat {
            let h = d.timeIntervalSince(day) / 3600
            return CGFloat((h - Double(first)) / Double(last - first)) * w
        }
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("Up next").font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                Text("\(g.left ?? next.count) left" + ((g.planned ?? 0) > 0 ? " · \(W.length(g.planned!)) planned" : "")).font(.system(size: 11.5)).foregroundStyle(W.muted).lineLimit(1)
                Spacer(minLength: 0)
            }
            GeometryReader { geo in
                let w = geo.size.width
                ZStack(alignment: .topLeading) {
                    Capsule().fill(W.line.opacity(0.5)).frame(height: 14)
                    ForEach(Array(blocks.enumerated()), id: \.offset) { _, b in
                        RoundedRectangle(cornerRadius: 3).fill(Color(space: b.hex).opacity(b.done ? 0.35 : 0.85))
                            .frame(width: max(3, x(b.end, w) - x(b.start, w) - 1), height: 14).offset(x: x(b.start, w))
                    }
                    Rectangle().fill(Color(hex: 0xF87171)).frame(width: 2, height: 20).offset(x: min(max(0, x(now, w)), w - 2), y: -3)
                    HStack(spacing: 0) {
                        ForEach(Array(stride(from: first, through: last, by: 3)), id: \.self) { h in
                            Text("\((h + 11) % 12 + 1)").font(W.mono(9)).foregroundStyle(W.muted)
                            if h + 3 <= last { Spacer(minLength: 0) }
                        }
                    }
                    .offset(y: 18)
                }
            }
            .frame(height: 30)
            if next.isEmpty { allDone } else {
                VStack(spacing: 6) { ForEach(next.prefix(2)) { row($0, size: 13.5, oneLine: true) } }
            }
        }
    }
}

extension Glance {
    /// What a widget shows: these lists, or the samples if the app has never written any. Empty
    /// lists from the app are shown as they are: everything is done.
    var shown: Glance { written ? self : .sample }

    /// Whether a widget on this list says "All done": nothing is left today. Due soon and Inbox
    /// aren't about today, so an empty one says so in its own words (RestNote).
    func allDone(_ kind: GlanceListKind) -> Bool { !anyLeft && (kind == .today || kind == .upNext) }

    /// For the widget gallery, and until the app has first written its lists to the app group.
    /// Every list has at least three, so each shows full.
    static var sample: Glance {
        let now = Date(), day: TimeInterval = 86400
        let uci: UInt32 = 0x2F6FD6, iok: UInt32 = 0x9A6C00, me = SpaceColor.gray
        let ts = [GlanceTask(id: "t4", title: "Read ch. 3", hex: uci, start: now.addingTimeInterval(1800)),
                  GlanceTask(id: "t1", title: "Final Paper", hex: uci, start: now.addingTimeInterval(5400), multiDay: true),
                  GlanceTask(id: "t2", title: "Anki", hex: iok),
                  GlanceTask(id: "t5", title: "Quran review", hex: iok),
                  GlanceTask(id: "t12", title: "Juz 2", hex: iok, start: now.addingTimeInterval(3600), parent: "Quran review"),
                  GlanceTask(id: "t6", title: "Lab 2 quiz", hex: uci, due: now.addingTimeInterval(2 * day)),
                  GlanceTask(id: "t7", title: "Problem set 5", hex: uci, due: now.addingTimeInterval(3 * day)),
                  GlanceTask(id: "t8", title: "Naḥw review", hex: iok, due: now.addingTimeInterval(4 * day)),
                  GlanceTask(id: "t9", title: "Call home", hex: me),
                  GlanceTask(id: "t10", title: "Renew library book", hex: me),
                  GlanceTask(id: "t11", title: "Book dentist", hex: me)]
        // The day strip's blocks: a usual day, the morning's done.
        let midnight = Calendar.current.startOfDay(for: now)
        func block(_ from: Double, _ to: Double, _ hex: UInt32, done: Bool = false) -> GlanceBlock {
            GlanceBlock(start: midnight.addingTimeInterval(from * 3600), end: midnight.addingTimeInterval(to * 3600), hex: hex, done: done)
        }
        return Glance(tasks: ts, lists: ["today": ["t5", "t2", "t9"], "upNext": ["t4", "t12", "t1"], "upNextFill": ["t2", "t9"],
                                         "dueSoon": ["t6", "t7", "t8"], "inbox": ["t9", "t10", "t11"]], made: now, left: 6,
                      blocks: [block(9, 10, iok, done: true), block(10.5, 12, uci, done: true), block(14, 15, uci), block(15.5, 16.5, iok), block(18, 20, uci)],
                      planned: 240)
    }
}

#if os(iOS)
/// Lock Screen: the class and POMODORO, the task and the time left, a bar, then Pause, Done and
/// what's next.
struct TimerLockView: View {
    let a: TimerAttributes
    let s: TimerAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Circle().fill(Color(hex: SpaceColor.dark(a.hex))).frame(width: 7, height: 7)
                Image(systemName: s.countsUp ? "stopwatch" : "timer").font(.system(size: 10, weight: .semibold)).foregroundStyle(Color(hex: 0x9FD9BF))
                TimerMode(text: [a.label, s.mode].filter { !$0.isEmpty }.joined(separator: " · "), size: 10.5)
            }
            HStack(alignment: .lastTextBaseline) {
                VStack(alignment: .leading, spacing: 1) {
                    // A subtask: its parent above it.
                    if let p = a.parent { Text("↳ \(p)").font(.system(size: 13, weight: .medium)).foregroundStyle(Color(hex: SpaceColor.dark(a.hex))).lineLimit(1) }
                    Text(a.title).font(.system(size: 19, weight: .semibold)).foregroundStyle(.white).lineLimit(1)
                }
                Spacer(minLength: 8)
                Countdown(s: s).font(W.mono(32, .semibold)).timerTint(s).multilineTextAlignment(.trailing).frame(maxWidth: 130, alignment: .trailing)
            }
            // A pomodoro shows how far it is; an open-ended timer has no end to show.
            if !s.countsUp { TimerBar(s: s) }
            HStack {
                TimerButtons(s: s)
                Spacer(minLength: 6)
                if let n = s.next { Text("Next \(n)").font(W.mono(11, .medium)).foregroundStyle(Color(hex: 0xA7B8B0)).lineLimit(1).truncationMode(.tail) }
            }
        }
        .padding(16)
    }
}

/// How the Live Activity moves when it's tapped: short, where iOS's own change is a slow cross-fade
/// of the whole thing. Each part that changes says so itself (the time greys, the words slide, the
/// button's symbol turns into the other); what stays the same stays still.
extension Animation {
    static let timerTap = Animation.snappy(duration: 0.25)
}

extension View {
    /// The timer's green, or grey while it's paused.
    func timerTint(_ s: TimerAttributes.ContentState) -> some View {
        foregroundStyle(s.paused ? Color(hex: 0x9AA5A0) : Color(hex: 0x3ECF8E)).animation(.timerTap, value: s.paused)
    }
}

/// "POMODORO · 25 MIN", "PAUSED · TIMER": the new words push the old ones up.
struct TimerMode: View {
    let text: String
    let size: CGFloat
    var body: some View {
        Text(text.uppercased()).font(W.mono(size, .semibold)).foregroundStyle(Color(hex: 0x9FD9BF)).lineLimit(1)
            .id(text).transition(.push(from: .bottom))
            .animation(.timerTap, value: text)
            .clipped()
    }
}

/// The time left (a pomodoro) or so far (a plain timer): ticking while it runs, still while paused.
/// One text either way, so pausing stops the digits where they are instead of fading to a copy.
struct Countdown: View {
    let s: TimerAttributes.ContentState
    var body: some View { time.contentTransition(.identity) }
    private var time: Text {
        if s.paused {
            let t = Int(s.left)
            return Text(t >= 3600 ? String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60) : String(format: "%d:%02d", t / 60, t % 60))
        }
        if s.countsUp { return Text(timerInterval: s.started...s.started.addingTimeInterval(24 * 3600), countsDown: false) }
        return Text(timerInterval: Date.now...max(Date.now, s.ends), countsDown: true)
    }
}

/// The collapsed island's time: always "x:xx". Under 10 minutes it's minutes:seconds; from 10
/// minutes on, hours:minutes ("0:25", "1:30"). iOS ticks it by itself: the switch at 10 minutes
/// comes from the activity's stale date (AppActions.syncActivity), when iOS draws it again.
/// - Counting down: the ticking time with its ":ss" cut off. Under an hour it reads "25:00", so a
///   fixed "0:" goes before its first two digits; from an hour it reads "1:30:00", cut to "1:30".
///   (A countdown that starts above an hour keeps that form down to 10 minutes: under an hour it
///   shows just the minutes, until Planner next updates it.)
/// - Counting up: a clock shifted so it reads the time so far, as hours:minutes.
struct CompactTime: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        let now = Date()
        let secs = s.paused ? s.left : s.countsUp ? now.timeIntervalSince(s.started) : s.ends.timeIntervalSince(now)
        if secs < 600 {
            Countdown(s: s).multilineTextAlignment(.trailing)
        } else if s.paused {
            let m = Int(secs) / 60
            Text(String(format: "%d:%02d", m / 60, m % 60))
        } else if s.countsUp {
            // The island formats dates in the phone's own time zone unless told otherwise, which
            // would show the time of day: the shifted zone is set on the text as well.
            Text(.currentDate, format: Self.clock(from: s.started)).environment(\.timeZone, Self.clockZone(from: s.started))
        } else if secs < 3600 {
            HStack(spacing: 0) {
                Text("0:")
                cut(Self.ticking(to: s.ends), shown: "00", whole: "00:00")
            }
        } else {
            cut(Self.ticking(to: s.ends), shown: "0:00", whole: "0:00:00")
        }
    }

    /// `text`, right-aligned in the room `whole` takes, with only its first part (as wide as
    /// `shown`) visible: the ":ss" at its end is cut off. The font is monospaced, so the room
    /// matches the digits exactly.
    private func cut(_ text: some View, shown: String, whole: String) -> some View {
        Text(shown).hidden()
            .overlay(alignment: .leading) {
                ZStack(alignment: .trailing) {
                    Text(whole).hidden()
                    text.multilineTextAlignment(.trailing)
                }
                .fixedSize()
            }
            .clipped()
    }

    private static func ticking(to end: Date) -> Text {
        Text(timerInterval: Date.now...max(Date.now, end), countsDown: true)
    }

    /// A clock that reads the time since `start` as "h:mm": the time of day in a time zone whose
    /// midnight is `start`. Time zones only shift by whole minutes, so it's rounded to run up to a
    /// minute ahead (never behind: at the 10-minute switch it already reads "0:10").
    static func clock(from start: Date) -> Date.VerbatimFormatStyle {
        var cal = Calendar(identifier: .gregorian)
        let tz = clockZone(from: start)
        cal.timeZone = tz
        return Date.VerbatimFormatStyle(format: "\(hour: .defaultDigits(clock: .twentyFourHour, hourCycle: .zeroBased)):\(minute: .twoDigits)", timeZone: tz, calendar: cal)
    }

    /// The time zone whose midnight is `start` (to the minute, rounded so the clock runs ahead).
    static func clockZone(from start: Date) -> TimeZone {
        let t0 = Int(start.timeIntervalSince1970.rounded(.down)) % 86400
        let exact = t0 <= 43200 ? -t0 : 86400 - t0
        var tz = TimeZone(secondsFromGMT: exact)!
        if tz.secondsFromGMT() < exact { tz = TimeZone(secondsFromGMT: tz.secondsFromGMT() + 60)! }
        return tz
    }
}

/// How far a pomodoro is, still while it's paused. (Only pomodoros: a plain timer has no end.)
private struct PomodoroProgress: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        Group {
            if s.paused {
                ProgressView(value: s.length > 0 ? max(0, min(1, (s.length - s.left) / s.length)) : 0) { EmptyView() }
            } else {
                ProgressView(timerInterval: s.ends.addingTimeInterval(-s.length)...s.ends, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            }
        }
        // The same amount before and after a tap: swapped at once, with nothing to fade.
        .transition(.identity)
        .tint(s.paused ? Color(hex: 0x9AA5A0) : Color(hex: 0x3ECF8E))
    }
}

struct TimerBar: View {
    let s: TimerAttributes.ContentState
    var body: some View { PomodoroProgress(s: s).progressViewStyle(.linear) }
}

struct TimerRing: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        // A plain timer has no end: a stopwatch, not a ring that looks like it fills toward one.
        if s.countsUp {
            Image(systemName: s.paused ? "pause.circle" : "stopwatch").resizable().scaledToFit()
                .contentTransition(.symbolEffect(.replace)).timerTint(s)
        } else {
            PomodoroProgress(s: s).progressViewStyle(.circular)
        }
    }
}

/// Pause (or Resume) and Done. Toggles, not buttons: iOS shows a toggle's other side the moment it's
/// tapped, where a button stays as it was until the app has woken up, done it and answered.
struct TimerButtons: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        HStack(spacing: 8) {
            Toggle(isOn: s.paused, intent: PauseTimerIntent()) { EmptyView() }.toggleStyle(PauseStyle())
            Toggle(isOn: false, intent: FinishTimerIntent()) { EmptyView() }.toggleStyle(DoneStyle())
        }
    }
}

/// Pause while it runs, Resume while it's paused (on). As wide as the longer word either way, so
/// Done beside it never moves from under a finger.
private struct PauseStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        let paused = configuration.isOn
        HStack(spacing: 6) {
            Image(systemName: paused ? "play.fill" : "pause.fill").contentTransition(.symbolEffect(.replace)).frame(width: 14)
            ZStack(alignment: .leading) {
                Text("Resume").hidden()
                Text(paused ? "Resume" : "Pause").id(paused).transition(.push(from: .bottom))
            }
            .clipped()
        }
        .timerButton(Color.white.opacity(paused ? 0.3 : 0.18))
        .animation(.timerTap, value: paused)
        .accessibilityElement(children: .ignore).accessibilityLabel(paused ? "Resume" : "Pause")
    }
}

/// Done: lights up when it's tapped, and the Live Activity goes away.
private struct DoneStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        let tapped = configuration.isOn
        HStack(spacing: 6) {
            Image(systemName: tapped ? "checkmark.circle.fill" : "checkmark").contentTransition(.symbolEffect(.replace)).frame(width: 16)
            Text("Done")
        }
        .timerButton(tapped ? Color(hex: 0x3ECF8E) : W.btn, ink: tapped ? Color(hex: 0x06301D) : .white)
        .animation(.timerTap, value: tapped)
        .accessibilityElement(children: .ignore).accessibilityLabel("Done")
    }
}

private extension View {
    /// A Live Activity button's capsule. The words never wrap ("Don / e").
    func timerButton(_ fill: Color, ink: Color = .white) -> some View {
        font(.system(size: 13, weight: .semibold)).lineLimit(1).fixedSize().foregroundStyle(ink)
            .padding(.horizontal, 13).frame(height: 34).background(fill, in: Capsule()).contentShape(Capsule())
    }
}
#endif
