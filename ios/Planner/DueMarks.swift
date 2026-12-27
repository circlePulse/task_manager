// Tasks due at a time, on the day calendar: a dashed red line at that time with "⚑ Title due 2:00"
// beside it, placed where it covers no block's or event's words, the now line or another label.
// The same rule as the laptop's (src/lib/duePlace.ts). Several due at one time share a mark.
import SwiftUI

/// Where a due label goes: above the line at the left, else above at the right, else below at the
/// left, else below at the right; if none is clear, the shortened label in the spot covering least.
func placeDueLabel(lineY: CGFloat, width: CGFloat, full: CGFloat, short: CGFloat, h: CGFloat = 16, pad: CGFloat = 6, avoid: [CGRect]) -> (x: CGFloat, y: CGFloat, short: Bool) {
    func spots(_ w: CGFloat) -> [CGPoint] {
        [CGPoint(x: pad, y: lineY - h - 2), CGPoint(x: width - w - pad, y: lineY - h - 2),
         CGPoint(x: pad, y: lineY + 3), CGPoint(x: width - w - pad, y: lineY + 3)].map { CGPoint(x: max(0, $0.x), y: max(0, $0.y)) }
    }
    func cost(_ r: CGRect) -> Int { avoid.filter { $0.intersects(r) }.count }
    for p in spots(full) where cost(CGRect(x: p.x, y: p.y, width: full, height: h)) == 0 { return (p.x, p.y, false) }
    let best = spots(short).min { cost(CGRect(x: $0.x, y: $0.y, width: short, height: h)) < cost(CGRect(x: $1.x, y: $1.y, width: short, height: h)) }!
    return (best.x, best.y, true)
}

struct DueMarks: View {
    @Environment(Store.self) private var store
    let day: Date
    /// The calendar's area for items: where it starts across, and how wide it is.
    let left: CGFloat
    let width: CGFloat
    /// Height of a minute on screen.
    let y: (Int) -> CGFloat
    /// What a label mustn't cover (block and event words, the now line), in this area's space.
    let avoid: [CGRect]
    /// What a click does, where it isn't the app's own task page (the Mac's quick box).
    var onOpen: ((PTask) -> Void)? = nil
    private func open(_ t: PTask) { if let onOpen { onOpen(t) } else { store.openTask = t.id } }

    private struct Mark: Identifiable { let id: Int; let tasks: [PTask]; let x: CGFloat; let top: CGFloat; let short: Bool; let time: String }

    private var marks: [Mark] {
        // A due date without a time is kept as 11:59 PM: only real times get a line.
        let due = store.tasks.filter { !$0.done && $0.due.map { sameDay($0, day) && minutesOf($0) != 1439 } ?? false }
        var byMin: [Int: [PTask]] = [:]
        for t in due { byMin[minutesOf(t.due!), default: []].append(t) }
        var taken = avoid, out: [Mark] = []
        for m in byMin.keys.sorted() {
            let ts = byMin[m]!
            let time = String(format: "%d:%02d", (m / 60 + 11) % 12 + 1, m % 60)
            let title = ts.count > 1 ? "\(ts.count) due" : ts[0].title
            let full = CGFloat(30 + title.count * 7 + (ts.count > 1 ? 0 : 24) + time.count * 7)
            let shortTitle = ts.count > 1 ? title : (ts[0].title.count > 6 ? "\(ts[0].title.prefix(6))…" : ts[0].title)
            let short = CGFloat(30 + shortTitle.count * 7 + time.count * 7)
            let p = placeDueLabel(lineY: y(m), width: width, full: full, short: short, avoid: taken)
            taken.append(CGRect(x: p.x, y: p.y, width: p.short ? short : full, height: 16))
            out.append(Mark(id: m, tasks: ts, x: p.x, top: p.y, short: p.short, time: time))
        }
        return out
    }

    var body: some View {
        ForEach(marks) { mk in
            Path { p in p.move(to: CGPoint(x: 0, y: 0.75)); p.addLine(to: CGPoint(x: width, y: 0.75)) }
                .stroke(Theme.due, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
                .frame(width: width, height: 1.5)
                .offset(x: left, y: y(mk.id) - 0.75)
                .allowsHitTesting(false)
            label(mk).offset(x: left + mk.x, y: mk.top)
        }
    }

    @ViewBuilder private func label(_ mk: Mark) -> some View {
        let text = Group {
            if mk.short {
                Text("⚑ ") + Text(mk.time).font(.mono(10.5, .medium)) + Text(" \(mk.tasks.count > 1 ? "\(mk.tasks.count) due" : (mk.tasks[0].title.count > 6 ? "\(mk.tasks[0].title.prefix(6))…" : mk.tasks[0].title))").fontWeight(.semibold)
            } else if mk.tasks.count > 1 {
                Text("⚑ ") + Text("\(mk.tasks.count) due ").fontWeight(.semibold) + Text(mk.time).font(.mono(10.5, .medium))
            } else {
                Text("⚑ ") + Text(mk.tasks[0].title).fontWeight(.semibold) + Text(" due ") + Text(mk.time).font(.mono(10.5, .medium))
            }
        }
        .font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.due).lineLimit(1).fixedSize()
        .shadow(color: Theme.bg, radius: 2)
        if mk.tasks.count > 1 {
            Menu { ForEach(mk.tasks) { t in Button(t.title) { open(t) } } } label: { text }
                #if os(macOS)
                .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
                #endif
        } else {
            Button { open(mk.tasks[0]) } label: { text }.buttonStyle(.plain)
        }
    }
}
