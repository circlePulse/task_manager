// What a hold brings up on the calendar: a class or an event's menu, and the menu of anything in
// the strip above the hours (a multi-day bar, a task without a time, something due), with the
// small sheets their lines open. The same lines as the laptop's right-click menus
// (src/ui/EventMenu.tsx, src/ui/StripTools.tsx).
import SwiftUI

/// "Mon 28".
private func shortDay(_ d: Date) -> String { "\(fmtWeekday(d)) \(cal.component(.day, from: d))" }

// MARK: - What an event's lines do, each with Undo

extension Store {
    private func undoable(_ text: String, sub: String? = nil, _ undo: @escaping () -> Void) {
        show(Toast(text: text, sub: sub, action: "Undo", seconds: 5, bar: true), run: undo)
    }

    /// A one-off event, the day after, at the same time.
    func eventToNextDay(_ e: CalEvent) {
        let next = addDays(startOfDay(e.start), 1), s = at(next, minutesOf(e.start)), en = at(next, minutesOf(e.end))
        moveEventSeries(e.id, orig: ymd(e.start), start: s, end: en)
        undoable("Moved \(e.title) to \(daysBetween(startOfDay(Date()), next) == 1 ? "tomorrow" : fmtDay(next))", sub: "Same time, \(fmtRange(s, en))") { [weak self] in
            self?.moveEventSeries(e.id, orig: ymd(s), start: e.start, end: e.end)
        }
    }

    /// Another one right after it, as long as it is (as for a block).
    func duplicateEvent(_ e: CalEvent) {
        let s = minutesOf(e.end), en = min(s + s - minutesOf(e.start), 1439)
        guard en - s >= 15 else { say("No room after it that day"); return }
        let id = addEvent(title: e.title, start: at(e.start, s), end: at(e.start, en), rule: nil, location: e.location ?? "", spaceId: e.spaceId, courseId: e.courseId)
        if let r = e.remind { setEventRemind(id, r) }
        undoable("Added \(e.title)", sub: "\(fmtWeekday(e.start)) \(fmtRange(at(e.start, s), at(e.start, en)))") { [weak self] in _ = self?.removeEvent(id) }
    }

    /// Just this one, at another time that day (15 minutes at least).
    func changeEventTime(_ e: CalEvent, start: Date, end: Date) {
        guard let series = events.first(where: { $0.id == e.id }) else { return }
        let s = minutesOf(start), day = startOfDay(e.start)
        let a = at(day, s), b = at(day, min(max(minutesOf(end), s + 15), 1439)), was = series.moved
        guard a != e.start || b != e.end else { return }
        moveEventOccurrence(e.id, orig: e.orig ?? ymd(e.start), start: a, end: b)
        undoable("\(e.title) moved", sub: "Just \(shortDay(day)): \(fmtRange(a, b))") { [weak self] in self?.setMoved(e.id, was) }
    }

    /// Something to tick off rather than attend: a routine becomes a repeating task with that usual
    /// time; a one-off event, a task with a block (the laptop's src/data/convert.ts).
    @discardableResult func eventToTask(_ e: CalEvent) -> String? {
        guard let series = events.first(where: { $0.id == e.id }) else { return nil }
        let today = startOfDay(Date()), len = max(5, minutesOf(series.end) - minutesOf(series.start))
        var p = Parsed()
        p.title = series.title; p.spaceId = series.spaceId; p.courseId = series.courseId; p.estimate = len
        if let rule = series.rrule {
            // A task ends by being finished, not on a date.
            let r = rule.split(separator: ";").filter { !$0.hasPrefix("UNTIL=") && !$0.hasPrefix("COUNT=") }.joined(separator: ";")
            p.recurrence = r; p.usualAt = minutesOf(series.start)
            p.doDate = firstOccurrence(r, nil, from: max(startOfDay(series.start), today))
        } else {
            p.doDate = startOfDay(series.start); p.blockStart = series.start
        }
        let id = add(p)
        let skip = Set(series.exdates.compactMap(parseYMD).map(startOfDay).filter { $0 >= today })
        if series.rrule != nil, !skip.isEmpty {
            update(id) { $0.skipDays = skip }
            blocks.removeAll { $0.taskId == id && skip.contains(startOfDay($0.start)) }
        }
        let back = removeEvent(e.id)
        undoable("\(e.title) is a task now", sub: series.rrule == nil ? nil : "At the same time on the same days") { [weak self] in
            self?.blocks.removeAll { $0.taskId == id }
            self?.tasks.removeAll { $0.id == id }
            back()
        }
        return id
    }

