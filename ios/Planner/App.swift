// The app: the calendar is always underneath, and everything else lives in one iOS sheet over it
// (search, the lists, the timer, More). Task pages, questions and toasts are shown from the sheet.
import SwiftUI

@main
struct PlannerApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var store = Store.shared
    @State private var sync = SyncService.shared
    init() { Theme.registerFonts() }
    var body: some Scene {
        WindowGroup {
            RootView().environment(store).environment(sync).tint(Theme.accent)
                // Toasts float over everything, sheets included, in a window of their own.
                .onAppear { ToastWindow.install(store) }
        }
    }
}

/// Lets a task id drive `.sheet(item:)`.
struct TaskRef: Identifiable { let id: String }

struct RootView: View {
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    @Environment(\.scenePhase) private var phase
    /// The app has been off screen (not just under Control Center) since it was last used.
    @State private var wasAway = false
    /// Ends a pomodoro phase that has run out (the same way on every device).
    private let tick = Timer.publish(every: 5, on: .main, in: .common).autoconnect()

    var body: some View {
        @Bindable var store = store
        TodayView()
            // iOS's own month pickers start the week where Settings says too.
            .environment(\.calendar, store.weekCalendar)
            // The card steps aside while a draft is added on the calendar: the composer sits on the
            // keyboard instead (CalDraft.swift), and the calendar stays live and undimmed.
            .sheet(isPresented: Binding(get: { store.calDraft == nil }, set: { _ in })) {
                SheetRoot()
                    .environment(store)
                    .environment(sync)
                    .tint(Theme.accent)
                    // While a held task has the card down, only the low height is allowed, so the finger
                    // moving off the menu into a drag can't pull the card back up.
                    .presentationDetents(store.peeking ? [.height(140)] : [.height(140), .medium, .large], selection: $store.detent)
                    // Down for a drag, the calendar must still take it: 140 is then the only height, and a
                    // height not on the list would dim (and lock) the calendar.
                    .presentationBackgroundInteraction(.enabled(upThrough: store.peeking ? .height(140) : .medium))
                    .presentationDragIndicator(.visible)
                    .interactiveDismissDisabled()
            }
            // Sync: sign-in state, edits written back as records, a sync on coming back.
            .onAppear { store.records.onWipe = { NoteFiles.shared.wipe() }; sync.start(store.records) }
            // Files attached to notes go to the cloud after each sync (NoteFiles.swift).
            .onChange(of: sync.lastSynced) { Task { await NoteFiles.shared.sendWaiting(store) } }
            .onChange(of: store.tasks) { store.topUpUsual(); store.reconcile(); Notifier.reschedule(store) }
            .onChange(of: store.blocks) { store.reconcile(); Notifier.reschedule(store) }
            .onChange(of: store.events) { Notifier.reschedule(store) }
            .onChange(of: store.focus) { Notifier.reschedule(store) }
            .onChange(of: store.focus) { store.reconcile() }
            .onChange(of: store.dateHours) { store.reconcile(); Notifier.reschedule(store) }
            .onChange(of: store.pomodoroLength) { store.reconcile() }
            .onChange(of: [store.pomodoroShort, store.pomodoroLong, store.pomodoroEvery]) { store.reconcile() }
            .onChange(of: store.pomodoroSound) { store.reconcile() }
            .onChange(of: store.timerCourse) { AppActions.syncActivity(store) }
            .onChange(of: store.timerSpace) { AppActions.syncActivity(store) }
            .onChange(of: store.timerMode) { AppActions.syncActivity(store) }
            .onReceive(tick) { _ in store.advanceTimer(); Asker.checkBlocks(store) }
            // Widgets and the Live Activity follow the app's lists and timer.
            .onAppear { AppActions.applyWidgetTicks(store); AppActions.writeGlance(store.glance) }
            .onChange(of: phase) { _, p in
                if p == .background { wasAway = true }
                if p == .active && wasAway { wasAway = false; store.toNewDay() }
                if p == .active { AppActions.applyWidgetTicks(store); store.loadTimer(); Task { await sync.sync(); store.normalizeDays(); store.topUpUsual(); Notifier.reschedule(store); PushDevice.shared.update() } }
                else { store.reconcile(); AppActions.writeGlance(store.glance) }
            }
            .onChange(of: store.glance) { _, g in AppActions.writeGlance(g) }
            .onChange(of: store.timerPhase) { AppActions.syncActivity(store); Notifier.reschedule(store); Asker.checkBlocks(store) }
            .onChange(of: store.timerEnds) { Notifier.reschedule(store) }
            .onChange(of: sync.userId) { PushDevice.shared.update() }
            // Pulling the sheet all the way down closes the Timer or More: the small sheet is Today's.
            .onChange(of: store.detent) { _, d in if d == .height(140) && store.tab != 0 { if store.tab == 1 { store.timerPulledDown() } else { store.tab = 0 } } }
            // Pulled back up by hand while it was down for a drag: it stays where it was put.
            .onChange(of: store.detent) { _, d in if d != .height(140) { store.peekOverridden() } }
            .onChange(of: store.timerEnds) { AppActions.syncActivity(store) }
            .onChange(of: store.timerTask) { AppActions.syncActivity(store); Notifier.reschedule(store) }
            .onChange(of: store.timerMode) { AppActions.syncActivity(store) }
            // Taps on a widget: planner://today, planner://timer.
            .onOpenURL { url in
                switch url.host {
                case "timer": store.openTimer(fromButton: false)
                case "task": store.tab = 0; store.openTask = url.lastPathComponent
                default: store.tab = 0
                }
            }
            #if DEBUG
            .task { try? await Task.sleep(for: .milliseconds(700)); applyShotArguments(store) }
            #endif
    }
}

