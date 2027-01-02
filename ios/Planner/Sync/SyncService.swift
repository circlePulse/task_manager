// Talking to Supabase (spec/SYNC_PROTOCOL.md §4): sign-in, pushing the outbox with the
// push_records function, pulling by seq, and live updates through Realtime. The project's
// address and public key come from Config/Supabase.xcconfig (not committed) via Info.plist.
import Foundation
import Supabase

enum SyncStatus: Equatable { case local, offline, syncing, synced, error(String) }

@MainActor @Observable final class SyncService {
    static let shared = SyncService()

    @ObservationIgnored let client: SupabaseClient?
    var status: SyncStatus = .local
    var email: String?
    var userId: String?
    var lastSynced: Date?
    /// False until the saved session has been checked, so the sign-in screen doesn't flash.
    var ready = false
    /// "Use on this device only": no sign-in screen, nothing leaves the phone.
    var localOnly: Bool { didSet { UserDefaults.standard.set(localOnly, forKey: "localOnly") } }

    @ObservationIgnored private var records: RecordStore?
    @ObservationIgnored private var pushTask: Task<Void, Never>?
    @ObservationIgnored private var retryTask: Task<Void, Never>?
    @ObservationIgnored private var retries = 0
    @ObservationIgnored private var liveTask: Task<Void, Never>?
    @ObservationIgnored private var channel: RealtimeChannelV2?
    @ObservationIgnored private var syncing = false
    @ObservationIgnored private var again = false

    var configured: Bool { client != nil }

    private init() {
        localOnly = UserDefaults.standard.bool(forKey: "localOnly")
        let info = Bundle.main.infoDictionary ?? [:]
        if let host = info["SupabaseHost"] as? String, let key = info["SupabaseKey"] as? String,
           !host.isEmpty, !key.isEmpty, !host.hasPrefix("$("), let url = URL(string: "https://\(host)") {
            #if os(macOS)
            // The Mac keeps its sign-in in a private file, not the Keychain: every rebuild (each one
            // signed afresh) would otherwise lose it or ask for the Keychain again.
            client = SupabaseClient(supabaseURL: url, supabaseKey: key, options: SupabaseClientOptions(auth: .init(storage: FileAuthStorage())))
            #else
            client = SupabaseClient(supabaseURL: url, supabaseKey: key)
            #endif
        } else {
            client = nil
        }
    }

    // MARK: Starting

    func start(_ records: RecordStore) {
        self.records = records
        records.onLocalWrite = { [weak self] in self?.schedulePush() }
        guard let client else { ready = true; return }
        Task {
            for await (event, session) in client.auth.authStateChanges {
                switch event {
                case .initialSession, .signedIn, .signedOut, .userUpdated:
                    await attach(session)
                default: break
                }
            }
        }
    }

    private func attach(_ session: Session?) async {
        guard let records else { return }
        defer { ready = true }
        guard let session else {
            userId = nil; email = nil; detachLive(); retryTask?.cancel()
            status = .local
            return
        }
        let uid = session.user.id.uuidString.lowercased()
        // Another account on this device: start clean rather than mixing data.
        if let prev = records.userId, prev != uid { records.wipe() }
        records.userId = uid
        records.save()
        userId = uid; email = session.user.email
        localOnly = false
        await sync()
        startLive(uid)
    }

    // MARK: Signing in

    func signIn(email: String, password: String) async throws {
        guard let client else { throw SyncError.notSetUp }
        do { try await client.auth.signIn(email: email, password: password) }
        catch { throw SyncError.message(String(describing: error).localizedCaseInsensitiveContains("invalid login") ? "That email and password don't match an account." : error.localizedDescription) }
    }

    func sendCode(email: String) async throws {
        guard let client else { throw SyncError.notSetUp }
        try await client.auth.signInWithOTP(email: email, shouldCreateUser: false)
    }

    func verify(email: String, code: String) async throws {
        guard let client else { throw SyncError.notSetUp }
        do { try await client.auth.verifyOTP(email: email, token: code.filter(\.isNumber), type: .email) }
        catch { throw SyncError.message("That code didn't work or has expired. Check it, or send a new one.") }
    }

    func signOut() async {
        try? await client?.auth.signOut()
    }

    // MARK: Syncing

    /// After local edits, about 250 ms later (§4 "When to sync").
    func schedulePush() {
        guard userId != nil else { return }
        pushTask?.cancel()
        pushTask = Task { try? await Task.sleep(for: .milliseconds(250)); if !Task.isCancelled { await sync() } }
    }

