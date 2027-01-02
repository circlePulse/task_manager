// The app's data for the prototype: sample spaces, classes, events, tasks and blocks, kept in
// memory. Screens only talk to `Store`, so real sync can replace it later.
import SwiftUI
import Observation

// MARK: - Dates

let cal = Calendar.current
// (startOfDay, addDays, daysBetween and sameDay: Sync/LocalDates.swift.)
func at(_ day: Date, _ minutes: Int) -> Date { cal.date(byAdding: .minute, value: minutes, to: startOfDay(day))! }
func minutesOf(_ d: Date) -> Int { cal.component(.hour, from: d) * 60 + cal.component(.minute, from: d) }
/// The first day of the week, 0 = Sunday or 1 = Monday: Settings → Calendar's "Week starts on", not
/// the phone's region (Store.weekStart keeps it).
nonisolated(unsafe) private(set) var weekStartsOn = 1
func weekOf(_ d: Date) -> Date { addDays(startOfDay(d), -((cal.component(.weekday, from: d) + 6 - weekStartsOn) % 7)) }

func fmtTime(_ d: Date) -> String { d.formatted(date: .omitted, time: .shortened) }
func fmtDay(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day()) }
func fmtWeekday(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated)) }
func fmtMinutes(_ m: Int) -> String { m < 60 ? "\(m)m" : m % 60 == 0 ? "\(m / 60)h" : "\(m / 60)h \(m % 60)m" }
func doLabel(_ d: Date, today: Date = Date()) -> String {
    let n = daysBetween(today, d)
    return n == 0 ? "Today" : n == 1 ? "Tomorrow" : n == -1 ? "Yesterday" : fmtDay(d)
}

// MARK: - Model

struct Space: Identifiable, Hashable { let id: String; var name: String; var tag: String
    /// Its light-mode colour, the one that syncs (Shared/SpaceColors.swift has dark mode's).
    var hex: UInt32 = SpaceColor.gray
    var order = 0
    var archived = false
    /// For dots, edges and tints.
    var color: Color { Color(space: hex) }
    /// For words.
    var ink: Color { Color(spaceInk: hex) } }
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
    /// Occurrences moved on their own, by the date they first had (YYYY-MM-DD).
    var moved: [String: EventMove] = [:]
    /// On an occurrence that was moved: the date it was moved from (its key in `moved`).
    var orig: String? = nil
}
struct DateSpan: Hashable { var from: String; var to: String }
struct EventMove: Hashable { var start: Date; var end: Date }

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
    /// Days it was done, for a task on more than one day (repeating, multi-day, or a part of one):
    /// the day model (Occur.swift). Read from doneDays and the older completions and daysDone.
    var doneDays: Set<Date> = []
    /// Days of a repeating task skipped, and days moved (from the rule's day to another).
    var skipDays: Set<Date> = []
    var movedDays: [Date: Date] = [:]
    /// Repeats on a fixed schedule (an rrule), or this many days after it's done. doDate is the
    /// series' first day; it doesn't move as days are ticked.
    var recurrence: String?
    var repeatAfter: Int?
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
    /// A repeating task: also show it on days after today (off: only on today). spec/RULES.md §10.
    var showAhead = false
    /// A part's own days within its parent's (see Parts.swift): weekdays (0 = Sunday) under a
    /// repeating parent, or which day of a multi-day parent's span (0 = the first).
    var partWeekdays: [Int] = []
    var partDay: Int?
    /// A repeating task's usual time ("16:30"). Its blocks come from it (the web's src/data/usual.ts).
    var usualAt: String?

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
    /// "Day 2 of 5" while it's under way.
    func spanDay(_ d: Date) -> (n: Int, of: Int)? {
        guard isMultiDay, onDay(d), let s = doDate, let e = doEnd else { return nil }
        return (daysBetween(s, d) + 1, daysBetween(s, e) + 1)
    }
}

struct Block: Identifiable, Hashable { let id: String; var taskId: String; var start: Date; var end: Date; var done = false; var doneAt: Date? = nil }
/// Time tracked on a task (a pomodoro, the stopwatch, or a ticked block), or on a class or space
/// with no task (from the Timer tab).
struct Entry: Identifiable, Hashable { let id: String; var taskId: String?; var courseId: String? = nil; var spaceId: String? = nil; var start: Date; var end: Date?; var pomodoro = false
    /// The block whose ticking logged it (Undo.swift): unticking that block takes it back off.
    var blockId: String? = nil }
/// A stretch of focus hours (minutes). Its space and note only change how it looks.
struct FocusRange: Identifiable, Hashable {
    var id = UUID(); var start: Int; var end: Int; var spaceId: String?; var note: String?
    /// The same stretch for another day.
    var copy: FocusRange { FocusRange(start: start, end: end, spaceId: spaceId, note: note) }
    func same(as o: FocusRange) -> Bool { start == o.start && end == o.end && spaceId == o.spaceId && note == o.note }
}
/// Dates with focus hours of their own: custom days (Ramadan, a trip), or with `block`, one of the
/// blocks the laptop makes of the terms ("UCI + Seminary", "Break"; spec/SCHEDULE.md §7).
struct DateHours: Identifiable, Hashable {
    let id: String; var name: String; var from: Date; var to: Date; var hours: [Date: [FocusRange]]; var block: String? = nil
    func covers(_ day: Date) -> Bool { let d = startOfDay(day); return d >= startOfDay(from) && d <= startOfDay(to) }
    /// A block's hours on a weekday (1 is Sunday): they're the same every week.
    subscript(weekday wd: Int) -> [FocusRange] {
        get { let first = addDays(startOfDay(from), (wd - cal.component(.weekday, from: from) + 7) % 7); return hours[first] ?? [] }
        set { for d in hours.keys where cal.component(.weekday, from: d) == wd { hours[d] = newValue } }
    }
    /// Custom days win over a block, then the one starting latest, then the shortest (src/lib/focus.ts, overrideOn).
    func beats(_ o: DateHours) -> Bool {
        if (block == nil) != (o.block == nil) { return block == nil }
        return from != o.from ? from > o.from : to < o.to
    }
}

enum TimerPhase { case idle, running, paused }

// MARK: - Store

/// A task whose day (or due date) is being picked in a sheet (CalMenus.swift).
struct DayPick: Identifiable { let id: String; var due = false }

/// A message at the top of the screen: a second line, a button, and (for a done-by-default
/// roll-up) a bar that drains over its time.
struct Toast: Equatable {
    var id = UUID()
    var text: String
    var sub: String? = nil
    var action: String? = nil
    var seconds: Double = 2.5
    var bar = false
    /// A second button, the main one, under the text ("Block those too").
    var more: String? = nil
    /// On one line, where there's no room for two (the Mac's panel and quick box).
    var line: String { [text, sub].compactMap { $0 }.joined(separator: " · ") }
}

@MainActor @Observable final class Store {
    /// The one store, so the widgets' and Live Activity's buttons reach it (AppActions.swift).
    static let shared = Store()

