// The app's data for the prototype: sample spaces, classes, events, tasks and blocks, kept in
// memory. Screens only talk to `Store`, so real sync can replace it later.
import SwiftUI
import Observation

// MARK: - Dates

let cal = Calendar.current
func startOfDay(_ d: Date) -> Date { cal.startOfDay(for: d) }
func addDays(_ d: Date, _ n: Int) -> Date { cal.date(byAdding: .day, value: n, to: d)! }
func at(_ day: Date, _ minutes: Int) -> Date { cal.date(byAdding: .minute, value: minutes, to: startOfDay(day))! }
func minutesOf(_ d: Date) -> Int { cal.component(.hour, from: d) * 60 + cal.component(.minute, from: d) }
func daysBetween(_ a: Date, _ b: Date) -> Int { cal.dateComponents([.day], from: startOfDay(a), to: startOfDay(b)).day ?? 0 }
func sameDay(_ a: Date, _ b: Date) -> Bool { cal.isDate(a, inSameDayAs: b) }

func fmtTime(_ d: Date) -> String { d.formatted(date: .omitted, time: .shortened) }
func fmtDay(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day()) }
func fmtWeekday(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated)) }
func fmtMinutes(_ m: Int) -> String { m < 60 ? "\(m)m" : m % 60 == 0 ? "\(m / 60)h" : "\(m / 60)h \(m % 60)m" }
func doLabel(_ d: Date, today: Date = Date()) -> String {
    let n = daysBetween(today, d)
    return n == 0 ? "Today" : n == 1 ? "Tomorrow" : n == -1 ? "Yesterday" : fmtDay(d)
}

// MARK: - Model

struct Space: Identifiable, Hashable { let id: String; var name: String; var color: Color; var tag: String
    /// The colour's value, for widgets (which draw outside the app).
    var hex: UInt32 = 0xA3ACA8
    var order = 0
    var archived = false }
struct Course: Identifiable, Hashable { let id: String; var name: String; var alias: String; var spaceId: String; var archived = false }
/// A class meeting, a routine or a one-off event. `start`/`end` are the first occurrence; `rrule`
/// repeats it (see Sync/Codec.swift), skipping `exdates` and, for classes, dates outside `within`.
struct CalEvent: Identifiable, Hashable {
    let id: String; var title: String; var start: Date; var end: Date; var isClass: Bool; var spaceId: String; var routine = false
    var courseId: String?
    var location: String?
    var rrule: String?
    var exdates: [String] = []
    var within: [DateSpan] = []
    /// Its own reminder: "none" or minutes before each meeting (Reminders.swift). nil: the phone's choice.
    var remind: String?
}
struct DateSpan: Hashable { var from: String; var to: String }

struct PTask: Identifiable, Hashable {
    let id: String
    var title: String
    var spaceId: String?
    var courseId: String?
    var doDate: Date?
    /// Last day of a multi-day task.
    var doEnd: Date?
    var due: Date?
    var done = false
    /// Days of a multi-day task marked done for that day.
    var daysDone: Set<Date> = []
    /// Repeats on a fixed schedule (an rrule), or this many days after it's done.
    var recurrence: String?
    var repeatAfter: Int?
    /// Days a repeating task was done (YYYY-MM-DD).
    var completions: [String] = []
    var estimate: Int?
    var parentId: String?
    /// The notes as plain text, for search and previews (Sync/Codec.swift makes it from `doc`).
    var notes = ""
    /// The notes as the laptop's editor keeps them (TipTap JSON): edited as is by the phone's notes
    /// editor (NotesEditor.swift), so nothing the laptop wrote is lost. nil: none yet, or only `notes`.
    var doc: JSON?
    /// Its own reminder: "none", minutes before each block, or a time (Reminders.swift). nil: the phone's choice.
    var remind: String?
    var order = 0
    var completedAt: Date?
    var createdAt = ""
    /// Only shows from its do day: kept out of Later (for daily routines like Quran or Anki).
    var onlyOnDay = false
    /// A part's own days within its parent's (see Parts.swift): weekdays (0 = Sunday) under a
    /// repeating parent, or which day of a multi-day parent's span (0 = the first).
    var partWeekdays: [Int] = []
    var partDay: Int?

    /// "Every day", "Every Mon, Wed", "3 days after done"…; nil when it doesn't repeat. Setting it
    /// sets the schedule (Sync/Codec.swift reads and writes the rule).
    var repeats: String? {
        get { describeRepeat(recurrence, repeatAfter, doDate) }
        set { (recurrence, repeatAfter) = parseRepeat(newValue) }
    }

