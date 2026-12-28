// The widget extension: the widgets in the gallery (one for each list and layout) and the timer's
// Live Activity.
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
        // In the gallery's order.
        UpNextWidget()
        NextTaskWidget()
        ListWidget()
        BothListsWidget()
        DayStripWidget()
        DueSoonWidget()
        InboxWidget()
        #if os(iOS)
        TimerLiveActivity()
        #endif
    }
}

// One widget for each thing to show, so choosing one is picking its picture in the gallery, with
// no settings to change afterwards.

/// The first widget Planner had, so it keeps its kind. On the iPhone it keeps its settings too (which
/// list, which layout), so ones already placed carry on as they were; a new one is Today. On the Mac
/// it has none: macOS 27 sends the widget what you choose, but App Intents fails to decode an
/// AppEnum there and hands over the default, so the widget showed Today whatever you picked.
struct ListWidget: Widget {
    var body: some WidgetConfiguration {
        #if os(iOS)
        AppIntentConfiguration(kind: "PlannerList", intent: ListConfig.self, provider: ListProvider()) { entry in
            FamilyReader { family in ListWidgetView(entry: entry, family: family) }
        }
        .configurationDisplayName("Today")
        .description("Today's tasks that don't have a time.")
        .supportedFamilies(listFamilies)
        #else
        fixedWidget("PlannerList", .today, name: "Today", about: "Today's tasks that don't have a time.", families: listFamilies)
        #endif
    }
}

struct UpNextWidget: Widget {
    var body: some WidgetConfiguration {
        fixedWidget("PlannerUpNext", .upNext, name: "Up next", about: "What's on your calendar today, in order, then today's other tasks.", families: listFamilies)
    }
}

struct NextTaskWidget: Widget {
    var body: some WidgetConfiguration {
        fixedWidget("PlannerNextTask", .upNext, .nextBig, name: "Next task", about: "The next thing to do, large, with a Start button.", families: [.systemMedium])
    }
}

struct BothListsWidget: Widget {
    var body: some WidgetConfiguration {
        fixedWidget("PlannerBothLists", .upNext, .twoLists, name: "Up next and Today", about: "Both lists, side by side.", families: [.systemMedium])
    }
}

struct DayStripWidget: Widget {
    var body: some WidgetConfiguration {
        fixedWidget("PlannerDayStrip", .upNext, .dayStrip, name: "Day strip", about: "Your day as a bar, with the time now and what's next.", families: [.systemMedium])
    }
}

struct DueSoonWidget: Widget {
    var body: some WidgetConfiguration {
        fixedWidget("PlannerDueSoon", .dueSoon, name: "Due soon", about: "Open tasks, the nearest due date first.", families: listFamilies)
    }
}

struct InboxWidget: Widget {
    var body: some WidgetConfiguration {
        fixedWidget("PlannerInbox", .inbox, name: "Inbox", about: "Tasks you haven't given a date.", families: listFamilies)
    }
}

/// A widget that always shows one list in one layout.
@MainActor private func fixedWidget(_ kind: String, _ list: GlanceList, _ layout: MediumLayout = .count, name: String, about: String, families: [WidgetFamily]) -> some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: FixedProvider(list: list, layout: layout)) { entry in
        FamilyReader { family in ListWidgetView(entry: entry, family: family) }
    }
    .configurationDisplayName(name)
    .description(about)
    .supportedFamilies(families)
}

/// Small and medium on both; the Lock Screen's wide one on the iPhone.
private var listFamilies: [WidgetFamily] {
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

/// What every widget shows now. In the gallery, the samples: its picture says what the widget is,
/// also on a day with nothing left.
private func entryNow(_ list: GlanceList, _ layout: MediumLayout, preview: Bool) -> ListEntry {
    ListEntry(date: .now, glance: preview ? .sample : GlanceStore.read().shown, list: list, layout: layout)
}

/// The app reloads widgets whenever its lists change; this also refreshes now and then so
/// "Up next" drops blocks that have ended.
private func timelineNow(_ list: GlanceList, _ layout: MediumLayout) -> Timeline<ListEntry> {
    let g = GlanceStore.read()
    GlanceStore.noteSeen(g)
    return Timeline(entries: [ListEntry(date: .now, glance: g.shown, list: list, layout: layout)], policy: .after(.now.addingTimeInterval(15 * 60)))
}

#if os(iOS)
/// ListWidget's settings on the iPhone.
struct ListConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Planner list"
    static var description = IntentDescription("Tasks from one of your lists. Tick one to mark it done; tap one to open it.")
    @Parameter(title: "List", default: .today) var list: GlanceList
    /// Only the medium size uses it.
    @Parameter(title: "Medium layout", default: .count) var layout: MediumLayout
}

struct ListProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ListEntry { entryNow(.today, .count, preview: true) }
    func snapshot(for configuration: ListConfig, in context: Context) async -> ListEntry {
        entryNow(configuration.list, configuration.layout, preview: context.isPreview)
    }
    func timeline(for configuration: ListConfig, in context: Context) async -> Timeline<ListEntry> {
        timelineNow(configuration.list, configuration.layout)
    }
}
#endif

struct FixedProvider: TimelineProvider {
    let list: GlanceList
    let layout: MediumLayout
    func placeholder(in context: Context) -> ListEntry { entryNow(list, layout, preview: true) }
    func getSnapshot(in context: Context, completion: @escaping (ListEntry) -> Void) {
        completion(entryNow(list, layout, preview: context.isPreview))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ListEntry>) -> Void) {
        completion(timelineNow(list, layout))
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
                CompactTime(s: s).font(W.mono(14, .semibold)).foregroundStyle(Color(hex: 0x3ECF8E))
                    .lineLimit(1)
                    .frame(width: 44, alignment: .trailing)
            } minimal: {
                TimerRing(s: s).frame(width: 22, height: 22)
            }
            .widgetURL(URL(string: "\(plannerScheme)://timer"))
        }
    }
}
#endif