    /// Push the outbox, then pull what's new. One at a time; a request during a sync runs after it.
    func sync() async {
        guard let client, let records, userId != nil else { return }
        if syncing { again = true; return }
        syncing = true
        retryTask?.cancel()
        status = .syncing
        defer { syncing = false }
        do {
            // Push in batches of 200 until the outbox is empty.
            while true {
                let batch = records.pending()
                if batch.isEmpty { break }
                let t0 = Date()
                let rows: [Row] = try await client.rpc("push_records", params: PushParams(items: batch.map(Item.init))).execute().value
                if let s = rows.first?.updated_at.flatMap(Stamp.parse) {
                    Stamp.setServerSkew((s.timeIntervalSince1970 - (t0.timeIntervalSince1970 + Date().timeIntervalSince1970) / 2) * 1000)
                }
                records.apply(rows.map(\.wire), fromPush: true)
                records.pushed(batch)
            }
            // Pull from a little behind the cursor: transactions can commit out of seq order.
            var from = max(0, records.cursor - 200)
            while true {
                let rows: [Row] = try await client.from("records").select("kind,id,data,clock,seq")
                    .gt("seq", value: from).order("seq", ascending: true).limit(1000).execute().value
                records.apply(rows.map(\.wire))
                if rows.count < 1000 { break }
                from = rows.last?.seq ?? from
            }
            status = .synced
            retries = 0
            lastSynced = Date()
        } catch {
            status = (error as? URLError) != nil ? .offline : .error(error.localizedDescription)
            // Try again by itself (the web's waits): an edit mustn't wait on this phone until the next one.
            let wait = [5, 15, 60, 300][min(retries, 3)]
            retries += 1
            retryTask = Task { [weak self] in
                try? await Task.sleep(for: .seconds(wait))
                guard !Task.isCancelled, let self else { return }
                self.retryTask = nil   // (Or this sync would cancel the very task it runs in.)
                await self.sync()
            }
        }
        if again { again = false; await sync() }
    }

    /// Live updates: merge each changed row as it arrives; pull again on every (re)connect.
    private func startLive(_ uid: String) {
        guard let client else { return }
        detachLive()
        let ch = client.channel("records:\(uid)")
        channel = ch
        let changes = ch.postgresChange(AnyAction.self, schema: "public", table: "records", filter: "user_id=eq.\(uid)")
        liveTask = Task { [weak self] in
            await withTaskGroup(of: Void.self) { group in
                group.addTask {
                    for await change in changes {
                        let rec: [String: AnyJSON]? = switch change {
                        case .insert(let a): a.record
                        case .update(let a): a.record
                        default: nil
                        }
                        guard let rec, let d = try? JSONEncoder().encode(rec), let row = try? JSONDecoder().decode(Row.self, from: d) else { continue }
                        // A live row without its data (Realtime can leave out large values): pull it whole.
                        if row.data == nil || row.clock == nil { await self?.sync(); continue }
                        await MainActor.run { self?.records?.apply([row.wire]) }
                    }
                }
                group.addTask {
                    for await s in ch.statusChange where s == .subscribed { await self?.sync() }
                }
                await ch.subscribe()
            }
        }
    }

    private func detachLive() {
        liveTask?.cancel(); liveTask = nil
        if let ch = channel { Task { await ch.unsubscribe() } }
        channel = nil
    }

    // MARK: Wire types

    private struct Item: Encodable {
        let kind: String, id: String, data: RecordData, clock: [String: String]
        init(_ r: WireRecord) { kind = r.kind; id = r.id; data = r.data; clock = r.clock }
    }
    private struct PushParams: Encodable { let items: [Item] }
    private struct Row: Decodable {
        let kind: String, id: String
        let data: RecordData?
        let clock: [String: String]?
        let seq: Int?
        let updated_at: String?
        enum CodingKeys: String, CodingKey { case kind, id, data, clock, seq, updated_at }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            kind = try c.decode(String.self, forKey: .kind); id = try c.decode(String.self, forKey: .id)
            data = try c.decodeIfPresent(RecordData.self, forKey: .data)
            clock = try c.decodeIfPresent([String: String].self, forKey: .clock)
            if let n = try? c.decodeIfPresent(Int.self, forKey: .seq) { seq = n }
            else if let s = try? c.decodeIfPresent(String.self, forKey: .seq) { seq = Int(s) } else { seq = nil }
            updated_at = try c.decodeIfPresent(String.self, forKey: .updated_at)
        }
        var wire: WireRecord { WireRecord(kind: kind, id: id, data: data ?? [:], clock: clock ?? [:], seq: seq) }
    }
}

enum SyncError: LocalizedError {
    case notSetUp, message(String)
    var errorDescription: String? {
        switch self { case .notSetUp: "Sync isn't set up in this build."; case .message(let m): m }
    }
}

#if os(macOS)
/// The sign-in session in Application Support, readable by this user only (0600).
struct FileAuthStorage: AuthLocalStorage {
    private var dir: URL {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "io.circlepulse.planner.mac", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        return d
    }
    private func file(_ key: String) -> URL { dir.appendingPathComponent("auth-" + key.filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "." } + ".json") }
    func store(key: String, value: Data) throws {
        let u = file(key)
        try value.write(to: u, options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: u.path)
    }
    func retrieve(key: String) throws -> Data? { try? Data(contentsOf: file(key)) }
    func remove(key: String) throws { try? FileManager.default.removeItem(at: file(key)) }
}
#endif
