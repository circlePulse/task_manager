// A repeating task's usual time, set on its page (Schedule → Repeats). Each of its days from today on
// gets a real block at that time, by the laptop's rules (src/data/usual.ts): one fixed id per task and
// day, so every device makes the same block, written with the oldest stamp, so any real change to one
// wins. Changing the time moves the blocks still where the old time put them; None removes those.
import SwiftUI

extension PTask {
    /// Its usual time in minutes of the day.
    var usualMinutes: Int? {
        guard let p = usualAt?.split(separator: ":"), p.count >= 2, let h = Int(p[0]), let m = Int(p[1]) else { return nil }
        return h * 60 + m
    }
}

extension Store {
    /// Days ahead, from today, that get their block.
    private var usualDays: [Date] { let today = startOfDay(Date()); return (0..<21).map { addDays(today, $0) } }
    private func usualId(_ id: String, _ day: Date) -> String { "usual-\(id)-\(ymd(day))" }
    func usualLength(_ t: PTask) -> Int { t.estimate.flatMap { $0 > 0 ? $0 : nil } ?? defaultBlockMinutes }
    private func usualTimes(_ day: Date, _ m: Int, _ len: Int) -> (start: Date, end: Date) {
        let end = min(m + max(len, 5), 1439)
        let clock = { (x: Int) in cal.date(bySettingHour: x / 60, minute: x % 60, second: 0, of: day) ?? at(day, x) }
        return (clock(m), clock(end))
    }
    /// Is this block still where the usual time put it?
    private func untouched(_ b: Block, _ t: PTask, _ m: Int, _ len: Int) -> Bool {
        // (The quick questions first: this is asked of every block, years of them.)
        guard !b.done, b.start >= startOfDay(Date()), b.id.hasPrefix("usual-\(t.id)-") else { return false }
        let x = usualTimes(startOfDay(b.start), m, len)
        return b.start == x.start && b.end == x.end
    }

    /// Set (or clear, with nil) a task's usual time and length. What it returns puts everything back.
    @discardableResult func setUsual(_ id: String, at m: Int?, length: Int? = nil) -> () -> Void {
        guard let t = task(id) else { return {} }
        let saved = blocks.filter { $0.taskId == id }
        let today = startOfDay(Date()), old = t.usualMinutes, oldLen = usualLength(t), len = length ?? oldLen
        update(id) { $0.usualAt = m.map { String(format: "%02d:%02d", $0 / 60, $0 % 60) }; if m != nil { $0.estimate = len } }
        var next = blocks
        if let old {
            if let m {
                for i in next.indices where next[i].taskId == id && untouched(next[i], t, old, oldLen) {
                    let x = usualTimes(startOfDay(next[i].start), m, len)
                    next[i].start = x.start; next[i].end = x.end
                }
            } else {
                next.removeAll { $0.taskId == id && untouched($0, t, old, oldLen) }
            }
        } else if let m {
            // Newly set: the days ahead that were cleared get their block back.
            for d in usualDays where Occur.occursOn(t, d, today: today) && !t.doneDays.contains(d) && !next.contains(where: { $0.taskId == id && sameDay($0.start, d) }) {
                guard records.get("blocks", usualId(id, d))?.deleted == true else { continue }
                let x = usualTimes(d, m, len)
                next.append(Block(id: usualId(id, d), taskId: id, start: x.start, end: x.end))
            }
        }
        blocks = next
        topUpUsual()
        return { [weak self] in
            guard let self else { return }
            self.update(id) { $0.usualAt = t.usualAt; $0.estimate = t.estimate }
            self.blocks = self.blocks.filter { $0.taskId != id } + saved
        }
    }

