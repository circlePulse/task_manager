// The app's half of the widgets and Live Activity: it writes the lists the widgets show, applies
// boxes ticked on a widget, starts and updates the timer's Live Activity, and does what its buttons
// and the widgets' taps ask (see Shared/Intents.swift).
import ActivityKit
import Foundation
import WidgetKit
import UserNotifications

@MainActor enum AppActions {
    static func open(_ id: String) { let s = Store.shared; s.tab = 0; s.openTask = id }

    /// Start on the medium widget: a pomodoro on that task.
    static func start(_ id: String) {
        let s = Store.shared
        guard s.task(id) != nil else { return }
        s.start(id)
        syncActivity(s)
        Task { await SyncService.shared.sync() }
    }

    static func pauseOrResume() {
        let s = Store.shared
        if s.timerPhase == .running { s.pause() } else if s.timerPhase == .paused { s.resume() }
        syncActivity(s)
        Task { await SyncService.shared.sync() }
    }

    /// Done on the Live Activity: as Done on the Timer page, it ends the session and marks the task.
    static func finish() {
        let s = Store.shared
        if let id = s.timerTask { s.toggle(id) }
        s.stop()
        s.reconcile()
        syncActivity(s)
        Task { await SyncService.shared.sync() }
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

    /// Start, update or end the timer's Live Activity to match the app's timer.
    static func syncActivity(_ s: Store) {
        let current = Activity<TimerAttributes>.activities
        // A pomodoro counts down to its end; a plain timer counts up from its start.
        guard s.timerPhase != .idle else {
            for a in current { Task { await a.end(nil, dismissalPolicy: .immediate) } }
            return
        }
        // Keyed by what the time counts toward: a task, a class, a space, or nothing.
        let id = s.timerTask ?? s.timerCourse.map { "c:\($0)" } ?? s.timerSpace.map { "s:\($0)" } ?? "free"
        let t = s.task(s.timerTask)
        let nextBlock = s.blocks(on: Date()).filter { !$0.done && $0.start > Date() && $0.taskId != s.timerTask }.min { $0.start < $1.start }
        let up = s.timerMode == "stopwatch"
        let state = TimerAttributes.ContentState(
            ends: s.timerEnds, paused: s.timerPhase == .paused, left: up ? s.elapsed() : s.timerLeft, length: s.phaseLength,
            next: nextBlock.flatMap { b in s.task(b.taskId).map { "\(b.start.formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute())) \($0.title)" } },
            countsUp: up, started: s.timerStarted)
        let content = ActivityContent(state: state, staleDate: state.paused || up ? nil : state.ends)
        if let a = current.first(where: { $0.attributes.taskId == id }) {
            Task { await a.update(content) }
            return
        }
        for a in current { Task { await a.end(nil, dismissalPolicy: .immediate) } }
        let attrs: TimerAttributes
        if let t {
            attrs = TimerAttributes(taskId: id, title: t.title, label: s.course(t.courseId)?.name ?? s.space(t.spaceId)?.name ?? "", hex: s.space(t.spaceId)?.hex ?? 0xA3ACA8)
        } else {
            let c = s.course(s.timerCourse), sp = s.space(c?.spaceId ?? s.timerSpace)
            attrs = TimerAttributes(taskId: id, title: c?.name ?? sp?.name ?? "Free timer", label: c != nil ? sp?.name ?? "" : sp != nil ? "" : "Not tracked", hex: sp?.hex ?? 0xA3ACA8)
        }
        _ = try? Activity.request(attributes: attrs, content: content)
    }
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
        return (g.scheduled + g.today).filter { !$0.doneOn(day) }.map { t in
            let b = block(t.id)
            let sp = space(t.spaceId ?? task(t.parentId)?.spaceId)
            return GlanceTask(id: t.id, title: t.title, hex: sp?.hex ?? 0xA3ACA8, start: b?.start, due: t.due, multiDay: t.isMultiDay,
                              parent: t.isPart ? task(t.parentId)?.title : nil, end: b?.end, repeats: t.repeats != nil, label: nil)
        }
        .sorted { ($0.start ?? .distantFuture) < ($1.start ?? .distantFuture) }
    }

