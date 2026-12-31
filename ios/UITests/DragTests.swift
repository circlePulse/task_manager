import XCTest

/// Hold a task in the list, let its menu open, then drag it onto the calendar, the way a finger
/// does. Run on the simulator: `xcodebuild test -scheme Planner -destination 'id=<simulator>'
/// -only-testing:PlannerUITests`. Screenshots land in /tmp/plannerdrag (the simulator shares the
/// Mac's disk).
final class DragTests: XCTestCase {
    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerdrag")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    func launch(_ detent: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotDetent", detent]
        app.launch()
        return app
    }

    /// Dragged from the card at this height (from a row it shows), dropped high on the calendar:
    /// a block lands there, and nothing is left over after.
    /// The hold is short: held longer, the simulator's finger only slides over the menu (a real one
    /// pulls the task out of it).
    func drag(detent: String, row title: String) {
        let app = launch(detent)
        // In the card: the calendar can have a block of the same name.
        let row = app.collectionViews.staticTexts[title].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        sleep(2)
        let from = row.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        from.press(forDuration: 0.6, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.8)
        let blocked = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Blocked'")).firstMatch
        XCTAssertTrue(blocked.waitForExistence(timeout: 3), "dropped on the calendar: a block")
        shot("\(detent)-1-after")
        sleep(2)
        openTask(app)
        shot("\(detent)-2-tapped")
    }

    /// The card answers: a task opens on a tap.
    func openTask(_ app: XCUIApplication) {
        // Anki has no block, so its only text is the list row; at half height it's further down.
        let row = app.staticTexts["Anki"].firstMatch
        if !row.isHittable { app.swipeUp() }
        row.tap()
        XCTAssertTrue(app.buttons["Start"].waitForExistence(timeout: 3), "the task page opens")
    }

    func testDragFromLarge() { drag(detent: "large", row: "Call home") }
    func testDragFromMedium() { drag(detent: "medium", row: "Read ch. 3") }

    /// Held for the menu only, then the menu closed: the list works as before.
    func testHoldOnly() {
        let app = launch("large")
        let row = app.staticTexts["Call home"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        sleep(2)
        row.press(forDuration: 1.5)
        sleep(1)
        shot("hold-0-menu")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.97)).tap()
        sleep(2)
        openTask(app)
        shot("hold-1-tapped")
    }
}
