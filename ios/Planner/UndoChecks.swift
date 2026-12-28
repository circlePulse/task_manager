#if DEBUG
import SwiftUI

/// Checks spec/fixtures/block-time.json (launch with -checkBlockTime <path>); prints and exits.
@MainActor func checkBlockTimeFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path), let fx = try? JSONDecoder().decode(JSON.self, from: data),
          let gaps = fx["gaps"]?.array, let asks = fx["ask"]?.array else { print("BLOCK TIME: can't read \(path)"); exit(1) }
    var failed = 0
    func expect(_ got: String, _ want: String, _ c: JSON) {
        if got != want { failed += 1; print("BLOCK TIME FAILED: \(c["name"]?.string ?? "")\n  got  \(got)\n  want \(want)") }
    }
    func day(_ c: JSON, _ k: String) -> Date { parseLocalS(c[k]?.string) ?? .distantPast }
    func sessions(_ c: JSON) -> [(Date, Date)] { (c["sessions"]?.array ?? []).map { (day($0, "start"), parseLocalS($0["end"]?.string) ?? day(c, "now")) } }
    for c in gaps {
        let got = BlockTime.gaps(from: day(c, "from"), to: day(c, "to"), sessions(c)).map { "\(localDTs($0.0)) \(localDTs($0.1))" }
        expect("\(got)", "\((c["expect"]?.array ?? []).map { ($0.array ?? []).compactMap(\.string).joined(separator: " ") })", c)
    }
    for c in asks {
        let from = day(c, "start"), to = day(c, "end"), t = BlockTime.tracked(from: from, to: to, sessions(c))
        expect("\(Int(t / 60)) \(BlockTime.enough(t, of: to.timeIntervalSince(from)))", "\(c["minutes"]?.int ?? -1) \(c["ask"]?.bool ?? false)", c)
    }
    print(failed == 0 ? "BLOCK TIME: all \(gaps.count + asks.count) passed" : "BLOCK TIME: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}

/// Checks Undo, the time a ticked block logs and when a block is asked about, through the synced
/// records: after each step everything is written and read back, as a sync does. Launch with
/// -checkUndo YES, without the sample; it clears the app's data, so only in the simulator.
@MainActor func checkUndo() {
    #if targetEnvironment(simulator)
    var failed = 0, n = 0
    func expect(_ ok: Bool, _ what: String) { n += 1; if !ok { failed += 1; print("UNDO FAILED: \(what)") } }
    let s = Store.shared
    s.records.wipe()
    let today = startOfDay(Date()), now = Date()
    func synced() { s.reconcile(); s.load() }
    func block(_ id: String) -> Block? { s.blocks.first { $0.id == id } }
    func undo(_ what: String) { expect(s.toast?.action == "Undo", "\(what): the message has Undo"); s.runToast(); synced() }
    func has(_ id: String, _ d: Date?) -> Bool { s.task(id).map { t in t.doDate.map(ymd) == d.map(ymd) } ?? false }
    let yesterday = addDays(today, -1), d1 = addDays(today, 1), d3 = addDays(today, 3)

    // Deleting a task with a subtask and blocks of both.
    s.tasks = [PTask(id: "a", title: "Essay", doDate: today, notes: "Notes"), PTask(id: "a1", title: "Outline", parentId: "a")]
    s.blocks = [Block(id: "ba", taskId: "a", start: at(d1, 600), end: at(d1, 660)), Block(id: "ba1", taskId: "a1", start: at(d1, 660), end: at(d1, 720))]
    synced()
    s.delete("a"); synced()
    expect(s.tasks.isEmpty && s.blocks.isEmpty, "deleted, with its subtask and blocks")
    undo("delete")
    expect(s.tasks.count == 2 && s.blocks.count == 2 && s.task("a")?.notes == "Notes", "Undo: the task, its subtask and their blocks are back, after a sync too")
    // Finishing it removes the blocks to come; what changed on the laptop meanwhile stays.
    s.toggle("a"); synced()
    expect(s.task("a")!.done && s.task("a1")!.done && s.blocks.isEmpty, "finished, with its subtask; the blocks to come go")
    s.update("a") { $0.title = "Essay 2" }
    undo("finish")
    expect(!s.task("a")!.done && !s.task("a1")!.done && s.blocks.count == 2 && s.task("a")!.completedAt == nil, "Undo: open again, blocks back")
    expect(s.task("a")!.title == "Essay 2", "Undo leaves a later edit alone")
    // Moving and skipping.
    s.moveTo("a", d3); synced(); expect(has("a", d3), "moved")
    undo("move"); expect(has("a", today), "Undo: its old day")
    s.removeDay("a"); synced(); expect(has("a", nil), "back to the Inbox")
    undo("remove its day"); expect(has("a", today), "Undo: its day again")
    var q = PTask(id: "q", title: "Anki", doDate: yesterday); q.recurrence = "FREQ=DAILY"; s.tasks.append(q); synced()
    s.skip("q"); synced(); expect(s.task("q")!.skipDays == [today], "skipped today")
    undo("skip"); expect(s.task("q")!.skipDays.isEmpty, "Undo: not skipped")
    s.moveTo("q", d3); synced(); expect(s.task("q")!.movedDays == [today: d3], "one day of a repeating task moved")
    undo("move one day"); expect(s.task("q")!.movedDays.isEmpty, "Undo: that day where it was")
    s.toggle("q"); synced(); s.setDayDone("q", yesterday, true)
    undo("tick a day"); expect(s.task("q")!.doneDays == [yesterday], "Undo unticks today and leaves yesterday")
    // Skipping a day takes its usual time's block along (UsualTime.swift): Undo brings both back.
    s.setUsual("q", at: 990); synced()
    let usual = s.blocks(of: "q").count
    s.skip("q"); synced(); expect(s.blocks(of: "q").count == usual - 1 && !s.blocks(of: "q").contains { sameDay($0.start, today) }, "a skipped day loses its usual time's block")
    undo("skip a day with a usual time"); s.topUpUsual(); synced()
    expect(s.blocks(of: "q").filter { sameDay($0.start, today) }.count == 1 && s.blocks(of: "q").count == usual, "Undo: its block is back, once")
    s.setUsual("q", at: nil); synced(); expect(s.blocks(of: "q").isEmpty, "no usual time: no blocks")
    s.tasks.append(PTask(id: "m", title: "Project", doDate: yesterday, doEnd: d1)); synced()
    s.tomorrow("m"); synced(); expect(s.task("m")!.doEnd.map(ymd) == ymd(addDays(today, 2)), "the rest of a multi-day task pushed back")
    undo("push back"); expect(s.task("m")!.doEnd.map(ymd) == ymd(d1), "Undo: its old end")

    // Blocks.
    s.removeBlock("ba"); synced(); expect(block("ba") == nil, "a block removed")
    undo("remove a block"); expect(block("ba") != nil, "Undo: back")
    s.update("a") { $0.doDate = d1 }; s.blocks.removeAll { $0.id == "ba1" }; synced()
    s.blockTomorrow("ba"); synced(); expect(block("ba")!.start == at(addDays(d1, 1), 600) && has("a", addDays(d1, 1)), "an only block takes its task's day along")
    undo("a block to tomorrow"); expect(block("ba")!.start == at(d1, 600) && has("a", d1), "Undo: both back")
    s.dropBlock("ba", at: at(d1, 900)); synced(); expect(block("ba")!.end == at(d1, 960), "a block dragged")
    undo("drag a block"); expect(block("ba")!.start == at(d1, 600), "Undo: its old time")
    s.duplicateBlock("ba"); synced(); expect(s.blocks(of: "a").count == 2, "duplicated")
    undo("duplicate"); expect(s.blocks(of: "a").count == 1, "Undo: one again")
    s.placeTask("a", at: at(d1, 800)); synced(); undo("drop a task"); expect(s.blocks(of: "a").count == 1, "Undo: no new block")

    // Quick add: tasks, parts and events at once.
    let count = s.tasks.count
    s.spaces = [Space(id: "me", name: "Personal", color: .gray, tag: "personal")]
    s.records.write("spaces", "me", ["name": .string("Personal")])
    s.sayAdded(s.addBatch("Lab 2 -> Read it + Call home + @ dentist 2pm")); synced()
    expect(s.tasks.count == count + 3 && s.events.count == 1, "two tasks, a part and an event added")
    undo("quick add"); expect(s.tasks.count == count && s.events.isEmpty, "Undo: none of them")

    // Events: dragged, and a repeating one's two answers.
    let once = s.addEvent(title: "Dentist", start: at(d1, 600), end: at(d1, 660), rule: nil, location: "", spaceId: "me")
    s.dropEvent(s.events(on: d1)[0], start: at(d3, 700)); synced()
    expect(s.events(on: d3).count == 1, "an event dragged to another day"); undo("move an event")
    expect(s.events(on: d1).first.map { minutesOf($0.start) } == 600 && s.events(on: d3).isEmpty, "Undo: where it was")
    _ = s.removeEvent(once)
    s.addEvent(title: "Halaqah", start: at(d1, 1200), end: at(d1, 1260), rule: "FREQ=DAILY", location: "", spaceId: "me")
    for all in [false, true] {
        s.dropEvent(s.events(on: d3)[0], start: at(d3, 1140)); expect(s.pendingEventMove != nil, "a repeating event asks")
        s.movePendingEvent(all: all); synced()
        expect(minutesOf(s.events(on: d3)[0].start) == 1140 && minutesOf(s.events(on: d1)[0].start) == (all ? 1140 : 1200), all ? "all of them moved" : "just that one moved")
        undo("move a repeating event"); expect(minutesOf(s.events(on: d3)[0].start) == 1200 && minutesOf(s.events(on: d1)[0].start) == 1200, "Undo: at its old time")
    }

    // Ticking a block logs its time, except what a timer already covered.
    s.tasks.append(PTask(id: "r", title: "Read", doDate: yesterday)); s.tasks.append(PTask(id: "r1", title: "Notes", parentId: "r"))
    s.blocks.append(Block(id: "br", taskId: "r", start: at(yesterday, 540), end: at(yesterday, 600)))
    s.records.write("entries", "t0", ["taskId": .string("r"), "start": .string(localDTs(at(yesterday, 550))), "end": .string(localDTs(at(yesterday, 570))), "source": .string("timer")])
    synced()
    expect(s.tracked("r").minutes == 20, "20 minutes tracked by the timer")
    s.tickBlock("br"); synced()
    expect(s.tracked("r").minutes == 60 && s.entries.filter { $0.blockId == "br" }.count == 2, "ticked: the other 40 minutes are logged")
    s.tickBlock("br"); synced()
    expect(s.tracked("r").minutes == 20 && !block("br")!.done, "unticked: they come back off")
    undo("untick a block"); expect(block("br")!.done && s.tracked("r").minutes == 60, "Undo: ticked, and logged again")
    s.tickBlock("br"); synced()
    s.blocks.append(Block(id: "br2", taskId: "r", start: at(yesterday, 700), end: at(yesterday, 730))); synced()
    s.tickBlock("br"); synced(); undo("tick a block")
    expect(!block("br")!.done && s.tracked("r").minutes == 20, "Undo of a tick takes its time off too")
    s.records.write("settings", "singleton", ["logBlockTime": .bool(false)])
    s.tickBlock("br"); synced(); expect(block("br")!.done && s.tracked("r").minutes == 20, "turned off in Settings: nothing is logged")
    s.records.write("settings", "singleton", ["logBlockTime": .bool(true)])
    s.blocks.append(Block(id: "bf", taskId: "r", start: at(d3, 540), end: at(d3, 600))); synced()
    s.tickBlock("bf"); synced(); expect(s.entries.allSatisfy { $0.blockId != "bf" }, "a block still to come logs nothing")

    // Asking about a block: 80% tracked, and over or its timer stopped. (Needs an hour of today behind it.)
    if minutesOf(now) > 65 {
        let start = now.addingTimeInterval(-3600), track = { (min: Double) in
            s.records.write("entries", "t1", ["taskId": .string("q"), "start": .string(localDTs(start)), "end": .string(localDTs(start.addingTimeInterval(min * 60))), "source": .string("timer")]) }
        let id = "bq-\(UUID().uuidString)"
        s.entries = []; s.blocks = [Block(id: id, taskId: "q", start: start, end: now.addingTimeInterval(-60))]
        track(40); synced(); expect(s.blockToAsk() == nil, "40 minutes of an hour: not asked")
        track(55); synced(); expect(s.blockToAsk()?.block.id == id, "55 minutes of an hour: asked")
        s.noteAsked(id); expect(s.blockToAsk() == nil, "asked once")
        let on = "bq-\(UUID().uuidString)"
        s.blocks = [Block(id: on, taskId: "q", start: start, end: now.addingTimeInterval(300))]; synced()
        s.timerTask = "q"; s.timerPhase = .running; expect(s.blockToAsk() == nil, "still in the block with its timer on: not yet")
        s.timerPhase = .paused; expect(s.blockToAsk()?.block.id == on, "the timer stopped: asked")
        s.blocks[0].done = true; expect(s.blockToAsk() == nil, "a ticked block isn't asked about")
        s.timerPhase = .idle; s.timerTask = nil
    } else { print("(too soon after midnight to check asking about a block)") }
    print(failed == 0 ? "UNDO: all \(n) passed" : "UNDO: \(failed) of \(n) failed"); exit(failed == 0 ? 0 : 1)
    #endif
}
#endif
