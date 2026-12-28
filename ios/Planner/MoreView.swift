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

private let weekOrder = [2, 3, 4, 5, 6, 7, 1] // Mon … Sun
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

    var body: some View {
        List {
            Section {
                Picker("Which hours", selection: $sel) {
                    Text("Every week").tag("weekly")
                    ForEach(store.dateHours) { Text($0.name).tag($0.id) }
                }
                .pickerStyle(.segmented)
                Menu {
                    Button("This week") { addDates("This week", 0, 6) }
                    Button("Next week") { addDates("Next week", 7, 13) }
                    Button("This weekend") { addDates("This weekend", 1, 2) }
                } label: { Label("Hours for specific dates", systemImage: "plus") }
            }
            if sel == "weekly" {
                let total = store.focus.values.flatMap { $0 }.reduce(0) { $0 + $1.end - $1.start }
                Section("Focus hours · \(fmtMinutes(total)) a week") {
                    ForEach(weekOrder, id: \.self) { wd in
                        Button { editingDay = wd } label: {
                            HStack { Text(dayNames[wd]!).bold().frame(width: 44, alignment: .leading); Text(rangesText(store.focus[wd] ?? [])).foregroundStyle((store.focus[wd] ?? []).isEmpty ? .secondary : .primary); Spacer(); Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
                        }
                        .foregroundStyle(.primary)
                    }
                }
            } else if let o = store.dateHours.first(where: { $0.id == sel }) {
                Section {
                    LabeledContent(o.name, value: "\(fmtDay(o.from)) – \(fmtDay(o.to))")
                    Button("Delete these hours", role: .destructive) { store.dateHours.removeAll { $0.id == o.id }; sel = "weekly" }
                } footer: { Text("These replace the weekly hours on these dates.") }
                Section("Focus hours · these dates") {
                    ForEach(0...daysBetween(o.from, o.to), id: \.self) { i in
                        let d = addDays(startOfDay(o.from), i)
                        Button { editingDate = d } label: {
                            HStack { Text(fmtDay(d)).bold().frame(width: 90, alignment: .leading); Text(rangesText(o.hours[d] ?? [])); Spacer(); Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
                        }
                        .foregroundStyle(.primary)
                    }
                }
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
                      ranges: Binding(get: { store.focus[wd] ?? [] }, set: { store.focus[wd] = $0 }),
                      copyToWeekdays: { let r = store.focus[wd] ?? []; for d in 2...6 { store.focus[d] = r.map { FocusRange(start: $0.start, end: $0.end) } } })
                .presentationDetents([.medium, .large])
        }
        .sheet(item: Binding(get: { editingDate.map { DayRef(id: "\($0.timeIntervalSince1970)") } }, set: { if $0 == nil { editingDate = nil } })) { _ in
            if let d = editingDate, let i = store.dateHours.firstIndex(where: { $0.id == sel }) {
                DayEditor(title: fmtDay(d), ranges: Binding(get: { store.dateHours[i].hours[d] ?? [] }, set: { store.dateHours[i].hours[d] = $0 }), copyToWeekdays: nil)
                    .presentationDetents([.medium, .large])
            }
        }
    }

    private func addDates(_ name: String, _ a: Int, _ b: Int) {
        let from = addDays(startOfDay(Date()), a), to = addDays(startOfDay(Date()), b)
        var hours: [Date: [FocusRange]] = [:]
        for i in 0...daysBetween(from, to) { let d = addDays(from, i); hours[d] = (store.focus[cal.component(.weekday, from: d)] ?? []).map { FocusRange(start: $0.start, end: $0.end) } }
        let o = DateHours(id: UUID().uuidString, name: name, from: from, to: to, hours: hours)
        store.dateHours.append(o)
        sel = o.id
    }
}

struct DayRef: Identifiable { let id: String }

/// One day's focus stretches, each with time pickers.
struct DayEditor: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    @Binding var ranges: [FocusRange]
    var copyToWeekdays: (() -> Void)?

    var body: some View {
        NavigationStack {
            List {
                Section("Focus hours") {
                    ForEach($ranges) { $r in
                        HStack {
                            DatePicker("", selection: time($r.start), displayedComponents: .hourAndMinute).labelsHidden()
                            Text("–")
                            DatePicker("", selection: time($r.end), displayedComponents: .hourAndMinute).labelsHidden()
                        }
                    }
                    .onDelete { ranges.remove(atOffsets: $0) }
                    Button { let s = ranges.last.map { $0.end + 60 } ?? 540; ranges.append(FocusRange(start: s, end: min(s + 120, 1439))) } label: { Label("Add a stretch", systemImage: "plus") }
                }
                Section {
                    if let copy = copyToWeekdays { Button("Copy to weekdays") { copy(); dismiss() } }
                    Button("Clear day", role: .destructive) { ranges = [] }
                }
            }
            .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
    }

    private func time(_ m: Binding<Int>) -> Binding<Date> {
        Binding(get: { at(Date(), m.wrappedValue) }, set: { m.wrappedValue = minutesOf($0) / 30 * 30 })
    }
}

/// The week's shape, read-only: classes, weekly events and focus hours by weekday.
struct WeekList: View {
    @Environment(Store.self) private var store
    var body: some View {
        List {
            ForEach(weekOrder, id: \.self) { wd in
                let evs = store.events.filter { cal.component(.weekday, from: $0.start) == wd }.sorted { minutesOf($0.start) < minutesOf($1.start) }
                let f = store.focus[wd] ?? []
                if !evs.isEmpty || !f.isEmpty {
                    Section(dayNames[wd]!) {
                        ForEach(evs) { e in VStack(alignment: .leading) { Text("\(fmtTime(e.start)) \(e.title)"); Text("\(store.space(e.spaceId)?.name ?? "") · \(e.isClass ? "class" : "event")").font(.caption).foregroundStyle(.secondary) } }
                        ForEach(f) { r in Text("\(rangesText([r])) Focus hours").foregroundStyle(.green) }
                    }
                }
            }
        }
        .navigationTitle("Day by day")
    }
}
