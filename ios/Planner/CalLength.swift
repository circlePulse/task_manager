// Changing how long a block or an event is on the iPhone's calendar: hold it, "Change length", then
// pull the handle on its top or bottom edge; a tap anywhere else puts the handles away. Each pull
// saves as it's let go, with Undo. The laptop drags the edge itself (src/lib/edges.ts, dragEdge).
import SwiftUI

/// The event on the day it's on: a repeating one has a key for each.
private func lengthKey(_ e: CalEvent) -> String { "e|\(e.id)|\(e.orig ?? ymd(e.start))" }

extension DayCalendar.Item {
    /// Which one has the handles (Store.resizing). A repeating event's: the one that day.
    var key: String { event.map { lengthKey($0) } ?? "b|\(id)" }
    /// The same item at other times, as it looks while it's being pulled.
    func at(_ s: Date, _ e: Date) -> Self {
        var ev = event, b = block
        ev?.start = s; ev?.end = e; b?.start = s; b?.end = e
        return Self(id: id, start: s, end: e, event: ev, block: b, lane: lane, lanes: lanes)
    }
}

extension Store {
    /// "Change length" in the hold menu.
    func changeLength(ofBlock id: String) { resizing = "b|\(id)" }
    func changeLength(of e: CalEvent) { resizing = lengthKey(e) }

    /// A handle let go: the block's or event's new times. A repeating event asks first whether it's
    /// just this one, so its handles go.
    func saveLength(_ item: DayCalendar.Item, _ s: Int, _ e: Int) {
        guard s != minutesOf(item.start) || e != minutesOf(item.end) else { return }
        let day = startOfDay(item.start), start = at(day, s), end = at(day, e)
        if let ev = item.event {
            dropEvent(ev, start: start, end: end, resized: true)
            if pendingEventMove != nil { resizing = nil }
        } else if let b = item.block {
            let undo = undoing { if let i = blocks.firstIndex(where: { $0.id == b.id }) { blocks[i].start = start; blocks[i].end = end } }
            sayUndo("\(task(b.taskId)?.title ?? "The block") is now \(fmtMinutes(e - s))", sub: fmtRange(start, end), undo)
        }
    }
}

/// A pull on a handle: which edge, the times it began with, and where the finger was and is. The
/// calendar can scroll under a finger held near its top or bottom, so that counts too.
struct EdgePull {
    let end: Bool
    let s: Int, e: Int
    let fromY: CGFloat, fromOffset: CGFloat
    var nowY: CGFloat

    /// How far it's gone, in points down the hours.
    func moved(_ offset: CGFloat) -> CGFloat { nowY - fromY + offset - fromOffset }
    /// The times now. A press that hasn't moved changes nothing, even off the quarter hour.
    func times(_ offset: CGFloat, hourH: CGFloat, from first: Int) -> (s: Int, e: Int) {
        let d = moved(offset)
        return abs(d) < 4 ? (s, e) : dragEdge(s, e, end: end, at: Double(end ? e : s) + Double(d / hourH) * 60, from: first)
    }
}

/// The outline and the two handles, over the item. `was`: how far down the edge being pulled began.
struct LengthHandles<G: Gesture>: View {
    let start: Date, end: Date
    let size: CGSize
    /// The edge being pulled (true: the bottom one), and where it was, from the item's top.
    let pulling: Bool?
    let was: CGFloat
    /// Where the tag with the new times goes, from the item's top.
    let tagY: CGFloat
    let gesture: (Bool) -> G
    /// Fifteen minutes on or back, for VoiceOver.
    let nudge: (Bool, Int) -> Void

    var body: some View {
        RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, lineWidth: 1.5)
            .overlay(alignment: .top) {
                if pulling != nil {
                    Path { $0.move(to: CGPoint(x: 0, y: was)); $0.addLine(to: CGPoint(x: size.width, y: was)) }
                        .stroke(Theme.accent.opacity(0.7), style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
                }
            }
            .allowsHitTesting(false)
            .frame(width: size.width, height: size.height)
            .overlay(alignment: .top) { handle(false) }
            .overlay(alignment: .bottom) { handle(true) }
            .overlay(alignment: .top) {
                if pulling != nil {
                    Text("\(fmtRange(start, end)) · \(fmtMinutes(minutesOf(end) - minutesOf(start)))").font(.mono(13, .semibold)).foregroundStyle(Theme.onAccent)
                        .padding(.horizontal, 12).padding(.vertical, 6).background(Theme.accent, in: Capsule()).fixedSize()
                        .offset(y: tagY).allowsHitTesting(false).accessibilityIdentifier("length-tag")
                }
            }
    }

    /// Room for a finger: well outside the item, and inside it as far as the other handle leaves.
    private func handle(_ bottom: Bool) -> some View {
        // On a very short one the handles sit just outside, off its title.
        let inside = min(22, size.height / 2), outside: CGFloat = 26, shift = (outside - inside) / 2 - (size.height < 30 ? 5 : 0)
        return Capsule().fill(Theme.accent).frame(width: max(12, min(34, size.width - 8)), height: 7).overlay(Capsule().stroke(Theme.bg, lineWidth: 1.5))
            .offset(y: bottom ? -shift : shift)
            .frame(width: size.width, height: inside + outside).contentShape(Rectangle())
            .highPriorityGesture(gesture(bottom))
            .accessibilityElement()
            .accessibilityLabel(bottom ? "End" : "Start").accessibilityValue(fmtTime(bottom ? end : start))
            .accessibilityAdjustableAction { d in nudge(bottom, d == .increment ? 15 : -15) }
            .accessibilityIdentifier(bottom ? "length-end" : "length-start")
            .offset(y: bottom ? outside : -outside)
    }
}
