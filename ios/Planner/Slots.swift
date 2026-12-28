// Finding time for a task on a day, and sharing a multi-day task's time out over its days
// (spec/RULES.md §13): what "Block time today", "Block each day" and a multi-day task dropped on
// the calendar use. The same rules as the laptop's (src/lib/slots.ts, src/ui/spanBlocks.ts; cases
// in spec/fixtures/shares.json).
import Foundation

enum Slots {
    /// Where `len` minutes fit between `from` and `to` (minutes of the day) without touching `busy`,
    /// on a quarter hour. With `want`: there if it's free, else the nearest free time (the later of
    /// two as near). Without: the first time wholly inside focus hours, else the first free one.
    static func free(len: Int, busy: [(Int, Int)], focus: [(Int, Int)] = [], from: Int, to: Int, want: Int? = nil) -> Int? {
        var free: [Int] = []
        var s = (from + 14) / 15 * 15
        while s + len <= to {
            if !busy.contains(where: { $0.0 < s + len && $0.1 > s }) { free.append(s) }
            s += 15
        }
        if let want {
            return free.reduce(nil as Int?) { best, s in best.map { abs(s - want) <= abs($0 - want) ? s : $0 } ?? s }
        }
        return free.first { s in focus.contains { $0.0 <= s && s + len <= $0.1 } } ?? free.first
    }

    /// What's left of an estimate, in minutes: less the time put in (tracked, or in ticked blocks,
    /// whichever is more) and the time already planned.
    static func workLeft(_ estimate: Int, tracked: Int, ticked: Int, planned: Int) -> Int { max(0, estimate - max(tracked, ticked) - planned) }

    /// A multi-day task's time on `day`: what's left shared equally with the other days still without time.
    static func dayShare<D: Hashable>(_ left: Int, openDays: [D], day: D) -> Int {
        let n = Set(openDays + [day]).count
        return (left + n - 1) / n
    }
}

/// Where something `len` minutes long starts when it's let go at minute `m` (a quarter hour): it keeps
/// its length, so near midnight it starts at the last quarter it fits in (src/lib/edges.ts dropStart).
/// Ending at midnight itself is drawn and kept as 11:59 PM.
func dropStart(_ m: Int, _ len: Int) -> Int { max(0, min(m, max(0, (1440 - len) / 15 * 15))) }

/// An edge pulled to minute `at`: on a quarter hour, at least 15 minutes from the other edge, within
/// the day (src/lib/edges.ts dragEdge). `first`: the first minute the calendar shows.
func dragEdge(_ s: Int, _ e: Int, end: Bool, at: Double, from first: Int = 0) -> (s: Int, e: Int) {
    let m = Int((at / 15).rounded()) * 15
    return end ? (s, min(max(m, s + 15), 1439)) : (max(min(m, e - 15), min(first, s)), e)
}

/// "7:30–9:30 PM", or "11:30 AM–1:00 PM".
func fmtRange(_ a: Date, _ b: Date) -> String {
    let x = fmtTime(a), y = fmtTime(b)
    for p in ["AM", "PM"] where x.hasSuffix(p) && y.hasSuffix(p) { return x.dropLast(2).trimmingCharacters(in: .whitespaces) + "–" + y }
    return x + "–" + y
}

/// "Wed, Fri and Sat"; past three, "5 other days".
private func dayNames(_ days: [Date]) -> String {
    if days.count > 3 { return "\(days.count) other days" }
    let names = days.map(fmtWeekday)
    return names.count < 2 ? names.joined() : names.dropLast().joined(separator: ", ") + " and " + names.last!
}

extension Store {
    /// A multi-day task's days from today on that have no time yet and aren't marked done.
    func spanOpenDays(_ t: PTask) -> [Date] {
        guard t.isMultiDay, let a = t.doDate.map(startOfDay), let b = t.doEnd else { return [] }
        let today = startOfDay(Date()), taken = Set(blocks.filter { $0.taskId == t.id }.map { startOfDay($0.start) })
        return (0...max(0, daysBetween(a, b))).map { addDays(a, $0) }.filter { $0 >= today && !taken.contains($0) && !t.doneDays.contains($0) }
    }

