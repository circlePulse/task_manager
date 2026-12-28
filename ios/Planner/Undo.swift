// Undo for what's done to tasks and blocks: `undoing { … }` makes a change and returns what puts it
// back, `sayUndo` says so with the button. Also the time a ticked block logs, and when to ask
// whether to tick one off (the laptop's src/data/blocks.ts, src/lib/blocks.ts and BlockChecker).
import Foundation

/// What a change did to a list: enough to put back that, and nothing that happened to it since
/// (a sync can bring other edits while the message shows).
private struct ListChange<T: Identifiable & Equatable> where T.ID == String {
    let added: Set<String>, removed: [T], changed: [String: (was: T, now: T)]

    init(from old: [T], to new: [T]) {
        let was = Dictionary(old.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let here = Set(new.map(\.id))
        added = here.subtracting(was.keys)
        removed = old.filter { !here.contains($0.id) }
        var c: [String: (was: T, now: T)] = [:]
        for x in new { if let w = was[x.id], w != x { c[x.id] = (w, x) } }
        changed = c
    }

    /// `back` puts one item's changed fields back.
    func undo(_ list: [T], _ back: (inout T, T, T) -> Void) -> [T] {
        var out = list.filter { !added.contains($0.id) }
        for i in out.indices { if let c = changed[out[i].id] { back(&out[i], c.was, c.now) } }
        let here = Set(out.map(\.id))
        return out + removed.filter { !here.contains($0.id) }
    }
}

/// A field the change set goes back to what it was, unless it has been changed again since.
private func back<T, V: Equatable>(_ x: inout T, _ was: T, _ now: T, _ field: WritableKeyPath<T, V>) {
    if was[keyPath: field] != now[keyPath: field], x[keyPath: field] == now[keyPath: field] { x[keyPath: field] = was[keyPath: field] }
}
/// Days added are taken out and days taken out are added, whatever else is in the set by now.
private func back<T>(_ x: inout T, _ was: T, _ now: T, days: WritableKeyPath<T, Set<Date>>) {
    let a = was[keyPath: days], b = now[keyPath: days]
    if a != b { x[keyPath: days] = x[keyPath: days].subtracting(b.subtracting(a)).union(a.subtracting(b)) }
}

extension Store {
    /// Makes a change to tasks, blocks and tracked time (and adds events), and returns its Undo.
    func undoing(_ change: () -> Void) -> () -> Void {
        let was = (tasks, blocks, entries), had = Set(events.map(\.id))
        change()
        let t = ListChange(from: was.0, to: tasks), b = ListChange(from: was.1, to: blocks), e = ListChange(from: was.2, to: entries)
        let newEvents = events.map(\.id).filter { !had.contains($0) }
        return { [weak self] in
            guard let self else { return }
            if let open = self.openTask, t.added.contains(open) { self.openTask = nil }
            self.tasks = t.undo(self.tasks) { x, was, now in
                back(&x, was, now, \.done); back(&x, was, now, \.completedAt)
                back(&x, was, now, \.doDate); back(&x, was, now, \.doEnd); back(&x, was, now, \.due)
                back(&x, was, now, \.movedDays)
                back(&x, was, now, days: \.doneDays); back(&x, was, now, days: \.skipDays)
            }
            self.blocks = b.undo(self.blocks) { x, was, now in
                back(&x, was, now, \.start); back(&x, was, now, \.end); back(&x, was, now, \.done); back(&x, was, now, \.doneAt)
            }
            for x in e.removed { self.writeEntry(x.id, ["deletedAt": .null]) }
            for id in e.added { self.writeEntry(id, ["deletedAt": .string(Stamp.nowISO())]) }
            self.entries = e.undo(self.entries) { _, _, _ in }
            for id in newEvents { _ = self.removeEvent(id) }
        }
    }

    /// A message with Undo.
    func sayUndo(_ text: String, sub: String? = nil, _ undo: @escaping () -> Void) {
        show(Toast(text: text, sub: sub, action: "Undo", seconds: 5, bar: true), run: undo)
    }

    /// Where something moved to: its times, after the day when that changed.
    func movedTo(_ start: Date, _ end: Date, from: Date) -> String {
        (sameDay(start, from) ? "" : fmtDay(start) + ", ") + fmtRange(start, end)
    }

