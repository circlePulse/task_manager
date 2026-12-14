// Siri, Spotlight and Shortcuts for Planner Native (App Intents). Your tasks are indexed in
// Spotlight (open one from there), and four actions work by voice or typed to Siri: add a task (the
// usual quick-add words), mark one done, start a pomodoro, and what's next. They run in the app,
// on the engine's store, and sync like anything else. Mac first; the iPhone app can share them.
import AppIntents
import CoreSpotlight

// MARK: - Tasks, for Siri and Spotlight

struct TaskEntity: AppEntity, IndexedEntity {
    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Task")
    static let defaultQuery = TaskQuery()
    let id: String
    let title: String
    let detail: String
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(title)", subtitle: detail.isEmpty ? nil : "\(detail)")
    }
    @MainActor init(_ t: PTask, store: Store) {
        id = t.id
        title = t.title
        let parent = store.task(t.parentId)
        detail = [parent.map { "↳ \($0.title)" }, store.meta(t)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

struct TaskQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [TaskEntity] {
        await MainActor.run { let s = Store.shared; return identifiers.compactMap { s.task($0) }.map { TaskEntity($0, store: s) } }
    }
    /// Open tasks with every word typed (accents and case ignored), best first.
    func entities(matching string: String) async throws -> [TaskEntity] {
        await MainActor.run {
            let s = Store.shared
            let words = foldText(string).split(separator: " ").map(String.init)
            let hits = s.tasks.filter { t in !t.done && words.allSatisfy { foldText(t.title).contains($0) } }
            return hits.prefix(20).map { TaskEntity($0, store: s) }
        }
    }
    /// Today's, for Siri to offer.
    func suggestedEntities() async throws -> [TaskEntity] {
        await MainActor.run {
            let s = Store.shared, g = s.groups(Date(), allSpaces: true)
            return (g.scheduled + g.today).prefix(12).map { TaskEntity($0, store: s) }
        }
    }
}

/// Opening a task from Spotlight (or Siri): Planner's window, on that task.
struct OpenPlannerTask: OpenIntent {
    static let title: LocalizedStringResource = "Open Task"
    @Parameter(title: "Task") var target: TaskEntity
    func perform() async throws -> some IntentResult {
        await MainActor.run { MainWindow.shared.show(task: target.id) }
        return .result()
    }
}

// MARK: - Actions

struct AddPlannerTask: AppIntent {
    static let title: LocalizedStringResource = "Add Task"
    static let description = IntentDescription("Adds a task with the usual quick-add words, like “read ch 3 due wed” or “gym every day 5pm”.")
    @Parameter(title: "Task", requestValueDialog: "What's the task?") var text: String
    static var parameterSummary: some ParameterSummary { Summary("Add \(\.$text) to Planner") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let said: String = await MainActor.run {
            let n = Store.shared.addBatch(text)
            Task { await SyncService.shared.sync() }
            guard let first = n.first else { return "There was nothing to add." }
            return n.tasks + n.parts == 1 ? "Added \(first)." : "Added \(n.tasks) tasks\(n.parts > 0 ? " and \(n.parts) parts" : "")."
        }
        return .result(dialog: "\(said)")
    }
}

struct CompletePlannerTask: AppIntent {
    static let title: LocalizedStringResource = "Mark Task Done"
    static let description = IntentDescription("Ticks a task off (a repeating task, for today).")
    @Parameter(title: "Task") var task: TaskEntity
    static var parameterSummary: some ParameterSummary { Summary("Mark \(\.$task) done") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let said: String = await MainActor.run {
            let s = Store.shared
            guard let t = s.task(task.id) else { return "That task is gone." }
            if s.isDone(t) { return "\(t.title) is already done." }
            s.toggle(t.id)
            Task { await SyncService.shared.sync() }
            return "Done: \(t.title)."
        }
        return .result(dialog: "\(said)")
    }
}

struct StartPlannerPomodoro: AppIntent {
    static let title: LocalizedStringResource = "Start a Pomodoro"
    static let description = IntentDescription("Starts a pomodoro on a task.")
    @Parameter(title: "Task") var task: TaskEntity
    static var parameterSummary: some ParameterSummary { Summary("Start a pomodoro on \(\.$task)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let said: String = await MainActor.run {
            let s = Store.shared
            guard let t = s.task(task.id) else { return "That task is gone." }
            s.start(taskId: t.id, mode: "pomodoro")
            Task { await SyncService.shared.sync() }
            return "Started a \(Int(s.pomodoroLength / 60))-minute pomodoro on \(t.title)."
        }
        return .result(dialog: "\(said)")
    }
}

struct PlannerWhatsNext: AppIntent {
    static let title: LocalizedStringResource = "What's Next"
    static let description = IntentDescription("Says what's next on today's calendar and how many are left today.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let said: String = await MainActor.run {
            let s = Store.shared, now = Date()
            let left = s.leftToday
            let count = left == 0 ? "You're all done for today." : "\(left) left today."
            if let n = nextUp(s, at: now) { return "Next: \(n.title) at \(fmtTime(n.start)). \(count)" }
            return "Nothing else on the calendar today. \(count)"
        }
        return .result(dialog: "\(said)")
    }
}

// MARK: - Siri phrases (also in Spotlight and Shortcuts)

struct PlannerShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddPlannerTask(), phrases: [
            "Add a task in \(.applicationName)", "Add to \(.applicationName)", "New \(.applicationName) task",
        ], shortTitle: "Add Task", systemImageName: "plus.circle")
        AppShortcut(intent: PlannerWhatsNext(), phrases: [
            "What's next in \(.applicationName)", "What's left in \(.applicationName)", "What's on my \(.applicationName)",
        ], shortTitle: "What's Next", systemImageName: "calendar")
        AppShortcut(intent: CompletePlannerTask(), phrases: [
            "Mark \(\.$task) done in \(.applicationName)", "Mark a task done in \(.applicationName)", "Tick off \(\.$task) in \(.applicationName)",
        ], shortTitle: "Mark Done", systemImageName: "checkmark.circle")
        AppShortcut(intent: StartPlannerPomodoro(), phrases: [
            "Start a pomodoro on \(\.$task) in \(.applicationName)", "Start a pomodoro in \(.applicationName)",
        ], shortTitle: "Start Pomodoro", systemImageName: "timer")
    }
}

// MARK: - Keeping Spotlight up to date

/// Open tasks in Spotlight's index; finished or deleted ones taken out. Run a few seconds after the
/// lists change (EngineApp.swift).
@MainActor enum SpotlightTasks {
    private static var indexed: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "spotlightTasks") ?? [])
    private static var pending: Task<Void, Never>?

    static func refreshSoon() {
        pending?.cancel()
        pending = Task { @MainActor in
            try? await Task.sleep(for: .seconds(5))
            guard !Task.isCancelled else { return }
            await refresh()
        }
    }

    static func refresh() async {
        let s = Store.shared
        guard SyncService.shared.userId != nil else { return }
        let open = s.tasks.filter { !$0.done }
        let entities = open.map { TaskEntity($0, store: s) }
        let now = Set(open.map(\.id))
        let gone = Array(indexed.subtracting(now))
        try? await CSSearchableIndex.default().indexAppEntities(entities)
        if !gone.isEmpty { try? await CSSearchableIndex.default().deleteAppEntities(identifiedBy: gone, ofType: TaskEntity.self) }
        indexed = now
        UserDefaults.standard.set(Array(now), forKey: "spotlightTasks")
    }
}