#if DEBUG
/// For screenshots in the simulator, which can't be tapped from a script. Launch arguments become
/// defaults, e.g. `simctl launch <device> io.circlepulse.planner -shotDetent large -shotTask t1`.
/// shotLeftYesterday YES (then leave the app and come back: it's on today), shotWeek YES, shotZoom <hour height>, shotTimer <task id>, shotTimerClass <class id>, shotTimerFree YES, shotDetent small|medium|large, shotTab 0|1|2, shotTask <task id>.
@MainActor private func applyShotArguments(_ store: Store) {
    let d = UserDefaults.standard
    if let f = d.string(forKey: "checkFixtures") { checkQuickAddFixtures(f) }
    if let f = d.string(forKey: "checkReminders") { checkReminderFixtures(f) }
    if let f = d.string(forKey: "checkDays") { checkDayFixtures(f) }
    if let f = d.string(forKey: "checkSettle") { checkSettleFixtures(f) }
    if let f = d.string(forKey: "checkDraftTimes") { checkDraftTimeFixtures(f) }
    if let f = d.string(forKey: "renderMocks") { renderMocks(to: f) }
    if d.bool(forKey: "shotEvent") { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { store.openEvent = store.events(on: Date()).first } }
    if d.bool(forKey: "shotNewEvent") { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { store.showNewEvent = true } }
    if d.bool(forKey: "checkDayActions") { checkDayActions(store) }
    if d.bool(forKey: "checkMenuActions") { checkMenuActions(store) }
    if d.bool(forKey: "checkEventEdits") { checkEventEdits(store) }
    if d.bool(forKey: "checkGaps") { checkGaps(store) }
    if d.bool(forKey: "shotGaps") { gapsSample(store) }
    if let f = d.string(forKey: "checkShares") { checkShareFixtures(f) }
    if d.bool(forKey: "checkCalendar") { checkCalendarRules(store) }
    // -shotBlockMinutes <n>, -shotWeekStart <0|1>: those two settings, as synced from the laptop.
    if d.integer(forKey: "shotBlockMinutes") > 0 { store.defaultBlockMinutes = d.integer(forKey: "shotBlockMinutes") }
    if d.object(forKey: "shotWeekStart") != nil { store.weekStart = d.integer(forKey: "shotWeekStart") }
    if let f = d.string(forKey: "checkBlockTime") { checkBlockTimeFixtures(f) }
    if d.bool(forKey: "checkUndo") { checkUndo() }
    if d.bool(forKey: "checkTimerReminders") { checkTimerReminders(store) }
    if d.bool(forKey: "checkLateTimer") { checkLateTimer(store) }
    if let t = d.string(forKey: "shotBlockReminder") { shotBlockReminder(store, t, timer: d.bool(forKey: "shotBlockTimer")) }
    // -shotTracked YES: a block that ended a minute ago with nearly all of it tracked, which the app
    // asks about. (Its own id each time: a block is asked about once.)
    if d.bool(forKey: "shotTracked") {
        let end = Date().addingTimeInterval(-60), start = end.addingTimeInterval(-1800)
        store.blocks.removeAll { $0.taskId == "t4" }
        store.blocks.append(Block(id: UUID().uuidString, taskId: "t4", start: start, end: end))
        store.entries.append(Entry(id: "tracked", taskId: "t4", start: start.addingTimeInterval(120), end: end))
    }
    // The calendar's hold menus: a bigger multi-day task with no time yet, and events that repeat and don't.
    if d.bool(forKey: "shotMenus") {
        let day = startOfDay(Date())
        store.update("t1") { $0.estimate = 600 }; store.blocks.removeAll { $0.taskId == "t1" }
        store.events += [
            CalEvent(id: "e4", title: "Halaqah", start: at(day, 1200), end: at(day, 1260), isClass: false, spaceId: "iok", routine: true, rrule: "FREQ=DAILY"),
            CalEvent(id: "e5", title: "Dentist", start: at(day, 690), end: at(day, 735), isClass: false, spaceId: "me"),
        ]
        if let i = store.events.firstIndex(where: { $0.id == "e1" }) { store.events[i].rrule = "FREQ=DAILY" }
    }
    // Focus hours with a space and a note: one with its corner free, one under an event, and plain ones.
    if d.bool(forKey: "shotFocusNotes") {
        let day = startOfDay(Date())
        store.focus = Dictionary(uniqueKeysWithValues: (1...7).map { ($0, [
            FocusRange(start: 480, end: 690, spaceId: "uci", note: "Review reading"),
            FocusRange(start: 780, end: 930, spaceId: "iok", note: "Memorize"), FocusRange(start: 960, end: 1050)]) })
        store.events.append(CalEvent(id: "fn", title: "Office hours", start: at(day, 770), end: at(day, 830), isClass: false, spaceId: "me", rrule: "FREQ=DAILY"))
    }
    // Widget shots: a long title, and only one block left today so Up next fills from Today.
    if d.bool(forKey: "shotLongTitle") { store.update("t4") { $0.title = "Read chapter 3 of the Writing reader" } }
    if d.bool(forKey: "shotFewBlocks") { store.blocks.removeAll { ["b1", "b3", "b5"].contains($0.id) } }
    if d.bool(forKey: "shotToast") { DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { store.rollUp("Finished Final Paper", "All 3 parts ticked") {} } }
    // -shotToastFor <seconds>: a message with Undo that stays that long (-shotToastTwo YES: with two
    // buttons), to swipe. Its buttons say which was pressed.
    if d.double(forKey: "shotToastFor") > 0 {
        let two = d.bool(forKey: "shotToastTwo")
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            store.show(Toast(text: "Blocked Final Paper", sub: "Tomorrow 2 PM, its share of what's left", action: "Undo", seconds: d.double(forKey: "shotToastFor"), bar: true, more: two ? "Block those too" : nil), run: { store.say("Pressed Undo") }, more: two ? { store.say("Pressed the other") } : nil)
        }
    }
    if d.bool(forKey: "shotWeek") { store.weekView = true }
    if d.bool(forKey: "shotMonth") { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { store.openMonth() } }
    if d.integer(forKey: "shotDayOffset") != 0 { store.day = addDays(startOfDay(Date()), d.integer(forKey: "shotDayOffset")) }
    // Back in time: its own argument, since a value can't start with "-".
    if d.integer(forKey: "shotDaysBack") > 0 { store.day = addDays(startOfDay(Date()), -d.integer(forKey: "shotDaysBack")) }
    if d.bool(forKey: "shotLeftYesterday") { store.pretendLeftYesterday() }
    if d.double(forKey: "shotZoom") > 0 { store.hourHeight = d.double(forKey: "shotZoom") }
    if let t = d.string(forKey: "shotTimer") { store.start(t) }
    if let c = d.string(forKey: "shotTimerClass") { store.start(courseId: c) }
    if d.bool(forKey: "shotTimerFree") { store.start(mode: "stopwatch") }
    // -shotTimerAgo <seconds>: the timer started that long ago (to see the Dynamic Island past 10 minutes).
    if d.double(forKey: "shotTimerAgo") > 0, store.timerPhase != .idle {
        let ago = d.double(forKey: "shotTimerAgo")
        store.timerStarted = Date().addingTimeInterval(-ago)
        if store.timerMode != "stopwatch" { store.timerEnds = store.timerStarted.addingTimeInterval(store.pomodoroLength) }
        AppActions.syncActivity(store)
    }
    if d.object(forKey: "shotTab") != nil { let t = d.integer(forKey: "shotTab"); if t == 2 { store.showMore = true } else { store.tab = t } }
    switch d.string(forKey: "shotDetent") {
    case "small": store.detent = .height(140)
    case "medium": store.detent = .medium
    case "large": store.detent = .large
    default: break
    }
    if let t = d.string(forKey: "shotTask") { store.openTask = t }
    if d.bool(forKey: "renderNotifyMock") { renderNotifyMock() }
    if d.bool(forKey: "renderEmptyWidgets") { renderEmptyWidgets() }
    // The Timer's heights: -shotTimerButton YES presses the timer button (or -shotStartLater <task>
    // starts a pomodoro on a task), -shotTimerClose YES then presses its close button, and
    // -shotTimerResize large resizes it in between.
    if d.bool(forKey: "shotTimerButton") || d.string(forKey: "shotStartLater") != nil {
        Task {
            try? await Task.sleep(for: .seconds(5))
            if let t = d.string(forKey: "shotStartLater") { store.start(t) } else { store.openTimer(fromButton: true) }
            if let r = d.string(forKey: "shotTimerResize") { try? await Task.sleep(for: .seconds(1.5)); store.detent = r == "large" ? .large : .medium }
            if d.bool(forKey: "shotTimerClose") { try? await Task.sleep(for: .seconds(1.5)); store.closeTimer() }
        }
    }
}
#endif

