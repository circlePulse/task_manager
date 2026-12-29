// Parts: subtasks with no dates of their own. They follow their parent's days and live under it;
// a part can narrow that to some of a repeating parent's weekdays, or one day of a multi-day
// parent. The same rules as the laptop's (src/lib/group.ts; cases in spec/fixtures/parts.json).
import Foundation

extension PTask {
    /// A subtask with no do day or due date: planned with its parent.
    /// A subtask with no day of its own follows its parent's days; a due date alone doesn't give it
    /// a day (it shows as a marker). spec/RULES.md §4.
    var isPart: Bool { parentId != nil && doDate == nil }

    /// Is this part on `day`, given its parent is? It narrows the parent's days, never adds to them.
    /// A multi-day task's part set to a day that's past and still open carries forward into today
    /// (pass `today`).
    func partOn(_ day: Date, parent: PTask, today: Date? = nil) -> Bool {
        if !partWeekdays.isEmpty && !partWeekdays.contains(cal.component(.weekday, from: day) - 1) { return false }
        if let n = partDay, parent.isMultiDay, let s = parent.doDate {
            let d = addDays(startOfDay(s), n)
            if sameDay(d, day) { return true }
            if let today, sameDay(day, today), d < startOfDay(today), !done { return true }
            return false
        }
        return true
    }

    /// Its own days in words ("Fridays", "Tue"), or nil when it follows its parent.
    func partDaysLabel(parent: PTask?) -> String? {
        let names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
        if !partWeekdays.isEmpty { return partWeekdays.count == 1 ? "\(names[partWeekdays[0]])s" : partWeekdays.sorted().map { names[$0] }.joined(separator: ", ") }
        if let n = partDay, let s = parent?.doDate { return fmtWeekday(addDays(s, n)) }
        return nil
    }
}

extension Store {
    /// A parent's parts on `day` (open and done), in order.
    func parts(of parent: PTask, on day: Date = Date()) -> [PTask] {
        let today = startOfDay(Date())
        return tasks.filter { $0.parentId == parent.id && $0.isPart && $0.partOn(day, parent: parent, today: today) }.sorted { $0.order < $1.order }
    }

    /// How much of a task is still to place on `day`, in minutes: its own length; for a parent with
    /// parts and no length, its open parts not yet blocked that day, added up (0 when all are
    /// placed); nil with neither.
    /// Minutes for a new block of `t` on `day` (spec/RULES.md §13): what's left of it that day, in
    /// quarter hours (2h 06m is 2h 15m); nothing left, 15; no length at all, the default from Settings.
    func blockLength(_ t: PTask, on day: Date) -> Int {
        let len = lengthToPlace(t, on: day)
        if len == 0 { return 15 }
        return roundUpQuarter(len ?? defaultBlockMinutes)
    }

    func lengthToPlace(_ t: PTask, on when: Date = Date()) -> Int? {
        // A multi-day task's is for all its days: that day's share of what's left of it (Slots.swift).
        if let left = spanLeft(t) { return Slots.dayShare(left, openDays: spanOpenDays(t), day: startOfDay(when)) }
        if let e = t.estimate { return e }
        // The day, whatever the time given: a drop at 2:15 PM and its ghost on that day agree.
        let day = startOfDay(when)
        let ps = parts(of: t, on: day)
        if ps.isEmpty { return nil }
        // Placed already (a repeating task's part that day; anyone else's on any day still to come): not counted.
        let bm = Occur.blockMap(blocks), today = startOfDay(Date())
        let left = ps.filter { k in !isDone(k, on: day) && !Occur.isPlaced(k, parent: t, startOfDay(day), today: today, bm) }
        if left.isEmpty { return 0 }
        let sum = left.reduce(0) { $0 + ($1.estimate ?? 0) }
        return sum > 0 ? sum : nil
    }

    /// The block that places a part on `day`: a repeating parent's part, that day's; anyone else's
    /// (done once), its next open block from that day on (Occur isPlaced).
    func partBlock(_ k: PTask, parent: PTask, day: Date) -> Block? {
        let mine = blocks.filter { $0.taskId == k.id && !$0.done }.sorted { $0.start < $1.start }
        if k.isCyclic(parent: parent) { return mine.first { sameDay($0.start, day) } }
        return mine.first { $0.start >= startOfDay(day) }
    }

    /// A repeating task's next day still to do, from today (its `doDate` is only where the
    /// series starts: "next yesterday" otherwise).
    func nextDay(_ t: PTask) -> Date? {
        let today = startOfDay(Date())
        return Occur.nextOpenDay(t, from: today, today: today)
    }

    /// After a part is ticked on `day`: if it was the last of its parent's parts that day, the
    /// parent is done that day (a repeating one) or finished (anyone else's), at once, with Undo.
    func askAboutParent(of part: PTask, day: Date) {
        let day = startOfDay(day)
        guard let p = task(part.parentId), !isDone(p, on: day) else { return }
        // A repeating parent: that day's parts all ticked, done for the day? Anyone else's (parts
        // done once): all its parts ticked, finish it? (A multi-day task whose day's parts are done
        // is done for that day on its own.)
        if p.isRepeating && !Occur.occursOn(p, day, today: startOfDay(Date())) { return }
        let ps = p.isRepeating ? parts(of: p, on: day) : tasks.filter { $0.parentId == p.id && $0.isPart }
        guard !ps.isEmpty && ps.allSatisfy({ isDone($0, on: day) }) else { return }
        let when = sameDay(day, Date()) ? "today" : "that day"
        let n = ps.count == 1 ? "Its part" : p.isRepeating ? "\(when == "today" ? "Today" : "That day")'s \(ps.count) parts" : "All \(ps.count) parts"
        rollUp(p.isRepeating ? "\(p.title) done for \(when)" : "Finished \(p.title)", "\(n) ticked") { toggle(p.id, on: day, asked: true) }
    }
}

/// Lengths the app works out round up to the next quarter hour, never under 15 (spec/RULES.md §13).
func roundUpQuarter(_ m: Int) -> Int { max(15, Int((Double(m) / 15).rounded(.up)) * 15) }
