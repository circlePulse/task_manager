// The quick box: a Spotlight-style box over whatever you're doing, to add a task with the usual
// words or find one. Typing shows what quick add understood (the laptop's chips) and the tasks
// that match; ↑↓ choose, ↩ adds (or opens the chosen task), ⌘↩ ticks the chosen task off, esc
// closes. The switch at the field's right (or ⇥) shows the list, the day's hours (QuickBoxDay.swift)
// or both; typing a day turns the hours to it and shows where the task would land. Its window is
// QuickBoxPanel; Quick Box Lab (MacLab/) tries it on its own with sample tasks.
import SwiftUI

struct QuickBoxView: View {
    @Environment(Store.self) private var store
    @Environment(\.colorScheme) private var scheme
    var look: PanelLook = .auto
    /// What the box does with a choice (the lab just says so).
    var onOpen: (PTask) -> Void = { _ in }
    var onClose: () -> Void = {}
    /// Signed out, the box asks to sign in, above whatever it still has. Adding goes on working: it's
    /// kept here and synced once signed in.
    var signedOut = false
    var onSignIn: () -> Void = {}
    var closeAfterAdding = true

    @State private var text = ""
    /// -1: the Add row (when there's something to add); 0…: a matching task.
    @State private var selection = -1
    @State private var said: String?
    @AppStorage(BoxView.key) private var view = BoxView.list
    /// The day the hours show (while the line being typed doesn't name one).
    @State private var day = startOfDay(Date())
    @State private var drag = DayDrag()
    /// What's typed as it shows on the hours: a moment after the last key, so "3:30pm" halfway typed
    /// ("3") doesn't send them off to 3 in the morning.
    @State private var settled: (day: Date, blocks: [TypedBlock]) = (.distantPast, [])

    private static let radius: CGFloat = 22

    var body: some View {
        // One field for every view, so switching keeps the line and the caret.
        VStack(spacing: 0) {
            field(adding: canAdd)
            // (In the list, gone while typing: the matches need the room.)
            if signedOut && (view != .list || trimmed.isEmpty && said == nil) { signIn }
            if view == .list { list } else { withDay }
            footer
        }
            .frame(width: view.width)
            .frame(height: view == .list ? nil : QuickBoxPanel.dayHeight)
            .foregroundStyle(Theme.ink)
            .tint(Theme.accent)
            .overlay(alignment: .topLeading) { dragged }
            .coordinateSpace(boxSpace)
            .environment(\.panelLook, look.resolved(scheme))
            .modifier(PanelBackground(look: look.resolved(scheme), framed: true, radius: Self.radius))
            .shadow(color: .black.opacity(0.28), radius: 28, y: 12)
            .onChange(of: text) {
                // Emptied by adding: what was added is still being said.
                if trimmed.isEmpty { selection = choices.isEmpty ? -1 : 0 } else { selection = canAdd || matches.isEmpty ? -1 : 0; said = nil }
            }
            .task(id: Typing(day: shownDay, blocks: typedBlocks)) {
                let now = (day: shownDay, blocks: typedBlocks)
                if !now.blocks.isEmpty {
                    try? await Task.sleep(for: .milliseconds(250))
                    guard !Task.isCancelled else { return }
                }
                settled = now
            }
            .onChange(of: view) { selection = -1; if drag.what != nil { drag.cancel(drag.pressed) }; QuickBoxPanel.shown?.fit(view) }
    }

    // MARK: Signed out