/// What the sheet holds: Today's search and lists, or the Timer, or More.
struct SheetRoot: View {
    @Environment(Store.self) private var store
    @AppStorage("dragTry") private var dragTry = "A"
    @Environment(SyncService.self) private var sync

    /// Signed out and not chosen to stay on this phone: ask to sign in first.
    private var needsSignIn: Bool { sync.configured && sync.ready && sync.userId == nil && !sync.localOnly && !store.sampleMode }

    var body: some View {
        Group {
            switch store.tab {
            case 1: TimerView()
            default: TodayPanel()
            }
        }
        .fullScreenCover(isPresented: .constant(needsSignIn)) { SignInView().environment(sync) }
        .background(Theme.sheetShade.ignoresSafeArea())
        // A task dragged back over the card: that cancels the drag, and the card comes back up.
        .modifier(CardDropZone(store: store))
        // While a task is held, the whole card listens for its drag (the list would keep it to
        // itself). A tap puts away a hold that somehow lingers.
        .overlay {
            if store.draggedTaskId != nil, dragTry != "C" {
                Color.clear.contentShape(Rectangle()).onTapGesture { store.restorePeek() }.modifier(CardDropZone(store: store))
            }
        }
        // More opens over everything, the way a task does.
        .sheet(isPresented: Binding(get: { store.showMore }, set: { store.showMore = $0 })) {
            MoreView().environment(store).environment(sync).tint(Theme.accent).presentationDragIndicator(.visible)
        }
        .sheet(item: Binding(get: { store.openTask.map(TaskRef.init) }, set: { store.openTask = $0?.id })) { ref in
            TaskPage(id: ref.id).environment(store).tint(Theme.accent).presentationDragIndicator(.visible)
        }
        .sheet(item: Binding(get: { store.openEvent }, set: { store.openEvent = $0 })) { e in EventDetail(occ: e).environment(store).presentationDetents([.medium, .large]) }
        .sheet(isPresented: Binding(get: { store.showNewEvent }, set: { store.showNewEvent = $0 })) { NewEventForm(startAt: store.newEventAt).environment(store) }
        // What the calendar's hold menus open (CalMenus.swift).
        .modifier(CalMenuSheets(store: store))
        #if DEBUG
        // Presented from the sheet: the screen under it already has the sheet up.
        .fullScreenCover(isPresented: .constant(UserDefaults.standard.bool(forKey: "shotWidgets"))) { WidgetGallery().environment(store) }
        .fullScreenCover(isPresented: .constant(UserDefaults.standard.bool(forKey: "shotNotify"))) { NavigationStack { NotificationsView() }.environment(store) }
        #endif
        // A repeating event dropped somewhere new: just this one, or all of them? (Always asked.)
        .alert("\(store.pendingEventMove?.resized == true ? "Change" : "Move") \(store.events.first { $0.id == store.pendingEventMove?.id }?.title ?? "it")?", isPresented: Binding(get: { store.pendingEventMove != nil }, set: { if !$0 { store.pendingEventMove = nil } })) {
            Button("Just this one") { store.movePendingEvent(all: false) }
            Button("All of them") { store.movePendingEvent(all: true) }
            Button("Cancel", role: .cancel) { store.pendingEventMove = nil }
        } message: { Text("It repeats.") }
        // Where the card's top edge is, for toasts above it (More → Look).
        .background(GeometryReader { g in Color.clear.onChange(of: g.frame(in: .global).minY, initial: true) { _, y in store.cardTop = y } })
    }
}


