// The Mac engine: the iPhone app's sync, data and day rules, running in the background on the Mac.
// No window of its own and no Dock icon, just a menu bar icon; the Electron app (../desktop) stays
// the window. It signs in once, keeps a live synced copy of everything, and starts at login.
// The menu bar, notifications and widgets are built on top of it (see EngineMenu.swift).
import SwiftUI
import ServiceManagement

@main
struct PlannerEngineApp: App {
    @NSApplicationDelegateAdaptor(EngineDelegate.self) private var delegate
    @State private var store = Store.shared
    @State private var sync = SyncService.shared

    var body: some Scene {
        MenuBarExtra {
            EngineMenu().environment(store).environment(sync)
        } label: {
            Image(systemName: "calendar.badge.checkmark")
        }
        // Sign in: shown by itself on the first launch (nothing synced yet), else from the menu.
        Window("Sign in to Planner", id: "signin") {
            EngineSignIn().environment(sync)
        }
        .windowResizability(.contentSize)
        .defaultLaunchBehavior(Store.shared.records.userId == nil && SyncService.shared.configured ? .presented : .suppressed)
    }
}

/// Starts syncing, keeps it fresh (after sleep, and every few minutes in case the live connection
/// dropped), registers to open at login, and runs the shared rule checks when asked to.
final class EngineDelegate: NSObject, NSApplicationDelegate {
    private var timer: Timer?

    @MainActor func applicationDidFinishLaunching(_ note: Notification) {
        if runChecks() { exit(0) }
        let store = Store.shared, sync = SyncService.shared
        sync.start(store.records)
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in await SyncService.shared.sync() }
        }
        timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { _ in
            Task { @MainActor in await SyncService.shared.sync() }
        }
        LoginItem.registerOnce()
    }

    /// The same checks the iPhone runs against spec/fixtures (launch with -checkDays <path>,
    /// -checkFixtures <path>, -checkReminders <path>): each prints its results and exits.
    @MainActor private func runChecks() -> Bool {
        let d = UserDefaults.standard
        var ran = false
        if let f = d.string(forKey: "checkFixtures") { checkQuickAddFixtures(f); ran = true }
        if let f = d.string(forKey: "checkReminders") { checkReminderFixtures(f); ran = true }
        if let f = d.string(forKey: "checkDays") { checkDayFixtures(f); ran = true }
        return ran
    }
}

/// Opening at login, through macOS's own list (System Settings → General → Login Items).
@MainActor enum LoginItem {
    static var isOn: Bool { SMAppService.mainApp.status == .enabled }
    static var needsApproval: Bool { SMAppService.mainApp.status == .requiresApproval }

    static func set(_ on: Bool) {
        do { if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } }
        catch { NSLog("Planner Engine: login item: \(error)") }
    }

    /// On by default: turned on at the first launch; after that it's whatever you chose.
    static func registerOnce() {
        guard !UserDefaults.standard.bool(forKey: "loginItemSet") else { return }
        UserDefaults.standard.set(true, forKey: "loginItemSet")
        set(true)
    }
}
