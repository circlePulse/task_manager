// Debug only: the widgets and the Live Activity drawn at their real sizes on a wallpaper, for
// screenshots in the simulator (launch with -shotWidgets YES). The real ones live in the widget
// extension and can't be placed on a Home Screen from a script.
#if DEBUG
import SwiftUI
import WidgetKit

/// The app's lists; with -shotAllDone YES, as they are once everything is ticked, and with
/// -shotNextMorning YES, those same lists read the morning after. -shotTimedOnly YES: everything
/// left has a time, so Today's own list is empty.
@MainActor private func galleryGlance(_ store: Store) -> Glance {
    let d = UserDefaults.standard
    var g = store.glance
    if d.bool(forKey: "shotTimedOnly") { g.lists["today"] = []; g.lists["upNextFill"] = []; g.left = g.lists["upNext"]?.count; return g }
    guard d.bool(forKey: "shotAllDone") || d.bool(forKey: "shotNextMorning") else { return g }
    g.tasks = []; g.lists = [:]; g.left = 0; g.done = 6
    let morning = at(addDays(startOfDay(.now), 1), 7 * 60)
    return (d.bool(forKey: "shotNextMorning") ? g.on(morning) : g).shown
}

struct WidgetGallery: View {
    @Environment(Store.self) private var store
    var body: some View {
        let glance = galleryGlance(store)
        let entry = ListEntry(date: .now, glance: glance, config: ListConfig())
        let upNextConfig: ListConfig = { let c = ListConfig(); c.list = .upNext; return c }()
        let next = ListEntry(date: .now, glance: glance, config: upNextConfig)
        let s = TimerAttributes.ContentState(ends: .now.addingTimeInterval(18 * 60 + 42), paused: false, left: 0, length: 25 * 60, next: "3:00 Final Paper")
        let a = TimerAttributes(taskId: "t4", title: "Read ch. 3", label: "WR 39C", hex: 0x7FB0FF)
        ScrollView {
            if UserDefaults.standard.bool(forKey: "shotLookMock") { LookMock() } else if UserDefaults.standard.bool(forKey: "shotTimerMock") { MediumTimerMock() } else if UserDefaults.standard.bool(forKey: "shotWeekFocus") { WeekFocusMock() } else if UserDefaults.standard.bool(forKey: "shotDayMock") { DayListMock() } else if UserDefaults.standard.bool(forKey: "shotLive") { LiveGallery() } else if UserDefaults.standard.bool(forKey: "shotMedium") { MediumGallery() } else if UserDefaults.standard.bool(forKey: "shotTitleFit") { TitleFitMocks() } else {
            VStack(spacing: 22) {
                TimerLockView(a: a, s: s)
                    .background(Color(hex: 0x141414).opacity(0.85), in: RoundedRectangle(cornerRadius: 24))
                HStack(alignment: .top, spacing: 20) {
                    ListWidgetView(entry: entry, family: .systemSmall)
                        .padding(16).frame(width: 170, height: 170)  // iOS's own widget margins
                        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
                    VStack(spacing: 2) {
                        Text("9:41").font(.system(size: 44, weight: .semibold)).foregroundStyle(.white.opacity(0.9))
                        ListWidgetView(entry: entry, family: .accessoryRectangular)
                            .foregroundStyle(.white)
                            .frame(width: 160, height: 72)
                    }
                }
                HStack(alignment: .top, spacing: 20) {
                    ListWidgetView(entry: next, family: .systemSmall)
                        .padding(16).frame(width: 170, height: 170)
                        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
                    ListWidgetView(entry: next, family: .accessoryRectangular)
                        .foregroundStyle(.white)
                        .frame(width: 160, height: 72)
                }
            }
            .padding(.top, 70).padding(.horizontal, 16)
            }
        }
        .background(LinearGradient(colors: [Color(hex: 0x123A2A), Color(hex: 0x030605)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }
}

/// Mock-ups: ways to fit a title too long for the small widget (launch with -shotWidgets YES -shotTitleFit YES).
private struct TitleFitMocks: View {
    enum Style: String, CaseIterable { case a = "A · Ellipsis (now)", b = "B · Fades under the time", c = "C · Tighter, then shrink", d = "D · Two lines", e = "E · Time above, fades out" }
    struct Row: Identifiable { let id = UUID(); let title: String; let time: String?; let hex: UInt32; var parent: String? = nil }
    let rows = [Row(title: "Read chapter 3 of the Writing reader", time: "2:00", hex: 0x7FB0FF),
                Row(title: "Front 2 and review of last week", time: "3:15", hex: 0xE5C07B, parent: "Quran"),
                Row(title: "Submit year recap", time: nil, hex: 0xA3ACA8)]

    var body: some View {
        LazyVGrid(columns: [GridItem(.fixed(170), spacing: 20), GridItem(.fixed(170))], spacing: 14) {
            ForEach(UserDefaults.standard.bool(forKey: "shotOnlyC") ? [.c] : Style.allCases, id: \.self) { s in
                VStack(alignment: .leading, spacing: 6) {
                    widget(s)
                    Text(s.rawValue).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
                }
            }
        }
        .padding(.top, 70).padding(.horizontal, 16)
    }

    private func widget(_ s: Style) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text("Up next").font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                Spacer(minLength: 4)
                Text("5").font(.system(size: 22, weight: .bold)).foregroundStyle(W.accent)
            }
            .padding(.bottom, 4)
            ForEach(rows) { r in row(r, s).frame(maxHeight: .infinity) }
        }
        .padding(16).frame(width: 170, height: 170)
        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
        .environment(\.colorScheme, .dark)
    }