    var spaces: [Space] = []
    var courses: [Course] = []
    var events: [CalEvent] = []
    var tasks: [PTask] = [] { didSet { known.tasksChanged() } }
    var blocks: [Block] = [] { didSet { known.blocksChanged() } }
    /// What's worked out from those two, kept until they change (Known.swift).
    @ObservationIgnored let known = Known()
    /// Weekday (1 = Sunday … 7 = Saturday) → focus stretches.
    var focus: [Int: [FocusRange]] = [:]
    var dateHours: [DateHours] = []
    var filter: String?

    // UI state shared across tabs
    var day = startOfDay(Date()) {
        didSet {
            dayWasToday = sameDay(day, Date()) ? day : nil
            // Near the last page the calendar holds (or past it): its pages go around this day instead.
            if abs(daysBetween(pagesAround, day)) > Store.pageReach - 7 { pagesAround = startOfDay(day) }
        }
    }
    /// The calendar holds this many days of pages on each side of `pagesAround`. It moves as you go,
    /// so swiping and the arrows never run out of days.
    static let pageReach = 91
    private(set) var pagesAround = startOfDay(Date())
    /// The day shown, if it was today when it was picked or last looked at (toNewDay).
    @ObservationIgnored private var dayWasToday: Date? = startOfDay(Date())
    /// Goes up when the calendar moves to a new day by itself: its hours open at now again.
    var newDays = 0
    /// Where Day view's hours are scrolled to: the hour at the top, and the zoom it was read at (so a
    /// pinch reaches the other days too). Every day opens there, so swiping keeps the hours put, as
    /// on the laptop. Nil until you scroll: a day then opens at now.
    struct CalPlace: Equatable { var hour: CGFloat; var zoom: CGFloat }
    var calPlace: CalPlace?
    var weekView = false
    /// The month to pick a date from, under the calendar's header (GoToDate.swift).
    var showMonth = false
    var showRoutine = false
    var openTask: String?
    /// The calendar asked to add a task at this time (the sheet shows the question).
    var createAt: Date?
    #if os(iOS)
    /// Adding on the calendar: the draft being typed (CalDraft.swift, iPhone only), and a counter
    /// bumped when a tap or Add is turned away (a haptic).
    var calDraft: CalDraft?
    var draftNudge = 0
    #endif
    /// How far up the sheet is.
    var detent: PresentationDetent = .height(140)
    /// The message at the top of the screen (Toast).
    var toast: Toast?
    /// What the toast's button does (Undo, or Finish anyway).
    @ObservationIgnored var toastRun: (() -> Void)?
    /// What its second button does (Toast.more).
    @ObservationIgnored var toastMore: (() -> Void)?
    /// A finger is on it (ToastSwipe.swift): its time stands still, with `toastLeft` seconds to go.
    private(set) var toastHeld = false
    @ObservationIgnored private(set) var toastLeft = 0.0
    @ObservationIgnored private(set) var toastEnds = Date()
    /// The card's top edge on screen (for a toast just above it).
    var cardTop: CGFloat = 600
    var tab = 0
    /// More (My week, stats, settings, help), in its own sheet over everything, as a task opens.
    var showMore = false
    /// An event tapped on the calendar (its occurrence), for its sheet (EventSheets.swift).
    var openEvent: CalEvent?
    // Asked from a hold on the calendar (CalMenus.swift): just this one's time, a task for a class,
    // a repeating event's delete, a task's day or due date, and the task page open at its Schedule.
    var eventTime: CalEvent?
    var addForCourse: Course?
    var deletingEvent: CalEvent?
    var dayPick: DayPick?
    var openAtSchedule = false
    /// The Add event form: open, and the time it starts at (an empty slot), if any.
    var showNewEvent = false
    var newEventAt: Date?
    /// How tall an hour is on the day calendar; pinch changes it.
    var hourHeight: CGFloat = { let h = UserDefaults.standard.double(forKey: "hourHeight"); return h > 0 ? h : 60 }()
    func saveZoom() { UserDefaults.standard.set(Double(hourHeight), forKey: "hourHeight") }

