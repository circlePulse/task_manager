// More: search on top, My week, stats and review, the Settings sections, and Help.
// My week is the phone version: focus hours as a list of days (no painting), hours for specific
// dates, repeating tasks, and the week's classes and events to look at.
import SwiftUI

struct MoreView: View {
    @Environment(Store.self) private var store
    @State private var searching = false

    var body: some View {
        @Bindable var store = store
        NavigationStack {
            List {
                Section {
                    // One line, like iOS's own search field.
                    Button { searching = true } label: {
                        HStack(spacing: 8) {
                            Image(systemName: "magnifyingglass")
                            Text("Search, add or run a command").lineLimit(1).minimumScaleFactor(0.85)
                            Spacer(minLength: 0)
                        }
                        .foregroundStyle(Theme.muted)
                    }
                }
                Section {
                    NavigationLink { RoutineView() } label: { Label("My week", systemImage: "calendar.day.timeline.left") }
                    NavigationLink { Placeholder(text: "Today so far and this week: focus hours, blocks, tracked time, pomodoros.") } label: { Label("Stats", systemImage: "chart.bar") }
                    NavigationLink { Placeholder(text: "What you planned, what you did, and what to move.") } label: { Label("End-of-day review", systemImage: "checklist") }
                    Button { store.newEventAt = nil; store.showMore = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { store.showNewEvent = true } } label: { Label("Add event", systemImage: "calendar.badge.plus").foregroundStyle(Theme.ink) }
                }
                Section(header: SmallLabel("Settings")) {
                    NavigationLink {
                        List { ForEach(store.spaces) { s in Section(s.name) { ForEach(store.courses.filter { $0.spaceId == s.id }) { c in LabeledContent(c.name, value: c.alias) } } } }
                            .navigationTitle("Spaces & classes")
                    } label: { Label("Spaces & classes", systemImage: "square.stack") }
                    NavigationLink { Form { TimerSettingsRows() }.navigationTitle("Timer") } label: { Label("Timer", systemImage: "timer") }
                    NavigationLink { NotificationsView() } label: { Label("Notifications", systemImage: "bell") }
                    NavigationLink { CalendarSettings() } label: { Label("Calendar", systemImage: "calendar") }
                    NavigationLink { LookSettings() } label: { Label("Look", systemImage: "paintbrush") }
                    NavigationLink { AccountView() } label: { Label("Account & sync", systemImage: "person.crop.circle") }
                }
                Section { NavigationLink { Placeholder(text: "The manual.") } label: { Label("Help", systemImage: "questionmark.circle") } }
            }
            .navigationTitle("More")
            .toolbar { ToolbarItem(placement: .topBarLeading) { CloseButton { store.showMore = false } } }
            .scrollContentBackground(.hidden)
            .navigationDestination(isPresented: $store.showRoutine) { RoutineView() }
            .fullScreenCover(isPresented: $searching) {
                // Close is above the bar, clear of its ✕.
                VStack(spacing: 0) {
                    HStack { Spacer(); Button("Close") { searching = false }.padding(.horizontal).padding(.vertical, 8) }
                    SearchScreen()
                }
                .environment(store)
            }
        }
    }
}

struct Placeholder: View {
    let text: String
    var body: some View { Text(text).foregroundStyle(.secondary).padding().multilineTextAlignment(.center) }
}

// MARK: - My week

private let dayNames = [1: "Sun", 2: "Mon", 3: "Tue", 4: "Wed", 5: "Thu", 6: "Fri", 7: "Sat"]

func rangesText(_ r: [FocusRange]) -> String {
    r.isEmpty ? "—" : r.map { "\(fmtTime(at(Date(), $0.start)))–\(fmtTime(at(Date(), $0.end)))" }.joined(separator: " · ")
}

struct RoutineView: View {
    @Environment(Store.self) private var store
    @State private var sel = "weekly"
    @State private var editingDay: Int?
    @State private var editingDate: Date?
    @State private var newRepeat = ""

