// Debug only: checks what the calendar does with the settings synced from the laptop (default block
// length, the day a week starts on), late in the day, and far from today. Launch with
// -shotSample YES -checkCalendar YES; prints and quits.
#if DEBUG
import Foundation

@MainActor func checkCalendarRules(_ s: Store) {
    var failed = 0
    func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("CALENDAR CHECK FAILED: \(what)") } }
    let today = startOfDay(Date()), d1 = addDays(today, 1)
    let length = { (b: Block?) in b.map { Int($0.end.timeIntervalSince($0.start) / 60) } ?? 0 }
    s.filter = nil; s.blocks = []; s.events = []; s.entries = []
    s.tasks = [PTask(id: "a", title: "Laundry", doDate: d1), PTask(id: "b", title: "Essay", doDate: d1, estimate: 120), PTask(id: "p", title: "Trip", doDate: d1), PTask(id: "k", title: "Pack", parentId: "p")]

    // The default block length: a task dropped in, a tap on an empty time, the task page, "to place".
    s.defaultBlockMinutes = 45
    s.placeTask("a", at: at(d1, 600))
    expect(length(s.blocks(of: "a").first) == 45, "a task with no length dropped in: the default block length")
    s.openDraft(day: d1, s: 600)
    expect(s.calDraft?.s == 600 && s.calDraft?.e == 645, "a tap on an empty time: the default block length")
    s.closeDraft()
    expect(s.blockLength(s.task("p")!, on: d1) == 45, "a task whose parts have no lengths: the default")
    s.addBlock("b", start: at(d1, 720))
    expect(length(s.blocks(of: "b").first) == 120, "a task's own length wins")
    s.blocks = []
    expect(s.dayPlan(d1).toPlace == 45 + 120 + 45, "to place counts the default for tasks with no length")
    s.defaultBlockMinutes = 50
    expect(s.blockLength(s.task("a")!, on: d1) == 60, "a default that isn't in quarter hours rounds up to the next")

    // Late in the day.
    s.blocks = [Block(id: "x", taskId: "b", start: at(d1, 600), end: at(d1, 720))]
    s.moveBlock("x", to: at(d1, dropStart(1410, 120)))
    expect(s.blocks[0].start == at(d1, 1320) && s.blocks[0].end == at(d1, 1439), "a 2 h block let go at 11:30 PM stops at 10 PM")
    s.blocks = [Block(id: "x", taskId: "b", start: at(d1, 600), end: at(d1, 645))]
    s.moveBlock("x", to: at(d1, dropStart(1425, 45)))
    expect(s.blocks[0].start == at(d1, 1395) && sameDay(s.blocks[0].end, d1), "a 45 min one stops at 11:15 PM, on its day")
    s.events = [CalEvent(id: "e", title: "Dentist", start: at(d1, 600), end: at(d1, 660), isClass: false, spaceId: "me")]
    s.dropEvent(s.events[0], start: at(d1, dropStart(1425, 60)))
    expect(s.events[0].start == at(d1, 1380) && sameDay(s.events[0].end, d1), "an event too")
    s.blocks = []
    s.addBlock("b", start: at(d1, 1400))
    expect(s.blocks[0].end == at(d1, 1439), "a block added late on the task page ends by 11:59 PM")

    // "Change length": each pull saves, with Undo; a repeating event asks; only the pulled edge moves.
    let item = { (e: CalEvent) in DayCalendar.Item(id: e.id, start: e.start, end: e.end, event: e, block: nil) }
    s.events = []; s.blocks = [Block(id: "x", taskId: "b", start: at(d1, 607), end: at(d1, 660))]
    let bx = s.blocks[0]
    s.changeLength(ofBlock: "x")
    s.saveLength(DayCalendar.Item(id: "x", start: bx.start, end: bx.end, event: nil, block: bx), 607, 675)
    expect(s.blocks[0].start == at(d1, 607) && s.blocks[0].end == at(d1, 675) && s.resizing == "b|x", "a block's end pulled: its start stays, and so do the handles")
    expect(s.toast?.text == "Essay is now 1h 8m" && s.toast?.sub == fmtRange(at(d1, 607), at(d1, 675)) && s.toast?.action == "Undo", "the message says its new length and times")
    s.runToast(); expect(s.blocks[0].end == at(d1, 660), "Undo: its old length")
    let pull = EdgePull(end: true, s: 607, e: 660, fromY: 300, fromOffset: 0, nowY: 302)
    expect(pull.times(0, hourH: 60, from: 420) == (607, 660), "a press that hardly moves changes nothing")
    expect(pull.times(28, hourH: 60, from: 420) == (607, 690), "the calendar scrolling under the finger counts")
    s.events = [CalEvent(id: "o", title: "Dentist", start: at(d1, 600), end: at(d1, 660), isClass: false, spaceId: "me"),
                CalEvent(id: "r", title: "Halaqah", start: at(d1, 1140), end: at(d1, 1200), isClass: false, spaceId: "me", routine: true, rrule: "FREQ=DAILY"),
                CalEvent(id: "c", title: "ICS 33", start: at(d1, 720), end: at(d1, 770), isClass: true, spaceId: "me", rrule: "FREQ=DAILY")]
    let on = { (id: String, d: Date) in s.events(on: d).first { $0.id == id }! }, d2 = addDays(d1, 1)
    let range = { (e: CalEvent) in [minutesOf(e.start), minutesOf(e.end)] }
    s.changeLength(of: on("o", d1)); s.saveLength(item(on("o", d1)), 585, 660)
    expect(range(on("o", d1)) == [585, 660] && s.pendingEventMove == nil, "a one-off event's start pulled")
    s.runToast(); expect(range(on("o", d1)) == [600, 660], "Undo: its old start")
    s.changeLength(of: on("c", d1)); s.saveLength(item(on("c", d1)), 720, 780)
    expect(range(on("c", d1)) == [720, 780] && range(on("c", d2)) == [720, 770], "a class: just that meeting")
    s.changeLength(of: on("c", d1)); s.saveLength(item(on("c", d1)), 720, 795)
    expect(range(on("c", d1)) == [720, 795] && s.resizing == item(on("c", d1)).key, "pulled again, it's still the same one")
    s.changeLength(of: on("r", d2)); s.saveLength(item(on("r", d2)), 1140, 1230)
    expect(s.pendingEventMove?.resized == true && s.resizing == nil && range(on("r", d2)) == [1140, 1200], "a repeating event asks first")
    s.movePendingEvent(all: false)
    expect(range(on("r", d2)) == [1140, 1230] && range(on("r", d1)) == [1140, 1200] && s.toast?.sub == "Just this one: \(fmtRange(at(d2, 1140), at(d2, 1230)))", "just this one")
    s.runToast(); expect(range(on("r", d2)) == [1140, 1200], "Undo: as long as the others")
    s.saveLength(item(on("r", d2)), 1140, 1230); s.movePendingEvent(all: true)
    expect(range(on("r", d1)) == [1140, 1230] && range(on("r", d2)) == [1140, 1230], "all of them")
    s.runToast(); expect(range(on("r", d1)) == [1140, 1200], "Undo: all as they were")

    // The day a week starts on: Settings', not the phone's region.
    for (start, first) in [(1, 2), (0, 1)] {
        s.weekStart = start
        let w = weekOf(today)
        expect(cal.component(.weekday, from: w) == first && w <= today && daysBetween(w, today) < 7, "the week starts on \(first == 1 ? "Sunday" : "Monday")")
        expect(weekOf(w) == w && weekOf(addDays(w, 6)) == w && weekOf(addDays(w, 7)) == addDays(w, 7), "and holds seven days")
        expect(s.weekCalendar.firstWeekday == first && s.weekdaysInOrder.first == first - 1, "iOS's month pickers and the lists of weekdays too")
    }
    s.weekStart = 1

    // A day typed after "Go to": as the laptop reads it (src/test/suggest.test.ts).
    let on1203 = parseYMD("2026-12-03")!
    for (text, want) in [("next mon", "2026-12-07"), ("dec 25", "2026-12-25"), ("3/14", "2027-03-14"), ("today", "2026-12-03"), ("Fri", "2026-12-04")] {
        expect(readDay(text, on1203).map(ymd) == want, "\"\(text)\" is \(want)")
    }
    expect(readDay("blah", on1203) == nil && readDay("fri lunch", on1203) == nil && readDay("", on1203) == nil, "anything else isn't a day")
    s.showMonth = true; s.detent = .large; s.goTo(addDays(today, 100))
    expect(sameDay(s.day, addDays(today, 100)) && !s.showMonth && s.detent != .large, "going to a date: the calendar is there, nothing over it")

    // Far from today: the calendar always holds pages around the day shown.
    for n in [1, 31, 90, 200, -15, -400, 3650, 0] {
        s.day = addDays(today, n)
        expect(abs(daysBetween(s.pagesAround, s.day)) < Store.pageReach, "\(n) days from today has pages on both sides")
    }
    for _ in 0..<200 { s.day = addDays(s.day, 1) }
    expect(sameDay(s.day, addDays(today, 200)) && abs(daysBetween(s.pagesAround, s.day)) < Store.pageReach, "and so does each day on the way there")
    print(failed == 0 ? "CALENDAR CHECKS: all passed" : "CALENDAR CHECKS: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif
