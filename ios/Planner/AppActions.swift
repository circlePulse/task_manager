// The app's half of the widgets and Live Activity: it writes the lists the widgets show, applies
// boxes ticked on a widget, starts and updates the timer's Live Activity, and does what its buttons
// and the widgets' taps ask (see Shared/Intents.swift).
#if os(iOS)
import ActivityKit
#endif
import Foundation
import WidgetKit
import UserNotifications

@MainActor enum AppActions {
    static func open(_ id: String) {
        #if os(macOS)
        NotificationCenter.default.post(name: .plannerOpenTask, object: id)
        #else
        let s = Store.shared; s.tab = 0; s.openTask = id
        #endif
    }

    /// Start on the medium widget: an open-ended timer on that task; its round button, a pomodoro.
    /// Either one switches over from a timer running on another task.
    /// These three answer with the Live Activity's change on its way: a button's intent waits for it
    /// (Shared/Intents.swift), since iOS may put the app back to sleep as soon as the intent ends.
    @discardableResult static func start(_ id: String, mode: String = "stopwatch") -> Task<Void, Never>? {
        let s = Store.shared
        guard s.task(id) != nil else { return nil }
        s.start(taskId: id, mode: mode)
        return timerChanged(s)
    }

    @discardableResult static func pauseOrResume() -> Task<Void, Never>? {
        let s = Store.shared
        if s.timerPhase == .running { s.pause() } else if s.timerPhase == .paused { s.resume() }
        return timerChanged(s)
    }

    /// Done on the Live Activity: as Done on the Timer page, it ends the session and marks the task.
    @discardableResult static func finish() -> Task<Void, Never>? {
        let s = Store.shared
        if let id = s.timerTask { s.timerDone(id) }
        s.stop()
        let shown = timerChanged(s)
        s.reconcile()
        return shown
    }

    /// The Live Activity and the phone's reminders follow the timer, also when a widget or the Live
    /// Activity changed it with the app closed (its views, which do this too, may not be there).
    /// The Live Activity goes first: it's what was tapped.
    private static func timerChanged(_ s: Store) -> Task<Void, Never>? {
        let shown = syncActivity(s)
        #if os(iOS)
        // The medium widget shows the timer too, and is drawn again as soon as its button's intent ends.
        writeGlance(s.glance)
        Notifier.reschedule(s)
        #endif
        Task { await SyncService.shared.sync() }
        return shown
    }

    /// Boxes ticked on a widget since the app last looked.
    static func applyWidgetTicks(_ s: Store) {
        for id in GlanceStore.takePending() where s.task(id) != nil { s.toggle(id) }
        s.reconcile()
    }

    static func writeGlance(_ g: Glance) {
        GlanceStore.write(g)
        WidgetCenter.shared.reloadAllTimelines()
        setIconBadge(g.left ?? 0)
    }

    /// The number on the app's Home Screen icon: how many are left today. iOS shows it only once
    /// it's allowed, so the app asks (for the badge alone) the first time there's a count.
    private static var shownBadge: Int?
    static func setIconBadge(_ count: Int) {
        #if os(macOS)
        // The Mac's Dock number is the window's (MainWindow.swift).
        return
        #endif
        // Off in More → Notifications: no number.
        let n = NotifyPrefs.load().badge ? count : 0
        guard n != shownBadge else { return }
        shownBadge = n
        #if DEBUG
        // Simulator screenshots of sample data: no permission prompt over them.
        if UserDefaults.standard.bool(forKey: "shotSample") { return }
        #endif
        let center = UNUserNotificationCenter.current()
        Task {
            let settings = await center.notificationSettings()
            if settings.authorizationStatus == .notDetermined, n > 0 {
                _ = try? await center.requestAuthorization(options: [.badge])
            }
            try? await center.setBadgeCount(n)
        }
    }

    #if os(iOS)
    /// What the Live Activity was last told, and the change on its way to it. Several things notice
    /// one tap (the button, then the app's views): only what's new is sent, or each would start its
    /// animation over. They go one after another, off the main thread, so nothing there holds them up.
    private static var told: (activity: String, state: TimerAttributes.ContentState)?
    private static var sending: Task<Void, Never>?
    private static func send(_ change: @escaping @Sendable () async -> Void) {
        let before = sending
        sending = Task.detached(priority: .userInitiated) { await before?.value; await change() }
    }

    /// Start, update or end the timer's Live Activity to match the app's timer. Answers with the
    /// change on its way, to wait for.
    @discardableResult static func syncActivity(_ s: Store) -> Task<Void, Never>? {
        let current = Activity<TimerAttributes>.activities
        // A pomodoro counts down to its end; a plain timer counts up from its start.
        guard s.timerPhase != .idle else {
            told = nil
            for a in current { send { await a.end(nil, dismissalPolicy: .immediate) } }
            return sending
        }
        // Keyed by what the time counts toward: a task, a class, a space, or nothing.
        let id = s.timerTask ?? s.timerCourse.map { "c:\($0)" } ?? s.timerSpace.map { "s:\($0)" } ?? "free"
        let t = s.task(s.timerTask)
        let nextBlock = s.blocks(on: Date()).filter { !$0.done && $0.start > Date() && $0.taskId != s.timerTask }.min { $0.start < $1.start }
        let up = s.timerMode == "stopwatch", paused = s.timerPhase == .paused
        // Only what this kind of timer shows now: the rest moves by itself, and would look like news.
        let state = TimerAttributes.ContentState(
            ends: up || paused ? .distantPast : s.timerEnds, paused: paused, left: !paused ? 0 : up ? s.elapsed() : s.timerLeft, length: s.phaseLength,
            next: nextBlock.flatMap { b in s.task(b.taskId).map { "\(b.start.formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute())) \($0.title)" } },
            countsUp: up, started: up && !paused ? s.timerStarted : .distantPast, phase: s.timerPhaseName)
        // The collapsed island switches between hours:minutes and minutes:seconds at 10 minutes
        // (CompactTime): iOS draws it again at the stale date, so that's set to the switch.
        let left = s.timerEnds.timeIntervalSinceNow
        let stale: Date? = state.paused ? nil
            : up ? (s.elapsed() < 600 ? s.timerStarted.addingTimeInterval(600) : nil)
            : left > 600 ? s.timerEnds.addingTimeInterval(-599) : state.ends
        let content = ActivityContent(state: state, staleDate: stale)
        if let a = current.first(where: { $0.attributes.taskId == id }) {
            if let told, told.activity == a.id, told.state == state { return sending }
            told = (a.id, state)
            send { await a.update(content) }
            return sending
        }
        for a in current { send { await a.end(nil, dismissalPolicy: .immediate) } }
        let attrs: TimerAttributes
        if let t {
            // A subtask: its class or space from its parent if it has none, and the parent named.
            let p = s.task(t.parentId), sp = s.space(t.spaceId ?? p?.spaceId)
            attrs = TimerAttributes(taskId: id, title: t.title, label: s.course(t.courseId ?? p?.courseId)?.name ?? sp?.name ?? "", hex: sp?.hex ?? 0xA3ACA8, parent: p?.title)
        } else {
            let c = s.course(s.timerCourse), sp = s.space(c?.spaceId ?? s.timerSpace)
            attrs = TimerAttributes(taskId: id, title: c?.name ?? sp?.name ?? "Free timer", label: c != nil ? sp?.name ?? "" : sp != nil ? "" : "Not tracked", hex: sp?.hex ?? 0xA3ACA8)
        }
        told = (try? Activity.request(attributes: attrs, content: content)).map { ($0.id, state) }
        return sending
    }
    #else
    /// The Mac has no Live Activities: the menu bar shows the timer instead.
    @discardableResult static func syncActivity(_ s: Store) -> Task<Void, Never>? { nil }
    #endif
}

extension Store {
    /// "N left today" (the app, its icon's badge, the widgets), as the laptop counts it
    /// (src/lib/group.ts leftToday). Everything in Scheduled counts once: a task with a time block
    /// today, and each part with one. A task in Today counts once too, unless any of its open parts
    /// is scheduled today: then only those parts count (in Scheduled). A task with parts but none
    /// scheduled counts once however many there are. `done` is counted alike, for the ring.
    /// Tomorrow's tasks, timed ones first by their block, for the widgets' "all done" state.
    func tomorrowGlance(_ now: Date) -> [GlanceTask] {
        let day = addDays(startOfDay(now), 1)
        let g = groups(day, allSpaces: true)
        let block = { (id: String) in self.blocks(of: id).filter { sameDay($0.start, day) && !$0.done }.min { $0.start < $1.start } }
        return (g.scheduled + g.today).map { t in
            let b = block(t.id)
            let sp = space(t.spaceId ?? task(t.parentId)?.spaceId)
            return GlanceTask(id: t.id, title: t.title, hex: sp?.hex ?? 0xA3ACA8, start: b?.start, due: t.due, multiDay: t.isMultiDay,
                              parent: t.isPart ? task(t.parentId)?.title : nil, end: b?.end, repeats: t.repeats != nil, label: nil)
        }
        .sorted { ($0.start ?? .distantFuture) < ($1.start ?? .distantFuture) }
    }

