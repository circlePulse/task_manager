#if DEBUG
// Mock-up of the notification settings (launch with -renderNotifyMock YES): drawn with plain
// shapes so ImageRenderer can save it as one picture (Documents/notify-mock.jpg).
import SwiftUI

struct NotifyMock: View {
    var body: some View {
        HStack(alignment: .top, spacing: 28) {
            screen("Notifications") { settings }
            VStack(spacing: 28) {
                screen("Final Paper") { taskPage }
                screen("Event") { eventPage }
                screen("Lock Screen") { lockScreen }
            }
        }
        .padding(28)
        .background(Color(white: 0.05))
        .environment(\.colorScheme, .dark)
    }

    private func screen(_ title: String, @ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: "chevron.left").foregroundStyle(Theme.accentInk)
                Spacer()
                Text(title).font(.system(size: 17, weight: .semibold))
                Spacer()
                Image(systemName: "chevron.left").opacity(0)
            }
            .padding(.bottom, 6)
            content()
        }
        .padding(16)
        .frame(width: 390, alignment: .top)
        .background(Theme.bg, in: RoundedRectangle(cornerRadius: 36))
        .foregroundStyle(Theme.ink)
    }

    // MARK: Settings

    private var settings: some View {
        VStack(alignment: .leading, spacing: 18) {
            group("This iPhone", foot: "These choices are this phone's own. Your laptop and the web have theirs.") {
                toggle("Notifications", true)
                row("Allowed in iOS Settings", value: "Yes", chevron: false)
                row("Send a test", tint: true, chevron: false)
                toggle("App icon badge", true, sub: "How many are left today")
            }
            group("Remind me about") {
                kind("Time blocks", "5 min before · and when one ends", true)
                kind("Events & classes", "10 min before · classes, one-off events", true)
                kind("Focus hours", "At the start", true)
                kind("Due dates", "1 day before · at the due time", true)
                kind("Morning summary", "8:30 AM", true)
                kind("Evening summary", "What's due tomorrow · 8:00 PM", true)
                kind("Timer", "Phase ends · the 80% check", true)
            }
            group("Only for", foot: "Reminders for tasks and events in the spaces you tick.") {
                check("UCI", Theme.blue, true)
                check("Institute", Theme.gold, true)
                check("Me", Theme.teal, false)
            }
            group("Quiet hours", foot: "Held until the end of quiet hours, except the timer and anything Time Sensitive.") {
                toggle("Quiet hours", true)
                row("From", value: "11:00 PM")
                row("To", value: "7:00 AM")
                toggle("Weekends too", false)
            }
            group("Time Sensitive", foot: "Comes through a Focus mode, like Sleep or Do Not Disturb.") {
                toggle("Time blocks", true)
                toggle("Timer", true)
                toggle("Due today", false)
            }
            // One kind opened, to show how far each goes.
            Text("TIME BLOCKS (tapped)").font(.mono(10.5, .semibold)).foregroundStyle(Theme.faint).padding(.top, 6)
            group("Time blocks") {
                toggle("When a block starts", true)
                picker("How early", ["At start", "5 min", "10", "15", "30"], 1)
                toggle("When a block ends", true)
                toggle("Only blocks with a timer task", false)
            }
        }
    }

    // MARK: Task and event

    private var taskPage: some View {
        VStack(alignment: .leading, spacing: 0) {
            prop("Schedule", "Today · 3:00–5:00 PM")
            prop("Due", "Wed, Dec 9 · 11:59 PM", due: true)
            HStack(alignment: .top) {
                Text("REMIND ME").font(.mono(11, .medium)).foregroundStyle(Theme.faint).frame(width: 96, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Default · 5 min before each block")
                    Text("1 day before it's due").foregroundStyle(Theme.muted).font(.system(size: 14))
                }
                Spacer()
            }
            .padding(.vertical, 12)
            menu(["Default (from Settings)", "None", "At start", "5 min before", "15 min before", "1 hour before", "1 day before", "At a time…"], on: 0)
                .padding(.leading, 96)
        }
        .font(.system(size: 16))
    }

    private var eventPage: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("ICS 33 lecture").font(.system(size: 22, weight: .bold)).padding(.bottom, 8)
            prop("When", "Mon, Wed · 10:00–10:50 AM")
            prop("Where", "SSL 270")
            HStack {
                Text("REMIND ME").font(.mono(11, .medium)).foregroundStyle(Theme.faint).frame(width: 96, alignment: .leading)
                Text("15 min before")
                Spacer()
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 13)).foregroundStyle(Theme.muted)
            }
            .padding(.vertical, 12)
            Text("Every meeting of this class. Change one meeting from its own details.").font(.system(size: 13)).foregroundStyle(Theme.muted)
        }
        .font(.system(size: 16))
    }

    private var lockScreen: some View {
        VStack(spacing: 8) {
            note(icon: "clock", title: "Final Paper in 5 min", body: "3:00–5:00 PM · World Religions II", tag: "Time Sensitive", actions: ["Start", "Snooze 10 min"])
            note(icon: "calendar", title: "ICS 33 lecture at 10:00", body: "SSL 270 · in 15 min", tag: nil, actions: [])
            note(icon: "sun.max", title: "6 left today", body: "First block 9:00 · Anki, Read ch. 3, Final Paper…", tag: nil, actions: [])
        }
    }

    // MARK: Pieces

    private func group(_ title: String, foot: String? = nil, @ViewBuilder _ rows: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased()).font(.mono(10.5, .semibold)).foregroundStyle(Theme.faint).padding(.leading, 14)
            VStack(spacing: 0) { rows() }
                .background(Theme.card, in: RoundedRectangle(cornerRadius: 22))
            if let foot { Text(foot).font(.system(size: 13)).foregroundStyle(Theme.muted).padding(.horizontal, 14) }
        }
    }

    private func line<C: View>(@ViewBuilder _ c: () -> C) -> some View {
        VStack(spacing: 0) {
            c().padding(.horizontal, 16).padding(.vertical, 11).frame(minHeight: 46)
            Rectangle().fill(Theme.line).frame(height: 0.5).padding(.leading, 16)
        }
    }

    private func toggle(_ t: String, _ on: Bool, sub: String? = nil) -> some View {
        line {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text(t)
                    if let sub { Text(sub).font(.system(size: 13)).foregroundStyle(Theme.muted) }
                }
                Spacer()
                Capsule().fill(on ? Theme.accent : Theme.raised).frame(width: 51, height: 31)
                    .overlay(alignment: on ? .trailing : .leading) { Circle().fill(.white).frame(width: 27).padding(2) }
            }
        }
    }

    private func row(_ t: String, value: String? = nil, tint: Bool = false, chevron: Bool = true) -> some View {
        line {
            HStack {
                Text(t).foregroundStyle(tint ? Theme.accentInk : Theme.ink)
                Spacer()
                if let value { Text(value).foregroundStyle(Theme.muted) }
                if chevron { Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.faint) }
            }
        }
    }

    private func kind(_ t: String, _ sub: String, _ on: Bool) -> some View {
        line {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text(t)
                    Text(on ? sub : "Off").font(.system(size: 13)).foregroundStyle(Theme.muted)
                }
                Spacer()
                Text(on ? "On" : "Off").foregroundStyle(Theme.muted)
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.faint)
            }
        }
    }

    private func check(_ t: String, _ c: Color, _ on: Bool) -> some View {
        line {
            HStack {
                Circle().fill(c).frame(width: 9, height: 9)
                Text(t)
                Spacer()
                if on { Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.accentInk) }
            }
        }
    }

    private func picker(_ t: String, _ opts: [String], _ on: Int) -> some View {
        line {
            VStack(alignment: .leading, spacing: 8) {
                Text(t)
                HStack(spacing: 2) {
                    ForEach(Array(opts.enumerated()), id: \.offset) { i, o in
                        Text(o).font(.system(size: 13, weight: i == on ? .semibold : .regular)).frame(maxWidth: .infinity).padding(.vertical, 6)
                            .background(i == on ? Theme.raised : .clear, in: RoundedRectangle(cornerRadius: 7))
                    }
                }
                .padding(2).background(Theme.surface, in: RoundedRectangle(cornerRadius: 9))
            }
        }
    }

    private func prop(_ k: String, _ v: String, due: Bool = false) -> some View {
        HStack {
            Text(k.uppercased()).font(.mono(11, .medium)).foregroundStyle(Theme.faint).frame(width: 96, alignment: .leading)
            Text(v).foregroundStyle(due ? Theme.due : Theme.ink)
            Spacer()
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 0.5) }
    }

    private func menu(_ items: [String], on: Int) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { i, t in
                HStack {
                    Image(systemName: "checkmark").opacity(i == on ? 1 : 0).frame(width: 18)
                    Text(t)
                    Spacer()
                }
                .padding(.horizontal, 12).padding(.vertical, 9)
                if i == 1 { Divider() }
            }
        }
        .font(.system(size: 15))
        .background(Theme.raised, in: RoundedRectangle(cornerRadius: 14))
        .padding(.bottom, 8)
    }

    private func note(icon: String, title: String, body: String, tag: String?, actions: [String]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 10) {
                RoundedRectangle(cornerRadius: 8).fill(Theme.btn).frame(width: 36, height: 36)
                    .overlay(Image(systemName: icon).foregroundStyle(.white))
                VStack(alignment: .leading, spacing: 2) {
                    HStack {
                        Text(title).font(.system(size: 15, weight: .semibold))
                        Spacer()
                        Text("now").font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }
                    Text(body).font(.system(size: 14)).foregroundStyle(Theme.muted)
                    if let tag { Text(tag.uppercased()).font(.system(size: 11, weight: .semibold)).foregroundStyle(Theme.gold) }
                }
            }
            if !actions.isEmpty {
                HStack(spacing: 8) {
                    ForEach(actions, id: \.self) { a in Text(a).font(.system(size: 14, weight: .medium)).frame(maxWidth: .infinity).padding(.vertical, 8).background(Theme.raised, in: RoundedRectangle(cornerRadius: 10)) }
                }
            }
        }
        .padding(12)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 22))
    }
}

