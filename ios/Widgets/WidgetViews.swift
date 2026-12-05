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
}

// MARK: - The list widget

struct ListConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Planner list"
    static var description = IntentDescription("Tasks from one of your lists. Tick one to mark it done; tap one to open it.")
    @Parameter(title: "List", default: .today) var list: GlanceList
    @Parameter(title: "Show times", default: true) var showTimes: Bool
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
                Text("\(items.count)").font(.system(size: 22, weight: .bold)).foregroundStyle(W.accent)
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

    /// A box in the space's colour, then the title with its time under it, so the title gets the
    /// full width.
    private func row(_ t: GlanceTask) -> some View {
        HStack(spacing: 9) {
            Button(intent: ToggleTaskIntent(id: t.id)) {
                RoundedRectangle(cornerRadius: 5).stroke(Color(hex: t.hex).opacity(0.85), lineWidth: 1.6).frame(width: 18, height: 18)
                    .contentShape(Rectangle().inset(by: -6))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Done: \(t.title)")
            Button(intent: OpenTaskIntent(id: t.id)) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(t.title).font(.system(size: 14, weight: .medium)).foregroundStyle(W.ink).lineLimit(1)
                    if entry.config.showTimes, let s = detail(t) { Text(s).font(W.mono(10.5, .medium)).foregroundStyle(W.muted) }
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
            HStack {
                Text(entry.config.list.name).font(.system(size: 13, weight: .bold))
                Spacer(minLength: 4)
                Text(items.isEmpty ? "All done" : "\(items.count) left").font(.system(size: 13, weight: .bold))
            }
            .widgetAccentable()
            ForEach(items.prefix(2)) { t in
                HStack(spacing: 5) {
                    Button(intent: ToggleTaskIntent(id: t.id)) { Image(systemName: "square").font(.system(size: 13)) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Done: \(t.title)")
                    Button(intent: OpenTaskIntent(id: t.id)) {
                        HStack(spacing: 4) {
                            Text(t.title).font(.system(size: 13)).lineLimit(1)
                            Spacer(minLength: 2)
                            if entry.config.showTimes, let s = detail(t) { Text(s).font(.system(size: 12, weight: .medium)) }
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    /// The time of today's block, or for Due soon the due day.
    private func detail(_ t: GlanceTask) -> String? {
        if entry.config.list == .dueSoon, let d = t.due { return d.formatted(.dateTime.weekday(.abbreviated)) }
        return t.start.map(W.time)
    }
}

extension Glance {
    /// For the widget gallery, before the app has written anything.
    static var sample: Glance {
        let now = Date()
        let ts = [GlanceTask(id: "t4", title: "Read ch. 3", hex: 0x7FB0FF, start: now.addingTimeInterval(1800)),
                  GlanceTask(id: "t1", title: "Final Paper", hex: 0x7FB0FF, start: now.addingTimeInterval(5400), multiDay: true),
                  GlanceTask(id: "t2", title: "Anki", hex: 0xE6BF5C)]
        let ids = ts.map(\.id)
        return Glance(tasks: ts, lists: ["today": ids, "upNext": Array(ids.prefix(2)), "dueSoon": [], "inbox": []], made: now)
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
                Text("\(a.label) · \(s.paused ? "Paused" : "Pomodoro")".uppercased()).font(W.mono(10.5, .semibold)).foregroundStyle(Color(hex: 0x9FD9BF))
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

/// The time left: ticking while it runs, still while paused.
struct Countdown: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        if s.paused {
            Text(String(format: "%d:%02d", Int(s.left) / 60, Int(s.left) % 60))
        } else {
            Text(timerInterval: Date.now...max(Date.now, s.ends), countsDown: true)
        }
    }
}

struct TimerBar: View {
    let s: TimerAttributes.ContentState
    var body: some View {
        Group {
            if s.paused {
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
            if s.paused {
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
