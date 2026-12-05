// What the widgets' and Live Activity's buttons do.
// Ticking a box runs in the widget and leaves a note for the app (see Glance.swift). Opening a task
// and the timer's Pause and Done run in the app itself, through `AppActions`, which the app
// defines (Planner/AppActions.swift); the widget extension only needs its name to compile.
import AppIntents
import Foundation

struct ToggleTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Mark done"
    @Parameter(title: "Task") var id: String
    init() {}
    init(id: String) { self.id = id }
    func perform() async throws -> some IntentResult {
        GlanceStore.tick(id)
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

struct PauseTimerIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Pause or resume"
    init() {}
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.pauseOrResume()
        return .result()
    }
}

struct FinishTimerIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Done"
    init() {}
    @MainActor func perform() async throws -> some IntentResult {
        AppActions.finish()
        return .result()
    }
}

#if WIDGET_EXTENSION
/// In the widget extension these never run (the system runs them in the app).
enum AppActions {
    static func open(_ id: String) {}
    static func pauseOrResume() {}
    static func finish() {}
}
#endif

/// The widgets' "which list" setting.
enum GlanceList: String, AppEnum {
    case today, upNext, dueSoon, inbox
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "List"
    static var caseDisplayRepresentations: [GlanceList: DisplayRepresentation] = [
        .today: DisplayRepresentation(title: "Today", subtitle: "In Today, no time yet"),
        .upNext: DisplayRepresentation(title: "Up next", subtitle: "Scheduled, by time"),
        .dueSoon: DisplayRepresentation(title: "Due soon", subtitle: "Open tasks by due date"),
        .inbox: DisplayRepresentation(title: "Inbox", subtitle: "No dates yet"),
    ]
    var kind: GlanceListKind { GlanceListKind(rawValue: rawValue)! }
    var name: String { switch self { case .today: "Today"; case .upNext: "Up next"; case .dueSoon: "Due soon"; case .inbox: "Inbox" } }
}
