// The synced records, kept on this device: the Swift side of spec/SYNC_PROTOCOL.md (the web's
// src/data/merge.ts and store.ts). Every record is (kind, id) with a data object and one
// timestamp per field; merging takes the newer stamp per field. Records are saved to a file,
// edits wait in an outbox until pushed, and `cursor` is how far pulls have read.
import Foundation

/// A JSON value, so record fields this app doesn't understand are kept as they are.
enum JSON: Codable, Hashable {
    case null, bool(Bool), number(Double), string(String), array([JSON]), object([String: JSON])

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let n = try? c.decode(Double.self) { self = .number(n) }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else if let a = try? c.decode([JSON].self) { self = .array(a) }
        else { self = .object(try c.decode([String: JSON].self)) }
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .number(let n): if n == n.rounded(), abs(n) < 1e15 { try c.encode(Int64(n)) } else { try c.encode(n) }
        case .string(let s): try c.encode(s)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }

    var string: String? { if case .string(let s) = self { s } else { nil } }
    var number: Double? { if case .number(let n) = self { n } else { nil } }
    var int: Int? { number.map { Int($0) } }
    var bool: Bool? { if case .bool(let b) = self { b } else { nil } }
    var array: [JSON]? { if case .array(let a) = self { a } else { nil } }
    var object: [String: JSON]? { if case .object(let o) = self { o } else { nil } }
    subscript(_ k: String) -> JSON? { object?[k] }

    /// An optional value as JSON: nil becomes null (a cleared field is stored as null, so it syncs).
    static func of(_ s: String?) -> JSON { s.map { .string($0) } ?? .null }
    static func of(_ n: Int?) -> JSON { n.map { .number(Double($0)) } ?? .null }
    static func of(_ b: Bool?) -> JSON { b.map { .bool($0) } ?? .null }
    static func of(_ a: [String]?) -> JSON { a.map { .array($0.map { .string($0) }) } ?? .null }
}

typealias RecordData = [String: JSON]

struct WireRecord: Codable, Equatable {
    var kind: String
    var id: String
    var data: RecordData
    var clock: [String: String]
    var seq: Int?

    var deleted: Bool { if case .string = data["deletedAt"] ?? .null { true } else { false } }
    var key: String { "\(kind):\(id)" }

    enum CodingKeys: String, CodingKey { case kind, id, data, clock, seq }
    init(kind: String, id: String, data: RecordData, clock: [String: String], seq: Int? = nil) {
        self.kind = kind; self.id = id; self.data = data; self.clock = clock; self.seq = seq
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kind = try c.decode(String.self, forKey: .kind)
        id = try c.decode(String.self, forKey: .id)
        data = try c.decodeIfPresent(RecordData.self, forKey: .data) ?? [:]
        clock = try c.decodeIfPresent([String: String].self, forKey: .clock) ?? [:]
        // Postgres bigint can arrive as a number or a string.
        if let n = try? c.decodeIfPresent(Int.self, forKey: .seq) { seq = n }
        else if let s = try? c.decodeIfPresent(String.self, forKey: .seq) { seq = Int(s) } else { seq = nil }
    }
}

/// Per-field last-write-wins (§2). An incoming field wins when its stamp is newer, or equal and
/// `incomingWinsTies` (applying the server's copy, so client and server agree).
func mergeRecord(_ base: WireRecord?, _ incoming: WireRecord, incomingWinsTies: Bool) -> WireRecord {
    guard var out = base else { return incoming }
    for (k, ts) in incoming.clock {
        let cur = out.clock[k]
        if cur == nil || ts > cur! || (ts == cur! && incomingWinsTies) {
            out.data[k] = incoming.data[k] ?? .null
            out.clock[k] = ts
        }
    }
    out.seq = incoming.seq ?? out.seq
    return out
}

/// Timestamps for edits (§3): ISO 8601 UTC with milliseconds, always later than the last one from
/// this device, and corrected by the server's clock when this device's is more than 2 s off.
enum Stamp {
    nonisolated(unsafe) private static var last: Double = 0
    nonisolated(unsafe) private static var skew: Double = 0
    nonisolated(unsafe) static let iso: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f }()
    nonisolated(unsafe) static let isoPlain: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime]; return f }()

    /// Older than any edit: for records every device makes the same (a usual time's blocks).
    static let oldest = "1970-01-01T00:00:00.000Z"

    static func setServerSkew(_ ms: Double) { skew = abs(ms) < 2000 ? 0 : ms.rounded() }
    static func next() -> String {
        let now = max(Date().timeIntervalSince1970 * 1000 + skew, last + 1)
        last = now
        return iso.string(from: Date(timeIntervalSince1970: now / 1000))
    }
    /// The current instant on the server's clock, for UTC instants (the timer).
    static func nowISO() -> String { iso.string(from: Date().addingTimeInterval(skew / 1000)) }
    static func parse(_ s: String?) -> Date? { s.flatMap { iso.date(from: $0) ?? isoPlain.date(from: $0) } }
    /// The stamp right after another one. (The extra quarter keeps rounding from losing the millisecond.)
    static func justAfter(_ s: String) -> String? {
        parse(s).map { iso.string(from: Date(timeIntervalSince1970: (($0.timeIntervalSince1970 * 1000).rounded() + 1.25) / 1000)) }
    }
}

