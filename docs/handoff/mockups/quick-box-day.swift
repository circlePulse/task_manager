// Mock-up only: the ⌥Space quick box with a day view, three ways (A side by side, B a Day tab,
// C a ribbon). Not part of any target. Made-up tasks and events. Draws the pictures without a
// window, so nothing shows on the screen: the glass is imitated (the wallpaper, blurred and
// shaded), since real Liquid Glass only draws in a window. From the top of the repository:
//   sh docs/handoff/mockups/quick-box-day.sh
import AppKit
import SwiftUI

// Theme.swift names this (Planner/Parse.swift has the real one).
enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }

// MARK: - The made-up day

enum Kind { case cls, event, routine, block }
struct Item: Identifiable {
    let id = UUID()
    var title: String, s: Int, e: Int, color: Color, kind: Kind
    var parent: String? = nil, done = false, live = false, lane = 0, lanes = 1
}
struct Row: Identifiable {
    let id = UUID()
    var title: String, meta: String, color: Color, parent: String? = nil, due = false, length = ""
}
struct Track { var s: Int, e: Int, color: Color }
struct Ghost { var title: String, s: Int, e: Int, color: Color }
struct DayData {
    var name: String, tag: String?, items: [Item], focus: [(Int, Int)], now: Int?
    var due: (String, Int)?, tracks: [Track], span: (String, String), plan: String, over: Bool, rows: [Row]
}

func hm(_ h: Int, _ m: Int = 0) -> Int { h * 60 + m }
func time(_ m: Int) -> String { "\((m / 60 + 11) % 12 + 1):\(String(format: "%02d", m % 60)) \(m < 720 ? "AM" : "PM")" }
func hour(_ h: Int) -> String { "\((h + 11) % 12 + 1) \(h < 12 ? "AM" : "PM")" }

let uci = Theme.blue, inst = Theme.gold, me = Theme.teal

let thursday = DayData(
    name: "Thu, Jan 14", tag: "TODAY",
    items: [
        Item(title: "Anki", s: hm(9), e: hm(9, 30), color: inst, kind: .block, done: true),
        Item(title: "ICS 33 lecture", s: hm(10), e: hm(10, 50), color: uci, kind: .cls),
        Item(title: "Problem set 4", s: hm(11), e: hm(11, 45), color: uci, kind: .block, done: true),
        Item(title: "Lunch with Sam", s: hm(12), e: hm(12, 50), color: me, kind: .event),
        Item(title: "Read ch. 3", s: hm(13), e: hm(14, 15), color: uci, kind: .block, live: true),
        Item(title: "Compile sources", s: hm(14, 15), e: hm(15, 15), color: uci, kind: .block, parent: "Final Paper", lane: 0, lanes: 2),
        Item(title: "Office hours", s: hm(14, 30), e: hm(15, 15), color: uci, kind: .event, lane: 1, lanes: 2),
        Item(title: "Workout", s: hm(16), e: hm(17), color: me, kind: .block),
        Item(title: "Fiqh class", s: hm(18), e: hm(19), color: inst, kind: .cls),
        Item(title: "Dinner", s: hm(19, 15), e: hm(20), color: me, kind: .routine),
    ],
    focus: [(hm(9), hm(10)), (hm(13), hm(16))], now: hm(13, 50), due: ("Lab 2 quiz", hm(17, 30)),
    tracks: [Track(s: hm(9, 2), e: hm(9, 31), color: inst), Track(s: hm(11), e: hm(11, 41), color: uci), Track(s: hm(13), e: hm(13, 50), color: uci)],
    span: ("Final Paper", "day 2 of 5"), plan: "3h 45m to place · 45m free", over: true,
    rows: [
        Row(title: "Lab 2 quiz", meta: "ICS 33 · due 5:30 PM", color: uci, due: true, length: "45m"),
        Row(title: "Skeleton outline", meta: "World Religions", color: uci, parent: "Final Paper", length: "45m"),
        Row(title: "Review lesson 8", meta: "Fiqh", color: inst, length: "30m"),
        Row(title: "Quran", meta: "Institute · every day", color: inst, length: "30m"),
        Row(title: "Email Prof. Reyes", meta: "UCI", color: uci, length: "15m"),
        Row(title: "Laundry", meta: "Personal", color: me, length: "1h"),
    ])

