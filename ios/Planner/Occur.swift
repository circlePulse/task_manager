// The day model: what a task is on any day, and what each list holds for a day. The same rules as
// the laptop's (src/lib/occur.ts; spec/fixtures/days.json holds cases both check, run here with
// -checkDays <path>).
//
// Every task can have an *occurrence* on a day:
//  - one-off (a do day, no repeat): on its do day; still open after it, it rolls into today.
//  - multi-day (doDate to doEnd): on each day of the range; still open after it, it rolls too.
//  - repeating (a rule, or n days after it's done; doDate is the series' anchor and doesn't move):
//    on each day its rule gives, minus skipped days, with moved days on their new day. A day that
//    passes unticked is missed: it doesn't roll over.
//  - part (a subtask with no dates): on its parent's days, narrowed by its own weekdays or day.
// "Done" is per day (doneDays) for anything on more than one day, done/open for a one-off task.
// Pure: no store, no clock. Days are start-of-day Dates.
import Foundation

enum TaskKind { case oneoff, span, repeating, undated }

extension PTask {
    var isRepeating: Bool { doDate != nil && (recurrence != nil || (repeatAfter ?? 0) > 0) }
    var kind: TaskKind { doDate == nil ? .undated : isRepeating ? .repeating : isMultiDay ? .span : .oneoff }
    /// Is "done" per day? Only for a repeating task (each day its own occurrence) and its parts,
    /// which start fresh each day. One-off and multi-day tasks and their parts are done once.
    func isCyclic(parent: PTask?) -> Bool { isPart ? (parent.map { !$0.isPart && $0.isRepeating } ?? false) : isRepeating }
    /// A multi-day task's day marks ("done for today"): progress, not completion.
    var hasDayMarks: Bool { !isPart && isMultiDay }
}

nonisolated(unsafe) private var ruleCache: [String: Rule] = [:]
/// An rrule as it reads, worked out once per text.
func rule(_ s: String?) -> Rule? {
    guard let s else { return nil }
    if let r = ruleCache[s] { return r }
    let r = Rule(s); if let r { ruleCache[s] = r }
    return r
}

enum Occur {
    // MARK: Repeating

    /// Does the rule itself (before skips and moves) fall on `day`?
    private static func ruleDay(_ t: PTask, _ day: Date, _ today: Date) -> Bool {
        guard let a = t.doDate.map(startOfDay), day >= a else { return false }
        if let n = t.repeatAfter, n > 0 { return day == afterDoneDue(t, from: min(day, today), before: day) }
        guard let r = rule(t.recurrence) else { return false }
        // Only the days the rule gives: a first day that isn't one of them doesn't count.
        return r.occurs(on: day, anchor: a)
    }

    /// "N days after it's done": the day it's due, seen from `from`: the anchor, or n days after the
    /// last day done before `before`; once that's past it's due now (`from`).
    private static func afterDoneDue(_ t: PTask, from: Date, before: Date) -> Date {
        let a = startOfDay(t.doDate!)
        let last = t.doneDays.filter { $0 < before }.max()
        let due = last.map { addDays($0, t.repeatAfter ?? 0) } ?? a
        let base = max(due, a)
        return base < from ? from : base
    }

    // MARK: Days

    /// Is `day` one of the task's days? A one-off task: its do day only (rolling is the lists' job).
    static func occursOn(_ t: PTask, _ day: Date, today: Date, parent: PTask? = nil) -> Bool {
        if t.isPart {
            guard let p = parent else { return false }
            // A multi-day parent rolled into today (open after its range) brings its parts.
            let parentOn = occursOn(p, day, today: today) || (p.isMultiDay && !p.done && day == today && startOfDay(p.doEnd!) < today)
            return parentOn && t.partOn(day, parent: p, today: today)
        }
        switch t.kind {
        case .oneoff: return startOfDay(t.doDate!) == day
        case .span: return startOfDay(t.doDate!) <= day && day <= startOfDay(t.doEnd!)
        case .repeating:
            // Done on a day counts as having happened then, whatever the rule says now.
            if t.doneDays.contains(day) { return true }
            if t.skipDays.contains(day) { return false }
            if t.movedDays.values.contains(day) { return true }
            if t.movedDays[day] != nil { return false }
            return ruleDay(t, day, today)
        case .undated: return false
        }
    }

    /// Done on `day`: that day finished (a task on several days, or its part), or done at all.
    static func isDoneOn(_ t: PTask, _ day: Date, parent: PTask? = nil) -> Bool {
        if t.done { return true }
        return (t.isCyclic(parent: parent) || t.hasDayMarks) && t.doneDays.contains(day)
    }

    /// Is a part placed as of `day`? A repeating task's: by a block still to do that day. Anyone
    /// else's: by a block still to do on any day from then on (an unticked past block doesn't count).
    static func isPlaced(_ k: PTask, parent: PTask, _ day: Date, today: Date, _ blocks: Blocks) -> Bool {
        if parent.isRepeating { return firstOpenBlock(k.id, day, blocks) != nil }
        let from = min(day, today)
        return (blocks[k.id] ?? []).contains { !$0.done && $0.start >= from }
    }