    private var signIn: some View {
        VStack(spacing: 0) {
            Divider().opacity(0.5)
            Button(action: onSignIn) {
                HStack(spacing: 12) {
                    Image(systemName: "person.crop.circle").font(.system(size: 22)).foregroundStyle(Theme.accentInk).frame(width: 26)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Sign in to see your tasks here").font(.system(size: 14.5, weight: .medium))
                        Text("The quick box, menu bar and widgets sign in separately from Planner's window.").font(.system(size: 11.5)).foregroundStyle(Theme.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                    Text(enterSignsIn ? "↩ Sign In…" : "Sign In…").font(.mono(11, .medium)).foregroundStyle(Theme.muted)
                }
                .padding(.horizontal, 10).padding(.vertical, 10)
                .background(enterSignsIn ? Theme.accent.opacity(0.16) : Theme.field.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
                .contentShape(Rectangle())
            }.buttonStyle(.plain)
            .padding(8)
        }
    }
    private var enterSignsIn: Bool { signedOut && trimmed.isEmpty && selection == -1 }

    // MARK: The list alone

    private var list: some View {
        let items = trimmed.isEmpty ? [] : splitBatch(text)
        let found = matches
        return VStack(spacing: 0) {
            if let said {
                Divider().opacity(0.5)
                HStack(spacing: 8) {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.accent)
                    Text(said).font(.system(size: 14, weight: .medium))
                    Spacer()
                }
                .padding(.horizontal, 18).padding(.vertical, 12)
            } else if !items.isEmpty {
                Divider().opacity(0.5)
                VStack(alignment: .leading, spacing: 2) {
                    if canAdd { addPreview(items) }
                    if !found.isEmpty {
                        SectionTitle("Tasks").padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 4)
                        ForEach(Array(found.enumerated()), id: \.element.id) { i, t in row(t, selected: selection == i) }
                    }
                }
                .padding(8)
            } else if !(signedOut && todayTasks.isEmpty) { // "all done" isn't known, signed out
                Divider().opacity(0.5)
                let today = todayTasks
                VStack(alignment: .leading, spacing: 2) {
                    SectionTitle(today.isEmpty ? "Today · all done" : "Today").padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 4)
                    ForEach(Array(today.enumerated()), id: \.element.id) { i, t in row(t, selected: selection == i) }
                }
                .padding(8)
            }
        }
    }

    // MARK: With the day: alone under the field, or beside the untimed tasks

    private var withDay: some View {
        let items = trimmed.isEmpty ? [] : splitBatch(text)
        let shown = shownDay, plan = store.dayPlan(shown, allSpaces: true)
        return VStack(spacing: 0) {
            Divider().opacity(0.5)
            if view == .day {
                if !items.isEmpty {
                    VStack(alignment: .leading, spacing: 2) { found(items, upTo: 3) }.padding(8)
                    Divider().opacity(0.5)
                }
                hours(shown, plan, chips: items.isEmpty)
            } else {
                HStack(spacing: 0) {
                    side(items, plan).frame(width: 390)
                    Divider().opacity(0.5)
                    hours(shown, plan, chips: false)
                }
            }
        }
    }

    /// What the line adds, and the tasks it matches.
    @ViewBuilder private func found(_ items: [BatchItem], upTo n: Int) -> some View {
        if canAdd { addPreview(items) }
        let hits = Array(matches.prefix(n))
        if !hits.isEmpty {
            SectionTitle("Tasks").padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 4)
            ForEach(Array(hits.enumerated()), id: \.element.id) { i, t in row(t, selected: selection == i, on: shownDay).id(t.id) }
        }
    }

    private func hours(_ shown: Date, _ plan: DayPlan, chips: Bool) -> some View {
        let c = chosen
        return VStack(spacing: 0) {
            BoxDayHead(day: shown, plan: plan, typedDay: typedDay != nil, chips: chips && !(signedOut && plan.chips.isEmpty), chosen: c?.block == nil ? c?.task.id : nil, drag: drag,
                       go: { day = addDays(day, $0); selection = -1 }, today: { day = startOfDay(Date()); selection = -1 },
                       onOpen: onOpen, onDrop: drop)
                .padding(.horizontal, 16).padding(.vertical, 10)
            Divider().opacity(0.5)
            BoxDay(day: shown, typed: !trimmed.isEmpty && settled.day == shown ? settled.blocks : [], chosen: c?.block?.id, drag: drag, onOpen: onOpen, onDrop: drop)
        }
        // Shapes of their own: a plain colour behind a view takes the box's rounded corners.
        .background { Rectangle().fill(Theme.bg.opacity(0.35)) }
    }

    /// Both: what the line adds and finds, then the day's tasks without a time, to drag onto one.
    private func side(_ items: [BatchItem], _ plan: DayPlan) -> some View {
        let hits = matches
        return VStack(alignment: .leading, spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView(.vertical) {
                    VStack(alignment: .leading, spacing: 2) {
                        if !items.isEmpty { found(items, upTo: 6) }
                        if hits.isEmpty {
                            SectionTitle(plan.chips.isEmpty ? (signedOut ? "No time yet" : "All placed") : "No time yet · \(plan.chips.count)").padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 4)
                            ForEach(Array(plan.chips.enumerated()), id: \.element.id) { i, t in
                                row(t, selected: selection == i, on: shownDay).opacity(drag.what == .task(t.id) ? 0.35 : 1)
                                    .modifier(Draggable(drag: drag, what: .task(t.id), onDrop: drop)).id(t.id)
                            }
                        }
                    }
                    .padding(8).frame(maxWidth: .infinity, alignment: .leading)
                }
                .onChange(of: selection) { if let c = chosen, c.block == nil { withAnimation(.snappy) { proxy.scrollTo(c.task.id) } } }
            }
            if hits.isEmpty && !plan.chips.isEmpty {
                Text("Drag one onto a time to block it").font(.system(size: 11.5)).foregroundStyle(Theme.faint).padding(.horizontal, 18).padding(.vertical, 8)
            }
        }
    }

    /// A dragged task under the pointer, until it's over the hours (its landing place shows there).
    @ViewBuilder private var dragged: some View {
        if let w = drag.what, let t = store.task({ if case .task(let id) = w { return id }; if case .block(let id) = w { return store.blocks.first { $0.id == id }?.taskId }; return nil }()),
           store.landing(drag, on: shownDay) == nil {
            TaskChip(task: t).shadow(color: .black.opacity(0.3), radius: 6, y: 3).offset(x: drag.at.x + 8, y: drag.at.y + 6).allowsHitTesting(false)
        }
    }

    /// The day the line being typed names (its time block's, else its do day).
    private var typedDay: Date? {
        guard view != .list, !trimmed.isEmpty else { return nil }
        for i in splitBatch(text) { let p = parseQuickAdd(i.text, store: store); if let d = p.doDate { return startOfDay(d) } }
        return nil
    }
    private var shownDay: Date { typedDay ?? day }

    private struct Typing: Equatable { let day: Date, blocks: [TypedBlock] }
    /// The time blocks the line would make on the day shown.
    private var typedBlocks: [TypedBlock] {
        guard !trimmed.isEmpty else { return [] }
        return splitBatch(text).compactMap { i in
            let p = parseQuickAdd(i.text, store: store)
            guard let b = p.firstStart, let e = store.endOf(p), sameDay(b, shownDay) else { return nil }
            return TypedBlock(title: p.title.isEmpty ? "New task" : p.title, s: minutesOf(b), e: minutesOf(e))
        }
    }

    /// Let go of a dragged task or block: on a time, it goes there; anywhere else, nothing changes.
    private func drop() {
        guard let l = store.landing(drag, on: shownDay) else { return }
        let start = at(shownDay, l.s)
        switch drag.what {
        case .task(let id): store.placeTask(id, at: start); say(store.toast?.line ?? "Blocked \(l.title)")
        case .block(let id):
            guard let b = store.blocks.first(where: { $0.id == id }), b.start != start else { return }
            store.dropBlock(id, at: start); say(store.toast?.line ?? "Moved \(l.title)")
        case nil: return
        }
        selection = -1
    }

    /// Something done, said at the foot of the box for a few seconds (with its Undo, if it has one).
    private func say(_ s: String) {
        said = s
        guard view != .list else { return }
        Task { try? await Task.sleep(for: .seconds(5)); if said == s { said = nil } }
    }

    /// Something in the line to add (a title, at least).
    private var canAdd: Bool { splitBatch(text).contains { !parseQuickAdd($0.text, store: store).title.isEmpty } }

    private func key(_ k: BoxKey) -> Bool {
        switch k {
        case .up: move(-1)
        case .down: move(1)
        case .enter: primary()
        case .commandEnter: tickSelected()
        case .escape: onClose() // while dragging, the panel takes it first
        case .tab: view = view.step(1)
        case .backTab: view = view.step(-1)
        }
        return true
    }

    private var trimmed: String { text.trimmingCharacters(in: .whitespaces) }

    // MARK: Parts

    private func field(adding: Bool) -> some View {
        HStack(spacing: 12) {
            Image(systemName: adding && selection == -1 ? "plus.circle.fill" : "magnifyingglass")
                .font(.system(size: 20, weight: .medium))
                .foregroundStyle(adding && selection == -1 ? Theme.accent : Theme.muted)
                .frame(width: 24).allowsHitTesting(false)
            HighlightField(text: $text, placeholder: "Add a task, or find one", marks: { quickAddRuns($0, store: store) }, onKey: key)
                .frame(height: 30)
            if !trimmed.isEmpty {
                Text(selection == -1 ? "↩ Add" : "↩ Open").allowsHitTesting(false).font(.mono(11, .medium)).foregroundStyle(Theme.muted)
                    .padding(.horizontal, 7).padding(.vertical, 3)
                    .background(Theme.field, in: RoundedRectangle(cornerRadius: 5))
            }
            ViewSwitch(view: $view, iconsOnly: !trimmed.isEmpty && view != .both)
        }
        .padding(.leading, 18).padding(.trailing, 14).frame(height: 60)
        .background { mover }
    }

    /// The box moves by its field and its foot (not by its rows and hours, which are dragged): by the
    /// room behind what's in them, so the switch and Undo keep their clicks.
    private var mover: some View { BoxMover() }

    /// What the line will add, as the laptop's ⌘K preview: each task with its chips, its parts
    /// (after ->) indented under it, "Title needed" where a piece has no title yet.
    private func addPreview(_ items: [BatchItem]) -> some View {
        Button { primary() } label: {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "plus").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.accentInk).frame(width: 18).padding(.top, 8)
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                        let p = parseQuickAdd(item.text, store: store)
                        HStack(alignment: .center, spacing: 6) {
                            if item.child { Text("↳").font(.system(size: 14)).foregroundStyle(Theme.faint).padding(.leading, 4) }
                            Flow(spacing: 6) {
                                if p.title.isEmpty { QAChip(text: "Title needed", style: .needed) }
                                else {
                                    Text(p.title).font(.system(size: item.child ? 14 : 15, weight: item.child ? .medium : .semibold))
                                        .padding(.horizontal, 10).padding(.vertical, 5)
                                        .background(Theme.field, in: RoundedRectangle(cornerRadius: 6))
                                }
                                ForEach(Array(chips(p).enumerated()), id: \.offset) { _, c in c }
                            }
                        }
                    }
                    if items.count > 1 {
                        let tasks = items.filter { !$0.child }.count, parts = items.count - tasks
                        Text("Adds \(tasks) task\(tasks == 1 ? "" : "s")\(parts > 0 ? " and \(parts) part\(parts == 1 ? "" : "s")" : "")")
                            .font(.mono(10.5)).foregroundStyle(Theme.muted).padding(.top, 2)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10).padding(.vertical, 8)
            .background(selection == -1 ? Theme.accent.opacity(0.16) : .clear, in: RoundedRectangle(cornerRadius: 10))
            .contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private func chips(_ p: Parsed) -> [QAChip] {
        var out: [QAChip] = p.event ? [QAChip(text: p.recurrence != nil ? "Routine" : "Event", style: .filled(Theme.mkClass))] : []
        if let c = store.course(p.courseId) { out.append(QAChip(text: c.name, style: .filled(store.space(c.spaceId)?.color ?? Theme.mkClass))) }
        else if let s = store.space(p.spaceId) { out.append(QAChip(text: s.name, style: .filled(s.color))) }
        if let d = p.due { out.append(QAChip(text: "Due \(fmtDay(d))\(p.dueHasTime ? " · \(fmtTime(d))" : "")", style: .outline(Theme.dueInk))) }
        if let d = p.doDate {
            let day = sameDay(d, Date()) ? "today" : fmtDay(d)
            let end = p.doEnd.map { " – \(fmtDay($0))" } ?? ""
            let time = p.firstStart.flatMap { b in store.endOf(p).map { " · \(fmtTime(b))–\(fmtTime($0))" } } ?? ""
            out.append(QAChip(text: "Do \(day)\(end)\(time)", style: .outline(Theme.accentInk)))
        }
        if let r = describeRepeat(p.recurrence, nil, p.doDate) { out.append(QAChip(text: "↻ \(r)", style: .outline(Theme.accentInk))) }
        if let e = p.estimate, p.firstStart == nil { out.append(QAChip(text: "~\(fmtMinutes(e))", style: .outline(Theme.accentInk))) }
        return out
    }

    private func row(_ t: PTask, selected: Bool, on day: Date = Date()) -> some View {
        let parent = store.task(t.parentId)
        return Button { selection = (selection == -1 ? 0 : selection); onOpen(t) } label: {
            HStack(spacing: 10) {
                CheckBox(checked: store.isDone(t, on: day)).frame(width: 18)
                RoundedRectangle(cornerRadius: 1).fill(store.color(of: parent ?? t)).frame(width: 2.5, height: 30)
                VStack(alignment: .leading, spacing: 1) {
                    if let parent { Text("↳ \(parent.title)").font(.system(size: 11)).foregroundStyle(Theme.muted).lineLimit(1) }
                    Text(t.title).font(.system(size: 14.5, weight: .medium)).lineLimit(1)
                    let m = store.meta(t, today: day)
                    if !m.isEmpty { Text(m).font(.system(size: 11.5)).foregroundStyle(Theme.muted).lineLimit(1) }
                }
                Spacer(minLength: 0)
                if selected {
                    Text("⌘↩ done").font(.mono(10.5)).foregroundStyle(Theme.faint)
                }
            }
            .padding(.horizontal, 10).padding(.vertical, 6)
            .background(selected ? Theme.accent.opacity(0.16) : .clear, in: RoundedRectangle(cornerRadius: 10))
            .contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private var footer: some View {
        HStack(spacing: 14) {
            // With the day showing, what was just done is said here, so nothing above it moves.
            if view != .list, let said {
                HStack(spacing: 7) {
                    Group {
                        Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.accent)
                        Text(said).lineLimit(1).foregroundStyle(Theme.ink)
                    }.allowsHitTesting(false)
                    if let m = store.toast?.more, store.toastMore != nil {
                        Button(m) { store.runToastMore(); self.said = store.toast?.text }.buttonStyle(.plain).foregroundStyle(Theme.accentInk)
                    }
                    if let a = store.toast?.action, store.toastRun != nil {
                        Button(a) { store.runToast(); self.said = nil }.buttonStyle(.plain).foregroundStyle(Theme.accentInk)
                    }
                }
                .font(.system(size: 12, weight: .medium)).frame(height: 14)
            } else {
                Group {
                    Text("↑↓ choose")
                    Text("↩ \(enterSignsIn ? "sign in" : selection == -1 && !trimmed.isEmpty ? "add" : "open")")
                    Text("⌘↩ done")
                    Text("⇥ \(view.step(1).label.lowercased())")
                }.font(.mono(10.5)).allowsHitTesting(false)
            }
            Spacer()
            Text("esc").font(.mono(10.5)).allowsHitTesting(false)
        }
        .foregroundStyle(Theme.faint)
        .padding(.horizontal, 18).padding(.vertical, 9)
        .background { mover }
        .background { UnevenRoundedRectangle(bottomLeadingRadius: Self.radius, bottomTrailingRadius: Self.radius, style: .continuous).fill(Theme.field.opacity(0.5)) }
    }

    // MARK: Lists and keys

    /// Open tasks whose title (or parent's) has every word typed, best first, up to six.
    private var matches: [PTask] {
        let words = foldText(trimmed).split(separator: " ").map(String.init).filter { !$0.isEmpty }
        guard !words.isEmpty else { return [] }
        let hits = store.tasks.filter { t in
            guard !t.done else { return false }
            let hay = foldText(t.title + " " + (store.task(t.parentId)?.title ?? ""))
            return words.allSatisfy { hay.contains($0) }
        }
        return Array(hits.sorted { foldText($0.title).hasPrefix(words[0]) && !foldText($1.title).hasPrefix(words[0]) }.prefix(6))
    }

    private var todayTasks: [PTask] {
        let g = store.groups(Date(), allSpaces: true)
        return Array((g.scheduled + g.today).prefix(signedOut ? 5 : 6))
    }

    /// What ↑↓ go through: the list shown; with the day, its untimed tasks and then its blocks still
    /// to do, by time.
    private struct Choice { let task: PTask; var block: Block? = nil }
    private var choices: [Choice] {
        if view == .list { return (trimmed.isEmpty ? todayTasks : matches).map { Choice(task: $0) } }
        if !trimmed.isEmpty {
            let hits = matches.prefix(view == .day ? 3 : 6).map { Choice(task: $0) }
            if view == .day || !hits.isEmpty { return hits }
        }
        let d = shownDay
        let blocks = store.blocks(on: d).filter { !$0.done }.sorted { $0.start < $1.start }
        return store.dayPlan(d, allSpaces: true).chips.map { Choice(task: $0) } + (trimmed.isEmpty ? blocks.compactMap { b in store.task(b.taskId).map { Choice(task: $0, block: b) } } : [])
    }
    private var chosen: Choice? { choices.indices.contains(selection) ? choices[selection] : nil }

    private func move(_ d: Int) {
        let lo = canAdd ? -1 : 0, hi = choices.count - 1
        guard hi >= lo else { return }
        selection = min(max(selection + d, lo), max(hi, lo))
    }

    private func primary() {
        if selection == -1 {
            if enterSignsIn { onSignIn(); return }
            guard canAdd else { return }
            // The hours stay on the day it was added to.
            let on = typedDay
            let n = store.addBatch(text)
            guard let first = n.first else { return }
            store.sayAdded(n)
            if let on { day = on }
            text = ""
            say(n.tasks + n.parts == 1 ? "Added \u{201C}\(first)\u{201D}" : "Added \(n.tasks) task\(n.tasks == 1 ? "" : "s")\(n.parts > 0 ? " and \(n.parts) part\(n.parts == 1 ? "" : "s")" : "")")
            if closeAfterAdding { Task { try? await Task.sleep(for: .milliseconds(700)); onClose() } }
        } else if let c = chosen {
            onOpen(c.task)
        }
    }

    private func tickSelected() {
        guard let c = chosen else { return }
        let t = c.task
        // A block on the hours is ticked as Done on the calendar does; a task, as its checkbox does.
        if let b = c.block { store.tickBlock(b.id); say(store.toast?.line ?? "Done: \(t.title)"); return }
        let on = view == .list ? Date() : shownDay
        store.toggle(t.id, on: on)
        say(store.task(t.id).map { store.isDone($0, on: on) } ?? true ? "Done: \(t.title)" : "Not done: \(t.title)")
    }
}