    /// Makes the missing blocks for the three weeks ahead, and drops untouched ones on days that
    /// aren't the task's any more (its rule changed, or the day was skipped). A day whose block was
    /// deleted, moved or already made is left as it is.
    func topUpUsual() {
        let today = startOfDay(Date())
        var next = blocks, changed = false
        for t in tasks where !t.done && t.isRepeating {
            guard let m = t.usualMinutes else { continue }
            let len = usualLength(t), was = next.count
            next.removeAll { $0.taskId == t.id && untouched($0, t, m, len) && !Occur.occursOn(t, startOfDay($0.start), today: today) }
            if next.count != was { changed = true }
            let taken = Set(next.filter { $0.taskId == t.id }.map { startOfDay($0.start) })
            for d in usualDays where !taken.contains(d) && Occur.occursOn(t, d, today: today) && !t.doneDays.contains(d) {
                let id = usualId(t.id, d)
                guard !next.contains(where: { $0.id == id }), sampleMode || records.get("blocks", id) == nil else { continue }
                let x = usualTimes(d, m, len), b = Block(id: id, taskId: t.id, start: x.start, end: x.end)
                if !sampleMode {
                    let fields = encode(b)
                    records.write("blocks", id, fields.filter { $0.value != .null }, at: Stamp.oldest)
                    // Already written: reconcile mustn't write it again as an edit.
                    shadow["blocks:\(id)"] = fields
                }
                next.append(b); changed = true
            }
        }
        if changed { blocks = next }
    }

    /// From the row: set it, say so, with Undo.
    func changeUsual(_ id: String, at m: Int?, length: Int? = nil) {
        guard let t = task(id), m != t.usualMinutes || (length != nil && length != usualLength(t)) else { return }
        let undo = setUsual(id, at: m, length: length)
        if let m {
            let x = usualTimes(startOfDay(Date()), m, length ?? usualLength(t))
            show(Toast(text: "\(t.title) at \(fmtTime(x.start))", sub: "Blocked \(fmtRange(x.start, x.end)) on each of its days", action: "Undo", seconds: 5, bar: true), run: undo)
        } else {
            show(Toast(text: "\(t.title): no usual time", sub: "Its blocks ahead are gone", action: "Undo", seconds: 5, bar: true), run: undo)
        }
    }
}

/// "Usual time" under a repeating task's rule: none, or a time and how long.
struct UsualTimeRow: View {
    @Environment(Store.self) private var store
    let id: String
    /// The time on the picker, until it has been still for a moment: turning its wheel would
    /// otherwise move three weeks of blocks at every step.
    @State private var picked: Date?

    var body: some View {
        if let t = store.task(id) {
            let len = store.usualLength(t)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Usual time").font(.system(size: 15))
                        Text(t.usualAt == nil ? "Blocks this time on each of its days." : "Blocked on each of its days.").font(.system(size: 12.5)).foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    if let m = t.usualMinutes {
                        DatePicker("Usual time", selection: Binding(get: { picked ?? at(Date(), m) }, set: { picked = $0 }), displayedComponents: .hourAndMinute).labelsHidden()
                    } else {
                        Button("Set a time") { store.changeUsual(id, at: firstGuess(t)) }
                            .font(.system(size: 15)).foregroundStyle(Theme.accentInk).buttonStyle(.plain)
                    }
                }
                if t.usualAt != nil {
                    HStack(spacing: 8) {
                        Text("for").font(.system(size: 15)).foregroundStyle(Theme.muted)
                        Menu {
                            ForEach(Array(Set([15, 30, 45, 60, 90, 120, 180, len])).sorted(), id: \.self) { n in
                                Button { save(); store.changeUsual(id, at: store.task(id)?.usualMinutes, length: n) } label: { if n == len { Label(fmtMinutes(n), systemImage: "checkmark") } else { Text(fmtMinutes(n)) } }
                            }
                        } label: {
                            Text(fmtMinutes(len)).font(.system(size: 15)).foregroundStyle(Theme.ink)
                                .padding(.horizontal, 10).padding(.vertical, 7)
                                .background(Theme.raised, in: RoundedRectangle(cornerRadius: 8))
                        }
                        .accessibilityLabel("How long: \(fmtMinutes(len))")
                        Spacer()
                        Button("None") { picked = nil; store.changeUsual(id, at: nil) }
                            .font(.system(size: 15)).foregroundStyle(Theme.accentInk).buttonStyle(.plain)
                            .accessibilityLabel("No usual time")
                    }
                }
            }
            .task(id: picked) {
                guard picked != nil else { return }
                try? await Task.sleep(for: .milliseconds(800))
                if !Task.isCancelled { save() }
            }
            .onDisappear { save() }
        }
    }

    private func save() {
        guard let p = picked else { return }
        picked = nil
        store.changeUsual(id, at: minutesOf(p))
    }

    /// Where to start: when its next block is, else 9 AM.
    private func firstGuess(_ t: PTask) -> Int {
        store.blocks(of: id).first { !$0.done && $0.start >= startOfDay(Date()) }.map { minutesOf($0.start) } ?? 9 * 60
    }
}
