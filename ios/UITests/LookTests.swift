import XCTest

/// Temporary: pictures of the date as a button, three ways. Goes when Omar has reacted.
final class LookTests: XCTestCase {
    func testLooks() {
        let dir = URL(fileURLWithPath: "/tmp/plannerlooks")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        for look in ["1", "2", "3"] {
            for (name, more) in [("day", []), ("open", ["-shotMonth", "YES"]), ("wed", ["-shotDayOffset", "2"]), ("week", ["-shotWeek", "YES"])] as [(String, [String])] {
                let app = XCUIApplication()
                app.launchArguments = ["-shotSample", "YES", "-shotDetent", "small", "-stripFolded", "YES", "-dateLook", look] + more
                app.launch(); sleep(4)
                try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent("\(name)-\(look).png"))
                app.terminate()
            }
        }
    }
}
