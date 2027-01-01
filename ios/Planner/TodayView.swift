// Today: the calendar fills the screen (swipe sideways between days or weeks) under a top bar like
// the laptop's, and the sheet sits over it. The sheet's Today contents are the add-or-find bar, with
// the Timer and More buttons beside it (like the account button in Maps), and the task lists.
import SwiftUI
import UniformTypeIdentifiers

struct TodayView: View {
    @Environment(Store.self) private var store
    /// Pages are numbered from a fixed day, so a page keeps its number as the calendar moves on.
    private static let base = startOfDay(Date(timeIntervalSinceReferenceDate: 0))
    private func page(_ d: Date) -> Int { daysBetween(Self.base, d) }
    private func weekPage(_ d: Date) -> Int { daysBetween(weekOf(Self.base), weekOf(d)) / 7 }

    /// More → Look: the laptop's dotted calendar (to try out).
    @AppStorage("lookDots") private var dotted = false

    var body: some View {
        Group {
            if store.weekView {
                let mid = weekPage(store.pagesAround), reach = Store.pageReach / 7
                TabView(selection: Binding(get: { weekPage(store.day) }, set: { store.day = store.stepWeek(to: addDays(weekOf(Self.base), $0 * 7)) })) {
                    ForEach((mid - reach)...(mid + reach), id: \.self) { w in WeekCalendar(start: addDays(weekOf(Self.base), w * 7)).tag(w) }
                }
                // New pages around a new middle, or weeks that start on another day: a fresh set.
                .id("weeks \(mid) \(store.weekStart)")
            } else {
                let mid = page(store.pagesAround)
                TabView(selection: Binding(get: { page(store.day) }, set: { store.day = addDays(Self.base, $0) })) {
                    ForEach((mid - Store.pageReach)...(mid + Store.pageReach), id: \.self) { i in DayCalendar(day: addDays(Self.base, i)).tag(i) }
                }
                .id("days \(mid)")
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        // The calendar runs on under the card, so the card's glass shows it (blurred, and dimmed in
        // dark mode); Store.cardCoverExtra lets its last hour scroll clear of the card.
        .background(Theme.bg)
        // Going to a date (GoToDate.swift): the calendar dims under the month; a tap on it closes that.
        .overlay {
            if store.showMonth {
                Color.black.opacity(0.35).ignoresSafeArea().transition(.opacity)
                    .onTapGesture { toggleMonth() }
                    .accessibilityElement().accessibilityLabel("Close the month").accessibilityAddTraits(.isButton)
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            header.background(alignment: .top) {
                // Behind the header, so it slides out from under it.
                GeometryReader { g in
                    if store.showMonth {
                        MonthDrop(day: store.day).frame(width: g.size.width).fixedSize(horizontal: false, vertical: true)
                            .offset(y: g.size.height).transition(.move(edge: .top).combined(with: .opacity))
                    }
                }
            }
        }
        // Adding on the calendar: the composer, on the keyboard (CalDraft.swift).
        .safeAreaInset(edge: .bottom, spacing: 0) { if store.calDraft != nil { DraftComposer() } }
        .sensoryFeedback(.selection, trigger: store.day)
        // Going anywhere else puts the length handles away (CalLength.swift).
        .onChange(of: store.day) { store.resizing = nil }
        .onChange(of: store.weekView) { store.resizing = nil }
        .onChange(of: store.openTask) { store.resizing = nil }
        .onChange(of: store.openEvent) { store.resizing = nil }
        .onChange(of: store.calDraft == nil) { store.resizing = nil }
        .onChange(of: store.showMonth) { store.resizing = nil }
        // The card pulled up over the month, or something opened: the month goes.
        .onChange(of: store.detent) { _, d in if d == .large { store.showMonth = false } }
        .onChange(of: store.openTask) { _, t in if t != nil { store.showMonth = false } }
    }

    // Green while today is the day shown (in week view, the day in focus).
    private var onToday: Bool { sameDay(store.day, Date()) }

    /// The laptop's top bar, drawn by hand rather than with Liquid Glass: the title and date, then
    /// ‹ TODAY › in one outlined group and the Day | Week switch, on the page colour with a line under
    /// it. TODAY is green while you're on today, as on the laptop.
    private var header: some View {
        HStack(spacing: 10) {
            Button { toggleMonth() } label: {
                title.contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint("Goes to a date").accessibilityIdentifier("calendar-date")
            .layoutPriority(1)
            Spacer(minLength: 0)
            HStack(spacing: 0) {
                // In week view the arrows change week (keeping the day in focus's weekday) and
                // TODAY puts today in focus.
                arrow("chevron.left", store.weekView ? "Last week" : "Previous day") { store.day = store.weekView ? store.stepWeek(to: addDays(weekOf(store.day), -7)) : addDays(store.day, -1) }
                Theme.line.frame(width: 1)
                Button { store.day = startOfDay(Date()) } label: {
                    // One line, however tight the header is.
                    Text("TODAY").font(.mono(11, .medium)).kerning(0.3).lineLimit(1).fixedSize().foregroundStyle(onToday ? Theme.accentInk : Theme.muted)
                        .padding(.horizontal, 10).frame(maxHeight: .infinity).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Today")
                Theme.line.frame(width: 1)
                arrow("chevron.right", store.weekView ? "Next week" : "Next day") { store.day = store.weekView ? store.stepWeek(to: addDays(weekOf(store.day), 7)) : addDays(store.day, 1) }
            }
            .frame(height: 32)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.line))
            HStack(spacing: 0) {
                seg("Day", !store.weekView) { store.weekView = false }
                Theme.line.frame(width: 1)
                seg("Week", store.weekView) { store.weekView = true }
            }
            .frame(height: 32)
            .background(Theme.rail)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.line))
        }
        .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 10)
        .background(Theme.bg.ignoresSafeArea(edges: .top))
        .overlay(alignment: .bottom) { Theme.line.frame(height: 1) }
    }

    private func toggleMonth() { withAnimation(.snappy(duration: 0.25)) { store.showMonth.toggle() } }

    private func arrow(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.muted)
                .frame(width: 34).frame(maxHeight: .infinity).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(label)
    }

    private func seg(_ name: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            // Whole, however long the title is: the title gives way instead.
            Text(name).font(.system(size: 13, weight: on ? .medium : .regular)).lineLimit(1).fixedSize().foregroundStyle(on ? Theme.ink : Theme.muted)
                .padding(.horizontal, 11).frame(maxHeight: .infinity).background(on ? Theme.raised : .clear).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }

    /// "Today" in bold with the date small under it, as the laptop's title and date; another day
    /// shows its weekday, a week shows "This week" (or next, last) over its dates.
    private var title: some View {
        let main: String, sub: String
        if store.weekView {
            let w = daysBetween(weekOf(Date()), weekOf(store.day)) / 7
            main = w == 0 ? "This week" : w == 1 ? "Next week" : w == -1 ? "Last week" : "Week"
            let s = weekOf(store.day)
            sub = "\(s.formatted(.dateTime.month(.abbreviated).day())) – \(addDays(s, 6).formatted(.dateTime.month(.abbreviated).day()))"
        } else {
            let n = daysBetween(Date(), store.day)
            main = n == 0 ? "Today" : n == 1 ? "Tomorrow" : n == -1 ? "Yesterday" : store.day.formatted(.dateTime.weekday(.wide))
            sub = store.day.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
        }
        return VStack(alignment: .leading, spacing: 0) {
            Text(main).font(.system(size: 20, weight: .bold)).foregroundStyle(Theme.ink).lineLimit(1).minimumScaleFactor(0.75)
            // The chevron ends the date's own line, in its size and colour: it reads as part of it.
            HStack(spacing: 4) {
                Text(sub).font(.mono(11)).lineLimit(1).minimumScaleFactor(0.75)
                Image(systemName: "chevron.down").font(.system(size: 8, weight: .heavy)).rotationEffect(.degrees(store.showMonth ? 180 : 0)).accessibilityHidden(true)
            }
            .foregroundStyle(store.showMonth ? Theme.accentInk : Theme.muted)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - The sheet's Today

struct TodayPanel: View {
    @Environment(Store.self) private var store
    @State private var query = ""
    @State private var mode: SearchMode = .add
    @FocusState private var focused: Bool
    /// 0 to 1: how far the space chips have grown in with the card's height.
    @State private var chipsShown: CGFloat = 0

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                SearchField(query: $query, mode: $mode, focused: $focused)
                if !focused && query.isEmpty {
                    TimerButton()
                    Button { store.showMore = true } label: {
                        Image(systemName: "person.fill").font(.system(size: 17)).foregroundStyle(Theme.muted).sheetCircle()
                    }
                    .buttonStyle(.plain).accessibilityLabel("More and settings")
                }
            }
            .padding(.horizontal, 16).padding(.top, 18).padding(.bottom, 6)
            if focused || !query.isEmpty || mode != .add {
                SearchResults(query: $query, mode: $mode, focused: $focused)
            } else {
                TaskLists(showAll: true, summary: summary)
            }
        }
        .animation(.snappy, value: focused)
        // The space chips follow the card's height as it moves: none at the small card, all of
        // them by the time it's a little taller (so they grow in with the drag, not after it).
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { h in
            chipsShown = min(1, max(0, (h - 170) / 90))
        }
        .onChange(of: focused) { _, f in if f { store.detent = .large } }
        #if DEBUG
        // Screenshots: `-shotQuery "read ch 3 do fri"` types into the bar (see App.swift).
        .task { if let q = UserDefaults.standard.string(forKey: "shotQuery") { try? await Task.sleep(for: .milliseconds(900)); query = q; focused = true } }
        #endif
    }

    /// What comes next, after the ring and count (LeftPill).
    /// The block on now, else the next one today, else the first open task; or a word when done.
    private var summary: String {
        let now = Date()
        // Only for today: on another day the ring says it all.
        if !sameDay(store.day, now) { return "" }
        let c = store.todayCount
        if c.left == 0 { return c.done > 0 ? "All done for today. Nice work." : "Nothing planned today" }
        // As the Up next widget: the earliest task still unticked on the calendar (even if its time
        // has passed), else the first of Today.
        let g = store.groups()
        guard let t = g.scheduled.first ?? g.today.first else { return "" }
        guard let b = store.blocks(of: t.id).first(where: { sameDay($0.start, now) && !$0.done }) else { return "Next: \(t.title)" }
        if b.start <= now && b.end > now { return "Now: \(t.title) until \(fmtTime(b.end))" }
        return "Next: \(t.title) at \(fmtTime(b.start))"
    }
}

/// The ring and count, for the calendar's day: today, "N left" (as on the laptop); a day ahead,
/// "N planned", the ring empty (nothing of it is done yet); a day gone by, "N of M done". Fills as
/// the day's tasks are ticked.
struct LeftPill: View {
    @Environment(Store.self) private var store
    var body: some View {
        let today = startOfDay(Date()), day = startOfDay(store.day)
        let c = store.count(on: day)
        let total = c.left + c.done, past = day < today
        let tint = past ? Theme.muted : Theme.accent
        let text = past ? "\(c.done) of \(total) done" : day > today ? "\(total) planned" : c.left > 0 ? "\(c.left) left" : "All done"
        if total > 0 {
            HStack(spacing: 6) {
                ZStack {
                    // The track: faint, so an empty ring still reads as part of the pill.
                    Circle().stroke(tint.opacity(0.3), lineWidth: 2.5)
                    // Nothing done: no arc at all, as its round ends could still draw a dot.
                    if c.done > 0 {
                        Circle().trim(from: 0, to: CGFloat(c.done) / CGFloat(total))
                            .stroke(tint, style: StrokeStyle(lineWidth: 2.5, lineCap: .round)).rotationEffect(.degrees(-90))
                    }
                }
                .frame(width: 14, height: 14)
                Text(text).font(.system(size: 13, weight: .semibold)).foregroundStyle(past ? Theme.muted : Theme.accentInk)
            }
            .padding(.leading, 5).padding(.trailing, 9).padding(.vertical, 3)
            .background(tint.opacity(0.14), in: Capsule())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(sameDay(day, today) ? (c.left > 0 ? "\(c.left) left today, \(c.done) done" : "All done today") : text)
        }
    }
}

/// The timer button beside search: a ring with the minutes left while a timer runs.
struct TimerButton: View {
    @Environment(Store.self) private var store
    var body: some View {
        Button { store.openTimer(fromButton: true) } label: {
            if store.timerPhase == .idle {
                Image(systemName: "timer").font(.system(size: 17, weight: .medium)).foregroundStyle(Theme.muted).sheetCircle()
            } else {
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    // A pomodoro: minutes left on a filling ring. A plain timer: minutes so far on a full ring.
                    let watch = store.timerMode == "stopwatch"
                    let left = store.remaining(at: ctx.date)
                    ZStack {
                        Circle().stroke(Theme.line, lineWidth: 3)
                        Circle().trim(from: 0, to: watch ? 1 : 1 - left / store.phaseLength).stroke(Theme.accent, style: StrokeStyle(lineWidth: 3, lineCap: .round)).rotationEffect(.degrees(-90))
                        Text("\(watch ? Int(store.elapsed(at: ctx.date) / 60) : Int(ceil(left / 60)))").font(.mono(12, .semibold)).foregroundStyle(Theme.accentInk)
                    }
                    .frame(width: 30, height: 30)
                    .sheetCircle()
                }
            }
        }
        .buttonStyle(.plain).accessibilityLabel("Timer")
    }
}

/// A task's row in a list. A new `turn` makes the row anew (Store.rowTurns).
private struct ListRow: Identifiable {
    let task: PTask
    let turn: Int
    var id: String { turn == 0 ? task.id : "\(task.id)#\(turn)" }
}

/// Every list, grouped as on the laptop: Today, Scheduled, Needs a day, Later, Inbox.
struct TaskLists: View {
    @Environment(Store.self) private var store
    var showAll: Bool
    var summary = ""
    var chips: CGFloat = 1
    /// The day the lists show: the calendar's (the card has no day of its own).
    private var listDay: Date { startOfDay(store.day) }
    private var isToday: Bool { sameDay(store.day, Date()) }
    /// The tasks that keep rolling over, being looked at (Rolled.swift).
    @State private var reviewing = false
    @AppStorage("dragTry") private var dragTry = "A"
    @State private var listTurn = 0

