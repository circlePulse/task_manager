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

    // The day a week starts on: Settings', not the phone's region.
    for (start, first) in [(1, 2), (0, 1)] {
        s.weekStart = start
        let w = weekOf(today)
        expect(cal.component(.weekday, from: w) == first && w <= today && daysBetween(w, today) < 7, "the week starts on \(first == 1 ? "Sunday" : "Monday")")
        expect(weekOf(w) == w && weekOf(addDays(w, 6)) == w && weekOf(addDays(w, 7)) == addDays(w, 7), "and holds seven days")
        expect(s.weekCalendar.firstWeekday == first && s.weekdaysInOrder.first == first - 1, "iOS's month pickers and the lists of weekdays too")
    }
    s.weekStart = 1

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
