// Debug only: mock-ups of screens still to build (block and event sheets, add event, Stats,
// Review, Help, Spaces, the More menu), drawn with plain shapes so ImageRenderer can draw them.
// Launch with -renderMocks <folder>: writes mocks-1.png … mocks-4.png there (two phones each) and quits.
#if DEBUG
import SwiftUI

private let phoneW: CGFloat = 390, phoneH: CGFloat = 800

private struct Phone<C: View>: View {
    let caption: String
    @ViewBuilder var content: C
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(caption).font(.system(size: 13, weight: .semibold, design: .monospaced)).foregroundStyle(.white.opacity(0.75))
            content
                .frame(width: phoneW, height: phoneH, alignment: .top)
                .background(Theme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 36))
                .overlay(RoundedRectangle(cornerRadius: 36).stroke(Color.white.opacity(0.12)))
        }
    }
}

// Small building blocks, in the app's look.
private func title(_ t: String, _ sub: String? = nil) -> some View {
    VStack(alignment: .leading, spacing: 2) {
        Text(t).font(.system(size: 26, weight: .bold)).foregroundStyle(Theme.ink)
        if let sub { Text(sub).font(.system(size: 14)).foregroundStyle(Theme.muted) }
    }.frame(maxWidth: .infinity, alignment: .leading)
}
private func label(_ s: String) -> some View { Text(s.uppercased()).font(.mono(11, .medium)).kerning(0.6).foregroundStyle(Theme.faint) }
private func row(_ k: String, _ v: String, accent: Bool = false, chevron: Bool = true) -> some View {
    HStack {
        label(k).frame(width: 104, alignment: .leading)
        Text(v).font(.system(size: 16)).foregroundStyle(accent ? Theme.accentInk : Theme.ink)
        Spacer()
        if chevron { Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.faint) }
    }
    .padding(.horizontal, 14).padding(.vertical, 12)
}
private func card<C: View>(@ViewBuilder _ c: () -> C) -> some View {
    VStack(spacing: 0) { c() }.background(Theme.card, in: RoundedRectangle(cornerRadius: 14)).overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.line))
}
private var divider: some View { Rectangle().fill(Theme.line).frame(height: 1) }
private func pill(_ t: String, _ icon: String? = nil, filled: Bool = false, danger: Bool = false) -> some View {
    HStack(spacing: 6) { if let icon { Image(systemName: icon) }; Text(t) }
        .font(.system(size: 15, weight: .semibold)).foregroundStyle(danger ? Theme.due : filled ? .white : Theme.ink)
        .padding(.horizontal, 14).padding(.vertical, 9)
        .background(filled ? Theme.btn : Theme.raised, in: Capsule())
}
private func chip(_ t: String, on: Bool = false, color: Color? = nil) -> some View {
    HStack(spacing: 5) { if let color { Circle().fill(color).frame(width: 7, height: 7) }; Text(t) }
        .font(.system(size: 14)).foregroundStyle(on ? Theme.ink : Theme.muted)
        .padding(.horizontal, 11).padding(.vertical, 6)
        .background(on ? Theme.raised : .clear, in: Capsule()).overlay(Capsule().stroke(on ? Theme.accent.opacity(0.6) : Theme.line))
}
private func action(_ t: String, _ icon: String, danger: Bool = false) -> some View {
    HStack(spacing: 12) { Image(systemName: icon).frame(width: 22); Text(t); Spacer() }
        .font(.system(size: 16)).foregroundStyle(danger ? Theme.due : Theme.ink).padding(.horizontal, 14).padding(.vertical, 12)
}
private func sheetGrabber() -> some View { Capsule().fill(Color.white.opacity(0.3)).frame(width: 36, height: 5).frame(maxWidth: .infinity).padding(.top, 8) }
/// The calendar behind a sheet: a few faint hours and blocks.
private func calendarBehind(_ h: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 0) {
        ForEach(["1 PM", "2 PM", "3 PM", "4 PM"], id: \.self) { t in
            HStack(alignment: .top) { Text(t).font(.mono(10)).foregroundStyle(Theme.faint).frame(width: 40, alignment: .trailing); Rectangle().fill(Theme.line).frame(height: 1).padding(.top, 6) }
                .frame(height: h / 4, alignment: .top)
        }
    }.padding(.top, 54).padding(.trailing, 12).opacity(0.5)
}

