// Events on the phone: tap one for its sheet (time, place, space, reminder; skip this date,
// delete), and add new ones (Search → Add event…, More → Add event, or an empty slot → Event).
// Writes go straight to the synced records, as the laptop's event editor does. A class's
// meetings are set up on the laptop: here a class meeting's time changes only that meeting, and
// a class can't be renamed or deleted.
import SwiftUI

extension Store {
    private func writeEvent(_ id: String, _ patch: RecordData, _ change: (inout CalEvent) -> Void) {
        records.write("events", id, patch)
        if let i = events.firstIndex(where: { $0.id == id }) { change(&events[i]) }
    }

    /// Skip one occurrence (by the date it first had, if it was moved).
    func skipEventDate(_ e: CalEvent) {
        guard let series = events.first(where: { $0.id == e.id }) else { return }
        let key = e.orig ?? ymd(e.start)
        let ex = Array(Set(series.exdates + [key])).sorted()
        writeEvent(e.id, ["exdates": .array(ex.map { .string($0) })]) { $0.exdates = ex }
        say("Skipped \(e.title) on \(fmtDay(e.start))")
    }

    func deleteEvent(_ id: String) {
        let title = events.first { $0.id == id }?.title ?? "event"
        records.write("events", id, ["deletedAt": .string(ISO8601DateFormatter().string(from: Date()))])
        events.removeAll { $0.id == id }
        say("Deleted \(title)")
    }

    /// Title, place and space, for the whole event.
    func updateEvent(_ id: String, title: String, location: String, spaceId: String) {
        let place = location.trimmingCharacters(in: .whitespaces)
        writeEvent(id, ["title": .string(title), "location": .of(place.isEmpty ? nil : place), "spaceId": .string(spaceId)]) {
            $0.title = title; $0.location = place.isEmpty ? nil : place; $0.spaceId = spaceId
        }
    }

    /// A new event. `rule`: nil (once), or an rrule ("FREQ=WEEKLY;BYDAY=MO").
    func addEvent(title: String, start: Date, end: Date, rule: String?, location: String, spaceId: String, courseId: String? = nil) {
        let id = UUID().uuidString.lowercased()
        let place = location.trimmingCharacters(in: .whitespaces)
        records.write("events", id, [
            "title": .string(title), "spaceId": .string(spaceId), "courseId": .of(courseId), "kind": .string(rule == nil ? "custom" : "recurring"),
            "start": .string(localDT(start)), "end": .string(localDT(end)), "rrule": .of(rule),
            "location": .of(place.isEmpty ? nil : place), "createdAt": .string(localDTs(Date())),
        ])
        events.append(CalEvent(id: id, title: title, start: start, end: end, isClass: false, spaceId: spaceId, routine: rule != nil, courseId: courseId, location: place.isEmpty ? nil : place, rrule: rule))
        say("Added \(title), \(fmtDay(start)) \(fmtTime(start))")
    }
}

/// How an event repeats, in words.
func repeatWords(_ rule: String?) -> String {
    guard let rule, let r = Rule(rule) else { return "Doesn't repeat" }
    let names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    switch r.freq {
    case "DAILY": return r.interval > 1 ? "Every \(r.interval) days" : "Every day"
    case "WEEKLY":
        if r.days.sorted() == [1, 2, 3, 4, 5] { return "Every weekday" }
        let d = r.days.sorted().map { names[$0] }.joined(separator: ", ")
        return (r.interval > 1 ? "Every \(r.interval) weeks" : "Every week") + (d.isEmpty ? "" : " on \(d)")
    default: return "Every month"
    }
}

private let remindOptions: [(String?, String)] = [(nil, "Default"), ("none", "None"), ("0", "At start"), ("5", "5 min before"), ("10", "10 min before"), ("15", "15 min before"), ("30", "30 min before"), ("60", "1 hour before")]

