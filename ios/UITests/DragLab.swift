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
    func testList() {
        launch("medium")
        for (i, t) in ["Call home", "Anki", "Read ch. 3", "Call home", "Final Paper", "Compile sources", "Call home", "Anki"].enumerated() { drag(t, hold: 0.55, y: 0.35 + 0.03 * Double(i)) }
    }
    func testLarge() {
        launch("large")
        for t in ["Call home", "Read ch. 3", "Compile sources", "Call home"] { drag(t, hold: 0.7) }
    }
    /// Blocks and events already on the calendar, moved.
    func testMoves() {
        app = XCUIApplication(); app.launchArguments = ["-shotSample", "YES", "-shotDetent", "small"]; app.launch(); sleep(4)
        for (t, y) in [("Final Paper", 0.35), ("Juma", 0.6), ("Read ch. 3", 0.5)] {
            let all = app.staticTexts.matching(NSPredicate(format: "label == %@", t)).allElementsBoundByIndex.filter { $0.isHittable && $0.frame.minY > 200 }
            guard let e = all.last else { note("no block \(t)"); continue }
            note("move \(t)")
            e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.55, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: y)), withVelocity: .slow, thenHoldForDuration: 1)
            sleep(2)
        }
    }
}
