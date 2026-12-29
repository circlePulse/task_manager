// Quick add: the web's parser (src/lib/parse.ts) in Swift, rule for rule, so a line reads the same on
// every client. It's checked against the shared cases in spec/fixtures/quick-add.json (see
// checkQuickAddFixtures below). Grammar:
//   due <date> [time] | due <time>      due date (a time alone is today)
//   do <date> [to <date>] [time]        do day(s); a time also makes a block ("do mon-wed", "do fri thru tue")
//   <date> <time> [length]              do day plus a block ("fri 7:30pm", "fri 7pm 30m", "3pm tomorrow", "fri at 7pm")
//   <time> [length]                     today plus a block ("call the dentist 3:30pm"; with am or pm)
//   for 30m | for 1h30m | for 90 min    how long it takes
//   every day | every 3 days | every mon wed fri | every 2 weeks | every month | every weekday
//                                       with a time, its usual time ("every day 4:30pm")
//   @ first                             an event (a routine if it repeats): "@ dentist thu 2pm"
//   <class alias> | #space | "quoted title"
// Dates: today, tomorrow, mon…sun, next fri, dec 16, december 16th, 12/16.
// Times: 7pm, 7:30pm, 7 pm, 19:30, noon, midnight, and ranges: 6-8pm, 6:30pm to 8pm, 11-1pm.
import Foundation

struct Parsed {
    var title = ""
    var spaceId: String?
    var courseId: String?
    var doDate: Date?
    var doEnd: Date?
    var due: Date?
    /// Whether the due date was given a time (without one it's due by the end of the day).
    var dueHasTime = false
    var blockStart: Date?
    var estimate: Int?
    /// The repeat rule ("FREQ=WEEKLY;BYDAY=MO,WE"), as the web stores it.
    var recurrence: String?
    /// A repeating task's usual time (minutes), from "every day 4:30pm" (the web's src/data/usual.ts).
    var usualAt: Int?
    /// A time was given with no day, so the day (doDate, blockStart) is today.
    var assumedToday = false
    /// Starts with "@": an event (a routine if it repeats), not a task.
    var event = false
    /// When its first time on the calendar starts: its block, or its usual time on its first day.
    var firstStart: Date? { blockStart ?? usualAt.flatMap { m in doDate.map { at($0, m) } } }
    /// The repeat in words, for showing.
    var repeats: String? { describeRepeat(recurrence, nil, doDate) }
}

/// What the parser needs to know: the spaces and classes to match.
struct QACtx {
    var spaces: [(id: String, name: String, tag: String)]
    var courses: [(id: String, alias: String, spaceId: String?, name: String)]
    @MainActor init(_ store: Store) {
        spaces = store.activeSpaces.map { ($0.id, $0.name, $0.tag) }
        courses = store.activeCourses.map { ($0.id, $0.alias, $0.spaceId, $0.name) }
    }
    init(spaces: [(id: String, name: String, tag: String)], courses: [(id: String, alias: String, spaceId: String?, name: String)]) { self.spaces = spaces; self.courses = courses }
}

// 0 = Sunday, as the web.
private let weekdayNums: [String: Int] = ["sun": 0, "sunday": 0, "mon": 1, "monday": 1, "tue": 2, "tues": 2, "tuesday": 2, "wed": 3, "weds": 3, "wednesday": 3,
                                          "thu": 4, "thur": 4, "thurs": 4, "thursday": 4, "fri": 5, "friday": 5, "sat": 6, "saturday": 6]
private let monthNums: [String: Int] = ["jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4, "may": 5,
                                        "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
                                        "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12]
private let rangeWords: Set<String> = ["to", "through", "thru", "until", "till", "-", "–"]
private let ruleCodes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]
private let literal = "\u{1}"

private func weekdayOf(_ d: Date) -> Int { cal.component(.weekday, from: d) - 1 }

/// The word at w[i], lowercased, without a trailing comma or full stop.
private func word(_ w: [String], _ i: Int) -> String? {
    guard i >= 0, i < w.count else { return nil }
    var t = w[i].lowercased()
    if t.hasSuffix(",") || t.hasSuffix(".") { t.removeLast() }
    return t
}

/// A month and day without a year: this year, or next year if that's more than 60 days ago.
private func resolveMonthDay(_ month: Int, _ day: Int, _ today: Date) -> Date? {
    let y = cal.component(.year, from: today)
    guard let cand = cal.date(from: DateComponents(year: y, month: month, day: day)) else { return nil }
    if daysBetween(cand, today) > 60 { return cal.date(from: DateComponents(year: y + 1, month: month, day: day)) }
    return cand
}

