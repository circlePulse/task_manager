import XCTest

/// The calendar's hold menus (CalMenus.swift): a class, events, and the strip's bars, small blocks
/// and due items; and a multi-day bar dragged onto a time. Run like DragTests; screenshots land in
/// /tmp/plannermenus.
final class MenuTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannermenus")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    /// The card down, so the whole day's calendar shows; `days` on from today, clear of what's gone by.
    func launch(days: Int = 1, _ more: [String] = []) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotMenus", "YES", "-shotDetent", "small", "-stripFolded", "NO", "-shotZoom", "44", "-shotDayOffset", String(days)] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(3)
    }

    /// What's on the calendar with this in its name.
    func item(_ title: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType != %d AND elementType != %d", title, XCUIElement.ElementType.application.rawValue, XCUIElement.ElementType.window.rawValue)).allElementsBoundByIndex.last { $0.isHittable } ?? app.staticTexts[title].firstMatch
    }
    func hold(_ title: String, _ name: String) {
        let e = item(title)
        XCTAssertTrue(e.exists, "\(title) is on the calendar")
        e.press(forDuration: 1.2)
        sleep(1)
        shot(name)
    }
    func line(_ text: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch }
    func expect(_ lines: [String]) { for l in lines { XCTAssertTrue(line(l).exists, "the menu has \(l)") } }
    func says(_ text: String) -> Bool { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch.waitForExistence(timeout: 3) }

    func testClass() {
        launch()
        hold("ICS 33 lecture", "class-menu")
        expect(["Start timer", "Start a pomodoro", "Skip ", "Change this time", "Add a task", "Reminder"])
        XCTAssertFalse(line("Delete").exists, "a class isn't deleted here")
        line("Add a task").tap(); sleep(1)
        app.alerts.textFields.firstMatch.typeText("Read ch 3")
        shot("class-add")
        app.alerts.buttons["Add"].tap()
        XCTAssertTrue(says("Added Read ch 3")); shot("class-added")
        hold("ICS 33 lecture", "class-menu-2")
        line("Change this time").tap(); sleep(1); shot("class-time")
        app.buttons["Cancel"].firstMatch.tap(); sleep(1)
        hold("ICS 33 lecture", "class-menu-3")
        line("Skip ").tap()
        XCTAssertTrue(says("Skipped ICS 33 lecture")); shot("class-skipped")
        XCTAssertTrue(app.buttons["Undo"].firstMatch.exists); app.buttons["Undo"].firstMatch.tap(); sleep(1)
        XCTAssertTrue(item("ICS 33 lecture").exists, "Undo brings it back")
    }

    func testEvents() {
        launch()
        hold("Halaqah", "event-repeating")
        expect(["Skip ", "Change this time", "Reminder", "Make it a task", "Edit event", "Delete all"])
        line("Reminder").tap(); sleep(1); shot("event-reminder")
        line("10 min before").tap(); sleep(1); shot("event-reminded")
        sleep(5)
        hold("Halaqah", "event-repeating-2")
        line("Delete all").tap(); sleep(1); shot("event-delete-all")
        app.buttons["Cancel"].firstMatch.tap()
    }

    func testOneOff() {
        launch(days: 0)
        // Late in the day the hours open past it: scroll back up to it. (By its place: under the
        // strip it still counts as hittable.)
        if app.staticTexts["Dentist"].firstMatch.frame.midY < app.frame.height * 0.35 {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.42)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.75)), withVelocity: .default, thenHoldForDuration: 0.2)
            sleep(1)
        }
        hold("Dentist", "event-once")
        expect(["Move to tomorrow", "Duplicate", "Reminder", "Make it a task", "Edit event", "Delete"])
        line("Delete").tap()
        XCTAssertTrue(says("Deleted Dentist")); shot("event-deleted")
        app.buttons["Undo"].firstMatch.tap(); sleep(1)
        XCTAssertTrue(item("Dentist").exists, "Undo brings it back")
    }

    func testStrip() {
        launch()
        hold("Final Paper", "strip-bar")
        expect(["Start timer", "Block time", "Block each day", "Push back a day", "Change its days", "Open task", "Delete task"])
        line("Block each day").tap()
        XCTAssertTrue(says("Blocked Final Paper on")); shot("strip-each-day")
        app.buttons["Undo"].firstMatch.tap(); sleep(1)
        hold("Final Paper", "strip-bar-2")
        line("Change its days").tap(); sleep(2); shot("strip-days")
    }

    func testStripToday() {
        launch(days: 0)
        hold("Anki", "strip-task")
        expect(["Start timer", "Done for today", "Open task"])
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.6)).tap(); sleep(1)
        // The strip's ("3:00 PM Lab 2 quiz"), not its line on the hours ("Lab 2 quiz due 3:00").
        hold("PM Lab 2 quiz", "strip-due")
        expect(["Done", "Do today", "Pick a day to do it", "Change due date", "Open task"])
        line("Change due date").tap(); sleep(1); shot("strip-due-pick")
    }

    /// A bar dragged onto a time: that day's share, then the other days with one press.
    func drag(_ name: String, _ more: [String] = []) {
        launch(more)
        let from = item("Final Paper").coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5))
        from.press(forDuration: 1.0, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.55)), withVelocity: .slow, thenHoldForDuration: 1)
        XCTAssertTrue(says("Blocked Final Paper"), "dropped on the calendar: a block"); shot(name + "-dropped")
        let b = app.buttons["Block those too"].firstMatch
        XCTAssertTrue(b.exists, "it offers the other days")
        if b.exists { b.tap(); XCTAssertTrue(says("Blocked Final Paper on")); shot(name + "-all") }
    }
    func launch(_ more: [String]) { launch(days: 1, more) }
    func testDragBar() { drag("drag") }
    func testDragBarPill() { drag("drag-pill", ["-toastPlace", "card"]) }
}
