import XCTest

/// Pictures of the mock-ups (CalMocks.swift). Not a check; goes when Omar has picked.
final class MockTests: XCTestCase {
    func testMocks() {
        let dir = URL(fileURLWithPath: "/tmp/plannermocks")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        for name in ["goA", "goAw", "goB", "goBw", "goC", "goCo", "rzA1", "rzA2", "rzB1", "rzB2", "rzC1", "rzC2"] {
            let app = XCUIApplication()
            app.launchArguments = ["-shotSample", "YES", "-mock", name, "-stripFolded", "NO", "-shotZoom", "60"]
            app.launch(); sleep(3)
            if name == "rzB1" { app.staticTexts["Workout"].firstMatch.press(forDuration: 1.2); sleep(1) }
            try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
            app.terminate()
        }
    }
}
