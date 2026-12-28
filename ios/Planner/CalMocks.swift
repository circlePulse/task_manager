// Mock-ups only, on this branch until Omar picks: going to a date (B3) and changing how long a block
// or an event is (B8), drawn over the real app with a made-up day. Launch with
// -shotSample YES -mock <goA|goAw|goB|goBw|goC|goCo|rzA1|rzA2|rzB1|rzB2|rzC1|rzC2>.
import SwiftUI

@MainActor enum CalMock {
    static let name: String = UserDefaults.standard.string(forKey: "mock") ?? ""
    static func on(_ prefix: String) -> Bool { !name.isEmpty && name.hasPrefix(prefix) }

    /// A full Monday, a little before 2 PM.
    static func load(_ s: Store) {
        let d = startOfDay(Date())
        func t(_ h: Int, _ m: Int = 0) -> Date { at(d, h * 60 + m) }
        s.spaces = [Space(id: "uci", name: "UCI", color: Theme.blue, tag: "uci", hex: 0x7FB0FF), Space(id: "iok", name: "Institute", color: Theme.gold, tag: "institute", hex: 0xE6BF5C), Space(id: "me", name: "Personal", color: Theme.teal, tag: "personal", hex: 0x5ED6C4)]
        s.events = [
            CalEvent(id: "m1", title: "ICS 33 lecture", start: t(10), end: t(10, 50), isClass: true, spaceId: "uci", courseId: "ics"),
            CalEvent(id: "m2", title: "Lunch with Sam", start: t(12), end: t(12, 50), isClass: false, spaceId: "me"),
            CalEvent(id: "m3", title: "Office hours", start: t(14, 30), end: t(15, 15), isClass: false, spaceId: "uci"),
            CalEvent(id: "m4", title: "Fiqh class", start: t(18), end: t(19), isClass: true, spaceId: "iok", courseId: "fiqh"),
            CalEvent(id: "m5", title: "Dinner", start: t(19, 15), end: t(20), isClass: false, spaceId: "me", routine: true),
        ]
        // The rest of the week, for Week view.
        for (i, title, h, len, cls, sp) in [(1, "WR 39C", 11, 80, true, "uci"), (1, "Halaqah", 19, 60, false, "iok"), (2, "ICS 33 lecture", 10, 50, true, "uci"), (2, "Dentist", 15, 45, false, "me"), (3, "WR 39C", 11, 80, true, "uci"), (4, "ICS 33 lecture", 10, 50, true, "uci"), (4, "Juma", 13, 60, false, "me"), (5, "Fiqh class", 10, 120, true, "iok")] {
            let day = addDays(d, i)
            s.events.append(CalEvent(id: "w\(i)\(h)", title: title, start: at(day, h * 60), end: at(day, h * 60 + len), isClass: cls, spaceId: sp))
        }
        s.tasks = [
            PTask(id: "paper", title: "Final Paper", spaceId: "uci", courseId: "rel", doDate: addDays(d, -1), doEnd: addDays(d, 3), estimate: 600, order: 0),
            PTask(id: "sources", title: "Compile sources", spaceId: "uci", courseId: "rel", estimate: 60, parentId: "paper"),
            PTask(id: "lab", title: "Lab 3 report", spaceId: "uci", courseId: "ics", doDate: d, doEnd: addDays(d, 2), estimate: 240, order: 1),
            PTask(id: "anki", title: "Anki", spaceId: "iok", doDate: d, recurrence: "FREQ=DAILY", estimate: 30, order: 2),
            PTask(id: "ps4", title: "Problem set 4", spaceId: "uci", courseId: "ics", doDate: d, estimate: 60, order: 3),
            PTask(id: "read", title: "Read ch. 3", spaceId: "uci", courseId: "wr", doDate: d, estimate: 75, order: 4),
            PTask(id: "workout", title: "Workout", spaceId: "me", doDate: d, estimate: 60, order: 5),
            PTask(id: "outline", title: "Skeleton outline", spaceId: "uci", doDate: d, estimate: 45, order: 6),
            PTask(id: "fiqh8", title: "Review lesson 8", spaceId: "iok", courseId: "fiqh", doDate: d, estimate: 30, order: 7),
            PTask(id: "email", title: "Email Prof. Reyes", spaceId: "uci", doDate: d, estimate: 15, order: 8),
            PTask(id: "laundry", title: "Laundry", spaceId: "me", doDate: d, estimate: 60, order: 9),
            PTask(id: "quiz", title: "Lab 2 quiz", spaceId: "uci", courseId: "ics", due: t(17, 30), order: 10),
            PTask(id: "midterm", title: "Midterm review", spaceId: "uci", courseId: "ics", doDate: addDays(d, 1), estimate: 90, order: 11),
        ]
        // Mid-drag, the block is as long as it has been pulled.
        let end = on("rz") && name.hasSuffix("2") ? t(17, 30) : t(17)
        s.blocks = [
            Block(id: "b1", taskId: "anki", start: t(9), end: t(9, 30), done: true),
            Block(id: "b2", taskId: "ps4", start: t(11), end: t(11, 45), done: true),
            Block(id: "b3", taskId: "read", start: t(13), end: t(14, 15)),
            Block(id: "b4", taskId: "sources", start: t(14, 30), end: t(15, 30)),
            Block(id: "pull", taskId: "workout", start: t(16), end: end),
            Block(id: "b6", taskId: "midterm", start: at(addDays(d, 1), 900), end: at(addDays(d, 1), 990)),
            Block(id: "b7", taskId: "paper", start: at(addDays(d, 2), 780), end: at(addDays(d, 2), 900)),
            Block(id: "b8", taskId: "lab", start: at(addDays(d, 2), 960), end: at(addDays(d, 2), 1080)),
            Block(id: "b9", taskId: "paper", start: at(addDays(d, 3), 840), end: at(addDays(d, 3), 960)),
            Block(id: "b10", taskId: "anki", start: at(addDays(d, 5), 780), end: at(addDays(d, 5), 810)),
        ]
        s.entries = [Entry(id: "n1", taskId: "anki", start: t(9, 2), end: t(9, 31)), Entry(id: "n2", taskId: "ps4", start: t(11), end: t(11, 41))]
        let f = [FocusRange(start: 540, end: 600), FocusRange(start: 780, end: 990)]
        s.focus = Dictionary(uniqueKeysWithValues: (1...7).map { ($0, f) })
        s.weekStart = 1
        s.weekView = name.hasSuffix("w")
        s.detent = on("goB") ? .medium : .height(140)
    }
}

