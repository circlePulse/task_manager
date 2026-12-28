// Reminders on the iPhone: the same rules as src/lib/reminders.ts (cases both check:
// spec/fixtures/reminders.json, run here with -checkReminders <path>), turned into notifications
// scheduled on the phone for the next few days. They're scheduled again whenever the data or the
// choices change, when the app opens, and when the server's silent push says another device
// changed something (see PushDevice below).
import SwiftUI
import UserNotifications

// MARK: - This phone's choices (the web's DevicePrefs, kept in UserDefaults)

struct NotifyPrefs: Codable, Equatable {
    struct Blocks: Codable, Equatable { var on = true; var lead = 5; var ends = false }
    struct Events: Codable, Equatable { var on = true; var lead = 10; var classes = true; var routines = false; var oneoff = true }
    struct Focus: Codable, Equatable { var on = true; var lead = 0 }
    struct Due: Codable, Equatable { var on = true; var atTime = false; var hourBefore = true; var dayBefore = false }
    struct At: Codable, Equatable { var on: Bool; var at: String }
    struct Quiet: Codable, Equatable { var on = false; var from = "23:00"; var to = "07:00"; var weekends = false }
    struct TimeSensitive: Codable, Equatable { var blocks = true; var timer = true; var dueToday = false }
    var on = true
    var blocks = Blocks()
    var events = Events()
    var focus = Focus()
    var due = Due()
    var morning = At(on: false, at: "08:30")
    var evening = At(on: true, at: "20:00")
    var timer = true
    var mutedSpaces: [String] = []
    var quiet = Quiet()
    var timeSensitive = TimeSensitive()
    var badge = true

    // Older or partial copies (the fixtures' patches too) fill in the rest from the defaults.
    init() {}
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        let def = NotifyPrefs()
        func merge<T: Codable>(_ k: CodingKeys, _ base: T) -> T {
            guard let raw = try? c.decodeIfPresent(JSON.self, forKey: k), case .object(let patch) = raw,
                  let baseData = try? JSONEncoder().encode(base), var obj = try? JSONDecoder().decode([String: JSON].self, from: baseData) else {
                return (try? c.decodeIfPresent(T.self, forKey: k)) ?? base
            }
            for (key, v) in patch { obj[key] = v }
            return (try? JSONDecoder().decode(T.self, from: JSONEncoder().encode(obj))) ?? base
        }
        on = (try? c.decodeIfPresent(Bool.self, forKey: .on)) ?? def.on
        blocks = merge(.blocks, def.blocks); events = merge(.events, def.events); focus = merge(.focus, def.focus)
        due = merge(.due, def.due); morning = merge(.morning, def.morning); evening = merge(.evening, def.evening)
        timer = (try? c.decodeIfPresent(Bool.self, forKey: .timer)) ?? def.timer
        mutedSpaces = (try? c.decodeIfPresent([String].self, forKey: .mutedSpaces)) ?? def.mutedSpaces
        quiet = merge(.quiet, def.quiet); timeSensitive = merge(.timeSensitive, def.timeSensitive)
        badge = (try? c.decodeIfPresent(Bool.self, forKey: .badge)) ?? def.badge
    }

    static let key = "notifyPrefs"
    static func load() -> NotifyPrefs {
        guard let d = UserDefaults.standard.data(forKey: key), let p = try? JSONDecoder().decode(NotifyPrefs.self, from: d) else { return NotifyPrefs() }
        return p
    }
    func save() { if let d = try? JSONEncoder().encode(self) { UserDefaults.standard.set(d, forKey: Self.key) } }
}

// MARK: - The rules (a port of dueReminders)

struct RTask { var id: String; var title: String; var open: Bool; var dueAt: String?; var doDate: String?; var spaceId: String?; var parentId: String?; var remind: String? }
struct RBlock { var id: String; var taskId: String; var start: String; var end: String; var done: Bool }
struct RMeeting { var id: String; var title: String; var start: String; var end: String; var location: String?; var kind: String; var spaceId: String?; var remind: String? }
struct ReminderInput {
    var tasks: [RTask]
    var blocks: [RBlock]
    var meetings: [RMeeting]
    /// Focus ranges (minutes) on a date, back-to-back ones merged.
    var focus: (String) -> [(Int, Int)]
    var prefs: NotifyPrefs
    /// The task the timer is on, running or paused.
    var timerTask: String? = nil
}