/// The quick box's window: borderless and see-through, floating over every app and Space, where it
/// was last left (at first, centred in the upper part of the screen), taking typing without bringing
/// its app forward. BoxPlace.swift has where it goes and how it's dragged.
/// (Not final: the off-screen test makes one that can't take the keyboard.)
class QuickBoxPanel: NSPanel {
    override var canBecomeKey: Bool { !leaving }
    /// Closing: it's still fading, but the keys and clicks are no longer its own.
    private(set) var leaving = false
    private let closing = Closing()
    @Observable final class Closing { var now = false }
    /// The box as it draws in a little on its way out.
    private struct Leaving<Content: View>: View {
        let closing: Closing
        let content: Content
        var body: some View {
            content.scaleEffect(closing.now ? 0.96 : 1).animation(.easeOut(duration: QuickBoxPanel.leaveTime), value: closing.now)
        }
    }
    /// The one on screen, to fit it to the view chosen.
    static weak var shown: QuickBoxPanel?

    /// How tall the box is with the day in it: about ten hours, less on a small screen.
    static var dayHeight: CGFloat { min(600, max(420, (NSScreen.main?.visibleFrame.height ?? 900) * 0.88 - 90)) }
    /// The window's size for a view: the box, and room for its shadow.
    private static func size(_ v: BoxView) -> NSSize { NSSize(width: v.width + room * 2, height: v == .list ? 560 : dayHeight + room * 2) }
    /// The room around the box, for its shadow.
    nonisolated static let room: CGFloat = 40

