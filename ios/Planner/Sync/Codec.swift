// Records ↔ the app's model (spec/SYNC_PROTOCOL.md §5 is the field list). `load()` reads every
// record into spaces, tasks, blocks and the rest; `reconcile()` writes back only the fields the
// user changed, by comparing with what was last read (`shadow`), so a value this app can't show
// exactly (rich notes, a date-only due date) is never rewritten unless it was edited here.
import AudioToolbox
import SwiftUI

private func minutes(_ hhmm: String?) -> Int? {
    guard let p = hhmm?.split(separator: ":"), p.count >= 2, let h = Int(p[0]), let m = Int(p[1]) else { return nil }
    return h * 60 + m
}
private func hhmm(_ m: Int) -> String { String(format: "%02d:%02d", m / 60, m % 60) }

func hexValue(_ s: String?) -> UInt32? {
    guard var h = s?.trimmingCharacters(in: .whitespaces) else { return nil }
    if h.hasPrefix("#") { h.removeFirst() }
    if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
    return UInt32(h.prefix(6), radix: 16)
}
// Color(hex:) is in Widgets/WidgetViews.swift, which the app builds too.

// MARK: - Repeating (rrules: DAILY, WEEKLY;BYDAY, MONTHLY;BYMONTHDAY, with INTERVAL and UNTIL)

private let dayCodes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] // Calendar weekday - 1
private let shortDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
private let longDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

struct Rule {
    var freq: String
    var interval = 1
    var days: [Int] = []      // 0 = Sunday
    var monthDay: Int?
    var until: Date?

    init?(_ s: String?) {
        guard let s else { return nil }
        var parts: [String: String] = [:]
        for kv in s.replacingOccurrences(of: "RRULE:", with: "").split(separator: ";") {
            let p = kv.split(separator: "=", maxSplits: 1); if p.count == 2 { parts[String(p[0])] = String(p[1]) }
        }
        guard let f = parts["FREQ"], ["DAILY", "WEEKLY", "MONTHLY"].contains(f) else { return nil }
        freq = f
        interval = Int(parts["INTERVAL"] ?? "") ?? 1
        days = (parts["BYDAY"] ?? "").split(separator: ",").compactMap { dayCodes.firstIndex(of: String($0.suffix(2))) }
        monthDay = Int(parts["BYMONTHDAY"] ?? "")
        if let u = parts["UNTIL"], u.count >= 8 { until = parseYMD("\(u.prefix(4))-\(u.dropFirst(4).prefix(2))-\(u.dropFirst(6).prefix(2))") }
    }

    /// Does the rule, starting on `anchor`, fall on `day`?
    func occurs(on day: Date, anchor: Date) -> Bool {
        let d = startOfDay(day), a = startOfDay(anchor)
        if d < a { return false }
        if let u = until, d > u { return false }
        let dn = DayNumber(d), an = DayNumber(a)
        switch freq {
        case "DAILY":
            return (dn.n - an.n) % max(1, interval) == 0
        case "WEEKLY":
            guard days.isEmpty ? dn.weekday == an.weekday : days.contains(dn.weekday) else { return false }
            // Weeks counted Monday to Sunday, as rrule's default week start.
            return (dn.week - an.week) % max(1, interval) == 0
        default:
            guard dn.dayOfMonth == monthDay ?? an.dayOfMonth else { return false }
            if interval <= 1 { return true }
            let months = cal.dateComponents([.month], from: a, to: d).month ?? 0
            return months % max(1, interval) == 0
        }
    }

    /// The first date strictly after `after` (looking up to two years ahead).
    func next(after: Date, anchor: Date) -> Date? {
        var d = addDays(startOfDay(after), 1)
        for _ in 0..<731 { if occurs(on: d, anchor: anchor) { return d }; d = addDays(d, 1) }
        return nil
    }

    init(freq: String, interval: Int = 1, days: [Int] = [], monthDay: Int? = nil, until: Date? = nil) {
        self.freq = freq; self.interval = interval; self.days = days; self.monthDay = monthDay; self.until = until
    }

    /// Back to the RRULE text the web app writes (src/lib/repeat.ts buildRule).
    var string: String {
        var s = "FREQ=\(freq)"
        if interval > 1 { s += ";INTERVAL=\(interval)" }
        if freq == "WEEKLY", !days.isEmpty { s += ";BYDAY=" + days.sorted().map { dayCodes[$0] }.joined(separator: ",") }
        if freq == "MONTHLY", let m = monthDay { s += ";BYMONTHDAY=\(m)" }
        if let u = until { s += ";UNTIL=" + ymd(u).replacingOccurrences(of: "-", with: "") }
        return s
    }
}

/// The first do day on or after `from` that the rule allows (src/lib/repeat.ts firstOccurrence).
func firstOccurrence(_ rrule: String?, _ repeatAfter: Int?, from: Date) -> Date {
    guard repeatAfter == nil, let r = rule(rrule) else { return from }
    let wd = cal.component(.weekday, from: from) - 1
    if r.freq == "WEEKLY", !r.days.isEmpty, !r.days.contains(wd) { return r.next(after: from, anchor: from) ?? from }
    if r.freq == "MONTHLY", let m = r.monthDay, cal.component(.day, from: from) != m { return r.next(after: from, anchor: from) ?? from }
    return from
}

extension Store {
    /// Days a block can go on: the do day and, for a repeat on a fixed schedule, its next six times;
    /// every day of a several-day task; the next week for an unplanned one.
    func blockDays(_ t: PTask) -> [Date] {
        let today = startOfDay(Date())
        // A part: its parent's coming days that it's on.
        if t.isPart, let p = task(t.parentId) { let ds = blockDays(p).filter { t.partOn($0, parent: p) }; return ds.isEmpty ? [today] : ds }
        if t.isMultiDay, let a = t.doDate, let b = t.doEnd { return (0...max(0, daysBetween(a, b))).map { addDays(startOfDay(a), $0) } }
        guard let first = t.doDate.map(startOfDay) else { return (0..<7).map { addDays(today, $0) } }
        // A repeating task: its next seven days still to do (skips and moves included).
        if t.isRepeating {
            var out: [Date] = [], d = today
            while out.count < 7, let n = Occur.nextOpenDay(t, from: d, today: today) { out.append(n); d = addDays(n, 1); if t.repeatAfter != nil { break } }
            return out.isEmpty ? [today] : out
        }
        return [first]
    }
}

