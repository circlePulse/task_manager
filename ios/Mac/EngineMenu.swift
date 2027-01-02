// The engine's sign-in window, and the way to its Login Items setting. The menu bar panel itself
// is EnginePanel.swift.
import SwiftUI

/// System Settings, at Login Items, when macOS wants you to allow the engine there.
enum SMAppServiceSettings {
    static func open() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.LoginItems-Settings.extension") { NSWorkspace.shared.open(url) }
    }
}

/// The sign-in window, opened from the menu bar panel or the quick box (which is no SwiftUI scene,
/// so it couldn't open one).
@MainActor enum SignInWindow {
    private static var window: NSWindow?

    static func show() {
        let w = window ?? make()
        window = w
        w.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }
    /// Gone with what was typed in it: opened again, it starts empty.
    static func close() { window?.close(); window = nil }

    private static func make() -> NSWindow {
        let host = NSHostingController(rootView: EngineSignIn().environment(SyncService.shared))
        host.sizingOptions = .preferredContentSize
        let w = NSWindow(contentViewController: host)
        w.styleMask = [.titled, .closable]
        w.title = "Sign in to Planner"
        w.isReleasedWhenClosed = false
        w.center()
        return w
    }
}

/// Sign in with the same email and password as the laptop and phone.
struct EngineSignIn: View {
    @Environment(SyncService.self) private var sync
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var onEmail: Bool

    var body: some View {
        if let email = sync.email {
            VStack(alignment: .leading, spacing: 12) {
                Text("Signed in").font(.title2.bold())
                Text("The menu bar, quick box and widgets use \(email).").font(.callout).foregroundStyle(.secondary)
                HStack { Spacer(); Button("Close") { SignInWindow.close() }.keyboardShortcut(.defaultAction) }
            }
            .padding(20).frame(width: 360)
        } else {
            form
        }
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Sign in to Planner").font(.title2.bold())
            Text("Use the same account as on the laptop and phone. The engine keeps your tasks synced in the background, for the menu bar, notifications and widgets.")
                .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            TextField("Email", text: $email).textContentType(.username).focused($onEmail)
                .onAppear { onEmail = true }
            SecureField("Password", text: $password).textContentType(.password)
                .onSubmit(signIn)
            if let error { Text(error).font(.callout).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true) }
            HStack {
                Spacer()
                Button("Cancel") { SignInWindow.close() }.keyboardShortcut(.cancelAction)
                Button(busy ? "Signing In…" : "Sign In", action: signIn)
                    .keyboardShortcut(.defaultAction)
                    .disabled(busy || email.isEmpty || password.isEmpty)
            }
        }
        .textFieldStyle(.roundedBorder)
        .padding(20)
        .frame(width: 360)
        .onChange(of: sync.userId) { _, id in if id != nil { SignInWindow.close() } }
    }

    private func signIn() {
        guard !email.isEmpty, !password.isEmpty, !busy else { return }
        busy = true; error = nil
        Task {
            do {
                try await sync.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password)
                SignInWindow.close()
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
