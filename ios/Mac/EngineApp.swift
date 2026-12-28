// Planner for the Mac, native: the web app in its own window (MainWindow.swift), and the engine,
// the iPhone app's sync, data and day rules running in the background on the Mac.
// No window of its own and no Dock icon, just the menu bar (EnginePanel.swift); the Electron app (../desktop) stays
// the window. It signs in once, keeps a live synced copy of everything, and starts at login.
// The menu bar, notifications and widgets are built on top of it (see EngineMenu.swift).
import SwiftUI
import ServiceManagement

@main
struct PlannerEngineApp: App {
    @NSApplicationDelegateAdaptor(EngineDelegate.self) private var delegate
    @State private var store = Store.shared
    @State private var sync = SyncService.shared
    /// Settings → Menu bar: always, only while a timer runs, or never.
    @AppStorage("barShow") private var barShow = "always"

    var body: some Scene {
        MenuBarExtra(isInserted: Binding(get: { barShow == "always" || (barShow == "timer" && store.timerPhase != .idle) }, set: { _ in })) {
            EnginePanel().environment(store).environment(sync)
        } label: {
            EngineLabel().environment(store)
        }
        .menuBarExtraStyle(.window)
        // Sign in: shown by itself on the first launch (nothing synced yet), else from the menu.
        Window("Sign in to Planner", id: "signin") {
            EngineSignIn().environment(sync)
        }
        .windowResizability(.contentSize)
        .defaultLaunchBehavior(.suppressed)
        #if DEBUG
        // -mockLooks YES: the panel's looks side by side over the desktop (LookMock).
        Window("Panel looks", id: "looks") { LookMock().environment(store).environment(sync) }
            .windowStyle(.plain)
            .windowResizability(.contentSize)
            .defaultPosition(.center)
            .defaultLaunchBehavior(UserDefaults.standard.bool(forKey: "mockLooks") ? .presented : .suppressed)
        #endif
    }
}

/// Starts syncing, keeps it fresh (after sleep, and every few minutes in case the live connection
/// dropped), registers to open at login, and runs the shared rule checks when asked to.
final class EngineDelegate: NSObject, NSApplicationDelegate {
    private var timer: Timer?
    private var tick: Timer?
    /// The day the widgets' lists were last written for.
    private var widgetDay = startOfDay(Date())

    /// As the iPhone app does on every change: edits to tasks, blocks, focus hours and the timer's
    /// settings are written back as records (reconcile), so they sync.
    @MainActor private func watch() {
        let s = Store.shared
        withObservationTracking {
            _ = (s.tasks, s.blocks, s.focus, s.dateHours, s.pomodoroLength, s.pomodoroShort, s.pomodoroLong, s.pomodoroEvery, s.pomodoroSound)
            _ = (s.timerPhase, s.timerEnds, s.timerTask, s.events)
        } onChange: {
            Task { @MainActor in
                Store.shared.reconcile()
                MainWindow.shared.engineCount(Store.shared.leftToday)
                AppActions.writeGlance(Store.shared.glance)
                EngineDelegate.noteWidgets()
                SpotlightTasks.refreshSoon()
                self.watch()
            }
        }
    }