    /// The block of the year that's on, if its hours were painted on the laptop: the days below are then its own.
    private var now: DateHours? { store.blockNow }
    private var custom: [DateHours] { store.dateHours.filter { $0.block == nil } }
    /// Custom days longer than a week: each weekday has one set of hours, the same every week of them.
    private var repeating: DateHours? { custom.first { $0.id == sel && daysBetween($0.from, $0.to) >= 7 } }
    /// The hours being edited by weekday: the custom days', else the week's.
    private func days(_ wd: Int) -> [FocusRange] { repeating?[weekday: wd] ?? week(wd) }
    private func setDays(_ wd: Int, _ r: [FocusRange]) {
        if let id = repeating?.id, let i = store.dateHours.firstIndex(where: { $0.id == id }) { store.dateHours[i][weekday: wd] = r } else { setWeek(wd, r) }
    }
    private func week(_ wd: Int) -> [FocusRange] { now?[weekday: wd] ?? store.focus[wd] ?? [] }
    private func setWeek(_ wd: Int, _ r: [FocusRange]) {
        if let id = now?.id, let i = store.dateHours.firstIndex(where: { $0.id == id }) { store.dateHours[i][weekday: wd] = r } else { store.focus[wd] = r }
    }

    var body: some View {
        List {
            Section {
                Picker("Which hours", selection: $sel) {
                    Text(now?.name ?? "Every week").tag("weekly")
                    ForEach(custom) { Text($0.name).tag($0.id) }
                }
                .pickerStyle(.segmented)
                Menu {
                    Button("This week") { addDates("This week", 0, 6) }
                    Button("Next week") { addDates("Next week", 7, 13) }
                    Button("This weekend") { addDates("This weekend", 1, 2) }
                } label: { Label("Hours for specific dates", systemImage: "plus") }
            }
            if sel == "weekly" {
                let total = (1...7).flatMap(week).reduce(0) { $0 + $1.end - $1.start }
                Section {
                    weekdayRows
                } header: { Text("Focus hours · \(fmtMinutes(total)) a week") } footer: {
                    if let now { Text("Only for \(now.name), until \(fmtDay(now.to)). The other blocks are on the laptop.") }
                }
            } else if let o = store.dateHours.first(where: { $0.id == sel }) {
                Section {
                    LabeledContent(o.name, value: "\(fmtDay(o.from)) – \(fmtDay(o.to))")
                    Button("Delete these hours", role: .destructive) { store.dateHours.removeAll { $0.id == o.id }; sel = "weekly" }
                } footer: { Text("These replace the weekly hours on these dates.") }
                if repeating != nil {
                    Section { weekdayRows } header: { Text("Focus hours · these dates") } footer: { Text("Each weekday's hours are the same in every week of these dates.") }
                } else { Section("Focus hours · these dates") {
                    ForEach(0...daysBetween(o.from, o.to), id: \.self) { i in
                        let d = addDays(startOfDay(o.from), i)
                        Button { editingDate = d } label: {
                            HStack { Text(fmtDay(d)).bold().frame(width: 90, alignment: .leading); VStack(alignment: .leading, spacing: 3) { Text(rangesText(o.hours[d] ?? [])); FocusSays(ranges: o.hours[d] ?? []) }; Spacer(); Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
                        }
                        .foregroundStyle(.primary)
                    }
                } }
            }
            Section("Repeating tasks") {
                ForEach(store.tasks.filter { $0.repeats != nil }) { t in
                    Button { store.openTask = t.id } label: {
                        VStack(alignment: .leading) { Text(t.title).foregroundStyle(.primary); Text("\(t.repeats!) · next \(store.nextDay(t).map { doLabel($0) } ?? "—")").font(.caption).foregroundStyle(.secondary) }
                    }
                }
                TextField("Add: workout every 3 days, anki every day…", text: $newRepeat)
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                    .onSubmit {
                        var p = parseQuickAdd(newRepeat, store: store)
                        if p.recurrence == nil { p.recurrence = "FREQ=DAILY"; p.doDate = startOfDay(Date()); p.usualAt = p.blockStart.map(minutesOf); p.blockStart = nil }
                        if !p.title.isEmpty { store.add(p) }
                        newRepeat = ""
                    }
            }
            Section { NavigationLink("Day by day") { WeekList() } } footer: { Text("Classes and terms are edited on the laptop.") }
        }
        .navigationTitle("My week")
        .toolbar { ToolbarItemGroup(placement: .keyboard) { Spacer(); HideKeyboardButton() } }
        .sheet(item: Binding(get: { editingDay.map { DayRef(id: "\($0)") } }, set: { editingDay = $0.flatMap { Int($0.id) } })) { ref in
            let wd = Int(ref.id)!
            DayEditor(title: ["", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][wd],
                      ranges: Binding(get: { days(wd) }, set: { setDays(wd, $0) }),
                      copyToWeekdays: { let r = days(wd); for d in 2...6 { setDays(d, r.map(\.copy)) } })
                .presentationDetents([.medium, .large])
        }
        .sheet(item: Binding(get: { editingDate.map { DayRef(id: "\($0.timeIntervalSince1970)") } }, set: { if $0 == nil { editingDate = nil } })) { _ in
            if let d = editingDate, let i = store.dateHours.firstIndex(where: { $0.id == sel }) {
                DayEditor(title: fmtDay(d), ranges: Binding(get: { store.dateHours[i].hours[d] ?? [] }, set: { store.dateHours[i].hours[d] = $0 }), copyToWeekdays: nil)
                    .presentationDetents([.medium, .large])
            }
        }
    }

    /// A row for each weekday, to change its hours.
    private var weekdayRows: some View {
        ForEach(store.weekdaysInOrder.map { $0 + 1 }, id: \.self) { wd in
            let r = days(wd)
            Button { editingDay = wd } label: {
                HStack { Text(dayNames[wd]!).bold().frame(width: 44, alignment: .leading); VStack(alignment: .leading, spacing: 3) { Text(rangesText(r)).foregroundStyle(r.isEmpty ? .secondary : .primary); FocusSays(ranges: r) }; Spacer(); Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
            }
            .foregroundStyle(.primary)
        }
    }

    private func addDates(_ name: String, _ a: Int, _ b: Int) {
        let from = addDays(startOfDay(Date()), a), to = addDays(startOfDay(Date()), b)
        var hours: [Date: [FocusRange]] = [:]
        for i in 0...daysBetween(from, to) { let d = addDays(from, i); hours[d] = (store.dateHours.first { $0.block != nil && $0.covers(d) }?[weekday: cal.component(.weekday, from: d)] ?? store.focus[cal.component(.weekday, from: d)] ?? []).map(\.copy) }
        let o = DateHours(id: UUID().uuidString, name: name, from: from, to: to, hours: hours)
        store.dateHours.append(o)
        sel = o.id
    }
}

struct DayRef: Identifiable { let id: String }

/// What a day's focus hours are for, under their times: a dot in the space's colour and the note.
struct FocusSays: View {
    @Environment(Store.self) private var store
    let ranges: [FocusRange]
    var body: some View {
        ForEach(ranges.filter { store.says($0) != nil }) { r in
            HStack(spacing: 6) {
                Circle().fill(store.space(r.spaceId)?.color ?? Theme.accent).frame(width: 7, height: 7)
                Text(store.says(r) ?? "").lineLimit(1)
            }
            .font(.footnote).foregroundStyle(.secondary)
        }
    }
}

/// One day's focus stretches: each with its times, and under them its space and a note to yourself.
struct DayEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(Store.self) private var store
    let title: String
    @Binding var ranges: [FocusRange]
    var copyToWeekdays: (() -> Void)?
    /// Edited here and saved as you go, a note once you've finished typing it.
    @State private var rows: [FocusRange]
    @FocusState private var typing: UUID?

    init(title: String, ranges: Binding<[FocusRange]>, copyToWeekdays: (() -> Void)?) {
        self.title = title; _ranges = ranges; self.copyToWeekdays = copyToWeekdays
        _rows = State(initialValue: ranges.wrappedValue)
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach($rows) { $r in
                    Section {
                        StretchTimes(range: $r) { rows.removeAll { $0.id == r.id } }
                        StretchSays(range: $r, typing: $typing)
                    }
                }
                Section {
                    Button { let s = rows.last.map { $0.end + 60 } ?? 540; rows.append(FocusRange(start: min(s, 1380), end: min(s + 120, 1439))) } label: { Label("Add a stretch", systemImage: "plus") }
                }
                Section {
                    if let copy = copyToWeekdays { Button("Copy to weekdays") { save(); copy(); dismiss() } }
                    Button("Clear day", role: .destructive) { rows = [] }
                }
            }
            .listSectionSpacing(12)
            .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
        .onChange(of: rows) { if typing == nil { save() } }
        .onChange(of: typing) { if typing == nil { save() } }
        .onDisappear { save() }
    }