    @ViewBuilder private func row(_ r: Row, _ s: Style) -> some View {
        HStack(spacing: s == .c ? 7 : 10) {
            Circle().stroke(Color(hex: r.hex).opacity(0.9), lineWidth: 1.6).frame(width: 19, height: 19)
            switch s {
            case .a, .c, .d:
                HStack(spacing: s == .c ? 3 : 6) {
                    VStack(alignment: .leading, spacing: 0) {
                        if let p = r.parent { Text("\(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted).lineLimit(1) }
                        Text(r.title).font(.system(size: s == .d ? 12.5 : 14, weight: .medium)).foregroundStyle(W.ink)
                            .lineLimit(s == .d && r.parent == nil ? 2 : 1).minimumScaleFactor(s == .c ? 0.7 : 0.85)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                    if let t = r.time { Text(t).font(W.mono(s == .c ? 9.5 : 10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                }
            case .b:
                // The title runs the full width; the time sits on top, and the title fades out under it.
                ZStack(alignment: .trailing) {
                    VStack(alignment: .leading, spacing: 0) {
                        if let p = r.parent { Text("\(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted).lineLimit(1) }
                        Text(r.title).font(.system(size: 14, weight: .medium)).foregroundStyle(W.ink).lineLimit(1).fixedSize()
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                    .clipped()
                    .mask(LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: r.time == nil ? 0.82 : 0.5), .init(color: .clear, location: r.time == nil ? 1 : 0.74)], startPoint: .leading, endPoint: .trailing))
                    .clipped()
                    if let t = r.time { Text(t).font(W.mono(10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                }
            case .e:
                // The time goes on the small line above (with the parent); the title gets the whole width and fades at the edge.
                VStack(alignment: .leading, spacing: 0) {
                    if r.time != nil || r.parent != nil {
                        HStack(spacing: 4) {
                            if let t = r.time { Text(t).font(W.mono(10, .semibold)).foregroundStyle(W.accentInk) }
                            if let p = r.parent { Text("· \(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted) }
                        }
                        .lineLimit(1)
                    }
                    Text(r.title).font(.system(size: 14, weight: .medium)).foregroundStyle(W.ink).lineLimit(1).fixedSize()
                        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                        .clipped()
                        .mask(LinearGradient(stops: [.init(color: .black, location: 0.8), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing))
                        .clipped()
                }
            }
        }
    }
}

/// The real medium widget in each layout, from the app's lists (launch with -shotWidgets YES -shotMedium YES).
private struct MediumGallery: View {
    @Environment(Store.self) private var store
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach([(MediumLayout.count, "Count and list"), (.twoLists, "Up next and Today"), (.nextBig, "Next, with Start"), (.dayStrip, "Day strip")], id: \.0) { layout, name in
                let c: ListConfig = { let c = ListConfig(); c.list = UserDefaults.standard.bool(forKey: "shotTimedOnly") ? .today : .upNext; c.layout = layout; return c }()
                VStack(alignment: .leading, spacing: 5) {
                    ListWidgetView(entry: ListEntry(date: .now, glance: galleryGlance(store), config: c), family: .systemMedium)
                        .padding(16).frame(width: 360, height: 170)
                        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
                    Text(name).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
                }
            }
        }
        .padding(.top, 60).padding(.horizontal, 16)
    }
}

/// Mock-ups: the medium Home Screen widget (launch with -shotWidgets YES -shotMedium YES).
private struct MediumMocks: View {
    struct Row: Identifiable { let id = UUID(); let title: String; var time: String? = nil; var hex: UInt32 = 0x7FB0FF; var parent: String? = nil; var repeats = false; var cls: String? = nil }
    let next = [Row(title: "Choose thesis", time: "12:30", hex: 0x7FB0FF, parent: "Final Paper", cls: "World Religions II"),
                Row(title: "Front 2", time: "1:15", hex: 0xB5BD68, parent: "Quran"),
                Row(title: "Skeleton outline", time: "4:00", hex: 0x7FB0FF, parent: "Final Paper"),
                Row(title: "Compile sources for the final paper", time: "5:30", hex: 0x7FB0FF, parent: "Final Paper")]
    let today = [Row(title: "Anki (complete all decks)", hex: 0xE5C07B, repeats: true),
                 Row(title: "Finish Exercise set 8 ICS H32", hex: 0x7FB0FF),
                 Row(title: "Go over 9 and 10 with Claude", hex: 0xA3ACA8),
                 Row(title: "Weightlifting", hex: 0xA3ACA8, repeats: true)]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            card("A · Count and list (like the one you showed)") { a }
            card("B · Up next beside Today") { b }
            card("C · The next one, big, with Start") { c }
            card("D · Today's day strip, then what's next") { d }
        }
        .padding(.top, 60).padding(.horizontal, 16)
    }

    private func card<V: View>(_ name: String, @ViewBuilder _ v: () -> V) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            v().padding(16).frame(width: 360, height: 170).background(W.bg, in: RoundedRectangle(cornerRadius: 24)).environment(\.colorScheme, .dark)
            Text(name).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
        }
    }

    // Shared row: circle, (parent), title fading before the time.
    private func row(_ r: Row, size: CGFloat = 14, showTime: Bool = true) -> some View {
        HStack(spacing: 9) {
            Circle().stroke(Color(hex: r.hex).opacity(0.9), lineWidth: 1.6).frame(width: 18, height: 18)
            VStack(alignment: .leading, spacing: 0) {
                if let p = r.parent { Text("\(p) ›").font(.system(size: 10)).foregroundStyle(W.muted).lineLimit(1) }
                Text(r.title).font(.system(size: size, weight: .medium)).foregroundStyle(W.ink).lineLimit(1).fixedSize()
            }
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading).clipped()
            .mask(W.fade(beforeTime: nil))
            if showTime, let t = r.time { Text(t).font(W.mono(10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
            if r.repeats { Image(systemName: "repeat").font(.system(size: 11, weight: .semibold)).foregroundStyle(W.muted) }
        }
        .frame(maxHeight: .infinity)
    }

    // A: the list's count on the left, four rows on the right.
    private var a: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading) {
                Image(systemName: "list.bullet.rectangle").font(.system(size: 18, weight: .semibold)).foregroundStyle(W.accent)
                    .frame(width: 38, height: 38).background(W.accent.opacity(0.15), in: Circle())
                Spacer()
                Text("5").font(.system(size: 38, weight: .bold)).foregroundStyle(W.ink)
                Text("Up next").font(.system(size: 14, weight: .bold)).foregroundStyle(W.ink)
            }
            .frame(width: 78, alignment: .leading)
            VStack(spacing: 0) { ForEach(next) { row($0) } }
        }
    }

    // B: two columns, timed on the left, Today on the right.
    private var b: some View {
        HStack(alignment: .top, spacing: 12) {
            column("Up next", "4", next.prefix(3))
            Rectangle().fill(W.line).frame(width: 1)
            column("Today", "4", today.prefix(3))
        }
    }
    private func column(_ name: String, _ n: String, _ rows: ArraySlice<Row>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(name).font(.system(size: 13, weight: .bold)).foregroundStyle(W.ink)
                Spacer()
                Text(n).font(.system(size: 17, weight: .bold)).foregroundStyle(W.accent)
            }
            ForEach(Array(rows)) { r in
                VStack(alignment: .leading, spacing: 0) {
                    if let t = r.time { Text(t).font(W.mono(9.5, .medium)).foregroundStyle(W.accentInk) }
                    row(Row(title: r.title, hex: r.hex, repeats: r.repeats), size: 13)
                }
            }
        }
    }

    // C: the next block large on the left with Start; the rest on the right.
    private var c: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 3) {
                Text("NEXT · 12:30").font(W.mono(10.5, .semibold)).foregroundStyle(W.accentInk)
                Text("Final Paper ›").font(.system(size: 11)).foregroundStyle(W.muted)
                Text("Choose thesis").font(.system(size: 19, weight: .bold)).foregroundStyle(W.ink).lineLimit(2)
                Text("in 32 min · 30m").font(.system(size: 11.5)).foregroundStyle(W.muted)
                Spacer(minLength: 4)
                Label("Start", systemImage: "play.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 12).padding(.vertical, 6).background(W.btn, in: Capsule())
            }
            .frame(width: 140, alignment: .leading)
            VStack(spacing: 0) { ForEach(next.dropFirst()) { row($0, size: 13) } }
        }
    }

    // D: a strip of today's hours with the blocks on it and now; then the next two.
    private var d: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text("Up next").font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                Text("4 left · 3h 10m planned").font(.system(size: 11.5)).foregroundStyle(W.muted)
                Spacer()
            }
            GeometryReader { g in
                let w = g.size.width, x = { (h: Double) in CGFloat((h - 9) / 13) * w }
                ZStack(alignment: .leading) {
                    Capsule().fill(W.line.opacity(0.5)).frame(height: 14)
                    ForEach([(12.5, 13.0, 0x7FB0FF), (13.25, 13.92, 0xB5BD68), (14.5, 15.5, 0xA3ACA8), (16.0, 17.5, 0x7FB0FF), (17.5, 18.5, 0x7FB0FF), (19.25, 20.75, 0xA3ACA8)], id: \.0) { s, e, c in
                        RoundedRectangle(cornerRadius: 3).fill(Color(hex: UInt32(c)).opacity(0.85)).frame(width: x(e) - x(s) - 1, height: 14).offset(x: x(s))
                    }
                    Rectangle().fill(Color(hex: 0xF87171)).frame(width: 2, height: 22).offset(x: x(11.97))
                }
                HStack { ForEach(["9", "12", "3", "6", "10"], id: \.self) { Text($0).font(W.mono(9)).foregroundStyle(W.muted); if $0 != "10" { Spacer() } } }
                    .offset(y: 20)
            }
            .frame(height: 32)
            // One line each: the parent goes in front of the title, smaller.
            VStack(spacing: 6) {
                ForEach(next.prefix(2)) { r in
                    HStack(spacing: 8) {
                        Circle().stroke(Color(hex: r.hex).opacity(0.9), lineWidth: 1.6).frame(width: 17, height: 17)
                        (Text(r.parent.map { "\($0) › " } ?? "").font(.system(size: 11)).foregroundColor(W.muted) + Text(r.title).font(.system(size: 13.5, weight: .medium)).foregroundColor(W.ink))
                            .lineLimit(1).fixedSize()
                            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading).clipped().mask(W.fade(beforeTime: nil))
                        if let t = r.time { Text(t).font(W.mono(10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                    }
                }
            }
        }
    }
}
#endif

