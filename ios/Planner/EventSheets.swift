// Events on the phone: tap one for its sheet (date, time, how it repeats, place, space, reminder;
// skip this date, delete), and add new ones (Search → Add event…, More → Add event, or an empty
// slot → Event). Writes go straight to the synced records, as the laptop's event editor does. The
// sheet saves however it's closed, except with Cancel. A class's meetings are set up on the laptop:
// here a class meeting's date and time change only that meeting, and a class can't be renamed,
// repeated differently or deleted.
import SwiftUI

extension Store {
    private func writeEvent(_ id: String, _ patch: RecordData, _ change: (inout CalEvent) -> Void) {
        records.write("events", id, patch)
        if let i = events.firstIndex(where: { $0.id == id }) { change(&events[i]) }
    }

    /// Skip one occurrence (by the date it first had, if it was moved). With Undo.
    func skipEventDate(_ e: CalEvent) {
        guard let series = events.first(where: { $0.id == e.id }) else { return }
        let key = e.orig ?? ymd(e.start)
        let ex = Array(Set(series.exdates + [key])).sorted()
        writeEvent(e.id, ["exdates": .array(ex.map { .string($0) })]) { $0.exdates = ex }
        show(Toast(text: "Skipped \(e.title)", sub: fmtDay(e.start), action: "Undo", seconds: 5, bar: true)) { [weak self] in
            guard let self, let now = self.events.first(where: { $0.id == e.id }) else { return }
            let back = now.exdates.filter { $0 != key }
            self.writeEvent(e.id, ["exdates": .array(back.map { .string($0) })]) { $0.exdates = back }
        }
    }

    func deleteEvent(_ id: String) {
        let title = events.first { $0.id == id }?.title ?? "event"
        show(Toast(text: "Deleted \(title)", action: "Undo", seconds: 5, bar: true), run: removeEvent(id))
    }

    /// Takes an event off the calendar; what it returns puts it back.
    func removeEvent(_ id: String) -> () -> Void {
        let was = events.first { $0.id == id }
        records.write("events", id, ["deletedAt": .string(ISO8601DateFormatter().string(from: Date()))])
        events.removeAll { $0.id == id }
        return { [weak self] in
            guard let self, let was else { return }
            self.records.write("events", id, ["deletedAt": .null])
            if !self.events.contains(where: { $0.id == id }) { self.events.append(was) }
        }
    }

    /// Turn event `a` into `b`: only the fields that differ are written.
    private func change(_ a: CalEvent, to b: CalEvent) {
        var patch: RecordData = [:]
        if a.title != b.title { patch["title"] = .string(b.title) }
        if a.location != b.location { patch["location"] = .of(b.location) }
        if a.spaceId != b.spaceId { patch["spaceId"] = .string(b.spaceId) }
        if a.start != b.start { patch["start"] = .string(localDT(b.start)) }
        if a.end != b.end { patch["end"] = .string(localDT(b.end)) }
        if a.rrule != b.rrule { patch["rrule"] = .of(b.rrule) }
        if a.routine != b.routine { patch["kind"] = .string(b.routine ? "recurring" : "custom") }
        if a.exdates != b.exdates { patch["exdates"] = .array(b.exdates.map { .string($0) }) }
        if !patch.isEmpty {
            writeEvent(a.id, patch) {
                if a.title != b.title { $0.title = b.title }
                if a.location != b.location { $0.location = b.location }
                if a.spaceId != b.spaceId { $0.spaceId = b.spaceId }
                if a.start != b.start { $0.start = b.start }
                if a.end != b.end { $0.end = b.end }
                if a.rrule != b.rrule { $0.rrule = b.rrule }
                if a.routine != b.routine { $0.routine = b.routine }
                if a.exdates != b.exdates { $0.exdates = b.exdates }
            }
        }
        if a.moved != b.moved { setMoved(a.id, b.moved) }
    }