    var todayCount: (left: Int, done: Int) { count() }
    var leftToday: Int { todayCount.left }

    /// What the widgets show: Today (in Today, no time yet), Up next (Scheduled: today's blocked
    /// tasks and parts, by the time of their next block still to do), Due soon and Inbox.
    var glance: Glance {
        let now = Date()
        let g = groups(now, allSpaces: true)
        func next(_ t: PTask) -> Date? { blocks(of: t.id).first { sameDay($0.start, now) && !$0.done }?.start }
        func item(_ t: PTask) -> GlanceTask {
            let isPart = t.parentId != nil && t.doDate == nil && t.due == nil
            let b = blocks(of: t.id).first { sameDay($0.start, now) && !$0.done }
            let sp = space(t.spaceId ?? task(t.parentId)?.spaceId)
            return GlanceTask(id: t.id, title: t.title, hex: sp?.hex ?? 0xA3ACA8, start: b?.start, due: t.due,
                              multiDay: t.isMultiDay, parent: isPart ? task(t.parentId)?.title : nil,
                              end: b?.end, repeats: t.repeats != nil, label: course(t.courseId ?? task(t.parentId)?.courseId)?.name ?? sp?.name)
        }
        // Today: still to do, no time. Up next: on the calendar today (parts with a block too), by time.
        let today = g.today
        let upNext = g.scheduled
        // What fills Up next's empty rows, after the timed ones: Today's tasks, shown without a
        // time. Each widget uses as many as it has room for (Glance.upNext(room:)). As "N left
        // today" counts them (todayCount): a task with any part scheduled today is left out, since
        // those parts are already here; one whose parts aren't scheduled at all shows once.
        var upNextFill: [PTask] = []
        let shown = Set(upNext.map(\.id))
        for t in today where !shown.contains(t.id) {
            let open = self.parts(of: t, on: now).filter { !isDone($0, on: now) }
            if !open.contains(where: { next($0) != nil }) { upNextFill.append(t) }
        }
        let dueSoon = tasks.filter { $0.parentId == nil && !$0.done && $0.due != nil }.sorted { $0.due! < $1.due! }
        let inbox = g.inbox.filter { !$0.done }
        let dayBlocks = blocks(on: now).filter { task($0.taskId) != nil }.sorted { $0.start < $1.start }
        func blockHex(_ b: Block) -> UInt32 { let t = task(b.taskId); return space(t?.spaceId ?? task(t?.parentId)?.spaceId)?.hex ?? 0xA3ACA8 }
        var all: [String: GlanceTask] = [:]
        for t in today + upNext + upNextFill + dueSoon + inbox { all[t.id] = item(t) }
        // The task a timer is running on, so the medium widget can show it large.
        if let id = timerTask, timerPhase != .idle, let t = task(id) { all[id] = item(t) }
        return Glance(tasks: all.values.sorted { $0.id < $1.id },
                      lists: ["today": today.map(\.id), "upNext": upNext.map(\.id), "upNextFill": upNextFill.map(\.id), "dueSoon": dueSoon.map(\.id), "inbox": inbox.map(\.id)],
                      made: startOfDay(now), left: leftToday,
                      blocks: dayBlocks.map { GlanceBlock(start: $0.start, end: $0.end, hex: blockHex($0), done: $0.done) },
                      planned: dayBlocks.filter { !$0.done && $0.end > now }.reduce(0) { $0 + Int($1.end.timeIntervalSince(max($1.start, now)) / 60) },
                      done: todayCount.done, tomorrow: tomorrowGlance(now), timer: glanceTimer)
    }

    /// The timer on a task, for the medium widget (nil with none, or one on a class or space).
    private var glanceTimer: GlanceTimer? {
        guard timerPhase != .idle, let id = timerTask else { return nil }
        let up = timerMode == "stopwatch"
        return GlanceTimer(taskId: id, countsUp: up, ends: timerEnds, started: timerStarted, paused: timerPhase == .paused,
                           left: up ? timerElapsed : timerLeft, minutes: Int(phaseLength / 60), onBreak: timerPhaseName != "work")
    }
}

extension Notification.Name {
    /// The Mac: open a task in the window (a widget's or a shortcut's Open).
    static let plannerOpenTask = Notification.Name("plannerOpenTask")
}