    /// Where it's kept, and the drag that's moving it (BoxPlace.swift).
    var spot = BoxSpot.saved
    var moving: BoxMove?
    /// The screen it was opened on or last dragged on (it can lie across two).
    private var on: NSScreen?
    /// The pointer, and the part of a screen the box can be on: the one with `p` on it, or the one it's
    /// on (opening: the one in use). The off-screen test has its own.
    var pointer: NSPoint { NSEvent.mouseLocation }
    func area(at p: NSPoint?) -> NSRect? {
        if let p, let s = NSScreen.screens.first(where: { NSMouseInRect(p, $0.frame, false) }) { on = s }
        else if !isVisible { on = NSScreen.main }
        return (on ?? screen ?? NSScreen.main)?.visibleFrame
    }

    /// Another view: the window follows, its top edge and middle where they're kept (and on the screen).
    func fit(_ v: BoxView) {
        guard let a = area(at: nil) else { return }
        let s = Self.size(v), box = NSSize(width: v.width, height: v == .list ? 420 : Self.dayHeight) // the list with all its rows
        let at = spot.place(box, in: a)
        setFrame(NSRect(x: at.x - s.width / 2, y: at.y + Self.room - s.height, width: s.width, height: s.height), display: true)
    }

    init<Content: View>(_ content: Content) {
        super.init(contentRect: NSRect(origin: .zero, size: Self.size(.saved)), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        level = .floating
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        hidesOnDeactivate = false
        let host = NSHostingView(rootView: Leaving(closing: closing, content: content).padding(Self.room).frame(maxHeight: .infinity, alignment: .top))
        host.wantsLayer = true
        host.layer?.backgroundColor = .clear
        contentView = host
    }

    func show() {
        fit(.saved)
        Self.shown = self
        makeKeyAndOrderFront(nil)
        // The field can be made before the box is key (or SwiftUI lays it out a beat later): put the
        // caret in it now, and again once the box has settled, so typing goes straight in.
        focusField()
        for ms in [30, 120, 300] { DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(ms)) { [weak self] in self?.focusField() } }
    }