    var body: some View {
        let g = store.groups(listDay)
        List {
            HStack(spacing: 8) {
                LeftPill()
                if !summary.isEmpty { Text(summary).font(.system(size: 13)).foregroundStyle(Theme.muted).lineLimit(1) }
            }
            .listRowSeparator(.hidden).listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    chip("All", nil, nil)
                    ForEach(store.activeSpaces) { chip($0.name, $0.id, $0.color) }
                }
            }
            // Grows in with the card: height, fade and a slight drop, all from `chips`.
            // Room for the chips' borders top and bottom.
            .contentMargins(.vertical, 2, for: .scrollContent)
            .listRowSeparator(.hidden).listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 4 * chips, leading: 16, bottom: 4 * chips, trailing: 16))
            // No count here: the ring above (LeftPill) counts what is left today.
            // Today holds what's left; what's finished today (or done for today) is in Done.
            // The lists are the calendar's day's (in week view, the day in focus).
            section("scheduled", "On the calendar", "by time", g.scheduled, rolled: g.rolledFrom)
            section("today", store.listTitle(listDay), "", g.today, rolled: g.rolledFrom, stale: g.stale.count)
            // On another day, Done shows only once something's in it.
            section("doneToday", "Done", g.done.isEmpty ? "" : isToday ? "today" : "that day", g.done, empty: isToday ? "Nothing done yet today." : nil)
            // Planned: covered for the day, and no later day to come up on (repeats wait in Repeating).
            section("planned", "Planned", "all covered", g.planned)
            if showAll {
                // A repeating or multi-day task done that day shows here too, on its next day.
                // Nothing comes up after a day gone by.
                if listDay >= startOfDay(Date()) { section("later", "Coming up", isToday ? "" : "after \(fmtWeekday(listDay))", g.later, on: g.laterOn) }
                // Due soon (Settings → Calendar on the laptop sets how soon): a red edge, and the count in the heading.
                section("inbox", "Inbox", "no day yet", g.needsDay + g.inbox, flag: { Occur.isDueSoon($0, today: Date(), days: store.dueSoonDays) })
                // Folded at first: repeating tasks waiting for their next day, here to plan ahead.
                section("everyDay", "Repeating", "\(g.everyDay.count) to plan ahead", g.everyDay, on: g.laterOn)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .contentMargins(.top, 0, for: .scrollContent)
        .background(ListDropsPass(held: store.rowsHeld, dragging: store.draggingTask, way: dragTry) {
            if dragTry == "C" { return }
            store.renewDraggedRow()
            if dragTry == "D" { listTurn += 1 }
        })
        .id("\(dragTry)\(listTurn)")
        // The space being shown was archived or deleted: its chip is gone, so show them all.
        .onChange(of: store.activeSpaces.map(\.id), initial: true) { _, ids in if let f = store.filter, !ids.contains(f) { store.filter = nil } }
        .sheet(isPresented: $reviewing) { RolledReview().environment(store).tint(Theme.accent).presentationDetents([.medium, .large]).presentationDragIndicator(.visible) }
    }

    /// A group: its heading folds and unfolds it (a chevron before the name, turned down when open).
    /// `empty`: show the group even with nothing in it, with this line (Done: "Nothing done yet today.").
    /// `on`: the day each is next on (Coming up, Repeating): its row is that day's.
    /// `rolled`: the day each came from, if it rolled into today; `stale`: how many keep doing so.
    @ViewBuilder private func section(_ id: String, _ title: String, _ note: String, _ items: [PTask], empty: String? = nil, on: [String: Date]? = nil, rolled: [String: Date] = [:], stale: Int = 0, flag: ((PTask) -> Bool)? = nil) -> some View {
        if !items.isEmpty || empty != nil {
            let folded = store.foldedGroups.contains(id)
            let flagged = flag.map { f in items.filter(f).count } ?? 0
            Section {
                if !folded, items.isEmpty, let empty {
                    Text(empty).font(.system(size: 14)).foregroundStyle(Theme.faint).listRowBackground(Color.clear).listRowSeparator(.hidden)
                }
                if !folded, stale > 0 { RolledNote(count: stale) { reviewing = true } }
                if !folded { ForEach(items.map { ListRow(task: $0, turn: store.rowTurns[$0.id] ?? 0) }) { row in
                    let t = row.task
                    let day = on?[t.id]
                    TaskRow(task: t, on: day, listDay: listDay, rolledFrom: rolled[t.id], dueSoon: flag?(t) ?? false).listRowBackground(RunningRowBG(task: t)).listRowSeparatorTint(Theme.line)
                    // Its parts on that day, when opened: open ones first, then ticked ones.
                    if store.openParts.contains(t.id) && !t.isPart {
                        // The day you're looking at (what was ticked and blocked then, as on the
                        // laptop); a task not on that day shows its next day's.
                        let here = store.parts(of: t, on: listDay)
                        let d = here.isEmpty ? (day ?? listDay) : listDay
                        let dp = here.isEmpty ? store.parts(of: t, on: d) : here
                        // No parts that day: all its subtasks (as the count beside it says).
                        let ps = dp.isEmpty ? store.subtasks(t.id) : dp
                        ForEach((ps.filter { !store.isDone($0, on: d) } + ps.filter { store.isDone($0, on: d) }).map { ListRow(task: $0, turn: store.rowTurns[$0.id] ?? 0) }) { k in
                            PartRow(part: k.task, parent: t, day: d).listRowBackground(Color.clear).listRowSeparator(.hidden)
                        }
                    }
                } }
            } header: {
                Button {
                    withAnimation(.snappy) { if folded { store.foldedGroups.remove(id) } else { store.foldedGroups.insert(id) } }
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "chevron.right").font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.faint)
                            .rotationEffect(.degrees(folded ? 0 : 90))
                        SmallLabel(title)
                        // Shown folded or not: "2 due soon" on the Inbox.
                        if flagged > 0 {
                            Text("\(flagged) due soon".uppercased()).font(.mono(11, .semibold)).foregroundStyle(Theme.due).padding(.leading, 4)
                        }
                        Spacer()
                        // Folded, it says how many it holds.
                        SmallLabel(folded ? (note.isEmpty ? "\(items.count)" : "\(items.count) · \(note)") : note)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(title)
                .accessibilityValue(folded ? "Folded, \(items.count)" : "Open")
            }
        }
    }

    /// The space filter, as the laptop's chips.
    private func chip(_ name: String, _ id: String?, _ color: Color?) -> some View {
        let on = store.filter == id
        return Button { store.filter = id } label: {
            HStack(spacing: 6) { if let c = color { Dot(color: c, size: 7) }; Text(name).font(.system(size: 13, weight: .medium)) }
                .padding(.horizontal, 12).padding(.vertical, 6)
                .foregroundStyle(on ? Theme.ink : Theme.muted)
                .background(on ? Theme.raised : .clear, in: Capsule())
                .overlay(Capsule().stroke(Theme.line))
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Calendar

// From Settings (More → Calendar, or the laptop's Settings → Calendar).
@MainActor private var firstHour: Int { Store.shared.dayStartHour }
@MainActor private var lastHour: Int { Store.shared.dayEndHour }

struct DayCalendar: View {
    @AppStorage("lookDots") private var dotted = false
    @Environment(Store.self) private var store
    let day: Date
    /// How tall an hour is: pinch to change it (Store.hourHeight, kept between launches).
    private var hourH: CGFloat { store.hourHeight }
    /// When a pinch began: the hour height then, and the point between the fingers (in the
    /// scrolling content and on screen).
    @State private var pinch: (from: CGFloat, contentY: CGFloat, screenY: CGFloat)?
    /// Where the calendar is scrolled to, so a pinch can keep its point in place.
    @State private var position = ScrollPosition(idType: Int.self)
    @State private var offsetY: CGFloat = 0
    /// The top bar's height over the calendar: reading the scroll offset counts it, setting it doesn't.
    @State private var insetTop: CGFloat = 0
    /// Space above the 7 AM line.
    private let topPad: CGFloat = 12
    /// A task being dragged over the calendar: where its block would start (minutes), the visible
    /// height, and which way to keep scrolling (-1 up, 1 down) while it's held near an edge.
    @State private var dropAt: Int?
    /// Hold and drag on empty time: the range dragged out (minutes), until letting go opens a draft.
    @State private var span: (a: Int, b: Int)?
    @State private var holdFrom: Double?
    /// Dragging the draft (or its top or bottom edge): where it was when the drag began.
    @State private var draftGrab: (s: Int, e: Int)?
    @State private var viewHeight: CGFloat = 0
    @State private var edgeArmed = false
    @State private var scrollDir = 0
    /// A handle being pulled to change a length (CalLength.swift). `touching` ends with the touch,
    /// however it ends, so a pull iOS takes away leaves nothing behind.
    @State private var pull: EdgePull?
    @GestureState private var touching = false
    private func pulled(_ p: EdgePull) -> (s: Int, e: Int) { p.times(offsetY, hourH: hourH, from: firstHour * 60) }
    /// The top of what's in view, in the hours' space.
    private var visibleTop: CGFloat { offsetY + insetTop - topPad }

    /// The block's start for a finger at `yy` (in the hours' space): its top a little above the
    /// finger, to the quarter hour, within the day.
    /// It keeps its length: near midnight it stops at the last quarter hour it fits in.
    private func dropMinute(_ yy: CGFloat, _ len: Int) -> Int {
        let m = Int(((yy - 20) / hourH) * 60) + firstHour * 60
        return dropStart(min(max(firstHour * 60, Int((Double(m) / 15).rounded()) * 15), lastHour * 60 + 45), len)
    }
    private func minutes(_ a: Date, _ b: Date) -> Int { Int(b.timeIntervalSince(a) / 60) }
    /// How long what's being dragged is on this day: a block or an event its own, a task what a new
    /// block of it would be.
    private var dragLength: Int {
        if let b = store.blocks.first(where: { $0.id == store.draggedBlockId }) { return minutes(b.start, b.end) }
        if let e = store.draggedEvent { return minutes(e.start, e.end) }
        return store.task(store.draggedTaskId).map { store.blockLength($0, on: day) } ?? store.defaultBlockMinutes
    }
    /// Near the visible top, or just above the small card at the bottom (it covers about 140 pt
    /// while you drag): scroll that way. In the hours' space, from the scroll offset.
    /// Only once the finger has been away from both edges during this drag: a drag that comes in
    /// from the strip above (or the card below) starts at an edge and shouldn't scroll at once.
    private func edgeScroll(_ yy: CGFloat) {
        let top = offsetY + insetTop - topPad, onScreen = yy - top
        let zone = onScreen < 56 ? -1 : onScreen > viewHeight - insetTop - 140 - 56 ? 1 : 0
        if zone == 0 { edgeArmed = true }
        scrollDir = edgeArmed ? zone : 0
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                ZStack(alignment: .topLeading) {
                    // More → Look → Dotted calendar: the dots scroll with the hours, as on the laptop.
                    if dotted { DotGrid() }
                    VStack(spacing: 0) {
                        ForEach(firstHour...lastHour, id: \.self) { h in
                            HStack(alignment: .top, spacing: 8) {
                                Text(hourLabel(h)).font(.mono(10, .medium)).foregroundStyle(Theme.faint).frame(width: 38, alignment: .trailing).offset(y: -6)
                                Rectangle().fill(Theme.grid).frame(height: 1)
                            }
                            .frame(height: hourH, alignment: .top)
                            // Zoomed in far enough, a fainter line marks each half hour.
                            .overlay(alignment: .top) {
                                if hourH >= 96 { Rectangle().fill(Theme.grid.opacity(0.6)).frame(height: 1).padding(.leading, 46).offset(y: hourH / 2) }
                            }
                            .id(h)
                        }
                    }
                    GeometryReader { geo in
                        let items = layout()
                        // Focus hours: a faint band with a dashed edge, in their space's colour and with
                        // their note if they have one, else green and labelled FOCUS.
                        focusBands(items, width: geo.size.width - 50)
                        ForEach(items, id: \.id) { stored in
                            // One whose edge is being pulled shows its new times; the others stay put.
                            let live = stored.key == store.resizing ? pull.map { pulled($0) } : nil
                            let item = live.map { stored.at(at(day, $0.s), at(day, $0.e)) } ?? stored
                            let w = (geo.size.width - 54) / CGFloat(item.lanes)
                            ItemView(item: item)
                                .frame(width: w - 3, height: max(12, y(item.end) - y(item.start) - 2))
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .zIndex(live == nil ? 0 : 5)
                                .offset(x: 50 + w * CGFloat(item.lane), y: y(item.start))
                        }
                        // Tracked time: a bar per session in its space's colour; close sessions join (Track.swift).
                        ForEach(store.trackBars(on: day)) { g in
                            let s = max(g.s, Double(firstHour * 60)), e = min(g.e, Double((lastHour + 1) * 60))
                            if e > s {
                                let top = CGFloat(s - Double(firstHour * 60)) / 60 * hourH
                                let h = max(3, CGFloat(e - s) / 60 * hourH - (g.flatBottom ? 0 : 2))
                                UnevenRoundedRectangle(topLeadingRadius: g.flatTop ? 0 : 2, bottomLeadingRadius: g.flatBottom ? 0 : 2,
                                                       bottomTrailingRadius: g.flatBottom ? 0 : 2, topTrailingRadius: g.flatTop ? 0 : 2)
                                    .fill(g.color).frame(width: 4, height: h)
                                    .offset(x: geo.size.width - 4, y: top)
                                    .allowsHitTesting(false)
                            }
                        }
                        // Holding and dragging on empty time: the range, with its times and length.
                        if let r = span {
                            RoundedRectangle(cornerRadius: 6).fill(Theme.accent.opacity(0.16))
                                .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, lineWidth: 1.5))
                                .overlay(alignment: .topLeading) {
                                    Text("\(fmtTime(at(day, r.a)))–\(fmtTime(at(day, r.b))) · \(fmtMinutes(r.b - r.a))").font(.mono(10.5, .semibold)).foregroundStyle(Theme.accentInk).padding(.horizontal, 8).padding(.vertical, 5)
                                }
                                .frame(width: geo.size.width - 54, height: max(22, y(r.b) - y(r.a) - 2))
                                .offset(x: 50, y: y(r.a))
                                .allowsHitTesting(false)
                        }
                        // Adding in hours whose note is under an event: it shows on their top edge meanwhile.
                        hiddenNote(items, width: geo.size.width - 70)
                        // The draft being added (CalDraft.swift): drag it, or its top or bottom edge.
                        if let d = store.calDraft, sameDay(d.day, day) { draftBlock(d, width: geo.size.width - 54) }
                        // Tasks due at a time: a dashed line with a label clear of block words.
                        DueMarks(day: day, left: 50, width: geo.size.width - 54, y: { y($0) }, avoid: dueAvoid(width: geo.size.width - 54))
                        // Where a dragged task would land: a ghost block with its times, as on the laptop.
                        // Only while a drag is on: a ghost never outlives it.
                        if let m = dropAt, store.draggingTask {
                            let moving = store.blocks.first { $0.id == store.draggedBlockId }
                            let t = store.task(moving?.taskId ?? store.draggedTaskId)
                            let ev = store.draggedEvent
                            let len = min(dragLength, 1439 - m)
                            // A multi-day task's: that day's share, of how much is left.
                            let left = moving == nil ? t.flatMap { store.spanLeft($0) } ?? 0 : 0
                            // As tall as the block it will be (the hours' own rule, above).
                            let h = max(12, y(m + len) - y(m) - 2)
                            LandingGhost(title: ev?.title ?? t?.title ?? "", start: at(day, m), end: at(day, m + len),
                                         share: left > 0 ? "\(fmtMinutes(len)) of \(fmtMinutes(left)) left" : nil, height: h)
                                .frame(width: geo.size.width - 54, height: h)
                                .offset(x: 50, y: y(m))
                                .allowsHitTesting(false)
                                .animation(.snappy(duration: 0.15), value: m)
                        }
                        if sameDay(day, Date()) {
                            let ny = y(minutesOf(Date()))
                            Rectangle().fill(Theme.due).frame(width: geo.size.width - 46, height: 1.5).offset(x: 46, y: ny)
                            Circle().fill(Theme.due).frame(width: 7, height: 7).offset(x: 43, y: ny - 3)
                            Text(fmtTime(Date()).replacingOccurrences(of: " ", with: "")).font(.mono(9, .semibold)).foregroundStyle(Theme.due)
                                .padding(.horizontal, 3).background(Theme.bg).offset(x: 0, y: ny - 6)
                        }
                        // "Change length": handles on that one, over everything; a tap anywhere else is done.
                        if let item = items.first(where: { $0.key == store.resizing }) {
                            Color.clear.contentShape(Rectangle()).onTapGesture { store.resizing = nil }
                                .accessibilityElement().accessibilityLabel("Done changing the length").accessibilityAddTraits(.isButton)
                            lengthHandles(item, width: geo.size.width - 54)
                        }
                    }
                }
                .contentShape(Rectangle())
                .onTapGesture { loc in
                    // A drag let go off both the calendar and the card leaves no word: a tap clears it.
                    if store.draggingTask { store.restorePeek(); return }
                    if store.resizing != nil { store.resizing = nil; return }
                    let m = Int((loc.y / hourH) * 60) + firstHour * 60
                    // A draft with a title stays (a haptic says so); an empty one gives way to this one.
                    if store.draftMayGiveWay() { store.openDraft(day: day, s: max(firstHour * 60, m / 15 * 15)) }
                }
                // Hold an empty spot, then drag down: the range to add (letting go opens the draft).
                // UIKit's long press: it only takes the finger once held still, so a swipe still
                // scrolls the hours or turns the day (a SwiftUI drag here would take every swipe).
                .gesture(HoldToAdd(
                    began: { p in
                        let m = minuteAt(p.y), a = Int(m)
                        // Not over a block or event (holding one moves it), nor during a task's drag.
                        guard !store.draggingTask, store.resizing == nil, !layout().contains(where: { minutesOf($0.start) <= a && minutesOf($0.end) > a }) else { return false }
                        holdFrom = m
                        let r = dragRange(m, m, lo: firstHour * 60, hi: dayEnd)
                        span = (r.s, r.s + 15)
                        return true
                    },
                    moved: { p in
                        guard let a = holdFrom else { return }
                        let r = dragRange(a, minuteAt(p.y), lo: firstHour * 60, hi: dayEnd)
                        span = (r.s, r.e)
                    },
                    ended: { ok in
                        let r = span
                        span = nil; holdFrom = nil
                        if ok, let r, store.draftMayGiveWay() { store.openDraft(day: day, s: r.a, e: r.b) }
                    }))
                .sensoryFeedback(.selection, trigger: span == nil)
                // A task dragged from the list, anywhere in the day (over blocks and events too): a
                // ghost block follows the finger in quarter hours, holding near an edge scrolls, and
                // letting go makes the block where the ghost is.
                .onDrop(of: [.plainText, .utf8PlainText, .text], delegate: CalendarDrop(
                    // Updates that arrive after the drop (iOS can send one) are ignored.
                    moved: { hold, loc in
                        guard store.carry(hold) else { return }
                        store.dragMoved(); dropAt = dropMinute(loc.y, dragLength); edgeScroll(loc.y)
                    },
                    left: { dropAt = nil; scrollDir = 0; store.dragOverCalendar = false },
                    dropped: { id, loc in
                        // Where the finger let go (not the last update, which may be missing).
                        dropAt = nil; scrollDir = 0
                        // A block already on the calendar, moved: same length, new start.
                        // An event: moved (ask first if it repeats).
                        if let id, id.hasPrefix("event:"), let e = store.draggedEvent {
                            let m = dropMinute(loc.y, minutes(e.start, e.end))
                            store.draggedEvent = nil
                            store.restorePeek()
                            store.dropEvent(e, start: at(day, m))
                            return
                        }
                        if let id, id.hasPrefix("block:"), let b = store.blocks.first(where: { $0.id == String(id.dropFirst(6)) }) {
                            let m = dropMinute(loc.y, minutes(b.start, b.end))
                            store.restorePeek()
                            store.dropBlock(b.id, at: at(day, m))
                            store.restorePeek(); return
                        }
                        // A task from the list: a block where it was let go.
                        let tid = id.map { $0.hasPrefix("task:") ? String($0.dropFirst(5)) : $0 }
                        guard let tid, let t = store.task(tid) else { store.restorePeek(); return }
                        store.restorePeek()
                        store.placeTask(tid, at: at(day, dropMinute(loc.y, store.blockLength(t, on: day))))
                    }))
                .padding(.top, topPad).padding(.trailing, 10)
            }
            .scrollPosition($position)
            // The strip above the hours: multi-day bars, the day's tasks without a time, what's due.
            .safeAreaInset(edge: .top, spacing: 0) { DayStrip(day: day) }
            // The calendar scrolls past its last hour by as much as the card covers, so it clears the card.
            .contentMargins(.bottom, store.cardCoverExtra, for: .scrollContent)
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y } action: { _, y in offsetY = y }
            .onScrollGeometryChange(for: CGFloat.self) { $0.containerSize.height } action: { _, h in viewHeight = h }
            // While a dragged task is held near the top or bottom edge, keep scrolling that way.
            // However a drag ends (a drop, a cancel over the card, which the calendar may not hear
            // about), the ghost goes and the scrolling stops.
            .onChange(of: store.draggingTask) { _, on in if !on { dropAt = nil; scrollDir = 0; edgeArmed = false; keepPlace() } }
            .task(id: scrollDir) {
                while scrollDir != 0 && (store.draggingTask || pull != nil) && !Task.isCancelled {
                    position.scrollTo(y: max(0, offsetY + insetTop + CGFloat(scrollDir) * (pull == nil ? 14 : 5)))
                    try? await Task.sleep(for: .milliseconds(30))
                }
            }
            .onChange(of: touching) { _, on in if !on, pull != nil { pull = nil; scrollDir = 0; keepPlace() } }
            // A tap of the haptic engine at each quarter hour.
            .sensoryFeedback(.selection, trigger: pull.map { let t = pulled($0); return t.s * 1440 + t.e })
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentInsets.top } action: { _, i in insetTop = i }
            // Pinch to zoom the hours, as in Calendar: the time between your fingers stays where it
            // is and the hours above and below it stretch or squeeze.
            .simultaneousGesture(
                MagnifyGesture()
                    .onChanged { v in pinchMoved(startY: v.startLocation.y, by: v.magnification) }
                    .onEnded { _ in pinch = nil; store.saveZoom(); keepPlace() }
            )
            // A day opens where the last one was scrolled to, and the days beside the one shown follow
            // it, so a swipe keeps the hours put. Around now at first, and when a new day has come.
            .onAppear { openPlace(proxy) }
            .onChange(of: store.newDays) { openPlace(proxy) }
            .onChange(of: store.calPlace) { if !sameDay(store.day, day) { openPlace(proxy) } }
            // Only a scroll by hand counts: as the app opens, phases come before the hours are in place.
            .onScrollPhaseChange { was, _ in if was == .interacting || was == .decelerating { keepPlace() } }
            // A draft opened low on the screen would be under the keyboard: bring it up.
            .onChange(of: store.calDraft == nil) { _, none in
                if none { keepPlace(); return }
                guard let d = store.calDraft, sameDay(d.day, day) else { return }
                if y(d.s) + topPad - offsetY > viewHeight * 0.4 { withAnimation(.snappy) { proxy.scrollTo(d.s / 60, anchor: UnitPoint(x: 0.5, y: 0.12)) } }
            }
            #if DEBUG
            // Screenshots: `-shotPinch 2` pinches (by 2x, around 300 points down the calendar) after
            // launch, since the simulator can't be pinched from a script.
            .task {
                let k = UserDefaults.standard.double(forKey: "shotPinch")
                guard k > 0, sameDay(day, Date()) else { return }
                try? await Task.sleep(for: .seconds(3))
                pinchMoved(startY: 300, by: k); pinch = nil
            }
            #endif
        }
    }

    /// The day shown says where its hours are scrolled to, for the other days to open at.
    private func keepPlace() {
        guard sameDay(store.day, day) else { return }
        let place = Store.CalPlace(hour: CGFloat(firstHour) + max(-topPad, visibleTop) / hourH, zoom: hourH)
        if store.calPlace != place { store.calPlace = place }
    }
    private func openPlace(_ proxy: ScrollViewProxy) {
        if let p = store.calPlace { position.scrollTo(y: max(0, (p.hour - CGFloat(firstHour)) * hourH + topPad)) }
        else { proxy.scrollTo(max(firstHour, cal.component(.hour, from: Date()) - 2), anchor: .top) }
    }

    /// The time between your fingers stays where it is; the hours above and below it stretch or
    /// squeeze. `startY` is where the pinch began, from the top of the calendar's frame.
    private func pinchMoved(startY: CGFloat, by k: CGFloat) {
        let p = pinch ?? (hourH, offsetY + startY, startY)
        pinch = p
        let h = min(180, max(32, p.from * k))
        var t = Transaction(); t.disablesAnimations = true
        withTransaction(t) {
            store.hourHeight = h
            // The same moment of the day, at the new scale, back under the fingers.
            position.scrollTo(y: (p.contentY - topPad) * h / p.from + topPad - p.screenY + insetTop)
        }
    }

    private func hourLabel(_ h: Int) -> String { h == 12 ? "12 PM" : h < 12 ? "\(h) AM" : "\(h - 12) PM" }
    private func y(_ m: Int) -> CGFloat { CGFloat(m - firstHour * 60) / 60 * hourH }
    /// How much room each stretch's note has beside what's on the calendar (FocusBands.swift).
    private func room(_ r: FocusRange, _ items: [Item]) -> CGFloat {
        let tall = max(1, Int(22 / hourH * 60))
        let taken: [(s: Int, e: Int, lane: Int, lanes: Int)] = items.map { i in
            let end = sameDay(i.start, i.end) ? minutesOf(i.end) : 1440
            return (s: minutesOf(i.start), e: end, lane: i.lane, lanes: i.lanes)
        }
        return noteRoom(r, tall: tall, items: taken)
    }
    private func focusBands(_ items: [Item], width: CGFloat) -> some View {
        ForEach(store.focus(on: day)) { r in
            FocusBand(range: r, room: room(r, items), size: CGSize(width: width, height: y(r.end) - y(r.start)))
                .offset(x: 48, y: y(r.start))
        }
    }
    @ViewBuilder private func hiddenNote(_ items: [Item], width: CGFloat) -> some View {
        if let d = store.calDraft, sameDay(d.day, day),
           let r = store.focus(on: day).first(where: { $0.start <= d.s && $0.end > d.s }), store.says(r) != nil, room(r, items) < 1 {
            FocusTag(range: r).frame(maxWidth: width, alignment: .leading).offset(x: 56, y: y(r.start) - 11).zIndex(7)
        }
    }

    /// The draft on the calendar: its title and times, in its space's colour, with edges to drag.
    @ViewBuilder private func draftBlock(_ d: CalDraft, width: CGFloat) -> some View {
        let (p, _) = store.draftParse(d.text)
        let c = store.space(store.draftSpace(d, p))?.color ?? Theme.accent
        let snap = { (m: Int) in Int((Double(m) / 15).rounded()) * 15 }
        let minutes = { (h: CGFloat) in Int((h / hourH) * 60) }
        let edge = { (top: Bool) in
            DragGesture(minimumDistance: 1)
                .onChanged { v in
                    if draftGrab == nil { draftGrab = (d.s, d.e) }
                    guard let g = draftGrab else { return }
                    if top { store.calDraft?.s = max(0, min(g.e - draftMinLen, snap(g.s + minutes(v.translation.height)))) }
                    else { store.calDraft?.e = min(24 * 60 - 1, max(g.s + draftMinLen, snap(g.e + minutes(v.translation.height)))) }
                }
                .onEnded { _ in draftGrab = nil }
        }
        RoundedRectangle(cornerRadius: 6).fill(Theme.card)
            .overlay(RoundedRectangle(cornerRadius: 6).fill(c.opacity(0.2)))
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(c, lineWidth: 1.5))
            .overlay(alignment: .topLeading) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(p.title.isEmpty ? "New \(d.kind.rawValue)" : p.title).font(.system(size: 13, weight: .medium)).foregroundStyle(p.title.isEmpty ? Theme.faint : Theme.ink).lineLimit(1)
                    if y(d.e) - y(d.s) >= 34 { Text("\(fmtTime(at(day, d.s)))–\(fmtTime(at(day, d.e)))").font(.mono(10.5)).foregroundStyle(Theme.muted).lineLimit(1) }
                }
                .padding(.horizontal, 9).padding(.vertical, 4)
            }
            .shadow(color: .black.opacity(0.3), radius: 8, y: 4)
            .frame(width: width, height: max(24, y(d.e) - y(d.s) - 2))
            .contentShape(Rectangle())
            // Drag the draft to move it.
            .gesture(DragGesture(minimumDistance: 4)
                .onChanged { v in
                    if draftGrab == nil { draftGrab = (d.s, d.e) }
                    guard let g = draftGrab else { return }
                    let r = clampDraft(snap(g.s + minutes(v.translation.height)), snap(g.s + minutes(v.translation.height)) + (g.e - g.s))
                    store.calDraft?.s = r.s; store.calDraft?.e = r.e
                }
                .onEnded { _ in draftGrab = nil })
            // Its top and bottom edges: a handle each, with room for a finger.
            .overlay(alignment: .top) {
                Capsule().fill(c).frame(width: 26, height: 4).frame(width: 60, height: 22).contentShape(Rectangle()).offset(y: -11).gesture(edge(true))
            }
            .overlay(alignment: .bottom) {
                Capsule().fill(c).frame(width: 26, height: 4).frame(width: 60, height: 22).contentShape(Rectangle()).offset(y: 11).gesture(edge(false))
            }
            .offset(x: 50, y: y(d.s))
            .accessibilityIdentifier("draft-block")
    }

    /// The handles on the block or event whose length is being changed.
    private func lengthHandles(_ item: Item, width: CGFloat) -> some View {
        let live = pull.map { pulled($0) }, s = live?.s ?? minutesOf(item.start), e = live?.e ?? minutesOf(item.end)
        let w = width / CGFloat(item.lanes), top = y(s)
        // The tag sits above it; with no room there, just inside what's in view (clear of the finger).
        let above = top - 40 >= visibleTop + 4
        let tagY: CGFloat = above ? -40 : pull?.end == true ? visibleTop + 8 - top : 34
        return LengthHandles(start: at(day, s), end: at(day, e), size: CGSize(width: w - 3, height: max(12, y(e) - top - 2)),
                             pulling: pull?.end, was: (pull.map { y($0.end ? $0.e : $0.s) } ?? top) - top, tagY: tagY,
                             gesture: { end in edgeGesture(item, end: end) },
                             nudge: { end, by in
                                 let r = dragEdge(s, e, end: end, at: Double((end ? e : s) + by), from: firstHour * 60)
                                 store.saveLength(item, r.s, r.e)
                             })
            .offset(x: 50 + w * CGFloat(item.lane), y: top)
    }
    private func edgeGesture(_ item: Item, end: Bool) -> some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .global)
            .updating($touching) { _, on, _ in on = true }
            .onChanged { v in
                if pull == nil { pull = EdgePull(end: end, s: minutesOf(item.start), e: minutesOf(item.end), fromY: v.startLocation.y, fromOffset: offsetY, nowY: v.location.y) }
                guard let p = pull, p.end == end else { return }
                pull?.nowY = v.location.y
                // Held near the top, or just above the card, after moving that way: keep scrolling.
                let by = v.location.y - p.fromY, onScreen = y(end ? p.e : p.s) + by + offsetY - p.fromOffset - visibleTop
                scrollDir = onScreen < 40 && by < -12 ? -1 : onScreen > viewHeight - insetTop - store.cardCoverExtra - 40 && by > 12 ? 1 : 0
            }
            .onEnded { _ in
                guard let p = pull, p.end == end else { return }
                let r = pulled(p)
                pull = nil; scrollDir = 0
                store.saveLength(item, r.s, r.e)
            }
    }

    /// The minute at a height in the hours, not rounded.
    private func minuteAt(_ yy: CGFloat) -> Double { Double(yy / hourH) * 60 + Double(firstHour * 60) }
    /// The last minute shown, for a drag's end.
    private var dayEnd: Int { min((lastHour + 1) * 60, 24 * 60 - 1) }

    /// What a due label mustn't cover, in the items' area: each block's and event's words (title
    /// and time) and the now line with its time.
    private func dueAvoid(width: CGFloat) -> [CGRect] {
        var out = layout().map { item -> CGRect in
            let w = width / CGFloat(item.lanes)
            let title = item.event?.title ?? store.task(item.block?.taskId)?.title ?? ""
            let tall = y(item.end) - y(item.start)
            return CGRect(x: w * CGFloat(item.lane), y: y(item.start), width: min(w - 3, CGFloat(24 + max(title.count * 7, 70))), height: min(tall, tall >= 36 ? 34 : 18))
        }
        if sameDay(day, Date()) { out.append(CGRect(x: -50, y: y(minutesOf(Date())) - 8, width: width + 50, height: 16)) }
        return out
    }
    private func y(_ d: Date) -> CGFloat { y(minutesOf(d)) }

    struct Item { let id: String; let start: Date; let end: Date; let event: CalEvent?; let block: Block?; var lane = 0; var lanes = 1 }

    /// Side by side when they overlap.
    private func layout() -> [Item] {
        var items = store.events(on: day).map { Item(id: $0.id, start: $0.start, end: $0.end, event: $0, block: nil) }
            + store.blocks(on: day).map { Item(id: $0.id, start: $0.start, end: $0.end, event: nil, block: $0) }
        items.sort { $0.start < $1.start }
        var laneEnds: [Date] = []
        var cluster: [Int] = []
        var clusterEnd = Date.distantPast
        func close() { for i in cluster { items[i].lanes = laneEnds.count }; cluster = []; laneEnds = [] }
        for i in items.indices {
            if items[i].start >= clusterEnd { close() }
            if let l = laneEnds.firstIndex(where: { $0 <= items[i].start }) { items[i].lane = l; laneEnds[l] = items[i].end }
            else { items[i].lane = laneEnds.count; laneEnds.append(items[i].end) }
            cluster.append(i); clusterEnd = max(clusterEnd, items[i].end)
        }
        close()
        return items
    }
}

