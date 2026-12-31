#if DEBUG
// Checks and sample data for search, usual times, rolled-over tasks and links between tasks.
import SwiftUI

private func noteLinking(_ id: String, _ title: String) -> JSON {
    .object(["type": .string("doc"), "content": .array([.object(["type": .string("paragraph"), "content": .array([
        .object(["type": .string("text"), "text": .string("See ")]),
        .object(["type": .string("taskRef"), "attrs": .object(["id": .string(id), "title": .string(title)])]),
    ])])])])
}

/// The sample data plus what these screens need (launch with -shotSample YES -shotGaps YES).
@MainActor func gapsSample(_ s: Store) {
    let today = startOfDay(Date())
    s.spaces.append(Space(id: "old", name: "Old job", color: Theme.gray, tag: "old", hex: 0xA3ACA8, order: 9, archived: true))
    s.courses.append(Course(id: "oldc", name: "Chem 1A", alias: "chem1", spaceId: "uci", archived: true))
    var parcel = PTask(id: "g1", title: "Pick up parcel", spaceId: "me", doDate: addDays(today, -1), order: -3)
    parcel.doc = noteLinking("t4", "Read ch. 3"); parcel.notes = docToText(parcel.doc)
    var books = PTask(id: "g4", title: "Read ch. 2", spaceId: "uci", courseId: "wr", done: true); books.completedAt = at(addDays(today, -3), 900); books.doc = noteLinking("t4", "Read ch. 3")
    s.tasks += [
        parcel,
        PTask(id: "g2", title: "Return library books", spaceId: "uci", doDate: addDays(today, -4), order: -2),
        PTask(id: "g3", title: "Reply about the internship", spaceId: "me", doDate: addDays(today, -6), estimate: 30, order: -1),
        books,
    ]
    if let i = s.events.firstIndex(where: { $0.id == "e1" }) { s.events[i].rrule = "FREQ=DAILY" }
    s.events += [
        CalEvent(id: "g5", title: "Dentist", start: at(addDays(today, 2), 690), end: at(addDays(today, 2), 735), isClass: false, spaceId: "me"),
        CalEvent(id: "g6", title: "Dentist check-up", start: at(addDays(today, 60), 600), end: at(addDays(today, 60), 645), isClass: false, spaceId: "me"),
    ]
}

