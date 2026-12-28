import XCTest

/// The event sheet and the New event form (EventSheets.swift): saved however it's closed, a new
/// date, and how it repeats. Run like MenuTests; screenshots land in /tmp/plannerevents.
final class EventTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerevents")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }
    /// Tomorrow's calendar, with a daily Halaqah and a daily class; today it has the one-off Dentist.
    func launch(days: Int = 1, _ more: [String] = []) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotMenus", "YES", "-shotDetent", "small", "-stripFolded", "NO", "-shotZoom", "44", "-shotDayOffset", String(days)] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(3)
    }
    func open(_ title: String) {
        let e = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType != %d AND elementType != %d", title, XCUIElement.ElementType.application.rawValue, XCUIElement.ElementType.window.rawValue)).allElementsBoundByIndex.last { $0.isHittable }
        XCTAssertNotNil(e, "\(title) is on the calendar")
        e?.tap()
        XCTAssertTrue(app.navigationBars[title].waitForExistence(timeout: 4), "its sheet opens")
        sleep(1)
    }
    func swipeDown(_ title: String) {
        let bar = app.navigationBars[title]
        for _ in 0..<3 where bar.exists {
            bar.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)), withVelocity: .fast, thenHoldForDuration: 0)
            sleep(1)
        }
        XCTAssertFalse(bar.exists, "swiped away")
    }
    /// The sheet opens halfway: pull it up, so all of it shows.
    func pullUp(_ title: String) {
        app.navigationBars[title].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)), withVelocity: .default, thenHoldForDuration: 0.1)
        sleep(1)
    }
    func says(_ text: String) -> Bool { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch.waitForExistence(timeout: 4) }
    /// Pick a line of the Repeats menu.
    func repeats(_ kind: String) {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Repeats'")).firstMatch.tap(); sleep(1)
        app.buttons[kind].firstMatch.tap(); sleep(1)
    }

    func testSwipeSavesTitle() {
        launch(); open("Halaqah")
        let f = app.textFields["Title"].firstMatch
        f.tap(); f.typeText(" at the masjid"); shot("sheet-typed")
        swipeDown("Halaqah")
        // (Undo stays five seconds: press it first.)
        XCTAssertTrue(says("Saved Halaqah at the masjid")); shot("swiped-saved")
        app.buttons["Undo"].firstMatch.tap(); sleep(1)
        open("Halaqah"); XCTAssertEqual(app.textFields["Title"].firstMatch.value as? String, "Halaqah", "Undo")
        // Cancel saves nothing; nor does a swipe with nothing changed.
        let g = app.textFields["Title"].firstMatch
        g.tap(); g.typeText(" X"); app.buttons["Cancel"].firstMatch.tap()
        XCTAssertFalse(says("Saved")); shot("cancelled")
        open("Halaqah"); swipeDown("Halaqah"); XCTAssertFalse(says("Saved"))
    }

    func testRepeats() {
        launch(); open("Halaqah"); pullUp("Halaqah"); shot("sheet")
        repeats("Every week"); shot("sheet-weekly")
        for d in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] { XCTAssertTrue(app.buttons[d].firstMatch.exists, d) }
        let more = ["Monday", "Thursday"].first { !app.buttons[$0].firstMatch.isSelected }!
        app.buttons[more].firstMatch.tap(); shot("sheet-weekly-two")
        app.buttons["Save"].firstMatch.tap()
        XCTAssertTrue(says("Saved Halaqah"), "a new repeat doesn't ask"); shot("repeat-saved")
        app.buttons["Undo"].firstMatch.tap(); sleep(1)
        open("Halaqah"); pullUp("Halaqah")
        repeats("Every few days"); shot("sheet-days"); repeats("Every month"); shot("sheet-monthly")
        repeats("Doesn't repeat"); shot("sheet-once")
        app.buttons["Cancel"].firstMatch.tap()
    }

    /// Another date for a repeating event, then swiped away: it asks which ones.
    func testDateAsks() {
        launch(); open("Halaqah"); pullUp("Halaqah")
        app.datePickers.firstMatch.tap(); sleep(1); shot("date-open")
        // The day after the one it's on, or the one before at a month's end.
        let want = Calendar.current.date(byAdding: .day, value: 2, to: Date())!, onIt = Calendar.current.date(byAdding: .day, value: 1, to: Date())!
        let d = Calendar.current.isDate(want, equalTo: onIt, toGranularity: .month) ? want : Calendar.current.date(byAdding: .day, value: -1, to: onIt)!
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US"); f.dateFormat = "EEEE, MMMM d"
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", f.string(from: d))).firstMatch.tap(); sleep(1)
        shot("date-picked")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.97)).tap(); sleep(1)
        swipeDown("Halaqah")
        let ask = app.alerts.firstMatch
        XCTAssertTrue(ask.waitForExistence(timeout: 4), "it asks"); shot("date-asks")
        XCTAssertTrue(ask.buttons["Just this one"].exists && ask.buttons["All of them"].exists)
        ask.buttons["Just this one"].tap(); sleep(1); shot("date-moved")
    }

    func testClass() {
        launch()
        // In the afternoon the hours open past it: scroll back up.
        for _ in 0..<2 { app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.42)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.75)), withVelocity: .default, thenHoldForDuration: 0.2) }
        sleep(1)
        open("ICS 33 lecture"); pullUp("ICS 33 lecture"); shot("class")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Repeats'")).firstMatch.exists, "a class's repeat is the laptop's")
        XCTAssertTrue(app.datePickers.firstMatch.exists)
        swipeDown("ICS 33 lecture"); XCTAssertFalse(says("Saved"))
    }

    func testNewEvent() {
        launch(["-shotNewEvent", "YES"])
        XCTAssertTrue(app.navigationBars["New event"].waitForExistence(timeout: 5))
        // (It takes the keyboard by itself, but not always before the first letter here.)
        app.textFields["Title"].firstMatch.tap(); app.textFields["Title"].firstMatch.typeText("Tennis")
        app.navigationBars["New event"].swipeUp(); app.swipeUp(); sleep(1)
        repeats("Every week"); shot("new-weekly")
        for d in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] where !app.buttons[d].firstMatch.isSelected { app.buttons[d].firstMatch.tap() }
        shot("new-all-days")
        app.buttons["Add"].firstMatch.tap()
        XCTAssertTrue(says("Added Tennis")); sleep(1); shot("new-added")
    }
    func launch(_ more: [String]) { launch(days: 1, more) }
}