/// A block or an event, drawn as on the laptop: classes tinted in their space colour, routines
/// with a dashed outline, time blocks as cards with a green left edge. Long-press a block for
/// its actions.
struct ItemView: View {
    @Environment(Store.self) private var store
    let item: DayCalendar.Item

    /// A space chosen in the chips: other spaces' events and blocks fade, as on the laptop.
    var body: some View { content.opacity(faded ? 0.3 : 1) }
    private var faded: Bool {
        guard let f = store.filter else { return false }
        if let e = item.event { return e.spaceId != f }
        if let b = item.block, let t = store.task(b.taskId) { return (t.spaceId ?? store.task(t.parentId)?.spaceId) != f }
        return false
    }

    /// Tall enough for the time on its own line (else the title alone, so a short item never spills
    /// past its slot over the next one).
    private func tall(_ s: Date, _ e: Date) -> Bool { CGFloat(e.timeIntervalSince(s) / 3600) * store.hourHeight >= 44 }

    @ViewBuilder private var content: some View {
        if let e = item.event {
            let color = store.space(e.spaceId)?.color ?? Theme.gray
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 6) {
                    // An event (not a class): a dot in its space's colour.
                    if !e.isClass { Dot(color: color, size: 7) }
                    Text(e.title).font(.system(size: 13, weight: .medium)).lineLimit(1)
                    if !tall(e.start, e.end) { Text(fmtTime(e.start)).font(.mono(10.5)).opacity(0.85).lineLimit(1).fixedSize().layoutPriority(1) }
                }
                if tall(e.start, e.end) { Text("\(fmtTime(e.start))–\(fmtTime(e.end))").font(.mono(10.5)).opacity(0.85).lineLimit(1) }
            }
            .foregroundStyle(e.isClass ? color : Theme.ink)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(.horizontal, 8).padding(.vertical, tall(e.start, e.end) ? 4 : 2)
            .background(e.isClass ? color.opacity(0.14) : e.routine ? Color.clear : Theme.surface, in: RoundedRectangle(cornerRadius: 6))
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(e.routine ? Theme.lineStrong : Color.clear, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
            // Being moved: hidden while its ghost shows on the calendar, faint while it's off it.
            .opacity(store.draggingTask && store.draggedEvent?.id == e.id && store.draggedEvent?.start == e.start ? (store.dragOverCalendar ? 0 : 0.3) : 1)
            // Tap for its sheet: time, place, space, reminder; skip this date, delete.
            .onTapGesture { store.openEvent = e }
            // Hold and drag to move it (a repeating one asks: just this one, or all of them).
            .onDrag { let hold = store.beginEventDrag(e); return DragItem("event:\(e.id)", hold: hold) { store.dragEnded(hold) } } preview: {
                Text(e.title).font(.system(size: 15, weight: .medium)).lineLimit(1)
                    .padding(.horizontal, 12).padding(.vertical, 8).background(Theme.raised, in: Capsule())
            }
            // Hold it for its menu (CalMenus.swift).
            .contextMenu { EventMenuItems(store: store, e: e) }
        } else if let b = item.block, let t = store.task(b.taskId) {
            let live = store.timerTask == t.id && store.timerPhase != .idle
            // A part names its parent: on its own line when the block is tall enough, else inline.
            let parent = t.isPart ? store.task(t.parentId)?.title : nil
            let roomy = CGFloat(b.end.timeIntervalSince(b.start) / 3600) * store.hourHeight >= 58
            VStack(alignment: .leading, spacing: 1) {
                if let p = parent, roomy { Text("\(p) ›").font(.system(size: 11)).foregroundStyle(Theme.muted).lineLimit(1) }
                HStack(spacing: 6) {
                    if b.done { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Theme.accentInk) }
                    (parent.map { roomy ? Text("") : Text("\($0) › ").foregroundStyle(Theme.muted).fontWeight(.regular) } ?? Text("")) + Text(t.title)
                    if !tall(b.start, b.end) { Text(fmtTime(b.start)).font(.mono(10.5)).foregroundStyle(Theme.muted).strikethrough(false).lineLimit(1).fixedSize().layoutPriority(1) }
                }
                .font(.system(size: 13, weight: .medium)).strikethrough(b.done).lineLimit(1)
                if tall(b.start, b.end) {
                    if live {
                        TimelineView(.periodic(from: .now, by: 1)) { ctx in
                            Text("▶ \(runText(store.elapsed(at: ctx.date))) · \(fmtTime(b.start))–\(fmtTime(b.end))").font(.mono(10.5)).foregroundStyle(store.color(of: t)).lineLimit(1)
                        }
                    } else {
                        Text("\(fmtTime(b.start))–\(fmtTime(b.end))").font(.mono(10.5)).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                }
            }
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(.leading, 10).padding(.trailing, 6).padding(.vertical, 4)
            // While its timer runs, a tint of its space's colour fills it.
            .background(RoundedRectangle(cornerRadius: 6).fill(Theme.card).overlay(RoundedRectangle(cornerRadius: 6).fill(live ? store.color(of: t).opacity(0.14) : .clear)))
            // Its edge is its space's colour (a subtask's: its parent's space).
            .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6).fill(store.color(of: t)).frame(width: 3) }
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(store.color(of: t).opacity(live ? 0.55 : 0.4), lineWidth: 1))
            .opacity(store.draggingTask && store.draggedBlockId == b.id ? (store.dragOverCalendar ? 0 : 0.3) : b.done ? 0.55 : 1)
            .onTapGesture { store.openTask = t.id }
            // Hold and drag to move it, as with a task from the list (a ghost shows where it lands).
            .onDrag { let hold = store.beginBlockDrag(b.id); return DragItem("block:\(b.id)", hold: hold) { store.dragEnded(hold) } } preview: {
                HStack(spacing: 6) { Dot(color: store.color(of: t), size: 8); Text(t.title).font(.system(size: 15, weight: .medium)).lineLimit(1) }
                    .padding(.horizontal, 12).padding(.vertical, 8).background(Theme.raised, in: Capsule())
            }
            .contextMenu {
                Button { store.start(taskId: t.id, mode: "stopwatch") } label: { Label("Start timer", systemImage: "play.fill") }
                Button { store.start(taskId: t.id, mode: "pomodoro") } label: { Label("Start a pomodoro", systemImage: "timer") }
                Button { store.tickBlock(b.id) } label: { Label(b.done ? "Not done" : "Done", systemImage: b.done ? "arrow.uturn.backward" : "checkmark") }
                if !t.done && (t.isCyclic(parent: store.task(t.parentId)) || t.hasDayMarks) {
                    let dayDone = store.isDone(t, on: b.start)
                    Button { store.toggle(t.id, on: b.start, forDay: true) } label: { Label(dayDone ? "Not done that day" : "Done for the day", systemImage: "checkmark.circle") }
                    if !t.isPart { Button { store.finish(t.id) } label: { Label("Finish task", systemImage: "checkmark.seal") } }
                } else {
                    Button { store.toggle(t.id) } label: { Label(t.done ? "Reopen" : "Finish task", systemImage: "checkmark.seal") }
                }
                Divider()
                Button { store.changeLength(ofBlock: b.id) } label: { Label("Change length", systemImage: "arrow.up.and.down") }
                Button { store.blockTomorrow(b.id) } label: { Label("Move to tomorrow", systemImage: "arrow.right") }
                Button { store.duplicateBlock(b.id) } label: { Label("Duplicate block", systemImage: "plus.square.on.square") }
                Button { store.openTask = t.id } label: { Label("Open task", systemImage: "arrow.up.right") }
                Button(role: .destructive) { store.removeBlock(b.id) } label: { Label("Remove block", systemImage: "trash") }
            } preview: {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 7) { Dot(color: store.color(of: t)); Text(t.title).font(.headline) }
                    Text("\(fmtTime(b.start))–\(fmtTime(b.end))").font(.mono(13)).foregroundStyle(Theme.muted)
                    Text(store.meta(t)).font(.caption).foregroundStyle(Theme.muted)
                }
                .padding(16).frame(width: 280, alignment: .leading).background(Theme.card)
            }
        }
    }
}