#if DEBUG
/// The Live Activity in each kind of timer, with the real views (launch with -shotWidgets YES -shotLive YES).
struct LiveGallery: View {
    typealias S = TimerAttributes.ContentState
    private static var states: (pomo: S, brk: S, open: S, paused: S) {
        let pomo = S(ends: .now.addingTimeInterval(18 * 60 + 42), paused: false, left: 0, length: 25 * 60, next: "3:00 Final Paper")
        var brk = pomo; brk.phase = "short"; brk.length = 5 * 60; brk.ends = .now.addingTimeInterval(3 * 60 + 10)
        let open = S(ends: .now, paused: false, left: 0, length: 0, next: "3:00 Final Paper", countsUp: true, started: .now.addingTimeInterval(-(42 * 60 + 5)))
        var paused = open; paused.paused = true; paused.left = 42 * 60 + 5
        return (pomo, brk, open, paused)
    }
    var body: some View {
        let (pomo, brk, open, paused) = Self.states
        let task = TimerAttributes(taskId: "t4", title: "Read ch. 3", label: "WR 39C", hex: 0x7FB0FF)
        let part = TimerAttributes(taskId: "k1", title: "Juz 12", label: "Institute", hex: 0xE5C07B, parent: "Quran")
        let rows: [(String, TimerAttributes, S)] = [("Pomodoro, a task", task, pomo), ("Pomodoro, a subtask", part, pomo), ("Break", part, brk),
                                                  ("Open-ended timer, a subtask", part, open), ("Open-ended, paused", task, paused)]
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(UserDefaults.standard.bool(forKey: "shotIsland") ? [] : Array(rows.indices), id: \.self) { i in
                    Text(rows[i].0).font(.caption.monospaced()).foregroundStyle(.white.opacity(0.7))
                    TimerLockView(a: rows[i].1, s: rows[i].2)
                        .background(Color(hex: 0x141414).opacity(0.85), in: RoundedRectangle(cornerRadius: 24))
                }
                Text("Dynamic Island, open: a subtask, pomodoro then timer").font(.caption.monospaced()).foregroundStyle(.white.opacity(0.7))
                ForEach([pomo, open], id: \.self) { s in island(part, s) }
            }
            .padding(.top, 60).padding(.horizontal, 12)
        }
        .background(LinearGradient(colors: [Color(hex: 0x123A2A), Color(hex: 0x030605)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }
    /// The expanded island's regions as PlannerWidgets lays them out.
    private func island(_ a: TimerAttributes, _ s: S) -> some View {
        VStack(spacing: 6) {
            HStack(spacing: 10) {
                TimerRing(s: s).frame(width: 34, height: 34)
                VStack(alignment: .leading, spacing: 1) {
                    Text(s.mode.uppercased()).font(W.mono(10, .semibold)).foregroundStyle(Color(hex: 0x9FD9BF))
                    Text(a.parent.map { "\($0) › \(a.title)" } ?? a.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(.white).lineLimit(1)
                }
                Spacer()
                Countdown(s: s).font(W.mono(24, .semibold)).foregroundStyle(Color(hex: 0x3ECF8E)).frame(width: 84, alignment: .trailing)
            }
            HStack { TimerButtons(s: s); Spacer() }
        }
        .padding(14).background(.black, in: RoundedRectangle(cornerRadius: 40))
    }
}
#endif

#if DEBUG
/// Mock-up: the task list following the calendar's day (launch with -shotWidgets YES -shotDayMock YES).
struct DayListMock: View {
    struct R { var title: String; var meta: String; var hex: UInt32; var done = false; var tag: String? = nil; var parent: String? = nil }
    var body: some View {
        VStack(spacing: 14) {
            panel(day: "Thu, Jan 14", word: "Tomorrow", ring: "4 planned", ringOn: true, sections: [
                ("On the calendar", "by time", [R(title: "Read ch. 3", meta: "WR 39C · 2:00 PM · ~1h", hex: 0x7FB0FF)]),
                ("Tomorrow", "", [R(title: "Quran", meta: "Institute · every day", hex: 0xE5C07B), R(title: "Anki", meta: "Institute · every day", hex: 0xE5C07B),
                                  R(title: "Final Paper", meta: "World Religions II · day 3 of 4", hex: 0x7FB0FF)]),
                ("Coming up", "after Thu", [R(title: "Workout", meta: "Personal · repeats", hex: 0x5ED6C4, tag: "Fri"), R(title: "Kahf", meta: "↳ Quran", hex: 0xE5C07B, tag: "Fri")]),
            ])
            panel(day: "Mon, Jan 11", word: "Monday", ring: "3 of 4 done", ringOn: false, sections: [
                ("Not done", "tick to mark that day", [R(title: "Quran", meta: "Institute · every day · missed", hex: 0xE5C07B)]),
                ("Done", "that day", [R(title: "Workout", meta: "Personal · every Mon, Wed, Fri", hex: 0x5ED6C4, done: true),
                                      R(title: "Anki", meta: "Institute · every day", hex: 0xE5C07B, done: true), R(title: "Call the dentist", meta: "Personal", hex: 0x5ED6C4, done: true)]),
            ])
        }
        .padding(.horizontal, 10).padding(.top, 56)
    }

    private func panel(day: String, word: String, ring: String, ringOn: Bool, sections: [(String, String, [R])]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Calendar showing \(day)  (sample)").font(.caption.monospaced()).foregroundStyle(.white.opacity(0.6)).padding(.leading, 6)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Image(systemName: "plus").foregroundStyle(Theme.faint)
                    Text("Add a task, or find one").foregroundStyle(Theme.faint); Spacer()
                }
                .font(.system(size: 15)).padding(10).background(Theme.raised, in: Capsule())
                HStack(spacing: 8) {
                    HStack(spacing: 5) { Circle().stroke(ringOn ? Theme.accent : Theme.muted, lineWidth: 2).frame(width: 11, height: 11); Text(ring) }
                        .font(.system(size: 13, weight: .medium)).foregroundStyle(ringOn ? Theme.accentInk : Theme.muted)
                        .padding(.horizontal, 8).padding(.vertical, 3).background((ringOn ? Theme.accent : Theme.muted).opacity(0.12), in: Capsule())
                    Spacer()
                }
                .padding(.top, 4)
                ForEach(sections.indices, id: \.self) { i in
                    let s = sections[i]
                    HStack { SmallLabel(s.0); Spacer(); SmallLabel(s.1) }.padding(.top, 8)
                    ForEach(s.2.indices, id: \.self) { j in row(s.2[j]) }
                }
            }
            .padding(14).background(Theme.bg, in: RoundedRectangle(cornerRadius: 22))
        }
    }

    private func row(_ r: R) -> some View {
        HStack(alignment: .top, spacing: 12) {
            CheckBox(checked: r.done)
            VStack(alignment: .leading, spacing: 2) {
                Text(r.title).font(.system(size: 16)).strikethrough(r.done).foregroundStyle(r.done ? Theme.faint : Theme.ink)
                HStack(spacing: 6) { Dot(color: Color(hex: r.hex), size: 7); Text(r.meta).font(.system(size: 12.5)).foregroundStyle(Theme.muted) }
            }
            Spacer()
            if let t = r.tag { Text(t).font(.mono(12, .medium)).foregroundStyle(Theme.muted) }
        }
        .padding(.vertical, 3)
    }
}
#endif

