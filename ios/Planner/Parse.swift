// Quick add, a smaller Swift version of the web's parser (src/lib/parse.ts): "do fri", "due tue 5pm",
// "fri 7pm", "for 1h", "for 1h30m", "every day", "#space", a class alias and "quoted titles". Later this gets
// checked against the shared cases in spec/fixtures/quick-add.json.
import Foundation

struct Parsed {
    var title = ""
    var spaceId: String?
    var courseId: String?
    var doDate: Date?
    var doEnd: Date?
    var due: Date?
    var blockStart: Date?
    var estimate: Int?
    var repeats: String?
}

private let weekdays: [String: Int] = ["sun": 1, "sunday": 1, "mon": 2, "monday": 2, "tue": 3, "tues": 3, "tuesday": 3, "wed": 4, "wednesday": 4,
                                       "thu": 5, "thur": 5, "thurs": 5, "thursday": 5, "fri": 6, "friday": 6, "sat": 7, "saturday": 7]

private func readDay(_ w: [String], _ i: Int, _ today: Date) -> (Date, Int)? {
    guard i < w.count else { return nil }
    let t = w[i]
    if t == "today" || t == "tonight" { return (today, 1) }
    if ["tomorrow", "tmr", "tmrw"].contains(t) { return (addDays(today, 1), 1) }
    if t == "next", i + 1 < w.count, let wd = weekdays[w[i + 1]] {
        var n = (wd - cal.component(.weekday, from: today) + 7) % 7; if n == 0 { n = 7 }
        return (addDays(today, n), 2)
    }
    if let wd = weekdays[t] { return (addDays(today, (wd - cal.component(.weekday, from: today) + 7) % 7), 1) }
    return nil
}

private func readTime(_ w: [String], _ i: Int) -> Int? {
    guard i < w.count else { return nil }
    let t = w[i]
    if t == "noon" { return 720 }
    let re = /^(\d{1,2})(?::(\d{2}))?(am|pm|a|p)$/
    if let m = t.wholeMatch(of: re), var h = Int(m.1) {
        let min = m.2.flatMap { Int($0) } ?? 0
        guard h >= 1, h <= 12, min < 60 else { return nil }
        let pm = m.3.hasPrefix("p")
        if h == 12 { h = pm ? 12 : 0 } else if pm { h += 12 }
        return h * 60 + min
    }
    return nil
}

private let hourUnits: Set<String> = ["h", "hr", "hrs", "hour", "hours"]
private let minuteUnits: Set<String> = ["m", "min", "mins", "minute", "minutes"]

/// One amount and its unit: "90m", "1.5h", or as two words, "90 min", "2 hours".
private func readAmount(_ w: [String], _ i: Int) -> (n: Double, hours: Bool, used: Int)? {
    guard i < w.count else { return nil }
    let amount: Substring, unit: Substring
    var used = 1
    if let m = w[i].wholeMatch(of: /(\d+(?:\.\d+)?)([a-z]+)/) { amount = m.1; unit = m.2 }
    else if w[i].wholeMatch(of: /\d+(?:\.\d+)?/) != nil, i + 1 < w.count, w[i + 1].wholeMatch(of: /[a-z]+/) != nil { amount = Substring(w[i]); unit = Substring(w[i + 1]); used = 2 }
    else { return nil }
    let hours = hourUnits.contains(String(unit))
    guard hours || minuteUnits.contains(String(unit)), let n = Double(amount) else { return nil }
    return (n, hours, used)
}

/// A length at w[i], as the laptop reads it (src/lib/parse.ts readLength): "30m", "90 min", "1h", "1.5h",
/// "2 hours", and hours with minutes "1h30m", "1h30", "1h 30m", "1 hour 30 minutes". Minutes and words used.
private func readLength(_ w: [String], _ i: Int) -> (minutes: Int, used: Int)? {
    guard i < w.count else { return nil }
    if let m = w[i].wholeMatch(of: /(\d+)(?:h|hrs?|hours?)(\d{1,2})(?:m|mins?|minutes?)?/), let h = Int(m.1), let min = Int(m.2) {
        return min < 60 ? (h * 60 + min, 1) : nil
    }
    guard let a = readAmount(w, i) else { return nil }
    if !a.hours { return (Int(a.n.rounded()), a.used) }
    // Whole hours can be followed by minutes: "1h 30m".
    if a.n == a.n.rounded(), let b = readAmount(w, i + a.used), !b.hours, b.n == b.n.rounded(), b.n < 60 {
        return (Int(a.n) * 60 + Int(b.n), a.used + b.used)
    }
    return (Int((a.n * 60).rounded()), a.used)
}

@MainActor func parseQuickAdd(_ input: String, store: Store, today: Date = startOfDay(Date())) -> Parsed {
    parseWithMarks(input, store: store, today: today).parsed
}

/// What a stretch of the typed text was read as, for colouring it as the laptop does.
enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }
struct QAMark { var range: Range<String.Index>; var kind: MarkKind }

/// Words that only steer the reading ("do", "due", "every"…); they're coloured as keywords.
private let keywords: Set<String> = ["due", "by", "do", "for", "every", "and", "&", "to", "through", "until", "-", "–"]