    /// "Add a task…" on a class: the line is read as in quick add, and the task is the class's.
    func addTask(_ line: String, for c: Course) {
        let text = line.trimmingCharacters(in: .whitespaces)
        guard !text.isEmpty else { return }
        var p = parseQuickAdd(text, store: self)
        if p.title.isEmpty { p.title = text }
        p.event = false; p.spaceId = c.spaceId; p.courseId = c.id
        let id = add(p)
        undoable("Added \(p.title)", sub: c.name) { [weak self] in
            self?.blocks.removeAll { $0.taskId == id }
            self?.tasks.removeAll { $0.id == id }
        }
    }

    /// An event's own reminder, every time it's on.
    func changeEventRemind(_ e: CalEvent, _ v: String?) {
        let was = events.first { $0.id == e.id }?.remind
        guard v != was else { return }
        setEventRemind(e.id, v)
        undoable("\(e.title): reminder changed", sub: remindOptions.first { $0.0 == v }?.1) { [weak self] in self?.setEventRemind(e.id, was) }
    }

    func changeDue(_ id: String, to day: Date) {
        guard let t = task(id), let was = t.due else { return }
        update(id) { $0.due = at(day, minutesOf(was)) }
        undoable("\(t.title) is due \(fmtDay(day))") { [weak self] in self?.update(id) { $0.due = was } }
    }
}

// MARK: - The menus

/// Hold a class or an event. The store is passed in, as for TaskMenuItems. `e` is the one held.
struct EventMenuItems: View {
    let store: Store
    let e: CalEvent
    var body: some View {
        let course = store.course(e.courseId)
        let mine = course != nil && store.timerPhase != .idle && store.timerTask == nil && store.timerCourse == course?.id
        if let course {
            if mine && store.timerPhase == .running {
                Button { store.pause() } label: { Label("Pause timer", systemImage: "pause.fill") }
            } else if mine {
                Button { store.resume() } label: { Label("Resume timer", systemImage: "play.fill") }
            } else {
                Button { store.start(courseId: course.id, mode: "stopwatch") } label: { Label("Start timer", systemImage: "play.fill") }
                Button { store.start(courseId: course.id, mode: "pomodoro") } label: { Label("Start a pomodoro", systemImage: "timer") }
            }
            Divider()
        }
        if e.rrule != nil {
            Button { store.skipEventDate(e) } label: { Label("Skip \(shortDay(e.start))", systemImage: "forward.end") }
            Button { store.eventTime = e } label: { Label("Change this time…", systemImage: "clock") }
        } else {
            Button { store.eventToNextDay(e) } label: { Label("Move to \(sameDay(e.start, Date()) ? "tomorrow" : shortDay(addDays(e.start, 1)))", systemImage: "arrow.right") }
            Button { store.duplicateEvent(e) } label: { Label("Duplicate", systemImage: "plus.square.on.square") }
        }
        Divider()
        if let course { Button { store.addForCourse = course } label: { Label("Add a task…", systemImage: "plus") } }
        Menu {
            ForEach(remindOptions, id: \.1) { v, name in
                Button { store.changeEventRemind(e, v) } label: { if e.remind == v { Label(name, systemImage: "checkmark") } else { Text(name) } }
            }
        } label: {
            Text("Reminder"); Text(RemindMenu.label(e.remind, isTask: false)); Image(systemName: "bell")
        }
        // A class's schedule and name stay on the laptop.
        if !e.isClass {
            if course == nil { Button { store.eventToTask(e) } label: { Label("Make it a task", systemImage: "checkmark.square") } }
            Button { store.openEvent = e } label: { Label("Edit event…", systemImage: "pencil") }
            Divider()
            if e.rrule != nil {
                Button(role: .destructive) { store.deletingEvent = e } label: { Label("Delete all…", systemImage: "trash") }
            } else {
                Button(role: .destructive) { store.deleteEvent(e.id) } label: { Label("Delete", systemImage: "trash") }
            }
        }
    }
}

