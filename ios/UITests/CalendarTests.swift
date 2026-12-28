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

    /// Past the pages the calendar holds at once (91 each way): they move along.
    func testFarBack() {
        launch(["-shotDayOffset", "-82"])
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
        launch(["-shotWeekStart", "0", "-shotTask", "t3"])
        app.staticTexts.matching(NSPredicate(format: "label ==[c] 'schedule'")).firstMatch.tap(); sleep(2); shot("task-month-sunday")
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

    /// Final Paper's 2 hours tomorrow, let go at the foot of the day: it stops at 10 PM.
    func testLateMove() {
        launch(["-shotDayOffset", "1", "-shotZoom", "34"])
        let b = app.staticTexts["Final Paper"].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 5))
        shot("late-0")
        b.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 1.0, thenDragTo: at(0.6, 0.76), withVelocity: .slow, thenHoldForDuration: 2.5)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Moved Final Paper to 10:00'")).firstMatch.waitForExistence(timeout: 3), "it stops at 10 PM")
        shot("late-1")
    }
}