/// A task's checkbox: done, or done for today on a multi-day task.
struct CheckButton: View {
    @Environment(Store.self) private var store
    let task: PTask
    /// The day it's ticked for (a task on several days is done per day): today, or the day a
    /// Coming up row is next on.
    var day = Date()
    var body: some View {
        let checked = store.isDone(task, on: day)
        Button { withAnimation(.snappy) { store.toggle(task.id, on: day) } } label: { CheckBox(checked: checked) }
            .buttonStyle(.plain)
            .sensoryFeedback(.success, trigger: checked)
            .accessibilityLabel(checked ? "Done: \(task.title)" : "Mark done: \(task.title)")
    }
}

/// One task in a list, like the laptop's card: checkbox, title, then the space dot and details in
/// small type. Tap opens it; swipe for Done, Tomorrow or Delete.
struct TaskRow: View {
    @Environment(Store.self) private var store
    let task: PTask
    /// Listed in Coming up or Repeating: the day it's next on. The row is that day's.
    var on: Date? = nil
    /// The day of the list it's in (the calendar's day); today when not given.
    var listDay: Date? = nil
    /// Rolled into today: the day it came from.
    var rolledFrom: Date? = nil
    /// In the Inbox, due soon: a red edge.
    var dueSoon = false
    var body: some View {
        let day = on ?? listDay ?? Date()
        let done = store.isDone(task, on: day)
        // Any subtask shows its parent above it and a bar in the parent's colour, as a part does.
        let parent = store.task(task.parentId)
        // Its parts on the day you're looking at (as the list under it shows them), else its own day's.
        let lookDay = listDay.map(startOfDay) ?? day
        let here = task.isPart ? [] : store.parts(of: task, on: lookDay)
        let pDay = here.isEmpty ? day : lookDay
        let dayParts = task.isPart ? [] : here.isEmpty ? store.parts(of: task, on: day) : here
        // Any task with subtasks opens them: the day's parts, else all its subtasks.
        let parts = task.isPart || !dayParts.isEmpty ? dayParts : store.subtasks(task.id)
        let partsLeft = parts.filter { !store.isDone($0, on: pDay) }
        let blocked = partsLeft.filter { k in store.partBlock(k, parent: task, day: pDay) != nil }.count
        HStack(alignment: .top, spacing: 12) {
            CheckButton(task: task, day: day).padding(.top, 1)
            VStack(alignment: .leading, spacing: 3) {
                // A part shown in Scheduled names its parent.
                if let p = parent {
                    Text("↳ \(p.title)").font(.system(size: 12)).foregroundStyle(store.color(of: p)).lineLimit(1)
                }
                Text(task.title).font(.system(size: 16)).strikethrough(done).foregroundStyle(done ? Theme.faint : Theme.ink)
                let meta = [store.meta(task, today: listDay ?? Date(), on: on), blocked == 0 ? "" : blocked == partsLeft.count ? "all scheduled" : "\(blocked) scheduled"].filter { !$0.isEmpty }.joined(separator: " · ")
                if !meta.isEmpty || rolledFrom != nil {
                    HStack(spacing: 6) {
                        Dot(color: store.color(of: task), size: 7)
                        RolledText(meta: meta, from: rolledFrom).font(.system(size: 12.5)).lineLimit(2)
                    }
                }
            }
            Spacer(minLength: 0)
            if store.timerTask == task.id && store.timerPhase != .idle { RunTag(color: store.color(of: task)) }
            // A parent's parts today: how many are done; tap to show them under it.
            if !parts.isEmpty {
                let open = store.openParts.contains(task.id)
                Button { withAnimation(.snappy) { if open { store.openParts.remove(task.id) } else { store.openParts.insert(task.id) } } } label: {
                    HStack(spacing: 3) {
                        Image(systemName: open ? "chevron.down" : "chevron.right").font(.system(size: 10, weight: .bold))
                        Text("\(parts.count - partsLeft.count)/\(parts.count)").font(.mono(12, .medium))
                    }
                    .foregroundStyle(open ? Theme.accentInk : Theme.muted)
                    .padding(.horizontal, 8).padding(.vertical, 4)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(open ? Theme.accent.opacity(0.5) : Theme.lineStrong))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(open ? "Hide its parts" : "Show its parts")
            }
        }
        .padding(.vertical, 4)
        .padding(.leading, parent != nil ? 8 : 0)
        .overlay(alignment: .leading) {
            if let p = parent { RoundedRectangle(cornerRadius: 1.5).fill(store.color(of: p)).frame(width: 3) }
            else if dueSoon { RoundedRectangle(cornerRadius: 1.5).fill(Theme.due).frame(width: 3) }
        }
        .contentShape(Rectangle())
        .onTapGesture { store.openTask = task.id }
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            Button { store.toggle(task.id, on: day) } label: { Label(task.isCyclic(parent: parent) ? "Done for the day" : "Done", systemImage: "checkmark") }.tint(Theme.badge)
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            Button(role: .destructive) { store.delete(task.id) } label: { Label("Delete", systemImage: "trash") }
            if !task.isPart { Button { store.tomorrow(task.id) } label: { Label("Tomorrow", systemImage: "arrow.right") }.tint(Theme.blue) }
        }
        // Hold a task for its actions; hold and drag it to the calendar to block time (the card
        // lowers out of the way once it moves; a ghost shows where it lands).
        .modifier(TaskDrag(store: store, task: task))
        .contextMenu { TaskMenuItems(store: store, task: task) } preview: { TaskPreview(store: store, task: task) }
    }
}

