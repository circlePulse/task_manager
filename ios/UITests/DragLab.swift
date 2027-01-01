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
    func launch(_ detent: String, fix: String) {
        app = XCUIApplication()
        note("== fix \(fix)")
        app.launchArguments = ["-shotSample", "YES", "-shotDetent", detent, "-dragFix", fix]
        app.launch(); sleep(4)
    }
    /// The task's row in the card: the lowest of its texts on screen that can be pressed.
    func row(_ title: String) -> XCUIElement? {
        for _ in 0..<4 {
            let all = app.collectionViews.staticTexts.matching(NSPredicate(format: "label == %@", title)).allElementsBoundByIndex
            if let e = all.last(where: { $0.isHittable && $0.frame.midY > app.frame.height * 0.5 }) { return e }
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
        note("dropped: \(ok)"); XCTAssertTrue(ok, "\(title) dropped")
        sleep(1)
        if !ok { app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.97)).tap(); sleep(1) }
    }
    /// Holds a task without moving: does its menu open?
    func hold(_ title: String, _ what: String) {
        guard let r = row(title) else { note("no row \(title)"); XCTFail("no row"); return }
        note("hold \(title), \(what)")
        r.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 1.3)
        let ok = app.buttons["Open task"].waitForExistence(timeout: 2)
        note("MENU \(what): \(ok)"); XCTAssertTrue(ok, "menu of \(title), \(what)")
    }
    /// The menu on the first hold after a drag; each launch ends there.
    func menu(_ fix: String) { launch("medium", fix: fix); drag("Call home", hold: 0.55, y: 0.38); sleep(2); hold("Call home", "fix '\(fix)'") }
    /// The same task dragged three times.
    func again(_ fix: String) { launch("medium", fix: fix); for y in [0.38, 0.44, 0.5] { drag("Call home", hold: 0.55, y: y); sleep(1) } }
    func testMenu1None() { menu("0") }
    func testMenu2P() { menu("P") }
    func testMenu3R() { menu("R") }
    func testMenu4PR() { menu("PR") }
    func testAgain1None() { again("0") }
    func testAgain2P() { again("P") }
    func testAgain3R() { again("R") }
    /// Held first, its menu closed, then dragged.
    func testHeldFirst() {
        launch("medium", fix: "RM"); hold("Call home", "before"); app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.06)).tap(); sleep(2)
        drag("Call home", hold: 0.55, y: 0.38)
    }
}
