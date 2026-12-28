// The task page, laid out like the laptop's: a title, a table of properties that open in place
// (Schedule opens to a month calendar, how long and its time blocks), the status buttons,
// subtasks, and the notes written right on the page, with a formatting bar above the keyboard.
import SwiftUI

enum ScheduleKind: String, CaseIterable { case one = "One day", span = "Several", repeats = "Repeats", none = "None" }
private enum Prop: Hashable { case space, course, schedule, length, due }

struct TaskPage: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var open: Prop?
    @State private var newSub = ""
    @State private var notes = NotesBridge()
    /// The big title has scrolled up under the bar, so the bar shows it small.
    @State private var titleUnderBar = false

    var body: some View {
        if let t = store.task(id) {
            NavigationStack {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            header(t)
                            table(t).id("table")
                            status(t)
                            if t.parentId == nil { subtasks(t) }
                            SmallLabel("Notes")
                            NotesEditor(id: id, bridge: notes).id("notes")
                            ReferencedBy(id: id)
                            Color.clear.frame(height: 200)
                        }
                        .padding(.horizontal, 20).padding(.top, 4)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 64 } action: { _, under in
                        withAnimation(.easeOut(duration: 0.15)) { titleUnderBar = under }
                    }
                    .background(Theme.bg)
                    // The bar above the keyboard while you write notes.
                    .safeAreaInset(edge: .bottom) { if notes.focused { NotesBar(bridge: notes).transition(.opacity) } }
                    .modifier(NotesLinkPrompt(bridge: notes))
                    .modifier(NotesFilePicker(id: id, bridge: notes))
                    .sheet(item: Binding(get: { notes.linking.map(LinkQuery.init) }, set: { notes.linking = $0?.query })) { q in
                        NotesLinkSheet(selfId: id, query: q.query) { notes.insertRef($0) }
                    }
                    // From the strip's "Change its days…": opened at its Schedule.
                    .task {
                        guard store.openAtSchedule else { return }
                        store.openAtSchedule = false; open = .schedule
                        try? await Task.sleep(for: .milliseconds(400)); proxy.scrollTo("table", anchor: .top)
                    }
                    #if DEBUG
                    // Screenshots: -shotSchedule YES opens the Schedule row and scrolls to it.
                    .task { if UserDefaults.standard.bool(forKey: "shotSchedule") { open = .schedule; try? await Task.sleep(for: .milliseconds(400)); proxy.scrollTo("table", anchor: .top) } }
                    // -shotNotesFocus YES scrolls to the notes (and NotesEditor puts the cursor in them).
                    .task { if UserDefaults.standard.bool(forKey: "shotNotesFocus") { try? await Task.sleep(for: .milliseconds(600)); proxy.scrollTo("notes", anchor: .top) } }
                    #endif
                }
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { topBar(t) }
                // The title and subtask fields get a keyboard-down button too (the notes have their
                // own bar with one).
                .toolbar {
                    ToolbarItemGroup(placement: .keyboard) {
                        if !notes.focused { Spacer(); HideKeyboardButton() }
                    }
                }
            }
        } else {
            Text("This task was deleted.").foregroundStyle(.secondary).padding()
        }
    }

    // MARK: Top

    /// iOS's own bar, so the buttons are standard Liquid Glass and the page fades out under them as
    /// it scrolls: ✕ on the left, then Start (green) and ⋯ apart on the right, and the title small in
    /// the middle once the big one has scrolled away.
    @ToolbarContentBuilder private func topBar(_ t: PTask) -> some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button { dismiss() } label: { Image(systemName: "xmark").foregroundStyle(Theme.ink) }.accessibilityLabel("Close")
        }
        ToolbarItem(placement: .principal) {
            Text(t.title).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.ink).lineLimit(1)
                .opacity(titleUnderBar ? 1 : 0)
        }
        .sharedBackgroundVisibility(.hidden)
        // The pomodoro as an icon, then Start: a plain timer that counts up.
        // While this task's timer runs, as on the laptop: no pomodoro icon, and Start becomes the
        // timer (pause symbol and its time, down for a pomodoro, up for a plain timer); tap to pause.
        let running = store.timerTask == id && store.timerPhase != .idle
        if !running {
            ToolbarItem(placement: .topBarTrailing) {
                Button { store.start(taskId: id, mode: "pomodoro"); dismiss() } label: { Image(systemName: "timer").foregroundStyle(Theme.accentInk) }
                    .accessibilityLabel("Start a pomodoro")
            }
            ToolbarSpacer(.fixed, placement: .topBarTrailing)
        }
        ToolbarItem(placement: .topBarTrailing) {
            // An HStack, not a Label: the bar would shrink a Label to its icon.
            if running {
                Button { if store.timerPhase == .running { store.pause() } else { store.resume() } } label: {
                    TimelineView(.periodic(from: .now, by: 1)) { ctx in
                        let s = Int(store.timerMode == "stopwatch" ? store.elapsed(at: ctx.date) : store.timerPhase == .paused ? store.timerLeft : max(0, store.timerEnds.timeIntervalSince(ctx.date)))
                        HStack(spacing: 6) {
                            Image(systemName: store.timerPhase == .running ? "pause.fill" : "play.fill")
                            Text(s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)).monospacedDigit()
                        }
                        .font(.system(size: 15, weight: .semibold))
                    }
                }
                .buttonStyle(.glassProminent).tint(Theme.btn)
                .accessibilityLabel(store.timerPhase == .running ? "Pause timer" : "Resume timer")
            } else {
                Button { store.start(taskId: id, mode: "stopwatch"); dismiss() } label: {
                    HStack(spacing: 6) { Image(systemName: "play.fill"); Text("Start") }.font(.system(size: 15, weight: .semibold))
                }
                .buttonStyle(.glassProminent).tint(Theme.btn)
                .accessibilityHint("A timer that counts up until you stop it")
            }
        }
        ToolbarSpacer(.fixed, placement: .topBarTrailing)
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Button { store.tomorrow(id) } label: { Label("Move to tomorrow", systemImage: "arrow.right") }
                Button(role: .destructive) { store.delete(id); dismiss() } label: { Label("Delete task", systemImage: "trash") }
            } label: { Image(systemName: "ellipsis").foregroundStyle(Theme.ink) }
            .accessibilityLabel("More")
        }
    }

    @ViewBuilder private func header(_ t: PTask) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            let crumb = [store.space(t.spaceId)?.name, store.course(t.courseId)?.name].compactMap { $0 }.joined(separator: " › ")
            if !crumb.isEmpty { SmallLabel(crumb) }
            if let p = store.task(t.parentId) {
                Button { store.openTask = p.id } label: { Label("Subtask of \(p.title)", systemImage: "arrow.turn.down.right") }.font(.footnote)
            }
            TextField("Title", text: bind(\.title), axis: .vertical).font(.system(size: 28, weight: .bold)).foregroundStyle(Theme.ink)
                // Written words, so spelling help is on (unlike the quick-add bar).
                .autocorrectionDisabled(false).textInputAutocapitalization(.sentences)
        }
    }

    // MARK: The property table

    @ViewBuilder private func table(_ t: PTask) -> some View {
        VStack(spacing: 0) {
            row(.space, "Space", Text(store.space(t.spaceId).map { "● \($0.name)" } ?? "None").foregroundStyle(store.space(t.spaceId)?.color ?? .secondary)) {
                // Archived ones aren't offered; the one it has stays, so what's set can be seen.
                chips(store.spaces.filter { !$0.archived || $0.id == t.spaceId }.map { ($0.id as String?, $0.name) } + [(nil, "None")], t.spaceId) { v in store.update(id) { $0.spaceId = v; if store.course($0.courseId)?.spaceId != v { $0.courseId = nil } }; open = nil }
            }
            Divider()
            row(.course, "Class", Text(store.course(t.courseId)?.name ?? "None")) {
                let offered = Set(store.activeCourses.map(\.id))
                chips(store.courses.filter { ($0.id == t.courseId || offered.contains($0.id)) && (t.spaceId == nil || $0.spaceId == t.spaceId) }.map { ($0.id as String?, $0.name) } + [(nil, "None")], t.courseId) { v in
                    store.update(id) { $0.courseId = v; if let c = store.course(v) { $0.spaceId = c.spaceId } }; open = nil
                }
            }
            Divider()
            row(.schedule, "Schedule", Text(scheduleSummary(t)).lineLimit(2)) { ScheduleEditor(id: id) }
            Divider()
            // How long: its own row. A parent with parts can take its length from them (Auto).
            let hasParts = !store.tasks.filter { $0.parentId == id && $0.isPart }.isEmpty
            let auto = t.estimate == nil && hasParts ? store.lengthToPlace(t, on: Occur.nextOpenDay(t, from: startOfDay(Date()), today: startOfDay(Date()), parent: nil) ?? Date()) : nil
            row(.length, "How long", Text(t.estimate.map { fmtMinutes($0) } ?? (hasParts ? "Auto · " + (auto.map { $0 == 0 ? "parts placed" : "\(fmtMinutes($0)) from its parts" } ?? "from its parts") : "Not set")).foregroundStyle(t.estimate == nil && !hasParts ? Theme.muted : Theme.ink)) {
                HowLongEditor(id: id, hasParts: hasParts, fromParts: auto)
            }
            Divider()
            row(.due, "Due", Text(t.due.map { "\(fmtDay($0)) · \(fmtTime($0))" } ?? "No due date").foregroundStyle(t.due == nil ? Theme.muted : Theme.due)) {
                VStack(alignment: .leading) {
                    Toggle("Has a due date", isOn: Binding(get: { t.due != nil }, set: { on in store.update(id) { $0.due = on ? at(addDays(Date(), 1), 1439) : nil } }))
                    if t.due != nil { DatePicker("Due", selection: Binding(get: { t.due ?? Date() }, set: { v in store.update(id) { $0.due = v } })).datePickerStyle(.graphical) }
                }
            }
            Divider()
            // Its own reminder (Reminders.swift): Default follows More → Notifications on each device.
            HStack { label("Remind me"); RemindMenu(value: t.remind, isTask: true) { v in store.update(id) { $0.remind = v } }.font(.system(size: 15)); Spacer() }
                .padding(.vertical, 13).padding(.horizontal, 14)
            Divider()
            let tr = store.tracked(t.id)
            HStack { label("Tracked"); Text(tr.minutes == 0 ? "Nothing yet" : "\(fmtMinutes(tr.minutes))" + (tr.pomodoros > 0 ? " · \(tr.pomodoros) pomodoro\(tr.pomodoros == 1 ? "" : "s")" : "")).font(.system(size: 15)).foregroundStyle(tr.minutes == 0 ? Theme.muted : Theme.ink); Spacer() }.padding(.vertical, 13).padding(.horizontal, 14)
        }
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func label(_ s: String) -> some View {
        SmallLabel(s).frame(width: 88, alignment: .leading)
    }

    /// A property row: tap to open its editor right below it (tap again to fold it).
    @ViewBuilder private func row<V: View, E: View>(_ p: Prop, _ name: String, _ value: V, @ViewBuilder editor: () -> E) -> some View {
        Button { withAnimation(.snappy) { open = open == p ? nil : p } } label: {
            HStack(alignment: .firstTextBaseline) {
                label(name)
                value.font(.system(size: 15)).foregroundStyle(Theme.ink).frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.faint).rotationEffect(.degrees(open == p ? 90 : 0))
            }
            .padding(.vertical, 13).padding(.horizontal, 14).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .background(open == p ? Theme.raised : .clear)
        if open == p { editor().padding(14).background(Theme.rail).transition(.opacity) }
    }

    private func chips(_ items: [(String?, String)], _ current: String?, pick: @escaping (String?) -> Void) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack { ForEach(items, id: \.1) { item in Button(item.1) { pick(item.0) }.buttonStyle(.bordered).tint(item.0 == current ? Theme.accentInk : Theme.muted) } }
        }
    }

    // MARK: Status, subtasks

    @ViewBuilder private func status(_ t: PTask) -> some View {
        HStack(spacing: 8) {
            if t.done {
                Button("Reopen") { store.toggle(id) }.buttonStyle(.bordered)
                Text("Done").foregroundStyle(.secondary)
            } else if t.isCyclic(parent: store.task(t.parentId)) || t.hasDayMarks {
                // Done per day: today's tick, and finishing it altogether.
                let dayDone = store.isDone(t)
                Button { store.toggle(id, forDay: true) } label: { Label(dayDone ? "Not done today" : "Done for today", systemImage: "checkmark") }
                    .buttonStyle(.borderedProminent).tint(dayDone ? Theme.faint : Theme.btn)
                if !t.isPart { Button("Finish task") { store.finish(id) }.buttonStyle(.bordered) }
                if let sd = t.spanDay(Date()) { Text(sd.n == sd.of ? "last day" : "day \(sd.n)/\(sd.of)").font(.mono(12)).foregroundStyle(Theme.muted) }
            } else {
                Button { store.toggle(id) } label: { Label("Mark done", systemImage: "checkmark") }.buttonStyle(.borderedProminent).tint(Theme.btn)
            }
        }
        // Small, like the laptop's buttons; the page's one big action is Start.
        .font(.system(size: 15, weight: .medium))
        .controlSize(.regular)
    }

    @ViewBuilder private func subtasks(_ t: PTask) -> some View {
        let kids = store.subtasks(id)
        VStack(alignment: .leading, spacing: 8) {
            // Done today, for a part of a task on several days.
            let kidDone = { (k: PTask) in store.isDone(k) }
            // A repeating task's subtasks are ticked per day: these are today's, whatever day the list showed.
            SmallLabel(kids.isEmpty ? "Subtasks" : "Subtasks · \(t.isRepeating ? "Today · " : "")\(kids.filter(kidDone).count) of \(kids.count)")
            ForEach(kids) { k in
                HStack {
                    CheckButton(task: k); Text(k.title).strikethrough(kidDone(k)).foregroundStyle(kidDone(k) ? .secondary : .primary).onTapGesture { store.openTask = k.id }
                    Spacer()
                    // A part's time today, or its own days.
                    if !kidDone(k), let b = store.blocks(of: k.id).first(where: { sameDay($0.start, Date()) && !$0.done }) { Text(fmtTime(b.start)).font(.mono(11, .medium)).foregroundStyle(Theme.accentInk) }
                    else if !kidDone(k), k.isPart, let d = k.partDaysLabel(parent: store.task(id)) { Text(d).font(.mono(11, .medium)).foregroundStyle(Theme.faint) }
                }
            }
            HStack {
                Image(systemName: "plus").foregroundStyle(.secondary)
                TextField("Add a subtask…", text: $newSub)
                    .autocorrectionDisabled(false).textInputAutocapitalization(.sentences)
                    .onSubmit { let p = parseQuickAdd(newSub, store: store); if !p.title.isEmpty { store.add(p, parent: id) }; newSub = "" }
            }
        }
    }

    private func scheduleSummary(_ t: PTask) -> String {
        var parts: [String] = []
        if t.isPart, let p = store.task(t.parentId) {
            parts.append(t.partDaysLabel(parent: p).map { "\($0) only" } ?? "Same as \(p.title)")
        } else if let r = t.repeats { parts.append(r); if let m = t.usualMinutes { parts.append("at \(fmtTime(at(Date(), m)))") }; if let d = store.nextDay(t) { parts.append("next \(doLabel(d).lowercased())") } }
        else if t.isMultiDay { parts.append("\(fmtDay(t.doDate!)) – \(fmtDay(t.doEnd!))"); if let sd = t.spanDay(Date()) { parts.append("day \(sd.n)/\(sd.of)") } }
        else if let d = t.doDate { parts.append(fmtDay(d)) } else { parts.append("Not planned") }
        // With a usual time every day ahead has a block: no count, as on the laptop.
        let n = t.isRepeating && t.usualAt != nil ? 0 : store.blocks(of: t.id).count
        if n > 0 { parts.append("\(n) block\(n > 1 ? "s" : "")") }
        return parts.joined(separator: " · ")
    }

    private func bind<T>(_ kp: WritableKeyPath<PTask, T>) -> Binding<T> {
        Binding(get: { store.task(id)![keyPath: kp] }, set: { v in store.update(id) { $0[keyPath: kp] = v } })
    }
}