#if DEBUG
/// Mock-up: the week view with one day in focus (launch with -shotWidgets YES -shotWeekFocus YES).
struct WeekFocusMock: View {
    enum Style: String, CaseIterable { case a = "A · Filled date", b = "B · Tinted column", c = "C · Underline tab" }
    let names = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
    let today = 2, focus = 3
    /// Blocks per day: (start hour, length in hours, title, is an event).
    let blocks: [[(Double, Double, String, Bool)]] = [[(7, 0.5, "Juz", false)], [(10, 0.8, "ICS 33", true)], [(7, 0.5, "Juz", false), (10, 0.8, "ICS 33", true)],
                                                     [(10, 0.8, "ICS 33", true), (11.2, 1, "Read ch. 3", false)], [(8, 1, "Workout", false)], [], [(10, 2, "Sunday school", true)]]
    var body: some View {
        VStack(spacing: 18) {
            ForEach(UserDefaults.standard.bool(forKey: "shotOnlyC") ? [.c] : Style.allCases, id: \.self) { s in
                VStack(alignment: .leading, spacing: 4) {
                    Text(s.rawValue).font(.caption.monospaced()).foregroundStyle(.white.opacity(0.7)).padding(.leading, 6)
                    VStack(spacing: 0) { header(s); columns(s); card }
                        .background(Theme.bg, in: RoundedRectangle(cornerRadius: 16)).clipShape(RoundedRectangle(cornerRadius: 16))
                }
            }
        }
        .padding(.horizontal, 10).padding(.top, 54)
    }