let friday = DayData(
    name: "Fri, Jan 15", tag: "TOMORROW",
    items: [
        Item(title: "Fiqh class", s: hm(10), e: hm(12), color: inst, kind: .cls),
        Item(title: "Juma", s: hm(13), e: hm(14), color: me, kind: .routine),
        Item(title: "Midterm review", s: hm(15), e: hm(16, 30), color: uci, kind: .block),
        Item(title: "Skeleton outline", s: hm(16, 30), e: hm(17, 30), color: uci, kind: .block, parent: "Final Paper"),
        Item(title: "Workout", s: hm(18), e: hm(19, 30), color: me, kind: .block),
    ],
    focus: [(hm(15), hm(17, 30))], now: nil, due: nil, tracks: [],
    span: ("Final Paper", "day 3 of 5"), plan: "1h 30m to place", over: false,
    rows: [
        Row(title: "Formula sheet", meta: "ICS 33 · due Mon, Jan 18", color: uci, length: "45m"),
        Row(title: "Quran", meta: "Institute · every day", color: inst, length: "30m"),
        Row(title: "Buy notebook", meta: "Personal", color: me, length: "15m"),
    ])

// MARK: - Parts (as the app draws them: TodayView.swift ItemView, DayStrip; QuickBoxView.swift)

struct ItemBox: View {
    let i: Item
    let h: CGFloat
    var body: some View {
        let tall = h >= 31, shape = RoundedRectangle(cornerRadius: 6)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                if i.done { Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundStyle(Theme.accentInk) }
                if i.kind == .event || i.kind == .routine { Dot(color: i.color, size: 7) }
                (Text(i.parent.map { "\($0) › " } ?? "").foregroundStyle(Theme.muted).fontWeight(.regular) + Text(i.title))
                    .font(.system(size: 12.5, weight: .medium)).strikethrough(i.done).lineLimit(1)
                if !tall { Text(time(i.s)).font(.mono(10)).foregroundStyle(Theme.muted).fixedSize() }
            }
            if tall {
                Text("\(i.live ? "▶ 48:20 · " : "")\(time(i.s))–\(time(i.e))").font(.mono(10))
                    .foregroundStyle(i.live || i.kind == .cls ? i.color : Theme.muted).lineLimit(1)
            }
        }
        .foregroundStyle(i.kind == .cls ? i.color : Theme.ink)
        .padding(.leading, i.kind == .block ? 10 : 8).padding(.trailing, 6).padding(.vertical, tall ? 3 : 1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background {
            switch i.kind {
            case .cls: shape.fill(Theme.bg.opacity(0.85)).overlay(shape.fill(i.color.opacity(0.18)))
            case .event: shape.fill(Theme.surface)
            case .routine: shape.fill(.clear)
            case .block: shape.fill(Theme.card)
            }
        }
        .overlay {
            if i.kind == .routine { shape.stroke(Theme.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [4, 3])) }
            if i.kind == .block { shape.stroke(i.color.opacity(i.live ? 0.7 : 0.4), lineWidth: 1) }
        }
        .overlay(alignment: .leading) {
            if i.kind == .block { UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6).fill(i.color).frame(width: 3) }
        }
        .clipShape(shape)
        .opacity(i.done ? 0.55 : 1)
    }
}

