// Planner's window in the native Mac app: the web app's own build (the repository's dist/, bundled
// as Resources/dist), shown in WebKit and served from planner://app/ as the Electron app does, so it
// works offline and syncs as in the browser. This replaces what desktop/main.cjs does for Electron:
// the window with its buttons in the app's top bar, dragging by the top bar, links opening in the
// browser, the Dock number, reminders while it's open, downloads and choosing files.
import AppKit
import WebKit
import UniformTypeIdentifiers
import UserNotifications

@MainActor final class MainWindow: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, WKDownloadDelegate {
    static let shared = MainWindow()

    private var window: NSWindow?
    private var web: PlannerWebView?
    /// A task to open once the page has loaded.
    private var pendingTask: String?
    private var loaded = false

    var isOpen: Bool { window?.isVisible == true }

    /// Brings the window up (making it first if needed), and opens a task in it if given.
    func show(task: String? = nil) {
        if window == nil { make() }
        NSApp.setActivationPolicy(.regular)
        // The Dock icon was away (menu bar only): its number goes with it, so put it back.
        DispatchQueue.main.async { self.applyBadge() }
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate()
        if let task {
            open(task)
            // Just added here (the quick box)? Sent up at once, so the page, which syncs on its own, gets it.
            if !Store.shared.records.pending(limit: 1).isEmpty { Task { await SyncService.shared.sync() } }
        }
    }

    private func open(_ id: String) {
        guard loaded, let web else { pendingTask = id; return }
        let js = "window.__plannerOpenTask && window.__plannerOpenTask(\(jsString(id)))"
        web.evaluateJavaScript(js)
    }

    // MARK: Making it

