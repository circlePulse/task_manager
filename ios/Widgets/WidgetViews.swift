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
        func c(_ v: UInt32) -> UIColor { UIColor(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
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
    static func mono(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font { .custom("JetBrains Mono", size: size).weight(weight) }
    /// "2:00", the way the laptop writes times in lists.
    static func time(_ d: Date) -> String { d.formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute()) }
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

struct ListConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Planner list"
    static var description = IntentDescription("Tasks from one of your lists. Tick one to mark it done; tap one to open it.")
    @Parameter(title: "List", default: .today) var list: GlanceList
}

struct ListEntry: TimelineEntry {
    let date: Date
    let glance: Glance
    let config: ListConfig
}

struct ListWidgetView: View {
    let entry: ListEntry
    /// Passed in (not read from the environment) so the app's debug gallery can draw both.
    var family: WidgetFamily = .systemSmall
    private var items: [GlanceTask] { entry.glance.items(entry.config.list.kind) }

    var body: some View {
        Group {
            if family == .accessoryRectangular { lock } else { small }
        }
        .widgetURL(URL(string: "planner://today"))
        .containerBackground(for: .widget) { W.bg }
    }

    // Home Screen: the list's name and how many are left, then three tasks spread over the rest of
    // the height, so nothing is squeezed under the title.
    private var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(entry.config.list.name).font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                Spacer(minLength: 4)
                // Up next counts everything left today: its scheduled tasks plus those in Today.
                Text("\(timed ? entry.glance.left ?? items.count + entry.glance.items(.today).count : items.count)").font(.system(size: 22, weight: .bold)).foregroundStyle(W.accent)
            }
            .padding(.bottom, 4)
            if items.isEmpty {
                Spacer()
                Text("All done").font(.system(size: 14)).foregroundStyle(W.muted)
                Spacer()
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
    private var timed: Bool { entry.config.list.kind == .upNext }

    private func row(_ t: GlanceTask) -> some View {
        HStack(spacing: 10) {
            Button(intent: ToggleTaskIntent(id: t.id)) {
                Circle().stroke(Color(hex: t.hex).opacity(0.9), lineWidth: 1.6).frame(width: 19, height: 19)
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
            // The list's name only: the count is left off to give the tasks the room.
            Text(items.isEmpty ? "\(entry.config.list.name) · all done" : entry.config.list.name).font(.system(size: 15, weight: .bold))
                .widgetAccentable()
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

extension Glance {
    /// For the widget gallery, and until the app has first written its lists to the app group.
    /// Every list has at least three, so each shows full.
    static var sample: Glance {
        let now = Date(), day: TimeInterval = 86400
        let uci: UInt32 = 0x7FB0FF, iok: UInt32 = 0xE6BF5C, me: UInt32 = 0xA1A1A1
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
        return Glance(tasks: ts, lists: ["today": ["t5", "t2", "t9"], "upNext": ["t4", "t12", "t1"],
                                         "dueSoon": ["t6", "t7", "t8"], "inbox": ["t9", "t10", "t11"]], made: now)
    }
}

/// Lock Screen: the class and POMODORO, the task and the time left, a bar, then Pause, Done and
/// what's next.
struct TimerLockView: View {
    let a: TimerAttributes
    let s: TimerAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Circle().fill(Color(hex: a.hex)).frame(width: 7, height: 7)
                Text("\(a.label) · \(s.paused ? "Paused" : s.countsUp ? "Timer" : "Pomodoro")".uppercased()).font(W.mono(10.5, .semibold)).foregroundStyle(Color(hex: 0x9FD9BF))
            }
            HStack(alignment: .lastTextBaseline) {
                Text(a.title).font(.system(size: 19, weight: .semibold)).foregroundStyle(.white).lineLimit(1)
                Spacer(minLength: 8)
                Countdown(s: s).font(W.mono(32, .semibold)).foregroundStyle(Color(hex: 0x3ECF8E)).multilineTextAlignment(.trailing).frame(maxWidth: 130, alignment: .trailing)
            }
            TimerBar(s: s)
            HStack {
                TimerButtons(s: s)
                Spacer(minLength: 6)
                if let n = s.next { Text("Next \(n)").font(W.mono(11, .medium)).foregroundStyle(Color(hex: 0xA7B8B0)).lineLimit(1).truncationMode(.tail) }
            }
        }
        .padding(16)
    }
}

/// The time left (a pomodoro) or so far (a plain timer): ticking while it runs, still while paused.
struct Countdown: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        if s.paused {
            let t = Int(s.left)
            Text(t >= 3600 ? String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60) : String(format: "%d:%02d", t / 60, t % 60))
        } else if s.countsUp {
            Text(timerInterval: s.started...s.started.addingTimeInterval(24 * 3600), countsDown: false)
        } else {
            Text(timerInterval: Date.now...max(Date.now, s.ends), countsDown: true)
        }
    }
}

struct TimerBar: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        Group {
            // A plain timer has no end: the ring fills over its first hour.
            if s.countsUp && s.paused {
                ProgressView(value: min(1, s.left / 3600))
            } else if s.countsUp {
                ProgressView(timerInterval: s.started...s.started.addingTimeInterval(3600), countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            } else if s.paused {
                ProgressView(value: max(0, min(1, (s.length - s.left) / s.length)))
            } else {
                ProgressView(timerInterval: s.ends.addingTimeInterval(-s.length)...s.ends, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            }
        }
        .progressViewStyle(.linear)
        .tint(Color(hex: 0x3ECF8E))
    }
}

struct TimerRing: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        Group {
            // A plain timer has no end: the ring fills over its first hour.
            if s.countsUp && s.paused {
                ProgressView(value: min(1, s.left / 3600))
            } else if s.countsUp {
                ProgressView(timerInterval: s.started...s.started.addingTimeInterval(3600), countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            } else if s.paused {
                ProgressView(value: max(0, min(1, (s.length - s.left) / s.length))) { EmptyView() }
            } else {
                ProgressView(timerInterval: s.ends.addingTimeInterval(-s.length)...s.ends, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            }
        }
        .progressViewStyle(.circular)
        .tint(Color(hex: 0x3ECF8E))
    }
}

struct TimerButtons: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        HStack(spacing: 8) {
            // fixedSize: the words never wrap ("Don / e").
            Button(intent: PauseTimerIntent()) {
                Label(s.paused ? "Resume" : "Pause", systemImage: s.paused ? "play.fill" : "pause.fill").font(.system(size: 13, weight: .semibold)).lineLimit(1).fixedSize()
            }
            .tint(Color.white.opacity(0.18))
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
            Button(intent: FinishTimerIntent()) {
                Label("Done", systemImage: "checkmark").font(.system(size: 13, weight: .semibold)).lineLimit(1).fixedSize()
            }
            .tint(W.btn)
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
        }
        .foregroundStyle(.white)
    }
}