    private func save() {
        let now = rows.map { r in
            var r = r
            r.note = r.note?.trimmingCharacters(in: .whitespacesAndNewlines)
            if r.note?.isEmpty == true { r.note = nil }
            return r
        }
        if now.count != ranges.count || zip(now, ranges).contains(where: { !$0.same(as: $1) }) { ranges = now }
    }
}

private struct StretchTimes: View {
    @Binding var range: FocusRange
    let remove: () -> Void
    var body: some View {
        HStack {
            DatePicker("", selection: time($range.start), displayedComponents: .hourAndMinute).labelsHidden()
            Text("–")
            DatePicker("", selection: time($range.end), displayedComponents: .hourAndMinute).labelsHidden()
            Spacer()
            Button(role: .destructive, action: remove) { Image(systemName: "minus.circle").foregroundStyle(Color.secondary) }
                .buttonStyle(.borderless).accessibilityLabel("Remove these hours")
        }
    }
    private func time(_ m: Binding<Int>) -> Binding<Date> {
        Binding(get: { at(Date(), m.wrappedValue) }, set: { m.wrappedValue = minutesOf($0) / 30 * 30 })
    }
}

private struct StretchSays: View {
    @Environment(Store.self) private var store
    @Binding var range: FocusRange
    var typing: FocusState<UUID?>.Binding
    var body: some View {
        let space = store.space(range.spaceId)
        HStack(spacing: 10) {
            Menu {
                Picker("Space", selection: $range.spaceId) {
                    Text("No space").tag(String?.none)
                    ForEach(store.activeSpaces) { s in Text(s.name).tag(String?.some(s.id)) }
                }
            } label: {
                HStack(spacing: 7) {
                    if let space { Circle().fill(space.color).frame(width: 9, height: 9) }
                    Text(space?.name ?? "No space").lineLimit(1).foregroundStyle(space == nil ? Color.secondary : Color.primary)
                    Image(systemName: "chevron.up.chevron.down").font(.system(size: 11)).foregroundStyle(Color.secondary)
                }
                .frame(maxWidth: 130, alignment: .leading)
            }
            .accessibilityIdentifier("focus-space")
            Divider()
            TextField("Add a note", text: note)
                .focused(typing, equals: range.id).submitLabel(.done).accessibilityIdentifier("focus-note")
        }
    }
    private var note: Binding<String> {
        Binding(get: { range.note ?? "" }, set: { range.note = $0.isEmpty ? nil : String($0.prefix(80)) })
    }
}

/// The week's shape, read-only: classes, weekly events and focus hours by weekday.
struct WeekList: View {
    @Environment(Store.self) private var store
    var body: some View {
        List {
            ForEach(store.weekdaysInOrder.map { $0 + 1 }, id: \.self) { wd in
                let evs = store.events.filter { cal.component(.weekday, from: $0.start) == wd }.sorted { minutesOf($0.start) < minutesOf($1.start) }
                let f = store.focus[wd] ?? []
                if !evs.isEmpty || !f.isEmpty {
                    Section(dayNames[wd]!) {
                        ForEach(evs) { e in VStack(alignment: .leading) { Text("\(fmtTime(e.start)) \(e.title)"); Text("\(store.space(e.spaceId)?.name ?? "") · \(e.isClass ? "class" : "event")").font(.caption).foregroundStyle(.secondary) } }
                        ForEach(f) { r in Text("\(rangesText([r])) \(store.says(r) ?? "Focus hours")").foregroundStyle(store.space(r.spaceId)?.ink ?? Theme.accentInk) }
                    }
                }
            }
        }
        .navigationTitle("Day by day")
    }
}