    /// The first of its days on or after `from` that's still to do.
    /// Due soon, with no day (spec/RULES.md §5): an open Inbox task (no do day) due within `days`
    /// days of today, or overdue. The Inbox flags these. As the web's isDueSoon.
    static func isDueSoon(_ t: PTask, today: Date, days: Int) -> Bool {
        guard !t.done, t.doDate == nil, let d = t.due else { return false }
        return startOfDay(d) <= addDays(startOfDay(today), days)
    }

    /// The first day from `from` to `end` a task that repeats by a rule is on, of those `ok` accepts.
    /// It stops where the rule does, so one that has ended costs no search (as the web's nextRuleDay).
    private static func nextRuleDay(_ t: PTask, from: Date, end: Date, _ ok: (Date) -> Bool) -> Date? {
        // Days it's on whatever the rule says: moved there, or done then.
        let best = (Array(t.movedDays.values) + t.doneDays).filter { $0 >= from && $0 <= end && ok($0) && occursOn(t, $0, today: $0) }.min()
        guard let a = t.doDate.map(startOfDay), let r = rule(t.recurrence) else { return best }
        let last = min(best ?? end, r.until ?? end)
        var d = max(from, a)
        while d <= last {
            if r.occurs(on: d, anchor: a) && ok(d) && occursOn(t, d, today: d) { return d }
            d = addDays(d, 1)
        }
        return best
    }

    static func nextOpenDay(_ t: PTask, from: Date, today: Date, parent: PTask? = nil) -> Date? {
        if t.done { return nil }
        if t.isPart {
            guard let p = parent else { return nil }
            if p.kind == .repeating && (p.repeatAfter ?? 0) <= 0 {
                return nextRuleDay(p, from: from, end: addDays(from, 399)) { t.partOn($0, parent: p, today: today) && !isDoneOn(t, $0, parent: p) }
            }
            var d = from
            for _ in 0..<400 { if occursOn(t, d, today: today, parent: p) && !isDoneOn(t, d, parent: p) { return d }; d = addDays(d, 1) }
            return nil
        }
        switch t.kind {
        case .oneoff: let d = startOfDay(t.doDate!); return d >= from ? d : nil
        case .span:
            var d = max(from, startOfDay(t.doDate!))
            let e = startOfDay(t.doEnd!)
            while d <= e { if !t.doneDays.contains(d) { return d }; d = addDays(d, 1) }
            return nil
        case .repeating:
            if (t.repeatAfter ?? 0) > 0 {
                // Due n days after it was last done (or today, once that's past): its only day ahead.
                let due = afterDoneDue(t, from: today, before: .distantFuture)
                return due >= from ? due : nil
            }
            return nextRuleDay(t, from: from, end: addDays(from, 799)) { !t.doneDays.contains($0) }
        case .undated: return nil
        }
    }

    // MARK: The lists for a day

    struct Item { var task: PTask; var on: Date? = nil; var rolledFrom: Date? = nil; var at: Date? = nil }

    struct Lists {
        /// Open, with a time block on the day, by time (parts with their own block too).
        var calendar: [Item] = []
        /// Open, on the day, no block, in their order.
        var todo: [Item] = []
        /// Finished on the day.
        var done: [Item] = []
        /// After the day: future one-off tasks, the next day of a repeating or multi-day task not still
        /// to do on the day, and parts with days of their own.
        var comingUp: [Item] = []
        /// No do day yet: with a due date first (soonest), then the rest.
        var inbox: [Item] = []
        /// "Only show it on the day" repeating tasks before their day.
        var routines: [Item] = []
        /// Not listed: parents on the day whose parts that day are all placed or ticked (for the counts).
        var settled: [Item] = []
        /// Covered for the day (every subtask ticked, blocked or on a day of its own) with no later
        /// day to come up on: a one-off or multi-day task.
        var planned: [Item] = []
    }

    typealias Blocks = [String: [Block]]
    static func blockMap(_ blocks: [Block]) -> Blocks { Dictionary(grouping: blocks, by: \.taskId) }

    /// The earliest start of a task's open blocks on a day.
    static func firstOpenBlock(_ id: String, _ day: Date, _ blocks: Blocks) -> Date? {
        // (Within a day and an hour either way first: only those are worth asking the calendar about.)
        (blocks[id] ?? []).filter { !$0.done && abs($0.start.timeIntervalSince(day)) < 90_000 && startOfDay($0.start) == day }.map(\.start).min()
    }

    private static func byOrder(_ a: Item, _ b: Item) -> Bool {
        a.task.order != b.task.order ? a.task.order < b.task.order : a.task.createdAt < b.task.createdAt
    }

