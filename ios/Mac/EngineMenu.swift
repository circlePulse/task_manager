// The engine's sign-in window, and the way to its Login Items setting. The menu bar panel itself
// is EnginePanel.swift.
import SwiftUI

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
        if let email = sync.email {
            VStack(alignment: .leading, spacing: 12) {
                Text("Signed in").font(.title2.bold())
                Text("The menu bar, quick box and widgets use \(email).").font(.callout).foregroundStyle(.secondary)
                HStack { Spacer(); Button("Close") { dismiss() }.keyboardShortcut(.defaultAction) }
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
            do {
                try await sync.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password)
                dismiss()
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