    var isMultiDay: Bool { if let s = doDate, let e = doEnd { return e > s } else { return false } }
    func onDay(_ d: Date) -> Bool {
        guard let s = doDate else { return false }
        return startOfDay(d) >= startOfDay(s) && startOfDay(d) <= startOfDay(doEnd ?? s)
    }
    func doneOn(_ d: Date) -> Bool { done || (isMultiDay && daysDone.contains(startOfDay(d))) }
    /// A repeating task ticked on `d`, so it has moved on to its next day: listed in that day's Done too.
    func tickedOn(_ d: Date) -> Bool { !isMultiDay && completions.contains(ymd(d)) && (doDate.map { startOfDay($0) > startOfDay(d) } ?? false) }
    /// "Day 2 of 5" while it's under way.
    func spanDay(_ d: Date) -> (n: Int, of: Int)? {
        guard isMultiDay, onDay(d), let s = doDate, let e = doEnd else { return nil }
        return (daysBetween(s, d) + 1, daysBetween(s, e) + 1)
    }
}

struct Block: Identifiable, Hashable { let id: String; var taskId: String; var start: Date; var end: Date; var done = false; var doneAt: Date? = nil }
/// Time tracked on a task (a pomodoro, the stopwatch, or a ticked block), or on a class or space
/// with no task (from the Timer tab).
struct Entry: Identifiable, Hashable { let id: String; var taskId: String?; var courseId: String? = nil; var spaceId: String? = nil; var start: Date; var end: Date?; var pomodoro = false }
struct FocusRange: Identifiable, Hashable { var id = UUID(); var start: Int; var end: Int }
struct DateHours: Identifiable, Hashable { let id: String; var name: String; var from: Date; var to: Date; var hours: [Date: [FocusRange]] }

enum TimerPhase { case idle, running, paused }

// MARK: - Store

@MainActor @Observable final class Store {
    /// The one store, so the widgets' and Live Activity's buttons reach it (AppActions.swift).
    static let shared = Store()

    var spaces: [Space] = []
    var courses: [Course] = []
    var events: [CalEvent] = []
    var tasks: [PTask] = []
    var blocks: [Block] = []
    /// Weekday (1 = Sunday … 7 = Saturday) → focus stretches.
    var focus: [Int: [FocusRange]] = [:]
    var dateHours: [DateHours] = []
    var filter: String?

    // UI state shared across tabs
    var day = startOfDay(Date())
    var weekView = false
    var showRoutine = false
    var openTask: String?
    /// The calendar asked to add a task at this time (the sheet shows the question).
    var createAt: Date?
    /// How far up the sheet is.
    var detent: PresentationDetent = .height(140)
    var toast: String?
    var tab = 0
    /// More (Routine, stats, settings, help), in its own sheet over everything, as a task opens.
    var showMore = false
    /// How tall an hour is on the day calendar; pinch changes it.
    var hourHeight: CGFloat = { let h = UserDefaults.standard.double(forKey: "hourHeight"); return h > 0 ? h : 60 }()
    func saveZoom() { UserDefaults.standard.set(Double(hourHeight), forKey: "hourHeight") }

    var entries: [Entry] = []
    /// Synced: the records behind everything above (Sync/), and what was last read from them.
    @ObservationIgnored let records = RecordStore()
    @ObservationIgnored var shadow: [String: RecordData] = [:]
    /// The screenshot sample: nothing is read from or written to the records.
    @ObservationIgnored var sampleMode = false

    // Timer
    var timerTask: String?
    /// "work", "short" or "long" (a pomodoro's break).
    var timerPhaseName = "work"
    var timerPhase: TimerPhase = .idle
    var timerEnds = Date()
    var timerLeft: TimeInterval = 25 * 60
    /// "pomodoro" or "stopwatch" (a plain timer that counts up).
    var timerMode = "pomodoro"
    /// What a timer with no task counts toward: a class, else a space. Neither: not tracked.
    var timerCourse: String?
    var timerSpace: String?
    var timerRound = 1
    /// A plain timer: when it would have started had it never paused (running), or its time so far (paused).
    var timerStarted = Date()
    var timerElapsed: TimeInterval = 0
    // The pomodoro settings (synced; Settings → Timer on the laptop).
    /// The calendar's hours (the laptop's Settings → Calendar, synced as settings.dayStart/dayEnd).
    var dayStartHour = 7
    var dayEndHour = 23
    func setDayHours(start: Int, end: Int) {
        dayStartHour = start; dayEndHour = max(start + 1, end)
        records.write("settings", "singleton", ["dayStart": .string(String(format: "%02d:00", dayStartHour)), "dayEnd": .string(String(format: "%02d:00", dayEndHour))])
    }
    var pomodoroLength: TimeInterval = 25 * 60
    var pomodoroShort = 5
    var pomodoroLong = 15
    var pomodoroEvery = 4
    var pomodoroSound = true