/// A date at w[i]: the day and how many words it used.
private func readDate(_ w: [String], _ i: Int, _ today: Date) -> (date: Date, used: Int)? {
    guard let t = word(w, i), !t.isEmpty else { return nil }
    if t == "today" || t == "tonight" { return (today, 1) }
    if ["tomorrow", "tmr", "tmrw", "tom"].contains(t) { return (addDays(today, 1), 1) }
    if t == "next", let n = word(w, i + 1), let wd = weekdayNums[n] {
        let diff = (wd - weekdayOf(today) + 7) % 7
        return (addDays(today, diff == 0 ? 7 : diff), 2)
    }
    if let wd = weekdayNums[t] { return (addDays(today, (wd - weekdayOf(today) + 7) % 7), 1) }
    if let m = monthNums[t] {
        guard let n = word(w, i + 1)?.replacing(/(st|nd|rd|th)$/, with: ""), n.wholeMatch(of: /\d{1,2}/) != nil, let d = Int(n),
              let date = resolveMonthDay(m, d, today) else { return nil }
        return (date, 2)
    }
    if let md = t.wholeMatch(of: /(\d{1,2})\/(\d{1,2})/), let m = Int(md.1), let d = Int(md.2), (1...12).contains(m), let date = resolveMonthDay(m, d, today) {
        return (date, 1)
    }
    return nil
}

/// A day on its own: "fri", "next mon", "dec 12", "3/14" (src/lib/when.ts readDay).
func readDay(_ text: String, _ today: Date) -> Date? {
    let w = text.split(separator: " ").map(String.init)
    return readDate(w, 0, startOfDay(today)).flatMap { $0.used == w.count ? $0.date : nil }
}

/// A time at w[i] ("7:30pm", "7pm", "7 pm", "19:30", "noon", "midnight"): minutes and words used.
private func readTime(_ w: [String], _ i: Int) -> (minutes: Int, used: Int)? {
    guard let t = word(w, i), !t.isEmpty else { return nil }
    if t == "noon" { return (720, 1) }
    if t == "midnight" { return (1439, 1) }
    var hour: Substring?, minute: Substring?, ampm: String?
    var used = 1
    if let m = t.wholeMatch(of: /(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)/) { hour = m.1; minute = m.2; ampm = String(m.3) }
    else if let m = t.wholeMatch(of: /(\d{1,2})(?::(\d{2}))?/), let next = word(w, i + 1), next.wholeMatch(of: /am|pm|a|p/) != nil {
        hour = m.1; minute = m.2; ampm = next; used = 2
    }
    if let hs = hour, var h = Int(hs), let ap = ampm {
        let min = minute.flatMap { Int($0) } ?? 0
        guard h >= 1, h <= 12, min <= 59 else { return nil }
        let pm = ap.hasPrefix("p")
        if h == 12 { h = pm ? 12 : 0 } else if pm { h += 12 }
        return (h * 60 + min, used)
    }
    if let m = t.wholeMatch(of: /([01]?\d|2[0-3]):([0-5]\d)/), let h = Int(m.1), let min = Int(m.2) { return (h * 60 + min, 1) }
    return nil
}

/// A time without am/pm at its end, or with it ("7", "7pm"): the am/pm part.
private func suffix(_ s: String) -> String { s.wholeMatch(of: /[\d:]+(am|pm|a|p)/).map { String($0.1) } ?? "" }

/// A time or a span of time: "7pm", "6:30-8:30pm", "6:30 - 8:30pm", "6pm to 8pm". A start without
/// am/pm takes the end's ("6-8pm" is 6 to 8 PM). Minutes, minutes long, and words used.
private func readTimeRange(_ w: [String], _ i: Int) -> (minutes: Int, length: Int?, used: Int)? {
    guard i >= 0, i < w.count else { return nil }
    func span(_ a: String, _ b: String) -> (s: Int, e: Int)? {
        guard let e = readTime([b], 0)?.minutes else { return nil }
        let bare = suffix(a).isEmpty
        let with = bare && !suffix(b).isEmpty ? readTime([a + suffix(b)], 0)?.minutes : nil
        guard var s = with.flatMap({ $0 < e ? $0 : nil }) ?? readTime([a], 0)?.minutes ?? with else { return nil }
        // "11-1pm": the start is the morning before.
        if s >= e, bare, s - 720 >= 0, s - 720 < e { s -= 720 }
        return e > s ? (s, e) : nil
    }
    let t = w[i].lowercased()
    if let m = t.wholeMatch(of: /([\d:]+(?:am|pm|a|p)?)[-–]([\d:]+(?:am|pm|a|p))/), let r = span(String(m.1), String(m.2)) { return (r.s, r.e - r.s, 1) }
    if i + 2 < w.count, rangeWords.contains(w[i + 1].lowercased()), t.wholeMatch(of: /[\d:]+(?:am|pm|a|p)?/) != nil, let r = span(t, w[i + 2].lowercased()) { return (r.s, r.e - r.s, 3) }
    return readTime(w, i).map { ($0.minutes, nil, $0.used) }
}