    /// What the event's sheet says, saved in one go, with one Undo. `occ`: the occurrence it was
    /// opened on; `start` and `end`: where it is now. A repeating event with only a new date or time
    /// asks which ones, as dropping it there does; a new repeat is for all of them.
    func saveEvent(_ occ: CalEvent, title: String, location: String, spaceId: String, start: Date, end: Date, repeats: RepeatChoice) {
        guard let was = events.first(where: { $0.id == occ.id }) else { return }
        let name = title.trimmingCharacters(in: .whitespaces), place = location.trimmingCharacters(in: .whitespaces)
        let orig = occ.orig ?? ymd(occ.start), isNew = start != occ.start || end != occ.end
        var e = was, asks = false, sub: String?
        if !was.isClass {
            // (Without a title, it keeps the one it had.)
            if !name.isEmpty, title != was.title { e.title = name }
            if location != (was.location ?? "") { e.location = place.isEmpty ? nil : place }
            e.spaceId = spaceId
        }
        if !was.isClass, repeats.rule != RepeatChoice(was.rrule, day: occ.start).rule {
            e.reschedule(from: occ, start: start, end: end, rule: repeats.rule)
            sub = repeats.rule == nil ? "Just \(fmtDay(start)), \(fmtRange(start, end))" : repeatWords(e.rrule, from: e.start)
        } else if isNew, was.isClass || occ.orig != nil && was.rrule == nil {
            // Back where it belongs: no longer moved (as moveEventOccurrence).
            let home = ymd(start) == orig && minutesOf(start) == minutesOf(was.start) && minutesOf(end) == minutesOf(was.end)
            e.moved[orig] = home ? nil : EventMove(start: start, end: end)
            sub = "Just this one: \(fmtDay(start)), \(fmtRange(start, end))"
        } else if isNew, was.rrule == nil {
            e.start = start; e.end = end
            sub = "\(fmtDay(start)), \(fmtRange(start, end))"
        } else if isNew { asks = true }
        if e != was {
            change(was, to: e)
            show(Toast(text: "Saved \(e.title)", sub: sub, action: "Undo", seconds: 5, bar: true)) { [weak self] in self?.change(e, to: was) }
        }
        if asks { pendingEventMove = (occ.id, orig, start, end) }
    }
}

extension CalEvent {
    /// Repeat differently (`rule`; nil: just once), changed on `occ` and now at `start`. Once: that
    /// one is what's left. Otherwise the whole event has the new rule, and keeps the day it began;
    /// "every 2 weeks" or "every 3 days" is counted so that it falls on the date it was changed on,
    /// which can start it a few days later than it did.
    mutating func reschedule(from occ: CalEvent, start: Date, end: Date, rule: String?) {
        guard let rule, let r = Rule(rule) else {
            self.start = start; self.end = end; rrule = nil; routine = false; moved = [:]; exdates = []
            return
        }
        let next = firstOccurrence(rule, nil, from: startOfDay(start))
        let newTime = minutesOf(start) != minutesOf(occ.start) || minutesOf(end) != minutesOf(occ.end)
        let own = rrule != nil && !newTime
        let from = minutesOf(own ? self.start : start), to = !own ? minutesOf(end) : sameDay(self.start, self.end) ? minutesOf(self.end) : 1439
        let ends = Rule(rrule)?.until.flatMap { $0 >= next ? $0 : nil }
        var first = next
        if rrule != nil {
            first = min(startOfDay(self.start), next)
            while first < next, !(r.occurs(on: first, anchor: first) && r.occurs(on: next, anchor: first)) { first = addDays(first, 1) }
            if newTime || !sameDay(start, occ.start) { moved[occ.orig ?? ymd(occ.start)] = nil }
            // One moved from a day it's no longer on has nothing to be moved from.
            moved = moved.filter { k, _ in parseYMD(k).map { r.occurs(on: $0, anchor: first) } ?? false }
            exdates.removeAll { $0 == ymd(next) }
        } else { routine = true }
        self.start = at(first, from); self.end = at(first, to)
        // The end date is written as the laptop writes it: its last day counts.
        rrule = rule + (ends.map { ";UNTIL=" + ymd($0).replacingOccurrences(of: "-", with: "") + "T235959Z" } ?? "")
    }
}