    private func header(_ s: Style) -> some View {
        HStack(spacing: 0) {
            ForEach(0..<7, id: \.self) { i in
                let isT = i == today, isF = i == focus
                VStack(spacing: 2) {
                    Text(names[i]).font(.mono(10, .medium)).foregroundStyle(isT ? Theme.accentInk : Theme.faint)
                    Text("\(11 + i)").font(.system(size: 19, weight: isF && s != .a ? .bold : .semibold))
                        .foregroundStyle(s == .a && isF ? (isT ? Color(hex: 0x06251A) : .black) : isT ? Theme.accentInk : Theme.ink)
                        .frame(width: 32, height: 32)
                        .background(s == .a && isF ? (isT ? Theme.accent : Theme.ink) : .clear, in: Circle())
                }
                .frame(maxWidth: .infinity).padding(.vertical, 6)
                .background(s == .b && isF ? Theme.accent.opacity(0.09) : .clear)
                .overlay(alignment: .bottom) { if s == .c && isF { Capsule().fill(Theme.accent).frame(width: 26, height: 3) } }
            }
        }
    }

    private func columns(_ s: Style) -> some View {
        HStack(spacing: 0) {
            ForEach(0..<7, id: \.self) { i in
                ZStack(alignment: .top) {
                    Rectangle().fill(s == .b && i == focus ? Theme.accent.opacity(0.06) : .clear)
                    ForEach(blocks[i].indices, id: \.self) { j in
                        let b = blocks[i][j]
                        Text(b.2).font(.system(size: 10.5, weight: .medium)).lineLimit(2).foregroundStyle(b.3 ? Theme.blue : Theme.ink)
                            .padding(3).frame(maxWidth: .infinity, alignment: .topLeading).frame(height: b.1 * 34 - 2, alignment: .top)
                            .background(b.3 ? Theme.blue.opacity(0.14) : Theme.card, in: RoundedRectangle(cornerRadius: 4))
                            .overlay(alignment: .leading) { if !b.3 { Rectangle().fill(Theme.accent).frame(width: 2.5) } }
                            .padding(.horizontal, 2).offset(y: (b.0 - 7) * 34)
                    }
                }
                .frame(maxWidth: .infinity).frame(height: 160, alignment: .top).clipped()
                .overlay(alignment: .leading) { Rectangle().fill(Theme.line).frame(width: 0.5) }
            }
        }
    }