/// After these a time says something else: "ready before 5pm", "notes for the 3pm meeting".
private let notWhen: Set<String> = ["before", "after", "until", "till", "since", "for", "than", "the", "a", "my", "our"]
private func isAt(_ w: [String], _ i: Int) -> Bool { i < w.count && w[i].lowercased() == "at" }
/// Is the time that ends at w[k] written with am or pm? ("3a" and "18:10" could be anything.)
private func saysAmPm(_ w: [String], _ k: Int) -> Bool { k < w.count && w[k].lowercased().firstMatch(of: /(?:^|\d)(?:am|pm)[,.]?$/) != nil }

/// A time that doesn't follow a day: "3:30pm", "at 3pm", "from 3-4pm", "at noon". Its day may come
/// after it ("3pm tomorrow", "3pm on fri"). In a task it needs am or pm, so "problem 3a" and "18:10"
/// stay in the title; an event (`loose`) takes any time.
private func readLooseTime(_ w: [String], _ i: Int, _ today: Date, loose: Bool) -> (minutes: Int, length: Int?, date: Date?, used: Int)? {
    let lead = ["at", "from"].contains(w[i].lowercased()) ? 1 : 0
    guard let tm = readTimeRange(w, i + lead) else { return nil }
    let used = lead + tm.used
    if !loose {
        if i > 0, notWhen.contains(w[i - 1].lowercased()) { return nil }
        let atNoon = lead == 1 && ["noon", "midnight"].contains(word(w, i + 1) ?? "")
        guard atNoon || saysAmPm(w, i + used - 1) else { return nil }
    }
    let on = i + used < w.count && w[i + used].lowercased() == "on" ? 1 : 0
    let d = readDate(w, i + used + on, today)
    return (tm.minutes, tm.length, d?.date, used + (d.map { on + $0.used } ?? 0))
}

private let hourUnits: Set<String> = ["h", "hr", "hrs", "hour", "hours"]
private let minuteUnits: Set<String> = ["m", "min", "mins", "minute", "minutes"]

/// One amount and its unit: "90m", "1.5h", or as two words, "90 min", "2 hours".
private func readAmount(_ w: [String], _ i: Int) -> (n: Double, hours: Bool, used: Int)? {
    guard i < w.count else { return nil }
    let t = w[i].lowercased()
    let amount: Substring, unit: Substring
    var used = 1
    if let m = t.wholeMatch(of: /(\d+(?:\.\d+)?)([a-z]+)/) { amount = m.1; unit = m.2 }
    else if t.wholeMatch(of: /\d+(?:\.\d+)?/) != nil, i + 1 < w.count, w[i + 1].lowercased().wholeMatch(of: /[a-z]+/) != nil { amount = Substring(t); unit = Substring(w[i + 1].lowercased()); used = 2 }
    else { return nil }
    let hours = hourUnits.contains(String(unit))
    guard hours || minuteUnits.contains(String(unit)), let n = Double(amount) else { return nil }
    return (n, hours, used)
}

