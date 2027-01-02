// What the widgets show, shared by the app and the widget extension. The app writes a small
// snapshot of its lists to the shared app-group folder whenever they change; widgets read it.
// Ticks made on a widget are noted there too, and the app applies them when it next opens.
import Foundation
import WidgetKit

/// The folder the app and its widgets share. The Mac's is named the Mac way (team ID first): macOS
/// guards iPhone-style "group." folders from a Mac app outside the App Store.
#if os(macOS)
let appGroup = "VAUQP3M94C.io.circlepulse.planner"
#else
let appGroup = "group.io.circlepulse.planner"
#endif
/// Links from the widgets into the app. The Mac's own, so the Electron app (which takes planner://)
/// doesn't answer them.
#if os(macOS)
let plannerScheme = "planner-native"
#else
let plannerScheme = "planner"
#endif

struct GlanceTask: Codable, Hashable, Identifiable {
    var id: String
    var title: String
    /// The space's colour (its light-mode value: SpaceColors.swift), for the dot.
    var hex: UInt32
    /// Today's next time block, if any.
    var start: Date?
    var due: Date?
    var multiDay = false
    /// A part's parent ("Quran review"), shown above its title.
    var parent: String?
    /// When today's next block ends (the medium widget's "30m").
    var end: Date?
    /// It repeats (a small ↻ on the medium widget).
    var repeats: Bool?
    /// Its class, or else its space ("World Religions II").
    var label: String?
}

/// One of today's time blocks, for the medium widget's day strip.
struct GlanceBlock: Codable, Hashable {
    var start: Date
    var end: Date
    var hex: UInt32
    var done: Bool
}

/// A timer on a task: a pomodoro counts down to `ends`, an open-ended timer up from `started`;
/// paused, `left` holds the time left (pomodoro) or so far (timer).
struct GlanceTimer: Codable, Hashable {
    var taskId: String
    var countsUp: Bool
    var ends: Date
    var started: Date
    var paused: Bool
    var left: Double
    /// The phase's length in minutes (a pomodoro, or a break).
    var minutes: Int
    var onBreak = false
}

/// The lists a widget can show.
enum GlanceListKind: String, Codable, CaseIterable { case today, upNext, dueSoon, inbox }

struct Glance: Codable, Equatable {
    var tasks: [GlanceTask] = []
    var lists: [String: [String]] = [:]
    var made = Date.distantPast
    /// "N left today", counted as the app's own label counts it (Up next shows it).
    var left: Int?
    /// Today's time blocks (the day strip) and the minutes still planned in them.
    var blocks: [GlanceBlock]?
    var planned: Int?
    /// How many were done today, and tomorrow's first tasks (shown when nothing is left today).
    var done: Int?
    var tomorrow: [GlanceTask]?
    /// The timer running (or paused) on a task, so the medium widget shows it in place of Start.
    var timer: GlanceTimer?

    /// Something is still to do today, with a time or without one. A list can be empty while this
    /// is true (Today holds only the tasks without a time), so "All done" asks this, not the list.
    var anyLeft: Bool { (left ?? 0) > 0 || !items(.today).isEmpty || !items(.upNext).isEmpty }

    /// Takes a ticked task off every list, and off the number left today.
    mutating func take(_ id: String) {
        if (lists["today"] ?? []).contains(id) || (lists["upNext"] ?? []).contains(id) { left = left.map { max(0, $0 - 1) } }
        for k in lists.keys { lists[k]?.removeAll { $0 == id } }
    }

    /// Whether the app has ever written its lists.
    var written: Bool { made != .distantPast }

    /// These lists read on `now`. Written on an earlier day with everything done, they'd still say
    /// "All done today" the next morning until the app next runs: what was tomorrow's is shown
    /// as today's instead.
    func on(_ now: Date) -> Glance {
        let day = Calendar.current.startOfDay(for: now)
        guard written, made < day, let next = tomorrow, !next.isEmpty, !anyLeft else { return self }
        // A time still counts only on its own day.
        let today = next.map { t in
            var t = t
            if let s = t.start, !Calendar.current.isDate(s, inSameDayAs: now) { t.start = nil; t.end = nil }
            return t
        }
        let ids = Set(today.map(\.id))
        let timed = today.filter { $0.start != nil }, untimed = today.filter { $0.start == nil }
        var g = self
        g.tasks = tasks.filter { !ids.contains($0.id) } + today
        g.lists["upNext"] = timed.map(\.id)
        g.lists["today"] = untimed.map(\.id)
        g.lists["upNextFill"] = untimed.map(\.id)
        g.made = day
        g.left = today.count
        g.done = 0
        g.blocks = timed.compactMap { t in t.end.map { GlanceBlock(start: t.start!, end: $0, hex: t.hex, done: false) } }
        g.planned = g.blocks!.filter { $0.end > now }.reduce(0) { $0 + Int($1.end.timeIntervalSince(max($1.start, now)) / 60) }
        g.tomorrow = nil
        return g
    }

