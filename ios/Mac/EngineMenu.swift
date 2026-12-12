// The engine's menu bar menu, for now just its state: who's signed in, when it last synced, how
// many are left today, and its switches. The real menu (timer, Up next, quick add) comes next.
import SwiftUI

struct EngineMenu: View {
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    @Environment(\.openWindow) private var openWindow
    /// Re-read when the menu opens, so the login switch and times are current.
    @State private var opened = Date()

    var body: some View {
        if !sync.configured {
            Text("Not set up: no Supabase settings in this build")
        } else if let email = sync.email {
            Text("Signed in as \(email)")
            Text(statusLine)
            Text("\(store.leftToday) left today")
        } else {
            Text(sync.ready ? "Not signed in" : "Starting…")
        }
        Divider()
        if sync.configured && sync.userId == nil {
            Button("Sign In…") { showSignIn() }
        }
        Button("Sync Now") { Task { await sync.sync() } }
            .disabled(sync.userId == nil)
        Button("Open Planner") { openPlanner() }
        Toggle("Open at Login", isOn: Binding(get: { LoginItem.isOn }, set: { LoginItem.set($0) }))
        if LoginItem.needsApproval {
            Button("Allow in Login Items…") { SMAppServiceSettings.open() }
        }
        Divider()
        if sync.userId != nil {
            Button("Sign Out") { Task { await sync.signOut() } }
        }
        Button("Quit Planner Engine") { NSApp.terminate(nil) }
            .keyboardShortcut("q")
    }

    private var statusLine: String {
        switch sync.status {
        case .syncing: return "Syncing…"
        case .offline: return "Offline: changes sync when you're back online"
        case .error(let m): return "Sync problem: \(m)"
        case .local: return "Not syncing"
        case .synced:
            guard let t = sync.lastSynced else { return "Synced" }
            if Date().timeIntervalSince(t) < 60 { return "Synced just now" }
            return "Synced " + RelativeDateTimeFormatter().localizedString(for: t, relativeTo: Date())
        }
    }

    private func showSignIn() {
        openWindow(id: "signin")
        NSApp.activate()
    }

    /// The Electron app (desktop/), by its bundle id.
    private func openPlanner() {
        guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "io.circlepulse.planner.desktop") else { return }
        NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
    }
}

/// System Settings, at Login Items, when macOS wants you to allow the engine there.
enum SMAppServiceSettings {
    static func open() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.LoginItems-Settings.extension") { NSWorkspace.shared.open(url) }
    }
}

/// Sign in with the same email and password as the laptop and phone.
struct EngineSignIn: View {
    @Environment(SyncService.self) private var sync
    @Environment(\.dismiss) private var dismiss
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Sign in to Planner").font(.title2.bold())
            Text("Use the same account as on the laptop and phone. The engine keeps your tasks synced in the background, for the menu bar, notifications and widgets.")
                .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            TextField("Email", text: $email).textContentType(.username)
            SecureField("Password", text: $password).textContentType(.password)
                .onSubmit(signIn)
            if let error { Text(error).font(.callout).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true) }
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button(busy ? "Signing In…" : "Sign In", action: signIn)
                    .keyboardShortcut(.defaultAction)
                    .disabled(busy || email.isEmpty || password.isEmpty)
            }
        }
        .textFieldStyle(.roundedBorder)
        .padding(20)
        .frame(width: 360)
        .onChange(of: sync.userId) { _, id in if id != nil { dismiss() } }
    }

    private func signIn() {
        guard !email.isEmpty, !password.isEmpty, !busy else { return }
        busy = true; error = nil
        Task {
            do { try await sync.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password) }
            catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