/// A month calendar: the do day or range shaded, ✓ on days done, missed days in red, a dot for a
/// day with a block, a flag on the due day.
struct MonthGrid: View {
    @Environment(Store.self) private var store
    @Binding var month: Date
    let task: PTask
    let onPick: (Date) -> Void

    var body: some View {
        let first = cal.date(from: cal.dateComponents([.year, .month], from: month))!
        let week = store.weekdaysInOrder
        let lead = daysBetween(weekOf(first), first)
        let count = cal.range(of: .day, in: .month, for: first)!.count
        VStack(spacing: 6) {
            HStack {
                Button { month = cal.date(byAdding: .month, value: -1, to: first)! } label: { Image(systemName: "chevron.left") }
                Spacer(); Text(first.formatted(.dateTime.month(.wide).year())).font(.system(size: 15, weight: .semibold)); Spacer()
                Button { month = cal.date(byAdding: .month, value: 1, to: first)! } label: { Image(systemName: "chevron.right") }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 4) {
                ForEach((0..<7).map { "h\($0)" }, id: \.self) { h in let i = Int(h.dropFirst())!; Text(["S", "M", "T", "W", "T", "F", "S"][week[i]]).font(.mono(10, .medium)).foregroundStyle(Theme.faint) }
                ForEach((0..<lead).map { "b\($0)" }, id: \.self) { _ in Color.clear.frame(height: 34) }
                ForEach(1...count, id: \.self) { n in
                    cell(addDays(first, n - 1), n)
                }
            }
        }
    }