/// Where something dragged would land: its name and times, in a dashed box exactly as tall as the
/// block it will be. Too short for two lines, the times go beside the name, in type that fits.
struct LandingGhost: View {
    let title: String
    let start: Date
    let end: Date
    /// A multi-day task's: "2h of 8h left".
    var share: String?
    let height: CGFloat
    var body: some View {
        let two = height >= 38
        let size = min(12.5, height * 0.8)
        let times = Text((two ? "\(fmtTime(start))–\(fmtTime(end))" : fmtRange(start, end)) + (share.map { " · \($0)" } ?? ""))
            .font(.mono(min(10.5, size), .medium)).foregroundStyle(Theme.accentInk)
        let name = Text(title).font(.system(size: size, weight: .semibold)).foregroundStyle(Theme.ink)
        let shape = RoundedRectangle(cornerRadius: min(6, height / 3))
        // Solid, as in the Mac's quick box: what's under it doesn't show through its words.
        shape.fill(Theme.card).overlay(shape.fill(Theme.accent.opacity(0.18)))
            .overlay(shape.stroke(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3])))
            .overlay(alignment: two ? .topLeading : .leading) {
                Group {
                    if two { VStack(alignment: .leading, spacing: 1) { name; times }.padding(.vertical, 5) }
                    else { HStack(spacing: 8) { name; times.layoutPriority(1) } }
                }
                .lineLimit(1).padding(.horizontal, 8)
                // The words change at once, and move with the box.
                .contentTransition(.identity)
            }
            .geometryGroup()
            .accessibilityElement(children: .combine)
    }
}

