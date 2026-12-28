import XCTest

/// Files in notes (NoteFiles.swift): opening one attached on the laptop, attaching a photo and a file,
/// with no connection too, and one the cloud won't take. Needs FakeCloud/server.py running (it says how)
/// and two files in the simulator's On My iPhone, "Lab notes.txt" and "Huge scan.pdf" (over 5 MB);
/// skipped without them. Screenshots land in /tmp/plannerfiles.
final class FilesTests: XCTestCase {
    var app: XCUIApplication!
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func shot(_ name: String) {
        let dir = URL(fileURLWithPath: "/tmp/plannerfiles")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
    }

    // MARK: The stand-in cloud

    struct State: Decodable { struct File: Decodable { var name: String, path: String }; var files: [String: Int]; var attachments: [File] }
    @discardableResult func cloud(_ what: String) -> Data? {
        var out: Data?
        let done = expectation(description: what)
        URLSession(configuration: .ephemeral).dataTask(with: URL(string: "https://localhost:8443/_\(what)")!) { d, _, _ in out = d; done.fulfill() }.resume()
        wait(for: [done], timeout: 30)
        return out
    }
    var state: State? { cloud("state").flatMap { try? JSONDecoder().decode(State.self, from: $0) } }
    /// Where the cloud's record says a file is, once it's as `ok` wants it.
    func path(of name: String, within: Int = 15, _ ok: (String) -> Bool) -> String? {
        for _ in 0..<within { if let p = state?.attachments.last(where: { $0.name.contains(name) })?.path, ok(p) { return p }; sleep(1) }
        return state?.attachments.last(where: { $0.name.contains(name) })?.path
    }

    // MARK: The page