/// Tap an event: its occurrence's time, and the event's place, space and reminder.
struct EventDetail: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let occ: CalEvent
    @State private var title = ""
    @State private var place = ""
    @State private var spaceId = ""
    @State private var start = Date()
    @State private var end = Date()
    @State private var confirmDelete = false
    /// Set once the fields are filled in, so filling them in doesn't shift the end.
    @State private var ready = false

    var body: some View {
        let series = store.events.first { $0.id == occ.id } ?? occ
        NavigationStack {
            Form {
                Section {
                    if occ.isClass { Text(title).font(.headline) } else { TextField("Title", text: $title) }
                    Text("\(fmtDay(occ.start)) · \(repeatWords(series.rrule))").foregroundStyle(Theme.muted)
                }
                Section(footer: Text(series.rrule == nil ? "" : occ.isClass ? "A new time moves just this meeting; the class's schedule is set up on the laptop." : "A new time asks: just this one, or all of them.")) {
                    DatePicker("Starts", selection: $start, displayedComponents: .hourAndMinute)
                        .onChange(of: start) { old, new in if ready { end = end.addingTimeInterval(new.timeIntervalSince(old)) } }
                    DatePicker("Ends", selection: $end, in: start.addingTimeInterval(900)..., displayedComponents: .hourAndMinute)
                    if !occ.isClass { TextField("Place", text: $place) } else if let l = occ.location { LabeledContent("Place", value: l) }
                    if !occ.isClass {
                        Picker("Space", selection: $spaceId) { ForEach(store.spaces.filter { !$0.archived }) { s in Text(s.name).tag(s.id) } }
                    }
                    Picker("Remind me", selection: Binding(get: { series.remind }, set: { store.setEventRemind(occ.id, $0) })) {
                        ForEach(remindOptions, id: \.1) { v, name in Text(name).tag(v) }
                    }
                }
                Section {
                    if series.rrule != nil { Button("Skip this date") { store.skipEventDate(occ); dismiss() } }
                    if !occ.isClass { Button("Delete event", role: .destructive) { confirmDelete = true } }
                }
            }
            .navigationTitle(occ.title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save(series) }.disabled(title.trimmingCharacters(in: .whitespaces).isEmpty) }
            }
            .alert("Delete \(occ.title)?", isPresented: $confirmDelete) {
                Button("Delete", role: .destructive) { store.deleteEvent(occ.id); dismiss() }
                Button("Cancel", role: .cancel) {}
            } message: { Text(series.rrule == nil ? "It's removed from the calendar." : "Every time it meets is removed. To miss one day, skip this date instead.") }
        }
        .onAppear { title = occ.title; place = occ.location ?? ""; spaceId = occ.spaceId; start = occ.start; end = occ.end; DispatchQueue.main.async { ready = true } }
    }

    private func save(_ series: CalEvent) {
        if !occ.isClass && (title != series.title || place != (series.location ?? "") || spaceId != series.spaceId) {
            store.updateEvent(occ.id, title: title, location: place, spaceId: spaceId)
        }
        dismiss()
        // A new time: as dropping it there (a repeating one asks; a class moves just this meeting).
        if minutesOf(start) != minutesOf(occ.start) || minutesOf(end) != minutesOf(occ.end) {
            store.dropEvent(occ, start: start, end: end)
        }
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
    @State private var repeats = "never"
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
                    DatePicker("Starts", selection: $start, displayedComponents: .hourAndMinute)
                        .onChange(of: start) { old, new in if ready { end = end.addingTimeInterval(new.timeIntervalSince(old)) } }
                    DatePicker("Ends", selection: $end, in: start.addingTimeInterval(900)..., displayedComponents: .hourAndMinute)
                    Picker("Repeats", selection: $repeats) {
                        Text("Doesn't repeat").tag("never")
                        Text("Every day").tag("daily")
                        Text("Every weekday").tag("weekdays")
                        Text("Every week on \(fmtWeekday(day))").tag("weekly")
                    }
                }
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
            day = startOfDay(s); start = s; end = s.addingTimeInterval(3600)
            spaceId = store.filter ?? store.spaces.first { !$0.archived }?.id ?? ""
            typing = true
            DispatchQueue.main.async { ready = true }
        }
    }

    private func add() {
        let s = at(day, minutesOf(start)), e = at(day, max(minutesOf(end), minutesOf(start) + 5))
        let code = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][cal.component(.weekday, from: day) - 1]
        let rule: String? = ["daily": "FREQ=DAILY", "weekdays": "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "weekly": "FREQ=WEEKLY;BYDAY=\(code)"][repeats]
        store.addEvent(title: title.trimmingCharacters(in: .whitespaces), start: s, end: e, rule: rule, location: place, spaceId: spaceId)
        dismiss()
    }
}
