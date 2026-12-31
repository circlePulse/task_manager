import XCTest

/// The timer's Live Activity, tapped as a finger would with the app in the background: Pause, Resume
/// and Done, in the opened Dynamic Island and on the Lock Screen. Screenshots land in /tmp/plannerlive.
/// To see how it moves, record the simulator meanwhile (`xcrun simctl io <device> recordVideo`).
final class LiveActivityTests: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerlive")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    private func button(_ name: String) -> XCUIElement {
        springboard.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] %@", name)).firstMatch
    }

    private func start(_ args: [String]) {
        let app = XCUIApplication()
        app.launchArguments = args
        app.launch()
        let allow = springboard.buttons["Allow"].firstMatch
        if allow.waitForExistence(timeout: 6) { allow.tap() }
        sleep(6)
        XCUIDevice.shared.press(.home)
        sleep(3)
    }

    private func openIsland() {
        for _ in 0..<3 {
            springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.035)).press(forDuration: 1.2)
            if button("Pause").waitForExistence(timeout: 5) { break }
        }
        sleep(1)
    }

    /// The timer itself paused (the words above its title say so), not only the button.
    private var paused: XCUIElement {
        springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'PAUSED'")).firstMatch
    }

    /// Pauses and resumes, then Done takes it away. Known to fail in the cloud's simulators (Dec 30):
    /// the buttons change, but iOS there rarely passes the tap on to the app, with the plain buttons
    /// before these too. On an iPhone the timer follows.
    private func press(_ name: String) {
        XCTAssert(button("Pause").waitForExistence(timeout: 5), "Pause"); shot("\(name)-1-running")
        button("Pause").tap()
        XCTAssert(button("Resume").waitForExistence(timeout: 5), "paused: it offers Resume"); XCTAssert(paused.waitForExistence(timeout: 15), "the timer pauses"); shot("\(name)-2-paused")
        button("Resume").tap()
        XCTAssert(button("Pause").waitForExistence(timeout: 5), "running again: it offers Pause"); XCTAssert(paused.waitForNonExistence(timeout: 15), "the timer runs again"); shot("\(name)-3-running")
        // Three quick taps: paused at the end, and it stays so.
        for n in ["Pause", "Resume", "Pause"] { button(n).tap() }
        sleep(3); shot("\(name)-4-quick")
        XCTAssert(button("Resume").exists, "paused after three quick taps")
        button("Done").tap()
        XCTAssert(button("Done").waitForNonExistence(timeout: 6), "Done takes it away"); shot("\(name)-5-done")
    }

    func testIslandTimer() { start(["-shotSample", "YES", "-shotTimerFree", "YES", "-shotTimerAgo", "1580"]); openIsland(); press("timer") }
    func testIslandPomodoro() { start(["-shotSample", "YES", "-shotTimer", "t1", "-shotTimerAgo", "300"]); openIsland(); press("pomodoro") }

    func testLockScreen() {
        start(["-shotSample", "YES", "-shotTimer", "t1", "-shotTimerAgo", "300"])
        let lock = NSSelectorFromString("pressLockButton")
        XCUIDevice.shared.perform(lock); sleep(2)
        XCUIDevice.shared.perform(lock); sleep(3)
        // iOS asks once whether to go on showing a new app's Live Activities, over the buttons.
        let allow = springboard.buttons["Allow"].firstMatch
        if allow.exists { allow.tap(); sleep(2) }
        press("lock")
    }
}
