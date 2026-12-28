// Finding things from the add-or-find bar: tasks (finished ones too), classes and events, and where a
// tap on a class or an event goes. Matching as the laptop's search (src/lib/search.ts): every typed
// word in the title, class, space or notes, ignoring case, accents and punctuation, so "read ch 3"
// finds "Read ch. 3" and "tahara" finds "Ṭahārah".
import SwiftUI

struct Found { var open: [PTask] = []; var finished: [PTask] = []; var classes: [Course] = []; var events: [CalEvent] = [] }

private func words(_ s: String) -> String {
    String(s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).map { $0.isLetter || $0.isNumber ? $0 : " " })
}

/// Tasks' text made ready for matching, kept while it's the same: finished tasks pile up, and this
/// runs at every letter typed.
@MainActor private var folded: [String: (title: String, rest: String, titleWords: String, restWords: String)] = [:]

extension Store {
    func find(_ term: String, limit: Int = 8) -> Found {
        let needles = words(term).split(separator: " ")
        guard !needles.isEmpty else { return Found() }
        let has = { (hay: String) in needles.allSatisfy { hay.contains($0) } }
        // A match in the title comes before one that needs its class, space or notes.
        var hits: [(task: PTask, title: Bool)] = []
        for t in tasks {
            let rest = [course(t.courseId)?.name, space(t.spaceId)?.name, t.notes].compactMap { $0 }.joined(separator: "\n")
            if folded[t.id].map({ $0.title != t.title || $0.rest != rest }) ?? true { folded[t.id] = (t.title, rest, words(t.title), words(rest)) }
            let f = folded[t.id]!
            if has(f.titleWords) { hits.append((t, true)) } else if has(f.titleWords + " " + f.restWords) { hits.append((t, false)) }
        }
        let best = { (xs: [(task: PTask, title: Bool)]) in Array((xs.filter(\.title) + xs.filter { !$0.title }).map(\.task).prefix(limit)) }
        var out = Found()
        out.open = best(hits.filter { !$0.task.done })
        out.finished = best(hits.filter(\.task.done).sorted { ($0.task.completedAt ?? .distantPast) > ($1.task.completedAt ?? .distantPast) })
        out.classes = Array(activeCourses.filter { has(words("\($0.name) \($0.alias) \(space($0.spaceId)?.name ?? "")")) }.prefix(limit))
        // What repeats, then what's coming up, then what's past, nearest first.
        let today = startOfDay(Date())
        let far = { (e: CalEvent) -> (Int, TimeInterval) in e.rrule != nil ? (0, 0) : e.start >= today ? (1, e.start.timeIntervalSince(today)) : (2, today.timeIntervalSince(e.start)) }
        out.events = Array(events.filter { !$0.isClass && has(words("\($0.title) \($0.location ?? "")")) }.sorted { far($0) < far($1) }.prefix(limit))
        return out
    }

    /// A finished task's line: its class or space, and when it was done.
    func finishedMeta(_ t: PTask) -> String {
        [course(t.courseId)?.name ?? space(t.spaceId)?.name, t.completedAt.map { "done \(doLabel($0).lowercased())" } ?? "done"].compactMap { $0 }.joined(separator: " · ")
    }

    /// The occurrence to show for an event: under way or next, else the last one it had.
    func nearestOccurrence(of e: CalEvent, now: Date = Date()) -> CalEvent? {
        let on = { (d: Date) in [self.occurrence(of: e, on: d)].compactMap { $0 } + self.movedOccurrences(of: e, on: d) }
        if e.rrule == nil { return on(e.start).first ?? e.moved.values.first.flatMap { on($0.start).first } }
        let today = startOfDay(now)
        // A class that hasn't started yet, or a yearly gap: up to two years ahead.
        for i in 0..<731 { if let o = on(addDays(today, i)).filter({ $0.end > now }).min(by: { $0.start < $1.start }) { return o } }
        let first = min(startOfDay(e.start), today)
        for i in 0...min(1100, daysBetween(first, today)) { if let o = on(addDays(today, -i)).max(by: { $0.start < $1.start }) { return o } }
        return nil
    }

    /// An event found by search: its next date on the calendar, with its sheet open.
    func showEvent(_ e: CalEvent) {
        guard let o = nearestOccurrence(of: e) else { say("\(e.title) isn't on the calendar"); return }
        showOnCalendar(o)
    }
    /// A class found by search: its next meeting (or its last). Classes have no page of their own here.
    func showClass(_ c: Course) {
        let now = Date(), all = events.filter { $0.courseId == c.id && $0.isClass }.compactMap { nearestOccurrence(of: $0, now: now) }
        let next = all.filter { $0.end > now }.min { $0.start < $1.start } ?? all.max { $0.start < $1.start }
        guard let next else { say("\(c.name) has no meetings on the calendar"); return }
        showOnCalendar(next)
    }
    private func showOnCalendar(_ o: CalEvent) {
        tab = 0; weekView = false; day = startOfDay(o.start)
        if detent == .large { detent = .medium }
        openEvent = o
    }
}