/// Save the mock-up as a picture in the app's Documents folder.
@MainActor func renderNotifyMock() {
    let r = ImageRenderer(content: NotifyMock())
    r.scale = 1.5
    if let img = r.uiImage, let data = img.jpegData(compressionQuality: 0.6),
       let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
        try? data.write(to: dir.appendingPathComponent("notify-mock.jpg"))
        print("notify mock saved", img.size)
    }
}
#endif

#if DEBUG
/// The widgets with nothing left today (launch with -renderEmptyWidgets YES): Documents/empty-widgets.jpg.
@MainActor func renderEmptyWidgets() {
    let day = addDays(startOfDay(Date()), 1)
    let tm = [GlanceTask(id: "a", title: "Read ch. 3", hex: 0x7FB0FF, start: at(day, 540), due: nil, multiDay: false, parent: nil, end: at(day, 600), repeats: false, label: nil),
              GlanceTask(id: "b", title: "Final Paper", hex: 0x7FB0FF, start: at(day, 840), due: nil, multiDay: false, parent: nil, end: at(day, 960), repeats: false, label: nil),
              GlanceTask(id: "c", title: "Anki", hex: 0xE6BF5C, start: nil, due: nil, multiDay: false, parent: nil, end: nil, repeats: true, label: nil)]
    var g = Glance(); g.made = startOfDay(Date()); g.left = 0; g.done = 5; g.tomorrow = tm
    g.lists = ["today": [], "upNext": [], "upNextFill": [], "dueSoon": [], "inbox": []]
    let cfg: ListConfig = { let c = ListConfig(); c.list = .upNext; return c }()
    let e = ListEntry(date: .now, glance: g, config: cfg)
    // The small widget with the gap after "All done today" as now, +4 and +8: one picture each, side by side.
    var shots: [UIImage] = []
    for gap: CGFloat in [14, 18, 22] {
        smallDoneGap = gap
        let one = VStack(alignment: .leading, spacing: 6) {
            Text(gap == 14 ? "Now" : "+\(Int(gap - 14)) pt").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.6))
            ListWidgetView(entry: e, family: .systemSmall).padding(16).frame(width: 170, height: 170).background(W.bg, in: RoundedRectangle(cornerRadius: 24))
        }
        let rr = ImageRenderer(content: one.environment(\.colorScheme, .dark)); rr.scale = 2
        if let im = rr.uiImage { shots.append(im) }
    }
    smallDoneGap = 22
    let view = HStack(alignment: .top, spacing: 24) { ForEach(0..<shots.count, id: \.self) { Image(uiImage: shots[$0]).resizable().scaledToFit().frame(width: 170) } }
    .padding(28).background(Color(white: 0.06)).environment(\.colorScheme, .dark)
    let r = ImageRenderer(content: view); r.scale = 2
    if let img = r.uiImage, let d = img.jpegData(compressionQuality: 0.7), let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
        try? d.write(to: dir.appendingPathComponent("empty-widgets.jpg"))
    }
}
#endif
