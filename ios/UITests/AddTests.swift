import XCTest

/// Adding on the calendar (CalDraft.swift): tap or hold-and-drag on empty time, type in the
/// composer above the keyboard, choose what it is, add. Run like DragTests; screenshots land in
/// /tmp/planneradd.
final class AddTests: XCTestCase {
    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/planneradd")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    /// The calendar opens near the time now, so on today these spots can land on a sample block.
    /// Two days on has none, whatever time the tests run.
    func launch(emptyDay: Bool = true) -> XCUIApplication {
        let app = XCUIApplication()
        // Starts on Task whatever was used last (the app remembers it).
        app.launchArguments = ["-shotSample", "YES", "-addKind", "task"]
        app.launch()
        XCTAssertTrue(app.staticTexts["Call home"].firstMatch.waitForExistence(timeout: 8) || app.wait(for: .runningForeground, timeout: 8))
        sleep(2)
        if emptyDay {
            for _ in 0..<2 { app.buttons["Next day"].firstMatch.tap(); sleep(1) }
        }
        return app
    }

    /// A spot on the calendar's right side (clear of the sample blocks' titles), `y` down the screen.
    func spot(_ app: XCUIApplication, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: y)) }

    var title: (XCUIApplication) -> XCUIElement { { $0.textFields["draft-title"] } }
    func timeLabel(_ app: XCUIApplication) -> String { app.buttons["draft-time"].firstMatch.label }

    func testTapTypeAdd() {
        let app = launch()
        spot(app, 0.3).tap()
        XCTAssertTrue(title(app).waitForExistence(timeout: 3), "a tap opens the composer")
        sleep(1)
        let kb = app.keyboards.firstMatch
        XCTAssertTrue(kb.waitForExistence(timeout: 3), "with the keyboard up")
        XCTAssertLessThanOrEqual(title(app).frame.maxY, kb.frame.minY + 1, "the title sits above the keyboard")
        XCTAssertTrue(app.staticTexts["New task"].exists, "a draft shows on the calendar")
        shot("1-tap")
        title(app).typeText("Dentist")
        XCTAssertTrue(app.staticTexts["Dentist"].waitForExistence(timeout: 2), "the draft shows the title")
        shot("2-typed")
        app.buttons["draft-add"].tap()
        let added = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Added task'")).firstMatch
        XCTAssertTrue(added.waitForExistence(timeout: 3), "Add adds a task, with a message")
        XCTAssertFalse(title(app).exists, "and the composer goes")
        shot("3-added")
    }

    func testTypedTimeMovesIt() {
        let app = launch()
        spot(app, 0.3).tap()
        XCTAssertTrue(title(app).waitForExistence(timeout: 3))
        title(app).typeText("Gym 6-7pm")
        sleep(1)
        XCTAssertTrue(timeLabel(app).contains("6:00") && timeLabel(app).contains("7:00"), "\"6-7pm\" moves the draft (\(timeLabel(app)))")
        XCTAssertTrue(app.staticTexts["Gym"].exists, "and leaves the title")
        shot("4-time")
        title(app).typeText("\n")
        let added = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Added task \"Gym\"'")).firstMatch
        XCTAssertTrue(added.waitForExistence(timeout: 3), "Return adds it")
    }

    func testEventKind() {
        let app = launch()
        spot(app, 0.3).tap()
        XCTAssertTrue(title(app).waitForExistence(timeout: 3))
        title(app).typeText("Lunch")
        app.buttons["draft-kind"].tap()
        let once = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Event'")).firstMatch
        XCTAssertTrue(once.waitForExistence(timeout: 2), "the kind menu opens")
        once.tap()
        XCTAssertTrue(app.buttons["draft-kind"].label.hasPrefix("Event"), "Event chosen (\(app.buttons["draft-kind"].label))")
        shot("5-event")
        app.buttons["draft-add"].tap()
        let added = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Added Lunch'")).firstMatch
        XCTAssertTrue(added.waitForExistence(timeout: 3), "an event is added")
    }

    func testHoldAndDrag() {
        let app = launch()
        spot(app, 0.28).press(forDuration: 0.8, thenDragTo: spot(app, 0.42), withVelocity: .slow, thenHoldForDuration: 0.3)
        XCTAssertTrue(title(app).waitForExistence(timeout: 3), "letting go opens the composer")
        shot("6-dragged")
        let t = timeLabel(app)
        XCTAssertFalse(t.isEmpty, "with the dragged range (\(t))")
    }

    /// A drag starts at the quarter hour held, the one a tap there gives, however low in it the finger is.
    func testHoldStartsAtTheQuarterHeld() {
        let app = launch()
        for dy in [0.0, 5, 10] {
            let from = spot(app, 0.28).withOffset(CGVector(dx: 0, dy: dy))
            from.tap()
            XCTAssertTrue(title(app).waitForExistence(timeout: 3))
            let tapped = timeLabel(app).components(separatedBy: "–")[0]
            app.buttons["Drop it"].tap()
            XCTAssertTrue(title(app).waitForNonExistence(timeout: 3))
            sleep(1)
            from.press(forDuration: 0.8, thenDragTo: spot(app, 0.42), withVelocity: .slow, thenHoldForDuration: 0.3)
            XCTAssertTrue(title(app).waitForExistence(timeout: 3))
            let held = timeLabel(app).components(separatedBy: "–")[0]
            print("HELD dy \(dy): tap \(tapped), hold \(timeLabel(app))")
            XCTAssertEqual(held, tapped, "\(dy) points down")
            app.buttons["Drop it"].tap()
            XCTAssertTrue(title(app).waitForNonExistence(timeout: 3))
            sleep(1)
        }
    }

    func testEmptyDraftGivesWayTitledStays() {
        let app = launch()
        spot(app, 0.32).tap()
        XCTAssertTrue(title(app).waitForExistence(timeout: 3))
        sleep(1)
        let first = timeLabel(app)
        // With the keyboard up, the hours still show between the strip and the composer.
        shot("7-before-second-tap")
        spot(app, 0.42).tap()
        sleep(1)
        shot("8-after-second-tap")
        XCTAssertNotEqual(timeLabel(app), first, "an empty draft moves with the next tap (\(first) → \(timeLabel(app)))")
        title(app).typeText("Read")
        let second = timeLabel(app)
        spot(app, 0.32).tap()
        sleep(1)
        XCTAssertEqual(timeLabel(app), second, "a draft with a title stays put")
        app.buttons["Drop it"].tap()
        XCTAssertFalse(title(app).waitForExistence(timeout: 1), "✕ drops it")
    }

    /// Holding to add must not take over the calendar: a swipe still scrolls the hours, and a
    /// swipe sideways still turns the day.
    func testScrollAndSwipeStillWork() {
        let app = launch(emptyDay: false)
        let nine = app.staticTexts["9 AM"].firstMatch
        XCTAssertTrue(nine.waitForExistence(timeout: 3))
        let before = nine.frame.minY
        spot(app, 0.5).press(forDuration: 0.05, thenDragTo: spot(app, 0.3), withVelocity: .fast, thenHoldForDuration: 0)
        sleep(1)
        // Late in the day it opens scrolled to its end already: down, then.
        if nine.frame.minY == before {
            spot(app, 0.3).press(forDuration: 0.05, thenDragTo: spot(app, 0.5), withVelocity: .fast, thenHoldForDuration: 0)
            sleep(1)
        }
        XCTAssertNotEqual(nine.frame.minY, before, "a swipe scrolls the hours (\(before) → \(nine.frame.minY))")
        XCTAssertFalse(app.textFields["draft-title"].exists, "and opens no draft")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.45)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.45)), withVelocity: .fast, thenHoldForDuration: 0)
        let tomorrow = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Tomorrow'")).firstMatch
        XCTAssertTrue(tomorrow.waitForExistence(timeout: 3), "a swipe left turns to the next day")
        shot("9-swiped")
    }
}