struct Reminder {
    enum Kind: String { case block, blockEnd, event, focus, due, morning, evening, timer, custom }
    var kind: Kind
    var key: String
    var title: String
    var body: String
    var taskId: String?
    /// When: a local date and minute of the day.
    var date: String
    var minute: Int
}

private func toMin(_ s: some StringProtocol) -> Int { (Int(s.prefix(2)) ?? 0) * 60 + (Int(s.dropFirst(3).prefix(2)) ?? 0) }
private func hm(_ m: Int) -> String { "\((m / 60) % 12 == 0 ? 12 : (m / 60) % 12):\(String(format: "%02d", m % 60)) \(m < 720 ? "AM" : "PM")" }
private func addDayS(_ d: String, _ n: Int) -> String { parseYMD(d).map { ymd(addDays($0, n)) } ?? d }
private func weekdayS(_ d: String) -> Int { (parseYMD(d).map { cal.component(.weekday, from: $0) } ?? 1) - 1 }
private func shiftDT(_ dt: String, _ by: Int) -> (String, Int) {
    var date = String(dt.prefix(10)), m = toMin(dt.dropFirst(11)) + by
    while m < 0 { m += 1440; date = addDayS(date, -1) }
    while m >= 1440 { m -= 1440; date = addDayS(date, 1) }
    return (date, m)
}
private func leadText(_ n: Int) -> String {
    n >= 1440 ? (n == 1440 ? "Tomorrow" : "In \(n / 1440) days") : n >= 60 ? "In \(n / 60 == 1 ? "1 hour" : "\(n / 60) hours")" : "In \(n) min"
}

enum RemindSetting: Equatable {
    case off, before(Int), at(String)
    init?(_ r: String?) {
        guard let r else { return nil }
        if r == "none" { self = .off }
        else if let n = Int(r), r.allSatisfy(\.isNumber) { self = .before(n) }
        else if r.count == 16, parseLocal(r) != nil { self = .at(r) }
        else { return nil }
    }
}

func isQuiet(_ p: NotifyPrefs, _ date: String, _ m: Int) -> Bool {
    guard p.quiet.on else { return false }
    let wd = weekdayS(date)
    if p.quiet.weekends && (wd == 0 || wd == 6) { return true }
    let a = toMin(p.quiet.from), b = toMin(p.quiet.to)
    return a <= b ? (m >= a && m < b) : (m >= a || m < b)
}

/// The block a timer has already begun: the next one left on `date` for the timer's task (or, on a
/// subtask, its parent), running or paused. You're on it, so it needs no "it's starting".
private func begunBlock(_ d: ReminderInput, date: String, minutes: Int) -> String? {
    guard let on = d.timerTask else { return nil }
    let parent = d.tasks.first { $0.id == on }?.parentId
    return d.blocks.filter { !$0.done && ($0.taskId == on || $0.taskId == parent) && $0.start.hasPrefix(date) && toMin($0.start.dropFirst(11)) >= minutes }
        .min { $0.start < $1.start }?.id
}

