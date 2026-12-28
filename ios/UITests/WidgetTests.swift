import XCTest

/// The real widgets in the simulator: every one in the gallery, by name, then two of them on the
/// Home Screen, each showing its own list. Screenshots land in /tmp/plannerwidgets.
final class WidgetTests: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    /// In the gallery's order (PlannerWidgets.swift).
    private let names = ["Up next", "Next task", "Today", "Up next and Today", "Day strip", "Due soon", "Inbox"]

    private func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerwidgets")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    /// Opens the gallery on Planner's page.
    private func openGallery() {
        XCUIDevice.shared.press(.home)
        sleep(2)
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)).press(forDuration: 2)
        let edit = springboard.buttons["Edit"].firstMatch
        if edit.waitForExistence(timeout: 5) { edit.tap() }
        let add = springboard.buttons["Add Widget"].firstMatch
        XCTAssert(add.waitForExistence(timeout: 5), "Add Widget"); add.tap()
        let search = springboard.searchFields.firstMatch
        XCTAssert(search.waitForExistence(timeout: 15), "the gallery's search"); search.tap()
        search.typeText("Planner")
        sleep(3)
        shot("search")
        let row = springboard.cells.containing(NSPredicate(format: "label CONTAINS 'Planner'")).firstMatch
        if row.exists { row.tap() } else { springboard.staticTexts["Planner"].firstMatch.tap() }
        sleep(4)
    }

    private func shows(_ name: String) -> Bool { springboard.staticTexts[name].firstMatch.exists }

    /// Every widget has its own name in the gallery; Up next and Due soon placed as they come.
    func testGallery() {
        // The app writes its lists for the widgets first.
        let app = XCUIApplication()
        app.launchArguments = ["-shotSample", "YES"]
        app.launch()
        sleep(5)
        for place in ["Up next", "Due soon"] {
            openGallery()
            var seen: [String] = []
            for page in 0..<16 {
                shot("gallery-\(place == "Up next" ? "" : "again-")\(page)")
                seen += names.filter { !seen.contains($0) && shows($0) }
                if place == "Due soon", shows(place) { break }
                if place == "Up next", seen.count == names.count { break }
                springboard.swipeLeft()
                sleep(2)
            }
            print("WIDGET GALLERY: \(seen)")
            if place == "Up next" {
                XCTAssertEqual(Set(seen), Set(names))
                // Back to the first.
                for _ in 0..<16 { springboard.swipeRight() }
                sleep(1)
            }
            let add = springboard.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch
            XCTAssert(add.waitForExistence(timeout: 5), "Add Widget on \(place)"); add.tap()
            sleep(2)
            XCUIDevice.shared.press(.home)
            sleep(3)
        }
        shot("home")
        print(springboard.debugDescription)
    }
}
