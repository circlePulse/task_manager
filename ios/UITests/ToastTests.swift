import XCTest

/// Swiping a message away (ToastSwipe.swift), at the top of the screen and above the card, and its
/// buttons, which must still take a tap. Run like DragTests; screenshots land in /tmp/plannertoast.
final class ToastTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannertoast")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    var message: XCUIElement { app.staticTexts["Blocked Final Paper"].firstMatch }
    func pressed(_ what: String) -> Bool { app.staticTexts["Pressed \(what)"].firstMatch.waitForExistence(timeout: 1.5) }

    /// The app with a message showing for `seconds`.
    func launch(_ place: String, two: Bool = false, seconds: Int = 60) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotDetent", "small", "-toastPlace", place, "-shotToastFor", String(seconds), "-shotToastTwo", two ? "YES" : "NO"]
        app.launch()
        XCTAssertTrue(message.waitForExistence(timeout: 12), "the message shows")
        usleep(600_000)
    }
    /// From `e` (the message's words unless given) by this much. Slow ones stop before letting go.
    func swipe(_ dx: CGFloat, _ dy: CGFloat, on e: XCUIElement? = nil, slow: Bool = false, hold: TimeInterval = 0.4) {
        let from = (e ?? message).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: dx, dy: dy)), withVelocity: slow ? .slow : .fast, thenHoldForDuration: slow ? hold : 0)
    }
    func left(_ how: String) { XCTAssertTrue(message.waitForNonExistence(timeout: 1.5), "\(how) sends it off"); XCTAssertFalse(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Pressed'")).firstMatch.exists, "\(how) presses nothing") }
    func stayed(_ how: String) { sleep(1); XCTAssertTrue(message.exists && message.isHittable, "\(how) springs back") }

    /// Off to either side, and off its own edge; not the other way, and not for a small slow drag.
    func ways(_ place: String, off: CGFloat) {
        launch(place); shot("\(place)-0")
        let was = message.frame
        swipe(45, 0, slow: true); stayed("a small slow drag")
        swipe(0, -off * 120); stayed("the other way")
        XCTAssertEqual(message.frame.midX, was.midX, accuracy: 1, "back in its place"); XCTAssertEqual(message.frame.midY, was.midY, accuracy: 1)
        shot("\(place)-1-back")
        swipe(130, 0); left("a flick right")
        launch(place); swipe(-130, 0); left("a flick left")
        launch(place); swipe(0, off * 60); left("a flick off its edge")
        launch(place); swipe(170, 0, slow: true); left("a slow drag far enough")
    }
    func testTop() { ways("top", off: -1) }
    func testAboveCard() { ways("card", off: 1) }

    /// The buttons: a tap presses, also after a swipe that sprang back; a swipe that starts on one doesn't.
    func buttons(_ place: String) {
        launch(place); app.buttons["Undo"].firstMatch.tap(); XCTAssertTrue(pressed("Undo"), "Undo takes a tap")
        launch(place); swipe(45, 0, slow: true); stayed("a small slow drag"); app.buttons["Undo"].firstMatch.tap(); XCTAssertTrue(pressed("Undo"), "and after it sprang back")
        launch(place); swipe(-150, 0, on: app.buttons["Undo"].firstMatch); left("a flick from Undo")
        launch(place); swipe(-30, 0, on: app.buttons["Undo"].firstMatch, slow: true); stayed("a small drag from Undo"); XCTAssertFalse(pressed("Undo"), "nothing pressed")
        launch(place, two: true); shot("\(place)-two"); app.buttons["Block those too"].firstMatch.tap(); XCTAssertTrue(pressed("the other"), "the second button takes a tap")
        launch(place, two: true); app.buttons["Undo"].firstMatch.tap(); XCTAssertTrue(pressed("Undo"), "Undo beside it too")
        launch(place, two: true); swipe(150, 0, on: app.buttons["Block those too"].firstMatch); left("a flick from the second button")
    }
    func testTopButtons() { buttons("top") }
    func testAboveCardButtons() { buttons("card") }

    /// Its time stands still under a finger, then runs on.
    func testHeld() {
        launch("top", seconds: 9)
        swipe(40, 0, slow: true, hold: 10)
        XCTAssertTrue(message.exists, "held past its time, it's still there"); shot("held")
        XCTAssertTrue(message.waitForNonExistence(timeout: 10), "let go, it goes by itself")
    }
}
