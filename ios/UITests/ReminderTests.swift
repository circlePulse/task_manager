import XCTest

/// The reminder that a block is about to start really comes, and doesn't when a timer is already on
/// its task (ReminderChecks.swift). Each waits up to two minutes; screenshots land in /tmp/plannerremind.
final class ReminderTests: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerremind")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    /// Sets up the block, leaves for the Home Screen, and waits for its banner.
    private func banner(_ title: String, timer: Bool) -> Bool {
        let app = XCUIApplication()
        app.launchArguments = ["-shotBlockReminder", title, "-shotBlockTimer", timer ? "YES" : "NO"]
        app.launch()
        let allow = springboard.buttons["Allow"].firstMatch
        // iOS takes no reminders until its question is answered, and a slow Mac is late to ask it. The
        // block is a minute and a half from the launch, so then it's set up again.
        if allow.waitForExistence(timeout: 40) { allow.tap(); sleep(2); app.terminate(); app.launch() }
        sleep(6)
        shot("\(title)-app")
        XCUIDevice.shared.press(.home)
        let found = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "In 5 min: \(title)")).firstMatch.waitForExistence(timeout: 100)
        shot("\(title)-after")
        return found
    }

    func testComesWithoutATimer() { XCTAssertTrue(banner("Essay", timer: false), "the reminder comes") }
    func testStaysAwayWithATimer() { XCTAssertFalse(banner("Lab report", timer: true), "no reminder for a block already begun") }
}