    /// What's left of a multi-day task's estimate, in minutes, after the work done and the blocks to come.
    func spanLeft(_ t: PTask) -> Int? {
        guard let estimate = t.estimate, t.isMultiDay else { return nil }
        let today = startOfDay(Date()), ids = Set([t.id] + tasks.filter { $0.parentId == t.id }.map(\.id))
        let mine = blocks.filter { ids.contains($0.taskId) }
        let minutes = { (list: [Block]) in list.reduce(0) { $0 + minutesOf($1.end) - minutesOf($1.start) } }
        return Slots.workLeft(estimate, tracked: tracked(t.id).minutes, ticked: minutes(mine.filter(\.done)), planned: minutes(mine.filter { !$0.done && $0.start >= today }))
    }

    /// The busy stretches of a day: its events and every task's blocks, in minutes.
    func busy(on day: Date) -> [(Int, Int)] {
        events(on: day).map { (minutesOf($0.start), minutesOf($0.end)) } + blocks(on: day).map { (minutesOf($0.start), minutesOf($0.end)) }
    }

    /// Where a block of this task would go on `day` (minutes): at `want` or the free time nearest it,
    /// else the next free time. In the day's hours from Settings; today, from now on.
    func slot(_ t: PTask, on day: Date, want: Int? = nil) -> (s: Int, e: Int)? {
        let today = sameDay(day, Date()), len = blockLength(t, on: day), opens = dayStartHour * 60
        let first = today ? max(opens, minutesOf(Date())) : opens
        let ends = dayEndHour * 60 > opens ? min(dayEndHour * 60, 1439) : 1439
        // Dropped outside the day's hours: that time counts too, unless it has gone by.
        let from = today ? first : min(first, want ?? first)
        let to = max(ends, want.map { min($0 + len, 1439) } ?? 0)
        return Slots.free(len: len, busy: busy(on: day), focus: focus(on: day).map { ($0.start, $0.end) }, from: from, to: to, want: want).map { ($0, $0 + len) }
    }

    /// A multi-day task's days still without time that have room for a block: the ones worth offering.
    func daysWithRoom(_ t: PTask) -> [Date] { spanOpenDays(t).filter { slot(t, on: $0) != nil } }

    /// "Block time today": the next free time on `day`. A one-day task with no blocks yet gets that
    /// day, as when it's dragged there.
    func blockNextFree(_ id: String, on day: Date) {
        guard let t = task(id), let at0 = slot(t, on: day) else { return }
        let was = t.doDate, moves = blocks(of: id).isEmpty && !t.isPart && (t.kind == .oneoff || t.kind == .undated) && !(was.map { sameDay($0, day) } ?? false)
        let b = Block(id: UUID().uuidString.lowercased(), taskId: id, start: at(day, at0.s), end: at(day, at0.e))
        blocks.append(b)
        if moves { update(id) { $0.doDate = startOfDay(day) } }
        show(Toast(text: "Blocked \(t.title)", sub: "\(fmtWeekday(day)) \(fmtRange(b.start, b.end))", action: "Undo", seconds: 5, bar: true)) { [weak self] in
            self?.blocks.removeAll { $0.id == b.id }
            if moves { self?.update(id) { $0.doDate = was } }
        }
    }

    /// A block on each of these days, at the same time (`want`) or the free time nearest it.
    func blockDays(_ id: String, _ days: [Date], want: Int? = nil) {
        guard let t = task(id) else { return }
        var want = want, ids: [String] = [], full: [Date] = [], on: [(s: Int, days: [Date])] = []
        for day in days {
            guard let t = task(id), let x = slot(t, on: day, want: want) else { full.append(day); continue }
            let b = Block(id: UUID().uuidString.lowercased(), taskId: id, start: at(day, x.s), end: at(day, x.e))
            blocks.append(b); ids.append(b.id)
            if let i = on.firstIndex(where: { $0.s == x.s }) { on[i].days.append(day) } else { on.append((x.s, [day])) }
            // The first one found sets the time for the rest.
            want = want ?? x.s
        }
        let none = full.isEmpty ? "" : "No room on \(dayNames(full))"
        guard !ids.isEmpty else { say(none); return }
        let when = on.map { "\($0.days.map(fmtWeekday).joined(separator: ", ")) \(fmtTime(at(days[0], $0.s)))" }.joined(separator: " · ")
        let count = ids.count == 1 ? fmtWeekday(on[0].days[0]) : "\(ids.count) days"
        show(Toast(text: "Blocked \(t.title) on \(count)", sub: [when, none].filter { !$0.isEmpty }.joined(separator: " · "), action: "Undo", seconds: 6, bar: true)) { [weak self] in
            self?.blocks.removeAll { ids.contains($0.id) }
        }
    }

