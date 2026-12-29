// Local dates and times as the records keep them ("YYYY-MM-DD", "YYYY-MM-DDTHH:MM", with or without
// seconds; wall-clock, no zone). Reading every record means reading thousands of these, and
// DateFormatter took nearly all of that time, so the usual shape is read and written digit by digit.
// Anything else still goes to the formatter.
import Foundation

private let posix = Locale(identifier: "en_US_POSIX")
private func formatter(_ f: String) -> DateFormatter { let d = DateFormatter(); d.locale = posix; d.calendar = Calendar(identifier: .gregorian); d.timeZone = .current; d.dateFormat = f; return d }
nonisolated(unsafe) private let ymdF = formatter("yyyy-MM-dd")
nonisolated(unsafe) private let dtF = formatter("yyyy-MM-dd'T'HH:mm")
nonisolated(unsafe) private let dtsF = formatter("yyyy-MM-dd'T'HH:mm:ss")
/// The records' calendar, whichever one the phone shows.
private let gregorian: Calendar = { var c = Calendar(identifier: .gregorian); c.locale = posix; c.timeZone = .current; return c }()

/// The first `n` characters (10, 16 or 19) as a date, when they have exactly that shape and name a
/// real day and time. A time the clocks skip in spring is the one after it, as on the web.
private func quickDate(_ s: String, _ n: Int) -> Date? {
    var v = (0, 0, 0, 0, 0, 0), i = 0
    for c in s.utf8.prefix(n) {
        switch i {
        case 4, 7: if c != 45 { return nil }           // -
        case 10: if c != 84 { return nil }             // T
        case 13, 16: if c != 58 { return nil }         // :
        default:
            guard c >= 48, c <= 57 else { return nil }
            let d = Int(c) - 48
            switch i {
            case 0...3: v.0 = v.0 * 10 + d
            case 5, 6: v.1 = v.1 * 10 + d
            case 8, 9: v.2 = v.2 * 10 + d
            case 11, 12: v.3 = v.3 * 10 + d
            case 14, 15: v.4 = v.4 * 10 + d
            default: v.5 = v.5 * 10 + d
            }
        }
        i += 1
    }
    let leap = (v.0 % 4 == 0 && v.0 % 100 != 0) || v.0 % 400 == 0
    let last = v.1 == 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].contains(v.1) ? 30 : 31
    guard i == n, v.0 >= 1900, (1...12).contains(v.1), v.2 >= 1, v.2 <= last, v.3 < 24, v.4 < 60, v.5 < 60 else { return nil }
    return gregorian.date(from: DateComponents(year: v.0, month: v.1, day: v.2, hour: v.3, minute: v.4, second: v.5))
}

/// The other way: `n` characters of "YYYY-MM-DDTHH:MM:SS".
private func quickString(_ d: Date, _ n: Int) -> String? {
    let c = gregorian.dateComponents(n == 10 ? [.era, .year, .month, .day] : [.era, .year, .month, .day, .hour, .minute, .second], from: d)
    guard c.era == 1, let y = c.year, y >= 1900, y <= 9999, let mo = c.month, let day = c.day else { return nil }
    var out: [UInt8] = []
    out.reserveCapacity(n)
    func two(_ x: Int) { out.append(UInt8(48 + x / 10)); out.append(UInt8(48 + x % 10)) }
    two(y / 100); two(y % 100); out.append(45); two(mo); out.append(45); two(day)
    if n > 10 { out.append(84); two(c.hour ?? 0); out.append(58); two(c.minute ?? 0) }
    if n > 16 { out.append(58); two(c.second ?? 0) }
    return String(decoding: out, as: UTF8.self)
}

func ymd(_ d: Date) -> String { quickString(d, 10) ?? ymdF.string(from: d) }
func localDT(_ d: Date) -> String { quickString(d, 16) ?? dtF.string(from: d) }
func localDTs(_ d: Date) -> String { quickString(d, 19) ?? dtsF.string(from: d) }
func parseYMD(_ s: String?) -> Date? {
    guard let s else { return nil }
    if let d = quickDate(s, 10) { return d }
    return s.count >= 10 ? ymdF.date(from: String(s.prefix(10))) : nil
}
/// A local datetime, with or without seconds; a bare date is midnight.
func parseLocal(_ s: String?) -> Date? {
    guard let s else { return nil }
    if s.utf8.count == 10 { return quickDate(s, 10) ?? ymdF.date(from: s) }
    return quickDate(s, 16) ?? dtF.date(from: String(s.prefix(16)))
}
/// With its seconds, when it has them (tracked time).
func parseLocalS(_ s: String?) -> Date? {
    guard let s, s.utf8.count >= 19 else { return parseLocal(s) }
    return quickDate(s, 19) ?? dtsF.date(from: String(s.prefix(19)))
}

#if DEBUG
/// Reads and writes as DateFormatter does, over years of days and odd values. What differs, if anything.
func checkLocalDates() -> [String] {
    var bad: [String] = []
    var d = gregorian.date(from: DateComponents(year: 2019, month: 12, day: 30, hour: 12))!
    for i in 0..<4400 {
        let x = d.addingTimeInterval(Double(i * 7919 % 86400))
        if ymd(x) != ymdF.string(from: x) { bad.append("ymd \(x)") }
        if localDT(x) != dtF.string(from: x) { bad.append("localDT \(x)") }
        if localDTs(x) != dtsF.string(from: x) { bad.append("localDTs \(x)") }
        // (Left out: the hour the clocks skip, nil to the formatter, and the one they repeat, where
        // this takes the first, as the web does.)
        if [-3600.0, 3600].contains(where: { dtF.string(from: x.addingTimeInterval($0)) == dtF.string(from: x) }) { d = gregorian.date(byAdding: .day, value: 1, to: d)!; continue }
        let a = ymdF.string(from: x), b = dtF.string(from: x), c = dtsF.string(from: x)
        if let want = ymdF.date(from: a), parseYMD(a) != want || parseLocal(a) != want { bad.append("parse \(a)") }
        if let want = dtF.date(from: b), parseLocal(b) != want || parseLocal(b + ":07.123Z") != want { bad.append("parse \(b)") }
        if let want = dtsF.date(from: c), parseLocalS(c) != want { bad.append("parse \(c)") }
        d = gregorian.date(byAdding: .day, value: 1, to: d)!
    }
    for s in ["", "2026", "2026-02-30", "2026-13-01", "2027-02-29", "2026-00-10", "someday...", "2026-12-28T24:00", "2026-12-28T10:60", "2026-12-28 10:30", "2026/12/28"] {
        if parseYMD(s) != (s.count >= 10 ? ymdF.date(from: String(s.prefix(10))) : nil) { bad.append("parseYMD odd \(s)") }
        if parseLocal(s) != (s.count == 10 ? ymdF.date(from: s) : dtF.date(from: String(s.prefix(16)))) { bad.append("parseLocal odd \(s)") }
    }
    return bad
}
#endif
