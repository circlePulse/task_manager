// The widget extension: the list widget (small Home Screen and the Lock Screen's wide one) and the
// timer's Live Activity.
import SwiftUI
import WidgetKit
import AppIntents
import CoreText

@main
struct PlannerWidgets: WidgetBundle {
    init() {
        #if os(macOS)
        // The Mac doesn't read UIAppFonts: register JetBrains Mono (the small labels and times) here.
        if let url = Bundle.main.url(forResource: "JetBrainsMono", withExtension: "ttf") {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
        #endif
    }
    var body: some Widget {
        ListWidget()
        #if os(iOS)
        TimerLiveActivity()
        #endif
    }
}

struct ListWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "PlannerList", intent: ListConfig.self, provider: ListProvider()) { entry in
            FamilyReader { family in ListWidgetView(entry: entry, family: family) }
        }
        .configurationDisplayName("Planner")
        .description("Today's tasks, or another list. Tick to mark done; tap to open.")
        .supportedFamilies(families)
    }
}

/// Small and medium on both; the Lock Screen's wide one on the iPhone.
private var families: [WidgetFamily] {
    #if os(iOS)
    [.systemSmall, .systemMedium, .accessoryRectangular]
    #else
    [.systemSmall, .systemMedium]
    #endif
}

/// Hands the widget's size to its view.
struct FamilyReader<Content: View>: View {
    @Environment(\.widgetFamily) private var family
    @ViewBuilder let content: (WidgetFamily) -> Content
    var body: some View { content(family) }
}

struct ListProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ListEntry { ListEntry(date: .now, glance: .sample, config: ListConfig()) }
    func snapshot(for configuration: ListConfig, in context: Context) async -> ListEntry {
        let g = GlanceStore.read()
        return ListEntry(date: .now, glance: g.tasks.isEmpty ? .sample : g, config: configuration)
    }
    func timeline(for configuration: ListConfig, in context: Context) async -> Timeline<ListEntry> {
        // The app reloads widgets whenever its lists change; this also refreshes now and then
        // so "Up next" drops blocks that have ended.
        // Before the app has written anything, show sample tasks.
        let g = GlanceStore.read()
        GlanceStore.noteSeen(g)
        return Timeline(entries: [ListEntry(date: .now, glance: g.tasks.isEmpty ? .sample : g, config: configuration)], policy: .after(.now.addingTimeInterval(15 * 60)))
    }
}

#if os(iOS)
// MARK: - Live Activity (version A: the timer)

struct TimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TimerAttributes.self) { ctx in
            TimerLockView(a: ctx.attributes, s: ctx.state)
                .activityBackgroundTint(Color(hex: 0x141414).opacity(0.85))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { ctx in
            let a = ctx.attributes, s = ctx.state
            return DynamicIsland {
                // The countdown gets a fixed width so it never breaks across lines, and the ring,
                // title and time share one row; the buttons sit under them.
                DynamicIslandExpandedRegion(.leading) {
                    TimerRing(s: s).frame(width: 34, height: 34).padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Countdown(s: s).font(W.mono(24, .semibold)).foregroundStyle(Color(hex: 0x3ECF8E))
                        .lineLimit(1).minimumScaleFactor(0.7).multilineTextAlignment(.trailing)
                        .frame(width: 84, alignment: .trailing).padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(s.mode.uppercased()).font(W.mono(10, .semibold)).foregroundStyle(Color(hex: 0x9FD9BF))
                        Text(a.parent.map { "\($0) › \(a.title)" } ?? a.title).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        TimerButtons(s: s)
                        Spacer(minLength: 6)
                        if let n = s.next { Text("Next \(n)").font(W.mono(11, .medium)).foregroundStyle(Color(hex: 0xA7B8B0)).lineLimit(1) }
                    }
                    .padding(.horizontal, 6).padding(.top, 6)
                }
            } compactLeading: {
                TimerRing(s: s).frame(width: 22, height: 22)
            } compactTrailing: {
                // A fixed width: a ticking time otherwise asks for room for its longest value (hours,
                // for a plain timer), and the island grows on both sides to match.
                Countdown(s: s).font(W.mono(14, .semibold)).foregroundStyle(Color(hex: 0x3ECF8E))
                    .multilineTextAlignment(.trailing).minimumScaleFactor(0.75).lineLimit(1)
                    .frame(width: 44, alignment: .trailing)
            } minimal: {
                TimerRing(s: s).frame(width: 22, height: 22)
            }
            .widgetURL(URL(string: "\(plannerScheme)://timer"))
        }
    }
}
#endif
