// The Schedule row's editor on the task page, in cards as on the laptop: the kind, then the repeat
// rule (or a month calendar for one day or several), how long, and the time blocks.
import SwiftUI

/// A rounded card on the editor's darker ground.
private struct SchCard<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 10) { content }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.line))
    }
}

/// A round chip: green when picked.
private struct Pill: View {
    let text: String
    let on: Bool
    var mono = false
    var compact = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(text).font(mono ? .mono(13, on ? .semibold : .regular) : .system(size: 14, weight: on ? .semibold : .regular))
                .foregroundStyle(on ? Theme.accentInk : Theme.muted)
                .padding(.horizontal, compact ? 10 : 12).padding(.vertical, 6)
                .background(on ? Theme.accent.opacity(0.16) : .clear, in: Capsule())
                .overlay(Capsule().stroke(on ? Theme.accent.opacity(0.45) : Theme.lineStrong))
                .fixedSize()
        }
        .buttonStyle(.plain)
    }
}

private enum RepeatKind: String, CaseIterable { case daily = "Daily", days = "Few days", weekly = "Weekly", monthly = "Monthly" }

struct ScheduleEditor: View {
    @Environment(Store.self) private var store
    let id: String
    @State private var anchor: Date?
    @State private var month = startOfDay(Date())
    /// The block whose time is being changed (its editor shows under it).
    @State private var editingBlock: String?
    @State private var blockDay = startOfDay(Date())
    @State private var blockTime = at(Date(), 15 * 60)
    /// The kind picked here: stays "Several" while a range is being picked (it's one day in between).
    @State private var chosen: ScheduleKind?

