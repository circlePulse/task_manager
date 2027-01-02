import XCTest

/// The iPhone as one of two devices on a made-up account: scripts/timer-devices.cjs (IPHONE=1) says
/// what to do next, works the web app itself and checks the result, so this only presses buttons.
/// Skipped when it isn't running. To run it, in the simulator only:
///   make a certificate and trust it in the simulator (FakeCloud/server.py says how; that server isn't
///   needed), SUPABASE_HOST = localhost:8443 in Config/Supabase.xcconfig, then start
///   VITE_SUPABASE_URL=http://localhost:8444 VITE_SUPABASE_ANON_KEY=x npx vite --port 5180
///   IPHONE=1 CERT=cert.pem KEY=key.pem OUT=<folder> node scripts/timer-devices.cjs
/// and this test. Pictures land in /tmp/plannerdevices.
final class DevicesTests: XCTestCase {
    let app = XCUIApplication()
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    struct Step: Decodable { var id: Int?; var `do`: String? }
    func cloud(_ path: String) -> Data? {
        var out: Data?
        let done = expectation(description: path)
        URLSession(configuration: .ephemeral).dataTask(with: URL(string: "https://localhost:8443/_\(path)")!) { d, _, _ in out = d; done.fulfill() }.resume()
        wait(for: [done], timeout: 30)
        return out
    }

    func open() {
        if app.state == .runningBackground || app.state == .runningBackgroundSuspended { app.activate(); return }
        app.launchArguments = ["-shotTab", "1", "-shotDetent", "large"]
        app.launch()
        let mail = app.textFields["Email"].firstMatch
        if mail.waitForExistence(timeout: signedIn ? 1 : 15) {
            mail.tap(); mail.typeText("iphone@example.com")
            let pass = app.secureTextFields["Password"].firstMatch
            pass.tap(); pass.typeText("made-up\n")
            for w in [springboard, app] { let b = w.buttons["Not Now"].firstMatch; if b.waitForExistence(timeout: 3) { b.tap(); break } }
            _ = mail.waitForNonExistence(timeout: 10); sleep(2)
            app.terminate(); app.launch()
            let allow = springboard.buttons["Allow"].firstMatch
            if allow.waitForExistence(timeout: 3) { allow.tap() }
        }
        signedIn = true
    }
    var signedIn = false

    /// What the Timer screen says: "Focusing 2/4", "Break", "Paused" or "no timer".
    func label() -> String {
        for (button, says) in [("Skip break", "Break"), ("Resume", "Paused"), ("Pause", "Focusing")] where app.buttons[button].firstMatch.exists {
            let n = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'pomodoro '")).firstMatch
            return says + (n.exists ? " " + n.label : "")
        }
        return "no timer"
    }

    func testFollow() throws {
        guard cloud("next") != nil else { throw XCTSkip("scripts/timer-devices.cjs isn't running") }
        let end = Date().addingTimeInterval(30 * 60)
        while Date() < end {
            guard let d = cloud("next") else { return }   // It's gone: finished, or stopped.
            guard let s = try? JSONDecoder().decode(Step.self, from: d), let id = s.id, let what = s.do else { usleep(300_000); continue }
            var said = "ok"
            switch what {
            case "open": open()
            case "quit": app.terminate()
            case "home": XCUIDevice.shared.press(.home)
            case "label": said = label()
            case "done": break
            default:
                let (verb, name) = (what.prefix { $0 != ":" }, String(what.drop { $0 != ":" }.dropFirst()))
                if verb == "tap" {
                    let b = app.buttons[name].firstMatch
                    if b.waitForExistence(timeout: 5) { b.tap() } else { said = "no \(name)"; XCTFail("no \(name) button") }
                } else if verb == "shot" {
                    let dir = URL(fileURLWithPath: "/tmp/plannerdevices")
                    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: dir.appendingPathComponent(name + ".png"))
                }
            }
            _ = cloud("did?id=\(id)&said=\(said.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")")
            if what == "done" { return }
        }
    }
}
