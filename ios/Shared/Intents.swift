// What the widgets' and Live Activity's buttons do.
// Ticking a box runs in the widget and leaves a note for the app (see Glance.swift). Opening a task
// and the timer's Pause and Done run in the app itself, through `AppActions`, which the app
// defines (Planner/AppActions.swift); the widget extension only needs its name to compile.
import AppIntents
import Foundation
import WidgetKit

/// The timer's buttons run in the app: on the iPhone as Live Activity intents; on the Mac (no Live
/// Activities) the widget leaves a note in the app group and pings the app (GlanceStore.queue).
#if os(iOS)
typealias RunInAppIntent = LiveActivityIntent
#else
typealias RunInAppIntent = AppIntent
#endif

struct ToggleTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Mark done"
    @Parameter(title: "Task") var id: String
    init() {}
    init(id: String) { self.id = id }
    func perform() async throws -> some IntentResult {
        GlanceStore.tick(id)
        GlanceStore.ping()
        // A tick refreshes only the widget it was made on: refresh the others too.
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct OpenTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Open task"
    static var openAppWhenRun = true
    @Parameter(title: "Task") var id: String
    init() {}
    init(id: String) { self.id = id }
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.open(id)
        return .result()
    }
}

/// The medium widget's Start: a pomodoro on the next task, run in the app without opening it.
/// Start: an open-ended timer on a task.
struct StartTimerIntent: RunInAppIntent {
    static var title: LocalizedStringResource = "Start a timer"
    @Parameter(title: "Task") var id: String
    init() {}
    init(id: String) { self.id = id }
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.start(id, mode: "stopwatch")
        return .result()
    }
}

/// The round button beside Start: a pomodoro on a task.
struct StartPomodoroIntent: RunInAppIntent {
    static var title: LocalizedStringResource = "Start a pomodoro"
    @Parameter(title: "Task") var id: String
    init() {}
    init(id: String) { self.id = id }
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.start(id, mode: "pomodoro")
        return .result()
    }
}

struct PauseTimerIntent: RunInAppIntent {
    static var title: LocalizedStringResource = "Pause or resume"
    init() {}
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.pauseOrResume()
        return .result()
    }
}

struct FinishTimerIntent: RunInAppIntent {
    static var title: LocalizedStringResource = "Done"
    init() {}
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.finish()
        return .result()
    }
}

#if WIDGET_EXTENSION
/// In the iPhone's widget extension these never run (the system runs them in the app). On the Mac
/// they run here, in the widget, so they leave the app a note.
enum AppActions {
    static func open(_ id: String) {}
    static func start(_ id: String, mode: String = "stopwatch") { GlanceStore.queue(["start", id, mode]) }
    static func pauseOrResume() { GlanceStore.queue(["pause"]) }
    static func finish() { GlanceStore.queue(["finish"]) }
}
#endif

/// The first widget's settings (ListWidget). Here, not beside the widget: macOS looks a widget's
/// settings up in the app as well as in the extension, and when the app doesn't have them it drops
/// what you choose, so the widget always shows the defaults (Today).
struct ListConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Planner list"
    static var description = IntentDescription("Tasks from one of your lists. Tick one to mark it done; tap one to open it.")
    @Parameter(title: "List", default: .today) var list: GlanceList
    /// Only the medium size uses it.
    @Parameter(title: "Medium layout", default: .count) var layout: MediumLayout
}

/// The widgets' "which list" setting.
enum GlanceList: String, AppEnum {
    case today, upNext, dueSoon, inbox
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "List"
    static var caseDisplayRepresentations: [GlanceList: DisplayRepresentation] = [
        .today: DisplayRepresentation(title: "Today", subtitle: "Today's tasks without a time"),
        .upNext: DisplayRepresentation(title: "Up next", subtitle: "Today's calendar, then the rest"),
        .dueSoon: DisplayRepresentation(title: "Due soon", subtitle: "Open tasks by due date"),
        .inbox: DisplayRepresentation(title: "Inbox", subtitle: "Tasks without a date"),
    ]
    var kind: GlanceListKind { GlanceListKind(rawValue: rawValue)! }
    var name: String { switch self { case .today: "Today"; case .upNext: "Up next"; case .dueSoon: "Due soon"; case .inbox: "Inbox" } }
}

/// The medium widget's layout.
enum MediumLayout: String, AppEnum {
    case count, twoLists, nextBig, dayStrip
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Medium layout"
    static var caseDisplayRepresentations: [MediumLayout: DisplayRepresentation] = [
        .count: DisplayRepresentation(title: "Count and list", subtitle: "How many are left, and four tasks"),
        .twoLists: DisplayRepresentation(title: "Up next and Today", subtitle: "Both lists side by side"),
        .nextBig: DisplayRepresentation(title: "Next task", subtitle: "The next block large, with Start"),
        .dayStrip: DisplayRepresentation(title: "Day strip", subtitle: "Today's blocks on a bar, then the next two"),
    ]
}