    /// What each list holds on `day`. `today` is the real date: one-off tasks roll into it, and done
    /// one-off tasks show on the day they were completed. `space`: only tasks in that space.
    static func lists(_ tasks: [PTask], _ blocks: Blocks, day: Date, today: Date, space: String? = nil) -> Lists {
        let day = startOfDay(day), today = startOfDay(today)
        var L = Lists()
        let byId = Dictionary(tasks.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let inSpace = { (t: PTask) in space == nil || (t.spaceId ?? t.parentId.flatMap { byId[$0]?.spaceId }) == space }
        var onDayIds = Set<String>()
        let kids = Dictionary(grouping: tasks.filter(\.isPart), by: { $0.parentId ?? "" })
        // Subtasks that aren't parts (a day or due date of their own): open ones, by parent.
        let others = Dictionary(grouping: tasks.filter { $0.parentId != nil && !$0.isPart && !$0.done }, by: { $0.parentId ?? "" })
        // Nothing left to plan from `next` on: an open block of its own then or later, or subtasks
        // all covered (ticked, blocked, or on a day of their own).
        func coveredAhead(_ t: PTask, _ next: Date) -> Bool {
            if (blocks[t.id] ?? []).contains(where: { !$0.done && $0.start >= next }) { return true }
            let ps = kids[t.id] ?? [], own = others[t.id] ?? []
            if ps.isEmpty && own.isEmpty { return false }
            return own.allSatisfy { $0.doDate != nil } && ps.allSatisfy { $0.done || isDoneOn($0, next, parent: t) || isPlaced($0, parent: t, next, today: today, blocks) }
        }

        for t in tasks where !t.isPart && inSpace(t) {
            let doneDay = t.completedAt.map(startOfDay)
            let kind = t.kind
            if kind == .undated {
                if t.done { if doneDay == day { L.done.append(Item(task: t)) } } else { L.inbox.append(Item(task: t)) }
                continue
            }
            // A one-off or multi-day task still open after its (last) day rolls into today; a
            // repeating task's missed day doesn't.
            let last = startOfDay(kind == .span ? t.doEnd! : t.doDate!)
            let rolled = (kind == .oneoff || kind == .span) && !t.done && day == today && last < today
            let on = occursOn(t, day, today: today) || rolled
            // Settled: its parts that day are all placed or ticked; it moves on to its next day.
            var settled = false
            // A one-day task's own unticked block on a later day (from today on) plans it: the day
            // of the first one (spec/RULES.md §5, §7).
            let ownAhead: Date? = kind == .oneoff && !t.done
                ? (blocks[t.id] ?? []).filter { !$0.done && $0.start >= max(day, today) && startOfDay($0.start) > day }.map { startOfDay($0.start) }.min()
                : nil
            let ps = on ? (kids[t.id] ?? []).filter { occursOn($0, day, today: today, parent: t) } : []
            // A multi-day task is done for the day once that day's parts are all ticked; its
            // checkbox itself finishes it.
            let partsDone = kind == .span && !ps.isEmpty && ps.allSatisfy { isDoneOn($0, day, parent: t) }
            let dayDone = isDoneOn(t, day) || partsDone
            if on {
                onDayIds.insert(t.id)
                if dayDone {
                    // Finished that day; or finished altogether: then only on the day it was finished.
                    if t.doneDays.contains(day) || doneDay == nil || doneDay == day { L.done.append(Item(task: t)) }
                } else if let at = firstOpenBlock(t.id, day, blocks) {
                    L.calendar.append(Item(task: t, rolledFrom: rolled ? last : nil, at: at))
                } else {
                    // A parent whose parts that day are all placed or ticked isn't listed: its parts
                    // are on the calendar (and lead to it), or there's nothing left of it that day.
                    // A subtask with a day of its own is covered by that day (it's listed there itself).
                    let own = kind == .repeating ? [] : others[t.id] ?? []
                    settled = (!(ps.isEmpty && own.isEmpty) && own.allSatisfy { $0.doDate != nil } && ps.allSatisfy { isDoneOn($0, day, parent: t) || isPlaced($0, parent: t, day, today: today, blocks) })
                        || ownAhead != nil
                    if settled { L.settled.append(Item(task: t)) } else { L.todo.append(Item(task: t, rolledFrom: rolled ? last : nil)) }
                }
            } else if t.done && doneDay == day {
                L.done.append(Item(task: t))
            } else if !t.done && (day >= today || kind == .repeating), let at = firstOpenBlock(t.id, day, blocks) {
                // Its own block on a day that isn't one of its days (a Fri/Sat workout put on
                // Wednesday): on the calendar there, like any block; its own days stay as they are
                // (spec/RULES.md §5). A past day's is left out for one-time work, which rolls into today.
                L.calendar.append(Item(task: t, at: at)); onDayIds.insert(t.id); continue
            }
            // Coming up after the day (or Routines), unless it's still to do on the day.
            if !t.done && !(on && !dayDone && !settled) {
                // A multi-day task with parts comes up on the next day with a part still to place;
                // with every part done or placed, nowhere.
                let parts = kids[t.id] ?? []
                let next: Date? = kind == .oneoff ? (startOfDay(t.doDate!) > day ? startOfDay(t.doDate!) : nil)
                    : kind == .span && !parts.isEmpty && (settled || partsDone)
                        ? parts.filter { !$0.done && $0.partDay != nil && !isPlaced($0, parent: t, day, today: today, blocks) }
                            .map { addDays(startOfDay(t.doDate!), $0.partDay!) }.filter { $0 > day }.min()
                        : nextOpenDay(t, from: addDays(day, 1), today: today)
                // A repeating task waits for its next day in Routines. Anything else is Planned once
                // nothing is left to plan (covered on the day, or ahead), else Coming up.
                if kind == .repeating { if let next { L.routines.append(Item(task: t, on: next)) } }
                else if kind == .span && (settled || (next.map { coveredAhead(t, $0) } ?? false)) { L.planned.append(Item(task: t, on: next)) }
                // A one-day task covered on its own day: Planned, that day only (ahead: Coming up).
                else if kind == .oneoff && settled { L.planned.append(Item(task: t, on: ownAhead)) }
                else if let next { L.comingUp.append(Item(task: t, on: next)) }
            }
        }

        // Parts: with their own block on the day, on the calendar (the parent stays where it is);
        // with days of their own, in Coming up on their next day unless still to do on the day.
        for k in tasks where k.isPart && !k.done && inSpace(k) {
            guard let p = k.parentId.flatMap({ byId[$0] }), !p.done else { continue }
            let onDay = onDayIds.contains(p.id) && occursOn(k, day, today: today, parent: p)
            let openOnDay = onDay && !isDoneOn(k, day, parent: p)
            // A part is on the calendar on any day it has a block still to do, whatever day it's set
            // to and whether or not its parent is on that day.
            if let at = firstOpenBlock(k.id, day, blocks), !isDoneOn(k, day, parent: p) {
                L.calendar.append(Item(task: k, at: at))
            } else if !openOnDay && (!k.partWeekdays.isEmpty || k.partDay != nil) {
                if let next = nextOpenDay(k, from: addDays(day, 1), today: today, parent: p) { L.comingUp.append(Item(task: k, on: next)) }
            }
        }

        L.calendar.sort { $0.at! < $1.at! }
        L.todo.sort(by: byOrder)
        L.done.sort { a, b in
            let x = a.task.completedAt ?? .distantPast, y = b.task.completedAt ?? .distantPast
            return x != y ? x > y : byOrder(a, b)
        }
        let byOn = { (a: Item, b: Item) in a.on! != b.on! ? a.on! < b.on! : byOrder(a, b) }
        L.comingUp.sort(by: byOn)
        L.routines.sort(by: byOn)
        L.inbox.sort { a, b in
            let x = a.task.due ?? .distantFuture, y = b.task.due ?? .distantFuture
            return x != y ? x < y : byOrder(a, b)
        }
        return L
    }

    /// A task's blocks (all its own) when it's done for `day`, or for good (nil): the ones started
    /// are ticked, the ones still to come go. `worked`: time was tracked on it that day (today, for
    /// good); then, if none of that day's blocks has started, the first is ticked where it is
    /// instead of going, so what was done stays on the calendar (spec/RULES.md §6; the web's
    /// src/lib/blocks.ts; cases in spec/fixtures/settle.json).
    static func settlePlan(_ blocks: [Block], day: Date?, now: Date, worked: Bool) -> (tick: [String], remove: [String]) {
        let mine = day.map { d in blocks.filter { sameDay($0.start, d) } } ?? blocks
        let onDay = mine.filter { sameDay($0.start, day ?? now) }
        let early = worked && !onDay.contains { $0.done || $0.start <= now } ? onDay.min { $0.start < $1.start }?.id : nil
        let open = mine.filter { !$0.done }
        let ticked = { (b: Block) in b.start <= now || b.id == early }
        return (open.filter(ticked).map(\.id), open.filter { !ticked($0) }.map(\.id))
    }

    /// "N left" for a day: everything on the calendar counts once (a task with a block, and each
    /// part with one); a task to do counts once unless any of its open parts on the day has a block
    /// (then only those count). `done` counts finished tasks and parts ticked that day, for the ring;
    /// on a day ahead it's always 0: nothing of it is done yet, and a tick made ahead only leaves it out.
    /// `known`: that day's lists (every space), if they're worked out already.
    static func left(_ tasks: [PTask], _ blocks: Blocks, day: Date, today: Date, known: Lists? = nil) -> (left: Int, done: Int) {
        let day = startOfDay(day)
        let L = known ?? lists(tasks, blocks, day: day, today: today)
        // N left: the rows in On the calendar plus the day's list, exactly what you see (spec/RULES.md §7).
        let left = L.calendar.count + L.todo.count
        if day > startOfDay(today) { return (left, 0) }
        let kids = Dictionary(grouping: tasks.filter { $0.isPart }, by: { $0.parentId ?? "" })
        let partsOnDay = { (p: PTask) in (kids[p.id] ?? []).filter { occursOn($0, day, today: startOfDay(today), parent: p) } }
        // A part counts as done on the day its occurrence was done (a repeating task's), or the
        // day it was finished (anyone else's: done once).
        let doneThatDay = { (k: PTask, p: PTask) in k.isCyclic(parent: p) ? isDoneOn(k, day, parent: p) : k.done && k.completedAt.map(startOfDay) == day }
        var done = 0
        for i in L.done {
            done += 1 + partsOnDay(i.task).filter { doneThatDay($0, i.task) }.count
        }
        for t in (L.todo + L.settled + L.calendar.filter { !$0.task.isPart }).map(\.task) {
            done += partsOnDay(t).filter { doneThatDay($0, t) }.count
        }
        return (left, done)
    }
}

#if DEBUG
/// Checks spec/fixtures/days.json (launch with -checkDays <path>); prints and exits.
@MainActor func checkDayFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path),
          let fx = try? JSONDecoder().decode(JSON.self, from: data), let today = parseYMD(fx["today"]?.string), let cases = fx["cases"]?.array else {
        print("DAY FIXTURES: can't read \(path)"); exit(1)
    }
    func task(_ j: JSON, _ i: Int, _ patch: JSON?) -> PTask {
        var j = j
        if case .object(var o) = j, case .object(let p)? = patch { for (k, v) in p { o[k] = v }; j = .object(o) }
        let days = { (k: String) in Set((j[k]?.array ?? []).compactMap { parseYMD($0.string) }) }
        var t = PTask(id: j["id"]?.string ?? "", title: j["title"]?.string ?? "", doDate: parseYMD(j["doDate"]?.string), doEnd: parseYMD(j["doEnd"]?.string),
                      due: parseYMD(j["dueAt"]?.string).map { at($0, 1439) }, done: j["status"]?.string == "done")
        t.recurrence = j["recurrence"]?.string; t.repeatAfter = j["repeatAfter"]?.int
        t.doneDays = days("doneDays").union(days("completions")).union(days("daysDone"))
        t.skipDays = days("skipDays")
        if case .object(let m)? = j["movedDays"] { for (k, v) in m { if let a = parseYMD(k), let b = parseYMD(v.string) { t.movedDays[a] = b } } }
        t.parentId = j["parentId"]?.string; t.order = i; t.createdAt = "2027-01-01T00:00"
        t.completedAt = parseLocal(j["completedAt"]?.string); t.showAhead = j["showAhead"]?.bool ?? false
        t.partWeekdays = (j["partWeekdays"]?.array ?? []).compactMap(\.int); t.partDay = j["partDay"]?.int
        return t
    }
    let blocks = Occur.blockMap((fx["blocks"]?.array ?? []).compactMap { b in
        guard let s = parseLocal(b["start"]?.string), let e = parseLocal(b["end"]?.string) else { return nil }
        return Block(id: b["id"]?.string ?? "", taskId: b["taskId"]?.string ?? "", start: s, end: e, done: b["doneAt"]?.string != nil)
    })
    func show(_ xs: [Occur.Item]) -> [String] {
        xs.map { i in i.task.id + (i.on.map { "@" + ymd($0).dropFirst(5) } ?? "") + (i.rolledFrom.map { "<" + ymd($0).dropFirst(5) } ?? "") + (i.at.map { "@" + localDT($0).suffix(5) } ?? "") }
    }
    var failed = 0
    for c in cases {
        let tasks = (fx["tasks"]?.array ?? []).enumerated().map { task($1, $0, c["patch"]?[$1["id"]?.string ?? ""]) }
        guard let day = parseYMD(c["day"]?.string) else { continue }
        let L = Occur.lists(tasks, blocks, day: day, today: today)
        let n = Occur.left(tasks, blocks, day: day, today: today)
        let want = { (k: String) in (c[k]?.array ?? []).compactMap(\.string) }
        let got: [(String, [String])] = [("calendar", show(L.calendar)), ("todo", show(L.todo)), ("done", show(L.done)), ("comingUp", show(L.comingUp)),
                                        ("inbox", show(L.inbox)), ("routines", show(L.routines)), ("left", ["\(n.left)"]), ("doneCount", ["\(n.done)"])]
            + (c["planned"] == nil ? [] : [("planned", show(L.planned))])
        for (k, g) in got {
            let w = k == "left" || k == "doneCount" ? ["\(c[k]?.int ?? -1)"] : want(k)
            if g != w { failed += 1; print("DAY FIXTURE FAILED: \(c["name"]?.string ?? "") \(k)\n  got  \(g)\n  want \(w)") }
        }
    }
    print(failed == 0 ? "DAY FIXTURES: all \(cases.count) passed" : "DAY FIXTURES: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}

/// Checks spec/fixtures/settle.json (launch with -checkSettle <path>); prints and exits.
@MainActor func checkSettleFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path),
          let fx = try? JSONDecoder().decode(JSON.self, from: data), let now = parseLocal(fx["now"]?.string), let cases = fx["cases"]?.array else {
        print("SETTLE FIXTURES: can't read \(path)"); exit(1)
    }
    var failed = 0
    for c in cases {
        let blocks = (c["blocks"]?.array ?? []).compactMap { b in
            parseLocal(b["start"]?.string).map { Block(id: b["id"]?.string ?? "", taskId: "t", start: $0, end: $0.addingTimeInterval(3600), done: b["doneAt"]?.string != nil) }
        }
        let got = Occur.settlePlan(blocks, day: parseYMD(c["scope"]?.string), now: now, worked: c["worked"]?.bool ?? false)
        for (k, g) in [("tick", got.tick), ("remove", got.remove)] {
            let w = (c[k]?.array ?? []).compactMap(\.string)
            if g != w { failed += 1; print("SETTLE FIXTURE FAILED: \(c["name"]?.string ?? "") \(k)\n  got  \(g)\n  want \(w)") }
        }
    }
    print(failed == 0 ? "SETTLE FIXTURES: all \(cases.count) passed" : "SETTLE FIXTURES: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}

/// Checks what the widgets show with nothing left, and the morning after (part of checkDayActions).
@MainActor private func checkGlance(_ expect: (Bool, String) -> Void) {
    let today = startOfDay(Date()), tmr = addDays(today, 1), noon = at(tmr, 720)
    var g = Glance()
    expect(!g.written && g.on(noon) == g, "widgets: nothing written yet stays unwritten")
    let timed = GlanceTask(id: "a", title: "Read", hex: 0, start: at(tmr, 780), end: at(tmr, 840)), loose = GlanceTask(id: "b", title: "Anki", hex: 0)
    g = Glance(made: today, left: 0, done: 3, tomorrow: [timed, loose])
    expect(g.written && g.on(at(today, 1400)) == g, "widgets: all done stays all done that day")
    let m = g.on(noon)
    expect(m.items(.upNext).map(\.id) == ["a"] && m.items(.today).map(\.id) == ["b"] && m.left == 2 && m.planned == 60 && m.tomorrow == nil, "widgets: the next morning shows that day's tasks")
    let late = g.on(addDays(noon, 1))
    expect(late.items(.upNext).isEmpty && late.items(.today).map(\.id) == ["a", "b"], "widgets: days later, the tasks without their old times")
    g.lists["today"] = ["c"]; g.tasks = [GlanceTask(id: "c", title: "Left", hex: 0)]; g.left = 1
    expect(g.on(noon) == g, "widgets: a day with tasks left stays as written")
    g = Glance(tasks: [timed], lists: ["today": [], "upNext": ["a"]], made: today, left: 1)
    expect(g.items(.today).isEmpty && g.anyLeft, "widgets: Today is empty but a timed task is left, so not all done")
    g.take("a")
    expect(g.left == 0 && !g.anyLeft, "widgets: ticking the last one leaves nothing")
}

/// Checks the store's day actions on sample tasks (launch with -shotSample YES -checkDayActions YES).
@MainActor func checkDayActions(_ s: Store) {
    var failed = 0
    func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("DAY ACTION FAILED: \(what)") } }
    checkGlance(expect)
    for bad in checkLocalDates() { expect(false, "dates read and written by hand differ from the formatter's: \(bad)") }
    let today = startOfDay(Date()), tmr = addDays(today, 1)
    var q = PTask(id: "q", title: "Quran", doDate: addDays(today, -10)); q.recurrence = "FREQ=DAILY"
    var juz = PTask(id: "juz", title: "Juz"); juz.parentId = "q"
    var kahf = PTask(id: "kahf", title: "Kahf"); kahf.parentId = "q"; kahf.partWeekdays = [cal.component(.weekday, from: tmr) - 1]
    var old = PTask(id: "o", title: "Old part", done: true); old.parentId = "q"; old.completedAt = addDays(today, -1)
    let paper = PTask(id: "p", title: "Paper", doDate: addDays(today, -1), doEnd: today)
    let essay = PTask(id: "e", title: "Essay", doDate: addDays(today, -2))
    s.filter = nil
    s.tasks = [q, juz, kahf, old, paper, essay]
    s.blocks = [Block(id: "b2", taskId: "q", start: at(tmr, 600), end: at(tmr, 660))]

    s.normalizeDays()
    expect(s.task("o")!.done == false && s.task("o")!.doneDays == [addDays(today, -1)], "an old part done for good becomes done that day")
    s.toggle("juz")
    expect(s.task("juz")!.doneDays == [today] && s.toast?.text == "Done: Juz", "a part ticks for today; others left, so nothing rolls up")
    s.toggle("o")
    expect(s.isDone(s.task("q")!, on: today) && s.toast?.action == "Undo", "the last part: the parent is done for today, with Undo")
    s.runToast()
    expect(!s.isDone(s.task("q")!, on: today) && s.isDone(s.task("o")!, on: today), "Undo: the parent open again, the part still ticked")
    s.toggle("q")
    expect(s.task("q")!.doneDays == [today], "ticking a repeating task marks today")
    expect(s.task("q")!.doDate == q.doDate, "the series' first day doesn't move")
    var g = s.groups()
    expect(g.done.map(\.id).contains("q") && g.everyDay.contains { $0.id == "q" } && g.laterOn["q"] == tmr, "done today, and in Routines for tomorrow")
    expect(g.later.contains { $0.id == "kahf" } && g.laterOn["kahf"] == tmr, "a part with its own day is in Coming up")
    s.toggle("q"); expect(s.task("q")!.doneDays.isEmpty, "unticking today")
    s.toggle("q")
    let r = s.skipOccurrence("q")
    expect(r?.skipped == tmr && r?.next == addDays(today, 2), "skip: tomorrow skipped, next the day after")
    s.moveTo("q", addDays(today, 5))
    let t = s.task("q")!
    expect(t.movedDays[addDays(today, 2)] == addDays(today, 5), "move one day of the series")
    expect(Occur.occursOn(t, addDays(today, 5), today: today) && !Occur.occursOn(t, addDays(today, 2), today: today), "moved day is on its new day only")
    g = s.groups()
    expect(g.today.map(\.id).contains("e") && g.today.map(\.id).contains("p"), "an open one-off and a multi-day task roll into today")
    let pBefore = s.task("p")!
    if let d0 = pBefore.doDate, let e = pBefore.doEnd, d0 < today, e >= today {
        s.moveTo("p", addDays(today, 1))
        expect(s.task("p")!.doDate == d0 && s.task("p")!.doEnd == addDays(e, 1), "a multi-day task under way: moved a day, it keeps its start and ends a day later")
        s.update("p") { $0.doEnd = e }
    }
    s.toggle("p"); expect(s.task("p")!.done, "the last day of a multi-day task finishes it")
    s.toggle("e"); expect(s.task("e")!.done, "a one-off task finishes")
    s.tickBlock("b2")
    expect(s.isDone(s.task("q")!, on: tmr) && s.toast?.action == "Undo", "the day's last block: done for that day, with Undo")
    s.runToast()
    expect(!s.isDone(s.task("q")!, on: tmr) && s.blocks.first { $0.id == "b2" }!.done, "Undo: the day open again, the block still ticked")
    s.toggle("q", on: tmr); s.tickBlock("b2")
    expect(!s.isDone(s.task("q")!, on: tmr), "unticking the block unticks that day")
    // A task dropped on the calendar (placeTask): its block, and which days move.
    s.placeTask("q", at: at(addDays(today, 3), 540))
    expect(s.task("q")!.doDate == q.doDate, "a repeating task's days don't move with a dropped block")
    s.tasks.append(PTask(id: "one", title: "One", doDate: addDays(today, -1)))
    s.placeTask("one", at: at(today, 600))
    expect(s.task("one")!.doDate.map { sameDay($0, today) } == true && s.blocks(of: "one").count == 1, "a one-off task's first block moves its day there")
    s.placeTask("one", at: at(addDays(today, 1), 600))
    expect(s.task("one")!.doDate.map { sameDay($0, today) } == true, "a second block elsewhere doesn't move it again")
    s.placeTask("juz", at: at(today, 660))
    expect(s.task("juz")!.doDate == nil, "a part never gets a day from a block")
    // A hold notes the task; only moving it starts the drag; however it ends, nothing is left.
    let one = s.beginDrag("one")
    expect(!s.draggingTask, "a hold alone isn't a drag")
    // Sliding out of its menu, iOS reports a row the finger passes as held too.
    let other = s.beginDrag("q")
    expect(s.carry(one) && s.draggedTaskId == "one", "the ghost is of what the drag carries, not of the last row reported")
    s.dragOverCard()
    expect(s.draggingTask, "moving it is")
    s.dragEnded(other)
    expect(s.draggingTask && s.draggedTaskId == "one", "the other row let go of: the drag goes on")
    s.beginDrag("q")
    expect(s.draggedTaskId == "one", "a row reported during the drag doesn't change it")
    s.lastDragMove = .distantPast; s.dragEnded(one)
    expect(!s.draggingTask && s.draggedTaskId == nil, "a drag let go anywhere leaves nothing behind")
    expect(!s.carry(one) && !s.carry(nil) && s.draggedTaskId == nil, "a move that arrives after the end starts nothing")
    let late = s.beginDrag("one"), held = s.beginDrag("one")
    s.dragEnded(late)
    expect(s.draggedTaskId == "one", "an earlier hold of the same task, let go of late, doesn't end this one")
    s.dragEnded(held)
    expect(s.draggedTaskId == nil, "held and let go: nothing is kept")
    // The list uses a row's hold again, without a word, the next time it's dragged.
    let kept = s.beginDrag("one")
    s.carry(kept); s.dragOverCard(); s.restorePeek()
    expect(!s.carry(kept), "a last move just after the drop starts nothing")
    s.lastEnded = nil
    expect(s.carry(kept) && s.draggedTaskId == "one", "the same task dragged again: it's a drag like the first")
    s.restorePeek()
    // Moving (spec/RULES.md §9): blocks go with the days that move; only a one-day task's only block moves its day.
    let d5 = addDays(today, 5), d7 = addDays(today, 7)
    s.tasks.append(PTask(id: "lab", title: "Lab", doDate: d5))
    var data = PTask(id: "data", title: "Data"); data.parentId = "lab"; s.tasks.append(data)
    s.blocks.append(Block(id: "bdata", taskId: "data", start: at(d5, 600), end: at(d5, 660)))
    s.moveTo("lab", d7)
    expect(s.blocks.first { $0.id == "bdata" }.map { sameDay($0.start, d7) } == true, "moving a one-day task moves its parts' blocks on that day")
    s.blocks.append(Block(id: "bq", taskId: "q", start: at(addDays(today, 2), 540), end: at(addDays(today, 2), 600)))
    s.moveOccurrence("q", from: addDays(today, 2), to: addDays(today, 4))
    expect(s.blocks.first { $0.id == "bq" }.map { sameDay($0.start, addDays(today, 4)) } == true, "a repeating task's moved day takes its blocks along")
    s.tasks.append(PTask(id: "ess", title: "Essay", doDate: d5, doEnd: d7))
    s.blocks.append(Block(id: "bess", taskId: "ess", start: at(d5, 600), end: at(d5, 660)))
    s.moveBlock("bess", to: at(addDays(today, 9), 600))
    expect(s.task("ess")!.doDate.map { sameDay($0, d5) } == true, "a multi-day task's range doesn't move with a block")
    s.tomorrow("ess")
    expect(s.task("ess")!.doDate.map { sameDay($0, addDays(d5, 1)) } == true && s.task("ess")!.doEnd.map { sameDay($0, addDays(d7, 1)) } == true, "→ Tomorrow pushes a multi-day task not started back a day")
    // The timer's Done (spec/RULES.md §11): a multi-day task with days to come is done for today.
    s.tasks.append(PTask(id: "run", title: "Project", doDate: today, doEnd: addDays(today, 2)))
    s.timerDone("run")
    expect(!s.task("run")!.done && s.isDone(s.task("run")!, on: today), "Done on a multi-day task's timer: done for today, not finished")
    s.tasks.append(PTask(id: "last", title: "Wrap-up", doDate: addDays(today, -2), doEnd: today))
    s.timerDone("last")
    expect(s.task("last")!.done, "on its last day: finished")
    // Done on a repeating task's timer, ahead of its block: the block stays, ticked; again, it stays done.
    let now = Date(), soon = now.addingTimeInterval(60)
    if sameDay(soon, now) {
        var adhkar = PTask(id: "adhkar", title: "Adhkar", doDate: addDays(today, -3)); adhkar.recurrence = "FREQ=DAILY"; s.tasks.append(adhkar)
        s.blocks.append(Block(id: "badh", taskId: "adhkar", start: soon, end: soon.addingTimeInterval(1800)))
        s.entries.append(Entry(id: "eadh", taskId: "adhkar", start: now, end: nil))
        s.timerDone("adhkar")
        expect(s.isDone(s.task("adhkar")!, on: today) && s.blocks.first { $0.id == "badh" }?.done == true, "Done on the timer before the block's time: the block stays, ticked")
        s.timerDone("adhkar")
        expect(s.isDone(s.task("adhkar")!, on: today), "Done again after a second session: still done")
    }
    // A repeating parent's subtask with a date (older data): that weekday instead.
    var mulk = PTask(id: "mulk", title: "Mulk", doDate: addDays(today, 3)); mulk.parentId = "q"; s.tasks.append(mulk)
    s.normalizeDays()
    expect(s.task("mulk")!.doDate == nil && s.task("mulk")!.partWeekdays == [cal.component(.weekday, from: addDays(today, 3)) - 1], "a repeating task's dated subtask becomes its weekday")
    // Due soon, with no day (spec/RULES.md §5).
    var ps3 = PTask(id: "ps3", title: "PS 3"); ps3.due = at(addDays(today, 3), 1439)
    expect(Occur.isDueSoon(ps3, today: today, days: 3) && !Occur.isDueSoon(ps3, today: today, days: 2), "an Inbox task due within the window is due soon")
    ps3.doDate = today
    expect(!Occur.isDueSoon(ps3, today: today, days: 3), "one with a day isn't flagged")
    print(failed == 0 ? "DAY ACTIONS: all passed" : "DAY ACTIONS: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