/// A part under its open parent: its box, title, and its time today (green), own days or length.
struct PartRow: View {
    @Environment(Store.self) private var store
    let part: PTask
    let parent: PTask
    var day = Date()
    var body: some View {
        let next = store.partBlock(part, parent: parent, day: day)
        HStack(spacing: 10) {
            CheckButton(task: part, day: day)
            Text(part.title).font(.system(size: 15)).strikethrough(store.isDone(part, on: day)).foregroundStyle(store.isDone(part, on: day) ? Theme.faint : Theme.ink).lineLimit(1)
            Spacer(minLength: 4)
            // A subtask with a due date (it follows its parent's days): the due date, as a marker.
            if let d = part.due, !store.isDone(part, on: day) {
                Text("Due \(sameDay(d, Date()) ? "today" : fmtWeekday(d))").font(.mono(11, .medium)).foregroundStyle(Theme.due).lineLimit(1)
            }
            if store.isDone(part, on: day) {
                EmptyView()
            } else if let b = next {
                Text((sameDay(b.start, day) ? "" : fmtWeekday(b.start) + " ") + fmtTime(b.start)).font(.mono(11, .medium)).foregroundStyle(Theme.accentInk)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .overlay(RoundedRectangle(cornerRadius: 5).stroke(Theme.accent.opacity(0.5)))
            } else if let days = part.partDaysLabel(parent: parent) {
                Text(days).font(.mono(11, .medium)).foregroundStyle(Theme.faint)
            } else if let e = part.estimate {
                Text("~\(fmtMinutes(e))").font(.mono(11, .medium)).foregroundStyle(Theme.faint)
            }
        }
        .padding(.vertical, 2).padding(.leading, 30)
        .overlay(alignment: .leading) { Rectangle().fill(store.color(of: parent).opacity(0.45)).frame(width: 2).padding(.leading, 9) }
        .contentShape(Rectangle())
        .onTapGesture { store.openTask = part.id }
        .modifier(TaskDrag(store: store, task: part))
        .contextMenu { TaskMenuItems(store: store, task: part) } preview: { TaskPreview(store: store, task: part) }
    }
}