/// The week: seven narrow columns of blocks and events; tap a day to open it.
struct WeekCalendar: View {
    @Environment(Store.self) private var store
    let start: Date
    /// The day a dragged task is over (lit), if any.
    @State private var hover: Date?
    var body: some View {
        ScrollView {
            HStack(alignment: .top, spacing: 3) {
                ForEach(0..<7, id: \.self) { i in
                    let d = addDays(start, i)
                    let today = sameDay(d, Date())
                    let isFocus = sameDay(d, store.day)
                    VStack(spacing: 4) {
                        // The date puts the day in focus: the task card follows it. Filled when in
                        // focus (green when it's today); double-tap opens the day.
                        Button { store.day = startOfDay(d) } label: {
                            VStack(spacing: 1) {
                                Text(fmtWeekday(d).uppercased()).font(.mono(9, .semibold)).kerning(0.6).foregroundStyle(today ? Theme.accentInk : Theme.faint)
                                Text("\(cal.component(.day, from: d))").font(.system(size: 18, weight: .bold))
                                    .foregroundStyle(isFocus ? (today ? Theme.onAccent : Theme.bg) : today ? Theme.accentInk : Theme.ink)
                                    .frame(width: 30, height: 30)
                                    .background(isFocus ? (today ? Theme.badge : Theme.ink) : .clear, in: Circle())
                            }
                        }
                        .buttonStyle(.plain).padding(.bottom, 2)
                        .simultaneousGesture(TapGesture(count: 2).onEnded { store.day = startOfDay(d); store.weekView = false })
                        .accessibilityLabel("\(fmtDay(d))\(isFocus ? ", showing its tasks" : "")")
                        ForEach(store.events(on: d).sorted { $0.start < $1.start }) { e in
                            mini(e.title, e.start, e.isClass ? (store.space(e.spaceId)?.color ?? Theme.gray).opacity(0.14) : Theme.surface, edge: nil)
                        }
                        ForEach(store.blocks(on: d).sorted { $0.start < $1.start }) { b in
                            mini(store.task(b.taskId)?.title ?? "", b.start, Theme.card, edge: store.task(b.taskId).map { store.color(of: $0) } ?? Theme.gray).opacity(b.done ? 0.5 : 1)
                                .onTapGesture { store.openTask = b.taskId }
                        }
                    }
                    // The whole column takes a task dragged from the list: it's planned for that day.
                    .frame(maxWidth: .infinity, minHeight: 560, alignment: .top)
                    .background(RoundedRectangle(cornerRadius: 8).fill(hover.map { sameDay($0, d) } == true ? Theme.accent.opacity(0.14) : .clear))
                    .contentShape(Rectangle())
                    .onDrop(of: [.plainText, .utf8PlainText, .text], isTargeted: Binding(
                        get: { hover.map { sameDay($0, d) } ?? false },
                        set: { on in if on { hover = d; store.lastDragMove = Date() } else if hover.map({ sameDay($0, d) }) == true { hover = nil } }
                    )) { providers in
                        guard let p = providers.first else { return false }
                        _ = p.loadObject(ofClass: NSString.self) { obj, _ in
                            let id = obj as? String
                            Task { @MainActor in hover = nil; store.dropOnWeekDay(id, d) }
                        }
                        return true
                    }
                }
            }
            .padding(.horizontal, 6).padding(.top, 8)
        }
        // The week scrolls past its bottom by as much as the card covers, so it clears the card.
        .contentMargins(.bottom, store.cardCoverExtra, for: .scrollContent)
        .background(Theme.bg)
    }
    private func mini(_ title: String, _ at: Date, _ bg: Color, edge: Color?) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(fmtTime(at).replacingOccurrences(of: ":00", with: "")).font(.mono(8.5)).foregroundStyle(Theme.muted)
            Text(title).font(.system(size: 10.5, weight: .medium)).lineLimit(2).foregroundStyle(Theme.ink)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 3).padding(.leading, edge == nil ? 4 : 6).padding(.trailing, 3)
        .background(bg, in: RoundedRectangle(cornerRadius: 5))
        .overlay(alignment: .leading) { if let e = edge { UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 5).fill(e).frame(width: 2.5) } }
        .overlay(RoundedRectangle(cornerRadius: 5).stroke(edge.map { $0.opacity(0.35) } ?? Color.clear))
    }
}