/// A length at w[i]: "30m", "90 min", "1h", "1.5h", "2 hours", "1h30m", "1h30", "1h 30m", "1 hour 30 minutes".
private func readLength(_ w: [String], _ i: Int) -> (minutes: Int, used: Int)? {
    guard i < w.count else { return nil }
    if let m = w[i].lowercased().wholeMatch(of: /(\d+)(?:h|hrs?|hours?)(\d{1,2})(?:m|mins?|minutes?)?/), let h = Int(m.1), let min = Int(m.2) {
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

/// "every …" at w[i] (src/lib/repeat.ts readRepeat): the rule and how many words it used.
private func readRepeat(_ w: [String], _ i: Int) -> (rule: String, used: Int)? {
    // Only "every …": words like "weekly" stay in titles ("Weekly review").
    guard word(w, i) == "every", let w1 = word(w, i + 1) else { return nil }
    switch w1 {
    case "day": return ("FREQ=DAILY", 2)
    case "week": return ("FREQ=WEEKLY", 2)
    case "month": return ("FREQ=MONTHLY", 2)
    case "weekday", "weekdays": return ("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", 2)
    default: break
    }
    if let n = Int(w1) ?? (w1 == "other" ? 2 : nil) {
        guard (1...365).contains(n), let unit = word(w, i + 2) else { return nil }
        for (names, freq) in [(["day", "days"], "DAILY"), (["week", "weeks"], "WEEKLY"), (["month", "months"], "MONTHLY")] where names.contains(unit) {
            return (n == 1 ? "FREQ=\(freq)" : "FREQ=\(freq);INTERVAL=\(n)", 3)
        }
        return nil
    }
    // every mon wed fri / every mon, thu / every tue and thu
    var days: [Int] = []
    var k = 1
    while let x = word(w, i + k) {
        if x == "and" || x == "&" { k += 1; continue }
        let parts = x.split(whereSeparator: { $0 == "," || $0 == "/" }).map(String.init)
        guard !parts.isEmpty, parts.allSatisfy({ weekdayNums[$0] != nil }) else { break }
        for p in parts where !days.contains(weekdayNums[p]!) { days.append(weekdayNums[p]!) }
        k += 1
    }
    while k > 1, let x = word(w, i + k - 1), x == "and" || x == "&" { k -= 1 }
    guard !days.isEmpty else { return nil }
    return ("FREQ=WEEKLY;BYDAY=" + days.sorted().map { ruleCodes[$0] }.joined(separator: ","), k)
}

/// A weekly or monthly rule without its day takes it from the do day ("every week" = that weekday).
private func anchorRule(_ rule: String, _ doDate: Date) -> String {
    if rule.hasPrefix("FREQ=WEEKLY"), !rule.contains("BYDAY") { return rule + ";BYDAY=" + ruleCodes[weekdayOf(doDate)] }
    if rule.hasPrefix("FREQ=MONTHLY"), !rule.contains("BYMONTHDAY") { return rule + ";BYMONTHDAY=\(cal.component(.day, from: doDate))" }
    return rule
}

/// A space by what's typed after #: its tag, its name run together, or its initials.
private func matchSpace(_ tag: String, _ spaces: [(id: String, name: String, tag: String)]) -> String? {
    guard !tag.isEmpty else { return nil }
    return spaces.first { s in
        let words = s.name.lowercased().split(whereSeparator: { !($0.isLetter || $0.isNumber) }).map(String.init)
        return [s.tag, words.joined(), String(words.compactMap(\.first))].contains { $0.hasPrefix(tag) }
    }?.id
}

/// Lowercase, without accents or ʿ ʾ and apostrophes, as the web's `fold` (src/lib/search.ts).
func foldText(_ s: String) -> String {
    s.folding(options: [.diacriticInsensitive], locale: nil).filter { !"\u{02BB}\u{02BC}\u{02BD}\u{02BE}\u{02BF}\u{2018}\u{2019}'".contains($0) }.lowercased()
}
private func foldWords(_ s: String) -> [String] { foldText(s).split(whereSeparator: \.isWhitespace).map(String.init) }

/// A class written out by its full name at w[i], ignoring case, accents and a trailing comma.
private func classByName(_ w: [String], _ i: Int, _ names: [((id: String, alias: String, spaceId: String?, name: String), [String])]) -> (id: String, spaceId: String?, used: Int)? {
    for (c, words) in names where i + words.count <= w.count {
        let ok = words.indices.allSatisfy { k in
            var t = w[i + k]
            if t.hasSuffix(",") || t.hasSuffix(".") { t.removeLast() }
            return foldText(t) == words[k]
        }
        if ok { return (c.id, c.spaceId, words.count) }
    }
    return nil
}

/// Capitalise the first letter, looking past a leading ʿ, ʾ, quote or bracket ("ʿaqīdah" becomes "ʿAqīdah").
func capitalizeTitle(_ s: String) -> String {
    guard let i = s.firstIndex(where: { !"\u{02BE}\u{02BF}\u{02BB}\u{2018}\u{2019}'\"([".contains($0) }), s[i].isLowercase else { return s }
    return s.replacingCharacters(in: i...i, with: s[i].uppercased())
}

@MainActor func parseQuickAdd(_ input: String, store: Store, today: Date = startOfDay(Date())) -> Parsed {
    parseWithMarks(input, ctx: QACtx(store), today: today).parsed
}

/// What a stretch of the typed text was read as, for colouring it as the laptop does.
enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }
struct QAMark { var range: Range<String.Index>; var kind: MarkKind }

/// Words that only steer the reading ("do", "due", "every"…); they're coloured as keywords.
private let keywords: Set<String> = Set(["due", "by", "do", "for", "every", "and", "&"]).union(rangeWords)

@MainActor func parseWithMarks(_ input: String, store: Store, today: Date = startOfDay(Date())) -> (parsed: Parsed, marks: [QAMark]) {
    parseWithMarks(input, ctx: QACtx(store), today: today)
}

func parseWithMarks(_ input: String, ctx: QACtx, today: Date) -> (parsed: Parsed, marks: [QAMark]) {
    // "@" first: an event.
    if let a = input.firstIndex(where: { !$0.isWhitespace }), input[a] == "@" {
        let after = input.index(after: a)
        var r = parseText(input[after...], ctx: ctx, today: today, isEvent: true)
        r.parsed.event = true
        r.marks.insert(QAMark(range: a..<after, kind: .key), at: 0)
        return r
    }
    return parseText(input[...], ctx: ctx, today: today)
}

private func parseText(_ input: Substring, ctx: QACtx, today: Date, isEvent: Bool = false, looseTimes: Bool = true) -> (parsed: Parsed, marks: [QAMark]) {
    var p = Parsed()
    var title: [String] = []
    var marks: [QAMark] = []
    // Words; a "quoted phrase" (straight or curly quotes) is one word that can only be title.
    var w: [String] = []
    var ranges: [Range<String.Index>] = []
    for m in input.matches(of: /["“”]([^"“”]*)["“”]|\S+/) {
        if let q = m.1 {
            let t = q.trimmingCharacters(in: .whitespaces)
            if t.isEmpty { continue }
            w.append(literal + t)
        } else { w.append(String(m.0)) }
        ranges.append(m.range)
    }
    func mark(_ from: Int, _ n: Int, _ kind: MarkKind) {
        for k in from..<min(from + n, w.count) {
            let low = w[k].lowercased()
            marks.append(QAMark(range: ranges[k], kind: keywords.contains(low) ? .key : kind))
        }
    }
    var blockTime: Int?
    var blockMinutes: Int?
    var firstQuoted = false
    /// A day left in the title ("monday meeting notes").
    var dayInTitle = false
    let names = ctx.courses.map { c in (c, foldWords(c.name)) }.filter { !$0.1.isEmpty }.sorted { $0.1.count > $1.1.count }
    var i = 0
    while i < w.count {
        let raw = w[i]
        let low = raw.lowercased()

        // due <date> [time] | due <time>
        if low == "due" || low == "by", i + 1 < w.count {
            if let d = readDate(w, i + 1, today) {
                let lead = isAt(w, i + 1 + d.used) ? 1 : 0
                let tm = readTime(w, i + 1 + d.used + lead)
                p.due = at(d.date, tm?.minutes ?? 1439); p.dueHasTime = tm != nil
                let n = 1 + d.used + (tm.map { lead + $0.used } ?? 0)
                mark(i, n, .due); i += n; continue
            }
            // A time alone is today's, unless its day comes after it ("due 5pm tomorrow").
            let lead = isAt(w, i + 1) ? 1 : 0
            if let tm = readTime(w, i + 1 + lead), low == "due" || saysAmPm(w, i + lead + tm.used) {
                let day = readDate(w, i + 1 + lead + tm.used, today)
                p.due = at(day?.date ?? today, tm.minutes); p.dueHasTime = true
                let n = 1 + lead + tm.used + (day?.used ?? 0)
                mark(i, n, .due); i += n; continue
            }
        }

        // do <date> [to <date>] [time]
        if low == "do", i + 1 < w.count {
            var j = i + 1
            var first: Date?, last: Date?
            if let dash = w[j].lowercased().wholeMatch(of: /([a-z]+)[-–]([a-z]+)/),
               let a = readDate([String(dash.1)], 0, today), let b = readDate([String(dash.2)], 0, today) {
                first = a.date; last = b.date; j += 1
            } else if let d = readDate(w, j, today) {
                first = d.date; j += d.used
                if let r = word(w, j), rangeWords.contains(r), let e = readDate(w, j + 1, today) { last = e.date; j += 1 + e.used }
            }
            if let first {
                p.doDate = first
                // "fri-mon": a weekday before the start means the next one after it.
                while let l = last, l < first { last = addDays(l, 7) }
                if let l = last, l > first { p.doEnd = l }
                let lead = isAt(w, j) ? 1 : 0
                if let tm = readTimeRange(w, j + lead) { blockTime = tm.minutes; blockMinutes = tm.length ?? blockMinutes; j += lead + tm.used }
                mark(i, j - i, .when); i = j; continue
            }
        }

        // every day | every 3 days | every mon wed fri | every month
        if p.recurrence == nil, let rep = readRepeat(w, i) {
            p.recurrence = rep.rule; mark(i, rep.used, .repeats); i += rep.used; continue
        }

        // a time after a repeat: its usual time ("every day 4:30pm", "every tue at 6-8pm")
        if p.recurrence != nil, blockTime == nil {
            let lead = low == "at" ? 1 : 0
            if let tm = readTimeRange(w, i + lead) {
                blockTime = tm.minutes; blockMinutes = tm.length ?? blockMinutes
                mark(i, lead + tm.used, .repeats); i += lead + tm.used; continue
            }
        }

        // for 30m | for 1h30m | for 1h 30m | for 90 min
        if low == "for", let len = readLength(w, i + 1) {
            blockMinutes = len.minutes; mark(i, 1 + len.used, .length); i += 1 + len.used; continue
        }

        // a bare <date> <time>: do day plus a block
        if let d = readDate(w, i, today) {
            let lead = isAt(w, i + d.used) ? 1 : 0
            if let tm = readTimeRange(w, i + d.used + lead) {
                p.doDate = d.date; blockTime = tm.minutes; blockMinutes = tm.length ?? blockMinutes
                let n = d.used + lead + tm.used
                mark(i, n, .when); i += n; continue
            }
        }

        // a time with no day before it: today, or the day right after it ("call 3:30pm", "gym 7pm fri")
        if looseTimes, blockTime == nil, p.recurrence == nil, let tm = readLooseTime(w, i, today, loose: isEvent) {
            blockTime = tm.minutes; blockMinutes = tm.length ?? blockMinutes
            if let d = tm.date { p.doDate = d }
            mark(i, tm.used, .when); i += tm.used; continue
        }

        // a bare length right after a block time: "fri 7pm 30m"
        if blockTime != nil, blockMinutes == nil, let len = readLength(w, i) {
            blockMinutes = len.minutes; mark(i, len.used, .length); i += len.used; continue
        }

        // #space
        if raw.hasPrefix("#"), raw.count > 1, let id = matchSpace(String(low.dropFirst()), ctx.spaces) {
            p.spaceId = id; mark(i, 1, .space); i += 1; continue
        }

        // a class by its full name ("intermediate programming", "ICS 33"), longest name first
        if p.courseId == nil, let hit = classByName(w, i, names) {
            p.courseId = hit.id; p.spaceId = hit.spaceId; mark(i, hit.used, .cls); i += hit.used; continue
        }

        // a class alias (the first class with it wins)
        if p.courseId == nil, let c = ctx.courses.first(where: { $0.alias.lowercased() == low }) {
            p.courseId = c.id; p.spaceId = c.spaceId; mark(i, 1, .cls); i += 1; continue
        }

        // A keyword still being typed ("do", "due" at the end) waits for what comes next instead
        // of becoming the title.
        if i == w.count - 1, ["do", "due", "by", "for", "every"].contains(low) { mark(i, 1, .key); i += 1; continue }

        if raw.hasPrefix(literal) { mark(i, 1, .quote) }
        if readDate(w, i, today) != nil { dayInTitle = true }
        if title.isEmpty { firstQuoted = raw.hasPrefix(literal) }
        title.append(raw.hasPrefix(literal) ? String(raw.dropFirst()) : raw)
        i += 1
    }

    // A repeating task starts on its first scheduled day; "every week" means the do day's weekday.
    if let r = p.recurrence {
        if p.doDate == nil { p.doDate = firstOccurrence(r, nil, from: today) }
        p.recurrence = anchorRule(r, p.doDate!)
    }
    p.estimate = blockMinutes
    if let bt = blockTime {
        if p.recurrence != nil { p.usualAt = bt } else {
            if p.doDate == nil {
                // A day elsewhere in the title may be the one meant ("tomorrow call home 3pm"): don't guess today.
                if dayInTitle, !isEvent { return parseText(input, ctx: ctx, today: today, looseTimes: false) }
                p.doDate = today; p.assumedToday = true
            }
            p.blockStart = at(p.doDate!, bt)
        }
    }

    let t = title.joined(separator: " ")
    // A title that starts with a quoted phrase stays exactly as typed.
    p.title = firstQuoted ? t : capitalizeTitle(t)
    return (p, marks)
}

/// What the word being typed could become, as the laptop offers (src/lib/suggest.ts): class aliases,
/// #spaces, days after do/due, schedules after every, lengths after for.
struct Suggestion: Hashable { var insert: String; var detail: String; var kind: MarkKind = .cls; var replaceWords = 1 }

private let repeatSuggestions: [(String, String)] = [
    ("day", "Every day"), ("weekday", "Monday to Friday"), ("week", "Weekly, on the do day"), ("month", "Monthly, on the do day"),
    ("2 days", "Every other day"), ("3 days", "Every 3 days"), ("mon wed fri", "Mon, Wed, Fri"), ("tue thu", "Tue, Thu"), ("2 weeks", "Every other week"),
]
private let lengthSuggestions: [(String, String)] = [("15m", "15 minutes"), ("30m", "30 minutes"), ("45m", "45 minutes"), ("1h", "1 hour"), ("1.5h", "1½ hours"), ("2h", "2 hours"), ("3h", "3 hours")]
private func fold(_ s: String) -> String { s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased() }

@MainActor func suggest(_ text: String, store: Store, today: Date = startOfDay(Date())) -> [Suggestion] {
    if text.filter({ "\"“”".contains($0) }).count % 2 == 1 { return [] }
    let parts = text.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
    let word = (parts.last ?? "").lowercased()
    let prev = parts.dropLast().last { !$0.isEmpty }?.lowercased() ?? ""
    if word.hasPrefix("#") {
        let q = String(word.dropFirst())
        return store.activeSpaces.filter { q.isEmpty || $0.tag.hasPrefix(q) || fold($0.name).hasPrefix(q) }
            .filter { "#" + $0.tag != word || store.activeSpaces.count > 1 }
            .map { Suggestion(insert: "#" + $0.tag, detail: $0.name, kind: .space) }
    }
    if ["do", "due", "by"].contains(prev) {
        let kind: MarkKind = prev == "do" ? .when : .due
        func label(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day()) + (sameDay(d, today) ? " · today" : "") }
        var opts: [(String, Date)] = [("today", today), ("tomorrow", addDays(today, 1))]
        for k in 2...7 { let d = addDays(today, k); opts.append((["sun", "mon", "tue", "wed", "thu", "fri", "sat"][weekdayOf(d)], d)) }
        return opts.filter { $0.0.hasPrefix(word) && $0.0 != word }.map { Suggestion(insert: $0.0, detail: label($0.1), kind: kind) }
    }
    if prev == "every" { return repeatSuggestions.filter { $0.0.hasPrefix(word) && $0.0 != word }.map { Suggestion(insert: $0.0, detail: $0.1, kind: .repeats) } }
    if prev == "for" { return lengthSuggestions.filter { $0.0.hasPrefix(word) && $0.0 != word }.map { Suggestion(insert: $0.0, detail: $0.1, kind: .length) } }
    guard let c0 = word.first, !"\"“”".contains(c0) else { return [] }
    // A word starting with a digit is only a class when an alias starts that way ("33"): otherwise
    // it's a length or a time being typed.
    if c0.isNumber && !store.activeCourses.contains(where: { $0.alias.lowercased().hasPrefix(word) }) { return [] }
    func named(_ c: Course, words: Int = 1) -> Suggestion {
        Suggestion(insert: c.name, detail: c.alias + (store.space(c.spaceId).map { " · \($0.name)" } ?? ""), kind: .cls, replaceWords: words)
    }

    // A class name typed over several words ("intermediate pro"): the longest run of words up to
    // the cursor that starts a class's name, or one of its words. Taking it puts the whole name in.
    let typed = text.split(whereSeparator: \.isWhitespace).map(String.init)
    if !text.hasSuffix(" ") {
        for k in stride(from: min(4, typed.count), through: 2, by: -1) {
            let phrase = foldText(typed.suffix(k).joined(separator: " "))
            let hits = store.activeCourses.filter { c in let n = foldText(c.name); return n != phrase && (n.hasPrefix(phrase) || n.contains(" " + phrase)) }
            if !hits.isEmpty { return hits.prefix(6).map { named($0, words: k) } }
        }
    }

    var seen = Set<String>()
    var hits: [Suggestion] = []
    for c in store.activeCourses {
        let alias = c.alias.lowercased()
        if seen.contains(alias) { continue }
        let byAlias = alias.hasPrefix(word)
        // By any word of its name ("prog" finds Intermediate Programming).
        let byName = foldText(c.name).split(whereSeparator: { !($0.isLetter || $0.isNumber) }).contains { $0.hasPrefix(foldText(word)) }
        guard byAlias || byName else { continue }
        seen.insert(alias)
        let sp = store.space(c.spaceId)
        hits.append(Suggestion(insert: alias, detail: c.name + (sp.map { " · \($0.name)" } ?? ""), kind: .cls))
        // Found by its name: offer the full name too, after the aliases.
        if !byAlias && foldText(c.name) != foldText(word) { hits.append(named(c)) }
    }
    // Aliases that start with the word first, shortest first; full names last.
    func rank(_ s: Suggestion) -> Int { s.insert.hasPrefix(word) ? 0 : s.insert == s.insert.lowercased() ? 1 : 2 }
    hits.sort { rank($0) != rank($1) ? rank($0) < rank($1) : $0.insert.count < $1.insert.count }
    // The word already is the only match: it's been read, nothing to add.
    if hits.count == 1 && hits[0].insert == word { return [] }
    return hits
}