/// The hours, top to bottom.
struct Hours: View {
    let day: DayData
    var from = 9, to = 20
    let hourH: CGFloat
    let width: CGFloat
    var ghost: Ghost? = nil
    private func y(_ m: Int) -> CGFloat { CGFloat(m - from * 60) / 60 * hourH }
    var body: some View {
        let left: CGFloat = 58, w = width - left - 14
        ZStack(alignment: .topLeading) {
            ForEach(from...to, id: \.self) { h in
                Rectangle().fill(Theme.ink.opacity(0.09)).frame(width: w + 8, height: 1).offset(x: left, y: y(h * 60))
                if day.now.map({ abs($0 - h * 60) > 14 }) ?? true {
                    Text(hour(h)).font(.mono(10)).foregroundStyle(Theme.faint).frame(width: left - 10, alignment: .trailing).offset(y: y(h * 60) - 7)
                }
            }
            ForEach(Array(day.focus.enumerated()), id: \.offset) { _, f in
                RoundedRectangle(cornerRadius: 6).fill(Theme.focus)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.focusBorder, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    .overlay(alignment: .bottomTrailing) { Text("FOCUS").font(.mono(9, .semibold)).kerning(0.8).foregroundStyle(Theme.accentInk).padding(5) }
                    .frame(width: w + 4, height: y(f.1) - y(f.0)).offset(x: left - 2, y: y(f.0))
            }
            ForEach(day.items) { i in
                let lw = w / CGFloat(i.lanes), h = y(i.e) - y(i.s) - 2
                ItemBox(i: i, h: h).frame(width: lw - 3, height: h).offset(x: left + lw * CGFloat(i.lane), y: y(i.s) + 1)
            }
            ForEach(Array(day.tracks.enumerated()), id: \.offset) { _, t in
                RoundedRectangle(cornerRadius: 2).fill(t.color).frame(width: 4, height: max(4, y(t.e) - y(t.s))).offset(x: left + w + 2, y: y(t.s))
            }
            if let g = ghost {
                let h = max(20, y(g.e) - y(g.s) - 2)
                RoundedRectangle(cornerRadius: 6).fill(Theme.card)
                    .overlay(RoundedRectangle(cornerRadius: 6).fill(Theme.accent.opacity(0.2)))
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3])))
                    .overlay(alignment: h >= 31 ? .topLeading : .leading) {
                        let a = Text(g.title).font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Theme.ink)
                        let b = Text("\(time(g.s))–\(time(g.e))").font(.mono(10, .medium)).foregroundStyle(Theme.accentInk)
                        Group { if h >= 31 { VStack(alignment: .leading, spacing: 0) { a; b } } else { HStack(spacing: 7) { a; b } } }
                            .lineLimit(1).padding(.horizontal, 10).padding(.vertical, h >= 31 ? 3 : 0)
                    }
                    .compositingGroup().shadow(color: .black.opacity(0.3), radius: 7, y: 3)
                    .frame(width: w - 3, height: h).offset(x: left, y: y(g.s) + 1)
            }
            if let d = day.due {
                Path { p in p.move(to: .zero); p.addLine(to: CGPoint(x: w, y: 0)) }
                    .stroke(Theme.due, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])).frame(width: w, height: 1.5).offset(x: left, y: y(d.1))
                (Text("⚑ ") + Text(d.0).fontWeight(.semibold) + Text(" due ") + Text("5:30").font(.mono(10.5, .medium)))
                    .font(.system(size: 11.5, weight: .medium)).foregroundStyle(Theme.due)
                    .frame(width: w - 10, alignment: .trailing).offset(x: left, y: y(d.1) - 17)
            }
            if let n = day.now {
                Rectangle().fill(Theme.due).frame(width: w + 6, height: 1.5).offset(x: left - 2, y: y(n))
                Circle().fill(Theme.due).frame(width: 7, height: 7).offset(x: left - 5, y: y(n) - 3)
                Text("1:50PM").font(.mono(9.5, .semibold)).foregroundStyle(Theme.due).frame(width: left - 10, alignment: .trailing).offset(y: y(n) - 6)
            }
        }
        .frame(width: width, height: CGFloat(to - from) * hourH, alignment: .topLeading)
        .padding(.vertical, 10)
        .clipped()
    }
}

struct SpanBar: View {
    let day: DayData
    var body: some View {
        HStack(spacing: 7) {
            Text(day.span.0).font(.system(size: 12, weight: .medium))
            Text(day.span.1).font(.mono(10)).opacity(0.8)
            Spacer(minLength: 0)
        }
        .foregroundStyle(uci).padding(.horizontal, 9).frame(height: 21)
        .background(uci.opacity(0.16), in: UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 4))
        .overlay(alignment: .leading) { Rectangle().fill(uci).frame(width: 2.5) }
    }
}

struct Label2: View {
    let t: String
    init(_ t: String) { self.t = t }
    var body: some View { Text(t.uppercased()).font(.mono(10, .medium)).kerning(0.6).foregroundStyle(Theme.faint).lineLimit(1) }
}

/// The date with its arrows.
struct DateHead<R: View>: View {
    let day: DayData
    @ViewBuilder var right: R
    var body: some View {
        HStack(spacing: 8) {
            Text(day.name).font(.system(size: 14, weight: .semibold))
            if let t = day.tag {
                Text(t).font(.mono(9.5, .semibold)).foregroundStyle(Theme.accentInk).padding(.horizontal, 6).padding(.vertical, 2)
                    .background(Theme.focus, in: Capsule()).overlay(Capsule().stroke(Theme.focusBorder))
            }
            HStack(spacing: 2) {
                ForEach(["chevron.left", "chevron.right"], id: \.self) {
                    Image(systemName: $0).font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.muted).frame(width: 22, height: 20)
                        .background(Theme.field, in: RoundedRectangle(cornerRadius: 5))
                }
            }
            Spacer(minLength: 0)
            right
        }
    }
}