/// A task dragged from the list over the day calendar: reports the finger as it moves, when it
/// leaves, and the dropped task's id.
struct CalendarDrop: DropDelegate {
    /// Which hold it carries (DragItem), and where it is.
    let moved: (Int?, CGPoint) -> Void
    let left: () -> Void
    /// What was dropped, and where (in the calendar's space).
    let dropped: (String?, CGPoint) -> Void
    func validateDrop(info: DropInfo) -> Bool { info.hasItemsConforming(to: [.plainText, .utf8PlainText, .text]) }
    func dropEntered(info: DropInfo) { moved(DragItem.hold(info), info.location) }
    func dropUpdated(info: DropInfo) -> DropProposal? { moved(DragItem.hold(info), info.location); return DropProposal(operation: .copy) }
    func dropExited(info: DropInfo) { left() }
    func performDrop(info: DropInfo) -> Bool {
        let loc = info.location
        guard let p = info.itemProviders(for: [.plainText, .utf8PlainText, .text]).first else { dropped(nil, loc); return false }
        _ = p.loadObject(ofClass: NSString.self) { obj, _ in
            let id = obj as? String
            Task { @MainActor in dropped(id, loc) }
        }
        return true
    }
}

/// The card as a drop target: the first move of a held task over it makes it a drag, and lowers
/// the card (SheetRoot lays this over the whole card while a task is held, as the list would
/// otherwise keep the drag to itself).
struct CardDropZone: ViewModifier {
    let store: Store
    func body(content: Content) -> some View {
        content.onDrop(of: [.plainText, .utf8PlainText, .text], delegate: CardDrop(over: { if store.carry($0) { store.dragOverCard() } }, cancel: { store.restorePeek() }))
    }
}

/// Laid behind a List: drags over the list go to the card around it. A List takes every drag over
/// it for itself and says nothing of it, so when iOS used a row's earlier hold again (Store.holds)
/// the card never heard that a drag had begun. (UIKit's: SwiftUI has no word for it. If a later iOS
/// builds its lists another way, this finds nothing and only that second drag suffers.)
/// It also says when a drag is over for the list too, for its row to be made anew (Store.rowTurns).
struct ListDropsPass: UIViewRepresentable {
    /// How many holds and drags are over (Store.rowsHeld).
    let held: Int
    /// A drag is under way (Store.draggingTask).
    let dragging: Bool
    /// Temporary: the way being tried (More, Look).
    let way: String
    let settled: () -> Void
    func makeUIView(context: Context) -> Finder { Finder() }
    func updateUIView(_ v: Finder, context: Context) {
        v.setNeedsLayout()
        v.settled = settled
        v.dragging = dragging
        v.way = way
        if let h = v.held, h != held { v.settle() }
        v.held = held
    }
    final class Finder: UIView {
        private weak var list: UICollectionView?
        var dragging = false
        var held: Int?
        var way = "A"
        var settled: () -> Void = {}
        private var settling: Task<Void, Never>?
        /// Half a second after a drag, once the list has finished it (a second at most, in case it's
        /// stuck) and no finger is on it (it would lose its press).
        func settle() {
            settling?.cancel()
            settling = Task { @MainActor [weak self] in
                try? await Task.sleep(for: .milliseconds(400))
                for i in 1...60 {
                    try? await Task.sleep(for: .milliseconds(100))
                    guard !Task.isCancelled, let self, !self.dragging else { return }
                    if let list = self.list, list.window != nil {
                        let touched = (list.gestureRecognizers ?? []).contains { $0.numberOfTouches > 0 }
                        if touched || (list.hasActiveDrag && i < 6) { continue }
                    }
                    if self.way == "B", let list = self.list {
                        list.contextMenuInteraction?.dismissMenu()
                        for g in list.gestureRecognizers ?? [] where g.isEnabled { g.isEnabled = false; g.isEnabled = true }
                    }
                    self.settled()
                    return
                }
            }
        }
        override init(frame: CGRect) { super.init(frame: frame); isUserInteractionEnabled = false }
        required init?(coder: NSCoder) { fatalError() }
        override func layoutSubviews() {
            super.layoutSubviews()
            DispatchQueue.main.async { [weak self] in self?.pass() }
        }
        private func pass() {
            guard window != nil else { return }
            if list?.window == nil { list = find() }
            guard way == "C", let list, list.dropDelegate != nil else { return }
            list.dropDelegate = nil
            for i in list.interactions where i is UIDropInteraction { list.removeInteraction(i) }
        }
        /// The list in the same place on screen as this.
        private func find() -> UICollectionView? {
            let here = convert(bounds, to: nil)
            var up = superview
            while let v = up {
                if let c = Self.lists(in: v).first(where: { $0.convert($0.bounds, to: nil).intersects(here) }) { return c }
                up = v.superview
            }
            return nil
        }
        private static func lists(in v: UIView) -> [UICollectionView] { v.subviews.flatMap { ($0 as? UICollectionView).map { [$0] } ?? lists(in: $0) } }
    }
}

/// The card, as a place to drop a dragged task: bringing it back here cancels the drag.
/// A drag starts over the card, so only coming back to it after reaching the calendar cancels;
/// letting go over it always does.
struct CardDrop: DropDelegate {
    let over: (Int?) -> Void
    let cancel: () -> Void
    func validateDrop(info: DropInfo) -> Bool { info.hasItemsConforming(to: [.plainText, .utf8PlainText, .text]) }
    func dropEntered(info: DropInfo) { over(DragItem.hold(info)) }
    // .move, not .cancel: a drag let go here must reach performDrop to be put away.
    func dropUpdated(info: DropInfo) -> DropProposal? { over(DragItem.hold(info)); return DropProposal(operation: .move) }
    func performDrop(info: DropInfo) -> Bool { cancel(); return false }
}

