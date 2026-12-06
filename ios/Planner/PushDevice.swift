// Push for the iPhone. The phone schedules its own reminders (Reminders.swift); the server's
// silent push (supabase/functions/notify) only says "something changed on another device", so
// the phone syncs and schedules again even while it's closed. The phone's token, time zone and
// notification choices are saved in the push_devices table (migration 0005).
import Supabase
import SwiftUI
import UserNotifications

@MainActor final class PushDevice {
    static let shared = PushDevice()
    private let tokenKey = "apnsToken"
    var token: String? { UserDefaults.standard.string(forKey: tokenKey) }

    func gotToken(_ data: Data) {
        UserDefaults.standard.set(data.map { String(format: "%02x", $0) }.joined(), forKey: tokenKey)
        update()
    }

    private struct Row: Encodable {
        let token: String
        let platform = "ios"
        let env: String
        let tz: String
        let prefs: NotifyPrefs
        let bundle_id: String
    }

    /// Save this phone's registration (after sign-in, a new token, or a change of choices).
    func update() {
        guard let token, let client = SyncService.shared.client, SyncService.shared.userId != nil else { return }
        #if DEBUG
        let env = "development"
        #else
        let env = "production"
        #endif
        let row = Row(token: token, env: env, tz: TimeZone.current.identifier, prefs: NotifyPrefs.load(), bundle_id: Bundle.main.bundleIdentifier ?? "")
        Task {
            do { try await client.from("push_devices").upsert(row, onConflict: "token").execute() }
            catch { print("push_devices:", error.localizedDescription) }
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = NotificationHandler.shared
        Task { @MainActor in Notifier.registerCategories() }
        // A token comes whether or not notifications are allowed: silent pushes don't need permission.
        app.registerForRemoteNotifications()
        return true
    }

    func application(_ app: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        Task { @MainActor in PushDevice.shared.gotToken(token) }
    }

    func application(_ app: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("push registration failed:", error.localizedDescription)
    }

    /// The server's nudge: another device changed something. Sync, then schedule again.
    func application(_ app: UIApplication, didReceiveRemoteNotification info: [AnyHashable: Any]) async -> UIBackgroundFetchResult {
        await SyncService.shared.sync()
        await Notifier.scheduleNow(Store.shared)
        return .newData
    }
}