/// How an event repeats, in words.
func repeatWords(_ rule: String?, from day: Date) -> String {
    guard let words = describeRepeat(rule, nil, day) else { return "Doesn't repeat" }
    return words + (Rule(rule)?.until.map { " until \($0.formatted(.dateTime.month(.abbreviated).day()))" } ?? "")
}

// MARK: - Choosing how it repeats

/// How an event repeats, as its rows below set it: the same choices as a task's.
struct RepeatChoice {
    enum Kind: String, CaseIterable {
        case never = "Doesn't repeat", daily = "Every day", weekdays = "Every weekday", days = "Every few days", weekly = "Every week", monthly = "Every month"
    }
    var kind = Kind.never
    var everyDays = 2
    var everyWeeks = 1
    var weekdays: [Int]      // 0 = Sunday
    var everyMonths = 1
    var monthDay: Int

    /// From a rule; what the rule doesn't say (the weekday to start with, say) is `day`'s.
    init(_ rule: String?, day: Date) {
        weekdays = [cal.component(.weekday, from: day) - 1]
        monthDay = cal.component(.day, from: day)
        guard let r = Rule(rule) else { return }
        switch r.freq {
        case "DAILY":
            kind = r.interval > 1 ? .days : .daily
            if r.interval > 1 { everyDays = r.interval }
        case "WEEKLY":
            if !r.days.isEmpty { weekdays = r.days.sorted() }
            everyWeeks = max(1, r.interval)
            kind = weekdays == [1, 2, 3, 4, 5] && everyWeeks == 1 ? .weekdays : .weekly
        default:
            kind = .monthly; everyMonths = max(1, r.interval)
            if let m = r.monthDay { monthDay = m }
        }
    }

    var rule: String? {
        switch kind {
        case .never: nil
        case .daily: Rule(freq: "DAILY").string
        case .weekdays: Rule(freq: "WEEKLY", days: [1, 2, 3, 4, 5]).string
        case .days: Rule(freq: "DAILY", interval: everyDays).string
        case .weekly: Rule(freq: "WEEKLY", interval: everyWeeks, days: weekdays).string
        case .monthly: Rule(freq: "MONTHLY", interval: everyMonths, monthDay: monthDay).string
        }
    }

    /// The date changed: a weekday or day of the month that was just the date's goes with it.
    /// `keeping`: not the ones the event repeats on now (a repeating event: a new date is that one's).
    mutating func follow(from a: Date, to b: Date, keeping: Bool = false) {
        if weekdays == [cal.component(.weekday, from: a) - 1], !(keeping && kind == .weekly) { weekdays = [cal.component(.weekday, from: b) - 1] }
        if monthDay == cal.component(.day, from: a), !(keeping && kind == .monthly) { monthDay = cal.component(.day, from: b) }
    }
}