/// The strip above the Day view's hours (spec/RULES.md §10), as on the laptop: multi-day bars,
/// the day's tasks without a time (that day's list, the same as the Tasks card), what's due, and
/// how much is left to place against the focus time still free. The chevron folds it to that
/// last line (remembered). Tap a task to open it; hold and drag one onto a time to block it.
struct DayStrip: View {
    @Environment(Store.self) private var store
    let day: Date
    @AppStorage("stripFolded") private var folded = false
    /// More → Look → Task chips: how wide a chip above the calendar can get (0: no limit).
    @AppStorage("stripChipWidth") private var chipWidth = 200.0
    var body: some View {
        let d = startOfDay(day)
        let plan = store.dayPlan(d), spans = plan.spans, chips = plan.chips, due = plan.due
        if plan.isEmpty {
            EmptyView()
        } else {
            // A header that says what this is; then multi-day bars, one row of tasks without a
            // time (it scrolls sideways), and what's due, on one line.
            VStack(alignment: .leading, spacing: 7) {
                Button { withAnimation(.snappy) { folded.toggle() } } label: {
                    HStack(spacing: 6) {
                        Text(headLine(spans: spans.count, chips: chips.count, due: due.count)).font(.mono(10, .medium)).kerning(0.6).foregroundStyle(Theme.muted).lineLimit(1)
                        Spacer(minLength: 6)
                        Text(plan.line)
                            .font(.mono(10)).foregroundStyle(plan.over ? Theme.due : Theme.faint).lineLimit(1).fixedSize()
                        Image(systemName: folded ? "chevron.down" : "chevron.up").font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.faint)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).padding(.horizontal, 12)
                if !folded {
                    if !spans.isEmpty { VStack(spacing: 4) { ForEach(spans) { t in bar(t, d) } }.padding(.horizontal, 12) }
                    if !chips.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) { ForEach(chips) { t in chip(t, d) } }.padding(.horizontal, 12)
                        }
                        // The calendar's extra bottom margin (card halfway up) reaches every ScrollView
                        // inside it, this one too: none here, and just the row's height.
                        .contentMargins(.vertical, 0, for: .scrollContent)
                        .frame(height: 26)
                        // More off the right edge: it fades there.
                        .mask(LinearGradient(stops: [.init(color: .black, location: 0.93), .init(color: .black.opacity(0.25), location: 1)], startPoint: .leading, endPoint: .trailing))
                    }
                    if !due.isEmpty {
                        // One line, however many are due; it scrolls sideways past the edge.
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                Image(systemName: "flag.fill").font(.system(size: 9))
                                Text("Due").font(.mono(10.5, .medium))
                                ForEach(Array(due.enumerated()), id: \.element.id) { i, t in
                                    if i > 0 { Text("·").font(.mono(10.5)) }
                                    Text("\(t.due.map { fmtTime($0) } ?? "") \(t.title)").font(.mono(10.5, .medium)).lineLimit(1).fixedSize()
                                        .contentShape(Rectangle())
                                        .onTapGesture { store.openTask = t.id }
                                        .accessibilityAddTraits(.isButton)
                                        .contextMenu { StripMenuItems(store: store, task: t, day: d, kind: .due) } preview: { TaskPreview(store: store, task: t) }
                                }
                            }.foregroundStyle(Theme.due).padding(.horizontal, 12)
                        }
                        .contentMargins(.vertical, 0, for: .scrollContent)
                        .frame(height: 16)
                    }
                }
            }
            .padding(.vertical, 9)
            .background(Theme.rail)
            // A sideways swipe that starts on the strip scrolls its rows; it never changes the day.
            .background(PageSwipeGuard())
            .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 1) }
            // A drag from the strip starts here as one from the list starts over the card: its first
            // move lowers the card, and bringing it back here cancels it.
            .modifier(CardDropZone(store: store))
        }
    }

    /// The strip's label; folded, it also says what it's hiding.
    private func headLine(spans: Int, chips: Int, due: Int) -> String {
        var parts = [chips > 0 ? "NO TIME YET · \(chips)" : "ALL PLACED"]
        if folded { parts += [spans > 0 ? "\(spans) multi-day" : "", due > 0 ? "\(due) due" : ""].filter { !$0.isEmpty } }
        return parts.joined(separator: " · ")
    }

    /// A multi-day task's bar: tap to open it, hold for its menu, or hold and drag it onto a time
    /// for that day's share of it.
    private func bar(_ t: PTask, _ d: Date) -> some View {
        let c = store.color(of: t)
        let sd = t.spanDay(d)
        let last = t.doEnd.map { sameDay($0, d) } ?? false
        let done = store.isDone(t, on: d)
        return HStack(spacing: 6) {
            if done { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) }
            Text(t.title).font(.system(size: 12.5, weight: .medium)).lineLimit(1)
            if let sd { Text(last ? "last day · \(sd.n)/\(sd.of)" : "day \(sd.n) of \(sd.of)").font(.mono(10.5)).opacity(0.75) }
            Spacer(minLength: 0)
        }
            .foregroundStyle(c).padding(.horizontal, 8).frame(height: 22)
            .background(c.opacity(0.14), in: UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 4, bottomTrailingRadius: last ? 4 : 0, topTrailingRadius: last ? 4 : 0))
            .overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 2.5) }
            .padding(.trailing, last ? 0 : -12)
            .opacity(store.draggingTask && store.draggedTaskId == t.id ? 0.35 : 1)
            .contentShape(Rectangle())
            .onTapGesture { store.openTask = t.id }
            .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
            .modifier(TaskDrag(store: store, task: t))
            .contextMenu { StripMenuItems(store: store, task: t, day: d, kind: .span) } preview: { TaskPreview(store: store, task: t, day: d) }
    }

    /// A task without a time: a small block, its space colour down its left edge.
    private func chip(_ t: PTask, _ d: Date) -> some View {
        let parent = store.task(t.parentId)
        let shape = RoundedRectangle(cornerRadius: 5)
        return Text((parent == nil ? "" : "↳ ") + t.title).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.ink.opacity(0.9)).lineLimit(1).truncationMode(.tail)
            // More → Look → Task chips: long titles end in … at that width.
            .frame(maxWidth: chipWidth > 0 ? chipWidth : nil, alignment: .leading).fixedSize()
            .padding(.leading, 9).padding(.trailing, 8).frame(height: 26)
            .background(Theme.card, in: shape)
            .overlay(shape.stroke(Theme.line))
            .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 5).fill(store.color(of: parent ?? t)).frame(width: 2.5) }
            .opacity(store.draggingTask && store.draggedTaskId == t.id ? 0.35 : 1)
            .contentShape(shape)
            .onTapGesture { store.openTask = t.id }
            // Hold and drag onto a time to block it, exactly as from the list: the same menu on a
            // hold, and the strip is a drop zone like the card (below).
            .modifier(TaskDrag(store: store, task: t))
            .contextMenu { StripMenuItems(store: store, task: t, day: d, kind: .todo) } preview: { TaskPreview(store: store, task: t) }
    }
}

/// Keeps sideways swipes that start on this view from turning the page (the day): the strip's own
/// rows scroll sideways, and reaching their end shouldn't move to the next day. It adds a pan to
/// the paging scroll view that begins only for a sideways drag starting here, and the pager's own
/// pan waits for it to fail.
struct PageSwipeGuard: UIViewRepresentable {
    func makeUIView(context: Context) -> GuardView { GuardView() }
    func updateUIView(_ v: GuardView, context: Context) {}

    final class GuardView: UIView, UIGestureRecognizerDelegate {
        private weak var pager: UIScrollView?
        private lazy var pan: UIPanGestureRecognizer = {
            let p = UIPanGestureRecognizer(target: self, action: #selector(moved))
            p.cancelsTouchesInView = false; p.delaysTouchesBegan = false; p.delaysTouchesEnded = false; p.delegate = self
            return p
        }()
        override init(frame: CGRect) { super.init(frame: frame); isUserInteractionEnabled = false; backgroundColor = .clear }
        required init?(coder: NSCoder) { fatalError() }
        @objc private func moved() {}

        override func didMoveToWindow() {
            super.didMoveToWindow()
            pan.view?.removeGestureRecognizer(pan); pager = nil
            guard window != nil else { return }
            var v = superview
            while let s = v { if let sc = s as? UIScrollView, sc.isPagingEnabled { pager = sc }; v = s.superview }
            guard let pager else { return }
            pager.addGestureRecognizer(pan)
            pager.panGestureRecognizer.require(toFail: pan)
        }
        override func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard g === pan, window != nil else { return true }
            let v = pan.velocity(in: self)
            return bounds.contains(pan.location(in: self)) && abs(v.x) > abs(v.y)
        }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
            other !== pager?.panGestureRecognizer
        }
    }
}

/// A long press that then follows the finger (UIKit's), for holding an empty spot on the calendar
/// and dragging out a range. It begins only once the finger has been held still, so a swipe that
/// starts at once still scrolls the hours or turns the day. `began` returns false to let it go.
struct HoldToAdd: UIGestureRecognizerRepresentable {
    var began: (CGPoint) -> Bool
    var moved: (CGPoint) -> Void
    var ended: (Bool) -> Void

    func makeUIGestureRecognizer(context: Context) -> UILongPressGestureRecognizer {
        let g = UILongPressGestureRecognizer()
        g.minimumPressDuration = 0.35
        g.allowableMovement = 10
        g.cancelsTouchesInView = false
        return g
    }

    func handleUIGestureRecognizerAction(_ g: UILongPressGestureRecognizer, context: Context) {
        let p = context.converter.localLocation
        switch g.state {
        case .began:
            // Not wanted here (over a block, say): cancel it, so nothing else is held up.
            if !began(p) { g.isEnabled = false; g.isEnabled = true }
        case .changed: moved(p)
        case .ended: ended(true)
        case .cancelled, .failed: ended(false)
        default: break
        }
    }
}
