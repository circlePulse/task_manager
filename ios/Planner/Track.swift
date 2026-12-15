// Tracked time on the calendar: one thin bar per session down the right edge of a day, in the
// colour of its space. Sessions less than trackJoin minutes apart join up: the same space runs
// on as one bar; different spaces meet halfway across the gap, with flat ends at the seam.
// Ends that touch nothing stay rounded. Same as the laptop (src/lib/track.ts).
import SwiftUI

let trackJoin = 5.0

struct TrackSeg: Identifiable {
    let id: String; var s: Double; var e: Double; let key: String; let color: Color
    var flatTop = false, flatBottom = false
}

func trackSegments(_ items: [TrackSeg], join: Double = trackJoin) -> [TrackSeg] {
    var out: [TrackSeg] = []
    for it in items.filter({ $0.e - $0.s >= 1 }).sorted(by: { ($0.s, $0.e) < ($1.s, $1.e) }) {
        if var prev = out.last, it.s - prev.e <= join {
            if prev.key == it.key { prev.e = max(prev.e, it.e); out[out.count - 1] = prev; continue }
            // Different spaces: meet halfway across a gap; an overlap goes to the later one.
            let seam = it.s >= prev.e ? (prev.e + it.s) / 2 : it.s
            prev.e = seam; prev.flatBottom = true; out[out.count - 1] = prev
            var n = it; n.s = seam; n.flatTop = true; n.flatBottom = false
            out.append(n); continue
        }
        var n = it; n.flatTop = false; n.flatBottom = false
        out.append(n)
    }
    return out.filter { $0.e > $0.s }
}

extension Store {
    /// The space a session counts toward: its task's, its class's, or its own.
    func space(of en: Entry) -> Space? {
        if let t = en.taskId { return space(task(t)?.spaceId) }
        if let c = en.courseId { return space(course(c)?.spaceId) }
        return space(en.spaceId)
    }

    /// The day's tracked-time bars, in minutes from midnight; a running session runs to now.
    func trackBars(on day: Date) -> [TrackSeg] {
        let cal = Calendar.current
        let now = Date()
        let mins = { (d: Date) in Double(cal.component(.hour, from: d) * 60 + cal.component(.minute, from: d)) }
        let items = entries.filter { cal.isDate($0.start, inSameDayAs: day) }.map { en -> TrackSeg in
            let sp = space(of: en)
            let end = en.end ?? (cal.isDate(now, inSameDayAs: day) ? now : en.start)
            return TrackSeg(id: en.id, s: mins(en.start), e: mins(end), key: sp?.id ?? "", color: sp?.color ?? Theme.gray)
        }
        return trackSegments(items)
    }
}