/// The Repeats rows: the kind, then its weekdays, how many weeks or days, or the day of the month.
struct RepeatRows: View {
    @Binding var choice: RepeatChoice
    var body: some View {
        Picker("Repeats", selection: $choice.kind) { ForEach(RepeatChoice.Kind.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
        switch choice.kind {
        case .days:
            Stepper("Every \(choice.everyDays) days", value: $choice.everyDays, in: 2...365)
        case .weekly:
            HStack(spacing: 0) {
                ForEach([1, 2, 3, 4, 5, 6, 0], id: \.self) { d in
                    let on = choice.weekdays.contains(d)
                    Button {
                        let days = on ? choice.weekdays.filter { $0 != d } : choice.weekdays + [d]
                        if !days.isEmpty { choice.weekdays = days.sorted() }
                    } label: {
                        Text(["S", "M", "T", "W", "T", "F", "S"][d]).font(.mono(13, .semibold))
                            .foregroundStyle(on ? Theme.onAccent : Theme.muted)
                            .frame(width: 36, height: 36)
                            .background(on ? Theme.accent : Theme.raised, in: Circle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d])
                    .accessibilityAddTraits(on ? .isSelected : [])
                    if d != 0 { Spacer(minLength: 0) }
                }
            }
            Picker("Every", selection: $choice.everyWeeks) {
                ForEach(Set([1, 2, 3, 4, choice.everyWeeks]).sorted(), id: \.self) { n in Text(n == 1 ? "week" : "\(n) weeks").tag(n) }
            }
        case .monthly:
            Stepper(choice.everyMonths > 1 ? "Every \(choice.everyMonths) months, on day \(choice.monthDay)" : "On day \(choice.monthDay) of the month", value: $choice.monthDay, in: 1...31)
        default: EmptyView()
        }
    }
}

/// Start and end, on one day: a new start keeps the length, as far as midnight.
private struct TimeRows: View {
    @Binding var start: Date
    @Binding var end: Date
    /// False while the form is still being filled in.
    var ready = true
    var body: some View {
        let last = at(start, 1439)
        DatePicker("Starts", selection: $start, displayedComponents: .hourAndMinute)
            .onChange(of: start) { old, new in if ready { end = min(end.addingTimeInterval(new.timeIntervalSince(old)), at(new, 1439)) } }
        DatePicker("Ends", selection: $end, in: min(start.addingTimeInterval(900), last)...last, displayedComponents: .hourAndMinute)
    }
}

let remindOptions: [(String?, String)] = [(nil, "Default"), ("none", "None"), ("0", "At start"), ("5", "5 min before"), ("10", "10 min before"), ("15", "15 min before"), ("30", "30 min before"), ("60", "1 hour before")]

/// A section's note; without one, no gap is left for it.
private struct Note: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { if !text.isEmpty { Text(text) } }
}

/// Tap an event: its occurrence's date and time, how it repeats, and its place, space and reminder.
/// Swiping it down saves, as Save does; Cancel doesn't.
struct EventDetail: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let occ: CalEvent
    @State private var title: String
    @State private var place: String
    @State private var spaceId: String
    @State private var day: Date
    @State private var start: Date
    @State private var end: Date
    @State private var repeats: RepeatChoice
    @State private var confirmDelete = false
    /// Cancelled, skipped or deleted: nothing to save on the way out.
    @State private var dropped = false

    init(occ: CalEvent) {
        self.occ = occ
        _title = State(initialValue: occ.title); _place = State(initialValue: occ.location ?? ""); _spaceId = State(initialValue: occ.spaceId)
        _day = State(initialValue: startOfDay(occ.start)); _start = State(initialValue: occ.start); _end = State(initialValue: occ.end)
        _repeats = State(initialValue: RepeatChoice(occ.rrule, day: occ.start))
    }