    /// The top of the task card, following the focused day (Thursday).
    private var card: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 5) { Circle().stroke(Theme.accent, lineWidth: 2).frame(width: 11, height: 11); Text("4 planned") }
                .font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.accentInk)
                .padding(.horizontal, 8).padding(.vertical, 3).background(Theme.accent.opacity(0.12), in: Capsule())
            SmallLabel("Tomorrow")
            HStack(spacing: 10) { CheckBox(checked: false); Text("Quran").foregroundStyle(Theme.ink); Spacer() }
            HStack(spacing: 10) { CheckBox(checked: false); Text("Final Paper").foregroundStyle(Theme.ink); Spacer() }
        }
        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 16, topTrailingRadius: 16))
    }
}
#endif

#if DEBUG
/// Mock-up: the medium widget's big task with a timer running (launch with -shotWidgets YES -shotTimerMock YES).
struct MediumTimerMock: View {
    enum State { case idle, pomodoro, timer, paused }
    let rows: [(String, String)] = [("Compile sources", "5:30"), ("Quran", "Today"), ("Anki", "Today"), ("Call home", "7:00")]
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            cap("1 · Nothing running: Start (open-ended timer) and a pomodoro button")
            widget(.idle)
            cap("2 · A pomodoro running on it: time left, Pause and Done")
            widget(.pomodoro)
            cap("3 · An open-ended timer running on it: time so far")
            widget(.timer)
            cap("4 · Paused")
            widget(.paused)
        }
        .padding(.horizontal, 16).padding(.top, 60)
    }
    private func cap(_ s: String) -> some View { Text(s).font(.caption.monospaced()).foregroundStyle(.white.opacity(0.75)) }

    private func widget(_ s: State) -> some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                if s == .idle {
                    Text("NEXT · 4:30").font(W.mono(10.5, .semibold)).foregroundStyle(W.accentInk)
                } else {
                    // The header becomes the timer's kind, with the ring of time.
                    HStack(spacing: 4) {
                        Image(systemName: s == .timer ? "stopwatch" : "timer").font(.system(size: 10, weight: .bold))
                        Text(s == .paused ? "PAUSED" : s == .timer ? "TIMER" : "POMODORO · 25M")
                    }
                    .font(W.mono(10.5, .semibold)).foregroundStyle(s == .paused ? W.muted : W.accentInk)
                }
                Text("Final Paper ›").font(.system(size: 11)).foregroundStyle(W.muted)
                Text("Skeleton outline").font(.system(size: 19, weight: .bold)).foregroundStyle(W.ink).lineLimit(2)
                switch s {
                case .idle: Text("in 32 min · 1h").font(.system(size: 11.5)).foregroundStyle(W.muted)
                case .pomodoro: Text("18:32 left").font(W.mono(15, .semibold)).foregroundStyle(W.accentInk)
                case .timer: Text("42:07 so far").font(W.mono(15, .semibold)).foregroundStyle(W.accentInk)
                case .paused: Text("18:32 left").font(W.mono(15, .semibold)).foregroundStyle(W.muted)
                }
                Spacer(minLength: 4)
                HStack(spacing: 6) {
                    if s == .idle {
                        pill("Start", "play.fill", filled: true)
                        // The pomodoro: a round button beside Start.
                        Image(systemName: "timer").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white)
                            .frame(width: 30, height: 30).background(Color.white.opacity(0.16), in: Circle())
                    } else {
                        pill(s == .paused ? "Resume" : "Pause", s == .paused ? "play.fill" : "pause.fill", filled: false)
                        pill("Done", "checkmark", filled: true)
                    }
                }
            }
            .frame(width: 150, alignment: .leading)
            VStack(spacing: 0) {
                ForEach(rows.indices, id: \.self) { i in
                    HStack { Text(rows[i].0).font(.system(size: 13)).foregroundStyle(W.ink).lineLimit(1); Spacer(); Text(rows[i].1).font(W.mono(11)).foregroundStyle(W.muted) }
                        .frame(maxHeight: .infinity)
                    if i < rows.count - 1 { Rectangle().fill(Color.white.opacity(0.08)).frame(height: 0.5) }
                }
            }
        }
        .padding(16).frame(height: 170).background(W.bg, in: RoundedRectangle(cornerRadius: 24))
    }
    private func pill(_ t: String, _ icon: String, filled: Bool) -> some View {
        Label(t, systemImage: icon).font(.system(size: 13, weight: .semibold)).foregroundStyle(.white).lineLimit(1).fixedSize()
            .padding(.horizontal, 11).padding(.vertical, 6)
            .background(filled ? W.btn : Color.white.opacity(0.16), in: Capsule())
    }
}
#endif