/// Reminders due on `date` from `minutes` for `window` minutes (the timer is handled by the scheduler).
func dueReminders(_ d: ReminderInput, date: String, minutes: Int, window: Int) -> [Reminder] {
    let p = d.prefs
    guard p.on else { return [] }
    var out: [Reminder] = []
    func hit(_ dd: String, _ m: Int) -> Bool { dd == date && m >= minutes && m < minutes + window }
    let muted = Set(p.mutedSpaces)
    let tasks = Dictionary(d.tasks.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    func spaceOf(_ t: RTask) -> String? { t.spaceId ?? t.parentId.flatMap { tasks[$0]?.spaceId } }
    func heard(_ t: RTask) -> Bool { t.open && !muted.contains(spaceOf(t) ?? "") && RemindSetting(t.remind) != .off }

    if p.focus.on {
        for (s, e) in d.focus(date) where hit(date, s - p.focus.lead) {
            let key = "focus:\(date):\(String(format: "%02d:%02d", s / 60, s % 60))"
            out.append(Reminder(kind: .focus, key: key, title: p.focus.lead > 0 ? "Focus hours in \(p.focus.lead) min" : "Focus hours are starting",
                                body: "\(hm(s))–\(hm(e)). Time to put the phone away.", date: date, minute: s - p.focus.lead))
        }
    }
    let begun = begunBlock(d, date: date, minutes: minutes)
    for b in d.blocks where !b.done {
        guard let t = tasks[b.taskId], heard(t) else { continue }
        let own = RemindSetting(t.remind)
        var ownLead: Int? = nil
        if case .before(let n) = own { ownLead = n }
        let lead = ownLead ?? p.blocks.lead
        if b.id != begun && (p.blocks.on || ownLead != nil) {
            let (sd, sm) = shiftDT(b.start, -lead)
            if hit(sd, sm) {
                out.append(Reminder(kind: .block, key: "block:\(b.id):\(b.start)", title: lead > 0 ? "\(leadText(lead)): \(t.title)" : "Now: \(t.title)",
                                    body: "\(hm(toMin(b.start.dropFirst(11))))–\(hm(toMin(b.end.dropFirst(11))))", taskId: t.id, date: sd, minute: sm))
            }
        }
        if p.blocks.on && p.blocks.ends && hit(String(b.end.prefix(10)), toMin(b.end.dropFirst(11))) {
            out.append(Reminder(kind: .blockEnd, key: "blockend:\(b.id):\(b.end)", title: "Block over: \(t.title)", body: "Done, or keep going?", taskId: t.id,
                                date: String(b.end.prefix(10)), minute: toMin(b.end.dropFirst(11))))
        }
    }
    for t in d.tasks where t.open {
        guard case .at(let at) = RemindSetting(t.remind), hit(String(at.prefix(10)), toMin(at.dropFirst(11))) else { continue }
        out.append(Reminder(kind: .custom, key: "at:\(t.id):\(at)", title: t.title, body: "Reminder", taskId: t.id, date: String(at.prefix(10)), minute: toMin(at.dropFirst(11))))
    }
    for e in d.meetings {
        if muted.contains(e.spaceId ?? "") { continue }
        let own = RemindSetting(e.remind)
        if own == .off { continue }
        var ownLead: Int? = nil
        if case .before(let n) = own { ownLead = n }
        let kindOn = e.kind == "class" ? p.events.classes : e.kind == "recurring" ? p.events.routines : p.events.oneoff
        if ownLead == nil && !(p.events.on && kindOn) { continue }
        let lead = ownLead ?? p.events.lead
        let (sd, sm) = shiftDT(e.start, -lead)
        guard hit(sd, sm) else { continue }
        let time = hm(toMin(e.start.dropFirst(11)))
        out.append(Reminder(kind: .event, key: "event:\(e.id):\(e.start)", title: lead > 0 ? "\(e.title) at \(time)" : "Now: \(e.title)",
                            body: [e.location, lead > 0 ? leadText(lead).lowercased() : "\(time)–\(hm(toMin(e.end.dropFirst(11))))"].compactMap { $0 }.joined(separator: " · "),
                            date: sd, minute: sm))
    }
    if p.due.on {
        for t in d.tasks {
            guard let due = t.dueAt, due.count >= 16, heard(t) else { continue }
            for (on, by, label) in [(p.due.atTime, 0, "Due now"), (p.due.hourBefore, -60, "Due in 1 hour"), (p.due.dayBefore, -1440, "Due tomorrow")] where on {
                let (sd, sm) = shiftDT(due, by)
                if hit(sd, sm) { out.append(Reminder(kind: .due, key: "due:\(t.id):\(due):\(by)", title: "\(label): \(t.title)", body: "Due \(hm(toMin(due.dropFirst(11))))", taskId: t.id, date: sd, minute: sm)) }
            }
        }
    }
    if p.morning.on && hit(date, toMin(p.morning.at)) {
        let today = d.tasks.filter { t in t.open && !muted.contains(spaceOf(t) ?? "") && (t.doDate == date || d.blocks.contains { $0.taskId == t.id && $0.start.hasPrefix(date) }) }
        let first = d.blocks.filter { !$0.done && $0.start.hasPrefix(date) && tasks[$0.taskId]?.open == true }.map(\.start).sorted().first
        if !today.isEmpty {
            let names = today.prefix(3).map(\.title).joined(separator: ", ") + (today.count > 3 ? "…" : "")
            out.append(Reminder(kind: .morning, key: "morning:\(date)", title: "\(today.count) planned today",
                                body: [first.map { "First block \(hm(toMin($0.dropFirst(11))))" }, names].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "),
                                date: date, minute: toMin(p.morning.at)))
        }
    }
    if p.evening.on && hit(date, toMin(p.evening.at)) {
        let tomorrow = addDayS(date, 1)
        let due = d.tasks.filter { $0.open && $0.dueAt?.prefix(10) == tomorrow.prefix(10) && !muted.contains(spaceOf($0) ?? "") }
        if !due.isEmpty {
            out.append(Reminder(kind: .evening, key: "due:\(date)", title: due.count == 1 ? "Due tomorrow: 1 task" : "Due tomorrow: \(due.count) tasks",
                                body: due.prefix(4).map(\.title).joined(separator: " · ") + (due.count > 4 ? " and \(due.count - 4) more" : ""),
                                date: date, minute: toMin(p.evening.at)))
        }
    }
    return out.filter { !isQuiet(p, $0.date, $0.minute) }
}

// MARK: - From the app's data

extension Store {
    /// The phone's lists in the rules' terms.
    func reminderInput(_ prefs: NotifyPrefs, days: Int) -> ReminderInput {
        let today0 = startOfDay(Date())
        let tasks = self.tasks.map { t in
            // A repeating task: its next day still to do (its doDate is the series' first day).
            let doDate = t.isRepeating ? Occur.nextOpenDay(t, from: today0, today: today0) : t.doDate
            return RTask(id: t.id, title: t.title, open: !t.done, dueAt: t.due.map { minutesOf($0) == 1439 ? ymd($0) : localDT($0) },
                         doDate: doDate.map(ymd), spaceId: t.spaceId, parentId: t.parentId, remind: t.remind)
        }
        let blocks = self.blocks.map { RBlock(id: $0.id, taskId: $0.taskId, start: localDT($0.start), end: localDT($0.end), done: $0.done) }
        var meetings: [RMeeting] = []
        let today = startOfDay(Date())
        for n in 0...days {
            for e in events(on: addDays(today, n)) {
                meetings.append(RMeeting(id: e.id, title: e.title, start: localDT(e.start), end: localDT(e.end), location: e.location,
                                         kind: e.isClass ? "class" : e.routine ? "recurring" : "custom", spaceId: e.spaceId, remind: e.remind))
            }
        }
        return ReminderInput(tasks: tasks, blocks: blocks, meetings: meetings, focus: { [weak self] date in
            guard let self, let day = parseYMD(date) else { return [] }
            var out: [(Int, Int)] = []
            for r in self.focus(on: day).sorted(by: { $0.start < $1.start }) {
                if let last = out.last, r.start <= last.1 { out[out.count - 1].1 = max(last.1, r.end) } else { out.append((r.start, r.end)) }
            }
            return out
        }, prefs: prefs, timerTask: timerPhase == .idle ? nil : timerTask)
    }
}

// MARK: - Scheduling on the phone

@MainActor enum Notifier {
    static let prefix = "planner."
    static let days = 3
    private static var pending: Task<Void, Never>?
    /// Which pass is the latest: an earlier one still adding stops, so it can't bring back what a change took away.
    private static var pass = 0

    /// Schedule again shortly (many changes in a row make one pass).
    static func reschedule(_ store: Store) {
        pending?.cancel()
        pending = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(800))
            guard !Task.isCancelled else { return }
            await scheduleNow(store)
        }
    }

    static func registerCategories() {
        let start = UNNotificationAction(identifier: "START", title: "Start", options: [.foreground])
        let snooze = UNNotificationAction(identifier: "SNOOZE", title: "Snooze 10 min", options: [])
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: "block", actions: [start, snooze], intentIdentifiers: []),
            UNNotificationCategory(identifier: "reminder", actions: [snooze], intentIdentifiers: []),
        ])
    }

    static func scheduleNow(_ store: Store) async {
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "shotSample") { return }
        #endif
        pass += 1
        let mine = pass
        let center = UNUserNotificationCenter.current()
        let prefs = NotifyPrefs.load()
        let settings = await center.notificationSettings()
        let old = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(prefix) && !$0.hasPrefix(prefix + "snooze.") }
        center.removePendingNotificationRequests(withIdentifiers: old)
        guard prefs.on, settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else { return }
        var input = store.reminderInput(prefs, days: days)
        dropSnoozed(await center.pendingNotificationRequests(), on: input)
        guard mine == pass else { return }
        var all: [(Date, Reminder)] = []
        let now = Date()
        for n in 0...days {
            let date = ymd(addDays(startOfDay(now), n)), from = n == 0 ? minutesOf(now) : 0
            // The timer is on one of today's blocks, never a later day's.
            if n > 0 { input.timerTask = nil }
            for r in dueReminders(input, date: date, minutes: from, window: 1440 - from) {
                guard let day = parseYMD(r.date) else { continue }
                let when = at(day, r.minute)
                if when > now { all.append((when, r)) }
            }
        }
        // The running pomodoro's phase end.
        if prefs.timer, store.timerPhase == .running, store.timerMode == "pomodoro", store.timerEnds > now {
            let work = store.timerPhaseName == "work"
            all.append((store.timerEnds, Reminder(kind: .timer, key: "timer", title: work ? "Pomodoro done. Take a break." : "Break over",
                                                  body: work ? (store.timerTask.flatMap { store.task($0)?.title } ?? "Nice work.") : "Ready for the next round?",
                                                  date: ymd(store.timerEnds), minute: minutesOf(store.timerEnds))))
        }
        // iOS keeps 64 at most: the soonest.
        for (when, r) in all.sorted(by: { $0.0 < $1.0 }).prefix(60) {
            guard mine == pass else { return }
            try? await center.add(request(r, at: when, prefs: prefs))
        }
    }

    /// A block's snoozed reminder goes too, once its timer is on.
    private static func dropSnoozed(_ pending: [UNNotificationRequest], on d: ReminderInput) {
        guard let on = d.timerTask else { return }
        let ids = [on, d.tasks.first { $0.id == on }?.parentId].compactMap { $0 }
        let gone = pending.filter { r in
            let info = r.content.userInfo
            return r.identifier.hasPrefix(prefix + "snooze.") && info["kind"] as? String == Reminder.Kind.block.rawValue
                && (info["taskId"] as? String).map(ids.contains) == true
        }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: gone.map(\.identifier))
    }

    static func request(_ r: Reminder, at when: Date, prefs: NotifyPrefs, id: String? = nil) -> UNNotificationRequest {
        let c = UNMutableNotificationContent()
        c.title = r.title
        c.body = r.body
        c.sound = .default
        c.threadIdentifier = r.kind.rawValue
        c.categoryIdentifier = r.kind == .block ? "block" : "reminder"
        var info: [String: String] = ["kind": r.kind.rawValue, "key": r.key]
        if let t = r.taskId { info["taskId"] = t }
        c.userInfo = info
        let sensitive = (r.kind == .block && prefs.timeSensitive.blocks) || (r.kind == .timer && prefs.timeSensitive.timer)
            || (r.kind == .due && prefs.timeSensitive.dueToday)
        c.interruptionLevel = sensitive ? .timeSensitive : .active
        let comps = cal.dateComponents([.year, .month, .day, .hour, .minute, .second], from: when)
        return UNNotificationRequest(identifier: id ?? prefix + r.key, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
    }

    /// Ask to show notifications (and the badge, and Time Sensitive ones).
    static func ask() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    static func sendTest() async {
        let c = UNMutableNotificationContent()
        c.title = "Planner"; c.body = "Notifications work on this iPhone."; c.sound = .default
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: prefix + "test.\(Date().timeIntervalSince1970)", content: c,
                                                                              trigger: UNTimeIntervalNotificationTrigger(timeInterval: 2, repeats: false)))
    }
}

