import XCTest

/// Temporary: films drags from the task card, with different holds.
final class DragLab: XCTestCase {
    var app: XCUIApplication!
    override func setUp() { continueAfterFailure = true }
    func note(_ s: String) {
        let u = URL(fileURLWithPath: "/tmp/plannerdrag/trace.log")
        let line = Data(("\(Date().timeIntervalSince1970) TEST \(s)\n").utf8)
        if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(line); try? h.close() } else { try? line.write(to: u) }
    }
    func launch(_ detent: String) {
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotDetent", detent]
        app.launch(); sleep(4)
    }
    /// The task's row in the card: the lowest of its texts on screen that can be pressed.
    func row(_ title: String) -> XCUIElement? {
        for _ in 0..<4 {
            let all = app.collectionViews.staticTexts.matching(NSPredicate(format: "label == %@", title)).allElementsBoundByIndex
            if let e = all.last(where: { $0.isHittable }) { return e }
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)).press(forDuration: 0.02, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65)), withVelocity: .default, thenHoldForDuration: 0.1)
            sleep(1)
        }
        return nil
    }
    func drag(_ title: String, hold: Double, v: XCUIGestureVelocity = .slow, y: Double = 0.4) {
        guard let r = row(title) else { note("no row \(title)"); XCTFail("no row \(title)"); return }
        note("drag \(title) hold \(hold)")
        r.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: hold, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: y)), withVelocity: v, thenHoldForDuration: 1.5)
        let ok = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Blocked'")).firstMatch.waitForExistence(timeout: 2)
        note("dropped: \(ok)")
        sleep(1)
        if !ok { app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.97)).tap(); sleep(1) }
    }
    func testHolds() {
        for h in [0.4, 0.55, 0.7, 0.9, 1.5] { launch("medium"); drag("Call home", hold: h) }
    }
    func testFast() {
        for h in [0.55, 0.7, 1.0] { launch("medium"); drag("Call home", hold: h, v: .fast) }
    }
    func testRunOfTasks() {
        launch("medium")
        for (i, t) in ["Fiqh: review lesson 8", "Anki", "Call home", "Read ch. 3", "Buy notebook"].enumerated() { drag(t, hold: 0.6, y: 0.3 + 0.07 * Double(i)) }
    }
    func testLarge() {
        launch("large")
        for t in ["Final Paper", "Anki", "Call home"] { drag(t, hold: 0.6) }
    }
}
