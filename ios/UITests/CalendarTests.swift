import XCTest

/// Getting around the calendar and what it takes from the laptop's settings: days far from today,
/// the day a week starts on, the default block length, and a block let go late in the day. Run like
/// DragTests; screenshots land in /tmp/plannercal.
final class CalendarTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannercal")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }
    func launch(_ more: [String] = []) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotDetent", "small", "-stripFolded", "YES"] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(3)
    }
    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
    func text(_ part: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch }
    /// The date under the title, `days` from today ("Jan 22").
    func date(_ days: Int) -> String {
        Calendar.current.date(byAdding: .day, value: days, to: Date())!.formatted(.dateTime.month(.abbreviated).day())
    }

    /// Past where the pages used to end (30 days ahead, 14 back), by swiping as well as the arrows.
    func testDaysAhead() {
        launch()
        for _ in 0..<29 { app.buttons["Next day"].tap() }
        for n in 30...33 {
            at(0.85, 0.5).press(forDuration: 0.02, thenDragTo: at(0.1, 0.5), withVelocity: .fast, thenHoldForDuration: 0)
            XCTAssertTrue(text(date(n)).waitForExistence(timeout: 3), "day \(n) ahead")
        }
        sleep(1); shot("days-33-ahead")
    }

    /// The calendar opens around now, and so does the next day until you scroll. Best run in the evening.
    func testOpensAtNow() {
        launch()
        func hourShows(_ what: String) {
            let h = Calendar.current.component(.hour, from: Date())
            guard h >= 7 else { return }
            let label = h == 12 ? "12 PM" : h < 12 ? "\(h) AM" : "\(h - 12) PM"
            let y = app.staticTexts.matching(identifier: label).allElementsBoundByIndex.map(\.frame)
                .first { $0.minX >= 0 && $0.maxX < app.frame.width / 2 }?.minY ?? -1
            XCTAssertTrue(y > app.frame.height * 0.17 && y < app.frame.height * 0.78, "\(what): \(label) is in view (at \(y))")
        }
        hourShows("today"); shot("open-today")
        at(0.85, 0.5).press(forDuration: 0.02, thenDragTo: at(0.1, 0.5), withVelocity: .fast, thenHoldForDuration: 0)
        XCTAssertTrue(text(date(1)).waitForExistence(timeout: 3)); sleep(1)
        hourShows("tomorrow"); shot("open-tomorrow")
    }

    /// Swiping to another day keeps the hours where they were scrolled to (they used to jump to now,
    /// so to the end of the day from the afternoon on). Best run late in the day.
    func testSwipeKeepsTheHours() {
        launch(["-shotZoom", "90"])
        // The day in view's "9 AM": the pages beside it have one too.
        func nine() -> CGFloat? {
            app.staticTexts.matching(identifier: "9 AM").allElementsBoundByIndex.map(\.frame)
                .first { $0.minX >= 0 && $0.maxX < app.frame.width / 2 }?.minY
        }
        func turn(_ n: Int, _ on: Bool) {
            at(on ? 0.85 : 0.15, 0.5).press(forDuration: 0.02, thenDragTo: at(on ? 0.1 : 0.9, 0.5), withVelocity: .fast, thenHoldForDuration: 0)
            XCTAssertTrue(text(date(n)).waitForExistence(timeout: 3), "day \(n)"); sleep(1)
        }
        func same(_ y: CGFloat, _ what: String) {
            guard let now = nine() else { return XCTFail("\(what): no 9 AM") }
            // The strip above the hours can be a line taller on one day than another.
            XCTAssertEqual(now, y, accuracy: 45, what)
        }
        for _ in 0..<4 { at(0.5, 0.35).press(forDuration: 0.02, thenDragTo: at(0.5, 0.7), withVelocity: .fast, thenHoldForDuration: 0) }
        sleep(1)
        guard let top = nine() else { return XCTFail("no 9 AM at the start of the day") }
        shot("swipe-0")
        turn(1, true); same(top, "tomorrow"); shot("swipe-1")
        turn(2, true); same(top, "the day after")
        // Scrolled there, the days already seen follow.
        at(0.5, 0.6).press(forDuration: 0.02, thenDragTo: at(0.5, 0.45), withVelocity: .slow, thenHoldForDuration: 0.3); sleep(1)
        guard let lower = nine() else { return XCTFail("no 9 AM after scrolling") }
        XCTAssertLessThan(lower, top - 60, "scrolled down a little")
        turn(1, false); same(lower, "back to tomorrow"); shot("swipe-back-1")
        turn(0, false); same(lower, "back to today"); shot("swipe-back-0")
    }

    /// Past the pages the calendar holds at once (91 each way): they move along.
    func testFarBack() {
        launch(["-shotDaysBack", "82"])
        for n in 83...87 {
            at(0.15, 0.5).press(forDuration: 0.02, thenDragTo: at(0.9, 0.5), withVelocity: .fast, thenHoldForDuration: 0)
            XCTAssertTrue(text(date(-n)).waitForExistence(timeout: 3), "\(n) days back")
        }
        sleep(1); shot("days-87-back")
        app.buttons["Today"].firstMatch.tap(); sleep(1)
        XCTAssertTrue(text(date(0)).exists, "Today comes back"); shot("days-back-to-today")
    }

    func testWeeks() {
        launch(["-shotWeek", "YES", "-shotWeekStart", "0", "-shotDayOffset", "120"])
        shot("week-sunday-far")
        at(0.85, 0.5).press(forDuration: 0.02, thenDragTo: at(0.1, 0.5), withVelocity: .fast, thenHoldForDuration: 0)
        sleep(1); shot("week-sunday-next")
        launch(["-shotWeek", "YES", "-shotWeekStart", "1"]); shot("week-monday")
        launch(["-shotWeekStart", "0", "-shotTask", "t3", "-shotSchedule", "YES"]); sleep(1); shot("task-month-sunday")
    }

    func testTapUsesDefaultLength() {
        launch(["-shotDayOffset", "6", "-shotBlockMinutes", "45"])
        at(0.6, 0.45).tap(); sleep(2)
        shot("tap-45-min")
        let time = app.buttons["draft-time"].firstMatch
        XCTAssertTrue(time.exists)
        let m = time.label.matches(of: /(\d{1,2}):(\d{2})/).map { Int($0.1)! % 12 * 60 + Int($0.2)! }
        XCTAssertEqual(m.count, 2)
        if m.count == 2 { XCTAssertEqual((m[1] - m[0] + 720) % 720, 45, time.label) }
    }

    // testMoveBlock, testMoveEvent and testLateMove fail in the simulator only, as DragTests' two do: the
    // hold opens the menu and the pretend finger then slides over it. On a real phone sliding breaks the
    // block out of the menu and drags it, as it should.

    /// Final Paper's block tomorrow, moved to the afternoon: it keeps its 2 hours.
    func testMoveBlock() {
        launch(["-shotDayOffset", "1", "-shotZoom", "34"])
        app.staticTexts["Final Paper"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 1.0, thenDragTo: at(0.6, 0.55), withVelocity: .slow, thenHoldForDuration: 1)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Final Paper moved' OR label BEGINSWITH 'Moved Final Paper'")).firstMatch.waitForExistence(timeout: 3)); shot("move-block")
    }

    /// A one-off event, the same way.
    func testMoveEvent() {
        launch(["-shotMenus", "YES", "-shotDayOffset", "0", "-shotZoom", "34"])
        app.staticTexts["Dentist"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 1.0, thenDragTo: at(0.6, 0.6), withVelocity: .slow, thenHoldForDuration: 1)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Dentist moved' OR label BEGINSWITH 'Moved Dentist'")).firstMatch.waitForExistence(timeout: 3)); shot("move-event")
    }

    /// Final Paper's 2 hours tomorrow, let go at the foot of the day: it stops at 10 PM.
    func testLateMove() {
        launch(["-shotDayOffset", "1", "-shotZoom", "34"])
        let b = app.staticTexts["Final Paper"].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 5))
        shot("late-0")
        b.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 1.0, thenDragTo: at(0.6, 0.745), withVelocity: .slow, thenHoldForDuration: 1)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '10:00–11:59'")).firstMatch.waitForExistence(timeout: 3), "it stops at 10 PM")
        shot("late-1")
    }

    /// Held still, a block still only opens its menu (dragging it is testMoveBlock).
    func testHoldStillIsTheMenu() {
        launch(["-shotDayOffset", "1", "-shotZoom", "34"])
        let b = app.staticTexts["Final Paper"].firstMatch
        b.press(forDuration: 1.2); sleep(1)
        XCTAssertTrue(app.buttons["Change length"].firstMatch.exists, "held still, it's the menu")
        shot("move-menu")
    }

    // MARK: Change length (the hold menu)

    func handle(_ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }
    func says(_ part: String) -> Bool { app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch.waitForExistence(timeout: 3) }
    func changeLength(of title: String) {
        let b = app.staticTexts[title].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 5), "\(title) is on the calendar")
        b.press(forDuration: 1.2); sleep(1)
        let line = app.buttons["Change length"].firstMatch
        XCTAssertTrue(line.exists, "the menu has Change length")
        shot("length-menu"); line.tap(); sleep(1)
        XCTAssertTrue(handle("length-end").exists && handle("length-start").exists, "handles on both edges")
    }
    func pull(_ id: String, _ dy: CGFloat, hold: TimeInterval = 0.5, wait: UInt32 = 1) {
        let c = handle(id).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        c.press(forDuration: 0.1, thenDragTo: c.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: hold)
        sleep(wait)
    }

    /// A block: both edges, Undo, then a tap elsewhere puts the handles away without opening anything.
    func testChangeLength() {
        launch(["-shotDayOffset", "1", "-shotZoom", "60"])
        changeLength(of: "Final Paper"); shot("length-handles")
        let end = handle("length-end").value as? String, start = handle("length-start").value as? String
        // (Undo's message stays 5 seconds, which is soon gone on a slow Mac: nothing in between.)
        pull("length-end", 60, wait: 0)
        XCTAssertTrue(says("Final Paper is now")); shot("length-longer")
        app.buttons["Undo"].firstMatch.tap(); sleep(1)
        XCTAssertEqual(handle("length-end").value as? String, end, "Undo")
        pull("length-end", 60); XCTAssertNotEqual(handle("length-end").value as? String, end, "the end moved"); XCTAssertEqual(handle("length-start").value as? String, start)
        pull("length-end", -60)
        pull("length-start", 30)
        XCTAssertNotEqual(handle("length-start").value as? String, start, "the start moved"); XCTAssertEqual(handle("length-end").value as? String, end)
        shot("length-later")
        // As short as it goes, then the handles still work.
        pull("length-end", -400); shot("length-shortest")
        pull("length-end", 45); shot("length-from-shortest")
        at(0.5, 0.25).tap(); sleep(1)
        XCTAssertFalse(handle("length-end").exists, "a tap elsewhere is done")
        XCTAssertFalse(app.buttons["draft-time"].exists, "and adds nothing"); shot("length-done")
    }

    /// Held just above the card, the calendar scrolls and the end goes on with it.
    func testChangeLengthScrolls() {
        launch(["-shotDayOffset", "1", "-shotZoom", "90"])
        changeLength(of: "Final Paper")
        let h = handle("length-end"), to = app.frame.height * 0.8 - h.frame.midY
        pull("length-end", to, hold: 3); shot("length-scrolled")
        XCTAssertTrue(says("Final Paper is now"))
    }

    /// A repeating event asks: just this one, or all of them.
    func testChangeLengthOfRepeating() {
        launch(["-shotMenus", "YES", "-shotDayOffset", "1", "-shotZoom", "44"])
        changeLength(of: "Halaqah"); pull("length-end", 24)
        XCTAssertTrue(app.alerts["Change Halaqah?"].waitForExistence(timeout: 3)); shot("length-asks")
        app.alerts.buttons["Just this one"].tap()
        XCTAssertTrue(says("Halaqah is now")); shot("length-event")
        XCTAssertFalse(handle("length-end").exists)
    }

    /// While the handles are out: scrolling still works, and another day puts them away.
    func testChangeLengthThenSwipe() {
        launch(["-shotDayOffset", "1", "-shotZoom", "60"])
        changeLength(of: "Final Paper")
        let y = handle("length-end").frame.midY
        at(0.5, 0.6).press(forDuration: 0.02, thenDragTo: at(0.5, 0.5), withVelocity: .slow, thenHoldForDuration: 0.3); sleep(1)
        XCTAssertNotEqual(handle("length-end").frame.midY, y, accuracy: 20, "the hours still scroll")
        app.buttons["Next day"].tap(); sleep(1); app.buttons["Previous day"].tap(); sleep(1)
        XCTAssertFalse(handle("length-end").exists, "another day puts them away")
    }

    // MARK: Going to a date

    func monthName(_ n: Int) -> String {
        Calendar.current.date(byAdding: .month, value: n, to: Date())!.formatted(.dateTime.month(.wide).year())
    }
    func dayButton(_ d: Date) -> XCUIElement { app.buttons[d.formatted(.dateTime.weekday(.wide).month(.wide).day().year())].firstMatch }

    /// Tap the date, turn the month by its arrows and by a swipe, tap a day. A tap outside closes it.
    func testGoToDate() {
        launch()
        let title = app.buttons["calendar-date"].firstMatch, month = app.staticTexts["month-name"].firstMatch
        title.tap(); sleep(1)
        XCTAssertTrue(month.exists); XCTAssertEqual(month.label, monthName(0)); shot("month-open")
        app.buttons["Next month"].tap(); sleep(1); XCTAssertEqual(month.label, monthName(1))
        let c = month.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: 160, dy: 120))
        c.press(forDuration: 0.02, thenDragTo: c.withOffset(CGVector(dx: -200, dy: 0)), withVelocity: .fast, thenHoldForDuration: 0); sleep(1)
        XCTAssertTrue(month.exists, "a swipe doesn't pick a day"); XCTAssertEqual(month.label, monthName(2)); shot("month-swiped")
        let first = Calendar.current.date(from: Calendar.current.dateComponents([.year, .month], from: Calendar.current.date(byAdding: .month, value: 2, to: Date())!))!
        let to = Calendar.current.date(byAdding: .day, value: 16, to: first)!
        dayButton(to).tap(); sleep(1)
        XCTAssertFalse(month.exists, "a day picked closes it")
        XCTAssertTrue(text(to.formatted(.dateTime.month(.abbreviated).day())).exists, "and the calendar is there"); shot("month-gone")
        title.tap(); sleep(1); XCTAssertEqual(month.label, monthName(2), "it opens on the month shown")
        app.buttons["Go to today"].firstMatch.tap(); sleep(1); XCTAssertTrue(text(date(0)).exists)
        title.tap(); sleep(1); at(0.5, 0.7).tap(); sleep(1)
        XCTAssertFalse(month.exists, "a tap on the calendar closes it"); XCTAssertFalse(app.buttons["draft-time"].exists)
    }

    /// In Week view a day takes you to its week; and at half height the month is clear of the card.
    func testGoToWeek() {
        launch(["-shotWeek", "YES", "-shotDetent", "medium"])
        app.buttons["calendar-date"].firstMatch.tap(); sleep(1); shot("month-week")
        app.buttons["Next month"].tap(); sleep(1)
        let to = Calendar.current.date(byAdding: .day, value: 28, to: Date())!
        dayButton(to).tap(); sleep(1); shot("month-week-gone")
        XCTAssertFalse(app.staticTexts["month-name"].exists)
        XCTAssertTrue(app.buttons["Week"].firstMatch.isSelected, "still Week view")
    }

    func testGoToCommand() {
        launch()
        app.textFields.firstMatch.tap(); sleep(1)
        app.typeText(">"); sleep(1); app.typeText("go to"); sleep(1); shot("command-go")
        app.buttons["Go to date…"].firstMatch.tap(); sleep(2)
        XCTAssertTrue(app.staticTexts["month-name"].exists, "the command opens the month"); shot("command-month")
        at(0.5, 0.7).tap(); sleep(1)
        app.textFields.firstMatch.tap(); sleep(1)
        app.typeText(">"); sleep(1); app.typeText("mar 14"); sleep(1); shot("command-day")
        app.typeText("\n"); sleep(2); shot("command-day-gone")
        XCTAssertTrue(text("Mar 14").exists, "a typed day goes there")
    }
}
