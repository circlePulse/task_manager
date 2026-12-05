// The app's half of the widgets and Live Activity: it writes the lists the widgets show, applies
// boxes ticked on a widget, starts and updates the timer's Live Activity, and does what its buttons
// and the widgets' taps ask (see Shared/Intents.swift).
import ActivityKit
import Foundation
import WidgetKit

@MainActor enum AppActions {
    static func open(_ id: String) { let s = Store.shared; s.tab = 0; s.openTask = id }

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
    /// What the widgets show: Today (timed first, then the rest), Up next, Due soon and Inbox.
    var glance: Glance {
        let now = Date()
        let g = groups(now, allSpaces: true)
        func item(_ t: PTask) -> GlanceTask {
            let b = blocks(of: t.id).first { sameDay($0.start, now) && !$0.done }
            return GlanceTask(id: t.id, title: t.title, hex: space(t.spaceId)?.hex ?? 0xA3ACA8, start: b?.start, due: t.due, multiDay: t.isMultiDay)
        }
        let today = (g.scheduled + g.today).filter { !$0.doneOn(now) }
        var seen = Set<String>()
        let upNext = blocks(on: now).filter { !$0.done && $0.end > now }.sorted { $0.start < $1.start }
            .compactMap { task($0.taskId) }.filter { !$0.doneOn(now) && seen.insert($0.id).inserted }
        let dueSoon = tasks.filter { $0.parentId == nil && !$0.done && $0.due != nil }.sorted { $0.due! < $1.due! }
        let inbox = g.inbox.filter { !$0.done }
        var all: [String: GlanceTask] = [:]
        for t in today + upNext + dueSoon + inbox { all[t.id] = item(t) }
        return Glance(tasks: all.values.sorted { $0.id < $1.id },
                      lists: ["today": today.map(\.id), "upNext": upNext.map(\.id), "dueSoon": dueSoon.map(\.id), "inbox": inbox.map(\.id)],
                      made: startOfDay(now))
    }
}