    var body: some View {
        let series = store.events.first { $0.id == occ.id } ?? occ
        let newRepeat = !occ.isClass && repeats.rule != RepeatChoice(series.rrule, day: occ.start).rule
        NavigationStack {
            Form {
                Section {
                    if occ.isClass {
                        Text(title).font(.headline)
                        Text(repeatWords(series.rrule, from: series.start)).foregroundStyle(Theme.muted)
                    } else { TextField("Title", text: $title) }
                }
                Section(footer: Note(series.rrule == nil || newRepeat ? "" : occ.isClass ? "A new date or time moves just this meeting; the class's schedule is set up on the laptop." : "A new date or time asks: just this one, or all of them.")) {
                    DatePicker("Date", selection: $day, displayedComponents: .date)
                        .onChange(of: day) { old, new in repeats.follow(from: old, to: new, keeping: series.rrule != nil) }
                    TimeRows(start: $start, end: $end)
                }
                if !occ.isClass {
                    Section(footer: Note(repeatNote(series, newRepeat))) { RepeatRows(choice: $repeats) }
                }
                Section {
                    if !occ.isClass { TextField("Place", text: $place) } else if let l = occ.location { LabeledContent("Place", value: l) }
                    if !occ.isClass {
                        Picker("Space", selection: $spaceId) { ForEach(store.spaces.filter { !$0.archived || $0.id == occ.spaceId }) { s in Text(s.name).tag(s.id) } }
                    }
                    Picker("Remind me", selection: Binding(get: { series.remind }, set: { store.setEventRemind(occ.id, $0) })) {
                        ForEach(remindOptions, id: \.1) { v, name in Text(name).tag(v) }
                    }
                }
                Section {
                    if series.rrule != nil { Button("Skip this date") { skip(series) } }
                    if !occ.isClass { Button("Delete event", role: .destructive) { confirmDelete = true } }
                }
            }
            // Halfway up, it shows down to Repeats.
            .listSectionSpacing(.compact)
            .navigationTitle(occ.title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dropped = true; dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { dismiss() }.disabled(title.trimmingCharacters(in: .whitespaces).isEmpty) }
            }
            .alert("Delete \(occ.title)?", isPresented: $confirmDelete) {
                Button("Delete", role: .destructive) { dropped = true; store.deleteEvent(occ.id); dismiss() }
                Button("Cancel", role: .cancel) {}
            } message: { Text(series.rrule == nil ? "It's removed from the calendar." : "Every time it meets is removed. To miss one day, skip this date instead.") }
        }
        // Saved once it's gone, however it went, so a repeating event's question has room to show.
        .onDisappear { if !dropped { save() } }
    }

    /// What a new repeat does, and an end date set on the laptop.
    private func repeatNote(_ series: CalEvent, _ newRepeat: Bool) -> String {
        guard newRepeat else { return Rule(series.rrule)?.until.map { "Until \(fmtDay($0)), set on the laptop." } ?? "" }
        guard let rule = repeats.rule else { return "Only this one, on \(fmtDay(day)), stays on the calendar." }
        let next = firstOccurrence(rule, nil, from: day)
        if series.rrule == nil { return sameDay(next, day) ? "" : "First on \(fmtDay(next))." }
        return "Changes all of them, past ones too." + (sameDay(next, day) ? "" : " From this date, the next is \(fmtDay(next)).")
    }

    private func save() {
        let s = minutesOf(start), sameTime = s == minutesOf(occ.start) && minutesOf(end) == minutesOf(occ.end)
        let e = sameTime ? minutesOf(end) : min(max(minutesOf(end), s + 15), 1439)
        store.saveEvent(occ, title: title, location: place, spaceId: spaceId, start: at(day, s), end: at(day, e), repeats: repeats)
    }

    /// Skipping keeps a new title, place or space, but not a new time for the one that's skipped.
    private func skip(_ series: CalEvent) {
        dropped = true
        store.saveEvent(occ, title: title, location: place, spaceId: spaceId, start: occ.start, end: occ.end, repeats: RepeatChoice(series.rrule, day: occ.start))
        store.skipEventDate(occ)
        dismiss()
    }
}

/// Add an event: title, day and times, how it repeats, place and space.
struct NewEventForm: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var startAt: Date?
    @State private var title = ""
    @State private var day = Date()
    @State private var start = Date()
    @State private var end = Date()
    @State private var repeats = RepeatChoice(nil, day: Date())
    @State private var place = ""
    @State private var spaceId = ""
    @FocusState private var typing: Bool
    @State private var ready = false

    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("Title", text: $title).focused($typing) }
                Section {
                    DatePicker("Day", selection: $day, displayedComponents: .date)
                        .onChange(of: day) { old, new in if ready { repeats.follow(from: old, to: new) } }
                    TimeRows(start: $start, end: $end, ready: ready)
                }
                Section(footer: Note(sameDay(first, day) ? "" : "First on \(fmtDay(first)).")) { RepeatRows(choice: $repeats) }
                Section {
                    TextField("Place", text: $place)
                    Picker("Space", selection: $spaceId) { ForEach(store.spaces.filter { !$0.archived }) { s in Text(s.name).tag(s.id) } }
                }
            }
            .navigationTitle("New event").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Add") { add() }.disabled(title.trimmingCharacters(in: .whitespaces).isEmpty || spaceId.isEmpty) }
            }
        }
        .onAppear {
            let s = startAt ?? at(Date(), (minutesOf(Date()) / 30 + 1) * 30)
            day = startOfDay(s); start = s; end = min(s.addingTimeInterval(3600), at(s, 1439)); repeats = RepeatChoice(nil, day: s)
            spaceId = store.filter ?? store.spaces.first { !$0.archived }?.id ?? ""
            typing = true
            DispatchQueue.main.async { ready = true }
        }
    }

    /// The first of its days, from the day chosen on.
    private var first: Date { firstOccurrence(repeats.rule, nil, from: startOfDay(day)) }

    private func add() {
        let s = minutesOf(start), e = min(max(minutesOf(end), s + 15), 1439)
        store.addEvent(title: title.trimmingCharacters(in: .whitespaces), start: at(first, s), end: at(first, e), rule: repeats.rule, location: place, spaceId: spaceId)
        dismiss()
    }
}