    private func make() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebFiles(), forURLScheme: "planner")
        let ucc = WKUserContentController()
        ucc.add(self, name: "planner")
        ucc.addScriptMessageHandler(self, contentWorld: .page, name: "plannerReply")
        ucc.addUserScript(WKUserScript(source: Self.bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = ucc
        config.preferences.isElementFullscreenEnabled = true

        let web = PlannerWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsMagnification = false
        web.underPageBackgroundColor = Self.background
        #if DEBUG
        web.isInspectable = true
        #endif
        self.web = web

        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 860),
                         styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                         backing: .buffered, defer: false)
        w.title = "Planner"
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent = true
        w.minSize = NSSize(width: 900, height: 600)
        w.backgroundColor = Self.background
        w.isReleasedWhenClosed = false
        w.delegate = self
        w.contentView = web
        // Its size and place, kept between launches by macOS.
        if !w.setFrameUsingName("PlannerMain") { w.center() }
        w.setFrameAutosaveName("PlannerMain")
        window = w
        placeButtons()
        Self.checkSpellingWhileTyping(web)
        web.load(URLRequest(url: URL(string: "planner://app/")!))
    }

    static let background = NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0x12 / 255, green: 0x12 / 255, blue: 0x12 / 255, alpha: 1) : NSColor(srgbRed: 0xFC / 255, green: 0xFC / 255, blue: 0xFC / 255, alpha: 1) }

    /// The window's buttons inside the app's 52 pt top bar, 16 pt in, centred (as Electron's
    /// trafficLightPosition did). macOS puts them back on some changes, so this runs after those.
    private func placeButtons() {
        guard let w = window, !w.styleMask.contains(.fullScreen),
              let close = w.standardWindowButton(.closeButton), let mini = w.standardWindowButton(.miniaturizeButton),
              let zoom = w.standardWindowButton(.zoomButton), let bar = close.superview, let container = bar.superview else { return }
        let h: CGFloat = 52
        var c = container.frame
        c.size.height = h
        c.origin.y = w.frame.height - h
        container.frame = c
        for (i, b) in [close, mini, zoom].enumerated() {
            var f = b.frame
            f.origin.x = 16 + CGFloat(i) * 20
            f.origin.y = (h - f.height) / 2
            b.frame = f
        }
    }
    func windowDidResize(_ n: Notification) { placeButtons() }
    func windowDidExitFullScreen(_ n: Notification) { placeButtons() }
    func windowDidBecomeKey(_ n: Notification) { placeButtons() }

    /// Closed: the app goes back to the menu bar only (no Dock icon). The page stays loaded, so
    /// opening it again is instant.
    func windowWillClose(_ n: Notification) { NSApp.setActivationPolicy(.accessory) }

    // MARK: The Dock number

    /// The page's count ("N left today"), or the engine's until the page has sent one.
    private var pageBadge: Int?
    private var engineBadge = 0
    func engineCount(_ n: Int) { engineBadge = SyncService.shared.userId == nil ? 0 : n; if pageBadge == nil { applyBadge() } }
    private func applyBadge() {
        let n = pageBadge ?? engineBadge
        NSApp.dockTile.badgeLabel = n > 0 ? String(min(n, 999)) : nil
        NSApp.dockTile.display()
    }

    // MARK: The page's side (window.plannerApp, as desktop/preload.cjs gives Electron)

    private static let bridge = """
    (() => {
      const post = (m) => window.webkit.messageHandlers.planner.postMessage(m);
      let openTask = null;
      window.plannerApp = {
        setBadge: (n) => post({ type: 'badge', n: Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0 }),
        notify: (title, body, taskId, silent) => post({ type: 'notify', title: String(title).slice(0, 200), body: String(body ?? '').slice(0, 500), taskId: taskId ? String(taskId) : '', silent: !!silent }),
        // A pomodoro phase ended: its sound (PhaseSound.swift).
        phaseEnded: (startedAt) => post({ type: 'phaseEnded', startedAt: String(startedAt ?? '') }),
        onOpenTask: (fn) => { openTask = fn; },
        // Settings → Menu bar: this Mac's menu bar choices (MenuBarPrefs in EnginePanel.swift).
        // macOS's permission for notifications: 'granted', 'denied' or 'default' (not asked yet).
        notifyPermission: () => window.webkit.messageHandlers.plannerReply.postMessage({ type: 'notifyPermission' }),
        requestNotify: () => window.webkit.messageHandlers.plannerReply.postMessage({ type: 'notifyRequest' }),
        openNotifySettings: () => post({ type: 'notifySettings' }),
        menuBar: {
          get: () => window.webkit.messageHandlers.plannerReply.postMessage({ type: 'menuBarGet' }),
          set: (patch) => window.webkit.messageHandlers.plannerReply.postMessage({ type: 'menuBarSet', patch }),
        },
      };
      window.__plannerOpenTask = (id) => { if (openTask) openTask(id); };
      document.documentElement.classList.add('mac-app');
      // Like a Mac app (and the Electron app): UI text isn't selectable, only what you type in or
      // read (fields, notes); and a scroll that reaches its end stops there, without the whole
      // page bouncing.
      const st = document.createElement('style');
      st.textContent = `html, body { overscroll-behavior: none; }
        * { overscroll-behavior: none; -webkit-user-select: none; user-select: none; }
        input, textarea, select, [contenteditable], [contenteditable] *, .ProseMirror, .ProseMirror *, .selectable, .selectable * { -webkit-user-select: text; user-select: text; }`;
      document.documentElement.appendChild(st);
      // Electron's drag areas: the top bar moves the window (double-click zooms it); its controls don't.
      const noDrag = 'button, a, input, select, textarea, [role="button"], [contenteditable], .menu, .crumb-pop, .date-pop';
      document.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || document.querySelector('.scrim')) return;
        const t = e.target instanceof Element ? e.target : null;
        if (!t || !t.closest('.topbar') || t.closest(noDrag)) return;
        post({ type: e.detail === 2 ? 'zoom' : 'drag' });
      }, true);
    })();
    """

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any], let type = d["type"] as? String else { return }
        switch type {
        case "badge":
            pageBadge = (d["n"] as? NSNumber)?.intValue ?? 0
            applyBadge()
        case "notifySettings": MacNotify.openSettings()
        case "notify":
            MacNotify.show(title: d["title"] as? String ?? "", body: d["body"] as? String ?? "", taskId: d["taskId"] as? String ?? "", silent: (d["silent"] as? NSNumber)?.boolValue ?? false)
        case "phaseEnded": PhaseSound.ended(Stamp.parse(d["startedAt"] as? String) ?? Date())
        case "drag":
            if let e = web?.lastMouseDown { window?.performDrag(with: e) }
        case "zoom":
            window?.performZoom(nil)
        default: break
        }
    }

    /// Questions the page waits on (window.plannerApp.menuBar).
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) async -> (Any?, String?) {
        guard let d = m.body as? [String: Any], let type = d["type"] as? String else { return (nil, "bad message") }
        switch type {
        case "notifyPermission": return (await MacNotify.permission(), nil)
        case "notifyRequest": return (await MacNotify.request(), nil)
        case "menuBarGet": return (MenuBarPrefs.current(), nil)
        case "menuBarSet":
            MenuBarPrefs.apply(d["patch"] as? [String: Any] ?? [:])
            return (MenuBarPrefs.current(), nil)
        default: return (nil, "unknown message")
        }
    }

    /// Opens the window on a Settings section (the menu bar panel's Settings…).
    func showSettings(_ section: String) {
        show()
        let js = "window.dispatchEvent(new CustomEvent('planner-open-settings', { detail: \(jsString(section)) }))"
        if loaded { web?.evaluateJavaScript(js) } else { pendingJS = js }
    }
    private var pendingJS: String?

    // MARK: Loading, links and downloads

    func webView(_ w: WKWebView, didFinish nav: WKNavigation!) {
        loaded = true
        if let id = pendingTask { pendingTask = nil; open(id) }
        if let js = pendingJS { pendingJS = nil; w.evaluateJavaScript(js) }
    }

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        if action.shouldPerformDownload { return .download }
        guard let url = action.request.url else { return .cancel }
        if url.scheme == "planner" || url.scheme == "blob" || url.scheme == "about" || url.scheme == "data" { return .allow }
        // Other sites open in the browser, not in the app.
        NSWorkspace.shared.open(url)
        return .cancel
    }

    func webView(_ w: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        response.canShowMIMEType ? .allow : .download
    }

    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    /// window.open: another site opens in the browser; a file of the page's own (a blob: link, an
    /// attachment) is saved to Downloads and opened.
    func webView(_ w: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if url.scheme == "blob" || url.scheme == "data" {
            openAfterDownload = true
            w.startDownload(using: action.request) { $0.delegate = self }
        } else {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    /// Choosing a file (an attachment, a backup to restore, a calendar to import).
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        panel.canChooseDirectories = p.allowsDirectories
        guard let win = window else { return panel.runModal() == .OK ? panel.urls : nil }
        return await panel.beginSheetModal(for: win) == .OK ? panel.urls : nil
    }

    private var openAfterDownload = false
    private var downloads: [ObjectIdentifier: URL] = [:]

    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String) async -> URL? {
        let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let base = (name as NSString).deletingPathExtension, ext = (name as NSString).pathExtension
        var url = dir.appendingPathComponent(name)
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = dir.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)"); n += 1
        }
        downloads[ObjectIdentifier(d)] = url
        return url
    }

    func downloadDidFinish(_ d: WKDownload) {
        guard let url = downloads.removeValue(forKey: ObjectIdentifier(d)) else { return }
        if openAfterDownload { openAfterDownload = false; NSWorkspace.shared.open(url) }
        else { NSWorkspace.shared.activateFileViewerSelecting([url]) }
    }

    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) { downloads.removeValue(forKey: ObjectIdentifier(d)) }
}