struct TaskRow: View {
    let r: Row
    var selected = false
    var hint = true
    var body: some View {
        HStack(spacing: 10) {
            CheckBox(checked: false).frame(width: 18)
            RoundedRectangle(cornerRadius: 1).fill(r.color).frame(width: 2.5, height: 30)
            VStack(alignment: .leading, spacing: 1) {
                (Text(r.parent.map { "↳ \($0) › " } ?? "").foregroundStyle(Theme.muted).fontWeight(.regular) + Text(r.title))
                    .font(.system(size: 14, weight: .medium)).lineLimit(1)
                Text(r.meta).font(.system(size: 11.5)).foregroundStyle(r.due ? Theme.due : Theme.muted).lineLimit(1)
            }
            Spacer(minLength: 4)
            if selected && hint { Text("⌘↩ done").font(.mono(10.5)).foregroundStyle(Theme.muted).fixedSize() }
            else { Text(r.length).font(.mono(10.5)).foregroundStyle(Theme.faint) }
        }
        .padding(.horizontal, 10).padding(.vertical, 6)
        .background(selected ? Theme.accent.opacity(0.16) : .clear, in: RoundedRectangle(cornerRadius: 10))
    }
}

/// What's typed, in quick add's colours, and what it will make.
struct Typed { var runs: [(String, Color)], title: String, chips: [QAChip] }
@MainActor let dentist = Typed(runs: [("Call the dentist ", Theme.ink), ("3:30pm 30m ", Theme.accentInk), ("#personal", Theme.mkClass)],
                    title: "Call the dentist", chips: [QAChip(text: "Personal", style: .filled(me)), QAChip(text: "Do today · 3:30 PM–4:00 PM", style: .outline(Theme.accentInk))])
@MainActor let study = Typed(runs: [("Study group ", Theme.ink), ("fri 2pm 1h ", Theme.accentInk), ("#ics33", Theme.mkClass)],
                  title: "Study group", chips: [QAChip(text: "ICS 33", style: .filled(uci)), QAChip(text: "Do Fri, Jan 15 · 2:00 PM–3:00 PM", style: .outline(Theme.accentInk))])
let dentistGhost = Ghost(title: "Call the dentist", s: hm(15, 30), e: hm(16), color: me)
let studyGhost = Ghost(title: "Study group", s: hm(14), e: hm(15), color: uci)

/// A and B in one box: List (as now), Day (B) or Both (A), always at the right of the field.
/// While typing in the narrow box it's icons only, so the line keeps its room.
struct ViewSwitch: View {
    let on: String
    var icons = false
    var body: some View {
        HStack(spacing: 2) {
            ForEach([("List", "list.bullet"), ("Day", "calendar.day.timeline.left"), ("Both", "rectangle.split.2x1")], id: \.0) { name, icon in
                HStack(spacing: 5) { Image(systemName: icon).font(.system(size: 11, weight: .medium)); if !icons { Text(name).font(.system(size: 12, weight: .medium)) } }
                    .foregroundStyle(name == on ? Theme.ink : Theme.muted).padding(.horizontal, 9).frame(height: 24)
                    .background(name == on ? Theme.ink.opacity(0.14) : .clear, in: RoundedRectangle(cornerRadius: 6))
            }
        }
        .padding(2).background(Theme.field, in: RoundedRectangle(cornerRadius: 8)).fixedSize()
    }
}

struct Field: View {
    let typed: Typed?
    var mode: String? = nil
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: typed == nil ? "magnifyingglass" : "plus.circle.fill").font(.system(size: 20, weight: .medium))
                .foregroundStyle(typed == nil ? Theme.muted : Theme.accent).frame(width: 24)
            HStack(spacing: 1) {
                if let t = typed { t.runs.reduce(Text("")) { $0 + Text($1.0).foregroundStyle($1.1) }.font(.system(size: 20)) }
                Rectangle().fill(Theme.accent).frame(width: 2, height: 23)
                if typed == nil { Text("Add a task, or find one").font(.system(size: 20)).foregroundStyle(Theme.faint) }
            }
            Spacer(minLength: 0)
            if typed != nil {
                Text("↩ Add").font(.mono(11, .medium)).foregroundStyle(Theme.muted).padding(.horizontal, 7).padding(.vertical, 3)
                    .background(Theme.field, in: RoundedRectangle(cornerRadius: 5))
            }
            if let mode { ViewSwitch(on: mode, icons: typed != nil && mode != "Both") }
        }
        .padding(.leading, 18).padding(.trailing, mode == nil ? 18 : 14).frame(height: 60)
    }
}

