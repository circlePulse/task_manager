import XCTest

/// Undo in the messages, and the two questions (Ask.swift): finishing a multi-day task with subtasks
/// open, and ticking off a block that's been tracked. Run like DragTests; screenshots land in
/// /tmp/plannerask.
final class AskTests: XCTestCase {
    var app: XCUIApplication!

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerask")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }
    func launch(_ more: [String] = []) {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES", "-foldedGroups", "()", "-openParts", "()"] + more
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 8))
        sleep(3)
    }
    func says(_ text: String) -> Bool { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch.waitForExistence(timeout: 3) }
    func undo() { app.buttons["Undo"].firstMatch.tap(); sleep(1) }
    func box(_ title: String, done: Bool = false) -> XCUIElement { app.buttons["\(done ? "Done" : "Mark done"): \(title)"].firstMatch }

    func testFinishAsks() {
        launch(["-shotDetent", "large"])
        let q = app.alerts["Finish Final Paper?"]
        box("Final Paper").tap()
        XCTAssertTrue(q.waitForExistence(timeout: 3), "the checkbox asks"); shot("finish-asks")
        q.buttons["Cancel"].tap(); sleep(1)
        XCTAssertTrue(box("Final Paper").exists, "Cancel leaves it open")
        box("Final Paper").tap()
        XCTAssertTrue(q.waitForExistence(timeout: 3)); q.buttons["Finish all"].tap()
        XCTAssertTrue(says("Done: Final Paper")); shot("finished")
        XCTAssertTrue(box("Final Paper", done: true).waitForExistence(timeout: 2), "finished")
        undo()
        XCTAssertTrue(box("Final Paper").waitForExistence(timeout: 2), "Undo opens it again")
        XCTAssertFalse(q.exists)
    }

    /// The same question over a task's own page, which a sheet's alert would not show on.
    func testFinishAsksOnItsPage() {
        launch(["-shotTask", "t1"])
        let b = app.buttons["Finish task"].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 5)); b.tap()
        let q = app.alerts["Finish Final Paper?"]
        XCTAssertTrue(q.waitForExistence(timeout: 3), "it asks over the page"); shot("finish-asks-page")
        q.buttons["Finish all"].tap()
        XCTAssertTrue(says("Done: Final Paper"))
    }

    func testBlockAsk() {
        launch(["-shotTracked", "YES", "-shotDetent", "medium"])
        let q = app.alerts.matching(NSPredicate(format: "label BEGINSWITH 'Tick off Read ch. 3'")).firstMatch
        XCTAssertTrue(q.waitForExistence(timeout: 12), "a tracked block is asked about"); shot("tick-off")
        q.buttons["Not yet"].tap()
        XCTAssertFalse(q.waitForExistence(timeout: 11), "Not yet: it isn't asked again")
        launch(["-shotTracked", "YES", "-shotDetent", "medium"])
        XCTAssertTrue(q.waitForExistence(timeout: 12)); q.buttons["Tick it off"].tap()
        XCTAssertTrue(says("Finished Read ch. 3"), "its last block: ticked, and the task with it"); shot("ticked-off")
    }

    func testUndoInTheList() {
        launch(["-shotDetent", "large"])
        let row = app.staticTexts["Call home"].firstMatch
        box("Call home").tap()
        XCTAssertTrue(says("Done: Call home")); shot("undo-done"); undo()
        XCTAssertTrue(box("Call home").waitForExistence(timeout: 2), "Undo: open again")
        row.swipeLeft(); sleep(1)
        app.buttons["Tomorrow"].firstMatch.tap()
        XCTAssertTrue(says("Call home moved")); shot("undo-moved"); undo()
        row.swipeLeft(); sleep(1)
        app.buttons["Delete"].firstMatch.tap()
        XCTAssertTrue(says("Deleted Call home")); shot("undo-deleted"); undo()
        XCTAssertTrue(row.waitForExistence(timeout: 2), "Undo: it's back")
        // Last: looking for a row that's gone can take longer than the message with Undo lasts.
        row.swipeLeft(); sleep(1)
        app.buttons["Delete"].firstMatch.tap()
        XCTAssertTrue(row.waitForNonExistence(timeout: 5), "deleted")
    }
}