/// WebKit's own Edit → Spelling choices, which WKWebView has but doesn't declare.
@objc private protocol SpellChecking {
    var isContinuousSpellCheckingEnabled: Bool { get }
    func toggleContinuousSpellChecking(_ sender: Any?)
}

extension MainWindow {
    /// Red underlines under misspelled words, as in Safari and the Electron app (off by default in
    /// an app's web view; right-click suggestions work either way).
    static func checkSpellingWhileTyping(_ web: WKWebView) {
        let o = web as AnyObject
        guard o.responds(to: #selector(SpellChecking.toggleContinuousSpellChecking(_:))) else { return }
        if o.isContinuousSpellCheckingEnabled != true { o.toggleContinuousSpellChecking(nil) }
    }
}

/// Remembers the mouse-down that a top-bar drag starts from (the page asks for the drag a moment later).
final class PlannerWebView: WKWebView {
    private(set) var lastMouseDown: NSEvent?
    override func mouseDown(with e: NSEvent) { lastMouseDown = e; super.mouseDown(with: e) }
}

/// The web app's files from the bundled build; any path that isn't a file is the app (index.html).
final class WebFiles: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.resourceURL!.appendingPathComponent("dist")

    func webView(_ w: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var file = root.appendingPathComponent(url.path.removingPercentEncoding ?? url.path)
        var isDir: ObjCBool = false
        if !file.standardizedFileURL.path.hasPrefix(root.standardizedFileURL.path) || !FileManager.default.fileExists(atPath: file.path, isDirectory: &isDir) || isDir.boolValue {
            file = root.appendingPathComponent("index.html")
        }
        guard let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": mime, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ w: WKWebView, stop task: any WKURLSchemeTask) {}
}

/// Reminders the page sends while the window is open (as Electron showed them): macOS's own
/// notifications; clicking one opens its task.
@MainActor enum MacNotify {
    static let delegate = Delegate()
    static func show(title: String, body: String, taskId: String, silent: Bool = false) {
        let c = UNUserNotificationCenter.current()
        c.delegate = delegate
        Task {
            if await c.notificationSettings().authorizationStatus == .notDetermined {
                _ = try? await c.requestAuthorization(options: [.alert, .sound, .badge])
            }
            let content = UNMutableNotificationContent()
            content.title = title; content.body = body; content.sound = silent ? nil : .default
            if !taskId.isEmpty { content.userInfo = ["taskId": taskId] }
            try? await c.add(UNNotificationRequest(identifier: "web.\(UUID().uuidString)", content: content, trigger: nil))
        }
    }
    /// macOS's answer so far, as the web's Notification.permission says it.
    static func permission() async -> String {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: return "granted"
        case .denied: return "denied"
        default: return "default"
        }
    }
    /// Ask macOS (it asks once; after that it answers as it was told). Until an app has asked, it
    /// isn't listed in System Settings → Notifications at all.
    static func request() async -> String {
        UNUserNotificationCenter.current().delegate = delegate
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        return await permission()
    }
    /// System Settings at this app's notifications.
    static func openSettings() {
        let id = Bundle.main.bundleIdentifier ?? ""
        if let u = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(id)") { NSWorkspace.shared.open(u) }
    }

    final class Delegate: NSObject, UNUserNotificationCenterDelegate {
        func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .sound, .list] }
        func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async {
            let id = r.notification.request.content.userInfo["taskId"] as? String
            await MainActor.run { MainWindow.shared.show(task: id?.isEmpty == false ? id : nil) }
        }
    }
}

/// A string as a JavaScript literal.
func jsString(_ s: String) -> String {
    let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
    let json = String(decoding: data, as: UTF8.self)
    return String(json.dropFirst().dropLast())
}