#if DEBUG
/// Checks what saving an event's sheet does (launch with -shotSample YES -checkEventEdits YES).
@MainActor func checkEventEdits(_ s: Store) {
    var failed = 0
    func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("EVENT EDIT FAILED: \(what)") } }
    let day = { (d: String) in parseYMD(d)! }
    let on = { (d: String, id: String) in s.events(on: day(d)).first { $0.id == id } }
    // The days in January 2027 (the 4th is a Monday) that an event is on.
    let days = { (id: String) in (1...31).filter { n in s.events(on: at(day("2027-01-01"), (n - 1) * 1440)).contains { $0.id == id } } }
    func save(_ e: CalEvent, title: String? = nil, date: String? = nil, _ from: Int? = nil, _ to: Int? = nil, repeats: (inout RepeatChoice) -> Void = { _ in }) {
        var r = RepeatChoice(s.events.first { $0.id == e.id }?.rrule, day: e.start); repeats(&r)
        let d = date.map(day) ?? startOfDay(e.start)
        s.toast = nil; s.pendingEventMove = nil
        s.saveEvent(e, title: title ?? e.title, location: e.location ?? "", spaceId: e.spaceId, start: at(d, from ?? minutesOf(e.start)), end: at(d, to ?? minutesOf(e.end)), repeats: r)
    }
    func reset() {
        s.filter = nil
        s.events = [
            CalEvent(id: "o", title: "Dentist", start: at(day("2027-01-05"), 600), end: at(day("2027-01-05"), 645), isClass: false, spaceId: "me"),
            CalEvent(id: "w", title: "Halaqah", start: at(day("2026-12-01"), 1140), end: at(day("2026-12-01"), 1200), isClass: false, spaceId: "me", routine: true, rrule: "FREQ=WEEKLY;BYDAY=TU"),
            CalEvent(id: "c", title: "ICS 33", start: at(day("2027-01-04"), 600), end: at(day("2027-01-04"), 650), isClass: true, spaceId: "uci", courseId: "ics", rrule: "FREQ=WEEKLY;BYDAY=MO,WE"),
        ]
    }
    let tuesdays = [5, 12, 19, 26]

    reset(); let was = s.events
    save(on("2027-01-05", "o")!); save(on("2027-01-05", "w")!); save(on("2027-01-04", "c")!)
    expect(s.events == was && s.toast == nil && s.pendingEventMove == nil, "nothing changed: nothing saved, nothing said")
    save(on("2027-01-05", "o")!, title: "  ")
    expect(s.events == was, "a title left empty stays what it was")

    save(on("2027-01-05", "o")!, title: "Dentist, Dr. Lee", date: "2027-01-08", 660, 705)
    expect(days("o") == [8] && on("2027-01-08", "o").map { $0.title == "Dentist, Dr. Lee" && minutesOf($0.start) == 660 && minutesOf($0.end) == 705 } == true, "a one-off's title, date and time")
    s.runToast(); expect(s.events == was, "Undo: all of it back")

    save(on("2027-01-12", "w")!, date: "2027-01-13")
    expect(s.events == was && s.pendingEventMove?.orig == "2027-01-12" && s.pendingEventMove.map { ymd($0.start) } == "2027-01-13", "a repeating one's new date asks which ones")
    save(on("2027-01-06", "c")!, date: "2027-01-07", 720, 770)
    expect(days("c") == [4, 7, 11, 13, 18, 20, 25, 27] && s.pendingEventMove == nil, "a class: just that meeting")
    save(on("2027-01-07", "c")!, date: "2027-01-06", 600, 650)
    expect(s.events == was, "and back where it was")

    save(on("2027-01-05", "o")!) { $0.kind = .weekly; $0.weekdays = [2, 4] }
    expect(days("o") == [5, 7, 12, 14, 19, 21, 26, 28] && s.events[0].routine, "a one-off made weekly, on two days")
    s.runToast(); expect(s.events == was, "Undo: once again")
    save(on("2027-01-05", "o")!) { $0.kind = .weekly; $0.weekdays = [5] }
    expect(days("o") == [8, 15, 22, 29], "on other days than its date: from the first of them")
    reset()
    save(on("2027-01-05", "o")!) { $0.kind = .monthly; $0.monthDay = 20 }
    expect(days("o") == [20], "monthly")
    reset()
    save(on("2027-01-05", "o")!) { $0.kind = .weekdays }
    expect(days("o") == Array(5...8) + Array(11...15) + Array(18...22) + Array(25...29), "every weekday")

    reset()
    save(on("2027-01-12", "w")!) { $0.weekdays = [2, 4] }
    expect(days("w") == [5, 7, 12, 14, 19, 21, 26, 28] && ymd(s.events[1].start) == "2026-12-01", "another weekday, for all of them; it began when it did")
    s.runToast(); expect(s.events == was && days("w") == tuesdays, "Undo: Tuesdays again")
    // Changed on Jan 12, six weeks after it began; and on Jan 5, five weeks after.
    save(on("2027-01-12", "w")!) { $0.everyWeeks = 2 }
    expect(days("w") == [12, 26] && ymd(s.events[1].start) == "2026-12-01", "every 2 weeks, on the date it was changed on")
    reset(); save(on("2027-01-05", "w")!) { $0.everyWeeks = 2 }
    expect(days("w") == [5, 19] && ymd(s.events[1].start) == "2026-12-08", "and on the other weeks")
    reset(); save(on("2027-01-05", "w")!) { $0.kind = .days; $0.everyDays = 10 }
    expect(days("w") == [5, 15, 25], "every 10 days, from the date it was changed on")
    reset(); save(on("2027-01-05", "w")!, 1080, 1140) { $0.kind = .daily }
    expect(days("w") == Array(1...31) && on("2027-01-20", "w").map { minutesOf($0.start) } == 1080 && s.pendingEventMove == nil, "a new time with a new repeat: all of them, without asking")

    reset(); s.events[1].exdates = ["2027-01-19"]; s.moveEventOccurrence("w", orig: "2027-01-26", start: at(day("2027-01-27"), 1140), end: at(day("2027-01-27"), 1200))
    let busy = s.events
    save(on("2027-01-12", "w")!) { $0.weekdays = [1] }
    expect(days("w") == [4, 11, 18, 25], "one moved from a day it's no longer on goes")
    s.runToast(); expect(s.events == busy, "Undo: skipped and moved ones as they were")
    save(on("2027-01-12", "w")!, date: "2027-01-13") { $0.kind = .never }
    expect(days("w") == [13] && s.events[1].rrule == nil && !s.events[1].routine, "just once: only that one, on its new date")
    s.runToast(); expect(s.events == busy, "Undo: all of them again")

    reset(); s.events[1].rrule = "FREQ=WEEKLY;BYDAY=TU;UNTIL=20270120T235959Z"
    save(on("2027-01-12", "w")!) { $0.weekdays = [2, 3] }
    expect(days("w") == [5, 6, 12, 13, 19, 20] && s.events[1].rrule == "FREQ=WEEKLY;BYDAY=TU,WE;UNTIL=20270120T235959Z", "its end date stays")

    var r = RepeatChoice(nil, day: day("2027-01-05")); r.follow(from: day("2027-01-05"), to: day("2027-01-07"))
    expect(r.weekdays == [4] && r.monthDay == 7, "a new event's weekday goes with its date")
    r.weekdays = [1, 4]; r.follow(from: day("2027-01-07"), to: day("2027-01-08"))
    expect(r.weekdays == [1, 4], "days picked by hand stay")
    for rule in ["FREQ=DAILY", "FREQ=DAILY;INTERVAL=3", "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU", "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=5"] {
        expect(RepeatChoice(rule, day: day("2027-01-05")).rule == rule, "\(rule) reads back the same")
    }
    print(failed == 0 ? "EVENT EDITS: all passed" : "EVENT EDITS: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