// MARK: - 1 · Block sheet

private struct BlockSheet: View {
    var body: some View {
        ZStack(alignment: .bottom) {
            calendarBehind(300).frame(maxHeight: .infinity, alignment: .top)
            VStack(alignment: .leading, spacing: 14) {
                sheetGrabber()
                HStack(spacing: 8) { Circle().fill(Color(hex: 0x7FB0FF)).frame(width: 9, height: 9); Text("Read ch. 3").font(.system(size: 22, weight: .bold)).foregroundStyle(Theme.ink) }
                Text("Writing 39B · block on Mon, Dec 7").font(.system(size: 14)).foregroundStyle(Theme.muted)
                card {
                    row("Starts", "2:00 PM", accent: true); divider
                    row("Ends", "3:00 PM", accent: true); divider
                    HStack(spacing: 6) { label("Length").frame(width: 104, alignment: .leading); ForEach(["30m", "45m", "1h", "1h 30m"], id: \.self) { chip($0, on: $0 == "1h") } }
                        .padding(.horizontal, 14).padding(.vertical, 10)
                }
                HStack(spacing: 8) { pill("Start", "play.fill", filled: true); pill("", "timer"); pill("Done", "checkmark") }
                card {
                    action("Move to tomorrow", "arrow.right"); divider
                    action("Duplicate block", "plus.square.on.square"); divider
                    action("Open task", "arrow.up.right"); divider
                    action("Remove block", "trash", danger: true)
                }
                Text("Tap a block for this sheet. Drag its bottom edge to change its length.").font(.system(size: 12.5)).foregroundStyle(Theme.faint)
            }
            .padding(.horizontal, 18).padding(.bottom, 26)
            .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
        }
    }
}

// MARK: - 2 · Event sheet

private struct EventSheet: View {
    var body: some View {
        ZStack(alignment: .bottom) {
            calendarBehind(260).frame(maxHeight: .infinity, alignment: .top)
            VStack(alignment: .leading, spacing: 14) {
                sheetGrabber()
                HStack(spacing: 8) { RoundedRectangle(cornerRadius: 3).fill(Color(hex: 0xD08A5C)).frame(width: 4, height: 24); Text("Sunday School").font(.system(size: 22, weight: .bold)).foregroundStyle(Theme.ink) }
                Text("Sun, Dec 6 · 9:30 AM–1:30 PM · every Sunday").font(.system(size: 14)).foregroundStyle(Theme.muted)
                card {
                    row("Starts", "9:30 AM", accent: true); divider
                    row("Ends", "1:30 PM", accent: true); divider
                    row("Place", "Masjid, room 2"); divider
                    row("Repeats", "Every Sunday"); divider
                    row("Space", "● Personal"); divider
                    row("Remind me", "15 min before")
                }
                card {
                    action("Skip this date", "calendar.badge.minus"); divider
                    action("Delete event", "trash", danger: true)
                }
                Text("Changing the time of a repeating event asks: Just this one / All of them. A class meeting changes only that meeting; its schedule is in Settings → Classes on the laptop.").font(.system(size: 12.5)).foregroundStyle(Theme.faint)
            }
            .padding(.horizontal, 18).padding(.bottom, 26)
            .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
        }
    }
}

// MARK: - 3 · Add event (and the empty-slot choice)

