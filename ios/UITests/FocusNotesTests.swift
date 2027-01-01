import XCTest

/// Focus hours with a space and a note (FocusBands.swift, MoreView.swift's DayEditor): how they look
/// on the day, a hidden note while adding, and setting them in My week. Screenshots land in
/// /tmp/plannerfocus.
final class FocusNotesTests: XCTestCase {
    var app: XCUIApplication!
    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerfocus")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }
    func launch(_ more: [String]) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotFocusNotes", "YES"] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(3)
    }
    func testOnTheDay() {
        launch(["-shotDetent", "small", "-stripFolded", "YES", "-shotZoom", "44", "-shotDayOffset", "2"])
        shot("day")
        let c = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
        c.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))); sleep(2); shot("day-top")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))); sleep(2)
        let band = app.descendants(matching: .any)["Focus hours: Memorize"].firstMatch
        XCTAssertTrue(band.exists, "the hours say what they're for")
        band.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).tap(); sleep(2)
        shot("adding")
        XCTAssertTrue(app.staticTexts["Memorize"].exists, "a hidden note shows while adding there")
    }
    func testMyWeek() {
        launch(["-shotTab", "2"])
        app.buttons["My week"].firstMatch.tap(); sleep(1); shot("my-week")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Tue")).firstMatch.tap(); sleep(2); shot("editor")
        let last = app.descendants(matching: .any).matching(identifier: "focus-space").element(boundBy: 2)
        last.tap(); sleep(1); shot("spaces")
        app.buttons["Personal"].firstMatch.tap(); sleep(1)
        let note = app.textFields.matching(identifier: "focus-note").element(boundBy: 2)
        note.tap(); note.typeText("Plan the week"); shot("typing")
        app.navigationBars["Tuesday"].buttons["Done"].tap(); sleep(2); shot("my-week-after")
        XCTAssertFalse(app.navigationBars["Tuesday"].exists, "the sheet closed")
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Plan the week")).firstMatch.exists, "the note is saved")
    }
}