    func launch() {
        app = XCUIApplication()
        app.launchArguments = ["-shotTask", "cloud1", "-shotDetent", "large"]
        app.launch()
        let mail = app.textFields["Email"].firstMatch
        if mail.waitForExistence(timeout: 15) {
            mail.tap(); mail.typeText("test@example.com")
            app.secureTextFields["Password"].firstMatch.tap(); app.secureTextFields["Password"].firstMatch.typeText("made-up\n")
            for w in [springboard, app!] { let b = w.buttons["Not Now"].firstMatch; if b.waitForExistence(timeout: 3) { b.tap(); break } }
            _ = mail.waitForNonExistence(timeout: 10)
            sleep(2)
            app.terminate(); app.launch()
        }
        let allow = springboard.buttons["Allow"].firstMatch
        if allow.waitForExistence(timeout: 2) { allow.tap() }
        XCTAssertTrue(card("الطهارة").waitForExistence(timeout: 25), "the laptop's file is in the notes")
    }
    func card(_ name: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch }
    /// Any text on screen, in the viewer too.
    func sees(_ text: String, _ t: TimeInterval = 25) -> Bool { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)).firstMatch.waitForExistence(timeout: t) }
    var viewerDone: XCUIElement { app.navigationBars.buttons.matching(NSPredicate(format: "label IN {'Done', 'Close', 'close'}")).firstMatch }
    func attach(_ what: String) {
        let add = app.buttons["Add to the notes"].firstMatch
        if !add.exists { card("Write here").tap() }
        XCTAssertTrue(add.waitForExistence(timeout: 15), "the bar has the + button")
        add.tap(); sleep(1)
        shot("bar-\(what)")
        app.buttons[what].firstMatch.tap(); sleep(3)
    }
    func pickFile(_ name: String) {
        attach("File")
        // The picker is another app's: on a busy Mac it takes a while to come up.
        let up = app.tabBars.buttons["Browse"].firstMatch.waitForExistence(timeout: 40); sleep(1); shot("picker-\(name)")
        XCTAssertTrue(up, "the Files picker opens")
        let file = app.cells.matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
        if !file.waitForExistence(timeout: 4) {
            app.tabBars.buttons["Browse"].firstMatch.tap(); sleep(1)
            let mine = app.cells.matching(NSPredicate(format: "label CONTAINS 'On My iPhone'")).firstMatch
            if mine.waitForExistence(timeout: 15) { mine.tap(); sleep(1) }
        }
        shot("picker-\(name)-2")
        XCTAssertTrue(file.waitForExistence(timeout: 15), "\(name) is in Files")
        file.tap(); sleep(1)
        let open = app.buttons["Open"].firstMatch
        if open.exists && open.isEnabled { open.tap() }
        XCTAssertTrue(app.buttons["Close"].firstMatch.waitForExistence(timeout: 15))
    }

    override func setUpWithError() throws {
        continueAfterFailure = true
        guard cloud("up") != nil else { throw XCTSkip("FakeCloud/server.py isn't running") }
    }

    /// The laptop's file: fetched, shown, and there again with no connection.
    func test1Open() {
        launch(); shot("1-notes")
        card("الطهارة").tap()
        XCTAssertTrue(sees("Opened from the cloud"), "the file shows"); shot("1-open")
        XCTAssertFalse(app.buttons["Markup"].exists, "no marking up")
        viewerDone.tap(); sleep(1)
        cloud("down")
        card("الطهارة").tap()
        XCTAssertTrue(sees("Opened from the cloud"), "and again with no connection")
        cloud("up")
    }

    func test2Photo() {
        launch()
        attach("Photo or video")
        let photo = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo'")).firstMatch
        XCTAssertTrue(photo.waitForExistence(timeout: 45), "the photos show"); shot("2-photos"); photo.tap(); sleep(1)
        app.buttons["Add"].firstMatch.tap()
        XCTAssertTrue(card(".jp").waitForExistence(timeout: 40), "the photo's card is in the notes"); sleep(1); shot("2-card")
        let p = path(of: ".jp") { !$0.hasPrefix("local/") }
        XCTAssertNotNil(p.flatMap { state?.files[$0] }, "it's in the cloud, where its record says (\(p ?? "no record"))")
        card(".jp").tap()
        XCTAssertTrue(viewerDone.waitForExistence(timeout: 25), "it opens"); sleep(1); shot("2-open"); viewerDone.tap()
    }

    /// Attached with no connection: there at once, opens, and goes to the cloud when it's back.
    func test3Offline() {
        launch(); cloud("down")
        pickFile("Lab notes")
        XCTAssertTrue(card("Lab notes").waitForExistence(timeout: 15), "its card is in the notes"); shot("3-card")
        card("Lab notes").tap()
        XCTAssertTrue(sees("Buffers and titration"), "it opens from the phone"); shot("3-open"); viewerDone.tap(); sleep(1)
        XCTAssertNil(state?.attachments.last { $0.name.contains("Lab notes") }, "nothing reached the cloud")
        cloud("up")
        XCUIDevice.shared.press(.home); sleep(2); app.activate()
        let p = path(of: "Lab notes") { !$0.hasPrefix("local/") }
        XCTAssertNotNil(p.flatMap { state?.files[$0] }, "sent once it's back (\(p ?? "no record"))")
        card("Lab notes").tap(); XCTAssertTrue(sees("Buffers and titration"), "and still opens"); viewerDone.tap(); sleep(1)
        app.terminate(); launch()
        XCTAssertTrue(card("Lab notes").exists && card(".jp").exists, "the notes kept both cards"); shot("3-after")
    }

    func test4TooBig() {
        launch()
        pickFile("Huge scan")
        XCTAssertTrue(sees("too big to sync"), "it says so"); shot("4-too-big")
        XCTAssertEqual(path(of: "Huge scan", within: 3) { _ in true }?.hasPrefix("local/"), true, "and its record says it's only here")
    }

    // TEMPORARY: what the photo viewer shows, each way of opening it.
    func test0Viewer() {
        launch()
        if !card(".jp").exists {
            attach("Photo or video")
            let photo = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo'")).firstMatch
            XCTAssertTrue(photo.waitForExistence(timeout: 60)); photo.tap(); sleep(1)
            app.buttons["Add"].firstMatch.tap(); XCTAssertTrue(card(".jp").waitForExistence(timeout: 40)); sleep(3)
        }
        for way in ["plain", "nav", "sheet", "over", "edit"] {
            app.terminate()
            app.launchArguments = ["-shotTask", "cloud1", "-shotDetent", "large", "-tryViewer", way]; app.launch()
            XCTAssertTrue(card(".jp").waitForExistence(timeout: 30)); sleep(2)
            card(".jp").tap(); sleep(6); shot("v-\(way)-1")
            try? app.debugDescription.write(toFile: "/tmp/plannerfiles/v-\(way).txt", atomically: true, encoding: .utf8)
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(2); shot("v-\(way)-2")
            try? app.debugDescription.write(toFile: "/tmp/plannerfiles/v-\(way)-tapped.txt", atomically: true, encoding: .utf8)
            app.swipeDown(); sleep(2); shot("v-\(way)-3")
        }
    }
}