// MARK: - B3: go to a date

/// A month to pick a day from: today green, the day shown filled, its week shaded in Week view.
struct MonthPick: View {
    @Environment(Store.self) private var store
    var cell: CGFloat = 40
    var body: some View {
        let first = cal.date(from: cal.dateComponents([.year, .month], from: store.day))!
        let start = weekOf(first)
        let rows = daysBetween(start, cal.date(byAdding: .month, value: 1, to: first)!) > 35 ? 6 : 5
        VStack(spacing: 2) {
            HStack(spacing: 0) {
                Text(first.formatted(.dateTime.month(.wide).year())).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.ink)
                Spacer()
                Text("TODAY").font(.mono(11, .medium)).foregroundStyle(Theme.accentInk).padding(.horizontal, 12).frame(height: 30)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.line)).padding(.trailing, 6)
                Image(systemName: "chevron.left").frame(width: 40, height: 40)
                Image(systemName: "chevron.right").frame(width: 40, height: 40)
            }
            .font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.muted)
            .padding(.leading, 10)
            HStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { i in
                    Text(["S", "M", "T", "W", "T", "F", "S"][store.weekdaysInOrder[i]]).font(.mono(10.5, .medium)).foregroundStyle(Theme.faint).frame(maxWidth: .infinity)
                }
            }
            .padding(.bottom, 2)
            ForEach(0..<rows, id: \.self) { r in
                HStack(spacing: 0) {
                    ForEach(0..<7, id: \.self) { i in day(addDays(start, r * 7 + i), in: first) }
                }
                .background {
                    if store.weekView && sameDay(weekOf(store.day), addDays(start, r * 7)) { RoundedRectangle(cornerRadius: cell / 2).fill(Theme.accent.opacity(0.14)) }
                }
            }
        }
    }
    private func day(_ d: Date, in first: Date) -> some View {
        let today = sameDay(d, Date()), on = sameDay(d, store.day), out = !cal.isDate(d, equalTo: first, toGranularity: .month)
        return Text("\(cal.component(.day, from: d))").font(.mono(15, on || today ? .bold : .regular))
            .foregroundStyle(on ? (today ? Theme.onAccent : Theme.bg) : today ? Theme.accentInk : out ? Theme.faint.opacity(0.55) : Theme.ink)
            .frame(width: cell - 4, height: cell - 4)
            .background(on ? (today ? Theme.accent : Theme.ink) : .clear, in: Circle())
            .frame(maxWidth: .infinity, minHeight: cell)
    }
}

/// A: the month drops down from the title.
struct MockDropDown: View {
    var body: some View {
        MonthPick().padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 10)
            .background(Theme.card)
            .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: 18, bottomTrailingRadius: 18))
            .overlay(alignment: .bottom) { UnevenRoundedRectangle(bottomLeadingRadius: 18, bottomTrailingRadius: 18).stroke(Theme.line) }
            .shadow(color: .black.opacity(0.35), radius: 18, y: 10)
    }
}

