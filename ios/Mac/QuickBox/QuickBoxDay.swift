// The quick box's day: the hours of one day, drawn as the iPhone's and the laptop's calendars are
// (blocks, classes, events, routines, focus hours, tracked time, due times, the now line), with
// what's being typed shown where it would land. A task is dragged onto a time to block it, and a
// block dragged to move it. The drags are the box's own (DayDrag), not the system's drag and drop,
// so they stay inside the box.
import SwiftUI

/// What the box shows: the list alone, the day alone, or both side by side (this Mac's choice, kept).
enum BoxView: String, CaseIterable {
    case list, day, both
    static let key = "quickBoxView"
    static var saved: BoxView { BoxView(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? .list }
    var label: String { switch self { case .list: "List"; case .day: "Day"; case .both: "Both" } }
    var icon: String { switch self { case .list: "list.bullet"; case .day: "calendar.day.timeline.left"; case .both: "rectangle.split.2x1" } }
    var width: CGFloat { self == .both ? 930 : 640 }
    func step(_ n: Int) -> BoxView { let all = Self.allCases; return all[(all.firstIndex(of: self)! + n + all.count) % all.count] }
}

/// The switch at the right of the field. Icons only while typing in the narrow box, so the line
/// keeps its room.
struct ViewSwitch: View {
    @Binding var view: BoxView
    var iconsOnly = false
    var body: some View {
        HStack(spacing: 2) {
            ForEach(BoxView.allCases, id: \.self) { v in
                let on = v == view
                Button { view = v } label: {
                    HStack(spacing: 5) {
                        Image(systemName: v.icon).font(.system(size: 11, weight: .medium))
                        if !iconsOnly { Text(v.label).font(.system(size: 12, weight: .medium)) }
                    }
                    .foregroundStyle(on ? Theme.ink : Theme.muted).padding(.horizontal, 9).frame(height: 24)
                    .background(on ? Theme.ink.opacity(0.14) : .clear, in: RoundedRectangle(cornerRadius: 6))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain).help("\(v.label) (⇥ for the next view)").accessibilityLabel(v.label).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(2).background(Theme.field, in: RoundedRectangle(cornerRadius: 8)).fixedSize()
    }
}

/// How tall an hour is in the box.
let boxHourH: CGFloat = 42
/// The box's own coordinates, which the drags are measured in.
let boxSpace = NamedCoordinateSpace.named("quickbox")

/// A task or a block being dragged in the box: what, where the pointer is, and the time under it.
@MainActor @Observable final class DayDrag {
    enum What: Equatable { case task(String), block(String) }
    private(set) var what: What?
    /// The drag under way, for the panel's esc.
    @ObservationIgnored static weak var current: DayDrag?
    private(set) var at = CGPoint.zero
    /// The way to keep scrolling while it's held near the hours' top or bottom (-1 up, 1 down).
    private(set) var scroll = 0
    /// The hours (all of them, as scrolled) and the part of them that shows, in the box's space.
    var hours = CGRect.zero
    var window = CGRect.zero
    var first = 7
    var last = 24
    /// Minutes from a block's start to where it was taken hold of, so it stays put under the pointer.
    private var grab = 0
    /// Not until the pointer has been away from the edges: a drag comes in over one of them.
    private var armed = false
    /// A drag dropped with esc: the rest of the same press does nothing.
    private var dropped: CGPoint?

    func moved(_ w: What, from start: CGPoint, to p: CGPoint, blockStart: Int? = nil) {
        guard dropped != start else { return }
        if what == nil { what = w; Self.current = self; armed = false; dropped = nil; grab = blockStart.map { Int(minutes(at: start.y)) - $0 } ?? 0 }
        at = p
        let inside = window.contains(p)
        let edge = !inside ? 0 : p.y < window.minY + 30 ? -1 : p.y > window.maxY - 30 ? 1 : 0
        if inside && edge == 0 { armed = true }
        scroll = armed ? edge : 0
    }
    func end() { what = nil; scroll = 0; dropped = nil }
    func cancel(_ start: CGPoint?) { what = nil; scroll = 0; dropped = start }
    /// Where the press that began this drag was (for `cancel`).
    var pressed: CGPoint?

    private func minutes(at y: CGFloat) -> Double { Double((y - hours.minY) / boxHourH) * 60 + Double(first * 60) }
    /// Where it would start if let go now, to the quarter hour; nil off the hours.
    func minute(length: Int) -> Int? {
        guard what != nil, window.contains(at) else { return nil }
        let m = Int(((minutes(at: at.y) - Double(grab)) / 15).rounded()) * 15
        return max(first * 60, min(m, last * 60 - 15, 24 * 60 - length))
    }
}

/// What's being typed, on the calendar before it's added.
struct TypedBlock: Equatable { var title: String; var s: Int; var e: Int }

extension Store {
    /// The hours the box shows: the calendar's own (Settings → Calendar), and any others the day uses.
    func boxHours(_ day: Date, typed: [TypedBlock]) -> (first: Int, last: Int) {
        let starts = blocks(on: day).map { minutesOf($0.start) } + events(on: day).map { minutesOf($0.start) } + typed.map(\.s)
        let ends = blocks(on: day).map { endMinute($0.end, on: day) } + events(on: day).map { endMinute($0.end, on: day) } + typed.map(\.e)
        return (min(dayStartHour, (starts.min() ?? 1440) / 60), min(24, max(dayEndHour + 1, ((ends.max() ?? 0) + 59) / 60)))
    }
    /// An end in minutes of `day`: midnight or later is the day's end.
    func endMinute(_ end: Date, on day: Date) -> Int { sameDay(end, day) ? minutesOf(end) : 24 * 60 }
}

struct BoxDay: View {
    @Environment(Store.self) private var store
    let day: Date
    var typed: [TypedBlock] = []
    /// The block chosen with the arrow keys.
    var chosen: String?
    let drag: DayDrag
    var onOpen: (PTask) -> Void
    var onDrop: () -> Void

    @State private var position = ScrollPosition()
    @State private var offset: CGFloat = 0
    @State private var height: CGFloat = 0
    private let left: CGFloat = 58, pad: CGFloat = 10

    struct Item: Identifiable { let id: String; let s: Int; let e: Int; var event: CalEvent?; var block: Block?; var typed: TypedBlock?; var lane = 0; var lanes = 1 }

    var body: some View {
        let hrs = store.boxHours(day, typed: typed), first = hrs.first, last = hrs.last
        let y = { (m: Int) -> CGFloat in CGFloat(m - first * 60) / 60 * boxHourH }
        let items = layout()
        ScrollView(.vertical) {
            GeometryReader { geo in
                let w = geo.size.width - left - 14
                TimelineView(.everyMinute) { ctx in
                    let now = sameDay(day, ctx.date) ? minutesOf(ctx.date) : nil
                    ZStack(alignment: .topLeading) {
                        lines(first, last, w, now, y)
                        focusBands(w, y)
                        ForEach(items) { i in item(i, w, y) }
                        tracked(first, last, w, y)
                        DueMarks(day: day, left: left, width: w, y: y, avoid: avoid(items, w, now, y), onOpen: onOpen)
                        nowLine(now, w, y)
                        landing(w, y)
                    }
                    .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
                }
            }
            .frame(height: y(last * 60))
            .onGeometryChange(for: CGRect.self) { $0.frame(in: boxSpace) } action: { drag.hours = $0 }
            .padding(.vertical, pad)
        }
        .scrollPosition($position)
        .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y } action: { _, v in offset = v }
        .onScrollGeometryChange(for: CGFloat.self) { $0.containerSize.height } action: { old, v in height = v; if old <= 0 { aim() } }
        .onGeometryChange(for: CGRect.self) { $0.frame(in: boxSpace) } action: { drag.window = $0 }
        .onAppear { drag.first = first; drag.last = last; aim(); DispatchQueue.main.async { aim() } }
        .onChange(of: day) { aim() }
        .onChange(of: first) { drag.first = first }
        .onChange(of: last) { drag.last = last }
        // What's typed, or the block chosen with the arrows: scrolled to if it isn't in view.
        .onChange(of: typed) { if let t = typed.first { reveal(t.s, t.e) } }
        .onChange(of: chosen) { if let b = store.blocks.first(where: { $0.id == chosen }) { reveal(minutesOf(b.start), store.endMinute(b.end, on: day)) } }
        .task(id: drag.scroll) {
            while drag.scroll != 0 && !Task.isCancelled {
                let end = max(0, CGFloat(last - first) * boxHourH + pad * 2 - height)
                position.scrollTo(y: min(end, max(0, offset + CGFloat(drag.scroll) * 8)))
                try? await Task.sleep(for: .milliseconds(20))
            }
        }
    }

    // MARK: Scrolling

    private func top(_ m: Int) -> CGFloat { CGFloat(m - store.boxHours(day, typed: typed).first * 60) / 60 * boxHourH + pad }

    /// Where a day opens: what's typed; else today a little before now; else the first thing on it.
    private func aim() {
        if let t = typed.first { position.scrollTo(y: max(0, top(t.s) - max(height, 200) / 3)); return }
        let starts = store.blocks(on: day).map { minutesOf($0.start) } + store.events(on: day).map { minutesOf($0.start) }
        let m = sameDay(day, Date()) ? minutesOf(Date()) - 90 : (starts.min() ?? 9 * 60) - 30
        position.scrollTo(y: max(0, top(m) - pad))
    }

    private func reveal(_ s: Int, _ e: Int) {
        guard height > 0, top(s) < offset + 8 || top(e) > offset + height - 8 else { return }
        withAnimation(.snappy) { position.scrollTo(y: max(0, top(s) - height / 3)) }
    }

    // MARK: What's drawn

    private func hourLabel(_ h: Int) -> String { h % 24 == 0 ? "12 AM" : h == 12 ? "12 PM" : h < 12 ? "\(h) AM" : "\(h - 12) PM" }

    private func lines(_ first: Int, _ last: Int, _ w: CGFloat, _ now: Int?, _ y: @escaping (Int) -> CGFloat) -> some View {
        ForEach(first...last, id: \.self) { h in
            Rectangle().fill(Theme.ink.opacity(0.09)).frame(width: w + 8, height: 1).offset(x: left, y: y(h * 60))
            // The now line's time takes the place of an hour it would run into.
            if now.map({ abs($0 - h * 60) > 16 }) ?? true {
                Text(hourLabel(h)).font(.mono(10)).foregroundStyle(Theme.faint).frame(width: left - 10, alignment: .trailing).offset(y: y(h * 60) - 7)
            }
        }
    }

    private func focusBands(_ w: CGFloat, _ y: @escaping (Int) -> CGFloat) -> some View {
        ForEach(store.focus(on: day)) { r in
            RoundedRectangle(cornerRadius: 6).fill(Theme.focus)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.focusBorder, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                .overlay(alignment: .bottomTrailing) { Text("FOCUS").font(.mono(9, .semibold)).kerning(0.8).foregroundStyle(Theme.accentInk).padding(5) }
                .frame(width: w + 4, height: max(0, y(r.end) - y(r.start))).offset(x: left - 2, y: y(r.start))
        }
    }

    @ViewBuilder private func item(_ i: Item, _ w: CGFloat, _ y: (Int) -> CGFloat) -> some View {
        let lw = w / CGFloat(i.lanes), h = max(13, y(i.e) - y(i.s) - 2)
        Group {
            if let t = i.typed {
                LandingBox(title: t.title, s: i.s, e: i.e, h: h)
            } else if let b = i.block, let t = store.task(b.taskId) {
                let moving = drag.what == .block(b.id)
                BoxItem(item: i, h: h, chosen: chosen == b.id)
                    // Being moved: gone while it shows where it would land, faint while it's off the hours.
                    .opacity(moving ? (drag.minute(length: i.e - i.s) == nil ? 0.3 : 0) : 1)
                    .onTapGesture { onOpen(t) }
                    .modifier(Draggable(drag: drag, what: .block(b.id), blockStart: i.s, onDrop: onDrop))
            } else {
                BoxItem(item: i, h: h, chosen: false)
            }
        }
        .frame(width: lw - 3, height: h).offset(x: left + lw * CGFloat(i.lane), y: y(i.s) + 1)
    }

    private func tracked(_ first: Int, _ last: Int, _ w: CGFloat, _ y: @escaping (Int) -> CGFloat) -> some View {
        ForEach(store.trackBars(on: day)) { g in
            let s = max(Int(g.s), first * 60), e = min(Int(g.e.rounded(.up)), last * 60)
            if e > s {
                UnevenRoundedRectangle(topLeadingRadius: g.flatTop ? 0 : 2, bottomLeadingRadius: g.flatBottom ? 0 : 2,
                                       bottomTrailingRadius: g.flatBottom ? 0 : 2, topTrailingRadius: g.flatTop ? 0 : 2)
                    .fill(g.color).frame(width: 4, height: max(3, y(e) - y(s))).offset(x: left + w + 2, y: y(s)).allowsHitTesting(false)
            }
        }
    }

    @ViewBuilder private func nowLine(_ now: Int?, _ w: CGFloat, _ y: (Int) -> CGFloat) -> some View {
        if let n = now {
            Group {
                Rectangle().fill(Theme.due).frame(width: w + 6, height: 1.5).offset(x: left - 2, y: y(n))
                Circle().fill(Theme.due).frame(width: 7, height: 7).offset(x: left - 5, y: y(n) - 3)
                Text(fmtTime(at(day, n)).filter { !$0.isWhitespace }).font(.mono(9.5, .semibold)).foregroundStyle(Theme.due)
                    .frame(width: left - 10, alignment: .trailing).offset(y: y(n) - 6)
            }
            .allowsHitTesting(false)
        }
    }

    /// Where the dragged task or block would land.
    @ViewBuilder private func landing(_ w: CGFloat, _ y: (Int) -> CGFloat) -> some View {
        if let l = store.landing(drag, on: day) {
            let h = max(20, y(l.e) - y(l.s) - 2)
            LandingBox(title: l.title, s: l.s, e: l.e, h: h).frame(width: w - 3, height: h).offset(x: left, y: y(l.s) + 1).allowsHitTesting(false)
        }
    }

    /// What a due label mustn't cover: each item's words, and the now line.
    private func avoid(_ items: [Item], _ w: CGFloat, _ now: Int?, _ y: (Int) -> CGFloat) -> [CGRect] {
        var out = items.map { i -> CGRect in
            let lw = w / CGFloat(i.lanes), h = y(i.e) - y(i.s)
            let title = i.typed?.title ?? i.event?.title ?? store.task(i.block?.taskId)?.title ?? ""
            return CGRect(x: lw * CGFloat(i.lane), y: y(i.s), width: min(lw - 3, CGFloat(24 + max(title.count * 7, 110))), height: min(h, h >= 31 ? 34 : 18))
        }
        if let n = now { out.append(CGRect(x: -left, y: y(n) - 8, width: w + left, height: 16)) }
        return out
    }

    /// Side by side when they overlap, what's typed too.
    private func layout() -> [Item] {
        var items = store.events(on: day).map { Item(id: "e\($0.id)\($0.orig ?? "")", s: minutesOf($0.start), e: store.endMinute($0.end, on: day), event: $0) }
            + store.blocks(on: day).map { Item(id: $0.id, s: minutesOf($0.start), e: store.endMinute($0.end, on: day), block: $0) }
            + typed.enumerated().map { Item(id: "typed\($0.offset)", s: $0.element.s, e: $0.element.e, typed: $0.element) }
        items.sort { ($0.s, $1.e) < ($1.s, $0.e) }
        var laneEnds: [Int] = [], cluster: [Int] = [], clusterEnd = -1
        func close() { for i in cluster { items[i].lanes = laneEnds.count }; cluster = []; laneEnds = [] }
        for i in items.indices {
            if items[i].s >= clusterEnd { close() }
            if let l = laneEnds.firstIndex(where: { $0 <= items[i].s }) { items[i].lane = l; laneEnds[l] = items[i].e }
            else { items[i].lane = laneEnds.count; laneEnds.append(items[i].e) }
            cluster.append(i); clusterEnd = max(clusterEnd, items[i].e)
        }
        close()
        return items
    }
}

extension Store {
    /// Where the dragged task or block would land on `day`, if it's over the hours.
    @MainActor func landing(_ drag: DayDrag, on day: Date) -> TypedBlock? {
        switch drag.what {
        case .task(let id):
            guard let t = task(id) else { return nil }
            let len = blockLength(t, on: day)
            return drag.minute(length: len).map { TypedBlock(title: t.title, s: $0, e: $0 + len) }
        case .block(let id):
            guard let b = blocks.first(where: { $0.id == id }) else { return nil }
            let len = Int(b.end.timeIntervalSince(b.start) / 60)
            return drag.minute(length: len).map { TypedBlock(title: task(b.taskId)?.title ?? "", s: $0, e: $0 + len) }
        case nil: return nil
        }
    }
}

/// Press and drag to put a task on the hours, or to move a block. A click still opens it.
struct Draggable: ViewModifier {
    let drag: DayDrag
    let what: DayDrag.What
    var blockStart: Int? = nil
    let onDrop: () -> Void
    func body(content: Content) -> some View {
        content.highPriorityGesture(
            DragGesture(minimumDistance: 4, coordinateSpace: boxSpace)
                .onChanged { v in drag.pressed = v.startLocation; drag.moved(what, from: v.startLocation, to: v.location, blockStart: blockStart) }
                .onEnded { _ in if drag.what != nil { onDrop() }; drag.end() }
        )
    }
}

/// The dashed green block where something typed or dragged would land.
struct LandingBox: View {
    let title: String, s: Int, e: Int, h: CGFloat
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 6), tall = h >= 31
        let day = Date()
        shape.fill(Theme.card).overlay(shape.fill(Theme.accent.opacity(0.2)))
            .overlay(shape.stroke(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3])))
            .overlay(alignment: tall ? .topLeading : .leading) {
                let layout = tall ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(spacing: 7))
                layout {
                    Text(title).font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text("\(fmtTime(at(day, s)))–\(fmtTime(at(day, e)))").font(.mono(10, .medium)).foregroundStyle(Theme.accentInk).layoutPriority(1)
                }
                .lineLimit(1).padding(.horizontal, 10).padding(.vertical, tall ? 3 : 0)
            }
            .compositingGroup().shadow(color: .black.opacity(0.3), radius: 7, y: 3)
    }
}