private struct AddEvent: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack { Text("Cancel").foregroundStyle(Theme.muted); Spacer(); Text("New event").font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.ink); Spacer(); Text("Add").font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.accentInk) }
                .padding(.top, 18)
            // From an empty slot: the same sheet starts with a Task | Event choice.
            HStack(spacing: 0) {
                Text("Task").frame(maxWidth: .infinity).padding(.vertical, 7).foregroundStyle(Theme.muted)
                Text("Event").frame(maxWidth: .infinity).padding(.vertical, 7).foregroundStyle(Theme.ink).background(Theme.raised, in: RoundedRectangle(cornerRadius: 8))
            }
            .font(.system(size: 15, weight: .medium)).padding(3).background(Theme.surface, in: RoundedRectangle(cornerRadius: 10))
            HStack { Text("Office hours").font(.system(size: 20, weight: .semibold)).foregroundStyle(Theme.ink); Rectangle().fill(Theme.accent).frame(width: 2, height: 22); Spacer() }
                .padding(12).background(Theme.surface, in: RoundedRectangle(cornerRadius: 12))
            card {
                row("Day", "Mon, Dec 7"); divider
                row("Starts", "2:00 PM", accent: true); divider
                row("Ends", "3:00 PM", accent: true); divider
                row("Repeats", "Every week on Mon"); divider
                row("Place", "ICS 180"); divider
                row("Remind me", "Default")
            }
            label("Space")
            HStack(spacing: 6) { chip("UCI", on: true, color: Color(hex: 0x7FB0FF)); chip("IOK", color: Color(hex: 0xE5C07B)); chip("Personal", color: Color(hex: 0xA3C45C)); chip("Work", color: Color(hex: 0xD08A5C)) }
            Text("Also: Search → Add event…, and tap an empty slot → Event. Typing works too: \"office hours mon 2pm weekly\".").font(.system(size: 12.5)).foregroundStyle(Theme.faint)
            Spacer()
        }
        .padding(.horizontal, 18)
    }
}

// MARK: - 4 · Stats

private struct StatsScreen: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            title("Stats").padding(.top, 18)
            label("Today so far")
            HStack(spacing: 8) {
                ForEach([("3h", "focus hours"), ("4h 20m", "blocked"), ("2h 05m", "tracked"), ("3", "pomodoros")], id: \.1) { v, k in
                    VStack(alignment: .leading, spacing: 2) { Text(v).font(.system(size: 20, weight: .bold)).foregroundStyle(Theme.ink); Text(k).font(.system(size: 11.5)).foregroundStyle(Theme.muted) }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(10).background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                }
            }
            label("This week · tracked against focus hours")
            HStack(alignment: .bottom, spacing: 10) {
                ForEach(Array(zip(["M", "T", "W", "T", "F", "S", "S"], [(4.0, 3.2), (4, 4.4), (3, 1.5), (4, 2.6), (2, 0.4), (1, 0), (2, 0)])), id: \.0.self) { pair in
                    let (d, v) = pair
                    VStack(spacing: 4) {
                        ZStack(alignment: .bottom) {
                            RoundedRectangle(cornerRadius: 4).stroke(Theme.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [3, 2])).frame(height: CGFloat(v.0) * 22)
                            RoundedRectangle(cornerRadius: 4).fill(Theme.accent).frame(height: CGFloat(v.1) * 22)
                        }.frame(width: 30)
                        Text(d).font(.mono(11)).foregroundStyle(Theme.faint)
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading).frame(height: 130, alignment: .bottom)
            label("By class this week")
            card {
                ForEach([("Writing 39B", 0.9, "3h 40m", 0x7FB0FF), ("ICS 33", 0.6, "2h 25m", 0x7FB0FF), ("Quran", 0.45, "1h 50m", 0xE5C07B), ("Personal", 0.2, "45m", 0xA3C45C)], id: \.0) { n, f, t, c in
                    HStack { Text(n).font(.system(size: 15)).foregroundStyle(Theme.ink).frame(width: 100, alignment: .leading); GeometryReader { g in Capsule().fill(Color(hex: UInt32(c))).frame(width: g.size.width * f) }.frame(height: 8); Text(t).font(.mono(12)).foregroundStyle(Theme.muted).frame(width: 62, alignment: .trailing) }
                        .padding(.horizontal, 14).padding(.vertical, 11)
                }
            }
            label("Last 8 weeks")
            HStack(alignment: .bottom, spacing: 8) { ForEach([9, 12, 7, 14, 15, 11, 16, 8], id: \.self) { h in RoundedRectangle(cornerRadius: 3).fill(Theme.accent.opacity(0.6)).frame(width: 32, height: CGFloat(h) * 4) } }
            Spacer()
        }.padding(.horizontal, 18)
    }
}