/// The records on this device, the outbox, and the pull cursor, saved to a file.
@MainActor final class RecordStore {
    private(set) var recs: [String: WireRecord] = [:]
    private(set) var outbox: Set<String> = []
    var cursor = 0
    var userId: String?
    /// Called after records change from outside this device (pulls, live updates).
    var onRemoteChange: (() -> Void)?
    /// Something changed since the app last read the records (Store.load).
    private(set) var unread = true
    func wasRead() { unread = false }
    /// Called after a local write, so sync can push.
    var onLocalWrite: (() -> Void)?
    /// Called when another account takes over this device.
    var onWipe: (() -> Void)?

    private struct Saved: Codable { var records: [WireRecord]; var outbox: [String]; var cursor: Int; var userId: String? }
    private var saveTask: Task<Void, Never>?
    private let file: URL = {
        var dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        #if os(macOS)
        // The Mac engine isn't sandboxed: Application Support is every app's, so keep to its own folder.
        dir.appendPathComponent(Bundle.main.bundleIdentifier ?? "io.circlepulse.planner.mac", isDirectory: true)
        #endif
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("planner-records.json")
    }()

    init() {
        if let d = try? Data(contentsOf: file), let s = try? JSONDecoder().decode(Saved.self, from: d) {
            outbox = Set(s.outbox)
            for r in RecordStore.keep(s.records, outbox: outbox) { recs[r.key] = r }
            cursor = s.cursor; userId = s.userId
        }
    }

    /// Items deleted more than 90 days ago (and already synced) are dropped from this device too,
    /// as on the web (src/data/store.ts).
    static func keep(_ records: [WireRecord], outbox: Set<String>, now: Date = Date()) -> [WireRecord] {
        let cutoff = Stamp.iso.string(from: now.addingTimeInterval(-90 * 86400))
        return records.filter { r in r.data["deletedAt"]?.string.map { $0 >= cutoff || outbox.contains(r.key) } ?? true }
    }

    func live(_ kind: String) -> [WireRecord] { recs.values.filter { $0.kind == kind && !$0.deleted } }
    /// Every kind's live records, in one go through them all.
    func liveByKind() -> [String: [WireRecord]] { Dictionary(grouping: recs.values.lazy.filter { !$0.deleted }, by: \.kind) }
    func get(_ kind: String, _ id: String) -> WireRecord? { recs["\(kind):\(id)"] }

    /// A local edit: every changed field gets the same new stamp, and the record joins the outbox.
    /// `at`: another stamp (Stamp.oldest, for what any real edit should win over).
    func write(_ kind: String, _ id: String, _ patch: RecordData, at stamp: String? = nil) {
        guard !patch.isEmpty else { return }
        let ts = stamp ?? Stamp.next()
        var r = recs["\(kind):\(id)"] ?? WireRecord(kind: kind, id: id, data: [:], clock: [:])
        for (k, v) in patch { r.data[k] = v; r.clock[k] = ts }
        recs[r.key] = r
        outbox.insert(r.key)
        unread = true
        save()
        onLocalWrite?()
    }

    /// Rows from the server (a pull, a push's reply, a live update): the server wins ties. Every
    /// sync answers with rows already here (a pull starts a little behind, a push sends back what
    /// was pushed): those change nothing, and the app reads the records again only when something did.
    func apply(_ rows: [WireRecord], fromPush: Bool = false) {
        guard !rows.isEmpty else { return }
        let was = cursor
        var changed = false
        for row in rows {
            if let s = row.seq, !fromPush { cursor = max(cursor, s) }
            let had = recs[row.key], now = mergeRecord(had, row, incomingWinsTies: true)
            if had == now { continue }
            if had?.data != now.data { unread = true }
            recs[row.key] = now
            changed = true
        }
        if changed || cursor != was { save() }
        if unread { onRemoteChange?() }
    }

    /// What to push: up to 200 records from the outbox.
    func pending(limit: Int = 200) -> [WireRecord] { outbox.prefix(limit).compactMap { recs[$0] } }
    /// Pushed: off the outbox, unless they changed again while the push was out.
    func pushed(_ sent: [WireRecord]) {
        for s in sent where recs[s.key]?.clock == s.clock { outbox.remove(s.key) }
        save()
    }

    /// A different account signed in on this device: start clean.
    func wipe() { recs = [:]; outbox = []; cursor = 0; unread = true; save(); onWipe?(); onRemoteChange?() }

    /// Writes the file, one at a time and never an older version over a newer one.
    private final class Writer: @unchecked Sendable {
        private let lock = NSLock()
        private var written = 0
        func write(_ saved: Saved, version: Int, to file: URL) -> Bool {
            guard let d = try? JSONEncoder().encode(saved) else { return false }
            lock.lock(); defer { lock.unlock() }
            if version <= written { return true }
            guard (try? d.write(to: file, options: .atomic)) != nil else { return false }
            written = version
            return true
        }
    }
    private let writer = Writer()
    /// Goes up with each change; `savedVersion` is the last one saved on leaving the app.
    private var version = 0, savedVersion = 0
    private var saved: Saved { Saved(records: Array(recs.values), outbox: Array(outbox), cursor: cursor, userId: userId) }
    /// Leaving the app: save what waits at once, as iOS may stop the app before the wait is over.
    func saveNow() {
        guard version != savedVersion else { return }
        saveTask?.cancel()
        if writer.write(saved, version: version, to: file) { savedVersion = version }
    }

    func save() {
        saveTask?.cancel()
        version += 1
        let snapshot = saved, version = version, writer = writer, file = file
        saveTask = Task.detached(priority: .utility) {
            try? await Task.sleep(for: .milliseconds(300))
            if Task.isCancelled { return }
            _ = writer.write(snapshot, version: version, to: file)
        }
    }
}
