import XCTest

/// Search results that open things, "Pick a day…", names and archived spaces, tasks that rolled
/// over, a repeating task's usual time, and "Referenced by". Run like DragTests; screenshots land in
/// /tmp/plannergaps.
final class GapTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannergaps")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }
    func launch(_ more: [String]) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotGaps", "YES"] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(4)
    }
    func text(_ start: String) -> XCUIElement { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch }
    func button(_ start: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch }
    /// Scrolls the list (or page) up until this shows.
    func reveal(_ e: XCUIElement, from y: Double = 0.8) {
        for _ in 0..<8 where !(e.exists && e.isHittable) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: y)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: y - 0.3)), withVelocity: .default, thenHoldForDuration: 0.2)
            usleep(600_000)
        }
    }

    /// A row of the results (its title and details), past the keyboard.
    func result(_ words: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch }
    func openResult(_ words: String) {
        if app.buttons["Continue"].exists { app.buttons["Continue"].tap(); sleep(1) }
        app.buttons["Hide keyboard"].firstMatch.tap(); sleep(1)
        reveal(result(words)); shot("results-" + words.filter(\.isLetter))
        result(words).tap(); sleep(3)
    }

    // MARK: Search

    func testSearchFinishedAndClass() {
        launch(["-shotDetent", "large", "-shotQuery", "read ch 2"])
        XCTAssertTrue(text("Read ch. 2").waitForExistence(timeout: 4), "a finished task is found")
        XCTAssertTrue(app.staticTexts["FINISHED"].exists); shot("search-finished")
        text("Read ch. 2").tap(); sleep(2)
        XCTAssertTrue(app.staticTexts["NOTES"].exists, "its page opens"); shot("search-finished-open")
    }
    func testSearchClass() {
        launch(["-shotDetent", "large", "-shotQuery", "fiqh"]); shot("search-class")
        openResult("· fiqh"); shot("search-class-open")
        XCTAssertTrue(app.navigationBars["Fiqh class"].exists, "its next meeting opens")
    }
    func testSearchEvent() {
        launch(["-shotDetent", "large", "-shotQuery", "dentist"])
        XCTAssertTrue(app.staticTexts["EVENTS"].waitForExistence(timeout: 4)); shot("search-event")
        // The sample's dentist is always two days ahead.
        let day = DateFormatter(); day.locale = Locale(identifier: "en_US"); day.dateFormat = "MMM d"
        openResult(day.string(from: Calendar.current.date(byAdding: .day, value: 2, to: .now)!)); shot("search-event-open")
        XCTAssertTrue(app.navigationBars["Dentist"].exists, "its sheet opens")
    }
    func testSearchFarEvent() {
        launch(["-shotDetent", "large", "-shotQuery", "dentist check"])
        XCTAssertTrue(text("Dentist check-up").waitForExistence(timeout: 4))
        text("Dentist check-up").tap(); sleep(3); shot("search-far-open")
        app.swipeDown(velocity: .fast); sleep(2); shot("search-far-day")
    }
    func testSearchFromMore() {
        launch(["-shotTab", "2"])
        button("Search, add").tap(); sleep(2)
        app.typeText("dentist"); sleep(1); shot("more-search")
        openResult("Dentist, "); shot("more-search-open")
        XCTAssertFalse(app.navigationBars["More"].exists, "More is out of the way")
        XCTAssertTrue(app.navigationBars["Dentist"].exists, "the event's sheet opens")
    }

    // MARK: Names, and archived ones

    func testNames() {
        launch(["-shotTab", "2"])
        XCTAssertTrue(button("My week").exists); XCTAssertFalse(button("Routine").exists); shot("more")
        button("My week").tap(); sleep(2); shot("my-week")
        XCTAssertTrue(app.navigationBars["My week"].exists)
    }
    func testArchived() {
        launch(["-shotDetent", "large"]); shot("card")
        XCTAssertTrue(app.buttons["Institute"].firstMatch.exists, "the space filter"); XCTAssertFalse(app.buttons["Old job"].exists, "without archived ones")
        let head = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH[c] 'repeating'")).firstMatch
        reveal(head); shot("repeating"); XCTAssertTrue(head.exists)
    }
    func testArchivedOnPage() {
        launch(["-shotTask", "t4"])
        button("SPACE").tap(); sleep(1); shot("page-spaces")
        XCTAssertTrue(app.buttons["Institute"].firstMatch.exists); XCTAssertFalse(app.buttons["Old job"].exists)
        button("CLASS").tap(); sleep(1); shot("page-classes")
        XCTAssertFalse(app.buttons["Chem 1A"].exists)
    }

    // MARK: Pick a day

    func testPickADay() {
        launch(["-shotDetent", "large"])
        let row = text("Pick up parcel"); reveal(row, from: 0.75)
        row.press(forDuration: 1.2); sleep(1); shot("hold-menu")
        button("Pick a day").tap(); sleep(2); shot("pick-a-day")
        app.buttons["Move"].firstMatch.tap(); sleep(1); shot("picked")
        XCTAssertFalse(app.buttons["Move"].exists, "the picker closes")
    }

    // MARK: Rolled over

    func testRolledOver() {
        launch(["-shotDetent", "large"])
        let note = button("2 tasks have rolled over"); reveal(note, from: 0.75)
        XCTAssertTrue(note.exists); shot("rolled-list")
        note.tap(); sleep(2); shot("rolled-review")
        app.buttons["Pick a day…"].firstMatch.tap(); sleep(2); shot("rolled-pick")
        app.buttons["Cancel"].firstMatch.tap(); sleep(1)
        app.buttons["Tomorrow"].firstMatch.tap(); sleep(1); shot("rolled-one-left")
        XCTAssertTrue(app.buttons["Undo"].firstMatch.exists, "with Undo")
        app.buttons["Back to Inbox"].firstMatch.tap(); sleep(2); shot("rolled-none-left")
        XCTAssertFalse(app.navigationBars["Rolled over for days"].exists, "it closes with none left")
    }
    func testRolledAllThenUndo() {
        launch(["-shotDetent", "large"])
        let note = button("2 tasks have rolled over"); reveal(note, from: 0.75); note.tap(); sleep(2)
        button("Move all 2").tap(); sleep(2); shot("rolled-all")
        app.buttons["Undo"].firstMatch.tap(); sleep(2)
        XCTAssertTrue(button("2 tasks have rolled over").exists, "Undo brings them back"); shot("rolled-undone")
    }

    // MARK: Usual time

    func testUsualTime() {
        launch(["-shotTask", "t2", "-shotSchedule", "YES"])
        let set = app.buttons["Set a time"].firstMatch; reveal(set, from: 0.75); shot("usual-none")
        XCTAssertTrue(set.exists); set.tap(); sleep(1); shot("usual-set")
        XCTAssertTrue(app.buttons["No usual time"].exists, "a time, a length and None")
        button("How long").tap(); sleep(1); shot("usual-length")
        app.buttons["1h"].firstMatch.tap(); sleep(1); shot("usual-hour")
        XCTAssertTrue(app.buttons["How long: 1h"].exists)
        // Another time, on the picker's wheels.
        app.datePickers.firstMatch.tap(); sleep(1); shot("usual-wheels")
        app.pickerWheels.firstMatch.adjust(toPickerWheelValue: "7"); sleep(3); shot("usual-wheeled")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.95)).tap(); sleep(1); shot("usual-seven")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'at 7:00'")).firstMatch.exists, "Schedule says the new time")
        app.buttons["No usual time"].tap(); sleep(1); shot("usual-cleared")
        XCTAssertTrue(app.buttons["Set a time"].exists)
        app.buttons["Undo"].firstMatch.tap(); sleep(1); shot("usual-undone")
        XCTAssertTrue(app.buttons["How long: 1h"].exists, "Undo sets it again")
    }

    // MARK: Referenced by

    /// A task opened from another's page, and one opened on its own, both show their notes.
    func testNotesShow() {
        let see = NSPredicate(format: "label CONTAINS 'See'")
        launch(["-shotTask", "g1"])
        XCTAssertTrue(app.webViews.staticTexts.matching(see).firstMatch.waitForExistence(timeout: 20), "opened on its own"); sleep(1); shot("notes-alone")
        launch(["-shotTask", "t4"])
        sleep(3); reveal(button("Pick up parcel"), from: 0.75)
        app.swipeUp(); sleep(1); shot("referenced-rows")
        button("Pick up parcel").tap()
        XCTAssertTrue(app.webViews.staticTexts.matching(see).firstMatch.waitForExistence(timeout: 20), "opened from another"); sleep(1); shot("notes-switched")
    }

    func testReferencedBy() {
        launch(["-shotTask", "t4"])
        let head = app.staticTexts["REFERENCED BY"]; sleep(3); reveal(button("Pick up parcel"), from: 0.75); sleep(1); shot("referenced-by")
        XCTAssertTrue(head.exists); XCTAssertTrue(button("Pick up parcel").exists); XCTAssertTrue(button("Read ch. 2").exists)
        button("Pick up parcel").tap(); sleep(6); shot("referenced-open")
        XCTAssertFalse(app.staticTexts["REFERENCED BY"].exists, "the other task's page opens")
    }
}