struct AddRow: View {
    let t: Typed
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "plus").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.accentInk).frame(width: 18).padding(.top, 8)
            Flow(spacing: 6) {
                Text(t.title).font(.system(size: 15, weight: .semibold)).padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Theme.field, in: RoundedRectangle(cornerRadius: 6))
                ForEach(Array(t.chips.enumerated()), id: \.offset) { _, c in c }
            }
        }
        .padding(.horizontal, 10).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.accent.opacity(0.16), in: RoundedRectangle(cornerRadius: 10))
    }
}

struct Foot: View {
    let keys: [String]
    var body: some View {
        HStack(spacing: 14) { ForEach(keys, id: \.self) { Text($0) }; Spacer(); Text("esc") }
            .font(.mono(10.5)).foregroundStyle(Theme.faint).padding(.horizontal, 18).padding(.vertical, 9).background(Theme.field.opacity(0.5))
    }
}
@MainActor var rule: some View { Rectangle().fill(Theme.ink.opacity(0.11)).frame(height: 1) }

// MARK: - A · Side by side

struct BoxA: View {
    let day: DayData
    var typed: Typed? = nil
    var ghost: Ghost? = nil
    var mode: String? = nil
    var body: some View {
        VStack(spacing: 0) {
            Field(typed: typed, mode: mode)
            rule
            HStack(alignment: .top, spacing: 0) {
                VStack(alignment: .leading, spacing: 2) {
                    if let typed { AddRow(t: typed).padding(.bottom, 4) }
                    HStack { Label2("No time yet · \(day.rows.count)"); Spacer() }.padding(.horizontal, 10).padding(.top, 8).padding(.bottom, 4)
                    ForEach(Array(day.rows.enumerated()), id: \.element.id) { n, r in TaskRow(r: r, selected: typed == nil && n == 0) }
                    Spacer(minLength: 0)
                    Text("Drag one onto a time to block it").font(.system(size: 11.5)).foregroundStyle(Theme.faint).padding(.horizontal, 10).padding(.bottom, 6)
                }
                .padding(8).frame(width: 390)
                Rectangle().fill(Theme.ink.opacity(0.11)).frame(width: 1)
                VStack(spacing: 0) {
                    VStack(spacing: 8) {
                        DateHead(day: day) { Text(day.plan).font(.mono(10)).foregroundStyle(day.over ? Theme.due : Theme.faint) }
                        SpanBar(day: day)
                    }
                    .padding(.leading, 16).padding(.trailing, 14).padding(.top, 11).padding(.bottom, 9)
                    rule
                    Hours(day: day, hourH: 42, width: 539, ghost: ghost)
                }
                .background(Theme.bg.opacity(0.35))
            }
            .fixedSize(horizontal: false, vertical: true)
            Foot(keys: ["↑↓ choose", typed == nil ? "↩ open" : "↩ add", "⌘↩ done", mode == nil ? "⇥ calendar" : "⇥ list"])
        }
        .frame(width: 930)
    }
}

// MARK: - B · A Day tab