    var todayCount: (left: Int, done: Int) {
        let now = Date()
        let g = groups(now, allSpaces: true)
        let hasBlock = { (id: String) in self.blocks(of: id).contains { sameDay($0.start, now) && !$0.done } }
        var left = 0, done = 0
        for t in g.today + g.scheduled where !t.isPart {
            if t.doneOn(now) || t.tickedOn(now) { done += 1; continue }
            let ps = parts(of: t, on: now)
            let open = ps.filter { !$0.done }
            let blocked = open.filter { hasBlock($0.id) }.count
            done += ps.filter { $0.done && ($0.completedAt.map { sameDay($0, now) } ?? false) }.count
            // Its scheduled parts, one each; the task itself only if it's in Scheduled or none of
            // its open parts is scheduled (no parts left, or parts not planned yet).
            left += blocked + (hasBlock(t.id) || blocked == 0 ? 1 : 0)
        }
        return (left, done)
    }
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
        let today = g.today.filter { !$0.doneOn(now) && !$0.tickedOn(now) }
        // Parts blocked today whose parent is in today's lists (the laptop's Scheduled has them too).
        let parents = Set((g.today + g.scheduled).map(\.id))
        let parts = tasks.filter { $0.parentId != nil && $0.doDate == nil && $0.due == nil && !$0.done && parents.contains($0.parentId!) && next($0) != nil }
        // Scheduled already holds today's scheduled parts: keep each task once.
        var seenIds = Set<String>()
        let upNext = (g.scheduled.filter { !$0.doneOn(now) } + parts).filter { seenIds.insert($0.id).inserted }.sorted { (next($0) ?? .distantFuture) < (next($1) ?? .distantFuture) }
        // What fills Up next's empty rows, after the timed ones: Today's tasks, shown without a
        // time. Each widget uses as many as it has room for (Glance.upNext(room:)). As "N left
        // today" counts them (todayCount): a task with any part scheduled today is left out, since
        // those parts are already here; one whose parts aren't scheduled at all shows once.
        var upNextFill: [PTask] = []
        let shown = Set(upNext.map(\.id))
        for t in today where !shown.contains(t.id) {
            let open = self.parts(of: t, on: now).filter { !$0.done }
            if !open.contains(where: { next($0) != nil }) { upNextFill.append(t) }
        }
        let dueSoon = tasks.filter { $0.parentId == nil && !$0.done && $0.due != nil }.sorted { $0.due! < $1.due! }
        let inbox = g.inbox.filter { !$0.done }
        let dayBlocks = blocks(on: now).filter { task($0.taskId) != nil }.sorted { $0.start < $1.start }
        func blockHex(_ b: Block) -> UInt32 { let t = task(b.taskId); return space(t?.spaceId ?? task(t?.parentId)?.spaceId)?.hex ?? 0xA3ACA8 }
        var all: [String: GlanceTask] = [:]
        for t in today + upNext + upNextFill + dueSoon + inbox { all[t.id] = item(t) }
        return Glance(tasks: all.values.sorted { $0.id < $1.id },
                      lists: ["today": today.map(\.id), "upNext": upNext.map(\.id), "upNextFill": upNextFill.map(\.id), "dueSoon": dueSoon.map(\.id), "inbox": inbox.map(\.id)],
                      made: startOfDay(now), left: leftToday,
                      blocks: dayBlocks.map { GlanceBlock(start: $0.start, end: $0.end, hex: blockHex($0), done: $0.done) },
                      planned: dayBlocks.filter { !$0.done && $0.end > now }.reduce(0) { $0 + Int($1.end.timeIntervalSince(max($1.start, now)) / 60) },
                      done: todayCount.done, tomorrow: tomorrowGlance(now))
    }
}