/// Checks what they do (launch with -shotSample YES -checkGaps YES).
@MainActor func checkGaps(_ s: Store) {
    var failed = 0
    func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("GAP FAILED: \(what)") } }
    let today = startOfDay(Date()), now = Date()
    gapsSample(s)

    // Search: finished tasks, classes and events; the title before the notes; accents and dots.
    var f = s.find("read ch 2")
    expect(f.open.isEmpty && f.finished.map(\.id) == ["g4"], "a finished task is found, apart")
    expect(s.find("read ch").open.first?.id == "t4", "found without its dot")
    expect(s.find("see read").open.map(\.id).contains("g1"), "found by its notes") // its notes link to it
    expect(s.find("tahara").classes.map(\.id) == ["fiqh"], "a class without its accents")
    expect(s.find("chem").classes.isEmpty, "not an archived class")
    f = s.find("dentist")
    expect(f.events.map(\.id) == ["g5", "g6"], "events, the nearest first")
    expect(s.find("lecture").events.isEmpty, "a class's meetings aren't events")
    expect(s.find("  ").open.isEmpty, "nothing for blanks")
    s.showEvent(f.events[1]); expect(sameDay(s.day, addDays(today, 60)) && s.openEvent?.id == "g6", "an event opens on its day")
    s.showClass(s.course("fiqh")!); expect(sameDay(s.day, addDays(today, 1)) && s.openEvent?.id == "e3", "a class opens its next meeting")
    s.openEvent = nil; s.showClass(s.course("rel")!); expect(s.openEvent == nil && s.toast?.text.contains("no meetings") == true, "a class with none says so")
    let past = CalEvent(id: "p", title: "Trip", start: at(addDays(today, -200), 600), end: at(addDays(today, -200), 660), isClass: false, spaceId: "me")
    expect(s.nearestOccurrence(of: past).map { sameDay($0.start, past.start) } == true, "a past one-off: its own day")
    var weekly = past; weekly.rrule = "FREQ=WEEKLY"
    expect(s.nearestOccurrence(of: weekly).map { $0.end > now && daysBetween(today, $0.start) <= 7 } == true, "a weekly one: its next date")
    weekly.rrule = "FREQ=WEEKLY;UNTIL=" + ymd(addDays(today, -100)).replacingOccurrences(of: "-", with: "")
    expect(s.nearestOccurrence(of: weekly).map { let n = daysBetween($0.start, today); return n >= 100 && n <= 107 } == true, "one that ended: its last date")

    // Archived ones aren't offered.
    expect(!s.activeSpaces.contains { $0.id == "old" } && !s.activeCourses.contains { $0.id == "oldc" }, "archived ones left out")

    // Links.
    expect(Set(s.references(to: "t4").map(\.id)) == ["g1", "g4"], "referenced by: open and finished")
    expect(s.references(to: "t7").isEmpty, "none")
    s.update("g1") { $0.doc = nil }; expect(s.references(to: "t4").map(\.id) == ["g4"], "a link taken out")

    // Rolled over.
    var g = s.groups()
    expect(g.stale.map(\.id).sorted() == ["g2", "g3"] && g.rolledFrom["g1"] == addDays(today, -1), "three days or more is stale")
    expect(rolledWords(addDays(today, -1)).text == "from \(fmtWeekday(addDays(today, -1)))" && rolledWords(addDays(today, -4)).text.hasSuffix("4 days"), "its words")
    let was = s.tasks
    s.rolledToTomorrow(["g2", "g3"])
    expect(s.groups().stale.isEmpty && s.task("g2")!.doDate == addDays(today, 1), "all to tomorrow")
    s.runToast(); expect(s.tasks == was, "Undo: where they were")
    s.rolledToInbox("g2"); expect(s.task("g2")!.doDate == nil, "back to the Inbox")
    s.runToast(); expect(s.tasks == was, "Undo: planned again")
    s.rolledTo("g3", addDays(today, 5)); expect(s.task("g3")!.doDate == addDays(today, 5), "a picked day"); s.runToast()
    s.update("g3") { $0.doDate = addDays(today, -8); $0.doEnd = addDays(today, -5) }
    g = s.groups(); expect(g.stale.contains { $0.id == "g3" }, "a multi-day task past its last day")
    s.rolledToTomorrow(["g3"]); expect(s.task("g3")!.doDate == addDays(today, -8) && s.task("g3")!.doEnd == addDays(today, 1), "gets one more day")

    // Usual time, on the real records (this simulator's, with nothing in them), as sync sees them.
    let u = "u-" + UUID().uuidString.lowercased(), v = "v-" + u // new ones each run: the records are kept
    s.sampleMode = false; s.shadow = [:]
    s.tasks = [PTask(id: u, title: "Anki", spaceId: "iok", doDate: today, recurrence: "FREQ=DAILY", estimate: 30, createdAt: localDT(now)), PTask(id: v, title: "Walk", doDate: today, createdAt: localDT(now))]
    s.blocks = []; s.events = []; s.reconcile()
    let mine = { s.blocks(of: u) }
    let rec = { (d: Int) in s.records.get("blocks", "usual-\(u)-\(ymd(addDays(today, d)))") }
    s.changeUsual(u, at: 16 * 60 + 30)
    expect(mine().count == 21 && mine().allSatisfy { minutesOf($0.start) == 990 && minutesOf($0.end) == 1020 }, "three weeks of blocks")
    expect(s.task(u)!.usualAt == "16:30" && rec(0)?.clock["start"] == Stamp.oldest, "written with the oldest stamp")
    s.reconcile(); expect(rec(0)?.clock["start"] == Stamp.oldest, "and not again as an edit")
    // One moved by hand and one deleted stay so when the time changes.
    if let i = s.blocks.firstIndex(where: { sameDay($0.start, addDays(today, 1)) }) { s.blocks[i].start = at(addDays(today, 1), 600); s.blocks[i].end = at(addDays(today, 1), 630) }
    s.blocks.removeAll { sameDay($0.start, addDays(today, 2)) }
    s.reconcile(); s.topUpUsual(); expect(mine().count == 20, "a deleted one isn't remade")
    s.changeUsual(u, at: 7 * 60, length: 45); s.reconcile()
    expect(mine().filter { minutesOf($0.start) == 420 && minutesOf($0.end) == 465 }.count == 19 && mine().contains { minutesOf($0.start) == 600 }, "the rest follow a new time and length")
    s.runToast(); s.reconcile()
    expect(mine().filter { minutesOf($0.start) == 990 }.count == 19 && s.task(u)!.estimate == 30, "Undo: the old time and length")
    s.changeUsual(u, at: nil); s.reconcile()
    expect(mine().count == 1 && s.task(u)!.usualAt == nil && rec(3)?.deleted == true, "None: only the moved one stays")
    s.runToast(); s.reconcile(); s.load()
    expect(mine().count == 20 && s.task(u)!.usualAt == "16:30", "Undo, and still there after a sync")
    s.changeUsual(u, at: nil); s.reconcile(); s.changeUsual(u, at: 8 * 60); s.reconcile(); s.load()
    expect(mine().count == 21, "set again: cleared days get theirs back")
    if let r = s.skipOccurrence(u) { s.reconcile(); expect(!mine().contains { sameDay($0.start, r.skipped) }, "a skipped day's block goes") }
    s.update(u) { $0.recurrence = "FREQ=WEEKLY;BYDAY=MO" }; s.topUpUsual(); s.reconcile(); s.load()
    expect(mine().filter { minutesOf($0.start) == 480 }.allSatisfy { cal.component(.weekday, from: $0.start) == 2 } && mine().count >= 2, "a new rule: only its days")

    // A deleted task that Undo brings back is still there after a sync.
    let keep = s.tasks
    s.tasks.removeAll { $0.id == v }; s.reconcile(); expect(s.records.get("tasks", v)?.deleted == true, "deleted")
    s.tasks = keep; s.reconcile(); s.load(); expect(s.task(v)?.title == "Walk", "a deleted task brought back stays")

    // Focus hours keep their space and note through a sync; plain ones are stored as they always were.
    s.focus[2] = [FocusRange(start: 480, end: 600, spaceId: "uci", note: "Review reading"), FocusRange(start: 600, end: 720)]
    s.reconcile()
    let stored = s.records.get("focus", "singleton")?.data["ranges"]?["1"]?.array ?? []
    expect(stored.count == 2 && stored[0]["note"]?.string == "Review reading" && stored[0]["spaceId"]?.string == "uci", "a note is stored")
    expect(stored.last?.object?.keys.sorted() == ["end", "start"], "nothing extra on plain hours")
    s.load(); let monday = (0..<7).map { addDays(today, $0) }.first { cal.component(.weekday, from: $0) == 2 }!
    expect(s.focus(on: monday).map(\.note) == ["Review reading", nil] && s.focus(on: monday)[0].spaceId == "uci", "and read back")
    expect(s.focusJoined(on: monday).count == 1 && s.focusJoined(on: monday)[0] == (480, 720), "finding time sees one stretch")
    expect(noteRoom(s.focus(on: monday)[0], tall: 20, items: [(s: 540, e: 600, lane: 0, lanes: 1)]) == 1, "its corner is free")
    expect(noteRoom(s.focus(on: monday)[0], tall: 20, items: [(s: 470, e: 490, lane: 0, lanes: 1)]) == 0, "or an event is there")

    print(failed == 0 ? "GAPS: all passed" : "GAPS: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