    func items(_ kind: GlanceListKind) -> [GlanceTask] {
        (lists[kind.rawValue] ?? []).compactMap { id in tasks.first { $0.id == id } }
    }

    /// Up next for a widget with `room` rows: the timed ones, then Today's tasks in the rows left.
    func upNext(room: Int) -> [GlanceTask] {
        let timed = items(.upNext)
        let fill = (lists["upNextFill"] ?? []).compactMap { id in tasks.first { $0.id == id } }
        return Array((timed + fill).prefix(max(room, timed.count)))
    }

    /// A list for a widget with `room` rows (Up next fills its empty rows from Today).
    func items(_ kind: GlanceListKind, room: Int) -> [GlanceTask] { kind == .upNext ? upNext(room: room) : items(kind) }
}

enum GlanceStore {
    private static var folder: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) }
    private static var snapshotURL: URL? { folder?.appendingPathComponent("glance.json") }
    private static var pendingURL: URL? { folder?.appendingPathComponent("ticked.json") }

    static func read() -> Glance {
        guard let u = snapshotURL, let d = try? Data(contentsOf: u), let g = try? JSONDecoder().decode(Glance.self, from: d) else { return Glance() }
        return g.on(.now)
    }

    static func write(_ g: Glance) {
        guard let u = snapshotURL, let d = try? JSONEncoder().encode(g) else { return }
        try? d.write(to: u, options: .atomic)
    }

    /// A box ticked on a widget: take the task off the widget's lists now, and leave a note for
    /// the app to mark it done (or done for today) when it next opens.
    static func tick(_ id: String) {
        var g = read()
        g.take(id)
        write(g)
        var ids = pending()
        ids.append(id)
        if let u = pendingURL, let d = try? JSONEncoder().encode(ids) { try? d.write(to: u, options: .atomic) }
    }

    static func pending() -> [String] {
        guard let u = pendingURL, let d = try? Data(contentsOf: u), let ids = try? JSONDecoder().decode([String].self, from: d) else { return [] }
        return ids
    }

    // MARK: The Mac widgets' buttons (Start, Pause, Done), noted for the app

    private static var actionsURL: URL? { folder?.appendingPathComponent("actions.json") }
    /// Darwin notification the Mac app listens for: a widget left a tick or an action.
    static let pingName = "io.circlepulse.planner.widget"

    static func queue(_ action: [String]) {
        var all = (actionsURL.flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode([[String]].self, from: $0) }) ?? []
        all.append(action)
        if let u = actionsURL, let d = try? JSONEncoder().encode(all) { try? d.write(to: u, options: .atomic) }
        ping()
    }

    static func takeActions() -> [[String]] {
        guard let u = actionsURL, let d = try? Data(contentsOf: u), let all = try? JSONDecoder().decode([[String]].self, from: d) else { return [] }
        try? FileManager.default.removeItem(at: u)
        return all
    }

    static func ping() {
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(pingName as CFString), nil, nil, true)
    }

    /// The widget's own note of what it found (the Mac app reads it back, to check widgets work).
    static func noteSeen(_ g: Glance) {
        guard let u = folder?.appendingPathComponent("widget-seen.txt") else { return }
        try? "\(Date()) widget read \(g.tasks.count) tasks\n".data(using: .utf8)?.write(to: u)
    }
    static func seen() -> String {
        guard let u = folder?.appendingPathComponent("widget-seen.txt"), let s = try? String(contentsOf: u, encoding: .utf8) else { return "the widget hasn't run" }
        return s
    }

    /// The app takes the ticks waiting for it.
    static func takePending() -> [String] {
        let ids = pending()
        if let u = pendingURL { try? FileManager.default.removeItem(at: u) }
        return ids
    }
}