// MARK: - 5 · End-of-day review

private struct ReviewScreen: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            title("End of day", "Mon, Dec 7 · 6 of 9 done · 2h 05m tracked").padding(.top, 18)
            label("Still open · 3")
            card {
                ForEach([("Final Paper › Compile sources", "World Religions II · was 5:30 PM"), ("Call home", "Personal"), ("Lab 2 review", "ICS 33 · due Wed")], id: \.0) { t, m in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(t).font(.system(size: 16)).foregroundStyle(Theme.ink)
                        Text(m).font(.system(size: 12.5)).foregroundStyle(Theme.muted)
                        HStack(spacing: 6) { chip("Tomorrow", on: true); chip("Pick a day"); chip("Done"); chip("Inbox") }
                    }.padding(14)
                    if t != "Lab 2 review" { divider }
                }
            }
            label("Done today · 6")
            Text("Quran · Anki · Read ch. 3 · Workout · Back 1 · Front 1").font(.system(size: 14)).foregroundStyle(Theme.muted)
            label("Tomorrow")
            card {
                row("9:00 AM", "Final Paper › Revise", chevron: false); divider
                row("2:00 PM", "Office hours", chevron: false); divider
                row("", "Quran, Anki and 2 more", chevron: false)
            }
            Spacer()
        }.padding(.horizontal, 18)
    }
}

// MARK: - 6 · Help

private struct HelpScreen: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            title("Help").padding(.top, 18)
            HStack(spacing: 8) { Image(systemName: "magnifyingglass"); Text("Search the manual") }.font(.system(size: 16)).foregroundStyle(Theme.muted)
                .padding(11).frame(maxWidth: .infinity, alignment: .leading).background(Theme.surface, in: RoundedRectangle(cornerRadius: 12))
            card {
                ForEach(["Getting started", "The core ideas", "Core logic", "Adding tasks", "Task lists", "The task page", "The calendar", "Timer and time tracking", "Notifications", "On your phone", "Settings"], id: \.self) { s in
                    HStack { Text(s).font(.system(size: 16)).foregroundStyle(Theme.ink); Spacer(); Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.faint) }
                        .padding(.horizontal, 14).padding(.vertical, 11)
                    if s != "Settings" { divider }
                }
            }
            Text("The same manual as the laptop's ? key: each section opens as a page, with its links working.").font(.system(size: 12.5)).foregroundStyle(Theme.faint)
            Spacer()
        }.padding(.horizontal, 18)
    }
}

// MARK: - 7 · Spaces

