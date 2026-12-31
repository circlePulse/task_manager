// Focus hours as they're drawn on a day: in their space's colour, with their note (or the space's
// name) in the top corner. The space and note are only a reminder to yourself. The same rules as the
// laptop's (src/lib/focus.ts `noteRoom`, src/ui/Calendar.tsx).
import SwiftUI

extension Store {
    /// The focus hours on a day with touching stretches as one, whatever they say: what finding
    /// time goes by.
    func focusJoined(on day: Date) -> [(Int, Int)] {
        var out: [(Int, Int)] = []
        for r in focus(on: day).sorted(by: { $0.start < $1.start }) {
            if let last = out.last, r.start <= last.1 { out[out.count - 1].1 = max(last.1, r.end) } else { out.append((r.start, r.end)) }
        }
        return out
    }
    /// What a stretch says: its note, else its space's name; nil for plain focus hours.
    func says(_ r: FocusRange) -> String? { r.note ?? space(r.spaceId)?.name }
}

/// How much of the width (0 to 1) a note has in the top corner of its hours before anything in the
/// way; 0 when there's no room, and the note is left out. `tall`: its height, in minutes.
func noteRoom(_ r: FocusRange, tall: Int, items: [(s: Int, e: Int, lane: Int, lanes: Int)]) -> CGFloat {
    if r.end - r.start < tall { return 0 }
    let room = items.filter { $0.s < r.start + tall && $0.e > r.start }.map { CGFloat($0.lane) / CGFloat($0.lanes) }.min() ?? 1
    return room >= 0.5 ? room : 0
}

struct FocusBand: View {
    @Environment(Store.self) private var store
    let range: FocusRange
    /// From `noteRoom`.
    let room: CGFloat
    let size: CGSize
    var body: some View {
        let space = store.space(range.spaceId), says = store.says(range), shape = RoundedRectangle(cornerRadius: 6)
        shape.fill(space.map { $0.color.opacity(0.11) } ?? Theme.focus)
            .overlay(shape.stroke(space.map { $0.color.opacity(0.45) } ?? Theme.focusBorder, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
            .overlay(alignment: .bottomTrailing) {
                if says == nil { Text("FOCUS").font(.mono(9, .semibold)).kerning(0.8).foregroundStyle(Theme.accentInk).padding(6) }
            }
            .overlay(alignment: .topLeading) {
                if let says, room > 0 {
                    Text(says).font(.system(size: 12.5, weight: .medium)).foregroundStyle(space?.color ?? Theme.accentInk).lineLimit(1)
                        .frame(maxWidth: max(0, size.width * room - 16), alignment: .leading).padding(.leading, 9).padding(.top, 4)
                }
            }
            .frame(width: size.width, height: max(0, size.height))
            .accessibilityElement(children: .ignore).accessibilityLabel("Focus hours\(says.map { ": \($0)" } ?? "")")
    }
}

/// A note with an event in its corner, on its hours' top edge while you're adding something in them.
struct FocusTag: View {
    @Environment(Store.self) private var store
    let range: FocusRange
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(store.space(range.spaceId)?.color ?? Theme.accent).frame(width: 7, height: 7)
            Text(store.says(range) ?? "").font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.ink).lineLimit(1)
        }
        .padding(.horizontal, 9).frame(height: 22).background(Theme.card, in: Capsule()).overlay(Capsule().stroke(Theme.lineStrong))
        .allowsHitTesting(false)
    }
}
