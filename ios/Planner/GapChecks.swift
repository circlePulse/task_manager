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
    s.spaces.append(Space(id: "old", name: "Old job", tag: "old", hex: 0x6B7470, order: 9, archived: true))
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

    // A block's own hours (painted on the laptop) replace the weekly ones, and custom days replace a block's, whichever starts first.
    func clock(_ m: Int) -> String { String(format: "%02d:%02d", m / 60, m % 60) }
    func hours(_ id: String, _ from: Int, _ to: Int, _ start: Int, block: String? = nil) -> RecordData {
        let day: JSON = .array([.object(["start": .string(clock(start)), "end": .string(clock(start + 60))])])
        var d: RecordData = ["label": .string(id), "from": .string(ymd(addDays(today, from))), "to": .string(ymd(addDays(today, to))),
                             "ranges": .object(Dictionary(uniqueKeysWithValues: (0..<7).map { ("\($0)", day) }))]
        if let block { d["block"] = .string(block) }
        return d
    }
    s.records.write("overrides", "trip", hours("trip", -3, 2, 600)); s.records.write("overrides", "block-uci", hours("block-uci", -1, 40, 480, block: "uci"))
    s.records.write("overrides", "block-short", hours("block-short", 41, 45, 420, block: "short"))
    s.load()
    func first(_ n: Int) -> Int? { s.focus(on: addDays(today, n)).first?.start }
    expect([first(-2), first(0), first(2), first(3), first(40), first(43)] == [600, 600, 600, 480, 480, 420], "custom days, then the block, then the next block")
    expect(s.blockNow?.id == "block-uci", "the block that's on")
    let wd = cal.component(.weekday, from: today), i = s.dateHours.firstIndex { $0.id == "block-uci" }!
    s.dateHours[i][weekday: wd] = [FocusRange(start: 900, end: 960)]; s.reconcile(); s.load()
    expect(first(7) == 900 && first(14) == 900 && first(8) == 480 && first(0) == 600, "a block's weekday changed here changes every week of it")
    expect(s.records.get("overrides", "block-uci")?.data["block"]?.string == "uci", "and it stays a block")
    let k = s.dateHours.firstIndex { $0.id == "block-short" }!, off = cal.component(.weekday, from: addDays(today, 46))
    s.dateHours[k][weekday: off] = []; s.reconcile(); s.load()
    expect(s.dateHours[k][weekday: off].isEmpty && first(43) == 420, "a block shorter than a week keeps all seven days")

    // Custom days longer than a week (Ramadan, set on the laptop): a weekday's hours are every week's.
    s.records.write("overrides", "ramadan", hours("ramadan", 60, 88, 600)); s.load()
    let r = s.dateHours.firstIndex { $0.id == "ramadan" }!, rd = cal.component(.weekday, from: addDays(today, 70))
    s.dateHours[r][weekday: rd] = [FocusRange(start: 840, end: 900)]; s.reconcile(); s.load()
    expect([63, 70, 77, 84].map(first) == [840, 840, 840, 840] && first(71) == 600, "custom days: a weekday changed is changed in every week of them")
    let others = s.records.get("overrides", "ramadan")?.data["ranges"]?.object?.values.filter { $0.array?.first?["start"]?.string == "10:00" }.count
    expect(others == 6, "and the other weekdays stay")

    // The calendar's hours: changing one leaves the other's half hour, set on the laptop.
    s.records.write("settings", "singleton", ["dayStart": .string("07:30"), "dayEnd": .string("22:30")]); s.load()
    let kept = { (k: String) in s.records.get("settings", "singleton")?.data[k]?.string }
    s.setDayHours(start: s.dayStartHour, end: 21); expect(kept("dayStart") == "07:30" && kept("dayEnd") == "21:00", "a new end keeps 7:30")
    s.records.write("settings", "singleton", ["dayEnd": .string("22:30")]); s.load()
    s.setDayHours(start: 6, end: s.dayEndHour); expect(kept("dayStart") == "06:00" && kept("dayEnd") == "22:30", "a new start keeps 10:30 PM")
    s.setDayHours(start: 22, end: s.dayEndHour); expect(kept("dayEnd") == "23:00", "an end too early moves")

    // Saving: old deletions go, unless they still wait to be sent; leaving the app saves at once.
    let gone = { (id: String, days: Int) in WireRecord(kind: "tasks", id: id, data: ["deletedAt": .string(Stamp.iso.string(from: addDays(now, -days)))], clock: [:]) }
    expect(RecordStore.keep([gone("a", 100), gone("b", 100), gone("c", 80), WireRecord(kind: "tasks", id: "d", data: [:], clock: [:])], outbox: ["tasks:b"]).map(\.id) == ["b", "c", "d"], "deleted over 90 days ago and sent: dropped")
    let mark = "m-" + UUID().uuidString
    s.records.write("tasks", mark, ["title": .string("Saved on leaving")]); s.records.saveNow()
    expect(RecordStore().get("tasks", mark)?.data["title"]?.string == "Saved on leaving", "saved at once")

    // Notes: the tasks they can link to are put together again only when a title, a tick or the list changes.
    let links = TaskLinks()
    _ = links.json(s.tasks); s.update(v) { $0.notes = "More words" }; _ = links.json(s.tasks)
    expect(links.made == 1, "writing notes leaves the links")
    s.update(v) { $0.title = "Walk far" }; expect(links.json(s.tasks).contains("Walk far") && links.made == 2, "a new title is in them")

    // Space colours.
    expect(SpaceColor.dark(0x2F6FD6) == 0x7FB0FF && SpaceColor.dark(0xFF0000) == 0xFF7373 && SpaceColor.inkLight(0x2F6FD6) == 0x285EB6, "dark and word colours, as on the web")
    expect(Color(space: 0x9A6C00) == Color(space: 0x9A6C00), "the same colour each time")

    print(failed == 0 ? "GAPS: all passed" : "GAPS: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
