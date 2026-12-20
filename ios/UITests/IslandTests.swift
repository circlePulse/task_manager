import XCTest

/// The collapsed Dynamic Island while a timer runs, the app in the background (TimerAttributes,
/// CompactTime). Screenshots land in /tmp/plannerisland; look at the island's right side.
final class IslandTests: XCTestCase {
    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerisland")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    func island(_ args: [String], _ name: String) {
        let app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES"] + args
        app.launch()
        sleep(4)
        XCUIDevice.shared.press(.home)
        sleep(4)
        shot(name)
    }

    /// A plain timer 26 min 20 s in: hours:minutes, "0:26".
    func testTimerPastTenMinutes() { island(["-shotTimerFree", "YES", "-shotTimerAgo", "1580"], "timer-26m") }
    /// A plain timer 3 minutes in: minutes:seconds, "3:00".
    func testTimerUnderTenMinutes() { island(["-shotTimerFree", "YES", "-shotTimerAgo", "180"], "timer-3m") }
    /// A pomodoro 5 minutes in (20 left): "0:20".
    func testPomodoro() { island(["-shotTimer", "t1", "-shotTimerAgo", "300"], "pomodoro-20m-left") }
    /// A pomodoro just started (25:00 → "0:24").
    func testPomodoroFresh() { island(["-shotTimer", "t1"], "pomodoro-fresh") }
    /// A pomodoro 22 minutes in (3 left): minutes:seconds, "2:59".
    func testPomodoroLastMinutes() { island(["-shotTimer", "t1", "-shotTimerAgo", "1320"], "pomodoro-3m-left") }
}