    @MainActor func applicationDidFinishLaunching(_ note: Notification) {
        if runChecks() { exit(0) }
        let store = Store.shared, sync = SyncService.shared
        Theme.registerFonts()
        sync.start(store.records)
        store.loadTimer()
        watch()
        // A pomodoro phase that has run out ends (the same way on every device).
        tick = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { _ in
            Task { @MainActor in
                Store.shared.advanceTimer()
                // Boxes ticked and buttons pressed on a Mac widget (if a ping was missed).
                EngineDelegate.drainWidgets()
                // A new day: the widgets' lists are today's, even if nothing has changed.
                if self.widgetDay != startOfDay(Date()) {
                    self.widgetDay = startOfDay(Date())
                    AppActions.writeGlance(Store.shared.glance)
                }
            }
        }
        // A widget's tick or button: done right away (the widget pings; the 5 s tick is the fallback).
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, _, _, _ in
            Task { @MainActor in EngineDelegate.drainWidgets() }
        }, GlanceStore.pingName as CFString, nil, .deliverImmediately)
        // The widgets: what they show, now and whenever the lists change (watch()).
        AppActions.writeGlance(store.glance)
        NotificationCenter.default.addObserver(forName: .plannerOpenTask, object: nil, queue: .main) { n in
            let id = n.object as? String
            Task { @MainActor in MainWindow.shared.show(task: id) }
        }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in await SyncService.shared.sync() }
        }
        timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { _ in
            Task { @MainActor in await SyncService.shared.sync() }
        }
        LoginItem.registerOnce()
        QuickBox.shared.updateShortcut()
        SpotlightTasks.refreshSoon()
        PlannerShortcuts.updateAppShortcutParameters()
        // Opened by you: the window too. Opened at login: just the menu bar.
        NSLog("Planner Native: launched at login: \(launchedAtLogin)")
        if !launchedAtLogin { MainWindow.shared.show() }
    }

    @MainActor func applicationWillFinishLaunching(_ n: Notification) {
        let e = NSAppleEventManager.shared().currentAppleEvent
        launchedAtLogin = e?.eventID == kAEOpenApplication && e?.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue == keyAELaunchedAsLogInItem
        // At login: just the menu bar, no Dock icon.
        if launchedAtLogin { NSApp.setActivationPolicy(.accessory) }
    }
    private var launchedAtLogin = false

    /// Opened again from Finder or the Dock while it's running: the window.
    @MainActor func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool {
        MainWindow.shared.show()
        return false
    }

    /// A Mac widget tapped: planner-native://today or ://timer opens the window, ://task/<id> that task.
    @MainActor func application(_ app: NSApplication, open urls: [URL]) {
        for u in urls where u.scheme == plannerScheme {
            MainWindow.shared.show(task: u.host == "task" && u.pathComponents.count > 1 ? u.lastPathComponent : nil)
        }
    }

    /// Closing the window keeps the app (and the menu bar) running.
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }

    /// What the Mac widgets left: boxes ticked, and Start, Pause or Done pressed.
    @MainActor static func drainWidgets() {
        let s = Store.shared
        var changed = false
        if !GlanceStore.pending().isEmpty { AppActions.applyWidgetTicks(s); changed = true }
        for a in GlanceStore.takeActions() {
            switch a.first {
            case "start" where a.count >= 2: AppActions.start(a[1], mode: a.count > 2 ? a[2] : "stopwatch")
            case "pause": AppActions.pauseOrResume()
            case "finish": AppActions.finish()
            default: continue
            }
            changed = true
        }
        if changed { AppActions.writeGlance(s.glance) }
    }

    /// A line in the app's own folder saying where the widgets' data went (macOS keeps the shared
    /// folder private, so this is how to check it from outside).
    @MainActor static func noteWidgets() {
        let g = Store.shared.glance
        let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)
        let line = "\(Date()) folder: \(folder?.path ?? "none (no app group)") · tasks \(g.tasks.count) · read back \(GlanceStore.read().tasks.count)\n\(GlanceStore.seen())"
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(Bundle.main.bundleIdentifier ?? "io.circlepulse.planner.mac")
        try? line.data(using: .utf8)?.write(to: dir.appendingPathComponent("widgets-status.txt"))
    }

    /// The same checks the iPhone runs against spec/fixtures (launch with -checkDays <path>,
    /// -checkFixtures <path>, -checkReminders <path>, -checkSettle <path>, -checkShares <path>): each prints its results and exits.
    @MainActor private func runChecks() -> Bool {
        let d = UserDefaults.standard
        var ran = false
        if let f = d.string(forKey: "checkFixtures") { checkQuickAddFixtures(f); ran = true }
        if let f = d.string(forKey: "checkReminders") { checkReminderFixtures(f); ran = true }
        if let f = d.string(forKey: "checkDays") { checkDayFixtures(f); ran = true }
        if let f = d.string(forKey: "checkSettle") { checkSettleFixtures(f); ran = true }
        if let f = d.string(forKey: "checkShares") { checkShareFixtures(f); ran = true }
        return ran
    }
}

/// Opening at login, through macOS's own list (System Settings → General → Login Items).
@MainActor enum LoginItem {
    static var isOn: Bool { SMAppService.mainApp.status == .enabled }
    static var needsApproval: Bool { SMAppService.mainApp.status == .requiresApproval }

    static func set(_ on: Bool) {
        do { if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } }
        catch { NSLog("Planner Native: login item: \(error)") }
    }

    /// On by default: turned on at the first launch; after that it's whatever you chose.
    static func registerOnce() {
        // Already on: registered again, so it points at this copy of the app (it may have moved or
        // been renamed since).
        if UserDefaults.standard.bool(forKey: "loginItemSet") { if isOn { set(true) }; return }
        UserDefaults.standard.set(true, forKey: "loginItemSet")
        set(true)
    }
}