/// How the web app words a schedule (src/lib/repeat.ts describeRepeat).
func describeRepeat(_ recurrence: String?, _ repeatAfter: Int?, _ doDate: Date?) -> String? {
    if let n = repeatAfter, n > 0 { return n == 1 ? "1 day after done" : "\(n) days after done" }
    guard let rec = recurrence else { return nil }
    guard let r = rule(rec) else { return "Repeats" }
    switch r.freq {
    case "DAILY": return r.interval == 1 ? "Every day" : "Every \(r.interval) days"
    case "MONTHLY": return (r.interval == 1 ? "Monthly" : "Every \(r.interval) months") + (r.monthDay.map { " on the \($0)\(ordinal($0))" } ?? "")
    default:
        let days = r.days.isEmpty ? doDate.map { [cal.component(.weekday, from: $0) - 1] } ?? [] : r.days
        let weekdays = days.count == 5 && !days.contains(0) && !days.contains(6)
        let list = weekdays ? "weekday" : days.count == 1 ? longDays[days[0]] : days.sorted().map { shortDays[$0] }.joined(separator: ", ")
        return r.interval == 1 ? "Every \(list)" : "Every \(r.interval) weeks on \(list)"
    }
}
private func ordinal(_ n: Int) -> String { (11...13).contains(n % 100) ? "th" : ["th", "st", "nd", "rd", "th", "th", "th", "th", "th", "th"][n % 10] }