/// A task's long-press menu: the same actions as the laptop's task card. The store is passed in:
/// iOS builds context menus and their previews outside the view tree, where the environment's
/// Store isn't there (reading it from the environment crashes).
struct TaskMenuItems: View {
    let store: Store
    let task: PTask
    var body: some View {
        let t = task
        let today = startOfDay(Date())
        let dayDone = !t.done && (t.isCyclic(parent: store.task(t.parentId)) || t.hasDayMarks) && store.isDone(t, on: today)
        if !t.done { TaskTimerItems(store: store, task: t) }
        Button { store.toggle(t.id, forDay: dayDone) } label: {
            Label(t.done ? "Reopen" : dayDone ? "Not done today" : t.isCyclic(parent: store.task(t.parentId)) ? "Done for today" : "Done",
                  systemImage: t.done || dayDone ? "arrow.uturn.backward" : "checkmark")
        }
        if !t.done && t.hasDayMarks && !dayDone { Button { store.toggle(t.id, forDay: true) } label: { Label("Done for today", systemImage: "checkmark.circle") } }
        if !t.done && !t.isPart && t.isRepeating { Button { store.finish(t.id) } label: { Label("Finish task", systemImage: "checkmark.seal") } }
        // A part follows its parent's days: no day of its own to move.
        if !t.done && !t.isPart {
            Divider()
            // A repeating task moves its next day (the series stays put); others move their do day.
            let next = t.isRepeating ? Occur.nextOpenDay(t, from: today, today: today) : t.doDate
            if !t.isMultiDay, next.map({ !sameDay($0, today) }) ?? true {
                Button { store.moveTo(t.id, today) } label: { Label("Do today", systemImage: "calendar") }
            }
            Button { store.tomorrow(t.id) } label: { Label("Move to tomorrow", systemImage: "arrow.right") }
            Button { store.dayPick = DayPick(id: t.id) } label: { Label("Pick a day…", systemImage: "calendar.badge.clock") }
            if t.isRepeating {
                Button {
                    store.skip(t.id)
                } label: { Label("Skip this one", systemImage: "forward.end") }
            } else if t.doDate != nil {
                Button { store.removeDay(t.id) } label: { Label("Remove its day", systemImage: "tray") }
            }
        }
        Divider()
        Button { store.openTask = t.id } label: { Label("Open task", systemImage: "arrow.up.right") }
        Button(role: .destructive) { store.delete(t.id) } label: { Label("Delete task", systemImage: "trash") }
    }
}

/// A task in a list, held and dragged to the calendar to block time (open tasks only: a done one
/// just has its menu). The hold notes it; moving it starts the drag (Store.beginDrag).
struct TaskDrag: ViewModifier {
    let store: Store
    let task: PTask
    func body(content: Content) -> some View {
        if task.done { content } else {
            content.onDrag {
                let hold = store.beginDrag(task.id)
                return DragItem("task:\(task.id)", hold: hold) { store.dragEnded(hold) }
            } preview: { DragChip(store: store, task: task) }
        }
    }
}

/// What follows your finger while you drag a task to the calendar.
struct DragChip: View {
    let store: Store
    let task: PTask
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(store.color(of: task)).frame(width: 8, height: 8)
            Text(task.title).font(.system(size: 15, weight: .medium)).lineLimit(1)
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(Theme.raised, in: Capsule())
    }
}

struct TaskPreview: View {
    let store: Store
    let task: PTask
    /// The day of the multi-day bar held ("Day 2 of 5"), when it isn't today's.
    var day: Date? = nil
    var body: some View {
        let tr = store.tracked(task.id)
        let kids = store.subtasks(task.id)
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 7) { Dot(color: store.color(of: task)); Text(task.title).font(.headline).foregroundStyle(Theme.ink) }
            let meta = store.meta(task, on: day.flatMap { sameDay($0, Date()) ? nil : $0 })
            if !meta.isEmpty { Text(meta).font(.subheadline).foregroundStyle(Theme.muted) }
            let left = store.spanLeft(task) ?? 0
            Text([tr.minutes > 0 ? "Tracked \(fmtMinutes(tr.minutes))" : "Nothing tracked yet", left > 0 ? "\(fmtMinutes(left)) left to place" : "",
                  kids.isEmpty ? "" : "\(kids.filter { store.isDone($0) }.count)/\(kids.count) subtasks"].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.caption).foregroundStyle(Theme.muted)
            if let d = task.due { Text("Due \(fmtDay(d)) · \(fmtTime(d))").font(.mono(12)).foregroundStyle(Theme.due) }
        }
        .padding(16).frame(width: 300, alignment: .leading).background(Theme.card)
        // The menu closed: if the task wasn't dragged out of it, the hold is over.
        .onDisappear { store.menuClosed() }
    }
}