#if DEBUG
/// Mock-up: the phone's Today screen nearer the laptop's look: (a) the dotted calendar, (b) the
/// laptop's darker solid card instead of the light glass one (launch with -shotWidgets YES -shotLookMock YES).
struct LookMock: View {
    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) { phone("Now", dots: false, dark: false); phone("a · Dots", dots: true, dark: false) }
            HStack(spacing: 10) { phone("b · Darker", dots: false, dark: true); phone("a + b", dots: true, dark: true) }
        }
        .padding(.horizontal, 8).padding(.top, 54)
    }

    private func phone(_ name: String, dots: Bool, dark: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name).font(.caption.monospaced()).foregroundStyle(.white.opacity(0.8))
            ZStack(alignment: .bottom) {
                calendar(dots: dots)
                card(dark: dark)
            }
            .frame(height: 370).clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(Color.white.opacity(0.12)))
        }
        .frame(maxWidth: .infinity)
    }

    private func calendar(dots: Bool) -> some View {
        ZStack(alignment: .topLeading) {
            Color(hex: 0x121212)
            if dots {
                // The laptop's dotted canvas: a 1pt dot every 18pt (#2a2a2a on #121212).
                Canvas { ctx, size in
                    var y: CGFloat = 9
                    while y < size.height { var x: CGFloat = 9; while x < size.width { ctx.fill(Path(ellipseIn: CGRect(x: x - 1, y: y - 1, width: 2, height: 2)), with: .color(Color(hex: 0x2A2A2A))); x += 18 }; y += 18 }
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                ForEach(["9 AM", "10 AM", "11 AM", "12 PM", "1 PM"], id: \.self) { h in
                    HStack(alignment: .top, spacing: 6) {
                        Text(h).font(.mono(8.5)).foregroundStyle(Color(hex: 0x8F8F8F)).frame(width: 34, alignment: .trailing)
                        Rectangle().fill(Color(hex: 0x242424)).frame(height: 0.5).padding(.top, 5)
                    }
                    .frame(height: 44, alignment: .top)
                }
            }
            .padding(.top, 8)
            block("ICS 33 lecture", "10:00–10:50", top: 52, h: 38, event: true)
            block("Read ch. 3", "11:15–12:15", top: 110, h: 44, event: false)
        }
    }
    private func block(_ t: String, _ time: String, top: CGFloat, h: CGFloat, event: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(t).font(.system(size: 9.5, weight: .semibold))
            Text(time).font(.mono(8)).opacity(0.7)
        }
        .foregroundStyle(event ? Color(hex: 0x7FB0FF) : Color(hex: 0xEDEDED))
        .padding(4).frame(maxWidth: .infinity, minHeight: h, alignment: .topLeading)
        .background(event ? Color(hex: 0x7FB0FF).opacity(0.14) : Color(hex: 0x1C1C1C), in: RoundedRectangle(cornerRadius: 4))
        .overlay(alignment: .leading) { if !event { Rectangle().fill(Theme.accent).frame(width: 2) } }
        .padding(.leading, 46).padding(.trailing, 8).offset(y: top)
    }

    /// The task card: now, the light glass sheet; darker, the laptop's task panel (#171717) with
    /// its fields and chips (#1f1f1f) and a hairline edge.
    private func card(dark: Bool) -> some View {
        let field = dark ? Color(hex: 0x1F1F1F) : Color.white.opacity(0.12)
        return VStack(alignment: .leading, spacing: 7) {
            Capsule().fill(Color.white.opacity(0.3)).frame(width: 30, height: 4).frame(maxWidth: .infinity)
            HStack(spacing: 4) { Image(systemName: "plus"); Text("Add a task, or find one"); Spacer() }
                .font(.system(size: 10)).foregroundStyle(Color(hex: 0x8F8F8F))
                .padding(7).background(field, in: Capsule())
                .overlay(dark ? Capsule().stroke(Color(hex: 0x2E2E2E)) : nil)
            HStack(spacing: 4) {
                ForEach(["All", "UCI", "IOK"], id: \.self) { c in
                    Text(c).font(.system(size: 9)).foregroundStyle(Color(hex: 0xEDEDED)).padding(.horizontal, 7).padding(.vertical, 3)
                        .background(field, in: Capsule()).overlay(dark ? Capsule().stroke(Color(hex: 0x2E2E2E)) : nil)
                }
            }
            Text("ON THE CALENDAR").font(.mono(8, .medium)).foregroundStyle(Color(hex: 0x8F8F8F))
            HStack(spacing: 6) { CheckBox(checked: false).scaleEffect(0.7); Text("Read ch. 3").font(.system(size: 11)).foregroundStyle(Color(hex: 0xEDEDED)) }
            HStack(spacing: 6) { CheckBox(checked: false).scaleEffect(0.7); Text("Quran").font(.system(size: 11)).foregroundStyle(Color(hex: 0xEDEDED)) }
        }
        .padding(10).frame(height: 168, alignment: .top)
        .background {
            if dark { Color(hex: 0x171717) } else { Rectangle().fill(.ultraThinMaterial).overlay(Color(hex: 0x2A2A2A).opacity(0.55)) }
        }
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: 16, topTrailingRadius: 16))
        .overlay(alignment: .top) { if dark { UnevenRoundedRectangle(topLeadingRadius: 16, topTrailingRadius: 16).stroke(Color(hex: 0x2E2E2E)) } }
    }
}
#endif