/// The timer's lines on a task: start one, or pause or resume it when it's this task's.
struct TaskTimerItems: View {
    let store: Store
    let task: PTask
    var body: some View {
        let mine = store.timerTask == task.id && store.timerPhase != .idle
        if mine && store.timerPhase == .running {
            Button { store.pause() } label: { Label("Pause timer", systemImage: "pause.fill") }
        } else if mine {
            Button { store.resume() } label: { Label("Resume timer", systemImage: "play.fill") }
        } else {
            Button { store.start(taskId: task.id, mode: "stopwatch") } label: { Label("Start timer", systemImage: "play.fill") }
            Button { store.start(taskId: task.id, mode: "pomodoro") } label: { Label("Start a pomodoro", systemImage: "timer") }
        }
    }
}

/// What was held in the strip: a multi-day bar, a task without a time, or something due that day.
enum StripKind { case span, todo, due }

/// Hold anything in the strip on `day`.
struct StripMenuItems: View {
    let store: Store
    let task: PTask
    let day: Date
    let kind: StripKind

    var body: some View {
        let t = task, today = startOfDay(Date()), multi = t.isMultiDay
        TaskTimerItems(store: store, task: t)
        tick(today)
        if multi, kind == .span, !finishes { Button { store.finish(t.id) } label: { Label("Finish task", systemImage: "checkmark.seal") } }
        Divider()
        // Something due is blocked today, not on the day it's due.
        let on = kind == .due || day < today ? today : startOfDay(day)
        if let x = store.slot(t, on: on) {
            Button { store.blockNextFree(t.id, on: on) } label: {
                Text("Block time \(on == today ? "today" : shortDay(on))"); Text(fmtRange(at(on, x.s), at(on, x.e))); Image(systemName: "calendar.badge.plus")
            }
        }
        let open = store.daysWithRoom(t)
        if open.count > 1 {
            Button { store.blockDays(t.id, open) } label: {
                Text("Block each day"); Text("\(open.count) days, \(fmtMinutes(store.blockLength(t, on: open[0]))) each"); Image(systemName: "calendar")
            }
        }
        // A part follows its parent's days: no day of its own to move.
        if !t.isPart {
            Divider()
            if kind == .due, !multi, !t.isRepeating, !(t.doDate.map { sameDay($0, today) } ?? false) {
                Button { store.moveTo(t.id, today) } label: { Label("Do today", systemImage: "calendar") }
            }
            if !(kind == .due && t.doDate == nil), multi || !(t.doDate.map { sameDay($0, addDays(today, 1)) } ?? false) {
                Button { store.tomorrow(t.id) } label: { Label(multi ? "Push back a day" : "Move to tomorrow", systemImage: "arrow.right") }
            }
            if multi, let a = t.doDate, let b = t.doEnd {
                Button { store.openAtSchedule = true; store.openTask = t.id } label: {
                    Text("Change its days…"); Text("\(fmtWeekday(a))–\(fmtWeekday(b))"); Image(systemName: "calendar.badge.clock")
                }
            } else {
                Button { store.dayPick = DayPick(id: t.id) } label: { Label(kind == .due ? "Pick a day to do it…" : "Pick a day…", systemImage: "calendar.badge.clock") }
            }
        }
        if kind == .due, let d = t.due {
            Button { store.dayPick = DayPick(id: t.id, due: true) } label: { Text("Change due date…"); Text(shortDay(d)); Image(systemName: "flag") }
        }
        if !t.isPart {
            if t.isRepeating {
                Button {
                    if let r = store.skipOccurrence(t.id) { store.say("Skipped \(fmtDay(r.skipped))" + (r.next.map { ". Next: \(fmtDay($0))" } ?? "")) }
                } label: { Label("Skip this one", systemImage: "forward.end") }
            } else if kind == .todo, !multi, t.doDate != nil {
                Button { store.update(t.id) { $0.doDate = nil; $0.doEnd = nil }; store.say("Back to Inbox") } label: { Label("Remove its day", systemImage: "tray") }
            }
        }
        Divider()
        Button { store.openTask = t.id } label: { Label("Open task", systemImage: "arrow.up.right") }
        Button(role: .destructive) { store.delete(t.id) } label: { Label("Delete task", systemImage: "trash") }
    }