    init() {
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "shotSample") { sampleMode = true; loadSample(); return }
        #endif
        records.onRemoteChange = { [weak self] in self?.load() }
        load()
    }

    func space(_ id: String?) -> Space? { spaces.first { $0.id == id } }
    /// A new day: subtasks of a repeating task ticked on an earlier day open again, even if the
    /// task itself wasn't ticked (ticking it is what normally reopens them). As the web does.
    func reopenStaleParts() {
        let today = startOfDay(Date())
        for k in tasks where k.parentId != nil && k.done {
            guard let at = k.completedAt, at < today, let p = task(k.parentId), !p.done, p.repeats != nil else { continue }
            update(k.id) { $0.done = false; $0.completedAt = nil }
        }
    }
    /// An event's own reminder (every meeting): written straight to its record, which the phone otherwise only reads.
    func setEventRemind(_ id: String, _ v: String?) {
        records.write("events", id, ["remind": .of(v)])
        for i in events.indices where events[i].id == id { events[i].remind = v }
    }
    func course(_ id: String?) -> Course? { courses.first { $0.id == id } }
    func task(_ id: String?) -> PTask? { tasks.first { $0.id == id } }
    func index(_ id: String) -> Int? { tasks.firstIndex { $0.id == id } }
    func subtasks(_ id: String) -> [PTask] { tasks.filter { $0.parentId == id } }
    func blocks(of id: String) -> [Block] { blocks.filter { $0.taskId == id }.sorted { $0.start < $1.start } }
    func blocks(on day: Date) -> [Block] { blocks.filter { sameDay($0.start, day) && task($0.taskId) != nil } }
    /// Each event's occurrence on that day, if it has one, with its times moved to that day.
    func events(on day: Date) -> [CalEvent] { events.compactMap { occurrence(of: $0, on: day) } }
    func focus(on day: Date) -> [FocusRange] {
        if let o = dateHours.first(where: { startOfDay(day) >= startOfDay($0.from) && startOfDay(day) <= startOfDay($0.to) }) {
            return o.hours[startOfDay(day)] ?? []
        }
        return focus[cal.component(.weekday, from: day)] ?? []
    }
    func color(of t: PTask) -> Color { space(t.spaceId)?.color ?? Theme.gray }

    func say(_ text: String) {
        toast = text
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { if self.toast == text { self.toast = nil } }
    }

    // MARK: Lists

    struct Groups { var today: [PTask] = []; var scheduled: [PTask] = []; var needsDay: [PTask] = []; var later: [PTask] = []; var inbox: [PTask] = []
        /// "Only show it on the day" tasks before their day, in a folded list.
        var everyDay: [PTask] = []
        /// Parts listed in Later: the day each is next on (they have no do day of their own).
        var laterOn: [String: Date] = [:] }

    func groups(_ today: Date = Date(), allSpaces: Bool = false) -> Groups {
        var g = Groups()
        for t in tasks where t.parentId == nil && (allSpaces || filter == nil || t.spaceId == filter) {
            if t.done && !(t.doDate.map { sameDay($0, today) } ?? false) { continue }
            if let d = t.doDate {
                if startOfDay(d) <= startOfDay(today) {
                    let hasBlock = blocks(of: t.id).contains { sameDay($0.start, today) && !$0.done }
                    if hasBlock && !t.doneOn(today) { g.scheduled.append(t) } else { g.today.append(t) }
                } else if t.onlyOnDay { g.everyDay.append(t) } else { g.later.append(t) }
                // Ticked today and moved on: also in today's Done (routines still wait in Every day).
                if t.tickedOn(today) { g.today.append(t) }
                // Done for today with days still to come: also in Later, on its next day.
                if t.isMultiDay, t.doneOn(today), !t.done, let e = t.doEnd, startOfDay(e) > startOfDay(today), startOfDay(d) <= startOfDay(today) {
                    g.later.append(t); g.laterOn[t.id] = addDays(startOfDay(today), 1)
                }
            } else if t.due != nil { g.needsDay.append(t) } else { g.inbox.append(t) }
        }
        g.today.sort { ($0.doneOn(today) ? 1 : 0, $0.order) < ($1.doneOn(today) ? 1 : 0, $1.order) }
        // By the time of today's next block still to do (not the task's first block ever, which can
        // be on an earlier day), as the laptop sorts Scheduled.
        let at = { (t: PTask) in self.blocks(of: t.id).first { sameDay($0.start, today) && !$0.done }?.start ?? .distantFuture }
        // Parts blocked today join Scheduled at their time (their parent stays where it is).
        g.scheduled += scheduledParts(parents: Set((g.today + g.scheduled).map(\.id)), on: today)
        g.scheduled.sort { at($0) < at($1) }
        // Parts with days of their own (Kahf on Fridays, day 3 of a paper), on their next day, to plan.
        for (k, on) in partsAhead(today, allSpaces: allSpaces) { g.later.append(k); g.laterOn[k.id] = on }
        g.later.sort { (g.laterOn[$0.id] ?? $0.doDate ?? .distantFuture) < (g.laterOn[$1.id] ?? $1.doDate ?? .distantFuture) }
        g.everyDay.sort { ($0.doDate ?? .distantFuture) < ($1.doDate ?? .distantFuture) }
        g.needsDay.sort { ($0.due ?? .distantFuture) < ($1.due ?? .distantFuture) }
        return g
    }

    /// A row's second line: class, day of a span, block, due.
    func meta(_ t: PTask, today: Date = Date()) -> String {
        var parts: [String] = []
        if let c = course(t.courseId) { parts.append(c.name) } else if let s = space(t.spaceId) { parts.append(s.name) }
        if t.isMultiDay && t.daysDone.contains(startOfDay(today)) { parts.append("Done for today · back tomorrow") }
        else if let sd = t.spanDay(today) { parts.append(sd.n == sd.of ? "Last day" : "Day \(sd.n) of \(sd.of)") }
        if let b = blocks(of: t.id).first(where: { sameDay($0.start, today) && !$0.done }) { parts.append(fmtTime(b.start)) }
        if let r = t.repeats { parts.append(r.lowercased()) }
        if let e = t.estimate { parts.append("~\(fmtMinutes(e))") }
        if let d = t.due, !t.done { parts.append("due \(doLabel(d).lowercased())") }
        if let d = t.doDate, startOfDay(d) > startOfDay(today), !t.isMultiDay { parts.append(doLabel(d)) }
        // A part listed in Later: the day it's next on.
        if t.isPart, let on = partsAhead(today, allSpaces: true).first(where: { $0.part.id == t.id })?.on { parts.append(doLabel(on)) }
        return parts.joined(separator: " · ")
    }

    // MARK: Changes

    @discardableResult
    func add(_ p: Parsed, parent: String? = nil) -> String {
        let id = UUID().uuidString.lowercased()
        // A new task goes to the top of its list; a new subtask to the bottom of its parent's.
        let order = parent.map { pid in (subtasks(pid).map(\.order).max() ?? 0) + 1 } ?? (min(0, tasks.map(\.order).min() ?? 0) - 1)
        var t = PTask(id: id, title: p.title, spaceId: p.spaceId, courseId: p.courseId, doDate: p.doDate.map(startOfDay), due: p.due, estimate: p.estimate, parentId: parent, order: order, createdAt: localDT(Date()))
        t.recurrence = p.recurrence
        if let s = parent.flatMap(task) { t.spaceId = t.spaceId ?? s.spaceId; t.courseId = t.courseId ?? s.courseId }
        if let e = p.doEnd { t.doEnd = startOfDay(e) }
        tasks.append(t)
        if let s = p.blockStart { blocks.append(Block(id: UUID().uuidString.lowercased(), taskId: id, start: s, end: s.addingTimeInterval(Double((p.estimate ?? 60) * 60)))) }
        return id
    }

    func update(_ id: String, _ change: (inout PTask) -> Void) { if let i = index(id) { change(&tasks[i]) } }

    /// The checkbox: a multi-day task is done for that day; anything else is finished (or reopened).
    func toggle(_ id: String, on day: Date = Date()) {
        guard let t = task(id) else { return }
        if t.isMultiDay && t.onDay(day) && !sameDay(day, t.doEnd!) && !t.done {
            let d = startOfDay(day)
            update(id) { if $0.daysDone.contains(d) { $0.daysDone.remove(d) } else { $0.daysDone.insert(d) } }
            if task(id)!.daysDone.contains(d) { settleWithKids(id, day: day); say("Done for today: \(t.title). Back tomorrow.") }
            return
        }
        // A repeating task is one record: today joins its completions and it moves to the next
        // date (spec §5), reopening its subtasks.
        if t.repeats != nil && !t.done {
            let today = startOfDay(Date())
            // Today's blocks, its own and its parts', are done with it.
            settleWithKids(id, day: today)
            let next = nextOccurrence(t, doneOn: today)
            update(id) { r in
                r.completions.append(ymd(today))
                if let n = next {
                    let len = r.isMultiDay ? daysBetween(r.doDate!, r.doEnd!) : 0
                    r.doDate = n
                    if len > 0 { r.doEnd = addDays(n, len) }
                }
            }
            for k in subtasks(id) { update(k.id) { $0.done = false } }
            say("Done: \(t.title). Next: \(next.map { doLabel($0).lowercased() } ?? "not scheduled")")
            return
        }
        let finishing = !t.done
        update(id) { $0.done.toggle() }
        if finishing { settleWithKids(id, day: nil); for k in subtasks(id) { update(k.id) { $0.done = true } }; say("Done: \(t.title)") }
        // The last of today's parts asks whether the parent is done.
        if finishing, t.isPart, let k = task(id) { askAboutParent(of: k) }
    }

    /// A task and its open subtasks are done (for `day`, or for good): settle all their blocks.
    func settleWithKids(_ id: String, day: Date?) {
        for k in subtasks(id) where !k.done { settle(k.id, day: day) }
        settle(id, day: day)
    }

    /// Finishing early: blocks under way are ticked, later ones go (that day, or from now on).
    func settle(_ id: String, day: Date?) {
        let now = Date()
        for i in blocks.indices.reversed() where blocks[i].taskId == id && !blocks[i].done {
            if let d = day, !sameDay(blocks[i].start, d) { continue }
            if blocks[i].start <= now { blocks[i].done = true } else { blocks.remove(at: i) }
        }
    }

    func tomorrow(_ id: String) {
        update(id) { t in
            let len = t.isMultiDay ? daysBetween(t.doDate!, t.doEnd!) : 0
            t.doDate = addDays(startOfDay(Date()), 1)
            if len > 0 { t.doEnd = addDays(t.doDate!, len) }
        }
        say("Moved to tomorrow")
    }

    func delete(_ id: String) {
        let title = task(id)?.title ?? "task"
        tasks.removeAll { $0.id == id || $0.parentId == id }
        blocks.removeAll { $0.taskId == id }
        if openTask == id { openTask = nil }
        say("Deleted \(title)")
    }

    // Blocks
    func tickBlock(_ id: String) {
        guard let i = blocks.firstIndex(where: { $0.id == id }) else { return }
        blocks[i].done.toggle()
        let b = blocks[i]
        guard b.done, let t = task(b.taskId) else { return }
        let day = blocks.filter { $0.taskId == t.id && sameDay($0.start, b.start) }
        say("Done: \(t.title) \(fmtTime(b.start))")
        if day.allSatisfy(\.done) {
            // A part's last block today just ticks the part (and may ask about its parent).
            if t.isPart { if !t.done { toggle(t.id) }; return }
            if t.isMultiDay && !sameDay(b.start, t.doEnd!) { update(t.id) { $0.daysDone.insert(startOfDay(b.start)) }; say("Done: \(t.title). Day done.") }
            else { pendingFinish = t.id }
        }
    }
    /// Set when a task's last block was ticked: the UI asks whether to finish it.
    var pendingFinish: String?
    /// Set when the last of a parent's parts today was ticked: the UI asks about the parent.
    var pendingParent: String?
    /// Parents whose parts are shown under them (kept on this phone).
    var openParts: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "openParts") ?? []) {
        didSet { UserDefaults.standard.set(Array(openParts), forKey: "openParts") }
    }
    /// Task groups folded from their heading (Every day starts folded), kept on this phone.
    var foldedGroups: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "foldedGroups") ?? ["everyDay"]) {
        didSet { UserDefaults.standard.set(Array(foldedGroups), forKey: "foldedGroups") }
    }

    func removeBlock(_ id: String) { blocks.removeAll { $0.id == id }; say("Removed the block") }
    func blockTomorrow(_ id: String) {
        guard let i = blocks.firstIndex(where: { $0.id == id }) else { return }
        blocks[i].start = addDays(blocks[i].start, 1); blocks[i].end = addDays(blocks[i].end, 1); say("Moved to tomorrow")
    }
    func duplicateBlock(_ id: String) {
        guard let b = blocks.first(where: { $0.id == id }) else { return }
        let len = b.end.timeIntervalSince(b.start)
        blocks.append(Block(id: UUID().uuidString.lowercased(), taskId: b.taskId, start: b.end, end: b.end.addingTimeInterval(len))); say("Added a block after it")
    }
    // Holding a task in the list: the card drops to show the calendar, and comes back up when the
    // menu closes, unless the task was dragged out, in which case it waits for the drop.
    private var heightBeforePeek: PresentationDetent?
    /// The card is down for a held or dragged task: it stays down (its own pull can't raise it) until the drop.
    var peeking: Bool { heightBeforePeek != nil }
    var draggingTask = false
    /// The task being dragged to the calendar, for its ghost block (title and length).
    var draggedTaskId: String?
    /// A block being moved on the calendar (it dims while it's dragged).
    var draggedBlockId: String?
    /// The dragged task has been over the calendar (so bringing it back to the card cancels).
    var dragReachedCalendar = false
    func peekCalendar() {
        guard tab == 0, heightBeforePeek == nil, detent != .height(140) else { return }
        heightBeforePeek = detent
        withAnimation(.snappy) { detent = .height(140) }
    }
    /// The menu closed: back up, after a moment (a drag that started takes over instead).
    func endPeek() {
        // A drag that started (beginDrag, called as it starts) keeps the card down until the task
        // is dropped on the calendar or brought back over the card.
        Task { @MainActor in
            // Long enough for a drag pulled out of the menu to have started.
            try? await Task.sleep(for: .milliseconds(450))
            if !draggingTask { restorePeek() }
        }
    }
    /// A task lifted from the list: the card stays down for the drag.
    func beginDrag(_ id: String) { draggingTask = true; draggedTaskId = id; draggedBlockId = nil; peekCalendar() }
    /// A block lifted from the calendar to move it.
    func beginBlockDrag(_ id: String) { draggingTask = true; draggedBlockId = id; draggedTaskId = nil; dragReachedCalendar = true; peekCalendar() }
    /// A block moved to a new start, keeping its length.
    func moveBlock(_ id: String, to start: Date) {
        guard let i = blocks.firstIndex(where: { $0.id == id }) else { return }
        let len = blocks[i].end.timeIntervalSince(blocks[i].start)
        blocks[i].start = start; blocks[i].end = start.addingTimeInterval(len)
    }
    /// The card was moved by hand while it was down: that's where it stays.
    func peekOverridden() { heightBeforePeek = nil; draggingTask = false; draggedBlockId = nil; dragReachedCalendar = false }
    /// A dragged task was dropped (or the drag ended): back to the card's height.
    func restorePeek() {
        draggingTask = false; dragReachedCalendar = false; draggedBlockId = nil
        if let h = heightBeforePeek { withAnimation(.snappy) { detent = h } }
        heightBeforePeek = nil
    }

    func addBlock(_ taskId: String, start: Date) {
        let len = Double((task(taskId)?.estimate ?? 60) * 60)
        blocks.append(Block(id: UUID().uuidString.lowercased(), taskId: taskId, start: start, end: start.addingTimeInterval(len)))
        // The first block plans a task for that day; a part follows its parent's days instead.
        if let t = task(taskId), t.doDate == nil, !t.isPart { update(taskId) { $0.doDate = startOfDay(start) } }
    }

    // Timer
    // The timer is a synced record (Sync/Codec.swift), so one started here shows on the laptop.
    func start(_ id: String) { start(taskId: id) }
    /// Starts a pomodoro or plain timer on a task, a class or a space, or on nothing (not tracked).
    func start(taskId: String? = nil, courseId: String? = nil, spaceId: String? = nil, mode: String = "pomodoro") {
        if sampleMode {
            timerTask = taskId; timerCourse = taskId == nil ? courseId : nil; timerSpace = taskId == nil && courseId == nil ? spaceId : nil
            timerMode = mode; timerPhaseName = "work"; timerRound = 1; timerPhase = .running
            timerEnds = Date().addingTimeInterval(pomodoroLength); timerStarted = Date()
        } else { timerStart(taskId: taskId, courseId: courseId, spaceId: spaceId, mode: mode) }
        // Started from a task, a widget or the Live Activity: the Timer opens at mid height (it fits
        // there, and the calendar stays in view). Started on the Timer itself, it stays as it is.
        openTimer(fromButton: false)
    }

    /// The card's height when the Timer opened, and the Timer's own then: closing goes back to the
    /// first unless the Timer was resized meanwhile (the latest choice wins). Not kept between launches.
    private var heightBeforeTimer: PresentationDetent?
    private var timerOpenedAt: PresentationDetent?

    /// Opens the Timer. From the timer button it opens at the card's height but never below medium
    /// (small or medium: medium; large: large); from anywhere else, at medium.
    func openTimer(fromButton: Bool) {
        guard tab != 1 else { return }
        heightBeforeTimer = detent
        let at: PresentationDetent = fromButton && detent == .large ? .large : .medium
        tab = 1; detent = at; timerOpenedAt = at
    }

    /// The Timer's close button: back to the card at the height it had, unless the Timer was resized
    /// (then the card keeps the Timer's height). Pulling it to the bottom closes it at small.
    func closeTimer() {
        let resized = detent != timerOpenedAt
        tab = 0
        if !resized, let h = heightBeforeTimer { detent = h }
        heightBeforeTimer = nil; timerOpenedAt = nil
    }

    /// Pulled to the bottom: the Timer closes and the card stays small.
    func timerPulledDown() { tab = 0; heightBeforeTimer = nil; timerOpenedAt = nil }
    func pause() {
        if sampleMode { timerLeft = max(0, timerEnds.timeIntervalSinceNow); timerElapsed = Date().timeIntervalSince(timerStarted); timerPhase = .paused } else { timerPause() }
    }
    func resume() {
        if sampleMode { timerEnds = Date().addingTimeInterval(timerLeft); timerStarted = Date().addingTimeInterval(-timerElapsed); timerPhase = .running } else { timerResume() }
    }
    func stop() { if sampleMode { timerPhase = .idle; timerTask = nil; timerCourse = nil; timerSpace = nil } else { timerStop() } }
    func remaining(at now: Date = Date()) -> TimeInterval { timerPhase == .paused ? timerLeft : max(0, timerEnds.timeIntervalSince(now)) }
    /// A plain timer's time so far.
    func elapsed(at now: Date = Date()) -> TimeInterval { timerPhase == .paused ? timerElapsed : max(0, now.timeIntervalSince(timerStarted)) }
    /// The current phase's length: work or a break.
    var phaseLength: TimeInterval { timerPhaseName == "short" ? Double(pomodoroShort) * 60 : timerPhaseName == "long" ? Double(pomodoroLong) * 60 : pomodoroLength }
    /// What the running timer counts toward, for showing it: its task, class or space. Nil: not tracked.
    var timerTarget: (title: String, color: Color)? {
        if let t = task(timerTask) { return (t.title, color(of: t)) }
        if let c = course(timerCourse) { return (c.name, space(c.spaceId)?.color ?? Theme.gray) }
        if let sp = space(timerSpace) { return (sp.name, sp.color) }
        return nil
    }

    // MARK: Sample data

    private func loadSample() {
        let today = startOfDay(Date())
        spaces = [
            Space(id: "uci", name: "UCI", color: Theme.blue, tag: "uci", hex: 0x7FB0FF),
            Space(id: "iok", name: "Institute", color: Theme.gold, tag: "institute", hex: 0xE6BF5C),
            Space(id: "me", name: "Personal", color: Theme.gray, tag: "personal", hex: 0xA3ACA8),
        ]
        courses = [
            Course(id: "wr", name: "WR 39C", alias: "wr39", spaceId: "uci"),
            Course(id: "rel", name: "World Religions II", alias: "rel2", spaceId: "uci"),
            Course(id: "ics", name: "ICS 33", alias: "ics33", spaceId: "uci"),
            Course(id: "fiqh", name: "Fiqh: Ṭahārah", alias: "fiqh", spaceId: "iok"),
        ]
        events = [
            CalEvent(id: "e1", title: "ICS 33 lecture", start: at(today, 600), end: at(today, 650), isClass: true, spaceId: "uci"),
            CalEvent(id: "e2", title: "Juma", start: at(today, 750), end: at(today, 810), isClass: false, spaceId: "me", routine: true),
            CalEvent(id: "e3", title: "Fiqh class", start: at(addDays(today, 1), 600), end: at(addDays(today, 1), 720), isClass: true, spaceId: "iok"),
        ]
        tasks = [
            PTask(id: "t1", title: "Final Paper", spaceId: "uci", courseId: "rel", doDate: today, doEnd: addDays(today, 4), due: at(addDays(today, 4), 1439), estimate: 120, notes: "Thesis ideas\nCompare ritual purity in the two traditions.\n☐ Find 3 primary sources\n• Chapter 4 of Smith", order: 0),
            PTask(id: "t1a", title: "Choose thesis", spaceId: "uci", courseId: "rel", done: true, parentId: "t1"),
            PTask(id: "t1b", title: "Skeleton outline", spaceId: "uci", courseId: "rel", estimate: 45, parentId: "t1"),
            PTask(id: "t1c", title: "Compile sources", spaceId: "uci", courseId: "rel", estimate: 60, parentId: "t1"),
            PTask(id: "t2", title: "Anki", spaceId: "iok", doDate: today, recurrence: "FREQ=DAILY", estimate: 30, order: 1),
            { var k = PTask(id: "t2a", title: "Kahf", spaceId: "iok", parentId: "t2"); k.partWeekdays = [5]; return k }(),
            PTask(id: "t3", title: "Call home", spaceId: "me", doDate: today, estimate: 15, order: 2),
            PTask(id: "t4", title: "Read ch. 3", spaceId: "uci", courseId: "wr", doDate: today, estimate: 90, order: 3),
            PTask(id: "t5", title: "Lab 2 quiz", spaceId: "uci", courseId: "ics", due: at(today, 900), order: 4),
            PTask(id: "t6", title: "Midterm review", spaceId: "uci", courseId: "ics", doDate: addDays(today, 3), order: 5),
            PTask(id: "t7", title: "Buy notebook", spaceId: "me", order: 6),
            PTask(id: "t8", title: "Fiqh: review lesson 8", spaceId: "iok", courseId: "fiqh", doDate: today, order: 7),
            PTask(id: "t9", title: "Workout", spaceId: "me", doDate: addDays(today, 1), recurrence: "FREQ=WEEKLY;BYDAY=SU,MO,FR,SA", estimate: 90, order: 8),
        ]
        // Final Paper's notes as the laptop writes them (headings, marks, a checklist, a task link, a card).
        let sampleDoc = #"""
        {"type": "doc", "content": [{"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Notes on the thesis"}]}, {"type": "paragraph", "content": [{"type": "text", "text": "Confucianism changed with the needs of each age, from "}, {"type": "text", "marks": [{"type": "bold"}], "text": "Kongzi"}, {"type": "text", "text": " through "}, {"type": "text", "marks": [{"type": "italic"}], "text": "Mencius and Xunzi"}, {"type": "text", "text": " to modern devotional practice."}]}, {"type": "heading", "attrs": {"level": 3}, "content": [{"type": "text", "text": "Skeleton outline"}]}, {"type": "taskList", "content": [{"type": "taskItem", "attrs": {"checked": true}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Intro paragraph"}]}]}, {"type": "taskItem", "attrs": {"checked": false}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Background: religions change with what people want"}]}]}, {"type": "taskItem", "attrs": {"checked": false}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Thesis"}]}]}]}, {"type": "paragraph", "content": [{"type": "text", "text": "See also "}, {"type": "taskRef", "attrs": {"id": "t1c", "title": "Compile sources"}}, {"type": "text", "text": " "}]}, {"type": "blockquote", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "“Li is the outward form of ren.”"}]}]}, {"type": "linkCard", "attrs": {"href": "https://plato.stanford.edu/entries/confucius/", "title": "Confucius", "source": "plato.stanford.edu"}}, {"type": "orderedList", "attrs": {"start": 1}, "content": [{"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Founding and basics: Kongzi, Li, Ren, Xiao"}]}]}, {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "First major shift: Mencius and Xunzi"}]}]}]}]}
        """#
        if let d = try? JSONDecoder().decode(JSON.self, from: Data(sampleDoc.utf8)), let i = tasks.firstIndex(where: { $0.id == "t1" }) {
            tasks[i].doc = d; tasks[i].notes = docToText(d)
        }
        blocks = [
            Block(id: "b1", taskId: "t1", start: at(today, 900), end: at(today, 1020)),
            Block(id: "b2", taskId: "t4", start: at(today, 840), end: at(today, 900)),
            Block(id: "b3", taskId: "t3", start: at(today, 1140), end: at(today, 1155)),
            Block(id: "b4", taskId: "t1", start: at(addDays(today, 1), 600), end: at(addDays(today, 1), 720)),
            Block(id: "b5", taskId: "t1c", start: at(today, 1050), end: at(today, 1110)),
        ]
        let weekday = [FocusRange(start: 540, end: 660), FocusRange(start: 840, end: 960)]
        focus = [2: [FocusRange(start: 900, end: 1050)], 3: weekday, 4: [], 5: weekday, 6: [FocusRange(start: 900, end: 1050)], 7: [FocusRange(start: 600, end: 720)], 1: []]
    }
}