private struct SpacesScreen: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            title("Spaces & classes").padding(.top, 18)
            label("Spaces")
            card {
                ForEach([("UCI", 0x7FB0FF, "4 classes"), ("IOK", 0xE5C07B, "3 classes"), ("Personal", 0xA3C45C, ""), ("Work", 0xD08A5C, "")], id: \.0) { n, c, m in
                    HStack(spacing: 10) { Circle().fill(Color(hex: UInt32(c))).frame(width: 12, height: 12); Text(n).font(.system(size: 16)).foregroundStyle(Theme.ink); Spacer(); Text(m).font(.system(size: 13)).foregroundStyle(Theme.muted); Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.faint) }
                        .padding(.horizontal, 14).padding(.vertical, 12)
                    if n != "Work" { divider }
                }
                divider
                HStack(spacing: 8) { Image(systemName: "plus"); Text("Add a space") }.font(.system(size: 16)).foregroundStyle(Theme.accentInk).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 12)
            }
            label("Editing a space")
            card {
                row("Name", "Personal", chevron: false); divider
                VStack(alignment: .leading, spacing: 10) {
                    label("Colour")
                    HStack(spacing: 10) { ForEach([0x7FB0FF, 0xE5C07B, 0xA3C45C, 0xD08A5C, 0x5ED6C4, 0xC792EA, 0xF07178, 0xA3ACA8], id: \.self) { c in Circle().fill(Color(hex: UInt32(c))).frame(width: 26, height: 26).overlay(Circle().stroke(Color.white, lineWidth: c == 0xA3C45C ? 2 : 0).padding(-3)) } }
                }.padding(14); divider
                action("Archive space", "archivebox")
            }
            Text("Classes stay read-only here (name and alias shown under each space); their terms and meetings are set up on the laptop.").font(.system(size: 12.5)).foregroundStyle(Theme.faint)
            Spacer()
        }.padding(.horizontal, 18)
    }
}

// MARK: - 8 · More, filled in

private struct MoreScreen: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack { Image(systemName: "xmark").foregroundStyle(Theme.muted); Spacer() }.padding(.top, 18)
            title("More")
            HStack(spacing: 8) { Image(systemName: "magnifyingglass"); Text("Search, add or run a command") }.font(.system(size: 16)).foregroundStyle(Theme.muted)
                .padding(11).frame(maxWidth: .infinity, alignment: .leading).background(Theme.surface, in: RoundedRectangle(cornerRadius: 12))
            card {
                action("Routine", "calendar.day.timeline.left"); divider
                action("Stats", "chart.bar"); divider
                action("End-of-day review", "checklist"); divider
                action("Add event", "calendar.badge.plus")
            }
            label("Settings")
            card {
                action("Spaces & classes", "square.stack"); divider
                action("Timer", "timer"); divider
                action("Notifications", "bell"); divider
                action("Calendar", "calendar"); divider
                action("Look", "paintbrush"); divider
                action("Account & sync", "person.crop.circle")
            }
            card { action("Help", "questionmark.circle") }
            Spacer()
        }.padding(.horizontal, 18)
    }
}

