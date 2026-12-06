// Parts: subtasks with no dates of their own. They follow their parent's days and live under it;
// a part can narrow that to some of a repeating parent's weekdays, or one day of a multi-day
// parent. The same rules as the laptop's (src/lib/group.ts; cases in spec/fixtures/parts.json).
import Foundation

extension PTask {
    /// A subtask with no do day or due date: planned with its parent.
    var isPart: Bool { parentId != nil && doDate == nil && due == nil }

    /// Is this part on `day`, given its parent is? It narrows the parent's days, never adds to them.
    func partOn(_ day: Date, parent: PTask) -> Bool {
        if !partWeekdays.isEmpty && !partWeekdays.contains(cal.component(.weekday, from: day) - 1) { return false }
        if let n = partDay, parent.isMultiDay, let s = parent.doDate { return sameDay(addDays(s, n), day) }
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
        tasks.filter { $0.parentId == parent.id && $0.isPart && $0.partOn(day, parent: parent) }.sorted { $0.order < $1.order }
    }

    /// Parts with a block still to do today whose parent is in today's lists.
    func scheduledParts(parents: Set<String>, on day: Date) -> [PTask] {
        tasks.filter { k in
            guard k.isPart, !k.done, let pid = k.parentId, parents.contains(pid), let p = task(pid), k.partOn(day, parent: p) else { return false }
            return blocks(of: k.id).contains { sameDay($0.start, day) && !$0.done }
        }
    }

    /// How much of a task is still to place on `day`, in minutes: its own length; for a parent with
    /// parts and no length, its open parts not yet blocked that day, added up (0 when all are
    /// placed); nil with neither.
    func lengthToPlace(_ t: PTask, on day: Date = Date()) -> Int? {
        if let e = t.estimate { return e }
        let ps = parts(of: t, on: day)
        if ps.isEmpty { return nil }
        let left = ps.filter { k in !k.done && !blocks(of: k.id).contains { sameDay($0.start, day) } }
        if left.isEmpty { return 0 }
        let sum = left.reduce(0) { $0 + ($1.estimate ?? 0) }
        return sum > 0 ? sum : nil
    }

    /// After a part is ticked: if it was the last of its parent's parts today, ask about the parent.
    func askAboutParent(of part: PTask) {
        guard let p = task(part.parentId), !p.doneOn(Date()), let d = p.doDate, startOfDay(d) <= startOfDay(Date()) else { return }
        let ps = parts(of: p)
        if !ps.isEmpty && ps.allSatisfy(\.done) { pendingParent = p.id }
    }
}

extension PTask {
    /// A part with days of its own: its next day after today, if any (src/lib/group.ts partNextDay).
    /// Under a repeating parent, the parent's next time on one of the part's weekdays; under a
    /// multi-day parent, its day of the span. A part that follows all its parent's days has none.
    func nextDay(parent p: PTask, after today: Date) -> Date? {
        let today = startOfDay(today)
        if let n = partDay, p.isMultiDay, let s = p.doDate {
            let d = addDays(startOfDay(s), n)
            return d > today ? d : nil
        }
        guard !partWeekdays.isEmpty, p.repeatAfter == nil, let r = Rule(p.recurrence), let anchor = p.doDate.map(startOfDay) else { return nil }
        // The parent's own next time may be today or later; look from the day before so it counts.
        var after = anchor > today ? addDays(anchor, -1) : today
        for _ in 0..<60 {
            guard let d = r.next(after: after, anchor: anchor) else { return nil }
            if partWeekdays.contains(cal.component(.weekday, from: d) - 1) { return d }
            after = d
        }
        return nil
    }
}

extension Store {
    /// Parts listed in Later: those with days of their own, on their next day, unless they're
    /// already on today's list under their parent.
    func partsAhead(_ today: Date, allSpaces: Bool) -> [(part: PTask, on: Date)] {
        tasks.compactMap { k in
            guard k.isPart, !k.done, let p = task(k.parentId), !p.done else { return nil }
            guard allSpaces || filter == nil || (k.spaceId ?? p.spaceId) == filter else { return nil }
            // On today's list under its parent, unless the parent is done for today: then listed ahead.
            let parentDone = p.doneOn(today) || p.tickedOn(today)
            if !parentDone, let d = p.doDate, startOfDay(d) <= startOfDay(today), k.partOn(today, parent: p) { return nil }
            return k.nextDay(parent: p, after: today).map { (k, $0) }
        }
    }
}
