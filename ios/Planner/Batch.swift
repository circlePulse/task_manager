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
    /// Add every task and part in a quick-add line, all at once. Returns how many were added, and
    /// the first one's title and id. `open` opens the first task afterwards (the laptop's ⌘↵).
    @discardableResult
    func addBatch(_ line: String, open: Bool = false) -> (tasks: Int, parts: Int, first: String?) {
        var parent: String?
        var firstId: String?
        var n = (tasks: 0, parts: 0, first: String?.none)
        for item in splitBatch(line) {
            let p = parseQuickAdd(item.text, store: self)
            guard !p.title.isEmpty else { continue }
            if item.child, let pid = parent { add(p, parent: pid); n.parts += 1 }
            else { parent = add(p); n.tasks += 1; firstId = firstId ?? parent }
            n.first = n.first ?? p.title
        }
        if open, let firstId { openTask = firstId }
        return n
    }

    /// What adding a line says: "Added Lab 2", or "Added 2 tasks and 3 parts".
    func sayAdded(_ n: (tasks: Int, parts: Int, first: String?)) {
        guard let first = n.first else { return }
        if n.tasks + n.parts == 1 { say("Added \(first)"); return }
        let t = "\(n.tasks) task\(n.tasks == 1 ? "" : "s")"
        say(n.parts == 0 ? "Added \(t)" : "Added \(t) and \(n.parts) part\(n.parts == 1 ? "" : "s")")
    }
}
