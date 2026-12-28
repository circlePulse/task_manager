// Several tasks in one quick-add line (src/lib/batch.ts): "a + b" adds two tasks, "a -> b"
// adds b as a part (subtask) of a. Shared by the iPhone's search and the Mac's quick box.
import SwiftUI

struct BatchItem: Equatable { let text: String; let child: Bool }

func splitBatch(_ input: String) -> [BatchItem] {
    var s = input.trimmingCharacters(in: .whitespaces)
    // A leading separator is dropped. Separators need a space on each side, so "C++" stays.
    for sep in ["+ ", "-> ", "→ "] where s.hasPrefix(sep) { s = String(s.dropFirst(sep.count)); break }
    var out: [BatchItem] = []
    var child = false
    var cur: [Substring] = []
    func flush() {
        let text = cur.joined(separator: " ").trimmingCharacters(in: .whitespaces)
        if !text.isEmpty { out.append(BatchItem(text: text, child: child && !out.isEmpty)) }
        cur = []
    }
    for w in s.split(separator: " ", omittingEmptySubsequences: true) {
        if w == "+" { flush(); child = false }
        else if w == "->" || w == "→" { flush(); child = true }
        else { cur.append(w) }
    }
    flush()
    return out
}

/// The colours for a whole batch line (src/lib/batch.ts batchMarks): each piece is read on its own,
/// so the second task's class is coloured too, and the separators as keywords.
@MainActor func batchMarks(_ input: String, store: Store) -> [QAMark] {
    var out: [QAMark] = []
    var from = input.startIndex
    func piece(_ to: String.Index) {
        let sub = String(input[from..<to])
        for m in parseWithMarks(sub, store: store).marks {
            let lo = input.index(from, offsetBy: sub.distance(from: sub.startIndex, to: m.range.lowerBound))
            let hi = input.index(from, offsetBy: sub.distance(from: sub.startIndex, to: m.range.upperBound))
            out.append(QAMark(range: lo..<hi, kind: m.kind))
        }
    }
    // A separator with a space on each side, or at the very start.
    for m in input.matches(of: /(?:^\s*|\s+)(\+|->|→)\s+/) {
        piece(m.range.lowerBound)
        out.append(QAMark(range: m.output.1.startIndex..<m.output.1.endIndex, kind: .key))
        from = m.range.upperBound
    }
    piece(input.endIndex)
    return out
}

extension Store {
    /// Quick add with "@": an event at the time typed (9 AM without one), a routine when it repeats.
    /// As the laptop (src/data/convert.ts). False when there's no space to put it in.
    @discardableResult func addEvent(_ p: Parsed) -> Bool {
        guard let sp = p.spaceId ?? (activeSpaces.first { $0.name.lowercased().contains("personal") } ?? activeSpaces.first)?.id else { say("Add a space first"); return false }
        // A routine starts on the first of its days, whatever day was typed with it.
        let day = p.recurrence.map { firstOccurrence($0, nil, from: p.doDate ?? startOfDay(Date())) } ?? p.doDate ?? startOfDay(Date())
        let s = p.blockStart.map(minutesOf) ?? p.usualAt ?? 9 * 60
        addEvent(title: p.title, start: at(day, s), end: at(day, min(s + (p.estimate ?? defaultBlockMinutes), 1439)), rule: p.recurrence, location: "", spaceId: sp, courseId: p.courseId)
        return true
    }

    /// A new event. `rule`: nil (once), or an rrule ("FREQ=WEEKLY;BYDAY=MO").
    @discardableResult func addEvent(title: String, start: Date, end: Date, rule: String?, location: String, spaceId: String, courseId: String? = nil) -> String {
        let id = UUID().uuidString.lowercased()
        let place = location.trimmingCharacters(in: .whitespaces)
        records.write("events", id, [
            "title": .string(title), "spaceId": .string(spaceId), "courseId": .of(courseId), "kind": .string(rule == nil ? "custom" : "recurring"),
            "start": .string(localDT(start)), "end": .string(localDT(end)), "rrule": .of(rule),
            "location": .of(place.isEmpty ? nil : place), "createdAt": .string(localDTs(Date())),
        ])
        events.append(CalEvent(id: id, title: title, start: start, end: end, isClass: false, spaceId: spaceId, routine: rule != nil, courseId: courseId, location: place.isEmpty ? nil : place, rrule: rule))
        sayUndo("Added \(title)", sub: "\(fmtDay(start)), \(fmtRange(start, end))") { [weak self] in _ = self?.removeEvent(id) }
        return id
    }

    /// What a quick-add line added: how many, the first one's title, and what takes it all back.
    typealias BatchAdded = (tasks: Int, parts: Int, first: String?, undo: () -> Void)

    /// Add every task and part in a quick-add line, all at once. `open` opens the first task
    /// afterwards (the laptop's ⌘↵).
    @discardableResult
    func addBatch(_ line: String, open: Bool = false) -> BatchAdded {
        var n: BatchAdded = (0, 0, nil, {})
        var firstId: String?
        n.undo = undoing { firstId = addItems(line, &n) }
        if open, let firstId { openTask = firstId }
        return n
    }
    /// Returns the first task's id.
    private func addItems(_ line: String, _ n: inout BatchAdded) -> String? {
        var parent: String?
        var firstId: String?
        for item in splitBatch(line) {
            let p = parseQuickAdd(item.text, store: self)
            guard !p.title.isEmpty else { continue }
            // An event can't hold parts: its parts are skipped.
            if p.event, !item.child { parent = nil; if addEvent(p) { n.tasks += 1; n.first = n.first ?? p.title }; continue }
            if item.child, parent == nil { continue }
            if item.child, let pid = parent { add(p, parent: pid); n.parts += 1 }
            else { parent = add(p); n.tasks += 1; firstId = firstId ?? parent }
            n.first = n.first ?? p.title
        }
        return firstId
    }

    /// What adding a line says: "Added Lab 2", or "Added 2 tasks and 3 parts", with Undo.
    func sayAdded(_ n: BatchAdded) {
        guard let first = n.first else { return }
        if n.tasks + n.parts == 1 { sayUndo("Added \(first)", n.undo); return }
        let t = "\(n.tasks) task\(n.tasks == 1 ? "" : "s")"
        sayUndo(n.parts == 0 ? "Added \(t)" : "Added \(t) and \(n.parts) part\(n.parts == 1 ? "" : "s")", n.undo)
    }
}
