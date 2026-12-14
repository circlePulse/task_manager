// The quick box: a Spotlight-style box over whatever you're doing, to add a task with the usual
// words or find one. Typing shows what quick add understood (the laptop's chips) and the tasks
// that match; ↑↓ choose, ↩ adds (or opens the chosen task), ⌘↩ ticks the chosen task off, esc
// closes. Its window is QuickBoxPanel; for now it's tried out in Quick Box Lab (MacLab/).
import SwiftUI

struct QuickBoxView: View {
    @Environment(Store.self) private var store
    @Environment(\.colorScheme) private var scheme
    var look: PanelLook = .auto
    /// What the box does with a choice (the lab just says so).
    var onOpen: (PTask) -> Void = { _ in }
    var onClose: () -> Void = {}
    var closeAfterAdding = true

    @State private var text = ""
    /// -1: the Add row (when there's something to add); 0…: a matching task.
    @State private var selection = -1
    @State private var said: String?

    var body: some View {
        let items = trimmed.isEmpty ? [] : splitBatch(text)
        let found = matches
        VStack(spacing: 0) {
            field(adding: canAdd)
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
            } else {
                Divider().opacity(0.5)
                let today = todayTasks
                VStack(alignment: .leading, spacing: 2) {
                    SectionTitle(today.isEmpty ? "Today · all done" : "Today").padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 4)
                    ForEach(Array(today.enumerated()), id: \.element.id) { i, t in row(t, selected: selection == i) }
                }
                .padding(8)
            }
            footer
        }
        .frame(width: 640)
        .foregroundStyle(Theme.ink)
        .tint(Theme.accent)
        .environment(\.panelLook, look.resolved(scheme))
        .modifier(PanelBackground(look: look.resolved(scheme), framed: true, radius: 22))
        .shadow(color: .black.opacity(0.28), radius: 28, y: 12)
        .onChange(of: text) { selection = trimmed.isEmpty ? (todayTasks.isEmpty ? -1 : 0) : (canAdd ? -1 : 0); said = nil }
    }

    /// Something in the line to add (a title, at least).
    private var canAdd: Bool { splitBatch(text).contains { !parseQuickAdd($0.text, store: store).title.isEmpty } }

    private func key(_ k: BoxKey) -> Bool {
        switch k {
        case .up: move(-1)
        case .down: move(1)
        case .enter: primary()
        case .commandEnter: tickSelected()
        case .escape: onClose()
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
                .frame(width: 24)
            HighlightField(text: $text, placeholder: "Add a task, or find one", marks: { quickAddRuns($0, store: store) }, onKey: key)
                .frame(height: 30)
            if !trimmed.isEmpty {
                Text(selection == -1 ? "↩ Add" : "↩ Open").font(.mono(11, .medium)).foregroundStyle(Theme.muted)
                    .padding(.horizontal, 7).padding(.vertical, 3)
                    .background(Theme.field, in: RoundedRectangle(cornerRadius: 5))
            }
        }
        .padding(.horizontal, 18).frame(height: 60)
    }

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
        var out: [QAChip] = []
        if let c = store.course(p.courseId) { out.append(QAChip(text: c.name, style: .filled(store.space(c.spaceId)?.color ?? Theme.mkClass))) }
        else if let s = store.space(p.spaceId) { out.append(QAChip(text: s.name, style: .filled(s.color))) }
        if let d = p.due { out.append(QAChip(text: "Due \(fmtDay(d))\(p.dueHasTime ? " · \(fmtTime(d))" : "")", style: .outline(Theme.dueInk))) }
        if let d = p.doDate ?? p.blockStart {
            let day = sameDay(d, Date()) ? "today" : fmtDay(d)
            let end = p.doEnd.map { " – \(fmtDay($0))" } ?? ""
            let time = p.blockStart.map { b in " · \(fmtTime(b))–\(fmtTime(b.addingTimeInterval(Double((p.estimate ?? 60) * 60))))" } ?? ""
            out.append(QAChip(text: "Do \(day)\(end)\(time)", style: .outline(Theme.accentInk)))
        }
        if let r = describeRepeat(p.recurrence, nil, p.doDate) { out.append(QAChip(text: "↻ \(r)", style: .outline(Theme.accentInk))) }
        if let e = p.estimate, p.blockStart == nil { out.append(QAChip(text: "~\(fmtMinutes(e))", style: .outline(Theme.accentInk))) }
        return out
    }

    private func row(_ t: PTask, selected: Bool) -> some View {
        let parent = store.task(t.parentId)
        return Button { selection = (selection == -1 ? 0 : selection); onOpen(t) } label: {
            HStack(spacing: 10) {
                CheckBox(checked: store.isDone(t)).frame(width: 18)
                RoundedRectangle(cornerRadius: 1).fill(store.color(of: parent ?? t)).frame(width: 2.5, height: 30)
                VStack(alignment: .leading, spacing: 1) {
                    if let parent { Text("↳ \(parent.title)").font(.system(size: 11)).foregroundStyle(Theme.muted).lineLimit(1) }
                    Text(t.title).font(.system(size: 14.5, weight: .medium)).lineLimit(1)
                    let m = store.meta(t)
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
            Text("↑↓ choose").font(.mono(10.5))
            Text("↩ \(selection == -1 && !trimmed.isEmpty ? "add" : "open")").font(.mono(10.5))
            Text("⌘↩ done").font(.mono(10.5))
            Spacer()
            Text("esc").font(.mono(10.5))
        }
        .foregroundStyle(Theme.faint)
        .padding(.horizontal, 18).padding(.vertical, 9)
        .background(Theme.field.opacity(0.5))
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
        return Array((g.scheduled + g.today).prefix(6))
    }

    private var current: [PTask] { trimmed.isEmpty ? todayTasks : matches }

    private func move(_ d: Int) {
        let lo = canAdd ? -1 : 0, hi = current.count - 1
        guard hi >= lo else { return }
        selection = min(max(selection + d, lo), max(hi, lo))
    }

    private func primary() {
        if selection == -1 {
            guard canAdd else { return }
            let n = store.addBatch(text)
            guard let first = n.first else { return }
            text = ""
            said = n.tasks + n.parts == 1 ? "Added \u{201C}\(first)\u{201D}" : "Added \(n.tasks) task\(n.tasks == 1 ? "" : "s")\(n.parts > 0 ? " and \(n.parts) part\(n.parts == 1 ? "" : "s")" : "")"
            if closeAfterAdding { Task { try? await Task.sleep(for: .milliseconds(700)); onClose() } }
        } else if current.indices.contains(selection) {
            onOpen(current[selection])
        }
    }

    private func tickSelected() {
        guard current.indices.contains(selection) else { return }
        let t = current[selection]
        store.toggle(t.id)
        said = store.isDone(t) ? "Done: \(t.title)" : "Not done: \(t.title)"
    }
}

/// The quick box's window: borderless and see-through, floating over every app and Space, centred
/// in the upper part of the screen, taking typing without bringing its app forward.
final class QuickBoxPanel: NSPanel {
    override var canBecomeKey: Bool { true }

    init<Content: View>(_ content: Content) {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 720, height: 560), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        level = .floating
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        hidesOnDeactivate = false
        isMovableByWindowBackground = true
        let host = NSHostingView(rootView: content.padding(40).frame(maxHeight: .infinity, alignment: .top))
        host.wantsLayer = true
        host.layer?.backgroundColor = .clear
        contentView = host
    }

    func showCentred() {
        if let s = NSScreen.main?.visibleFrame {
            setFrameOrigin(NSPoint(x: s.midX - frame.width / 2, y: s.maxY - frame.height - s.height * 0.12))
        }
        makeKeyAndOrderFront(nil)
        // The field can be made before the box is key (or SwiftUI lays it out a beat later): put the
        // caret in it now, and again once the box has settled, so typing goes straight in.
        focusField()
        for ms in [30, 120, 300] { DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(ms)) { [weak self] in self?.focusField() } }
    }

    override func becomeKey() { super.becomeKey(); focusField() }

    private func focusField() {
        guard isVisible, let field = Self.textField(in: contentView) else { return }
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