    /// Close it: it fades and draws in a little. The keyboard goes back to the app underneath first, so
    /// what's typed next goes there, not to a box on its way out.
    func leave() {
        guard !leaving else { return }
        leaving = true
        ignoresMouseEvents = true
        moving = nil
        if Self.shown === self { Self.shown = nil }
        animationBehavior = .none // this is the whole of it: macOS's own fade is too short to see
        if isKeyWindow { giveUpKeys() }
        // It still has the keys (it shouldn't): off the screen at once, which always gives them back.
        if isKeyWindow || (!NSApp.isActive && NSApp.keyWindow != nil) { orderOut(nil); return }
        if !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { closing.now = true }
        NSAnimationContext.runAnimationGroup { c in
            c.duration = Self.leaveTime
            c.timingFunction = CAMediaTimingFunction(name: .easeOut)
            animator().alphaValue = 0
        } completionHandler: { [self] in MainActor.assumeIsolated { orderOut(nil) } } // kept alive until then
        // Should the fade never say it's done, it still goes.
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.leaveTime * 3) { [self] in if isVisible { orderOut(nil) } }
    }
    static let leaveTime = 0.2

    /// The keys go back to another app when the window that has them leaves the screen. So that the box
    /// can stay for its fade, it hands them to a window no one sees, and that one leaves.
    /// (Not private: the off-screen test makes sure it's never reached there.)
    func giveUpKeys() {
        let w = KeyHolder(contentRect: NSRect(origin: frame.origin, size: NSSize(width: 1, height: 1)), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        w.alphaValue = 0
        w.ignoresMouseEvents = true
        w.animationBehavior = .none
        w.level = level
        w.collectionBehavior = collectionBehavior
        w.makeKeyAndOrderFront(nil)
        w.orderOut(nil)
    }
    private final class KeyHolder: NSPanel { override var canBecomeKey: Bool { true } }

    /// esc while something's being dragged lets go of it, whatever has the keys during the drag.
    override func sendEvent(_ e: NSEvent) {
        if e.type == .keyDown, e.keyCode == 53, let d = DayDrag.current, d.what != nil { d.cancel(d.pressed); return }
        super.sendEvent(e)
    }

    override func becomeKey() { super.becomeKey(); focusField() }

    /// The trackpad's tap when a dragged box meets the middle or its first place.
    func tap() { NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now) }

    private func focusField() {
        guard isVisible, !leaving, let field = Self.textField(in: contentView) else { return }
        if !isKeyWindow { makeKey() }
        if field.currentEditor() == nil { makeFirstResponder(field) }
    }

    private static func textField(in v: NSView?) -> NSTextField? {
        guard let v else { return nil }
        if let f = v as? NSTextField, f.isEditable { return f }
        for s in v.subviews { if let f = textField(in: s) { return f } }
        return nil
    }
}