struct BoxB: View {
    let day: DayData
    var typed: Typed? = nil
    var ghost: Ghost? = nil
    var mode: String? = nil
    var body: some View {
        VStack(spacing: 0) {
            Field(typed: typed, mode: mode)
            rule
            if let typed { AddRow(t: typed).padding(8); rule }
            VStack(alignment: .leading, spacing: 8) {
                DateHead(day: day) {
                    if mode != nil { Text(day.plan).font(.mono(10)).foregroundStyle(day.over ? Theme.due : Theme.faint) }
                    else { HStack(spacing: 2) {
                        ForEach(["List", "Day"], id: \.self) { s in
                            Text(s).font(.system(size: 12, weight: .medium)).foregroundStyle(s == "Day" ? Theme.ink : Theme.muted)
                                .padding(.horizontal, 12).padding(.vertical, 3)
                                .background(s == "Day" ? Theme.raised : .clear, in: RoundedRectangle(cornerRadius: 5))
                        }
                    }.padding(2).background(Theme.field, in: RoundedRectangle(cornerRadius: 7)) }
                }
                if typed == nil {
                    HStack { Label2("No time yet · \(day.rows.count)"); Spacer(); if mode == nil { Text(day.plan).font(.mono(10)).foregroundStyle(day.over ? Theme.due : Theme.faint) } }
                    HStack(spacing: 6) {
                        ForEach(day.rows) { r in
                            Text((r.parent == nil ? "" : "↳ ") + r.title).font(.system(size: 12, weight: .medium)).fixedSize()
                                .padding(.leading, 10).padding(.trailing, 8).frame(height: 26).background(Theme.card, in: RoundedRectangle(cornerRadius: 5))
                                .overlay(RoundedRectangle(cornerRadius: 5).stroke(Theme.line))
                                .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 5).fill(r.color).frame(width: 2.5) }
                        }
                    }
                }
                SpanBar(day: day)
            }
            .padding(.horizontal, 18).padding(.vertical, 10)
            rule
            Hours(day: day, hourH: 40, width: 636, ghost: ghost).background(Theme.bg.opacity(0.35))
            Foot(keys: ["↑↓ choose", typed == nil ? "↩ open" : "↩ add", "⌘↩ done", mode == nil ? "⇥ list" : "⇥ both"])
        }
        .frame(width: 640)
    }
}

// MARK: - C · A ribbon

struct Ribbon: View {
    let day: DayData
    var ghost: Ghost? = nil
    let width: CGFloat
    private let from = 9, to = 20
    private func x(_ m: Int) -> CGFloat { CGFloat(m - from * 60) / CGFloat((to - from) * 60) * width }
    var body: some View {
        let top: CGFloat = 18, h: CGFloat = 58
        ZStack(alignment: .topLeading) {
            ForEach(from..<to, id: \.self) { n in
                Text(hour(n).replacingOccurrences(of: " ", with: "")).font(.mono(9.5)).foregroundStyle(Theme.faint).offset(x: x(n * 60) + 3)
                Rectangle().fill(Theme.ink.opacity(0.09)).frame(width: 1, height: h + 14).offset(x: x(n * 60), y: 4)
            }
            ForEach(Array(day.focus.enumerated()), id: \.offset) { _, f in
                RoundedRectangle(cornerRadius: 5).fill(Theme.focus)
                    .overlay(RoundedRectangle(cornerRadius: 5).stroke(Theme.focusBorder, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    .frame(width: x(f.1) - x(f.0), height: h + 4).offset(x: x(f.0), y: top - 2)
            }
            ForEach(day.items) { i in
                let w = x(i.e) - x(i.s) - 2, lh = h / CGFloat(i.lanes)
                let shape = RoundedRectangle(cornerRadius: 5)
                VStack(alignment: .leading, spacing: 1) {
                    Text(i.title).font(.system(size: 10.5, weight: .medium)).strikethrough(i.done).lineLimit(i.lanes == 1 && i.title.contains(" ") ? 2 : 1).minimumScaleFactor(0.8)
                }
                .foregroundStyle(i.kind == .cls ? i.color : Theme.ink)
                .padding(.leading, 6).padding(.trailing, 1).padding(.vertical, 4)
                .frame(width: w, height: lh - (i.lanes > 1 ? 1 : 0), alignment: .topLeading)
                .background(i.kind == .cls ? i.color.opacity(0.22) : i.kind == .routine ? .clear : i.kind == .event ? Theme.surface : Theme.card, in: shape)
                .overlay(shape.stroke(i.kind == .routine ? Theme.lineStrong : i.color.opacity(i.live ? 0.8 : 0.35), style: StrokeStyle(lineWidth: 1, dash: i.kind == .routine ? [4, 3] : [])))
                .overlay(alignment: .leading) { if i.kind == .block { Rectangle().fill(i.color).frame(width: 2.5) } }
                .clipShape(shape).opacity(i.done ? 0.55 : 1)
                .offset(x: x(i.s) + 1, y: top + lh * CGFloat(i.lane))
            }
            if let g = ghost {
                RoundedRectangle(cornerRadius: 5).fill(Theme.card).overlay(RoundedRectangle(cornerRadius: 5).fill(Theme.accent.opacity(0.25)))
                    .overlay(RoundedRectangle(cornerRadius: 5).stroke(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3])))
                    .frame(width: x(g.e) - x(g.s) - 2, height: h).offset(x: x(g.s) + 1, y: top)
                (Text("\(g.title) ").font(.system(size: 10.5, weight: .semibold)) + Text("3:30").font(.mono(10, .semibold))).foregroundStyle(Theme.accentInk).fixedSize().offset(x: x(g.s) + 2, y: top + h + 4)
            }
            if let d = day.due {
                Rectangle().fill(Theme.due).frame(width: 1.5, height: h + 6).offset(x: x(d.1), y: top - 2)
                Text("⚑ Lab 2 quiz 5:30").font(.system(size: 10.5, weight: .semibold)).foregroundStyle(Theme.due).fixedSize().offset(x: x(d.1) - 4, y: top + h + 4)
            }
            if let n = day.now {
                Rectangle().fill(Theme.due).frame(width: 1.5, height: h + 8).offset(x: x(n), y: top - 4)
                Circle().fill(Theme.due).frame(width: 7, height: 7).offset(x: x(n) - 3, y: top - 7)
                Text("1:50").font(.mono(9.5, .semibold)).foregroundStyle(Theme.due).offset(x: x(n) - 10, y: top + h + 5)
            }
        }
        .frame(width: width, height: top + h + 20, alignment: .topLeading)
    }
}