    var entries: [Entry] = []
    /// Synced: the records behind everything above (Sync/), and what was last read from them.
    @ObservationIgnored let records = RecordStore()
    @ObservationIgnored var shadow: [String: RecordData] = [:]
    /// The same for the long lists, as the app has them: what still equals these needs no write.
    @ObservationIgnored var writtenTasks: [String: PTask] = [:]
    @ObservationIgnored var writtenBlocks: [String: Block] = [:]
    @ObservationIgnored var writtenHours: [String: DateHours] = [:]
    /// What the records were last read as (Codec.swift).
    @ObservationIgnored let readTasks = ReadRecords<PTask>()
    @ObservationIgnored let readBlocks = ReadRecords<Block>()
    @ObservationIgnored let readEvents = ReadRecords<CalEvent>()
    @ObservationIgnored let readEntries = ReadRecords<Entry>()
    @ObservationIgnored let readHours = ReadRecords<DateHours>()
    @ObservationIgnored let readFocus = ReadRecords<[Int: [FocusRange]]>()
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
        // Only what changed is written: the other may have a half hour from the laptop (7:30).
        var patch: RecordData = [:]
        let end = max(start + 1, end)
        if start != dayStartHour { patch["dayStart"] = .string(String(format: "%02d:00", start)) }
        if end != dayEndHour { patch["dayEnd"] = .string(String(format: "%02d:00", end)) }
        dayStartHour = start; dayEndHour = end
        records.write("settings", "singleton", patch)
    }
    /// How much of the calendar the card covers: the calendar runs on under the card (so its glass
    /// shows it), and this much room at its bottom lets the last hour scroll clear of the card.
    /// Low, the card's 140 pt; halfway up, about half the screen. Large covers it all anyway.
    var cardCoverExtra: CGFloat {
        guard detent == .medium else { return 140 }
        #if os(iOS)
        let screen = (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.screen.bounds.height ?? 850
        #else
        let screen: CGFloat = 850
        #endif
        return max(140, screen * 0.5)
    }
    /// The Inbox flags tasks due within this many days (synced as settings.dueSoonDays).
    var dueSoonDays = 3
    /// How long a block is when nothing says (synced as settings.defaultBlockMinutes).
    var defaultBlockMinutes = 60
    /// 0 = Sunday, 1 = Monday (synced as settings.weekStart).
    var weekStart = 1 { didSet { weekStartsOn = weekStart } }
    /// The weekdays (0 = Sunday) in the order a week shows them.
    var weekdaysInOrder: [Int] { (0..<7).map { ($0 + weekStart) % 7 } }
    /// The phone's calendar with weeks starting there, for iOS's own month pickers.
    var weekCalendar: Calendar { var c = cal; c.firstWeekday = weekStart + 1; return c }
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
    /// Parts of a repeating or multi-day task finished for good by an older app: done on the day
    /// they were finished instead (the day model ticks parts per day). As the web does.
    func normalizeDays() {
        // A repeating parent's open subtask with a date of its own (no longer allowed): that weekday.
        for k in tasks where !k.done && k.parentId != nil && k.doDate != nil {
            guard let p = task(k.parentId), p.isRepeating, let d = k.doDate else { continue }
            update(k.id) { $0.partWeekdays = Array(Set($0.partWeekdays + [cal.component(.weekday, from: d) - 1])).sorted(); $0.doDate = nil; $0.doEnd = nil; $0.recurrence = nil; $0.repeatAfter = nil }
        }
        // A multi-day task's part ticked per day (before parts were done once): done for good, on
        // the last day it was ticked. As the web does.
        for k in tasks where k.isPart && !k.done && !k.doneDays.isEmpty {
            guard let p = task(k.parentId), p.hasDayMarks, let last = k.doneDays.max() else { continue }
            update(k.id) { $0.done = true; $0.completedAt = at(last, 720); $0.doneDays = [] }
        }
        for k in tasks where k.isPart && k.done {
            guard let p = task(k.parentId), !p.done, p.isCyclic(parent: nil) else { continue }
            let d = k.completedAt.map(startOfDay)
            update(k.id) { $0.done = false; $0.completedAt = nil; if let d { $0.doneDays.insert(d) } }
        }
    }
    /// An event's own reminder (every meeting): written straight to its record, which the phone otherwise only reads.
    func setEventRemind(_ id: String, _ v: String?) {
        records.write("events", id, ["remind": .of(v)])
        for i in events.indices where events[i].id == id { events[i].remind = v }
    }
    func course(_ id: String?) -> Course? { courses.first { $0.id == id } }
    /// What choices offer: archived spaces and classes are left out (a task that has one still shows it).
    var activeSpaces: [Space] { spaces.filter { !$0.archived } }
    var activeCourses: [Course] { courses.filter { !$0.archived && space($0.spaceId)?.archived != true } }
    func task(_ id: String?) -> PTask? { id.flatMap { known.task($0, in: tasks) } }
    func index(_ id: String) -> Int? { known.index(id, in: tasks) }
    func subtasks(_ id: String) -> [PTask] { known.subtasks(id, in: tasks) }
    func blocks(of id: String) -> [Block] { known.blocks(of: id, in: blocks).sorted { $0.start < $1.start } }
    /// Every task's blocks, by task.
    var blockMap: Occur.Blocks { known.blockMap(blocks) }
    func blocks(on day: Date) -> [Block] {
        let from = startOfDay(day), to = addDays(from, 1)
        return blocks.filter { $0.start >= from && $0.start < to && task($0.taskId) != nil }
    }
    /// Each event's occurrence on that day, if it has one, with its times moved to that day.
    func events(on day: Date) -> [CalEvent] {
        let d = startOfDay(day), key = ymd(d)
        return events.flatMap { e in [occurrence(of: e, on: d, key: key)].compactMap { $0 } + (e.moved.isEmpty ? [] : movedOccurrences(of: e, on: d)) }
    }
    func focus(on day: Date) -> [FocusRange] {
        let wd = cal.component(.weekday, from: day)
        if let o = hours(over: day) { return o.hours[startOfDay(day)] ?? o[weekday: wd] }
        return focus[wd] ?? []
    }
    /// The hours that replace the weekly ones on a day, if any do.
    func hours(over day: Date) -> DateHours? { dateHours.reduce(nil) { best, o in o.covers(day) && (best.map(o.beats) ?? true) ? o : best } }
    /// The block that's on now, once its hours were painted. Until then the weekly ones are its hours.
    var blockNow: DateHours? { dateHours.first { $0.block != nil && $0.covers(Date()) } }
    func color(of t: PTask) -> Color { space(t.spaceId)?.color ?? Theme.gray }
    func ink(of t: PTask) -> Color { space(t.spaceId)?.ink ?? Theme.gray }

    func say(_ text: String) { show(Toast(text: text)) }
    /// Show a toast; `run` is its button's action. It goes by itself after its time.
    func show(_ t: Toast, run: (() -> Void)? = nil) { show(t, run: run, more: nil) }
    /// With a second button (Toast.more). Its own function, so that `show(…) { }` is always the first
    /// button's action: with both optional in one, Swift gives the closure to the last.
    func show(_ t: Toast, run: (() -> Void)?, more: (() -> Void)?) {
        toast = t; toastRun = run; toastMore = more; toastHeld = false
        endToast(t.id, in: t.seconds)
    }
    private func endToast(_ id: UUID, in seconds: Double) {
        let ends = Date().addingTimeInterval(seconds)
        toastLeft = seconds; toastEnds = ends
        // (Held since, or held and let go again: another end counts.)
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { if !self.toastHeld && self.toastEnds == ends { self.dismissToast(id) } }
    }
    /// Take the message away, unless another has taken its place.
    func dismissToast(_ id: UUID) { if toast?.id == id { clearToast() } }
    private func clearToast() { toast = nil; toastRun = nil; toastMore = nil; toastHeld = false }
    func holdToast() {
        guard toast != nil, !toastHeld else { return }
        toastLeft = max(0, toastEnds.timeIntervalSinceNow); toastHeld = true
    }
    /// Let go without swiping it away: its time runs on, a second at least.
    func releaseToast() {
        guard let t = toast, toastHeld else { return }
        endToast(t.id, in: max(1, toastLeft)); toastHeld = false
    }
    func runToast() { let r = toastRun; clearToast(); r?() }
    func runToastMore() { let r = toastMore; clearToast(); r?() }
    /// Done by default, with Undo: `apply` happens now; Undo puts back what it changed.
    /// (The last part or block ticked rolls up this way, instead of asking.)
    func rollUp(_ text: String, _ sub: String, apply: () -> Void) {
        let undo = undoing(apply)
        sayUndo(text, sub: sub, undo)
    }

    // MARK: Lists

    /// The task lists, from the day model (Occur.swift): Scheduled is "On the calendar", Today is
    /// still to do, Done is finished on the day, Later is "Coming up", Every day is "Repeating".
    struct Groups { var today: [PTask] = []; var scheduled: [PTask] = []; var done: [PTask] = []; var needsDay: [PTask] = []; var later: [PTask] = []; var inbox: [PTask] = []
        /// "Only show it on the day" tasks before their day, in a folded list.
        var everyDay: [PTask] = []
        /// Planned: covered for the day (every subtask ticked, blocked or on its own day), no later day.
        var planned: [PTask] = []
        /// Coming up and Repeating: the day each is next on.
        var laterOn: [String: Date] = [:]
        /// Rolled into today: the (last) day each was planned for.
        var rolledFrom: [String: Date] = [:] }

    /// The day model's lists for `day` (in the space filter, unless `allSpaces`).
    func dayLists(_ day: Date = Date(), allSpaces: Bool = false) -> Occur.Lists {
        let d = startOfDay(day), today = startOfDay(Date()), space = allSpaces ? nil : filter, tasks = tasks, map = blockMap
        return known.lists(Known.DayKey(day: d, today: today, space: space)) { Occur.lists(tasks, map, day: d, today: today, space: space) }
    }
    /// "N left" on a day, and how many are done, in every space (Occur.left).
    func count(on day: Date = Date()) -> (left: Int, done: Int) {
        let d = startOfDay(day), today = startOfDay(Date()), L = dayLists(d, allSpaces: true), tasks = tasks, map = blockMap
        return known.count(Known.DayKey(day: d, today: today)) { Occur.left(tasks, map, day: d, today: today, known: L) }
    }

    func groups(_ day: Date = Date(), allSpaces: Bool = false) -> Groups {
        let L = dayLists(day, allSpaces: allSpaces)
        var g = Groups()
        g.scheduled = L.calendar.map(\.task)
        g.today = L.todo.map(\.task)
        for i in L.calendar + L.todo { if let d = i.rolledFrom { g.rolledFrom[i.task.id] = d } }
        g.done = L.done.map(\.task)
        g.planned = L.planned.map(\.task)
        for i in L.comingUp { g.later.append(i.task); g.laterOn[i.task.id] = i.on }
        for i in L.routines { g.everyDay.append(i.task); g.laterOn[i.task.id] = i.on }
        g.needsDay = L.inbox.map(\.task).filter { $0.due != nil }
        g.inbox = L.inbox.map(\.task).filter { $0.due == nil }
        return g
    }

    /// Back in the app: a calendar left on today is on the new today; one left on another day stays
    /// there (the laptop's ui/newDay.ts). A draft being added keeps its day on screen.
    func toNewDay() {
        let today = startOfDay(Date())
        if sameDay(day, today) { dayWasToday = day; return }
        guard let was = dayWasToday, sameDay(day, was) else { return }
        #if os(iOS)
        if calDraft != nil { return }
        #endif
        day = today
        calPlace = nil
        newDays += 1
    }
    #if DEBUG
    /// As if the app was last used yesterday, on today (the simulator's clock is the Mac's).
    func pretendLeftYesterday() { day = addDays(startOfDay(Date()), -1); dayWasToday = day }
    #endif

    /// The day in focus when the week starting `start` is shown: today in its own week, else the
    /// same weekday as the day in focus now (as the laptop's stepWeek).
    func stepWeek(to start: Date) -> Date {
        let start = startOfDay(start), today = startOfDay(Date())
        if sameDay(weekOf(today), start) { return today }
        return addDays(start, daysBetween(weekOf(day), startOfDay(day)))
    }

    /// The heading of a day's list still to do: Today, Tomorrow, a weekday in the week ahead, else
    /// the date; a past day's is "Not done" (src/lib/dates.ts dayListTitle).
    func listTitle(_ d: Date) -> String {
        let n = daysBetween(Date(), d)
        if n == 0 { return "Today" }
        if n < 0 { return "Not done" }
        if n == 1 { return "Tomorrow" }
        return n < 7 ? d.formatted(.dateTime.weekday(.wide)) : fmtDay(d)
    }

    /// Done on `day` (a task on several days, per day; anything else, done at all).
    func isDone(_ t: PTask, on day: Date = Date()) -> Bool { Occur.isDoneOn(t, startOfDay(day), parent: task(t.parentId)) }

    /// A row's second line: class, day of a span, block, due; `on`: the day it's next on (Coming up).
    func meta(_ t: PTask, today: Date = Date(), on: Date? = nil) -> String {
        var parts: [String] = []
        let today = startOfDay(today)
        if let c = course(t.courseId) { parts.append(c.name) } else if let s = space(t.spaceId) { parts.append(s.name) }
        if on == nil && t.isMultiDay && !t.done && t.doneDays.contains(today) { parts.append("Done for today") }
        else if let sd = t.spanDay(on ?? today) { parts.append(sd.n == sd.of ? "Last day" : "Day \(sd.n) of \(sd.of)") }
        if on == nil, let b = blocks(of: t.id).first(where: { sameDay($0.start, today) && !$0.done }) { parts.append(fmtTime(b.start)) }
        if let r = t.repeats { parts.append(r.lowercased()) }
        if let e = t.estimate { parts.append("~\(fmtMinutes(e))") }
        if let d = t.due, !t.done { parts.append("due \(doLabel(d).lowercased())") }
        if let on { parts.append(doLabel(on)) }
        else if t.kind == .oneoff, let d = t.doDate, startOfDay(d) > today { parts.append(doLabel(d)) }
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
        // A repeating parent's subtask can't have a date of its own: a day given becomes that
        // weekday (spec/RULES.md §4).
        if p.recurrence != nil { t.usualAt = p.usualAt.map { String(format: "%02d:%02d", $0 / 60, $0 % 60) } }
        if let s = parent.flatMap(task), s.isRepeating, let d = t.doDate {
            // A time with no day ("stretch 3pm") blocks today and keeps it on all its parent's days.
            if !p.assumedToday { t.partWeekdays = [cal.component(.weekday, from: d) - 1] }
            t.doDate = nil; t.doEnd = nil; t.recurrence = nil; t.usualAt = nil
        }
        tasks.append(t)
        // A usual time: a block on each of its days for the next three weeks, as the laptop makes them
        // (the same ids, so neither makes a day's twice; the laptop adds the days after).
        if t.usualAt != nil, let m = p.usualAt {
            let today = startOfDay(Date()), len = max(5, p.estimate ?? defaultBlockMinutes)
            for d in (0..<21).map({ addDays(today, $0) }) where Occur.occursOn(t, d, today: today) {
                blocks.append(Block(id: "usual-\(id)-\(ymd(d))", taskId: id, start: at(d, m), end: at(d, min(m + len, 1439))))
            }
        }
        // At least 15 minutes ("call 7pm for 10m" gets a quarter hour; its estimate stays 10).
        if let s = p.blockStart, let e = endOf(p) { blocks.append(Block(id: UUID().uuidString.lowercased(), taskId: id, start: s, end: e)) }
        return id
    }

    /// When a typed line's first time on the calendar ends: at least 15 minutes on, and that same day
    /// ("call 11:30pm" stops at 11:59, as on the laptop).
    func endOf(_ p: Parsed) -> Date? {
        p.firstStart.map { at($0, min(minutesOf($0) + max(15, p.estimate ?? defaultBlockMinutes), 1439)) }
    }

    func update(_ id: String, _ change: (inout PTask) -> Void) { if let i = index(id) { change(&tasks[i]) } }


    /// The checkbox on `day`. A task on more than one day (repeating, multi-day, or a part of one)
    /// is ticked or unticked for that day; anything else is finished or reopened as a whole.
    /// Ticking has Undo. `asked`: finishing it needs no question first (mayFinish).
    func toggle(_ id: String, on day: Date = Date(), forDay: Bool = false, asked: Bool = false) {
        guard let t = task(id) else { return }
        let day = startOfDay(day)
        // A repeating task (or its part) ticks that day; a multi-day task only when asked for the day
        // ("Done for today"): its checkbox finishes it.
        if !t.done && (t.isCyclic(parent: task(t.parentId)) || (forDay && t.hasDayMarks)) {
            if isDone(t, on: day) { setDayDone(id, day, false) } else { tickOn(id, day) }
            return
        }
        guard !t.done else { update(id) { $0.done = false }; return }
        guard asked || mayFinish(t) else { return }
        finishNow(t)
        // The last of the day's parts asks whether the parent is done.
        if t.isPart, let k = task(id) { askAboutParent(of: k, day: day) }
    }

    /// Finishing a multi-day task with subtasks still open asks first: finishing ticks them too (as
    /// the laptop's okToFinish). False: it's being asked, and finishes on a yes. The Mac's panel and
    /// quick box don't ask.
    private func mayFinish(_ t: PTask) -> Bool {
        #if os(iOS)
        let open = subtasks(t.id).filter { !$0.done }.sorted { $0.order < $1.order }
        guard t.isMultiDay, !open.isEmpty else { return true }
        let names = open.prefix(3).map(\.title).joined(separator: ", ") + (open.count > 3 ? "…" : ""), one = open.count == 1
        Asker.ask(Ask(id: "finish:\(t.id)", title: "Finish \(t.title)?",
                      message: "\(one ? "1 subtask is" : "\(open.count) subtasks are") still open (\(names)). Finishing ticks \(one ? "it" : "them") too.",
                      yes: "Finish all") { [weak self] in self?.finish(t.id, asked: true) })
        return false
        #else
        return true
        #endif
    }

    /// Done for good, with its subtasks and their blocks; Undo brings them all back.
    private func finishNow(_ t: PTask) {
        let undo = undoing {
            settleWithKids(t.id, day: nil)
            update(t.id) { $0.done = true }
            for k in subtasks(t.id) { update(k.id) { $0.done = true } }
        }
        sayUndo("Done: \(t.title)", undo)
    }

    /// The timer's Done (spec/RULES.md §11): ticks what it's on as its checkbox would, except a
    /// multi-day task with days still to come, which is done for today. Already done today (a second
    /// session on a repeating task), it stays done, where the checkbox would untick it.
    func timerDone(_ id: String) {
        guard let t = task(id) else { return }
        let today = startOfDay(Date())
        if isDone(t, on: today) {
            let undo = undoing { if !t.done { settleWithKids(id, day: today) } }
            sayUndo("Done: \(t.title)", undo)
            return
        }
        toggle(id, on: today, forDay: t.hasDayMarks && (t.doEnd.map { startOfDay($0) > today } ?? false))
    }

    /// Finish a task as a whole (a repeating or multi-day one ended early, too), with its subtasks.
    func finish(_ id: String, asked: Bool = false) {
        guard let t = task(id), !t.done, asked || mayFinish(t) else { return }
        finishNow(t)
    }

    /// One day of a task on several days, done or not (its blocks and parts are left as they are).
    func setDayDone(_ id: String, _ day: Date, _ done: Bool) {
        update(id) { if done { $0.doneDays.insert(day) } else { $0.doneDays.remove(day) } }
    }

    /// Tick one day of a task on several days: that day is done, with its blocks and its parts on
    /// that day. A multi-day task's last day finishes it. A part may ask about its parent.
    func tickOn(_ id: String, _ day: Date) {
        guard let t = task(id) else { return }
        let parent = task(t.parentId), today = startOfDay(Date())
        // A repeating task's parts that day are done with it; a multi-day task's are done once, on their own.
        let parts = !t.isRepeating ? [] : subtasks(id).filter { $0.isPart && !$0.done && Occur.occursOn($0, day, today: today, parent: t) && !$0.doneDays.contains(day) }
        var sub: String?
        let undo = undoing {
            settleWithKids(id, day: day)
            setDayDone(id, day, true)
            for k in parts { setDayDone(k.id, day, true) }
            let next = task(id).flatMap { Occur.nextOpenDay($0, from: addDays(day, 1), today: today, parent: parent) }
            if t.kind == .span, next == nil, day >= startOfDay(t.doEnd!) { update(id) { $0.done = true } }
            else { sub = "Next: \(next.map { let l = doLabel($0); return l == fmtDay($0) ? l : l.lowercased() } ?? "none")" }
        }
        sayUndo("Done: \(t.title)", sub: sub, undo)
        if t.isPart, let k = task(id) { askAboutParent(of: k, day: day) }
    }

    /// A task and its open subtasks are done (for `day`, or for good): settle all their blocks.
    func settleWithKids(_ id: String, day: Date?) {
        for k in subtasks(id) where !k.done { settle(k.id, day: day) }
        settle(id, day: day)
    }

    /// Finishing early: blocks under way are ticked, later ones go (that day, or from now on). With
    /// time tracked on it that day (on it, its parent or its subtasks), a day done ahead of its
    /// blocks keeps the first, ticked (Occur.settlePlan).
    func settle(_ id: String, day: Date?) {
        let now = Date(), on = startOfDay(day ?? now)
        let family = Set([id] + subtasks(id).map(\.id) + (task(id)?.parentId.map { [$0] } ?? []))
        let worked = entries.contains { e in
            e.taskId.map(family.contains) == true && startOfDay(e.start) <= on && startOfDay(e.end ?? now) >= on
        }
        let plan = Occur.settlePlan(blocks.filter { $0.taskId == id }, day: day, now: now, worked: worked)
        for i in blocks.indices where plan.tick.contains(blocks[i].id) { blocks[i].done = true }
        blocks.removeAll { plan.remove.contains($0.id) }
    }

    /// Tomorrow (spec/RULES.md §9): a one-day task moves there; a multi-day one is pushed back a
    /// day (under way, the rest of it; not started, the whole range); a repeating one moves its
    /// next day there (the series stays put).
    func tomorrow(_ id: String) {
        let today = startOfDay(Date())
        if let t = task(id), !t.isRepeating, t.isMultiDay, let d0 = t.doDate, startOfDay(d0) >= today {
            moveTo(id, addDays(startOfDay(d0), 1))
        } else {
            moveTo(id, addDays(today, 1))
        }
    }

    /// Moves the blocks of a task and of its parts (they follow its days) whose day is in
    /// `from...through` by `days` (spec/RULES.md §9: blocks go with the days that move).
    func shiftBlocks(of id: String, from: Date, through: Date, by days: Int) {
        guard days != 0 else { return }
        let ids = Set([id] + tasks.filter { $0.parentId == id && $0.isPart }.map(\.id))
        for i in blocks.indices where ids.contains(blocks[i].taskId) {
            let d = startOfDay(blocks[i].start)
            guard d >= startOfDay(from) && d <= startOfDay(through) else { continue }
            blocks[i].start = addDays(blocks[i].start, days); blocks[i].end = addDays(blocks[i].end, days)
        }
    }

    /// Plan a task for `day`. A repeating task moves its next day still to do.
    func moveTo(_ id: String, _ day: Date) {
        guard let t = task(id) else { return }
        let today = startOfDay(Date())
        if t.isRepeating {
            guard let from = Occur.nextOpenDay(t, from: today, today: today) else { return }
            let undo = undoing { moveOccurrence(id, from: from, to: day) }
            sayUndo("\(t.title) moved", sub: "From \(fmtDay(from)) to \(fmtDay(day))", undo)
            return
        }
        // A multi-day task under way keeps the days gone by; the rest move (its end goes by as many
        // days as the move). Before it starts, the whole range moves.
        if !t.done, t.isMultiDay, let d0 = t.doDate, let e = t.doEnd, d0 < today, e >= today, day >= today {
            let end = addDays(e, daysBetween(today, day))
            // The days from today on move, and their blocks with them.
            let undo = undoing {
                shiftBlocks(of: id, from: today, through: e, by: daysBetween(today, day))
                update(id) { $0.doEnd = end }
            }
            sayUndo("\(t.title) moved", sub: "The rest of it, now through \(fmtDay(end))", undo)
            return
        }
        // Its blocks on the days that move go with them.
        let end = t.isMultiDay ? addDays(day, daysBetween(t.doDate!, t.doEnd!)) : nil
        let undo = undoing {
            if let d0 = t.doDate { shiftBlocks(of: id, from: d0, through: t.doEnd ?? d0, by: daysBetween(d0, day)) }
            update(id) { $0.doDate = day; $0.doEnd = end }
        }
        let label = doLabel(day)
        sayUndo("\(t.title) moved", sub: end.map { "Now \(fmtDay(day)) to \(fmtDay($0))" } ?? "To \(label == fmtDay(day) ? label : label.lowercased())", undo)
    }

    /// Back to the Inbox: no day of its own.
    func removeDay(_ id: String) {
        guard let t = task(id), t.doDate != nil else { return }
        let undo = undoing { update(id) { $0.doDate = nil; $0.doEnd = nil } }
        sayUndo("\(t.title) moved", sub: "Back to Inbox", undo)
    }

    /// Skip the next day of a repeating task still to do (from `from`). Returns the day skipped
    /// and the next one after it.
    @discardableResult func skipOccurrence(_ id: String, from: Date = Date()) -> (skipped: Date, next: Date?)? {
        let today = startOfDay(Date())
        guard let t = task(id), t.isRepeating, let day = Occur.nextOpenDay(t, from: startOfDay(from), today: today) else { return nil }
        update(id) { $0.skipDays.insert(day) }
        #if os(iOS)
        // Its usual time's block on that day goes (UsualTime.swift).
        topUpUsual()
        #endif
        return (day, task(id).flatMap { Occur.nextOpenDay($0, from: addDays(day, 1), today: today) })
    }

    /// "Skip this one", with Undo.
    func skip(_ id: String) {
        var did: (skipped: Date, next: Date?)?
        let undo = undoing { did = skipOccurrence(id) }
        guard let did, let t = task(id) else { return }
        sayUndo("Skipped \(t.title)", sub: fmtDay(did.skipped) + (did.next.map { ". Next: \(fmtDay($0))" } ?? ""), undo)
    }

    /// Move one day of a repeating task to another day (the series itself stays put).
    func moveOccurrence(_ id: String, from: Date, to: Date) {
        guard let t = task(id), t.isRepeating, from != to else { return }
        // Moving a day that was itself moved: from its original day.
        let original = t.movedDays.first { $0.value == from }?.key ?? from
        // That day's blocks (its own and its parts') go with it.
        shiftBlocks(of: id, from: from, through: from, by: daysBetween(from, to))
        update(id) { if original == to { $0.movedDays[original] = nil } else { $0.movedDays[original] = to } }
    }

    func delete(_ id: String) {
        let title = task(id)?.title ?? "task", kids = subtasks(id).map(\.id)
        let undo = undoing {
            tasks.removeAll { $0.id == id || $0.parentId == id }
            blocks.removeAll { $0.taskId == id || kids.contains($0.taskId) }
        }
        if openTask == id { openTask = nil }
        sayUndo("Deleted \(title)", sub: kids.isEmpty ? nil : "With its \(kids.count == 1 ? "subtask" : "\(kids.count) subtasks")", undo)
    }

    // Blocks
    /// Ticking a block. The last of the day's blocks rolls up at once, with Undo: a repeating or
    /// multi-day task (or a part of one) is done for that day; anything else is finished, unless
    /// it has subtasks still open: then it stays open, and the toast offers to finish it.
    /// Unticking one unticks that day of a task on several days. Ticking logs its time as tracked
    /// (Undo.swift), unless `log` is off; unticking takes that time back off.
    func tickBlock(_ id: String, log: Bool = true) {
        guard let i = blocks.firstIndex(where: { $0.id == id }), let t = task(blocks[i].taskId) else { return }
        let ticking = !blocks[i].done, b = blocks[i], day = startOfDay(b.start)
        let undo = undoing {
            blocks[i].done = ticking; blocks[i].doneAt = ticking ? Date() : nil
            if ticking { if log { logTime(of: b) } } else {
                unlogTime(of: id)
                if !t.done && isDone(t, on: day) && (t.isCyclic(parent: task(t.parentId)) || t.hasDayMarks) { setDayDone(t.id, day, false) }
            }
        }
        sayUndo("\(ticking ? "Done" : "Not done"): \(t.title)", sub: fmtRange(b.start, b.end), undo)
        guard ticking else { return }
        guard blocks.filter({ $0.taskId == t.id && sameDay($0.start, day) }).allSatisfy(\.done) && !isDone(t, on: day) else { return }
        let when = sameDay(day, Date()) ? "today" : "that day"
        if t.isCyclic(parent: task(t.parentId)) || t.hasDayMarks {
            rollUp("\(t.title) done for \(when)", "Its last block \(when)") { toggle(t.id, on: day, forDay: true) }
            return
        }
        // Subtasks still open: nothing is finished behind your back.
        let open = tasks.filter { $0.parentId == t.id && !$0.done }.count
        if open > 0 {
            show(Toast(text: "\(t.title) kept open", sub: open == 1 ? "1 subtask still open" : "\(open) subtasks still open", action: "Finish anyway", seconds: 5, bar: true)) { [weak self] in
                self?.toggle(t.id, on: day, forDay: true)
            }
            return
        }
        rollUp("Finished \(t.title)", "That was its last block") { toggle(t.id, on: day, forDay: true) }
    }
    /// Parents whose parts are shown under them (kept on this phone).
    var openParts: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "openParts") ?? []) {
        didSet { UserDefaults.standard.set(Array(openParts), forKey: "openParts") }
    }
    /// Task groups folded from their heading (Every day starts folded), kept on this phone.
    var foldedGroups: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "foldedGroups") ?? ["everyDay"]) {
        didSet { UserDefaults.standard.set(Array(foldedGroups), forKey: "foldedGroups") }
    }

    /// A block's new day and times (from the task page).
    func setBlock(_ id: String, start: Date, end: Date) {
        guard let i = blocks.firstIndex(where: { $0.id == id }) else { return }
        blocks[i].start = start; blocks[i].end = end
        dayFollowsOnlyBlock(blocks[i])
    }
    /// Only the block moves (spec/RULES.md §9), except a one-day task's only block: its day
    /// follows. A multi-day or repeating task's days, and a part's, never move with a block.
    func dayFollowsOnlyBlock(_ b: Block) {
        guard let t = task(b.taskId), t.kind == .oneoff, let d = t.doDate, !sameDay(d, b.start),
              !blocks.contains(where: { $0.taskId == t.id && $0.id != b.id }) else { return }
        update(t.id) { $0.doDate = startOfDay(b.start) }
    }
    // What a block's menu and a drag do, each with Undo.
    private func blockTitle(_ b: Block) -> String { task(b.taskId)?.title ?? "block" }
    func removeBlock(_ id: String) {
        guard let b = blocks.first(where: { $0.id == id }) else { return }
        let undo = undoing { blocks.removeAll { $0.id == id } }
        sayUndo("Removed the block", sub: "\(blockTitle(b)), \(fmtRange(b.start, b.end))", undo)
    }
    /// The same time a day later (an only block takes its one-day task's day along).
    func blockTomorrow(_ id: String) {
        guard let b = blocks.first(where: { $0.id == id }) else { return }
        dropBlock(id, at: addDays(b.start, 1))
    }
    /// A block moved to `start`, keeping its length.
    func dropBlock(_ id: String, at start: Date) {
        guard let b = blocks.first(where: { $0.id == id }), start != b.start else { return }
        let undo = undoing { moveBlock(id, to: start) }
        guard let now = blocks.first(where: { $0.id == id }) else { return }
        sayUndo("\(blockTitle(b)) moved", sub: movedTo(now.start, now.end, from: b.start), undo)
    }
    /// Another block of the same length right after it, that day.
    func duplicateBlock(_ id: String) {
        guard let b = blocks.first(where: { $0.id == id }) else { return }
        let s = minutesOf(b.end), e = min(s + s - minutesOf(b.start), 1439)
        guard e > s else { say("No room after it that day"); return }
        let new = Block(id: UUID().uuidString.lowercased(), taskId: b.taskId, start: at(b.start, s), end: at(b.start, e))
        let undo = undoing { blocks.append(new) }
        sayUndo("Added a block after it", sub: "\(blockTitle(b)), \(fmtRange(new.start, new.end))", undo)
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
    /// A hold on a task in the list notes it, and nothing more (iOS starts a drag as a hold begins,
    /// even one that only opens the menu). Moving it over the card (dragOverCard) lowers the card to
    /// show the calendar; moving over the calendar shows its ghost (dragMoved).
    @discardableResult func beginDrag(_ id: String) -> Int { hold(.task(id)) }
    /// What a hold lifted.
    enum Held { case task(String), block(String), event(CalEvent) }
    /// Everything iOS has said is held and hasn't let go of, by number. It can be more than one: as a
    /// finger slides out of a task's menu over the list, iOS also reports a row it passes as held.
    /// Only the first is under the finger, so what counts is what the drag itself carries (carry).
    /// The list also keeps a row's hold and uses it again the next time that row is dragged, without
    /// a word: a task's stays here until iOS lets go of it, not just until its drag is over.
    @ObservationIgnored private var holds: [Int: Held] = [:]
    @ObservationIgnored private var holdNumber = 0
    /// The hold the drag under way carries, once it has moved over the card or the calendar.
    @ObservationIgnored private var carried: Int?
    /// The hold that what's lifted is from.
    @ObservationIgnored private var lifted: Int?
    /// The last drag to end, and when: iOS can send a last move just after a drop.
    @ObservationIgnored var lastEnded: (hold: Int, at: Date)?
    private func hold(_ h: Held) -> Int {
        holdNumber += 1
        holds[holdNumber] = h
        if !draggingTask { lifted = holdNumber; lift(h) }
        return holdNumber
    }
    private func lift(_ h: Held) {
        var t: String?, b: String?, e: CalEvent?
        switch h { case .task(let id): t = id; case .block(let id): b = id; case .event(let x): e = x }
        draggedTaskId = t; draggedBlockId = b; draggedEvent = e
    }
    /// The drag moved, carrying this hold: that's what the ghost, its length and the dimming are of.
    /// False if it's just over or isn't one of ours.
    @discardableResult func carry(_ n: Int?) -> Bool {
        guard let n else { return false }
        if carried == n { return true }
        guard let h = holds[n] else { return false }
        if let l = lastEnded, l.hold == n, Date().timeIntervalSince(l.at) < 0.7 { return false }
        carried = n; lifted = n
        lift(h)
        return true
    }
    /// A held task's menu closed. Dragged, its first move came over the card (dragOverCard);
    /// otherwise it was only held, and nothing of it is kept.
    func menuClosed() {
        let n = holdNumber
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(900))
            if n == holdNumber, !draggingTask { draggedTaskId = nil }
        }
    }
    /// A lifted task moving over the card: now it's a drag, and the card gets out of the way.
    func dragOverCard() {
        lastDragMove = Date()
        dragOverCalendar = false
        guard draggedTaskId != nil, !draggingTask else { return }
        draggingTask = true
        peekCalendar()
    }
    /// A task dropped on a day's hours: a block there (its length, else the default one). A one-off task's
    /// day follows its first block (as on the laptop); a repeating task's days and a part's never move.
    /// A multi-day task's block is that day's share, and the message offers its other days.
    func placeTask(_ id: String, at start: Date) {
        guard let t = task(id) else { return }
        let first = blocks(of: id).isEmpty
        var block = ""
        let undo = undoing {
            block = addBlock(id, start: start)
            if first, !t.isPart, t.kind == .oneoff, let d = t.doDate, !sameDay(d, start) { update(id) { $0.doDate = startOfDay(start) } }
        }
        if t.isMultiDay { offerOtherDays(id, after: block); return }
        let msg = "Blocked \(t.title)", end = blocks.first { $0.id == block }?.end ?? start
        let sub = "\(sameDay(start, Date()) ? "" : fmtWeekday(start) + " ")\(fmtRange(start, end))"
        // Time added on the day after a one-day task's blocks (no gap): offer to make it span those
        // days. Nothing changes unless you tap it (spec/RULES.md §9).
        let day = startOfDay(start)
        if !first, !t.isPart, t.kind == .oneoff, let d0 = t.doDate.map(startOfDay), day > d0,
           blocks(of: id).contains(where: { sameDay($0.start, d0) }) {
            let has = Set(blocks(of: id).map { startOfDay($0.start) })
            var d = addDays(d0, 1), gap = false
            while d < day { if !has.contains(d) { gap = true }; d = addDays(d, 1) }
            if !gap {
                let days = "\(fmtWeekday(d0))–\(fmtWeekday(day))"
                show(Toast(text: msg, sub: sub, action: "Undo", seconds: 8, bar: true, more: "Make it \(days)"), run: undo, more: { [weak self] in
                    guard let self else { return }
                    let undo = self.undoing { self.update(id) { $0.doDate = d0; $0.doEnd = day } }
                    self.sayUndo("\(t.title) is now \(days)", undo)
                })
                return
            }
        }
        sayUndo(msg, sub: sub, undo)
    }
    /// A task dropped on a day in Week view: planned for that day (a repeating one moves its next
    /// day there; a part follows its parent's days, so it's blocked in Day view instead).
    func dropOnWeekDay(_ raw: String?, _ day: Date) {
        defer { restorePeek() }
        guard let raw, raw.hasPrefix("task:"), let t = task(String(raw.dropFirst(5))) else { return }
        if t.isPart { say("\(t.title) follows its parent's days: drop it on a time in Day view"); return }
        moveTo(t.id, startOfDay(day))
    }
    /// A block lifted from the calendar to move it.
    /// An event being dragged on the calendar (its occurrence, with the date it first had).
    var draggedEvent: CalEvent?
    /// A hold on an event or block notes what's lifted, and nothing more: iOS starts a drag as
    /// soon as a hold begins, even one that only opens the menu. It counts as a drag (dimmed, ghost,
    /// card lowered) once it moves over the calendar: dragMoved.
    @discardableResult func beginEventDrag(_ e: CalEvent) -> Int { hold(.event(e)) }
    /// A repeating event dropped somewhere new: the UI asks "Just this one" or "All of them".
    /// `resized`: its length was changed, rather than its time.
    var pendingEventMove: (id: String, orig: String, start: Date, end: Date, resized: Bool)?
    /// The block or event on the calendar with handles to change its length (CalLength.swift).
    var resizing: String?
    @discardableResult func beginBlockDrag(_ id: String) -> Int { hold(.block(id)) }
    /// A lifted block or event moved over the calendar: now it's a drag.
    func dragMoved() {
        lastDragMove = Date()
        dragOverCalendar = true
        guard !draggingTask else { return }
        draggingTask = true; dragReachedCalendar = true
        peekCalendar()
    }
    /// When a drag last moved over the calendar, and whether it's over it now (the item being
    /// moved hides while its ghost shows there).
    var lastDragMove = Date.distantPast
    var dragOverCalendar = false
    /// A block moved to a new start, keeping its length. It stays on that day (dropStart, Slots.swift).
    func moveBlock(_ id: String, to start: Date) {
        guard let i = blocks.firstIndex(where: { $0.id == id }) else { return }
        let len = blocks[i].end.timeIntervalSince(blocks[i].start)
        blocks[i].start = start; blocks[i].end = min(start.addingTimeInterval(len), at(start, 1439))
        dayFollowsOnlyBlock(blocks[i])
    }
    /// The card was moved by hand while it was down: that's where it stays.
    func peekOverridden() {
        // Not the card coming back up after a drop: a new hold may have begun by then.
        guard heightBeforePeek != nil || draggingTask else { return }
        heightBeforePeek = nil; endDrag()
    }
    /// However a drag ends, nothing of it is left: no dimming, no ghost.
    private func endDrag() {
        if draggingTask, let t = draggedTaskId { draggedRow = t }
        draggingTask = false; dragReachedCalendar = false; dragOverCalendar = false
        draggedBlockId = nil; draggedTaskId = nil; draggedEvent = nil
        if let carried { lastEnded = (carried, Date()) }
        carried = nil; lifted = nil
        holds = holds.filter { if case .task = $0.value { true } else { false } }
    }
    /// How often each task's row was made anew. After a drag iOS kept something of it in the row: the
    /// next hold lifted the task but didn't open its menu. A new row has nothing left of the drag.
    var rowTurns: [String: Int] = [:]
    @ObservationIgnored private var draggedRow: String?
    /// The list has finished a drag (ListDropsPass): the dragged task gets a new row.
    func renewDraggedRow() {
        guard let t = draggedRow else { return }
        draggedRow = nil
        withTransaction(Transaction(animation: nil)) { rowTurns[t, default: 0] += 1 }
    }
    /// A dragged task was dropped (or the drag ended): back to the card's height.
    func restorePeek() {
        endDrag()
        if let h = heightBeforePeek { withAnimation(.snappy) { detent = h } }
        heightBeforePeek = nil
    }

    @discardableResult func addBlock(_ taskId: String, start: Date) -> String {
        let len = Double((task(taskId).map { blockLength($0, on: start) } ?? defaultBlockMinutes) * 60), id = UUID().uuidString.lowercased()
        blocks.append(Block(id: id, taskId: taskId, start: start, end: min(start.addingTimeInterval(len), at(start, 1439))))
        // The first block plans a task for that day; a part follows its parent's days instead.
        if let t = task(taskId), t.doDate == nil, !t.isPart { update(taskId) { $0.doDate = startOfDay(start) } }
        return id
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
            Space(id: "uci", name: "UCI", tag: "uci", hex: 0x2F6FD6),
            Space(id: "iok", name: "Institute", tag: "institute", hex: 0x9A6C00),
            Space(id: "me", name: "Personal", tag: "personal", hex: 0x6B7470),
        ]
        courses = [
            Course(id: "wr", name: "WR 39C", alias: "wr39", spaceId: "uci"),
            Course(id: "rel", name: "World Religions II", alias: "rel2", spaceId: "uci"),
            Course(id: "ics", name: "ICS 33", alias: "ics33", spaceId: "uci"),
            Course(id: "fiqh", name: "Fiqh: Ṭahārah", alias: "fiqh", spaceId: "iok"),
        ]
        events = [
            CalEvent(id: "e1", title: "ICS 33 lecture", start: at(today, 600), end: at(today, 650), isClass: true, spaceId: "uci", courseId: "ics"),
            CalEvent(id: "e2", title: "Juma", start: at(today, 750), end: at(today, 810), isClass: false, spaceId: "me", routine: true),
            CalEvent(id: "e3", title: "Fiqh class", start: at(addDays(today, 1), 600), end: at(addDays(today, 1), 720), isClass: true, spaceId: "iok", courseId: "fiqh"),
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

/// What a held block or event carries while it's dragged. iOS says nothing when a drag ends
/// without a drop (let go off the calendar, or the hold just ends), so the drag's state is
/// cleared when iOS lets go of this, which it does once the drag is over, dropped or not.
final class DragItem: NSItemProvider {
    private static let mark = "planner-hold-"
    static func hold(_ info: DropInfo) -> Int? {
        info.itemProviders(for: [.plainText, .utf8PlainText, .text]).lazy.compactMap { $0.suggestedName }
            .first { $0.hasPrefix(mark) }.flatMap { Int($0.dropFirst(mark.count)) }
    }
    var onEnd: (() -> Void)?
    /// `hold`: its number (Store.hold), which the calendar and the card can read while it's over them
    /// (what it carries can only be read once it's dropped).
    convenience init(_ text: String, hold: Int, onEnd: @escaping () -> Void) {
        self.init(object: text as NSString)
        self.onEnd = onEnd
        suggestedName = Self.mark + String(hold)
    }
    deinit { let f = onEnd; DispatchQueue.main.async { f?() } }
}

extension Store {
    /// A drag of a block or event is over (dropped or not): nothing stays dimmed, the card comes back.
    func dragEnded(_ n: Int) {
        guard holds.removeValue(forKey: n) != nil else { return }
        // Another is what's lifted: it goes on.
        guard lifted == n else { return }
        // Still moving over the calendar a moment ago: the drag isn't over (iOS can let go of the
        // item early); its drop, or a tap, ends it.
        if draggingTask && Date().timeIntervalSince(lastDragMove) < 0.3 { return }
        restorePeek()
    }
}