    var body: some View {
        if let t = store.task(id) {
            let actual: ScheduleKind = t.repeats != nil ? .repeats : t.isMultiDay ? .span : t.doDate != nil ? .one : .none
            let kind = chosen == .span && actual == .one ? .span : actual
            if t.isPart, let p = store.task(t.parentId) {
                // A part: its parent's schedule, or its own within the parent's days.
                VStack(alignment: .leading, spacing: 10) {
                    partCard(t, parent: p)
                    blocksCard(t)
                }
                .onAppear { blockDay = store.blockDays(t).first ?? startOfDay(Date()) }
            } else {
            VStack(alignment: .leading, spacing: 10) {
                Picker("Kind", selection: Binding(get: { kind }, set: { setKind($0) })) {
                    ForEach(ScheduleKind.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .padding(.bottom, 2)
                if kind == .repeats { repeatCard(t) }
                if kind == .one || kind == .span {
                    SchCard {
                        MonthGrid(month: $month, task: t, onPick: { pick($0, kind) })
                        if kind == .span { Text(anchor != nil ? "Now tap the last day." : "Tap the first day, then the last. Hold a past day to mark it done.").font(.system(size: 12.5)).foregroundStyle(Theme.muted) }
                    }
                }
                blocksCard(t)
            }
            .onAppear { month = t.doDate ?? startOfDay(Date()); blockDay = store.blockDays(t).first ?? startOfDay(Date()) }
            }
        }
    }

    // MARK: A part's schedule

    @ViewBuilder private func partCard(_ t: PTask, parent p: PTask) -> some View {
        let own = !t.partWeekdays.isEmpty || t.partDay != nil
        let kind = p.repeats != nil ? "repeat" : p.isMultiDay ? "span" : "one"
        let rule = Rule(p.recurrence)
        let allowed = rule?.freq == "WEEKLY" && !(rule?.days.isEmpty ?? true) ? rule!.days : Array(0...6)
        SchCard {
            Picker("Its schedule", selection: Binding(get: { own }, set: { v in
                if !v { store.update(t.id) { $0.partWeekdays = []; $0.partDay = nil }; return }
                if kind == "repeat" { let wd = cal.component(.weekday, from: Date()) - 1; store.update(t.id) { $0.partWeekdays = [allowed.contains(wd) ? wd : allowed[0]]; $0.partDay = nil } }
                if kind == "span", let s = p.doDate { store.update(t.id) { $0.partDay = max(0, min(daysBetween(s, Date()), daysBetween(s, p.doEnd!))); $0.partWeekdays = [] } }
            })) {
                Text("Same as \(p.title)").tag(false)
                Text("Own schedule").tag(true)
            }
            .pickerStyle(.segmented)
            .disabled(kind == "one")
            if !own {
                Text(kind == "one" ? "\(p.title) is on one day, so its parts are too: plan it by blocking time that day." : "Follows \(p.title): \(kind == "repeat" ? (p.repeats ?? "").lowercased() : "each of its days").")
                    .font(.system(size: 12.5)).foregroundStyle(Theme.muted)
            } else if kind == "repeat" {
                HStack(spacing: 0) {
                    ForEach([1, 2, 3, 4, 5, 6, 0], id: \.self) { d in
                        let on = t.partWeekdays.contains(d)
                        Button {
                            let days = on ? t.partWeekdays.filter { $0 != d } : t.partWeekdays + [d]
                            if !days.isEmpty { store.update(t.id) { $0.partWeekdays = days.sorted() } }
                        } label: {
                            Text(["S", "M", "T", "W", "T", "F", "S"][d]).font(.mono(13, .semibold))
                                .foregroundStyle(on ? Theme.onAccent : Theme.muted)
                                .frame(width: 36, height: 36)
                                .background(on ? Theme.badge : Theme.raised, in: Circle())
                        }
                        .buttonStyle(.plain).disabled(!allowed.contains(d)).opacity(allowed.contains(d) ? 1 : 0.3)
                        if d != 0 { Spacer(minLength: 0) }
                    }
                }
                Text("Shown under \(p.title) on these days only.").font(.system(size: 12.5)).foregroundStyle(Theme.muted)
            } else if kind == "span", let s = p.doDate, let e = p.doEnd {
                Flow(spacing: 6) {
                    ForEach(0...max(0, daysBetween(s, e)), id: \.self) { i in
                        Pill(text: addDays(s, i).formatted(.dateTime.weekday(.abbreviated).day()), on: t.partDay == i) { store.update(t.id) { $0.partDay = i } }
                    }
                }
                Text("Day \((t.partDay ?? 0) + 1) of \(p.title): moving \(p.title) takes it along.").font(.system(size: 12.5)).foregroundStyle(Theme.muted)
            }
        }
    }

    // MARK: Repeats

    @ViewBuilder private func repeatCard(_ t: PTask) -> some View {
        let r = Rule(t.recurrence)
        let rk: RepeatKind = t.repeatAfter != nil ? .days : r == nil ? .daily : r!.freq == "DAILY" ? (r!.interval > 1 ? .days : .daily) : r!.freq == "WEEKLY" ? .weekly : .monthly
        let base = t.doDate ?? startOfDay(Date())
        SchCard {
            HStack(spacing: 6) {
                ForEach(RepeatKind.allCases, id: \.self) { k in Pill(text: k.rawValue, on: rk == k, compact: true) { choose(k, base: base) } }
            }
            switch rk {
            case .days:
                let every = t.repeatAfter ?? r?.interval ?? 2
                Stepper(value: Binding(get: { every }, set: { n in t.repeatAfter != nil ? set(t, nil, n) : set(t, Rule(freq: "DAILY", interval: n).string) }), in: 1...365) {
                    Text("Every \(every) days").font(.system(size: 15))
                }
                HStack {
                    Text("Counted").font(.system(size: 15))
                    Spacer()
                    Picker("Counted", selection: Binding(get: { t.repeatAfter != nil }, set: { after in after ? set(t, nil, every) : set(t, Rule(freq: "DAILY", interval: every).string) })) {
                        Text("on the calendar").tag(false)
                        Text("from when it's done").tag(true)
                    }
                    .pickerStyle(.menu).tint(Theme.muted)
                }
            case .weekly:
                let rule = r ?? Rule(freq: "WEEKLY")
                HStack(spacing: 0) {
                    ForEach([1, 2, 3, 4, 5, 6, 0], id: \.self) { d in
                        let on = rule.days.contains(d)
                        Button {
                            var x = rule
                            x.days = on ? rule.days.filter { $0 != d } : rule.days + [d]
                            if !x.days.isEmpty { set(t, x.string) }
                        } label: {
                            Text(["S", "M", "T", "W", "T", "F", "S"][d]).font(.mono(13, .semibold))
                                .foregroundStyle(on ? Theme.onAccent : Theme.muted)
                                .frame(width: 36, height: 36)
                                .background(on ? Theme.badge : Theme.raised, in: Circle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d])
                        .accessibilityAddTraits(on ? .isSelected : [])
                        if d != 0 { Spacer(minLength: 0) }
                    }
                }
                HStack {
                    Text("Every").font(.system(size: 15))
                    Spacer()
                    Picker("Weeks between", selection: Binding(get: { rule.interval }, set: { n in var x = rule; x.interval = n; set(t, x.string) })) {
                        ForEach(1...4, id: \.self) { n in Text(n == 1 ? "week" : "\(n) weeks").tag(n) }
                    }
                    .pickerStyle(.menu).tint(Theme.muted)
                }
            case .monthly:
                let rule = r ?? Rule(freq: "MONTHLY")
                let day = rule.monthDay ?? cal.component(.day, from: base)
                Stepper(value: Binding(get: { day }, set: { n in var x = rule; x.monthDay = n; set(t, x.string) }), in: 1...31) {
                    Text("On day \(day) of the month").font(.system(size: 15))
                }
            case .daily:
                EmptyView()
            }
            Divider()
            HStack(alignment: .firstTextBaseline) {
                Text("Next: ").font(.system(size: 15, weight: .semibold))
                + Text(Occur.nextOpenDay(t, from: startOfDay(Date()), today: startOfDay(Date())).map { doLabel($0).lowercased() } ?? "—").font(.system(size: 15, weight: .semibold))
                + Text(t.doneDays.isEmpty ? "" : "  · done \(t.doneDays.count) time\(t.doneDays.count == 1 ? "" : "s")").font(.system(size: 13)).foregroundStyle(Theme.muted)
                Spacer()
                if !t.done {
                    Button("Skip this one") {
                        store.skip(id)
                    }
                    .font(.system(size: 15)).foregroundStyle(Theme.accentInk).buttonStyle(.plain)
                }
            }
            Divider()
            Toggle(isOn: Binding(get: { t.showAhead }, set: { v in store.update(id) { $0.showAhead = v } })) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Show on days ahead").font(.system(size: 15))
                    Text("Also at the top of days after today; off, only on today.").font(.system(size: 12.5)).foregroundStyle(Theme.muted)
                }
            }
            .tint(Theme.accent)
            Divider()
            UsualTimeRow(id: id)
        }
    }