let listed = [
    Row(title: "Read ch. 3", meta: "WR 39C · 1:00 PM", color: uci, length: "now"),
    Row(title: "Compile sources", meta: "World Religions · 2:15 PM", color: uci, parent: "Final Paper", length: "1h"),
    Row(title: "Workout", meta: "Personal · 4:00 PM", color: me, length: "1h"),
    Row(title: "Lab 2 quiz", meta: "ICS 33 · due 5:30 PM", color: uci, due: true, length: "45m"),
    Row(title: "Review lesson 8", meta: "Fiqh", color: inst, length: "30m"),
    Row(title: "Quran", meta: "Institute · every day", color: inst, length: "30m"),
]

/// The box as it is now, with the switch.
struct BoxList: View {
    var typed: Typed? = nil
    var body: some View {
        VStack(spacing: 0) {
            Field(typed: typed, mode: "List")
            rule
            VStack(alignment: .leading, spacing: 2) {
                if let typed { AddRow(t: typed) } else {
                    Label2("Today").padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 4)
                    ForEach(Array(listed.enumerated()), id: \.element.id) { n, r in TaskRow(r: r, selected: n == 0) }
                }
            }
            .padding(8)
            Foot(keys: ["↑↓ choose", typed == nil ? "↩ open" : "↩ add", "⌘↩ done", "⇥ day"])
        }
        .frame(width: 640)
    }
}

struct BoxC: View {
    let day: DayData
    var typed: Typed? = nil
    var ghost: Ghost? = nil
    var body: some View {
        VStack(spacing: 0) {
            Field(typed: typed)
            rule
            VStack(alignment: .leading, spacing: 9) {
                DateHead(day: day) { Text(day.plan).font(.mono(10)).foregroundStyle(day.over ? Theme.due : Theme.faint) }
                SpanBar(day: day)
                Ribbon(day: day, ghost: ghost, width: 724)
            }
            .padding(.horizontal, 18).padding(.top, 11).padding(.bottom, 8)
            .background(Theme.bg.opacity(0.35))
            rule
            VStack(alignment: .leading, spacing: 2) {
                if let typed { AddRow(t: typed) } else {
                    Label2("Today").padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 4)
                    ForEach(Array(listed.enumerated()), id: \.element.id) { n, r in TaskRow(r: r, selected: n == 0) }
                }
            }
            .padding(8)
            Foot(keys: ["↑↓ choose", typed == nil ? "↩ open" : "↩ add", "⌘↩ done"])
        }
        .frame(width: 760)
    }
}

// MARK: - The pictures

struct Wallpaper: View {
    var body: some View {
        MeshGradient(width: 3, height: 3, points: [
            [0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.4, 0.6], [1, 0.5], [0, 1], [0.5, 1], [1, 1],
        ], colors: [
            Color(hex: 0x1D3B6E), Color(hex: 0x3E7CB1), Color(hex: 0xC98A4C),
            Color(hex: 0x2B6E4F), Color(hex: 0x8C5A6D), Color(hex: 0x7A4E9C),
            Color(hex: 0x0F2A2A), Color(hex: 0xB99A4A), Color(hex: 0x23305E),
        ])
    }
}