// The strip above the Day view's hours (spec/RULES.md §10), as on the laptop: multi-day bars,
// the day's tasks without a time, and what's due.
private struct StripMock: View {
    var lifted = false
    /// The redesign comparison: false = the strip as it is now, true = as proposed.
    var v2: Bool? = nil
    var folded = false
    var chipW: CGFloat = 170
    private let waiting: [(String, Color)] = [("Add Swift engine to Planner desktop app", Theme.gray), ("\"Sunday School: figure out accidental learning", Theme.gray), ("Give Ibrahim resume", Theme.gray), ("Quran", Color(hex: 0x8AA83A)), ("Anki", Theme.gray)]
    var body: some View {
        VStack(spacing: 0) {
            // The header, as now.
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Today").font(.system(size: 22, weight: .bold)).foregroundStyle(Theme.ink)
                    Text("Tue, Dec 8").font(.mono(11)).foregroundStyle(Theme.muted)
                }
                Spacer()
                Text("‹  TODAY  ›").font(.mono(11, .medium)).foregroundStyle(Theme.accentInk).padding(.horizontal, 10).padding(.vertical, 7)
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Theme.lineStrong))
                Text("Day  Week").font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.ink).padding(.horizontal, 10).padding(.vertical, 7)
                    .background(Theme.raised, in: RoundedRectangle(cornerRadius: 8))
            }
            .padding(.horizontal, 16).padding(.top, 54).padding(.bottom, 8)
            // The strip.
            if v2 == true {
                VStack(alignment: .leading, spacing: 7) {
                    HStack {
                        Text("NO TIME YET · \(waiting.count)").font(.mono(10, .medium)).kerning(0.6).foregroundStyle(Theme.muted)
                        if folded { Text("· 2 multi-day · 2 due").font(.mono(10)).foregroundStyle(Theme.faint).lineLimit(1).fixedSize() }
                        Spacer()
                        Text(folded ? "6h 34m to place" : "6h 34m to place · 2h 40m free").font(.mono(10)).foregroundStyle(Theme.due).lineLimit(1).fixedSize()
                        Image(systemName: folded ? "chevron.down" : "chevron.up").font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.faint)
                    }
                    .padding(.horizontal, 12)
                    if !folded {
                        // Multi-day tasks: bars, as now (one runs on past today).
                        VStack(spacing: 4) {
                            bar("Final Paper", "last day · 4/4", Theme.blue, ends: true)
                            bar("Study for ICS H32 Final", "day 1 of 3", Theme.blue, ends: false)
                        }.padding(.horizontal, 12)
                        // One row that scrolls sideways; each a small block without a time.
                        HStack(spacing: 6) {
                            ForEach(waiting, id: \.0) { t in
                                Text(t.0).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.ink.opacity(0.9)).lineLimit(1)
                                    .frame(maxWidth: chipW, alignment: .leading).fixedSize()
                                    .padding(.leading, 9).padding(.trailing, 8).frame(height: 26)
                                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 5))
                                    .overlay(RoundedRectangle(cornerRadius: 5).stroke(Theme.line))
                                    .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 5).fill(t.1).frame(width: 2.5) }
                            }
                        }
                        .padding(.leading, 12).fixedSize().frame(width: phoneW, alignment: .leading).clipped()
                        .mask(LinearGradient(stops: [.init(color: .black, location: 0.9), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing))
                        // What's due today: one quiet line, however many.
                        HStack(spacing: 6) {
                            Image(systemName: "flag.fill").font(.system(size: 9))
                            Text("Due 3:00 PM Final Paper · 11:59 PM Lab 4").font(.mono(10.5, .medium)).lineLimit(1)
                        }
                        .foregroundStyle(Theme.due).padding(.horizontal, 12)
                    }
                }
                .padding(.vertical, 9).frame(width: phoneW)
                .background(Theme.rail)
                .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 1) }
            } else if v2 == false {
                VStack(alignment: .leading, spacing: 5) {
                    bar("Final Paper", "last day · 4/4", Theme.blue, ends: true)
                    bar("Study for ICS H32 Final", "day 1 of 3", Theme.blue, ends: false)
                    Flow(spacing: 6) { ForEach(waiting, id: \.0) { t in chip(t.0, t.1, lifted: false).frame(maxWidth: 200) } }
                    ForEach(["Due 3:00 PM: Final Paper", "Due 11:59 PM: Lab 4"], id: \.self) { d in
                        HStack(spacing: 6) { Image(systemName: "flag.fill").font(.system(size: 9)); Text(d).font(.mono(11, .medium)) }.foregroundStyle(Theme.due)
                    }
                    HStack {
                        Text("To place 6h 34m · 2h 40m free in focus").font(.mono(10.5)).foregroundStyle(Theme.due)
                        Spacer()
                        Image(systemName: "chevron.up").font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.faint)
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(Theme.rail)
                .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 1) }
            } else {
            VStack(alignment: .leading, spacing: 5) {
                bar("Final Paper", "last day · 4/4", Theme.blue, ends: true)
                bar("Study for ICS H32 Final", "day 1 of 3", Theme.blue, ends: false)
                bar("ALEKS IO#6", "day 1 of 2", Theme.blue, ends: false)
                HStack(spacing: 6) {
                    chip("Anki", Theme.gray, lifted: false)
                    chip("Dishes", Theme.gray, lifted: lifted)
                    chip("↳ Read ch. 4", Theme.blue, lifted: false)
                    Text("+1").font(.mono(11, .medium)).foregroundStyle(Theme.muted).padding(.horizontal, 7).padding(.vertical, 5)
                        .overlay(Capsule().stroke(Theme.lineStrong))
                }
                HStack(spacing: 6) {
                    Image(systemName: "flag.fill").font(.system(size: 9))
                    Text("Due 3:00 PM: Final Paper").font(.mono(11, .medium))
                }
                .foregroundStyle(Theme.due)
                HStack {
                    Text("To place 1h 45m · 3h free in focus").font(.mono(10.5)).foregroundStyle(Theme.faint)
                    Spacer()
                    Image(systemName: "chevron.up").font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.faint)
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            .background(Theme.rail)
            .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 1) }
            }
            // The hours.
            ZStack(alignment: .topLeading) {
                VStack(spacing: 0) {
                    ForEach(["1 PM", "2 PM", "3 PM", "4 PM", "5 PM", "6 PM"], id: \.self) { h in
                        HStack(alignment: .top, spacing: 8) {
                            Text(h).font(.mono(10)).foregroundStyle(Theme.faint).frame(width: 36, alignment: .trailing)
                            Rectangle().fill(Theme.grid).frame(height: 1).padding(.top, 6)
                        }.frame(height: 62, alignment: .top)
                    }
                }
                block("Final Paper ›", "Finish and submit", "1:45–2:45", top: 47, h: 60, Theme.blue)
                block("ALEKS IO#6 ›", "20 units", "3:00–4:30", top: 124, h: 92, Theme.blue)
                if lifted {
                    // Dishes, held and dragged onto 5 PM: its ghost.
                    RoundedRectangle(cornerRadius: 6).fill(Theme.accent.opacity(0.18))
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])))
                        .overlay(alignment: .topLeading) { Text("Dishes · 5:00").font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.accentInk).padding(6) }
                        .frame(height: 60).padding(.leading, 52).padding(.trailing, 12).offset(y: 248)
                }
            }
            .padding(.top, 6)
            Spacer(minLength: 0)
            // The card, at its lowest.
            VStack(spacing: 10) {
                Capsule().fill(Theme.lineStrong).frame(width: 36, height: 5)
                HStack { Image(systemName: "plus"); Text("Add a task, or find one"); Spacer() }
                    .font(.system(size: 15)).foregroundStyle(Theme.muted).padding(.horizontal, 14).frame(height: 40)
                    .background(Theme.field, in: Capsule())
            }
            .padding(.horizontal, 16).padding(.top, 8).frame(height: 120, alignment: .top)
            .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 24, topTrailingRadius: 24))
        }
    }
    private func bar(_ t: String, _ n: String, _ c: Color, ends: Bool) -> some View {
        HStack(spacing: 6) {
            Text(t).font(.system(size: 12.5, weight: .medium)).lineLimit(1)
            Text(n).font(.mono(10.5)).opacity(0.75)
            Spacer(minLength: 0)
        }
        .foregroundStyle(c).padding(.horizontal, 8).frame(height: 22)
        .background(c.opacity(0.14), in: UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 4, bottomTrailingRadius: ends ? 4 : 0, topTrailingRadius: ends ? 4 : 0))
        .overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 2.5) }
        .padding(.trailing, ends ? 0 : -12)
    }
    private func chip(_ t: String, _ c: Color, lifted: Bool) -> some View {
        HStack(spacing: 5) { Circle().fill(c).frame(width: 6, height: 6); Text(t).font(.system(size: 12.5, weight: .medium)).foregroundStyle(Theme.ink).lineLimit(1) }
            .padding(.horizontal, 9).padding(.vertical, 5)
            .background(Theme.raised, in: Capsule())
            .overlay(Capsule().stroke(lifted ? Theme.accent : Theme.line))
            .opacity(lifted ? 0.35 : 1)
    }
    private func block(_ parent: String, _ t: String, _ time: String, top: CGFloat, h: CGFloat, _ c: Color) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            if !parent.isEmpty { Text(parent).font(.system(size: 10.5)).foregroundStyle(Theme.muted) }
            Text(t).font(.system(size: 12.5, weight: .medium)).foregroundStyle(Theme.ink)
            Text(time).font(.mono(10.5)).foregroundStyle(Theme.muted)
        }
        .padding(6).frame(maxWidth: .infinity, alignment: .topLeading).frame(height: h, alignment: .topLeading)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 6))
        .overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 2.5) }
        .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.accent.opacity(0.35)))
        .padding(.leading, 52).padding(.trailing, 12).offset(y: top)
    }
}

