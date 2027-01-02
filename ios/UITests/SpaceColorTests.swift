import XCTest

/// Space colours on the calendar, in the lists and on a task's page, and custom days longer than a
/// week in My week. Screenshots land in /tmp/plannercolors. For dark mode, before running:
/// `simctl ui <device> appearance dark`, then restart the simulator (switching it from a test, or
/// without the restart, left it light), and TEST_RUNNER_MODE=dark.
final class SpaceColorTests: XCTestCase {
    var app: XCUIApplication!
    let folder = URL(fileURLWithPath: "/tmp/plannercolors")
    func shot(_ name: String) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent(name + ".png"))
    }
    func launch(_ more: [String], wait: UInt32 = 3) {
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES"] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(wait)
    }
    /// How bright the page is, in the middle (0 to 1).
    func brightness() -> CGFloat {
        guard let c = XCUIScreen.main.screenshot().image.cgImage, let dot = c.cropping(to: CGRect(x: c.width / 2, y: c.height / 2, width: 4, height: 4)),
              let ctx = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return -1 }
        ctx.draw(dot, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return CGFloat(ctx.data!.load(as: UInt8.self)) / 255
    }

    func testColors() {
        let mode = ProcessInfo.processInfo.environment["MODE"] ?? "light"
        launch(["-shotTask", "t4"], wait: 6); shot("\(mode)-task")
        XCTAssertEqual(brightness() < 0.5, mode == "dark", "the simulator is in \(mode) mode")
        launch(["-shotTimer", "t4", "-shotDetent", "small"]); shot("\(mode)-day")
        launch(["-shotFocusNotes", "YES", "-shotDetent", "small"]); shot("\(mode)-focus")
        launch(["-shotDetent", "large"]); shot("\(mode)-list")
        launch(["-shotWeek", "YES", "-shotDetent", "small"]); shot("\(mode)-week")
        launch(["-shotWidgets", "YES", "-shotMedium", "YES"]); shot("\(mode)-widget")
        launch(["-shotWidgets", "YES", "-shotLive", "YES"]); shot("\(mode)-live")
    }

    func testLongDates() {
        launch(["-shotLongDates", "YES", "-shotTab", "2"])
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