    /// Its last day, not ticked yet: ticking that finishes the task.
    private var finishes: Bool { kind == .span && !store.isDone(task, on: day) && (task.doEnd.map { sameDay($0, day) } ?? false) && startOfDay(day) <= startOfDay(Date()) }

    /// Ticking from here: a bar's day is done, or on its last day the task; nothing on a day still to come.
    @ViewBuilder private func tick(_ today: Date) -> some View {
        let t = task, when = sameDay(day, today) ? "today" : fmtWeekday(day)
        if kind == .span {
            if finishes {
                Button { store.finish(t.id) } label: { Label("Finish task", systemImage: "checkmark.seal") }
            } else if startOfDay(day) <= today {
                let done = store.isDone(t, on: day)
                Button { store.toggle(t.id, on: day, forDay: true) } label: {
                    Label(done ? (sameDay(day, today) ? "Not done today" : "Not done on \(when)") : "Done for \(when)", systemImage: done ? "arrow.uturn.backward" : "checkmark")
                }
            }
        } else {
            Button { store.toggle(t.id, on: day) } label: { Label(t.isCyclic(parent: store.task(t.parentId)) ? "Done for \(when)" : "Done", systemImage: "checkmark") }
        }
    }
}

// MARK: - What the menus' lines with "…" open

struct CalMenuSheets: ViewModifier {
    let store: Store
    @State private var line = ""
    func body(content: Content) -> some View {
        content
            .sheet(item: Binding(get: { store.eventTime }, set: { store.eventTime = $0 })) { e in
                ChangeTimeSheet(e: e).environment(store).tint(Theme.accent).presentationDetents([.height(260)])
            }
            .sheet(item: Binding(get: { store.dayPick }, set: { store.dayPick = $0 })) { p in
                DayPickSheet(pick: p).environment(store).tint(Theme.accent).presentationDetents([.height(500), .large])
            }
            .alert("Add a task for \(store.addForCourse?.name ?? "")", isPresented: Binding(get: { store.addForCourse != nil }, set: { if !$0 { store.addForCourse = nil } }), presenting: store.addForCourse) { c in
                TextField("Read ch 3 due wed", text: $line)
                Button("Add") { store.addTask(line, for: c); line = "" }
                Button("Cancel", role: .cancel) { line = "" }
            }
            .alert("Delete every \(store.deletingEvent?.title ?? "")?", isPresented: Binding(get: { store.deletingEvent != nil }, set: { if !$0 { store.deletingEvent = nil } }), presenting: store.deletingEvent) { e in
                Button("Delete all", role: .destructive) { store.deleteEvent(e.id) }
                Button("Cancel", role: .cancel) {}
            } message: { _ in Text("Every date it repeats on is removed. To remove just one, skip that day instead.") }
    }
}

/// "Change this time…": just the one held, at another time that day.
private struct ChangeTimeSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let e: CalEvent
    @State private var start: Date
    @State private var end: Date
    init(e: CalEvent) { self.e = e; _start = State(initialValue: e.start); _end = State(initialValue: e.end) }
    var body: some View {
        NavigationStack {
            Form {
                Section(footer: Text("Just \(shortDay(e.start)). The others keep their time.")) {
                    DatePicker("Starts", selection: $start, displayedComponents: .hourAndMinute)
                        .onChange(of: start) { old, new in end = end.addingTimeInterval(new.timeIntervalSince(old)) }
                    DatePicker("Ends", selection: $end, displayedComponents: .hourAndMinute)
                }
            }
            .navigationTitle(e.title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { dismiss(); store.changeEventTime(e, start: start, end: end) } }
            }
        }
    }
}

/// "Pick a day…" and "Change due date…" (its time stays).
struct DayPickSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let pick: DayPick
    /// What Move does, when it isn't the plain move (Rolled.swift).
    var move: ((Date) -> Void)?
    @State private var day = Date()
    var body: some View {
        let t = store.task(pick.id)
        NavigationStack {
            Group {
                if pick.due { DatePicker("Due", selection: $day, displayedComponents: .date) } else { DatePicker("Day", selection: $day, in: startOfDay(Date())..., displayedComponents: .date) }
            }
            .datePickerStyle(.graphical).labelsHidden().padding(.horizontal, 16)
            .frame(maxHeight: .infinity, alignment: .top)
            .navigationTitle(pick.due ? "Due date" : t?.title ?? "Pick a day").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(pick.due ? "Save" : "Move") {
                        dismiss()
                        if pick.due { store.changeDue(pick.id, to: startOfDay(day)) } else if let move { move(startOfDay(day)) } else { store.moveTo(pick.id, startOfDay(day)) }
                    }
                }
            }
        }
        .onAppear {
            let today = startOfDay(Date())
            // A repeating task moves its next day (its do day is only where the series starts).
            let planned = t.flatMap { $0.isRepeating ? Occur.nextOpenDay($0, from: today, today: today) : $0.doDate }
            day = (pick.due ? t?.due : planned.map { max($0, today) }) ?? Date()
        }
    }
}