/// B: the card becomes the month, with a box to type a day in.
struct MockGoSheet: View {
    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                HStack(spacing: 8) {
                    Image(systemName: "calendar").foregroundStyle(Theme.muted)
                    Text("fri, dec 12, next mon, 3/14…").foregroundStyle(Theme.faint)
                    Spacer(minLength: 0)
                }
                .font(.system(size: 16)).padding(.horizontal, 14).frame(height: 42).background(Theme.field, in: Capsule())
                Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.muted).sheetCircle()
            }
            .padding(.horizontal, 16).padding(.top, 18)
            MonthPick(cell: 42).padding(.horizontal, 10)
            Spacer(minLength: 0)
        }
    }
}

/// C: the week always under the header; pulled down, the month.
struct MockWeekStrip: View {
    @Environment(Store.self) private var store
    let open: Bool
    var body: some View {
        VStack(spacing: 4) {
            if open { MonthPick(cell: 38) } else {
                HStack(spacing: 0) {
                    ForEach(0..<7, id: \.self) { i in
                        let d = addDays(weekOf(store.day), i), on = sameDay(d, store.day)
                        VStack(spacing: 1) {
                            Text(fmtWeekday(d).uppercased()).font(.mono(9, .semibold)).foregroundStyle(on ? Theme.accentInk : Theme.faint)
                            Text("\(cal.component(.day, from: d))").font(.system(size: 16, weight: on ? .bold : .medium)).foregroundStyle(on ? Theme.onAccent : Theme.ink)
                                .frame(width: 30, height: 30).background(on ? Theme.accent : .clear, in: Circle())
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            }
            Capsule().fill(Theme.lineStrong).frame(width: 36, height: 4)
        }
        .padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 6)
        .background(Theme.bg)
        .overlay(alignment: .bottom) { Theme.line.frame(height: 1) }
    }
}

// MARK: - B8: change how long it is

/// What each option draws on an item, over its block.
struct MockResize: View {
    let item: DayCalendar.Item
    let hourH: CGFloat
    private var mine: Bool { item.id == "pull" }
    private var tall: Bool { item.end.timeIntervalSince(item.start) >= 1500 }
    var body: some View {
        let live = CalMock.name.hasSuffix("2")
        ZStack {
            // A: a small grip at the foot of everything.
            if CalMock.on("rzA"), tall, !(mine && live) {
                VStack { Spacer(); Capsule().fill(Theme.ink.opacity(0.32)).frame(width: 24, height: 3).padding(.bottom, 3) }
            }
            if mine, live || CalMock.on("rzC") {
                RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, lineWidth: 1.5)
                VStack {
                    if CalMock.on("rzA") { Spacer() } else { handle.offset(y: -7); Spacer() }
                    handle.offset(y: 7)
                }
            }
            if mine, live {
                // Where it ended before, the new times, and the finger.
                VStack(spacing: 0) {
                    Color.clear.frame(height: hourH - 2)
                    Line().stroke(Theme.accent.opacity(0.7), style: StrokeStyle(lineWidth: 1, dash: [4, 3])).frame(height: 1)
                    Spacer(minLength: 0)
                }
                VStack { Spacer(); Circle().fill(.white.opacity(0.28)).overlay(Circle().stroke(.white.opacity(0.5))).frame(width: 46, height: 46).offset(y: 24) }
            }
        }
        .overlay(alignment: .top) { if mine, live { times.offset(y: -40) } }
        .overlay(alignment: .topTrailing) { if mine, CalMock.name == "rzC1" { bar.offset(y: -50) } }
        .allowsHitTesting(false)
    }
    private var handle: some View {
        Capsule().fill(Theme.accent).frame(width: 34, height: 7).overlay(Capsule().stroke(Theme.bg, lineWidth: 1.5)).frame(height: 14)
    }
    private var times: some View {
        Text("\(fmtRange(item.start, item.end)) · \(fmtMinutes(minutesOf(item.end) - minutesOf(item.start)))").font(.mono(13, .semibold)).foregroundStyle(Theme.onAccent)
            .padding(.horizontal, 12).padding(.vertical, 6).background(Theme.accent, in: Capsule()).fixedSize()
    }
    private var bar: some View {
        HStack(spacing: 0) {
            ForEach(["play.fill", "timer", "checkmark", "arrow.right", "arrow.up.right", "ellipsis"], id: \.self) { i in
                Image(systemName: i).font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.ink).frame(width: 42, height: 40)
            }
        }
        .background(Theme.raised, in: RoundedRectangle(cornerRadius: 12)).overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.lineStrong))
        .shadow(color: .black.opacity(0.35), radius: 10, y: 4).fixedSize()
    }
    private struct Line: Shape { func path(in r: CGRect) -> Path { Path { $0.move(to: CGPoint(x: 0, y: r.midY)); $0.addLine(to: CGPoint(x: r.width, y: r.midY)) } } }
}