/// A block or an event, as the iPhone's ItemView draws them.
struct BoxItem: View {
    @Environment(Store.self) private var store
    let item: BoxDay.Item
    let h: CGFloat
    let chosen: Bool

    var body: some View {
        let tall = h >= 31, shape = RoundedRectangle(cornerRadius: 6)
        if let e = item.event {
            let color = store.space(e.spaceId)?.color ?? Theme.gray
            words(e.title, nil, tall, dot: e.isClass ? nil : color, time: e.isClass ? color : Theme.muted, start: e.start, end: e.end)
                .foregroundStyle(e.isClass ? color : Theme.ink)
                .padding(.horizontal, 8).padding(.vertical, tall ? 3 : 1)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background {
                    // The hour lines don't run through a class's words.
                    if e.isClass { shape.fill(Theme.bg.opacity(0.85)).overlay(shape.fill(color.opacity(0.18))) }
                    else if !e.routine { shape.fill(Theme.surface) }
                }
                .overlay { if e.routine { shape.stroke(Theme.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [4, 3])) } }
                .clipShape(shape)
        } else if let b = item.block, let t = store.task(b.taskId) {
            let parent = store.task(t.parentId), color = store.color(of: t.spaceId == nil ? parent ?? t : t)
            let live = store.timerTask == t.id && store.timerPhase != .idle
            words(t.title, t.isPart ? parent?.title : nil, tall, done: b.done, live: live, time: live ? color : Theme.muted, start: b.start, end: b.end)
                .foregroundStyle(Theme.ink)
                .padding(.leading, 10).padding(.trailing, 6).padding(.vertical, tall ? 3 : 1)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(Theme.card, in: shape)
                .overlay(shape.stroke(color.opacity(live ? 0.7 : 0.4), lineWidth: 1))
                .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6).fill(color).frame(width: 3) }
                .clipShape(shape)
                .opacity(b.done ? 0.55 : 1)
                .overlay { if chosen { shape.fill(Theme.accent.opacity(0.16)).overlay(shape.stroke(Theme.accent, lineWidth: 1.5)) } }
                .contentShape(shape)
                .help(t.title)
        }
    }

    private func words(_ title: String, _ parent: String?, _ tall: Bool, done: Bool = false, live: Bool = false, dot: Color? = nil, time: Color, start: Date, end: Date) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                if done { Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundStyle(Theme.accentInk) }
                if let dot { Dot(color: dot, size: 7) }
                Text("\(Text(parent.map { "\($0) › " } ?? "").foregroundStyle(Theme.muted).fontWeight(.regular))\(Text(title))")
                    .font(.system(size: h < 16 ? 9.5 : 12.5, weight: .medium)).strikethrough(done).lineLimit(1)
                if !tall { Text(fmtTime(start)).font(.mono(h < 16 ? 8.5 : 10)).foregroundStyle(Theme.muted).fixedSize().layoutPriority(1) }
            }
            if tall {
                Group {
                    if live {
                        TimelineView(.periodic(from: .now, by: 1)) { ctx in Text("▶ \(running(ctx.date)) · \(fmtTime(start))–\(fmtTime(end))") }
                    } else { Text("\(fmtTime(start))–\(fmtTime(end))") }
                }
                .font(.mono(10)).foregroundStyle(time).lineLimit(1)
            }
        }
    }

    /// The timer on this block's task: the time left of a pomodoro, or so far, as the menu bar shows it.
    private func running(_ now: Date) -> String {
        let s = max(0, Int((store.timerMode == "stopwatch" ? store.elapsed(at: now) : store.remaining(at: now)).rounded()))
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// The day's name and arrows, what's left to place, its multi-day bars and what's due.
struct BoxDayHead: View {
    @Environment(Store.self) private var store
    let day: Date
    let plan: DayPlan
    /// The line being typed names the day: the arrows wait.
    let typedDay: Bool
    /// The untimed tasks as chips (Day view; Both lists them on the left).
    var chips = false
    var chosen: String?
    let drag: DayDrag
    var go: (Int) -> Void
    var today: () -> Void
    var onOpen: (PTask) -> Void
    var onDrop: () -> Void

    var body: some View {
        let near = daysBetween(Date(), day)
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(fmtDay(day)).font(.system(size: 14, weight: .semibold)).fixedSize()
                if abs(near) <= 1 {
                    Text(doLabel(day).uppercased()).font(.mono(9.5, .semibold)).foregroundStyle(near == 0 ? Theme.accentInk : Theme.muted).padding(.horizontal, 6).padding(.vertical, 2)
                        .background(near == 0 ? Theme.focus : .clear, in: Capsule()).overlay(Capsule().stroke(near == 0 ? Theme.focusBorder : Theme.lineStrong)).fixedSize()
                }
                if !typedDay {
                    HStack(spacing: 2) {
                        arrow("chevron.left", "Previous day") { go(-1) }
                        arrow("chevron.right", "Next day") { go(1) }
                        if near != 0 {
                            Button(action: today) { Text("Today").font(.system(size: 11.5, weight: .medium)).foregroundStyle(Theme.muted).padding(.horizontal, 8).frame(height: 20).background(Theme.field, in: RoundedRectangle(cornerRadius: 5)) }
                                .buttonStyle(.plain)
                        }
                    }
                }
                Spacer(minLength: 0)
                Text(plan.line).font(.mono(10)).foregroundStyle(plan.over ? Theme.due : Theme.faint).lineLimit(1)
            }
            if chips {
                SectionTitle(plan.chips.isEmpty ? "All placed" : "No time yet · \(plan.chips.count)")
                if !plan.chips.isEmpty { chipRow }
            }
            ForEach(plan.spans.prefix(3)) { t in bar(t) }
            if plan.spans.count > 3 { Text("+\(plan.spans.count - 3) more over several days").font(.mono(10)).foregroundStyle(Theme.faint) }
            // Due that day with no time of its own (the ones with a time are marked on the hours).
            let due = plan.due.filter { minutesOf($0.due!) == 1439 }
            if !due.isEmpty {
                Text("⚑ Due \(due.map(\.title).joined(separator: " · "))").font(.system(size: 11.5, weight: .medium)).foregroundStyle(Theme.due).lineLimit(1).help(due.map(\.title).joined(separator: "\n"))
            }
        }
    }

    private func arrow(_ icon: String, _ name: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Image(systemName: icon).font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.muted).frame(width: 22, height: 20)
                .background(Theme.field, in: RoundedRectangle(cornerRadius: 5)).contentShape(Rectangle())
        }.buttonStyle(.plain).help(name).accessibilityLabel(name)
    }

    private func bar(_ t: PTask) -> some View {
        let c = store.color(of: t), sd = t.spanDay(day)
        return Button { onOpen(t) } label: {
            HStack(spacing: 7) {
                if store.isDone(t, on: day) { Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)) }
                Text(t.title).font(.system(size: 12, weight: .medium)).lineLimit(1)
                if let sd { Text(sd.n == sd.of ? "last day · \(sd.n)/\(sd.of)" : "day \(sd.n) of \(sd.of)").font(.mono(10)).opacity(0.8) }
                Spacer(minLength: 0)
            }
            .foregroundStyle(c).padding(.horizontal, 9).frame(height: 21)
            .background(c.opacity(0.16), in: UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 4))
            .overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 2.5) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .modifier(Draggable(drag: drag, what: .task(t.id), onDrop: onDrop))
    }

    private var chipRow: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(plan.chips) { t in
                        Button { onOpen(t) } label: { TaskChip(task: t, chosen: chosen == t.id) }.buttonStyle(.plain)
                            .opacity(drag.what == .task(t.id) ? 0.35 : 1)
                            .modifier(Draggable(drag: drag, what: .task(t.id), onDrop: onDrop))
                            .id(t.id)
                    }
                }
                .padding(.horizontal, 1)
            }
            .frame(height: 28)
            .onChange(of: chosen) { if let chosen, plan.chips.contains(where: { $0.id == chosen }) { withAnimation(.snappy) { proxy.scrollTo(chosen) } } }
        }
    }
}

/// A task without a time, as a small card (in the row over the hours, and under the pointer while dragged).
struct TaskChip: View {
    @Environment(Store.self) private var store
    let task: PTask
    var chosen = false
    var body: some View {
        let parent = store.task(task.parentId), shape = RoundedRectangle(cornerRadius: 5)
        Text((parent == nil ? "" : "↳ ") + task.title).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.ink).lineLimit(1)
            .frame(maxWidth: 200, alignment: .leading).fixedSize()
            .padding(.leading, 10).padding(.trailing, 8).frame(height: 26)
            .background(Theme.card, in: shape)
            .overlay(shape.fill(chosen ? Theme.accent.opacity(0.16) : .clear))
            .overlay(shape.stroke(chosen ? Theme.accent : Theme.line))
            .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 5).fill(store.color(of: parent ?? task)).frame(width: 2.5) }
            .contentShape(shape)
    }
}