    /// After a multi-day task is dropped on a day: say so, and offer its other days without time
    /// yet, at the same time of day.
    func offerOtherDays(_ id: String, after blockId: String) {
        guard let t = task(id), let b = blocks.first(where: { $0.id == blockId }) else { return }
        let others = daysWithRoom(t), left = spanLeft(t), offer = !others.isEmpty && left != 0
        let when = "\(fmtWeekday(b.start)) \(fmtRange(b.start, b.end))"
        let sub = offer ? "\(when) · \(left.map { "\(fmtMinutes($0)) left for" } ?? "no time yet on") \(dayNames(others))" : when
        show(Toast(text: "Blocked \(t.title)", sub: sub, action: "Undo", seconds: offer ? 8 : 5, bar: true,
                   more: offer ? (others.count == 1 ? "Block \(fmtWeekday(others[0])) too" : "Block those too") : nil),
             run: { [weak self] in self?.blocks.removeAll { $0.id == blockId } },
             more: { [weak self] in self?.blockDays(id, others, want: minutesOf(b.start)) })
    }
}

#if DEBUG
/// Checks spec/fixtures/shares.json (launch with -checkShares <path>); prints and exits.
@MainActor func checkShareFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path), let fx = try? JSONDecoder().decode(JSON.self, from: data),
          let shares = fx["shares"]?.array, let slots = fx["slots"]?.array, let drops = fx["drops"]?.array, let edges = fx["edges"]?.array else { print("SHARE FIXTURES: can't read \(path)"); exit(1) }
    var failed = 0
    func expect(_ got: Int?, _ want: Int?, _ c: JSON) {
        if got != want { failed += 1; print("SHARE FIXTURE FAILED: \(c["name"]?.string ?? "")\n  got  \(got.map(String.init) ?? "none")\n  want \(want.map(String.init) ?? "none")") }
    }
    func mins(_ j: JSON?) -> Int? {
        guard let p = j?.string?.split(separator: ":"), p.count == 2, let h = Int(p[0]), let m = Int(p[1]) else { return nil }
        return h * 60 + m
    }
    func pairs(_ j: JSON?) -> [(Int, Int)] {
        (j?.array ?? []).compactMap { r in r.array.flatMap { a in a.count == 2 ? mins(a[0]).flatMap { s in mins(a[1]).map { (s, $0) } } : nil } }
    }
    for c in shares {
        let left = Slots.workLeft(c["estimate"]?.int ?? 0, tracked: c["tracked"]?.int ?? 0, ticked: c["ticked"]?.int ?? 0, planned: c["planned"]?.int ?? 0)
        expect(Slots.dayShare(left, openDays: (c["openDays"]?.array ?? []).compactMap(\.string), day: c["day"]?.string ?? ""), c["share"]?.int, c)
    }
    for c in slots {
        expect(Slots.free(len: c["len"]?.int ?? 0, busy: pairs(c["busy"]), focus: pairs(c["focus"]), from: mins(c["from"]) ?? 0, to: mins(c["to"]) ?? 0, want: mins(c["want"])), mins(c["at"]), c)
    }
    for c in drops { expect(dropStart(mins(c["at"]) ?? 0, c["len"]?.int ?? 0), mins(c["start"]), c) }
    for c in edges {
        let r = dragEdge(mins(c["from"]) ?? 0, mins(c["to"]) ?? 0, end: c["edge"]?.string == "end", at: Double(c["at"]?.int ?? 0))
        expect(r.s, mins(c["start"]), c); expect(r.e, mins(c["end"]), c)
    }
    print(failed == 0 ? "SHARE FIXTURES: all \(shares.count + slots.count + drops.count + edges.count) passed" : "SHARE FIXTURES: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