/// A caption over a box, the box on glass (imitated).
struct Shown<C: View>: View {
    let caption: String
    let dark: Bool
    @ViewBuilder var box: C
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        VStack(alignment: .leading, spacing: 12) {
            Text(caption).font(.system(size: 17, weight: .semibold)).foregroundStyle(.white).shadow(color: .black.opacity(0.5), radius: 3)
            box.foregroundStyle(Theme.ink)
                .background(dark ? Color(hex: 0x161616).opacity(0.86) : Color(hex: 0xF7F7F7).opacity(0.84))
                .clipShape(shape)
                .overlay(shape.strokeBorder(Color.white.opacity(dark ? 0.16 : 0.6), lineWidth: 1))
                .background(shape.fill(.black).shadow(color: .black.opacity(0.4), radius: 28, y: 12).mask(OutsideMask(radius: 22)))
        }
    }
}
/// Everything but the box, so its shadow doesn't darken the glass.
struct OutsideMask: View {
    let radius: CGFloat
    var body: some View {
        Rectangle().padding(-90).overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).blendMode(.destinationOut)).compositingGroup()
    }
}

@main struct Mock {
    @MainActor static func main() {
        let args = CommandLine.arguments
        guard args.count > 2 else { print("usage: mock <folder for the pictures> <JetBrainsMono.ttf>"); exit(1) }
        CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: args[2]) as CFURL, .process, nil)
        _ = NSApplication.shared
        let out = URL(fileURLWithPath: args[1])

        save("quick-box-day-a", out, VStack(alignment: .leading, spacing: 44) {
            Shown(caption: "A · Side by side: just opened", dark: true) { BoxA(day: thursday) }
            Shown(caption: "A · Side by side: typing a time shows where it lands", dark: true) { BoxA(day: thursday, typed: dentist, ghost: dentistGhost) }
        })
        save("quick-box-day-b", out, HStack(alignment: .top, spacing: 48) {
            Shown(caption: "B · A Day tab in today's box: just opened", dark: true) { BoxB(day: thursday) }
            Shown(caption: "B · A Day tab: typing a time", dark: true) { BoxB(day: thursday, typed: dentist, ghost: dentistGhost) }
        })
        save("quick-box-day-c", out, HStack(alignment: .top, spacing: 48) {
            Shown(caption: "C · A ribbon over the list: just opened", dark: true) { BoxC(day: thursday) }
            Shown(caption: "C · A ribbon: typing a time", dark: true) { BoxC(day: thursday, typed: dentist, ghost: dentistGhost) }
        })
        save("quick-box-day-switch", out, VStack(alignment: .center, spacing: 48) {
            HStack(alignment: .top, spacing: 48) {
                VStack(alignment: .leading, spacing: 40) {
                    Shown(caption: "List: as it is now", dark: true) { BoxList() }
                    Shown(caption: "Typing: the switch shrinks to icons", dark: true) { BoxList(typed: dentist) }
                }
                Shown(caption: "Day (B)", dark: true) { BoxB(day: thursday, mode: "Day") }
            }
            Shown(caption: "Both (A): the box widens", dark: true) { BoxA(day: thursday, typed: dentist, ghost: dentistGhost, mode: "Both") }
        })
        save("quick-box-day-a-light", out, dark: false, VStack(alignment: .leading, spacing: 44) {
            Shown(caption: "A · Light mode: typing another day turns the calendar to it", dark: false) { BoxA(day: friday, typed: study, ghost: studyGhost) }
        })
    }

    @MainActor static func save(_ name: String, _ out: URL, dark: Bool = true, _ v: some View) {
        let look = NSAppearance(named: dark ? .darkAqua : .aqua)!
        NSApp.appearance = look
        look.performAsCurrentDrawingAppearance {
            let r = ImageRenderer(content: v.padding(52).background(Wallpaper()).environment(\.colorScheme, dark ? .dark : .light))
            r.scale = 2
            guard let img = r.cgImage, let png = NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:]) else { print("couldn't draw \(name)"); return }
            try! png.write(to: out.appendingPathComponent(name + ".png"))
            print("\(name).png \(img.width)×\(img.height)")
        }
    }
}