#if DEBUG
/// Checks what the menus do on sample data (launch with -shotSample YES -checkMenuActions YES).
@MainActor func checkMenuActions(_ s: Store) {
    var failed = 0
    func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("MENU ACTION FAILED: \(what)") } }
    let today = startOfDay(Date()), d1 = addDays(today, 1), d2 = addDays(today, 2), d3 = addDays(today, 3), d4 = addDays(today, 4)
    let minutes = { (b: Block) in Int(b.end.timeIntervalSince(b.start) / 60) }
    s.filter = nil; s.blocks = []; s.events = []; s.entries = []
    // A multi-day task, tomorrow to four days on, 8 hours: 2 hours a day.
    s.tasks = [PTask(id: "p", title: "Paper", doDate: d1, doEnd: d4, estimate: 480)]
    s.placeTask("p", at: at(d2, 600))
    expect(s.blocks.count == 1 && minutes(s.blocks[0]) == 120, "a multi-day task dropped on a day: that day's share")
    expect(s.task("p")!.doDate == d1 && s.task("p")!.doEnd == d4, "its days don't change")
    expect(s.toast?.more == "Block those too" && s.toast?.action == "Undo", "the message offers the other days, and Undo")
    s.runToast()
    expect(s.blocks.isEmpty, "Undo removes the block")
    s.placeTask("p", at: at(d2, 600))
    s.events = [CalEvent(id: "busy", title: "Busy", start: at(d3, 600), end: at(d3, 660), isClass: false, spaceId: "me")]
    s.runToastMore()
    let mine = s.blocks(of: "p")
    expect(mine.map { startOfDay($0.start) } == [d1, d2, d3, d4] && mine.allSatisfy { minutes($0) == 120 }, "Block those too: every day, its share")
    expect(mine.map { minutesOf($0.start) } == [600, 600, 660, 600], "at the same time, or the free time nearest it")
    expect(s.toast?.text == "Blocked Paper on 3 days" && s.toast?.more == nil, "and says so")
    s.runToast()
    expect(s.blocks.count == 1, "Undo takes back just those")
    // A day with no room isn't offered.
    s.blocks = []; s.events = [CalEvent(id: "full", title: "Trip", start: at(d3, 0), end: at(d3, 1439), isClass: false, spaceId: "me")]
    expect(s.spanOpenDays(s.task("p")!) == [d1, d2, d3, d4] && s.daysWithRoom(s.task("p")!) == [d1, d2, d4], "a full day isn't counted")
    s.placeTask("p", at: at(d2, 600)); s.runToastMore()
    expect(s.toast?.text == "Blocked Paper on 2 days" && s.toast?.sub?.contains("No room") == false, "nor promised")
    s.events = []
    expect(s.meta(s.task("p")!, on: d2).contains("Day 2 of 4"), "a held bar's details are its own day's")
    // The last open day: one offer by name; then none.
    s.blocks = []; s.tasks = [PTask(id: "p", title: "Paper", doDate: d1, doEnd: d2, estimate: 120)]
    s.placeTask("p", at: at(d1, 600))
    expect(s.toast?.more == "Block \(fmtWeekday(d2)) too", "one other day is named")
    s.runToastMore(); s.placeTask("p", at: at(d1, 900))
    expect(s.toast?.more == nil && s.blocks.count == 3 && minutes(s.blocks[2]) == 15, "nothing left to share: no offer, a quarter hour")
    // Block time: clear of what's there; something due gets that day.
    s.blocks = []; s.events = []
    var quiz = PTask(id: "q", title: "Quiz", estimate: 60); quiz.due = at(d3, 900); s.tasks = [quiz]
    s.blockNextFree("q", on: d1)
    expect(s.blocks.count == 1 && s.task("q")!.doDate == d1, "Block time gives a task with no day that day")
    s.runToast()
    expect(s.blocks.isEmpty && s.task("q")!.doDate == nil, "Undo: no block, no day")
    s.changeDue("q", to: d4)
    expect(s.task("q")!.due == at(d4, 900), "a new due date keeps its time")
    s.runToast(); expect(s.task("q")!.due == at(d3, 900), "Undo: due when it was")
    // Events.
    let code = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][cal.component(.weekday, from: d1) - 1]
    s.tasks = []
    s.events = [CalEvent(id: "w", title: "Halaqah", start: at(d1, 1140), end: at(d1, 1200), isClass: false, spaceId: "me", routine: true, rrule: "FREQ=WEEKLY;BYDAY=\(code)"),
                CalEvent(id: "o", title: "Dentist", start: at(d1, 600), end: at(d1, 645), isClass: false, spaceId: "me")]
    let w = s.events(on: d1).first { $0.id == "w" }!, o = s.events(on: d1).first { $0.id == "o" }!, wk = addDays(d1, 7)
    s.skipEventDate(w)
    expect(!s.events(on: d1).contains { $0.id == "w" } && s.events(on: wk).contains { $0.id == "w" }, "skipping one leaves the rest")
    s.runToast(); expect(s.events(on: d1).contains { $0.id == "w" }, "Undo: it's back")
    s.changeEventTime(w, start: at(d1, 1080), end: at(d1, 1085))
    let moved = s.events(on: d1).first { $0.id == "w" }
    expect(moved.map { minutesOf($0.start) == 1080 && minutesOf($0.end) == 1095 } == true && s.events(on: wk).first { $0.id == "w" }.map { minutesOf($0.start) } == 1140, "just this one's time, a quarter hour at least")
    s.runToast(); expect(s.events(on: d1).first { $0.id == "w" }.map { minutesOf($0.start) } == 1140, "Undo: its old time")
    s.eventToNextDay(o)
    expect(s.events(on: d2).contains { $0.id == "o" && minutesOf($0.start) == 600 && minutesOf($0.end) == 645 } && !s.events(on: d1).contains { $0.id == "o" }, "a one-off moves a day on, same time")
    s.runToast(); expect(s.events(on: d1).contains { $0.id == "o" }, "Undo: back on its day")
    s.duplicateEvent(o)
    expect(s.events(on: d1).filter { $0.title == "Dentist" }.map { minutesOf($0.start) }.sorted() == [600, 645], "a copy right after it")
    s.runToast(); expect(s.events.count == 2, "Undo: no copy")
    s.eventToTask(o)
    expect(s.events.count == 1 && s.tasks.count == 1 && s.tasks[0].doDate == d1 && s.blocks.first?.start == at(d1, 600), "a one-off becomes a task with a block at its time")
    s.runToast(); expect(s.events.count == 2 && s.tasks.isEmpty && s.blocks.isEmpty, "Undo: the event again")
    s.skipEventDate(w); s.eventToTask(w)
    expect(s.tasks.first?.isRepeating == true && s.tasks.first?.usualAt == "19:00" && !s.blocks.contains { sameDay($0.start, d1) } && s.blocks.contains { sameDay($0.start, wk) }, "a routine becomes a repeating task with its usual time, skipped days still skipped")
    s.runToast(); expect(s.events.count == 2 && s.tasks.isEmpty && s.blocks.isEmpty, "Undo: the routine again")
    s.deleteEvent("w"); expect(s.events.count == 1, "deleted")
    s.runToast(); expect(s.events.count == 2, "Undo: there again")
    s.addTask("Read ch 3 due tomorrow", for: Course(id: "ics", name: "ICS 33", alias: "ics33", spaceId: "uci"))
    expect(s.tasks.first.map { $0.title == "Read ch 3" && $0.courseId == "ics" && $0.spaceId == "uci" && $0.due.map { sameDay($0, d1) } == true } == true, "a task added for a class is the class's")
    s.runToast(); expect(s.tasks.isEmpty, "Undo: not added")
    print(failed == 0 ? "MENU ACTIONS: all passed" : "MENU ACTIONS: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
