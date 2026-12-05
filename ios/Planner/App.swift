// The app: the calendar is always underneath, and everything else lives in one iOS sheet over it
// (search, the lists, the timer, More). Task pages, questions and toasts are shown from the sheet.
import SwiftUI

@main
struct PlannerApp: App {
    @State private var store = Store.shared
    @State private var sync = SyncService.shared
    init() { Theme.registerFonts() }
    var body: some Scene {
        WindowGroup { RootView().environment(store).environment(sync).tint(Theme.accent) }
    }
}

/// Lets a task id drive `.sheet(item:)`.
struct TaskRef: Identifiable { let id: String }

struct RootView: View {
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    @Environment(\.scenePhase) private var phase
    /// Ends a pomodoro phase that has run out (the same way on every device).
    private let tick = Timer.publish(every: 5, on: .main, in: .common).autoconnect()

    var body: some View {
        @Bindable var store = store
        TodayView()
            .sheet(isPresented: .constant(true)) {
                SheetRoot()
                    .environment(store)
                    .environment(sync)
                    .tint(Theme.accent)
                    .presentationDetents([.height(140), .medium, .large], selection: $store.detent)
                    .presentationBackgroundInteraction(.enabled(upThrough: .medium))
                    .presentationDragIndicator(.visible)
                    .interactiveDismissDisabled()
            }
            // Sync: sign-in state, edits written back as records, a sync on coming back.
            .onAppear { sync.start(store.records) }
            .onChange(of: store.tasks) { store.reconcile() }
            .onChange(of: store.blocks) { store.reconcile() }
            .onChange(of: store.focus) { store.reconcile() }
            .onChange(of: store.dateHours) { store.reconcile() }
            .onChange(of: store.pomodoroLength) { store.reconcile() }
            .onChange(of: [store.pomodoroShort, store.pomodoroLong, store.pomodoroEvery]) { store.reconcile() }
            .onChange(of: store.pomodoroSound) { store.reconcile() }
            .onChange(of: store.timerCourse) { AppActions.syncActivity(store) }
            .onChange(of: store.timerSpace) { AppActions.syncActivity(store) }
            .onChange(of: store.timerMode) { AppActions.syncActivity(store) }
            .onReceive(tick) { _ in store.advanceTimer() }
            // Widgets and the Live Activity follow the app's lists and timer.
            .onAppear { AppActions.applyWidgetTicks(store); AppActions.writeGlance(store.glance) }
            .onChange(of: phase) { _, p in
                if p == .active { AppActions.applyWidgetTicks(store); store.loadTimer(); Task { await sync.sync() } }
                else { store.reconcile(); AppActions.writeGlance(store.glance) }
            }
            .onChange(of: store.glance) { _, g in AppActions.writeGlance(g) }
            .onChange(of: store.timerPhase) { AppActions.syncActivity(store) }
            // Pulling the sheet all the way down closes the Timer or More: the small sheet is Today's.
            .onChange(of: store.detent) { _, d in if d == .height(140) && store.tab != 0 { store.tab = 0 } }
            .onChange(of: store.timerEnds) { AppActions.syncActivity(store) }
            .onChange(of: store.timerTask) { AppActions.syncActivity(store) }
            .onChange(of: store.timerMode) { AppActions.syncActivity(store) }
            // Taps on a widget: planner://today, planner://timer.
            .onOpenURL { url in
                switch url.host {
                case "timer": store.tab = 1; store.detent = .medium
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
/// shotWeek YES, shotZoom <hour height>, shotTimer <task id>, shotTimerClass <class id>, shotTimerFree YES, shotDetent small|medium|large, shotTab 0|1|2, shotTask <task id>.
@MainActor private func applyShotArguments(_ store: Store) {
    let d = UserDefaults.standard
    if d.bool(forKey: "shotWeek") { store.weekView = true }
    if d.double(forKey: "shotZoom") > 0 { store.hourHeight = d.double(forKey: "shotZoom") }
    if let t = d.string(forKey: "shotTimer") { store.start(t) }
    if let c = d.string(forKey: "shotTimerClass") { store.start(courseId: c) }
    if d.bool(forKey: "shotTimerFree") { store.start(mode: "stopwatch") }
    if d.object(forKey: "shotTab") != nil { let t = d.integer(forKey: "shotTab"); if t == 2 { store.showMore = true } else { store.tab = t } }
    switch d.string(forKey: "shotDetent") {
    case "small": store.detent = .height(140)
    case "medium": store.detent = .medium
    case "large": store.detent = .large
    default: break
    }
    if let t = d.string(forKey: "shotTask") { store.openTask = t }
}
#endif

/// What the sheet holds: Today's search and lists, or the Timer, or More.
struct SheetRoot: View {
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    @State private var newTitle = ""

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
        // More opens over everything, the way a task does.
        .sheet(isPresented: Binding(get: { store.showMore }, set: { store.showMore = $0 })) {
            MoreView().environment(store).environment(sync).tint(Theme.accent).presentationDragIndicator(.visible)
        }
        .sheet(item: Binding(get: { store.openTask.map(TaskRef.init) }, set: { store.openTask = $0?.id })) { ref in
            TaskPage(id: ref.id).environment(store).tint(Theme.accent).presentationDragIndicator(.visible)
        }
        .alert(finishTitle, isPresented: Binding(get: { store.pendingFinish != nil }, set: { if !$0 { store.pendingFinish = nil } })) {
            Button("Finish task") { if let id = store.pendingFinish { store.update(id) { $0.done = true }; store.say("Done: \(store.task(id)?.title ?? "")") }; store.pendingFinish = nil }
            Button("Keep open", role: .cancel) { store.pendingFinish = nil }
        } message: { Text("That was its last block. Finish it, or keep it open to block more time.") }
        .alert("New task at \(store.createAt.map(fmtTime) ?? "")", isPresented: Binding(get: { store.createAt != nil }, set: { if !$0 { store.createAt = nil } })) {
            TextField("Title", text: $newTitle).autocorrectionDisabled()
            Button("Add") {
                if let a = store.createAt, !newTitle.isEmpty { let id = store.add(parseQuickAdd(newTitle, store: store)); store.addBlock(id, start: a) }
                newTitle = ""; store.createAt = nil
            }
            Button("Cancel", role: .cancel) { newTitle = ""; store.createAt = nil }
        }
        #if DEBUG
        // Presented from the sheet: the screen under it already has the sheet up.
        .fullScreenCover(isPresented: .constant(UserDefaults.standard.bool(forKey: "shotWidgets"))) { WidgetGallery().environment(store) }
        #endif
        .overlay(alignment: .top) {
            if let t = store.toast {
                Text(t).font(.subheadline).padding(.horizontal, 16).padding(.vertical, 11)
                    .glassPill().padding(.top, 10)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.snappy, value: store.toast)
    }

    private var finishTitle: String { "Finish \(store.task(store.pendingFinish)?.title ?? "task")?" }
}

/// Close a Timer or More page back to Today.
@MainActor func backToToday(_ store: Store) { store.tab = 0; if store.detent == .large { store.detent = .medium } }

/// A task's checkbox: done, or done for today on a multi-day task.
struct CheckButton: View {
    @Environment(Store.self) private var store
    let task: PTask
    var day = Date()
    var body: some View {
        Button { withAnimation(.snappy) { store.toggle(task.id, on: day) } } label: { CheckBox(checked: task.doneOn(day)) }
            .buttonStyle(.plain)
            .sensoryFeedback(.success, trigger: task.doneOn(day))
            .accessibilityLabel(task.doneOn(day) ? "Not done: \(task.title)" : "Done: \(task.title)")
    }
}

/// One task in a list, like the laptop's card: checkbox, title, then the space dot and details in
/// small type. Tap opens it; swipe for Done, Tomorrow or Delete.
struct TaskRow: View {
    @Environment(Store.self) private var store
    let task: PTask
    var body: some View {
        let done = task.doneOn(Date())
        HStack(alignment: .top, spacing: 12) {
            CheckButton(task: task).padding(.top, 1)
            VStack(alignment: .leading, spacing: 3) {
                Text(task.title).font(.system(size: 16)).strikethrough(done).foregroundStyle(done ? Theme.faint : Theme.ink)
                let meta = store.meta(task)
                if !meta.isEmpty {
                    HStack(spacing: 6) {
                        Dot(color: store.color(of: task), size: 7)
                        Text(meta).font(.system(size: 12.5)).foregroundStyle(Theme.muted).lineLimit(2)
                    }
                }
            }
            Spacer(minLength: 0)
            if store.timerTask == task.id { Image(systemName: "timer").foregroundStyle(Theme.accentInk) }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
        .onTapGesture { store.openTask = task.id }
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            Button { store.toggle(task.id) } label: { Label(task.isMultiDay ? "Done today" : "Done", systemImage: "checkmark") }.tint(Theme.accent)
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            Button(role: .destructive) { store.delete(task.id) } label: { Label("Delete", systemImage: "trash") }
            Button { store.tomorrow(task.id) } label: { Label("Tomorrow", systemImage: "arrow.right") }.tint(Theme.blue)
        }
        // Hold a task for its actions, like a time block on the calendar.
        .contextMenu { TaskMenuItems(store: store, task: task) } preview: { TaskPreview(store: store, task: task) }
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
        let mine = store.timerTask == t.id && store.timerPhase != .idle
        let dayDone = t.doneOn(today)
        if !t.done {
            if mine && store.timerPhase == .running {
                Button { store.pause() } label: { Label("Pause timer", systemImage: "pause.fill") }
            } else if mine {
                Button { store.resume() } label: { Label("Resume timer", systemImage: "play.fill") }
            } else {
                Button { store.start(taskId: t.id, mode: "stopwatch") } label: { Label("Start timer", systemImage: "play.fill") }
                Button { store.start(taskId: t.id, mode: "pomodoro") } label: { Label("Start a pomodoro", systemImage: "timer") }
            }
        }
        Button { store.toggle(t.id) } label: {
            Label(t.done ? "Reopen" : dayDone ? "Not done today" : (t.isMultiDay || t.repeats != nil) ? "Done for today" : "Done",
                  systemImage: t.done || dayDone ? "arrow.uturn.backward" : "checkmark")
        }
        if t.isMultiDay && !t.done { Button { store.update(t.id) { $0.done = true }; store.say("Done: \(t.title)") } label: { Label("Finish task", systemImage: "checkmark.seal") } }
        if !t.done {
            Divider()
            if !t.isMultiDay, t.doDate.map({ !sameDay($0, today) }) ?? true {
                Button { store.update(t.id) { $0.doDate = today; $0.doEnd = nil }; store.say("Moved to today") } label: { Label("Do today", systemImage: "calendar") }
            }
            Button { store.tomorrow(t.id) } label: { Label("Move to tomorrow", systemImage: "arrow.right") }
            if t.repeats != nil {
                Button { if let n = store.skipOccurrence(t.id) { store.say("Skipped to \(fmtDay(n))") } } label: { Label("Skip this one", systemImage: "forward.end") }
            } else if t.doDate != nil {
                Button { store.update(t.id) { $0.doDate = nil; $0.doEnd = nil }; store.say(t.due == nil ? "Back to Inbox" : "Back to Needs a day") } label: { Label("Remove its day", systemImage: "tray") }
            }
        }
        Divider()
        Button { store.openTask = t.id } label: { Label("Open task", systemImage: "arrow.up.right") }
        Button(role: .destructive) { store.delete(t.id) } label: { Label("Delete task", systemImage: "trash") }
    }
}

/// What a held task shows above its menu.
struct TaskPreview: View {
    let store: Store
    let task: PTask
    var body: some View {
        let tr = store.tracked(task.id)
        let kids = store.subtasks(task.id)
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 7) { Dot(color: store.color(of: task)); Text(task.title).font(.headline).foregroundStyle(Theme.ink) }
            let meta = store.meta(task)
            if !meta.isEmpty { Text(meta).font(.subheadline).foregroundStyle(Theme.muted) }
            Text([tr.minutes > 0 ? "Tracked \(fmtMinutes(tr.minutes))" : "Nothing tracked yet",
                  kids.isEmpty ? "" : "\(kids.filter(\.done).count)/\(kids.count) subtasks"].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.caption).foregroundStyle(Theme.muted)
            if let d = task.due { Text("Due \(fmtDay(d)) · \(fmtTime(d))").font(.mono(12)).foregroundStyle(Theme.due) }
        }
        .padding(16).frame(width: 300, alignment: .leading).background(Theme.card)
    }
}