    private func choose(_ k: RepeatKind, base: Date) {
        guard let t = store.task(id) else { return }
        switch k {
        case .daily: set(t, "FREQ=DAILY")
        case .days: set(t, "FREQ=DAILY;INTERVAL=2")
        case .weekly: set(t, Rule(freq: "WEEKLY", days: [cal.component(.weekday, from: base) - 1]).string)
        case .monthly: set(t, Rule(freq: "MONTHLY", monthDay: cal.component(.day, from: base)).string)
        }
    }

    /// A new rule: the do day moves to the first day it allows, from today on.
    private func set(_ t: PTask, _ recurrence: String?, _ repeatAfter: Int? = nil) {
        let today = startOfDay(Date())
        let from = t.doDate.map { $0 >= today ? startOfDay($0) : today } ?? today
        store.update(id) {
            $0.recurrence = recurrence; $0.repeatAfter = repeatAfter; $0.doEnd = nil
            $0.doDate = firstOccurrence(recurrence, repeatAfter, from: from)
        }
        // Its usual time's blocks follow the new days.
        store.topUpUsual()
    }

    // MARK: Blocks

    /// One block's day, start, end and length (it keeps its length when the start changes).
    @ViewBuilder private func blockEditor(_ b: Block) -> some View {
        let len = Int(b.end.timeIntervalSince(b.start) / 60)
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Starts").font(.system(size: 15)).foregroundStyle(Theme.muted)
                Spacer()
                DatePicker("Starts", selection: Binding(get: { b.start }, set: { store.setBlock(b.id, start: $0, end: min($0.addingTimeInterval(Double(len * 60)), at($0, 1439))) }), displayedComponents: [.date, .hourAndMinute]).labelsHidden()
            }
            HStack {
                Text("Ends").font(.system(size: 15)).foregroundStyle(Theme.muted)
                Spacer()
                DatePicker("Ends", selection: Binding(get: { b.end }, set: { e in store.setBlock(b.id, start: b.start, end: max(e, b.start.addingTimeInterval(900))) }), displayedComponents: .hourAndMinute).labelsHidden()
            }
            HStack(spacing: 6) {
                ForEach([30, 45, 60, 90, 120], id: \.self) { m in
                    Button { store.setBlock(b.id, start: b.start, end: min(b.start.addingTimeInterval(Double(m * 60)), at(b.start, 1439))) } label: {
                        Text(fmtMinutes(m)).font(.system(size: 13, weight: .medium)).foregroundStyle(len == m ? Theme.ink : Theme.muted)
                            .padding(.horizontal, 10).padding(.vertical, 6)
                            .background(len == m ? Theme.raised : .clear, in: Capsule())
                            .overlay(Capsule().stroke(len == m ? Theme.accent.opacity(0.6) : Theme.line))
                    }.buttonStyle(.plain)
                }
            }
        }
        .padding(.leading, 34).padding(.vertical, 4)
    }

    @ViewBuilder private func blocksCard(_ t: PTask) -> some View {
        let days = store.blockDays(t)
        SchCard {
            SmallLabel("Time blocks")
            let blocks = store.blocks(of: id)
            ForEach(blocks) { b in
                HStack(spacing: 10) {
                    Button { store.tickBlock(b.id) } label: { CheckBox(checked: b.done) }.buttonStyle(.plain)
                    // Tap the day and time to change them (the block's own editor opens under it).
                    Button { withAnimation(.snappy) { editingBlock = editingBlock == b.id ? nil : b.id } } label: {
                        HStack(spacing: 10) {
                            Text("\(fmtWeekday(b.start)) \(cal.component(.day, from: b.start))").font(.system(size: 15)).foregroundStyle(b.done ? Theme.faint : Theme.ink)
                            Text("\(fmtTime(b.start))–\(fmtTime(b.end))").font(.mono(14)).strikethrough(b.done).foregroundStyle(b.done ? Theme.faint : editingBlock == b.id ? Theme.accentInk : Theme.muted)
                            Spacer()
                        }.contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel("Change this block's time")
                    Button { store.removeBlock(b.id) } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.faint) }
                        .buttonStyle(.plain).accessibilityLabel("Remove block")
                }
                if editingBlock == b.id { blockEditor(b) }
                Divider()
            }
            HStack(spacing: 8) {
                Menu {
                    ForEach(days, id: \.self) { d in Button(dayName(d)) { blockDay = d } }
                } label: {
                    Text(dayName(days.contains(blockDay) ? blockDay : days.first ?? blockDay)).font(.system(size: 15)).foregroundStyle(Theme.ink)
                        .padding(.horizontal, 10).padding(.vertical, 7)
                        .background(Theme.raised, in: RoundedRectangle(cornerRadius: 8))
                }
                Text("at").font(.system(size: 15)).foregroundStyle(Theme.muted)
                DatePicker("Time", selection: $blockTime, displayedComponents: .hourAndMinute).labelsHidden()
                Spacer(minLength: 0)
                Button {
                    let d = days.contains(blockDay) ? blockDay : days.first ?? blockDay
                    store.addBlock(id, start: at(d, minutesOf(blockTime)))
                } label: {
                    Image(systemName: "plus").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.onAccent)
                        .frame(width: 34, height: 34).background(Theme.badge, in: Circle())
                }
                .buttonStyle(.plain).accessibilityLabel("Add block")
            }
            Text(t.isMultiDay && t.estimate != nil ? "New blocks are that day's share of what's left." : "New blocks are \(fmtMinutes(t.estimate ?? store.defaultBlockMinutes)).").font(.system(size: 12.5)).foregroundStyle(Theme.muted)
        }
    }

    private func dayName(_ d: Date) -> String {
        let n = daysBetween(startOfDay(Date()), d)
        return n == 0 ? "Today" : n == 1 ? "Tomorrow" : d.formatted(.dateTime.weekday(.abbreviated).day())
    }

    // MARK: One day, several days

    /// One day: the day tapped. Several days: the first tap starts a range, the second sets its last day.
    private func pick(_ d: Date, _ kind: ScheduleKind) {
        switch kind {
        case .one, .none, .repeats: chosen = .one; store.update(id) { $0.doDate = d; $0.doEnd = nil }
        case .span:
            if let a = anchor {
                anchor = nil
                if d > a { store.update(id) { $0.doDate = a; $0.doEnd = d } } else if d < a { store.update(id) { $0.doDate = d; $0.doEnd = a } }
            } else {
                anchor = d
                store.update(id) { $0.doDate = d; $0.doEnd = nil }
            }
        }
    }

    private func setKind(_ k: ScheduleKind) {
        anchor = nil
        chosen = k
        store.update(id) { t in
            switch k {
            case .one: t.repeats = nil; t.doEnd = nil; t.doDate = t.doDate ?? startOfDay(Date())
            case .span: t.repeats = nil; let s = t.doDate ?? startOfDay(Date()); t.doDate = s; t.doEnd = t.doEnd ?? addDays(s, 2)
            case .repeats: t.doEnd = nil; t.repeats = t.repeats ?? "Every day"; t.doDate = t.doDate ?? startOfDay(Date())
            case .none: t.repeats = nil; t.doDate = nil; t.doEnd = nil
            }
        }
    }
}