@MainActor func parseWithMarks(_ input: String, store: Store, today: Date = startOfDay(Date())) -> (parsed: Parsed, marks: [QAMark]) {
    var p = Parsed()
    var title: [String] = []
    var marks: [QAMark] = []
    // Quoted words stay as the title.
    var words: [String] = []
    var raw: [String] = []
    var ranges: [Range<String.Index>] = []
    for m in input.matches(of: /"([^"]*)"|\S+/) {
        ranges.append(m.range)
        if let q = m.1 { raw.append("\u{1}" + String(q)); words.append("\u{1}") } else { raw.append(String(m.0)); words.append(String(m.0).lowercased()) }
    }
    func mark(_ from: Int, _ n: Int, _ kind: MarkKind) {
        for k in from..<min(from + n, words.count) { marks.append(QAMark(range: ranges[k], kind: keywords.contains(words[k]) ? .key : kind)) }
    }
    var i = 0
    while i < words.count {
        let w = words[i]
        let start = i
        if (w == "due" || w == "by"), let (d, used) = readDay(words, i + 1, today) {
            let t = readTime(words, i + 1 + used)
            p.due = at(d, t ?? 1439); i += 1 + used + (t == nil ? 0 : 1); mark(start, i - start, .due); continue
        }
        if w == "do", let (d, used) = readDay(words, i + 1, today) {
            p.doDate = d; i += 1 + used
            if i < words.count, ["to", "through", "-"].contains(words[i]), let (e, u2) = readDay(words, i + 1, today) { p.doEnd = e; i += 1 + u2 }
            if let t = readTime(words, i) { p.blockStart = at(d, t); i += 1 }
            mark(start, i - start, .when); continue
        }
        if w == "every", i + 1 < words.count {
            let n = words[i + 1]
            if n == "day" { p.repeats = "Every day"; i += 2; mark(start, 2, .repeats); continue }
            if let k = Int(n), i + 2 < words.count, words[i + 2].hasPrefix("day") { p.repeats = "Every \(k) days"; i += 3; mark(start, 3, .repeats); continue }
            if weekdays[n] != nil { var j = i + 1; var names: [String] = []; while j < words.count, weekdays[words[j]] != nil { names.append(raw[j].capitalized); j += 1 }; p.repeats = "Every " + names.joined(separator: ", "); i = j; mark(start, i - start, .repeats); continue }
        }
        if w == "for", let len = readLength(words, i + 1) { p.estimate = len.minutes; i += 1 + len.used; mark(start, i - start, .length); continue }
        if let (d, used) = readDay(words, i, today), let t = readTime(words, i + used) { p.doDate = d; p.blockStart = at(d, t); i += used + 1; mark(start, i - start, .when); continue }
        if w.hasPrefix("#"), let s = store.spaces.first(where: { $0.tag.hasPrefix(String(w.dropFirst())) && w.count > 1 }) { p.spaceId = s.id; i += 1; mark(start, 1, .space); continue }
        if p.courseId == nil, let c = store.courses.first(where: { $0.alias == w }) { p.courseId = c.id; p.spaceId = c.spaceId; i += 1; mark(start, 1, .cls); continue }
        // A keyword still being typed ("do", "due" at the end) waits for what comes next instead
        // of becoming the title.
        if i == words.count - 1, ["do", "due", "by", "for", "every"].contains(w) { mark(start, 1, .key); i += 1; continue }
        if raw[i].hasPrefix("\u{1}") { title.append(String(raw[i].dropFirst())); mark(start, 1, .quote) } else { title.append(raw[i]) }
        i += 1
    }
    if p.repeats != nil && p.doDate == nil { p.doDate = today }
    let t = title.joined(separator: " ")
    p.title = t.prefix(1).uppercased() + t.dropFirst()
    return (p, marks)
}

/// What the word being typed could become: class aliases, #spaces, days after do/due, schedules after every, lengths after for.
struct Suggestion: Hashable { var insert: String; var detail: String; var kind: MarkKind = .cls }

@MainActor func suggest(_ text: String, store: Store, today: Date = startOfDay(Date())) -> [Suggestion] {
    if text.filter({ $0 == "\"" }).count % 2 == 1 { return [] }
    let parts = text.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
    let word = (parts.last ?? "").lowercased()
    let prev = parts.count > 1 ? parts[parts.count - 2].lowercased() : ""
    if word.hasPrefix("#") {
        let q = word.dropFirst()
        return store.spaces.filter { q.isEmpty || $0.tag.hasPrefix(q) }.map { Suggestion(insert: "#" + $0.tag, detail: $0.name, kind: .space) }
    }
    if ["do", "due", "by"].contains(prev) {
        let kind: MarkKind = prev == "do" ? .when : .due
        func short(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated).day()) }
        var out = [Suggestion(insert: "today", detail: short(today), kind: kind), Suggestion(insert: "tomorrow", detail: short(addDays(today, 1)), kind: kind)]
        for k in 2...6 { let d = addDays(today, k); out.append(Suggestion(insert: fmtWeekday(d).lowercased(), detail: short(d), kind: kind)) }
        return out.filter { $0.insert.hasPrefix(word) && $0.insert != word }
    }
    if prev == "every" { return ["day", "3 days", "mon wed fri", "tue thu"].filter { $0.hasPrefix(word) && $0 != word }.map { Suggestion(insert: $0, detail: "repeats", kind: .repeats) } }
    if prev == "for" { return ["30m", "1h", "1.5h", "2h"].filter { $0.hasPrefix(word) && $0 != word }.map { Suggestion(insert: $0, detail: "how long", kind: .length) } }
    guard !word.isEmpty, !word.first!.isNumber else { return [] }
    let hits = store.courses.filter { $0.alias.hasPrefix(word) || $0.name.lowercased().split(separator: " ").contains { $0.hasPrefix(word) } }
    if hits.count == 1 && hits[0].alias == word { return [] }
    return hits.map { Suggestion(insert: $0.alias, detail: $0.name, kind: .cls) }
}

/// Put a suggestion in place of the last word.
func applySuggestion(_ text: String, _ s: Suggestion) -> String {
    var parts = text.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
    if parts.isEmpty { parts = [""] }
    parts[parts.count - 1] = s.insert
    return parts.joined(separator: " ") + " "
}
