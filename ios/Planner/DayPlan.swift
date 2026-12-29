// What a day's strip shows, over the hours (the iPhone's DayStrip, the Mac's quick box): the
// multi-day bars, the day's tasks without a time, what's due, and how much is left to place
// against the focus time still free.
import Foundation

struct DayPlan {
    var spans: [PTask] = []
    /// The day's tasks without a time.
    var chips: [PTask] = []
    var due: [PTask] = []
    /// Minutes still to place, and focus minutes still free.
    var toPlace = 0
    var free = 0
    var past = false
    /// More to place than focus time left: shown in red.
    var over: Bool { toPlace > free && free > 0 }
    /// "3h 45m to place · 45m free".
    var line: String { [toPlace > 0 ? "\(fmtMinutes(toPlace)) to place" : "", past ? "" : "\(fmtMinutes(free)) free"].filter { !$0.isEmpty }.joined(separator: " · ") }
    var isEmpty: Bool { spans.isEmpty && chips.isEmpty && due.isEmpty && toPlace == 0 }
}

extension Store {
    func dayPlan(_ day: Date, allSpaces: Bool = false) -> DayPlan {
        let d = startOfDay(day), today = startOfDay(Date())
        let inSpace = { (t: PTask) in allSpaces || self.filter == nil || t.spaceId == self.filter }
        var p = DayPlan(past: d < today)
        p.spans = tasks.filter { t in
            !t.done && t.isMultiDay && inSpace(t) && t.doDate.map { startOfDay($0) <= d } == true && t.doEnd.map { startOfDay($0) >= d } == true
        }.sorted { ($0.doDate ?? d) < ($1.doDate ?? d) }
        let listed = dayLists(d, allSpaces: allSpaces).todo.map(\.task)
        // Repeats show on days after today only with Show on days ahead; multi-day ones are bars.
        p.chips = listed.filter { $0.kind != .span && !($0.kind == .repeating && !$0.showAhead && d > today) }
        p.due = tasks.filter { t in !t.done && inSpace(t) && t.due.map { sameDay($0, d) } == true }.sorted { ($0.due ?? d) < ($1.due ?? d) }
        p.toPlace = listed.reduce(0) { n, t in
            var x = t; if t.kind == .span { x.estimate = nil }
            return n + (lengthToPlace(x, on: d) ?? (t.kind == .span ? 0 : defaultBlockMinutes))
        }
        p.free = freeFocus(d, today: today)
        return p
    }

    /// Focus minutes still free on the day: its focus hours (from now on, today) minus blocks and events.
    func freeFocus(_ d: Date, today: Date) -> Int {
        if d < today { return 0 }
        let nowMin = sameDay(d, today) ? minutesOf(Date()) : 0
        let busy = blocks(on: d).filter { !$0.done }.map { (minutesOf($0.start), minutesOf($0.end)) } + events(on: d).map { (minutesOf($0.start), minutesOf($0.end)) }
        var free = 0
        for r in focus(on: d) {
            var m = max(r.start, nowMin)
            while m < r.end {
                if !busy.contains(where: { m >= $0.0 && m < $0.1 }) { free += 1 }
                m += 1
            }
        }
        return free
    }
}