/// Put a suggestion in place of the last word (or the last few, for a class name typed over several).
func applySuggestion(_ text: String, _ s: Suggestion) -> String {
    var parts = text.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
    if parts.isEmpty { parts = [""] }
    let n = min(max(1, s.replaceWords), parts.count)
    parts.removeLast(n)
    parts.append(s.insert)
    return parts.joined(separator: " ") + " "
}

#if DEBUG
/// Runs the shared quick-add cases (spec/fixtures/quick-add.json) through this parser and prints
/// each mismatch. Simulator only: `-checkFixtures <path to the json>`; the app quits afterwards.
func checkQuickAddFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path),
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let c = json["context"] as? [String: Any], let cases = json["cases"] as? [[String: Any]],
          let todayS = c["today"] as? String, let today = parseYMD(todayS) else { print("FIXTURES: can't read \(path)"); exit(1) }
    let spaces = (c["spaces"] as? [[String: String]] ?? []).map { s -> (id: String, name: String, tag: String) in
        let words = s["name"]!.lowercased().split(whereSeparator: { !($0.isLetter || $0.isNumber) }).map(String.init)
        let joined = words.joined()
        return (s["id"]!, s["name"]!, joined.count <= 12 ? joined : words[0])
    }
    let courses = (c["courses"] as? [[String: String]] ?? []).map { (id: $0["id"]!, alias: $0["alias"]!, spaceId: $0["spaceId"], name: $0["name"]!) }
    let ctx = QACtx(spaces: spaces, courses: courses)
    let def = c["defaultBlockMinutes"] as? Int ?? 60
    func dt(_ d: Date) -> String { "\(ymd(d))T" + String(format: "%02d:%02d", minutesOf(d) / 60, minutesOf(d) % 60) }
    var failed = 0
    for k in cases {
        let input = k["input"] as! String
        let exp = k["expect"] as! [String: Any]
        let p = parseWithMarks(input, ctx: ctx, today: today).parsed
        var got: [String: Any] = ["title": p.title]
        if let v = p.courseId { got["courseId"] = v }
        if let v = p.spaceId { got["spaceId"] = v }
        if let v = p.doDate { got["doDate"] = ymd(v) }
        if let v = p.doEnd { got["doEnd"] = ymd(v) }
        if let v = p.due { got["dueAt"] = p.dueHasTime ? dt(v) : ymd(v) }
        if let v = p.recurrence { got["recurrence"] = v }
        if let v = p.estimate { got["estimate"] = v }
        if let v = p.usualAt { got["usualAt"] = String(format: "%02d:%02d", v / 60, v % 60) }
        if p.event { got["event"] = true }
        if p.assumedToday { got["assumedToday"] = true }
        if let s = p.blockStart {
            let end = min(minutesOf(s) + (p.estimate ?? def), 1439)
            got["block"] = ["start": dt(s), "end": dt(at(s, end))]
        }
        if !NSDictionary(dictionary: got).isEqual(to: exp) { failed += 1; print("FIXTURE FAIL: \(input)\n  want \(exp)\n  got  \(got)") }
    }
    print("FIXTURES: \(cases.count - failed)/\(cases.count) passed")
    exit(failed == 0 ? 0 : 1)
}
#endif