private struct Pair<A: View, B: View>: View {
    let a: A, b: B
    var body: some View { HStack(alignment: .top, spacing: 24) { a; b }.padding(24).background(Color(hex: 0x07100C)) }
}

@MainActor func renderMocks(to folder: String) {
    if UserDefaults.standard.bool(forKey: "stripV2") {
        let v = Pair(a: Phone(caption: "Now") { StripMock(v2: false) }, b: Phone(caption: "Proposed") { StripMock(v2: true) })
        let r = ImageRenderer(content: v.environment(\.colorScheme, .dark)); r.scale = 1.5
        if let img = r.uiImage, let data = img.pngData() { try? data.write(to: URL(fileURLWithPath: "\(folder)/strip2.png")) }
        let v3 = Pair(a: Phone(caption: "Proposed, narrower chips (120)") { StripMock(v2: true, chipW: 120) }, b: Phone(caption: "Proposed, folded") { StripMock(v2: true, folded: true) })
        let r3 = ImageRenderer(content: v3.environment(\.colorScheme, .dark)); r3.scale = 1.5
        if let img = r3.uiImage, let data = img.pngData() { try? data.write(to: URL(fileURLWithPath: "\(folder)/strip3.png")) }
        print("MOCKS: written"); exit(0)
    }
    if UserDefaults.standard.bool(forKey: "stripOnly") {
        let v = Pair(a: Phone(caption: "1 · The strip above the hours") { StripMock() }, b: Phone(caption: "2 · Hold a task in it, drag onto a time") { StripMock(lifted: true) })
        let r = ImageRenderer(content: v.environment(\.colorScheme, .dark)); r.scale = 1.5
        if let img = r.uiImage, let data = img.pngData() { try? data.write(to: URL(fileURLWithPath: "\(folder)/strip.png")) }
        print("MOCKS: written"); exit(0)
    }
    let pages: [AnyView] = [
        AnyView(Pair(a: Phone(caption: "1 · Tap a block") { BlockSheet() }, b: Phone(caption: "2 · Tap an event") { EventSheet() })),
        AnyView(Pair(a: Phone(caption: "3 · Add event") { AddEvent() }, b: Phone(caption: "4 · More → Stats") { StatsScreen() })),
        AnyView(Pair(a: Phone(caption: "5 · More → End-of-day review") { ReviewScreen() }, b: Phone(caption: "6 · More → Help") { HelpScreen() })),
        AnyView(Pair(a: Phone(caption: "7 · More → Spaces & classes") { SpacesScreen() }, b: Phone(caption: "8 · More, filled in") { MoreScreen() })),
    ]
    for (i, v) in pages.enumerated() {
        let r = ImageRenderer(content: v.environment(\.colorScheme, .dark))
        r.scale = 1.5
        if let img = r.uiImage, let data = img.pngData() { try? data.write(to: URL(fileURLWithPath: "\(folder)/mocks-\(i + 1).png")) }
    }
    print("MOCKS: written"); exit(0)
}
#endif
