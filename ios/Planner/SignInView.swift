// Signing in, as on the laptop: email and password (the account is made once in the Supabase
// dashboard), or a 6-digit code sent by email. "Use on this device only" skips it.
import SwiftUI

struct SignInView: View {
    @Environment(SyncService.self) private var sync
    @State private var email = ""
    @State private var password = ""
    @State private var code = ""
    @State private var useCode = false
    @State private var codeSent = false
    @State private var busy = false
    @State private var error: String?
    @FocusState private var field: Int?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Planner").font(.system(size: 34, weight: .bold)).foregroundStyle(Theme.ink)
                    Text("Sign in to see your tasks, classes and focus hours from the laptop, and keep them in sync.")
                        .font(.system(size: 15)).foregroundStyle(Theme.muted)
                }
                .padding(.top, 40)
                VStack(spacing: 10) {
                    TextField("Email", text: $email)
                        .textContentType(.username).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($field, equals: 0).submitLabel(.next).onSubmit { field = 1 }
                        .padding(14).background(Theme.field, in: RoundedRectangle(cornerRadius: 12))
                    if !useCode {
                        SecureField("Password", text: $password)
                            .textContentType(.password)
                            .focused($field, equals: 1).submitLabel(.go).onSubmit { Task { await go() } }
                            .padding(14).background(Theme.field, in: RoundedRectangle(cornerRadius: 12))
                    } else if codeSent {
                        TextField("6-digit code", text: $code)
                            .textContentType(.oneTimeCode).keyboardType(.numberPad)
                            .font(.mono(20, .medium))
                            .focused($field, equals: 1)
                            .padding(14).background(Theme.field, in: RoundedRectangle(cornerRadius: 12))
                    }
                }
                if let error { Text(error).font(.system(size: 14)).foregroundStyle(Theme.due) }
                Button { Task { await go() } } label: {
                    HStack { if busy { ProgressView().tint(.white) }; Text(buttonTitle).font(.system(size: 17, weight: .semibold)) }
                        .frame(maxWidth: .infinity).padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent).tint(Theme.btn).disabled(busy || email.isEmpty)
                Button(useCode ? "Use my password instead" : "Email me a code instead") {
                    useCode.toggle(); codeSent = false; code = ""; error = nil
                }
                .font(.system(size: 15)).foregroundStyle(Theme.accentInk)
                Divider().padding(.vertical, 6)
                Button("Use on this device only") { sync.localOnly = true }
                    .font(.system(size: 15)).foregroundStyle(Theme.muted)
                Text("Nothing leaves this phone. You can sign in later from More → Account & sync.")
                    .font(.system(size: 13)).foregroundStyle(Theme.faint)
            }
            .padding(.horizontal, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.bg.ignoresSafeArea())
        .toolbar { ToolbarItemGroup(placement: .keyboard) { Spacer(); HideKeyboardButton() } }
    }

    private var buttonTitle: String { useCode ? (codeSent ? "Sign in" : "Send code") : "Sign in" }

    private func go() async {
        busy = true; error = nil
        defer { busy = false }
        do {
            let e = email.trimmingCharacters(in: .whitespaces)
            if !useCode { try await sync.signIn(email: e, password: password) }
            else if !codeSent { try await sync.sendCode(email: e); codeSent = true; field = 1 }
            else { try await sync.verify(email: e, code: code) }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// More → Account & sync: who's signed in, how sync is going, sync now, sign out.
struct AccountView: View {
    @Environment(SyncService.self) private var sync
    @State private var signingIn = false

    var body: some View {
        List {
            if let email = sync.email {
                Section {
                    LabeledContent("Signed in as", value: email)
                    LabeledContent("Sync", value: statusText)
                    if let t = sync.lastSynced { LabeledContent("Last synced", value: t.formatted(date: .omitted, time: .shortened)) }
                    Button("Sync now") { Task { await sync.sync() } }
                }
                Section { Button("Sign out", role: .destructive) { Task { await sync.signOut() } } }
                    footer: { Text("Signing out keeps what's on this phone until another account signs in.") }
            } else {
                Section {
                    Text(sync.configured ? "Not signed in: everything stays on this phone." : "This build has no sync set up (ios/Config/Supabase.xcconfig).")
                        .foregroundStyle(Theme.muted)
                    if sync.configured { Button("Sign in") { signingIn = true } }
                }
            }
        }
        .navigationTitle("Account & sync")
        .sheet(isPresented: $signingIn) { SignInView().environment(sync) }
        .onChange(of: sync.email) { _, e in if e != nil { signingIn = false } }
    }

    private var statusText: String {
        switch sync.status {
        case .local: "Off"
        case .offline: "Offline: changes wait on this phone"
        case .syncing: "Syncing…"
        case .synced: "Up to date"
        case .error(let m): "Error: \(m)"
        }
    }
}