/// Taps and buttons on Planner's notifications.
final class NotificationHandler: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationHandler()

    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .sound, .list] }

    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let taskId = info["taskId"] as? String
        switch response.actionIdentifier {
        case "START":
            if let taskId { await MainActor.run { Store.shared.start(taskId: taskId, mode: "pomodoro") } }
        case "SNOOZE":
            let content = response.notification.request.content.mutableCopy() as! UNMutableNotificationContent
            try? await c.add(UNNotificationRequest(identifier: Notifier.prefix + "snooze.\(Date().timeIntervalSince1970)", content: content,
                                                   trigger: UNTimeIntervalNotificationTrigger(timeInterval: 600, repeats: false)))
        default:
            if let taskId { await MainActor.run { let s = Store.shared; s.tab = 0; s.openTask = taskId } }
        }
    }
}

// MARK: - Checking the shared cases

#if DEBUG
func checkReminderFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path),
          let json = try? JSONDecoder().decode(JSON.self, from: data), let fx = json["data"], let cases = json["cases"]?.array else {
        print("REMINDER FIXTURES: can't read \(path)"); exit(1)
    }
    let tasks = (fx["tasks"]?.array ?? []).map { t in
        RTask(id: t["id"]?.string ?? "", title: t["title"]?.string ?? "", open: t["status"]?.string != "done", dueAt: t["dueAt"]?.string,
              doDate: t["doDate"]?.string, spaceId: t["spaceId"]?.string, parentId: t["parentId"]?.string, remind: t["remind"]?.string)
    }
    let blocks = (fx["blocks"]?.array ?? []).map { b in
        RBlock(id: b["id"]?.string ?? "", taskId: b["taskId"]?.string ?? "", start: b["start"]?.string ?? "", end: b["end"]?.string ?? "", done: b["doneAt"]?.string != nil)
    }
    let meetings = (fx["meetings"]?.array ?? []).map { e in
        RMeeting(id: e["id"]?.string ?? "", title: e["title"]?.string ?? "", start: e["start"]?.string ?? "", end: e["end"]?.string ?? "",
                 location: e["location"]?.string, kind: e["kind"]?.string ?? "custom", spaceId: e["spaceId"]?.string, remind: e["remind"]?.string)
    }
    let focus = fx["focus"]
    var failed = 0
    for c in cases {
        let prefsData = (try? JSONEncoder().encode(c["prefs"] ?? .object([:]))) ?? Data("{}".utf8)
        let prefs = (try? JSONDecoder().decode(NotifyPrefs.self, from: prefsData)) ?? NotifyPrefs()
        let input = ReminderInput(tasks: tasks, blocks: blocks, meetings: meetings, focus: { date in
            var out: [(Int, Int)] = []
            for r in (focus?["\(weekdayS(date))"]?.array ?? []).map({ (toMin($0["start"]?.string ?? "00:00"), toMin($0["end"]?.string ?? "00:00")) }).sorted(by: { $0.0 < $1.0 }) {
                if let last = out.last, r.0 <= last.1 { out[out.count - 1].1 = max(last.1, r.1) } else { out.append(r) }
            }
            return out
        }, prefs: prefs, timerTask: c["timer"]?["mode"]?.string == "idle" ? nil : c["timer"]?["taskId"]?.string)
        let got = dueReminders(input, date: c["date"]?.string ?? "", minutes: c["minutes"]?.int ?? 0, window: c["window"]?.int ?? 1).map { [$0.key, $0.title] }
        let want = (c["expect"]?.array ?? []).map { ($0.array ?? []).compactMap(\.string) }
        if got != want { failed += 1; print("REMINDER FIXTURE FAILED: \(c["name"]?.string ?? "")\n  got  \(got)\n  want \(want)") }
    }
    print("REMINDER FIXTURES: \(cases.count - failed) of \(cases.count) pass")
    exit(failed == 0 ? 0 : 1)
}
#endif