    @ViewBuilder private func cell(_ d: Date, _ n: Int) -> some View {
        let inRange = task.isMultiDay && task.onDay(d)
        let picked = !task.isMultiDay && task.doDate.map { sameDay($0, d) } ?? false
        let done = task.isMultiDay && task.doneDays.contains(startOfDay(d))
        let missed = inRange && !done && startOfDay(d) < startOfDay(Date())
        let hasBlock = store.blocks(of: task.id).contains { sameDay($0.start, d) }
        let isDue = task.due.map { sameDay($0, d) } ?? false
        Button { onPick(d) } label: {
            ZStack {
                Text("\(n)").font(.mono(14, picked ? .bold : .regular)).foregroundStyle(picked ? Theme.onAccent : missed ? Theme.due : Theme.ink).strikethrough(missed)
                if done { Image(systemName: "checkmark").font(.system(size: 8, weight: .bold)).foregroundStyle(Theme.accentInk).offset(x: 11, y: -10) }
                if hasBlock { Circle().fill(picked ? Theme.onAccent : Theme.accent).frame(width: 4, height: 4).offset(y: 12) }
                if isDue { Image(systemName: "flag.fill").font(.system(size: 7)).foregroundStyle(Theme.due).offset(x: 11, y: 10) }
            }
            .frame(maxWidth: .infinity, minHeight: 34)
            .background(picked ? Theme.badge : inRange ? Theme.accent.opacity(0.18) : .clear, in: RoundedRectangle(cornerRadius: picked ? 17 : 4))
            .overlay(sameDay(d, Date()) && !picked ? RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, lineWidth: 1.5) : nil)
        }
        .buttonStyle(.plain)
        .contextMenu {
            if inRange && startOfDay(d) <= startOfDay(Date()) {
                Button(done ? "Not done that day" : "Done that day") { store.setDayDone(task.id, startOfDay(d), !done) }
            }
        }
    }
}

// MARK: - Notes

/// The Link a task sheet's start: what was typed after "[[".
struct LinkQuery: Identifiable { let query: String; var id: String { "q" } }