    /// Takes an event off the calendar; what it returns puts it back.
    func removeEvent(_ id: String) -> () -> Void {
        let was = events.first { $0.id == id }
        records.write("events", id, ["deletedAt": .string(ISO8601DateFormatter().string(from: Date()))])
        events.removeAll { $0.id == id }
        return { [weak self] in
            guard let self, let was else { return }
            self.records.write("events", id, ["deletedAt": .null])
            if !self.events.contains(where: { $0.id == id }) { self.events.append(was) }
        }
    }
}

// MARK: - A block's time

enum BlockTime {
    /// Time tracked inside `from`..<`to` by these sessions.
    static func tracked(from: Date, to: Date, _ sessions: [(Date, Date)]) -> TimeInterval {
        sessions.reduce(0) { $0 + max(0, min($1.1, to).timeIntervalSince(max($1.0, from))) }
    }
    /// The parts of `from`..<`to` no session covers, a minute at least.
    static func gaps(from: Date, to: Date, _ sessions: [(Date, Date)]) -> [(Date, Date)] {
        var out: [(Date, Date)] = [], at = from
        for (s, e) in sessions.filter({ $0.1 > from && $0.0 < to }).sorted(by: { $0.0 < $1.0 }) {
            if s > at { out.append((at, s)) }
            at = max(at, e)
        }
        if at < to { out.append((at, to)) }
        return out.filter { $0.1.timeIntervalSince($0.0) >= 60 }
    }
    /// Enough of a block tracked to ask whether it's done: 80% of it.
    static func enough(_ tracked: TimeInterval, of length: TimeInterval) -> Bool { length > 0 && tracked >= 0.8 * length }
}

extension Store {
    private func writeEntry(_ id: String, _ patch: RecordData) { if !sampleMode { records.write("entries", id, patch) } }
    private func session(_ e: Entry, _ now: Date) -> (Date, Date) { (e.start, e.end ?? now) }

    /// Ticking a block logs the part of it that has passed and that nothing else tracked, unless
    /// that's off (Settings → Calendar on the laptop).
    func logTime(of b: Block) {
        guard records.get("settings", "singleton")?.data["logBlockTime"]?.bool ?? true else { return }
        let now = Date(), to = min(b.end, now)
        guard to > b.start else { return }
        for (s, e) in BlockTime.gaps(from: b.start, to: to, entries.map { session($0, now) }) {
            let id = UUID().uuidString.lowercased()
            writeEntry(id, ["taskId": .string(b.taskId), "start": .string(localDTs(s)), "end": .string(localDTs(e)), "source": .string("manual"), "blockId": .string(b.id)])
            entries.append(Entry(id: id, taskId: b.taskId, start: s, end: e, blockId: b.id))
        }
    }
    /// Unticking it takes that time back off.
    func unlogTime(of blockId: String) {
        for e in entries where e.blockId == blockId { writeEntry(e.id, ["deletedAt": .string(Stamp.nowISO())]) }
        entries.removeAll { $0.blockId == blockId }
    }

    /// One of today's blocks to ask about: started, not ticked, 80% of it tracked on its task, and
    /// over (or its timer stopped). Not one already asked about.
    func blockToAsk(_ now: Date = Date()) -> (block: Block, tracked: TimeInterval)? {
        let asked = askedToday
        for b in blocks(on: now).sorted(by: { $0.start < $1.start }) where !b.done && b.start <= now && !asked.contains(b.id) {
            if timerPhase == .running, timerTask == b.taskId, b.end > now { continue }
            let mine = entries.filter { $0.taskId == b.taskId && $0.blockId == nil }
            let t = BlockTime.tracked(from: b.start, to: b.end, mine.map { session($0, now) })
            if BlockTime.enough(t, of: b.end.timeIntervalSince(b.start)), task(b.taskId)?.done == false { return (b, t) }
        }
        return nil
    }
    /// The blocks asked about today, on this phone: each is asked about once.
    private var askedToday: Set<String> {
        let d = UserDefaults.standard
        return d.string(forKey: "askedBlocksDay") == ymd(Date()) ? Set(d.stringArray(forKey: "askedBlocks") ?? []) : []
    }
    func noteAsked(_ blockId: String) {
        let ids = askedToday.union([blockId])
        UserDefaults.standard.set(Array(ids), forKey: "askedBlocks"); UserDefaults.standard.set(ymd(Date()), forKey: "askedBlocksDay")
    }
}