/// How long a task takes: its own row on the task page. A parent with parts can leave it on Auto
/// (its parts still to place today, added up).
struct HowLongEditor: View {
    @Environment(Store.self) private var store
    let id: String
    let hasParts: Bool
    let fromParts: Int?
    var body: some View {
        if let t = store.task(id) {
            let standard = fmtMinutes(store.defaultBlockMinutes)
            VStack(alignment: .leading, spacing: 8) {
                Flow(spacing: 6) {
                    if hasParts { Pill(text: "Auto", on: t.estimate == nil) { store.update(id) { $0.estimate = nil } } }
                    ForEach([30, 60, 90, 120, 180], id: \.self) { m in
                        Pill(text: fmtMinutes(m), on: t.estimate == m, mono: true) { store.update(id) { $0.estimate = $0.estimate == m && !hasParts ? nil : m } }
                    }
                }
                Text(t.estimate != nil ? (t.isMultiDay ? "Shared over its days: a new block is that day's share." : "New blocks start this long.") : hasParts ? (fromParts.map { "Auto: its parts still to place today add up to \(fmtMinutes($0))." } ?? "Auto: its parts have no lengths yet, so new blocks are \(standard).") : "Not set: new blocks are \(standard).")
                    .font(.system(size: 12.5)).foregroundStyle(Theme.muted)
            }
        }
    }
}