/// The other way: what the app's pickers and quick add say, as a rule.
func parseRepeat(_ s: String?) -> (String?, Int?) {
    guard let s = s?.trimmingCharacters(in: .whitespaces), !s.isEmpty else { return (nil, nil) }
    let l = s.lowercased()
    if let m = l.wholeMatch(of: /(\d+) days? after (it’s |it's )?done/) { return (nil, Int(m.1)) }
    if l == "every day" { return ("FREQ=DAILY", nil) }
    if let m = l.wholeMatch(of: /every (\d+) days/) { return ("FREQ=DAILY;INTERVAL=\(m.1)", nil) }
    if l == "every weekday" { return ("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", nil) }
    if l == "every week" || l == "weekly" { return ("FREQ=WEEKLY", nil) }
    if l == "monthly" || l == "every month" { return ("FREQ=MONTHLY", nil) }
    let names = l.replacingOccurrences(of: "every ", with: "").split(whereSeparator: { ", ".contains($0) })
    let idx = names.compactMap { n in shortDays.firstIndex { $0.lowercased() == n.prefix(3) } }
    if !idx.isEmpty, idx.count == names.count { return ("FREQ=WEEKLY;BYDAY=" + idx.sorted().map { dayCodes[$0] }.joined(separator: ","), nil) }
    return ("FREQ=DAILY", nil)
}


extension Store {
    /// An event's occurrence on `day`, with start and end on that day, or nil.
    func occurrence(of e: CalEvent, on day: Date) -> CalEvent? { let d = startOfDay(day); return occurrence(of: e, on: d, key: ymd(d)) }
    /// `d`: the start of the day; `key`: it as YYYY-MM-DD.
    func occurrence(of e: CalEvent, on d: Date, key: String) -> CalEvent? {
        if e.exdates.contains(key) { return nil }
        // Moved on its own: it shows at its new time instead (movedOccurrences).
        if e.moved[key] != nil { return nil }
        if !e.within.isEmpty, !e.within.contains(where: { key >= $0.from && key <= $0.to }) { return nil }
        if let r = rule(e.rrule) {
            guard r.occurs(on: d, anchor: e.start) else { return nil }
        } else if !sameDay(e.start, d) { return nil }
        var o = e
        let len = e.end.timeIntervalSince(e.start)
        o.start = at(d, minutesOf(e.start))
        o.end = min(o.start.addingTimeInterval(len), at(d, 1439))
        return o
    }

    /// An event's occurrences moved on their own onto `day` (skipped, by either date: gone).
    func movedOccurrences(of e: CalEvent, on day: Date) -> [CalEvent] {
        e.moved.compactMap { orig, m in
            guard sameDay(m.start, day), !e.exdates.contains(orig), !e.exdates.contains(ymd(m.start)) else { return nil }
            var o = e; o.start = m.start; o.end = m.end; o.orig = orig
            return o
        }
    }

    /// Move one occurrence of a repeating event (or a class meeting), by the date it first had.
    /// Moving it back where it was removes the move. Returns its Undo. As the laptop (src/data/app.ts).
    @discardableResult func moveEventOccurrence(_ id: String, orig: String, start: Date, end: Date) -> () -> Void {
        guard let i = events.firstIndex(where: { $0.id == id }) else { return {} }
        let e = events[i]
        var moved = e.moved
        if minutesOf(start) == minutesOf(e.start) && minutesOf(end) == minutesOf(e.end) && ymd(start) == orig { moved[orig] = nil } else { moved[orig] = EventMove(start: start, end: end) }
        setMoved(id, moved)
        return { [weak self] in self?.setMoved(id, e.moved) }
    }
    func setMoved(_ id: String, _ moved: [String: EventMove]) {
        guard let i = events.firstIndex(where: { $0.id == id }) else { return }
        events[i].moved = moved
        records.write("events", id, ["moved": moved.isEmpty ? .null : .object(Dictionary(uniqueKeysWithValues: moved.map { ($0.key, JSON.object(["start": .string(localDT($0.value.start)), "end": .string(localDT($0.value.end))])) }))])
    }

    /// Move a whole event to where one occurrence was dropped: shifted by the same amount (its
    /// weekdays too, if it moved to another day). Returns its Undo. As the laptop.
    @discardableResult func moveEventSeries(_ id: String, orig: String, start: Date, end: Date) -> () -> Void {
        guard let i = events.firstIndex(where: { $0.id == id }), let o = parseYMD(orig) else { return {} }
        let e = events[i]
        let shift = daysBetween(o, start)
        let s = at(addDays(startOfDay(e.start), shift), minutesOf(start))
        let en = min(s.addingTimeInterval(end.timeIntervalSince(start)), at(s, 1439))
        let codes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]
        var rule = e.rrule
        if shift != 0, let r = rule, let range = r.range(of: #"BYDAY=[A-Z,]+"#, options: .regularExpression) {
            let days = r[range].dropFirst(6).split(separator: ",").map { c in codes[((codes.firstIndex(of: String(c.suffix(2))) ?? 0) + shift % 7 + 7) % 7] }
            rule = r.replacingCharacters(in: range, with: "BYDAY=" + days.joined(separator: ","))
        }
        setTimes(id, s, en, rule)
        return { [weak self] in self?.setTimes(id, e.start, e.end, e.rrule) }
    }
    private func setTimes(_ id: String, _ start: Date, _ end: Date, _ rule: String?) {
        guard let i = events.firstIndex(where: { $0.id == id }) else { return }
        events[i].start = start; events[i].end = end; events[i].rrule = rule
        records.write("events", id, ["start": .string(localDT(start)), "end": .string(localDT(end)), "rrule": .of(rule)])
    }

    /// An event dropped on the calendar: a one-off moves; a class meeting, just that one (a class's
    /// schedule changes on the laptop, in Settings → Classes); a repeating one asks first.
    func dropEvent(_ e: CalEvent, start: Date, end newEnd: Date? = nil, resized: Bool = false) {
        let end = min(newEnd ?? start.addingTimeInterval(e.end.timeIntervalSince(e.start)), at(start, 1439))
        let orig = e.orig ?? ymd(e.start)
        guard let series = events.first(where: { $0.id == e.id }) else { return }
        if series.rrule != nil, !series.isClass { pendingEventMove = (e.id, orig, start, end, resized); return }
        let undo = series.rrule == nil ? moveEventSeries(e.id, orig: orig, start: start, end: end) : moveEventOccurrence(e.id, orig: orig, start: start, end: end)
        if resized { sayUndo("\(e.title) is now \(fmtMinutes(minutesOf(end) - minutesOf(start)))", sub: fmtRange(start, end), undo); return }
        sayUndo("\(e.title) moved", sub: movedTo(start, end, from: e.start), undo)
    }
    /// The answer to "just this one, or all of them?".
    func movePendingEvent(all: Bool) {
        defer { pendingEventMove = nil }
        guard let m = pendingEventMove, let e = events.first(where: { $0.id == m.id }) else { return }
        let undo = all ? moveEventSeries(m.id, orig: m.orig, start: m.start, end: m.end) : moveEventOccurrence(m.id, orig: m.orig, start: m.start, end: m.end)
        let times = fmtRange(m.start, m.end), newDay = ymd(m.start) != m.orig
        if m.resized { sayUndo("\(e.title) is now \(fmtMinutes(minutesOf(m.end) - minutesOf(m.start)))", sub: "\(all ? "All of them" : "Just this one"): \(times)", undo); return }
        sayUndo("\(e.title) moved", sub: all ? "All of them: \(newDay ? fmtWeekday(m.start) + ", " : "")\(times)" : "Just this one: \(newDay ? fmtDay(m.start) + ", " : "")\(times)", undo)
    }
}

// MARK: - Notes: the web's editor JSON (TipTap) ↔ plain text (for search, and notes made as text)

/// Lines of text: "# " a heading, "## " a smaller one, "• " a bullet, "☐ "/"☑ " a checklist item,
/// "> " a quote. Links to other tasks show as [[title]].
func docToText(_ doc: JSON?) -> String {
    func inline(_ n: JSON) -> String {
        switch n["type"]?.string {
        case "text": return n["text"]?.string ?? ""
        case "hardBreak": return "\n"
        case "taskRef": return "[[\(n["attrs"]?["title"]?.string ?? "task")]]"
        default: return (n["content"]?.array ?? []).map(inline).joined()
        }
    }
    func block(_ n: JSON, prefix: String = "") -> [String] {
        let content = n["content"]?.array ?? []
        switch n["type"]?.string {
        case "heading": return [((n["attrs"]?["level"]?.int ?? 2) <= 2 ? "# " : "## ") + content.map(inline).joined()]
        case "bulletList": return content.flatMap { item in (item["content"]?.array ?? []).flatMap { block($0, prefix: "• ") } }
        case "orderedList": return content.enumerated().flatMap { i, item in (item["content"]?.array ?? []).flatMap { block($0, prefix: "\(i + 1). ") } }
        case "taskList": return content.flatMap { item in (item["content"]?.array ?? []).flatMap { block($0, prefix: item["attrs"]?["checked"]?.bool == true ? "☑ " : "☐ ") } }
        case "blockquote": return content.flatMap { block($0, prefix: "> ") }
        case "codeBlock", "paragraph": return [prefix + content.map(inline).joined()]
        case "horizontalRule": return ["---"]
        default: return content.isEmpty ? [] : [prefix + content.map(inline).joined()]
        }
    }
    guard let doc, case .object = doc else { return "" }
    var lines = (doc["content"]?.array ?? []).flatMap { block($0) }
    while lines.last == "" { lines.removeLast() }
    return lines.joined(separator: "\n")
}

func textToDoc(_ text: String) -> JSON {
    func para(_ s: String) -> JSON { .object(["type": .string("paragraph"), "content": s.isEmpty ? .array([]) : .array([.object(["type": .string("text"), "text": .string(s)])])]) }
    var blocks: [JSON] = []
    var list: (type: String, items: [JSON])?
    func flush() { if let l = list { blocks.append(.object(["type": .string(l.type), "content": .array(l.items)])); list = nil } }
    for line in text.components(separatedBy: "\n") {
        if line.hasPrefix("• ") || line.hasPrefix("- ") {
            if list?.type != "bulletList" { flush(); list = ("bulletList", []) }
            list!.items.append(.object(["type": .string("listItem"), "content": .array([para(String(line.dropFirst(2)))])]))
        } else if line.hasPrefix("☐ ") || line.hasPrefix("☑ ") {
            if list?.type != "taskList" { flush(); list = ("taskList", []) }
            list!.items.append(.object(["type": .string("taskItem"), "attrs": .object(["checked": .bool(line.hasPrefix("☑"))]), "content": .array([para(String(line.dropFirst(2)))])]))
        } else {
            flush()
            if line.hasPrefix("## ") { blocks.append(.object(["type": .string("heading"), "attrs": .object(["level": .number(3)]), "content": .array([.object(["type": .string("text"), "text": .string(String(line.dropFirst(3)))])])])) }
            else if line.hasPrefix("# ") { blocks.append(.object(["type": .string("heading"), "attrs": .object(["level": .number(2)]), "content": .array([.object(["type": .string("text"), "text": .string(String(line.dropFirst(2)))])])])) }
            else if line.hasPrefix("> ") { blocks.append(.object(["type": .string("blockquote"), "content": .array([para(String(line.dropFirst(2)))])])) }
            else { blocks.append(para(line)) }
        }
    }
    flush()
    return .object(["type": .string("doc"), "content": .array(blocks)])
}

// MARK: - Reading the records

/// What each record of a kind was last read as. A record whose data is still the same isn't read again.
final class ReadRecords<T> {
    private var last: [String: (data: RecordData, value: T?)] = [:]
    func read(_ recs: [WireRecord]?, _ decode: (WireRecord) -> T?) -> [T] {
        var out: [T] = [], next: [String: (data: RecordData, value: T?)] = [:]
        out.reserveCapacity(recs?.count ?? 0); next.reserveCapacity(recs?.count ?? 0)
        for r in recs ?? [] {
            // (Data that was never touched is the same storage, which == sees at once.)
            var x = last[r.id] ?? (data: [:], value: nil)
            if last[r.id] == nil || x.data != r.data { x = (r.data, decode(r)) }
            next[r.id] = x
            if let v = x.value { out.append(v) }
        }
        last = next
        return out
    }
}

extension Store {
    func load() {
        guard !sampleMode else { return }
        // Edits not yet written go first, so a remote change can't drop them.
        if !shadow.isEmpty { reconcile() }
        let r = records, live = r.liveByKind()
        r.wasRead()
        let newSpaces = (live["spaces"] ?? []).map { rec in
            let d = rec.data, hex = hexValue(d["color"]?.string) ?? 0x6B7470
            let name = d["name"]?.string ?? "Space"
            let short = d["short"]?.string ?? String(name.split(separator: " ").first ?? "")
            return Space(id: rec.id, name: name, color: Color(hex: hex), tag: short.lowercased().filter { !$0.isWhitespace }, hex: hex,
                         order: d["order"]?.int ?? 0, archived: d["archived"]?.bool ?? false)
        }.sorted { $0.order < $1.order }
        set(\.spaces, newSpaces)
        let newCourses = (live["courses"] ?? []).map { rec in
            let d = rec.data
            return Course(id: rec.id, name: d["name"]?.string ?? "Class", alias: d["alias"]?.string ?? "", spaceId: d["spaceId"]?.string ?? "", archived: d["archived"]?.bool ?? false)
        }
        set(\.courses, newCourses)
        // The long lists: only records that changed are read again, and a list that comes out the
        // same is left alone, so nothing that shows it is worked out again.
        let newEvents = readEvents.read(live["events"]) { rec in
            let d = rec.data
            guard let s = parseLocal(d["start"]?.string), let e = parseLocal(d["end"]?.string) else { return nil }
            let kind = d["kind"]?.string
            return CalEvent(id: rec.id, title: d["title"]?.string ?? "", start: s, end: e, isClass: kind == "class", spaceId: d["spaceId"]?.string ?? "",
                            routine: kind == "recurring", courseId: d["courseId"]?.string, location: d["location"]?.string, rrule: d["rrule"]?.string,
                            exdates: d["exdates"]?.array?.compactMap(\.string) ?? [],
                            within: d["within"]?.array?.compactMap { w in w["from"]?.string.flatMap { f in w["to"]?.string.map { DateSpan(from: f, to: $0) } } } ?? [],
                            remind: d["remind"]?.string,
                            moved: { var m: [String: EventMove] = [:]; if case .object(let o)? = d["moved"] { for (k, v) in o { if let s = parseLocal(v["start"]?.string), let e = parseLocal(v["end"]?.string) { m[k] = EventMove(start: s, end: e) } } }; return m }())
        }
        set(\.events, newEvents)
        let newTasks = readTasks.read(live["tasks"], decodeTask)
        set(\.tasks, newTasks)
        let newBlocks = readBlocks.read(live["blocks"]) { rec in
            let d = rec.data
            guard let tid = d["taskId"]?.string, let s = parseLocal(d["start"]?.string), let e = parseLocal(d["end"]?.string) else { return nil }
            let doneAt = parseLocal(d["doneAt"]?.string)
            return Block(id: rec.id, taskId: tid, start: s, end: e, done: doneAt != nil, doneAt: doneAt)
        }
        set(\.blocks, newBlocks)
        let newEntries = readEntries.read(live["entries"]) { rec in
            let d = rec.data
            guard let s = parseLocalS(d["start"]?.string) else { return nil }
            return Entry(id: rec.id, taskId: d["taskId"]?.string, courseId: d["courseId"]?.string, spaceId: d["spaceId"]?.string, start: s, end: parseLocalS(d["end"]?.string), pomodoro: d["completesPomodoro"]?.bool ?? false, blockId: d["blockId"]?.string)
        }
        set(\.entries, newEntries)
        // (Each stretch gets a new id when it's read, so these are only the same if not read again.)
        set(\.focus, readFocus.read(live["focus"]?.filter { $0.id == "singleton" }) { weekdayRanges($0.data["ranges"]) }.first ?? [:])
        set(\.dateHours, readHours.read(live["overrides"]) { rec in
            let d = rec.data
            guard let from = parseYMD(d["from"]?.string), let to = parseYMD(d["to"]?.string), to >= from else { return nil }
            let byDay = weekdayRanges(d["ranges"])
            var hours: [Date: [FocusRange]] = [:]
            // (A block shorter than a week still has hours for all seven days.)
            for i in 0...min(max(daysBetween(from, to), d["block"]?.string == nil ? 0 : 6), 366) { let day = addDays(from, i); hours[day] = byDay[cal.component(.weekday, from: day)] ?? [] }
            return DateHours(id: rec.id, name: d["label"]?.string ?? "Dates", from: from, to: to, hours: hours, block: d["block"]?.string)
        }.sorted { $0.from < $1.from })
        if let s = r.get("settings", "singleton")?.data {
            if let h = s["dayStart"]?.string?.prefix(2), let n = Int(h) { set(\.dayStartHour, n) }
            if let h = s["dayEnd"]?.string?.prefix(2), let n = Int(h) { set(\.dayEndHour, max(dayStartHour + 1, n)) }
            set(\.dueSoonDays, s["dueSoonDays"]?.int ?? 3)
            set(\.defaultBlockMinutes, s["defaultBlockMinutes"]?.int ?? 60)
            set(\.weekStart, s["weekStart"]?.int == 0 ? 0 : 1)
        }
        if let p = r.get("settings", "singleton")?.data["pomodoro"] {
            if let w = p["work"]?.number { set(\.pomodoroLength, w * 60) }
            if let v = p["short"]?.int { set(\.pomodoroShort, v) }
            if let v = p["long"]?.int { set(\.pomodoroLong, v) }
            if let v = p["longEvery"]?.int { set(\.pomodoroEvery, v) }
            if let v = p["sound"]?.bool { set(\.pomodoroSound, v) }
        }
        loadTimer()
        // What these records say now, so reconcile() only writes real edits.
        var was: [String: RecordData] = [:]
        was.reserveCapacity(tasks.count + blocks.count)
        for t in tasks { let k = "tasks:\(t.id)"; was[k] = writtenTasks[t.id] == t ? shadow[k] ?? encode(t) : encode(t) }
        for b in blocks { let k = "blocks:\(b.id)"; was[k] = writtenBlocks[b.id] == b ? shadow[k] ?? encode(b) : encode(b) }
        shadow = was
        writtenTasks = Dictionary(tasks.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
        writtenBlocks = Dictionary(blocks.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
        shadow["focus:singleton"] = encodeFocus()
        for o in dateHours { shadow["overrides:\(o.id)"] = encode(o) }
        writtenHours = Dictionary(dateHours.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
        shadow["settings:singleton"] = encodeSettings()
    }

    /// Only when it's another value: setting the same one again would redraw what shows it.
    private func set<V: Equatable>(_ k: ReferenceWritableKeyPath<Store, V>, _ v: V) { if self[keyPath: k] != v { self[keyPath: k] = v } }

    private func decodeTask(_ rec: WireRecord) -> PTask? {
        let d = rec.data
        guard let title = d["title"]?.string else { return nil }
        var t = PTask(id: rec.id, title: title, spaceId: d["spaceId"]?.string, courseId: d["courseId"]?.string,
                      doDate: parseYMD(d["doDate"]?.string), doEnd: parseYMD(d["doEnd"]?.string), due: nil,
                      done: d["status"]?.string == "done")
        if let due = d["dueAt"]?.string { t.due = due.count == 10 ? parseYMD(due).map { at($0, 1439) } : parseLocal(due) }
        // Days done: doneDays, and the older completions (repeating) and daysDone (multi-day), which
        // are folded in and written back as doneDays.
        let days = { (k: String) in Set((d[k]?.array ?? []).compactMap { parseYMD($0.string) }) }
        t.doneDays = days("doneDays").union(days("completions")).union(days("daysDone"))
        t.skipDays = days("skipDays")
        if case .object(let m)? = d["movedDays"] { for (k, v) in m { if let a = parseYMD(k), let b = parseYMD(v.string) { t.movedDays[a] = b } } }
        t.recurrence = d["recurrence"]?.string
        t.repeatAfter = d["repeatAfter"]?.int
        t.estimate = d["estimate"]?.int
        t.parentId = d["parentId"]?.string
        if let doc = d["doc"], doc != .null { t.doc = doc }
        t.notes = docToText(d["doc"])
        t.remind = d["remind"]?.string
        t.order = d["order"]?.int ?? 0
        t.completedAt = parseLocal(d["completedAt"]?.string) ?? Stamp.parse(d["completedAt"]?.string)
        t.createdAt = d["createdAt"]?.string ?? ""
        t.showAhead = d["showAhead"]?.bool ?? false
        t.partWeekdays = (d["partWeekdays"]?.array ?? []).compactMap(\.int)
        t.partDay = d["partDay"]?.int
        t.usualAt = d["usualAt"]?.string
        return t
    }

    /// {"0": [{start, end, spaceId?, note?}], … "6": …} with 0 = Sunday → weekday (1 = Sunday) → minutes.
    private func weekdayRanges(_ j: JSON?) -> [Int: [FocusRange]] {
        var out: [Int: [FocusRange]] = [:]
        for n in 0...6 {
            out[n + 1] = (j?["\(n)"]?.array ?? []).compactMap { r in
                guard let s = minutes(r["start"]?.string), let e = minutes(r["end"]?.string), e > s else { return nil }
                let note = r["note"]?.string.flatMap { $0.isEmpty ? nil : $0 }
                return FocusRange(start: s, end: e, spaceId: r["spaceId"]?.string, note: note)
            }
        }
        return out
    }
    private func rangesJSON(_ byDay: [Int: [FocusRange]]) -> JSON {
        var o: [String: JSON] = [:]
        for n in 0...6 { o["\(n)"] = .array((byDay[n + 1] ?? []).map { r in
            var d: [String: JSON] = ["start": .string(hhmm(r.start)), "end": .string(hhmm(r.end))]
            if let s = r.spaceId { d["spaceId"] = .string(s) }
            if let t = r.note { d["note"] = .string(t) }
            return .object(d)
        }) }
        return .object(o)
    }

    // MARK: Writing back

    private func encode(_ t: PTask) -> RecordData {
        [
            "title": .string(t.title), "spaceId": .of(t.spaceId), "courseId": .of(t.courseId),
            "doDate": .of(t.doDate.map(ymd)), "doEnd": .of(t.doEnd.map(ymd)),
            "dueAt": .of(t.due.map { minutesOf($0) == 1439 ? ymd($0) : localDT($0) }),
            "status": .string(t.done ? "done" : "open"), "completedAt": .of(t.completedAt.map(localDT)),
            "doc": t.doc ?? (t.notes.isEmpty ? .null : textToDoc(t.notes)),
            "estimate": .of(t.estimate), "recurrence": .of(t.recurrence), "repeatAfter": .of(t.repeatAfter),
            "doneDays": t.doneDays.isEmpty ? .null : .of(t.doneDays.map(ymd).sorted().suffix(1000).map { $0 }),
            "skipDays": t.skipDays.isEmpty ? .null : .of(t.skipDays.map(ymd).sorted().suffix(500).map { $0 }),
            "movedDays": t.movedDays.isEmpty ? .null : .object(Dictionary(uniqueKeysWithValues: t.movedDays.map { (ymd($0.key), JSON.string(ymd($0.value))) })),
            "completions": .null, "daysDone": .null,
            "showAhead": t.showAhead ? .bool(true) : .null,
            "partWeekdays": t.partWeekdays.isEmpty ? .null : .array(t.partWeekdays.map { .number(Double($0)) }),
            "partDay": .of(t.partDay), "usualAt": .of(t.usualAt), "remind": .of(t.remind),
            "parentId": .of(t.parentId), "createdAt": .of(t.createdAt.isEmpty ? nil : t.createdAt), "order": .number(Double(t.order)),
        ]
    }
    func encode(_ b: Block) -> RecordData {
        ["taskId": .string(b.taskId), "start": .string(localDT(b.start)), "end": .string(localDT(b.end)), "doneAt": .of(b.done ? b.doneAt.map(localDT) : nil)]
    }
    private func encode(_ o: DateHours) -> RecordData {
        // The web keeps a date range's hours by weekday: the first date of each weekday speaks for it.
        var byDay: [Int: [FocusRange]] = [:]
        for day in o.hours.keys.sorted() { let wd = cal.component(.weekday, from: day); if byDay[wd] == nil { byDay[wd] = o.hours[day] } }
        return ["label": .string(o.name), "from": .string(ymd(o.from)), "to": .string(ymd(o.to)), "ranges": rangesJSON(byDay)]
    }
    private func encodeFocus() -> RecordData { ["ranges": rangesJSON(focus)] }
    private func encodeSettings() -> RecordData {
        // pomodoro is one field: keep the laptop's other pomodoro settings as they are.
        var p = records.get("settings", "singleton")?.data["pomodoro"]?.object ?? ["work": .number(25), "short": .number(5), "long": .number(15), "longEvery": .number(4), "sound": .bool(true)]
        p["work"] = .number((pomodoroLength / 60).rounded())
        p["short"] = .number(Double(pomodoroShort)); p["long"] = .number(Double(pomodoroLong))
        p["longEvery"] = .number(Double(pomodoroEvery)); p["sound"] = .bool(pomodoroSound)
        return ["pomodoro": .object(p)]
    }

    /// Write the fields the user changed since the records were last read, and mark removed
    /// tasks, blocks and date hours deleted. Only what differs from last time is looked at closely.
    func reconcile() {
        guard !sampleMode else { return }
        // Stamps the UI doesn't set itself: when a task was finished, when a block was ticked.
        for (i, t) in tasks.enumerated() where t.done != (t.completedAt != nil) { tasks[i].completedAt = t.done ? Date() : nil }
        for (i, b) in blocks.enumerated() where b.done != (b.doneAt != nil) { blocks[i].doneAt = b.done ? Date() : nil }
        if shadow.isEmpty { writtenTasks = [:]; writtenBlocks = [:]; writtenHours = [:] }
        var here = Set<String>(minimumCapacity: shadow.count)
        // Last first: should an id ever be there twice, its last one counts.
        for t in tasks.reversed() where here.insert("tasks:\(t.id)").inserted && writtenTasks[t.id] != t {
            writeChanges("tasks", t.id, encode(t)); writtenTasks[t.id] = t
        }
        for b in blocks.reversed() where here.insert("blocks:\(b.id)").inserted && writtenBlocks[b.id] != b {
            writeChanges("blocks", b.id, encode(b)); writtenBlocks[b.id] = b
        }
        for o in dateHours.reversed() where here.insert("overrides:\(o.id)").inserted && writtenHours[o.id] != o {
            writeChanges("overrides", o.id, encode(o)); writtenHours[o.id] = o
        }
        here.formUnion(["focus:singleton", "settings:singleton"])
        writeChanges("focus", "singleton", encodeFocus())
        writeChanges("settings", "singleton", encodeSettings())
        let now = Stamp.nowISO()
        for key in shadow.keys where !here.contains(key) {
            let p = key.split(separator: ":", maxSplits: 1).map(String.init)
            records.write(p[0], p[1], ["deletedAt": .string(now)])
            shadow[key] = nil
            switch p[0] { case "tasks": writtenTasks[p[1]] = nil; case "blocks": writtenBlocks[p[1]] = nil; default: writtenHours[p[1]] = nil }
        }
    }
    private func writeChanges(_ kind: String, _ id: String, _ fields: RecordData) {
        let key = "\(kind):\(id)", old = shadow[key]
        // A new record: write all its fields except empty ones. One that was deleted and is back
        // (Undo): every field, and it's no longer deleted, or the next sync would drop it again.
        var patch = old == nil ? fields.filter { $0.value != .null } : fields.filter { k, v in old?[k] != v }
        if old == nil, records.get(kind, id)?.deleted == true { patch = fields; patch["deletedAt"] = .null }
        if !patch.isEmpty { records.write(kind, id, patch) }
        if old == nil || !patch.isEmpty { shadow[key] = fields }
    }

    // MARK: The timer (spec §6; the web's src/data/timer.ts)

    private var timerRec: RecordData { records.get("timer", "singleton")?.data ?? [:] }
    private func timerLengthMs(_ phase: String) -> Double {
        let min = phase == "short" ? Double(pomodoroShort) : phase == "long" ? Double(pomodoroLong) : pomodoroLength / 60
        return min * 60000
    }
    private func elapsedMs(_ t: RecordData, at now: Date = Date()) -> Double {
        let before = t["elapsedBeforeMs"]?.number ?? 0
        if t["pausedAt"]?.string != nil { return before }
        guard let s = Stamp.parse(t["phaseStartedAt"]?.string) else { return before }
        return before + max(0, now.timeIntervalSince(s) * 1000)
    }

    /// The app's timer fields, from the record.
    func loadTimer() {
        guard !sampleMode else { return }
        let t = timerRec
        let mode = t["mode"]?.string ?? "idle"
        guard mode != "idle" else { set(\.timerPhase, .idle); set(\.timerTask, nil); set(\.timerCourse, nil); set(\.timerSpace, nil); return }
        set(\.timerMode, mode)
        set(\.timerTask, t["taskId"]?.string)
        set(\.timerCourse, t["courseId"]?.string)
        set(\.timerSpace, t["spaceId"]?.string)
        set(\.timerRound, t["round"]?.int ?? 1)
        set(\.timerPhaseName, t["phase"]?.string ?? "work")
        let now = Date(), el = elapsedMs(t, at: now)
        let len = mode == "stopwatch" ? el : timerLengthMs(timerPhaseName)
        // The same moment worked out again comes out a hair off: not a change (it would start the
        // Live Activity and the reminders over at every sync).
        let started = now.addingTimeInterval(-el / 1000)
        if abs(started.timeIntervalSince(timerStarted)) > 0.01 { timerStarted = started }
        if t["pausedAt"]?.string != nil {
            set(\.timerElapsed, el / 1000)
            set(\.timerPhase, .paused); set(\.timerLeft, max(0, (len - el) / 1000))
        } else {
            // A running timer counts from its start; a plain one has no end.
            if timerPhase != .running { timerElapsed = el / 1000 }
            let ends = now.addingTimeInterval(max(0, (len - el) / 1000))
            if timerPhase != .running || mode != "stopwatch", abs(ends.timeIntervalSince(timerEnds)) > 0.01 { timerEnds = ends }
            set(\.timerPhase, .running)
        }
    }

    /// Opens a time entry on the timer's task, class or space; a timer on none of them saves nothing.
    private func openEntry(taskId: String?, courseId: String?, spaceId: String?, source: String, at: Date) -> JSON {
        let on: RecordData = taskId != nil ? ["taskId": .of(taskId)] : courseId != nil ? ["courseId": .of(courseId)] : spaceId != nil ? ["spaceId": .of(spaceId)] : [:]
        guard !on.isEmpty else { return .null }
        let id = UUID().uuidString.lowercased()
        records.write("entries", id, on.merging(["start": .string(localDTs(at)), "source": .string(source)]) { a, _ in a })
        return .string(id)
    }
    private func openEntry(for t: RecordData, at: Date) -> JSON {
        openEntry(taskId: t["taskId"]?.string, courseId: t["courseId"]?.string, spaceId: t["spaceId"]?.string,
                  source: t["mode"]?.string == "stopwatch" ? "timer" : "pomodoro", at: at)
    }
    private func closeEntry(_ id: String?, at: Date, completes: Bool = false, stamp: String? = nil) {
        guard let id, let e = records.get("entries", id), e.data["end"]?.string == nil else { return }
        // (Not a finished pomodoro: said outright, or a device that catches up late could make it one.)
        records.write("entries", id, ["end": .string(localDTs(at)), "completesPomodoro": completes ? .bool(true) : .null], at: stamp)
    }
    /// What a press changes, written with every other field of the timer as it stands. Each field
    /// keeps its own stamp, so a field left out could still be changed by a device that catches up
    /// late: a pause, say, would end up on the break that device went on to.
    private func press(_ t: RecordData, _ patch: RecordData) {
        var all: RecordData = [:]
        for f in ["mode", "taskId", "courseId", "spaceId", "phase", "round", "phaseStartedAt", "pausedAt", "elapsedBeforeMs", "entryId"] { all[f] = t[f] ?? .null }
        records.write("timer", "singleton", all.merging(patch) { _, new in new })
    }

    func timerStart(taskId: String?, courseId: String?, spaceId: String?, mode: String) {
        let t = timerRec, now = Date()
        // A task carries its own class; a class its space. Only the most specific is kept.
        let course = taskId == nil ? courseId : nil, space = taskId == nil && course == nil ? spaceId : nil
        if (t["mode"]?.string ?? "idle") != "idle" { closeEntry(t["entryId"]?.string, at: now) }
        let sameSet = t["mode"]?.string == "pomodoro" && mode == "pomodoro" && t["taskId"]?.string == taskId
            && t["courseId"]?.string == course && t["spaceId"]?.string == space
        records.write("timer", "singleton", [
            "mode": .string(mode), "taskId": .of(taskId), "courseId": .of(course), "spaceId": .of(space), "phase": .string("work"),
            "round": .number(Double(sameSet ? t["round"]?.int ?? 1 : 1)), "phaseStartedAt": .string(Stamp.nowISO()),
            "pausedAt": .null, "elapsedBeforeMs": .number(0),
            "entryId": openEntry(taskId: taskId, courseId: course, spaceId: space, source: mode == "stopwatch" ? "timer" : "pomodoro", at: now),
        ])
        loadTimer(); load()
    }
    func timerPause() {
        let t = timerRec, now = Date()
        guard (t["mode"]?.string ?? "idle") != "idle", t["pausedAt"]?.string == nil else { return }
        closeEntry(t["entryId"]?.string, at: now)
        press(t, ["pausedAt": .string(Stamp.nowISO()), "elapsedBeforeMs": .number(elapsedMs(t, at: now).rounded()), "entryId": .null])
        loadTimer(); load()
    }
    func timerResume() {
        let t = timerRec
        guard (t["mode"]?.string ?? "idle") != "idle", t["pausedAt"]?.string != nil else { return }
        let working = t["mode"]?.string == "stopwatch" || t["phase"]?.string == "work"
        press(t, ["pausedAt": .null, "phaseStartedAt": .string(Stamp.nowISO()),
                  "entryId": working ? openEntry(for: t, at: Date()) : .null])
        loadTimer(); load()
    }
    /// Skip the current break and start the next work phase now.
    func timerSkipBreak() {
        let t = timerRec
        guard t["mode"]?.string == "pomodoro", let phase = t["phase"]?.string, phase != "work" else { return }
        let round = t["round"]?.int ?? 1
        press(t, ["phase": .string("work"), "round": .number(Double(phase == "long" ? 1 : round + 1)),
                  "phaseStartedAt": .string(Stamp.nowISO()), "pausedAt": .null, "elapsedBeforeMs": .number(0),
                  "entryId": openEntry(for: t, at: Date())])
        loadTimer(); load()
    }
    func timerStop() {
        let t = timerRec
        guard (t["mode"]?.string ?? "idle") != "idle" else { timerPhase = .idle; return }
        closeEntry(t["entryId"]?.string, at: Date())
        records.write("timer", "singleton", ["mode": .string("idle"), "taskId": .null, "courseId": .null, "spaceId": .null, "phase": .null, "round": .null,
                                             "phaseStartedAt": .null, "pausedAt": .null, "elapsedBeforeMs": .null, "entryId": .null])
        loadTimer(); load()
    }

    /// A phase that has run out ends the same way on every device: a work phase closes its entry as
    /// a finished pomodoro and starts the break; a break ends paused, waiting for the next round.
    /// A device may notice late, before it has heard what was done on another one meanwhile: so the
    /// change is stamped right after the timer's last change known here, and anything pressed since,
    /// anywhere, wins over it.
    func advanceTimer() {
        guard !sampleMode else { return }
        closeLostEntries()
        let t = timerRec
        guard t["mode"]?.string == "pomodoro", t["pausedAt"]?.string == nil, let started = Stamp.parse(t["phaseStartedAt"]?.string) else { return }
        let phase = t["phase"]?.string ?? "work", len = timerLengthMs(phase)
        guard elapsedMs(t) >= len else { return }
        let endAt = started.addingTimeInterval((len - (t["elapsedBeforeMs"]?.number ?? 0)) / 1000)
        let endISO = Stamp.iso.string(from: endAt)
        let round = t["round"]?.int ?? 1
        let stamp = records.get("timer", "singleton")?.clock.values.max().flatMap(Stamp.justAfter)
        if phase == "work" {
            closeEntry(t["entryId"]?.string, at: endAt, completes: true, stamp: stamp)
            let every = pomodoroEvery
            records.write("timer", "singleton", ["phase": .string(round % max(1, every) == 0 ? "long" : "short"), "phaseStartedAt": .string(endISO),
                                                 "elapsedBeforeMs": .number(0), "entryId": .null], at: stamp)
            say("Pomodoro done. Take a break.")
            phaseSound(started)
        } else {
            records.write("timer", "singleton", ["phase": .string("work"), "round": .number(Double(phase == "long" ? 1 : round + 1)),
                                                 "phaseStartedAt": .string(endISO), "pausedAt": .string(endISO), "elapsedBeforeMs": .number(0), "entryId": .null], at: stamp)
            say("Break over")
            phaseSound(started)
        }
        loadTimer(); load()
    }
    private func phaseSound(_ started: Date) {
        guard pomodoroSound else { return }
        #if os(macOS)
        PhaseSound.ended(started) // once, though the window ends phases too
        #else
        AudioServicesPlayAlertSound(1005)
        #endif
    }

    /// Ends time entries left running that the timer no longer names (two devices changed it before
    /// hearing from each other), or they'd count forever. The same rule as the web's closeLostEntries.
    func closeLostEntries() {
        guard !sampleMode else { return }
        // (Run every tick: with nothing left running but the timer's own entry, it stops here.)
        let current = timerRec["entryId"]?.string
        guard entries.contains(where: { $0.end == nil && $0.id != current }) else { return }
        guard let timer = records.get("timer", "singleton"), let changed = timer.clock["entryId"], let changedAt = Stamp.parse(changed) else { return }
        let runs = records.live("entries").filter { ($0.data["source"]?.string ?? "manual") != "manual" && $0.data["start"]?.string != nil }
        var closed = false
        for e in runs where e.data["end"]?.string == nil && e.id != current {
            guard e.clock["end"] == nil, let opened = e.clock["start"], opened < changed, let stamp = Stamp.justAfter(opened),
                  let start = e.data["start"]?.string else { continue }
            var ends = [localDTs(changedAt)]
            if e.data["source"]?.string == "pomodoro", let s = parseLocalS(start) { ends.append(localDTs(s.addingTimeInterval(timerLengthMs("work") / 1000))) }
            ends += runs.filter { $0.id != e.id }.compactMap { $0.data["start"]?.string }.filter { $0 > start }
            records.write("entries", e.id, ["end": .string(max(ends.min()!, start))], at: stamp)
            closed = true
        }
        if closed { load() }
    }

    /// Time tracked on a task, and how many pomodoros it finished.
    /// Time tracked on a task, its subtasks' included (a parent's parts add up on it).
    func tracked(_ id: String) -> (minutes: Int, pomodoros: Int) {
        let ids = Set([id] + tasks.filter { $0.parentId == id }.map(\.id))
        let es = entries.filter { $0.taskId.map(ids.contains) ?? false }
        let secs = es.reduce(0.0) { $0 + max(0, ($1.end ?? Date()).timeIntervalSince($1.start)) }
        return (Int(secs / 60), es.filter(\.pomodoro).count)
    }
}
