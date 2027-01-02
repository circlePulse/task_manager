import XCTest

/// Space colours on the calendar, in the lists and on a task's page, in light and dark mode, and
/// custom days longer than a week in My week. Screenshots land in /tmp/plannercolors
/// (TEST_RUNNER_SHOTS names another folder).
final class SpaceColorTests: XCTestCase {
    var app: XCUIApplication!
    let folder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["SHOTS"] ?? "/tmp/plannercolors")
    func shot(_ name: String) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent(name + ".png"))
    }
    func launch(_ more: [String], dark: Bool) {
        XCUIDevice.shared.appearance = dark ? .dark : .light
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES"] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(3)
    }
    override func tearDown() { XCUIDevice.shared.appearance = .light }

    func testColors() {
        for dark in [true, false] {
            let mode = dark ? "dark" : "light"
            launch(["-shotFocusNotes", "YES", "-shotTimer", "t4", "-shotDetent", "small"], dark: dark); shot("\(mode)-day")
            launch(["-shotTimer", "t4", "-shotDetent", "large"], dark: dark); shot("\(mode)-list")
            launch(["-shotWeek", "YES", "-shotDetent", "small"], dark: dark); shot("\(mode)-week")
            launch(["-shotTask", "t4"], dark: dark); shot("\(mode)-task")
            launch(["-shotWidgets", "YES", "-shotMedium", "YES"], dark: dark); shot("\(mode)-widget")
            launch(["-shotWidgets", "YES", "-shotLive", "YES"], dark: dark); shot("\(mode)-live")
        }
    }

    func testLongDates() {
        launch(["-shotLongDates", "YES", "-shotTab", "2"], dark: false)
        app.buttons["My week"].firstMatch.tap(); sleep(1)
        app.buttons["Ramadan"].firstMatch.tap(); sleep(1); shot("long-dates")
        let row = { (day: String) in self.app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", day)).firstMatch }
        let was = row("Wed").label
        XCTAssertTrue(row("Tue").label.contains("10"), "a row for each weekday")
        row("Tue").tap(); sleep(1)
        XCTAssertTrue(app.navigationBars["Tuesday"].exists, "the weekday's editor")
        app.buttons["Remove these hours"].firstMatch.tap(); sleep(1)
        app.navigationBars["Tuesday"].buttons["Done"].tap(); sleep(2); shot("long-dates-after")
        XCTAssertTrue(row("Tue").label.contains("—"), "its hours are gone: \(row("Tue").label)")
        XCTAssertEqual(row("Wed").label, was, "the other weekdays stay")
    }
}