/// More → Look: the laptop's dotted calendar, to try out.
struct LookSettings: View {
    @AppStorage("lookDots") private var dots = false
    @AppStorage("toastPlace") private var toastPlace = "top"
    @AppStorage("stripChipWidth") private var chipWidth = 200.0
    @AppStorage("dragTry") private var dragTry = "A"
    @Environment(Store.self) private var store
    var body: some View {
        Form {
            Section(footer: Text("Changes the look only, and only on this phone.")) {
                Toggle("Dotted calendar", isOn: $dots)
            }
            Section(footer: Text("How wide a task chip above the calendar can get before its title ends in …")) {
                Picker("Task chips", selection: $chipWidth) {
                    Text("Narrow").tag(140.0)
                    Text("Medium").tag(200.0)
                    Text("Wide").tag(260.0)
                    Text("No limit").tag(0.0)
                }
            }
            Section(footer: Text("Where messages and the Undo box show: at the top of the screen as a dark box, or just above the card as a glass pill.")) {
                Picker("Messages", selection: $toastPlace) {
                    Text("Top of screen").tag("top")
                    Text("Above the card").tag("card")
                }
                Button("Show an example") { store.rollUp("Finished Final Paper", "All 3 parts ticked") {} }
            }
            // Temporary: four ways to end a drag, to find the one whose menu opens on the next hold.
            Section(footer: Text("A test, here for now: pick one, drag a task to the calendar, then hold that task. Its menu should open.")) {
                Picker("After a drag", selection: $dragTry) { ForEach(["A", "B", "C", "D"], id: \.self) { Text($0).tag($0) } }.pickerStyle(.segmented)
            }
        }
        .navigationTitle("Look")
    }
}

/// A window over the app's own (sheets included) that only takes touches on the toast itself.
final class ToastPassWindow: UIWindow {
    override func hitTest(_ p: CGPoint, with e: UIEvent?) -> UIView? {
        ToastWindow.hot.contains(p) ? super.hitTest(p, with: e) : nil
    }
}

@MainActor enum ToastWindow {
    static var window: UIWindow?
    /// Where the toast is on screen: the only place this window takes a touch.
    static var hot = CGRect.zero
    static func install(_ store: Store) {
        guard window == nil, let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
        let w = ToastPassWindow(windowScene: scene)
        let host = UIHostingController(rootView: ToastLayer().environment(store))
        host.view.backgroundColor = .clear
        w.rootViewController = host
        w.windowLevel = .alert + 1
        w.isHidden = false
        window = w
    }
}

/// The toast, where More → Look puts it: at the top of the screen (a dark box), or just above the
/// card's top edge (a glass pill).
struct ToastLayer: View {
    @Environment(Store.self) private var store
    @AppStorage("toastPlace") private var place = "top"
    var body: some View {
        GeometryReader { g in
            // The status bar and Dynamic Island (this layer ignores the safe area to reach the card).
            let top = ToastWindow.window?.safeAreaInsets.top ?? 59
            VStack(spacing: 0) {
                if place == "card" { Spacer(minLength: 0) }
                if let t = store.toast {
                    Group {
                        if place == "card" { ToastPill(toast: t, run: { store.runToast() }, more: { store.runToastMore() }) } else { ToastView(toast: t, run: { store.runToast() }, more: { store.runToastMore() }) }
                    }
                    .background(GeometryReader { b in Color.clear.onChange(of: b.frame(in: .global), initial: true) { _, f in if store.toast?.id == t.id { ToastWindow.hot = f } } })
                    // One that's still fading out as the next arrives mustn't take the next one's
                    // touches away: its buttons wouldn't answer, and what's under them would.
                    .onDisappear { if store.toast == nil { ToastWindow.hot = .zero } }
                    .modifier(ToastSwipe(id: t.id, edge: place == "card" ? 1 : -1, screen: g.size))
                    .transition(.move(edge: place == "card" ? .bottom : .top).combined(with: .opacity))
                }
                if place == "top" { Spacer(minLength: 0) }
            }
            .padding(.top, place == "top" ? top + 4 : 0)
            // Above the card: its bottom 10pt over the card's edge (never under the status bar).
            .frame(height: place == "card" ? max(store.cardTop - 10, top + 56) : g.size.height, alignment: .top)
            .frame(maxWidth: .infinity)
            .animation(.snappy, value: store.toast)
        }
        .ignoresSafeArea()
    }
}

