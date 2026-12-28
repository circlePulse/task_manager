import XCTest

/// Tables and dividers in the notes (NotesPanel.swift, src/embed/TableTools.tsx), on sample data. Run
/// like DragTests; screenshots land in /tmp/plannernotes.
final class NotesTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannernotes")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }
    /// Words in the notes (the text itself: the whole editor has them all as its value).
    func words(_ s: String) -> XCUIElement { app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch }
    func button(_ s: String) -> XCUIElement { app.webViews.buttons[s].firstMatch }
    var add: XCUIElement { app.buttons["Add to the notes"].firstMatch }
    func square(_ c: Int, _ r: Int) -> XCUIElement { app.buttons["Table, \(c) by \(r)"].firstMatch }
    /// The keyboard's keys: there or not (iOS says "not hittable" of keys that do work).
    var keyboard: XCUIElement { app.keyboards.keys.firstMatch }
    /// Press a key as a finger would.
    func press(_ k: String) { app.keyboards.keys.matching(NSPredicate(format: "label ==[c] %@", k)).firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }

    override func setUp() {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-shotTask", "t1", "-shotDetent", "large"]
        app.launch()
        let start = words("Mencius and Xunzi")
        XCTAssertTrue(start.waitForExistence(timeout: 25))
        app.swipeUp()
        start.tap()
        XCTAssertTrue(add.waitForExistence(timeout: 15), "the bar shows"); sleep(1)
    }

    func testPanel() {
        let bar = add.frame
        shot("1-bar"); add.tap(); sleep(1); shot("2-panel")
        XCTAssertTrue(square(1, 1).exists && app.buttons["Divider"].firstMatch.exists, "the panel is up")
        XCTAssertFalse(keyboard.exists, "in the keyboard's place")
        XCTAssertEqual(add.frame.midY, bar.midY, accuracy: 2, "the bar hasn't moved")
        app.buttons["Show keyboard"].firstMatch.tap(); sleep(1)
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8), "the keyboard button brings it back")
        add.tap(); sleep(1); words("Kongzi").tap(); sleep(1); shot("3-tapped-notes")
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8), "so does a tap in the notes")
        add.tap(); sleep(1); words("Kongzi").tap(); sleep(1)
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8), "and one where the cursor already was")
        // Let go well outside the squares: nothing's added.
        add.tap(); sleep(1)
        square(2, 2).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: add.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)))
        sleep(1); XCTAssertFalse(button("Add a row").exists, "no table")
    }

    func testDivider() {
        add.tap(); sleep(1); app.buttons["Divider"].firstMatch.tap(); sleep(1)
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8), "the keyboard is back")
        app.typeText("Under it "); press("z"); sleep(1); shot("4-divider")
        XCTAssertTrue(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Under it z'")).firstMatch.waitForExistence(timeout: 8), "its keys work")
        let above = words("Mencius and Xunzi").frame, below = words("Under it").frame
        XCTAssertTrue(words("Under it").exists && below.minY > above.minY + 20, "typing goes on under the divider")
    }

    func testTable() {
        add.tap(); sleep(1)
        let to = square(3, 4).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        square(1, 1).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.5)
        sleep(1)
        XCTAssertTrue(button("Add a row").exists, "the table and its buttons show")
        app.typeText("School"); sleep(1); shot("5-table")
        XCTAssertTrue(words("School").exists, "typing goes in its first box")
        let was = button("Add a row").frame.minY
        button("Add a row").tap(); sleep(1); app.typeText("Last row"); sleep(1); shot("6-row-added")
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8), "the keyboard stays")
        XCTAssertGreaterThan(button("Add a row").frame.width, 100); XCTAssertNotEqual(button("Add a row").frame.minY, was)
        button("Add a column").tap(); sleep(1); shot("7-column-added")
        button("Row options").tap(); sleep(1); shot("8-row-menu")
        app.webViews.descendants(matching: .any)["Delete row"].firstMatch.tap(); sleep(1); shot("9-row-deleted")
        XCTAssertFalse(words("Last row").exists, "the row is gone")
        button("Column options").tap(); sleep(1); shot("10-column-menu")
        app.webViews.descendants(matching: .any)["Insert column left"].firstMatch.tap(); sleep(1); shot("11-column-left")
        app.buttons["Hide keyboard"].firstMatch.tap(); sleep(1); shot("12-done")
        XCTAssertFalse(button("Add a row").exists, "its buttons go when you stop writing")
    }
}