/// The toast as a glass pill: one line, the second quieter beside it, the button in green.
struct ToastPill: View {
    let toast: Toast
    let run: () -> Void
    var more: () -> Void = {}
    var body: some View {
        VStack(spacing: 4) {
            HStack(spacing: 10) {
                VStack(alignment: toast.more == nil ? .leading : .center, spacing: 0) {
                    Text(toast.text).font(.subheadline.weight(toast.action == nil ? .regular : .semibold)).lineLimit(1)
                    if let s = toast.sub { Text(s).font(.caption).foregroundStyle(Theme.muted).lineLimit(1) }
                }
                if let a = toast.action, toast.more == nil {
                    Button(a, action: run).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accentInk).buttonStyle(.plain)
                }
            }
            // Two buttons go under the words, the main one in green.
            if let m = toast.more {
                HStack(spacing: 22) {
                    if let a = toast.action { Button(action: run) { Text(a).foregroundStyle(Theme.ink).padding(.vertical, 5).contentShape(Rectangle()) } }
                    Button(action: more) { Text(m).foregroundStyle(Theme.accentInk).padding(.vertical, 5).contentShape(Rectangle()) }
                }
                .font(.subheadline.weight(.semibold)).buttonStyle(.plain)
            }
        }
        .padding(.leading, 18).padding(.trailing, toast.action == nil ? 18 : 16).padding(.vertical, toast.sub == nil ? 11 : 8)
        .overlay(alignment: .bottom) {
            if toast.bar {
                // Taller with two buttons, so rounder at the ends: the line starts further in.
                ToastBar(seconds: toast.seconds, shape: Capsule())
                    .frame(height: 2.5).padding(.horizontal, toast.more == nil ? 18 : 34).padding(.bottom, 3)
            }
        }
        .glassPill()
        .padding(.horizontal, 16)
        .id(toast.id)
    }
}

/// The toast: a plain message as a glass pill; one with a button (Undo, Finish anyway) as a card
/// in the app's own dark, its bar draining in green until it goes.
struct ToastView: View {
    let toast: Toast
    let run: () -> Void
    var more: () -> Void = {}
    var body: some View {
        if toast.action == nil {
            Text(toast.text).font(.subheadline).padding(.horizontal, 16).padding(.vertical, 11).glassPill()
        } else {
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(toast.text).font(.subheadline.weight(.semibold)).lineLimit(1)
                        if let s = toast.sub { Text(s).font(.caption).foregroundStyle(Theme.muted).lineLimit(toast.more == nil ? 1 : 2) }
                    }
                    Spacer(minLength: 4)
                    if toast.more == nil { button(toast.action ?? "", main: toast.action != "Undo", run) }
                }
                .padding(.leading, 14).padding(.trailing, 8).padding(.top, 9).padding(.bottom, toast.more == nil ? 9 : 8)
                // Two buttons go under the words, side by side, the main one in green.
                if let m = toast.more {
                    HStack(spacing: 8) {
                        if let a = toast.action { button(a, main: false, wide: true, run) }
                        button(m, main: true, wide: true, more)
                    }
                    .padding(.horizontal, 8).padding(.bottom, 9)
                }
                if toast.bar {
                    ToastBar(seconds: toast.seconds, shape: Rectangle()).frame(height: 3)
                }
            }
            .background(Theme.bg, in: RoundedRectangle(cornerRadius: 14))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.line))
            .shadow(color: .black.opacity(0.3), radius: 12, y: 4)
            .padding(.horizontal, 12).frame(maxWidth: 444)
            .id(toast.id)
        }
    }

    private func button(_ name: String, main: Bool, wide: Bool = false, _ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            Text(name).font(.subheadline.weight(.semibold)).lineLimit(1).padding(.horizontal, 12).padding(.vertical, wide ? 9 : 7)
                .frame(maxWidth: wide ? .infinity : nil)
                .foregroundStyle(main ? Theme.onAccent : Theme.ink)
                .background(main ? Theme.badge : Theme.raised, in: RoundedRectangle(cornerRadius: 8))
        }
        .buttonStyle(.plain)
    }
}

/// The running task's row in a list: a bar down its left edge and a faint tint, in its space's colour.
struct RunningRowBG: View {
    @Environment(Store.self) private var store
    let task: PTask
    var body: some View {
        if store.timerTask == task.id && store.timerPhase != .idle {
            let c = store.color(of: task)
            HStack(spacing: 0) { c.frame(width: 3); c.opacity(0.06) }
        } else {
            Color.clear
        }
    }
}

/// On the running task's row: ▶ and how long this timer has run, ticking.
struct RunTag: View {
    @Environment(Store.self) private var store
    let color: Color
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            Text("▶ " + runText(store.elapsed(at: ctx.date)))
                .font(.mono(11.5, .medium)).foregroundStyle(color)
                .padding(.horizontal, 5).padding(.vertical, 1)
                .background(color.opacity(0.18), in: RoundedRectangle(cornerRadius: 4))
        }
    }
}

/// How long a timer has run, for its ▶ tag: seconds under a minute, then minutes.
func runText(_ t: TimeInterval) -> String { let s = Int(t); return s < 60 ? "\(s)s" : fmtMinutes(s / 60) }
