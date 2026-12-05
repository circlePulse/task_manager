// The task page, laid out like the laptop's: a title, a table of properties that open in place
// (Schedule opens to a month calendar, how long and its time blocks), the status buttons,
// subtasks, and the notes written right on the page, with a formatting bar above the keyboard.
import SwiftUI

enum ScheduleKind: String, CaseIterable { case one = "One day", span = "Several", repeats = "Repeats", none = "None" }
private enum Prop: Hashable { case space, course, schedule, due }

struct TaskPage: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var open: Prop?
    @State private var newSub = ""
    @FocusState private var notesFocused: Bool
    /// The big title has scrolled up under the bar, so the bar shows it small.
    @State private var titleUnderBar = false

    var body: some View {
        if let t = store.task(id) {
            NavigationStack {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            header(t)
                            table(t)
                            status(t)
                            if t.parentId == nil { subtasks(t) }
                            SmallLabel("Notes")
                            NotesField(id: id, focused: $notesFocused).id("notes")
                            Color.clear.frame(height: 200)
                        }
                        .padding(.horizontal, 20).padding(.top, 4)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 64 } action: { _, under in
                        withAnimation(.easeOut(duration: 0.15)) { titleUnderBar = under }
                    }
                    .background(Theme.bg)
                    .onChange(of: notesFocused) { _, f in if f { withAnimation { proxy.scrollTo("notes", anchor: .top) } } }
                }
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { topBar(t) }
                // The title and subtask fields get a keyboard-down button too (the notes have their
                // own bar with one).
                .toolbar {
                    ToolbarItemGroup(placement: .keyboard) {
                        if !notesFocused { Spacer(); HideKeyboardButton() }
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
        ToolbarItem(placement: .topBarTrailing) {
            // An HStack, not a Label: the bar would shrink a Label to its icon.
            Button { store.start(id); dismiss() } label: {
                HStack(spacing: 6) { Image(systemName: "play.fill"); Text("Start") }.font(.system(size: 15, weight: .semibold))
            }
            .buttonStyle(.glassProminent).tint(Theme.btn)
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
                chips(store.spaces.map { ($0.id as String?, $0.name) } + [(nil, "None")], t.spaceId) { v in store.update(id) { $0.spaceId = v; if store.course($0.courseId)?.spaceId != v { $0.courseId = nil } }; open = nil }
            }
            Divider()
            row(.course, "Class", Text(store.course(t.courseId)?.name ?? "None")) {
                chips(store.courses.filter { t.spaceId == nil || $0.spaceId == t.spaceId }.map { ($0.id as String?, $0.name) } + [(nil, "None")], t.courseId) { v in
                    store.update(id) { $0.courseId = v; if let c = store.course(v) { $0.spaceId = c.spaceId } }; open = nil
                }
            }
            Divider()
            row(.schedule, "Schedule", Text(scheduleSummary(t)).lineLimit(2)) { ScheduleEditor(id: id) }
            Divider()
            row(.due, "Due", Text(t.due.map { "\(fmtDay($0)) · \(fmtTime($0))" } ?? "No due date").font(.mono(14)).foregroundStyle(t.due == nil ? Theme.muted : Theme.due)) {
                VStack(alignment: .leading) {
                    Toggle("Has a due date", isOn: Binding(get: { t.due != nil }, set: { on in store.update(id) { $0.due = on ? at(addDays(Date(), 1), 1439) : nil } }))
                    if t.due != nil { DatePicker("Due", selection: Binding(get: { t.due ?? Date() }, set: { v in store.update(id) { $0.due = v } })).datePickerStyle(.graphical) }
                }
            }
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
            } else if t.isMultiDay, let sd = t.spanDay(Date()) {
                if sd.n < sd.of {
                    Button { store.toggle(id) } label: { Label(t.doneOn(Date()) ? "Not done today" : "Done for today", systemImage: "checkmark") }
                        .buttonStyle(.borderedProminent).tint(t.doneOn(Date()) ? Theme.faint : Theme.btn)
                }
                Button("Finish task") { store.update(id) { $0.done = true }; store.say("Done: \(t.title)") }.buttonStyle(.bordered)
                Text(sd.n == sd.of ? "last day" : "day \(sd.n)/\(sd.of)").font(.mono(12)).foregroundStyle(Theme.muted)
            } else {
                Button { store.toggle(id) } label: { Label(t.repeats != nil ? "Done for today" : "Mark done", systemImage: "checkmark") }.buttonStyle(.borderedProminent).tint(Theme.btn)
            }
        }
        // Small, like the laptop's buttons; the page's one big action is Start.
        .font(.system(size: 15, weight: .medium))
        .controlSize(.regular)
    }

    @ViewBuilder private func subtasks(_ t: PTask) -> some View {
        let kids = store.subtasks(id)
        VStack(alignment: .leading, spacing: 8) {
            SmallLabel(kids.isEmpty ? "Subtasks" : "Subtasks · \(kids.filter(\.done).count) of \(kids.count)")
            ForEach(kids) { k in
                HStack { CheckButton(task: k); Text(k.title).strikethrough(k.done).foregroundStyle(k.done ? .secondary : .primary).onTapGesture { store.openTask = k.id } }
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
        if let r = t.repeats { parts.append(r); if let d = t.doDate { parts.append("next \(doLabel(d).lowercased())") } }
        else if t.isMultiDay { parts.append("\(fmtDay(t.doDate!)) – \(fmtDay(t.doEnd!))"); if let sd = t.spanDay(Date()) { parts.append("day \(sd.n)/\(sd.of)") } }
        else if let d = t.doDate { parts.append(fmtDay(d)) } else { parts.append("Not planned") }
        let n = store.blocks(of: t.id).count
        if n > 0 { parts.append("\(n) block\(n > 1 ? "s" : "")") }
        if let e = t.estimate { parts.append(fmtMinutes(e)) }
        return parts.joined(separator: " · ")
    }

    private func bind<T>(_ kp: WritableKeyPath<PTask, T>) -> Binding<T> {
        Binding(get: { store.task(id)![keyPath: kp] }, set: { v in store.update(id) { $0[keyPath: kp] = v } })
    }
}

// MARK: - Schedule editor

/// Opens inside the Schedule row: the kind, a month calendar (tap the first day, then the last, for
/// several days), how long, and the time blocks.
struct ScheduleEditor: View {
    @Environment(Store.self) private var store
    let id: String
    @State private var anchor: Date?
    @State private var month = startOfDay(Date())
    @State private var newBlock = Date()
    /// The kind picked here: stays "Several" while a range is being picked (it's one day in between).
    @State private var chosen: ScheduleKind?

    var body: some View {
        if let t = store.task(id) {
            let actual: ScheduleKind = t.repeats != nil ? .repeats : t.isMultiDay ? .span : t.doDate != nil ? .one : .none
            let kind = chosen == .span && actual == .one ? .span : actual
            VStack(alignment: .leading, spacing: 12) {
                Picker("Kind", selection: Binding(get: { kind }, set: { setKind($0) })) {
                    ForEach(ScheduleKind.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                if kind == .repeats {
                    Picker("Repeats", selection: Binding(get: { t.repeats ?? "Every day" }, set: { v in store.update(id) { $0.repeats = v } })) {
                        // The task's own schedule stays in the list even when it's one the laptop set.
                        let opts = ["Every day", "Every 3 days", "3 days after done", "Every Mon, Wed, Fri", "Weekly"]
                        ForEach(opts + (t.repeats.map { opts.contains($0) ? [] : [$0] } ?? []), id: \.self) { Text($0) }
                    }
                    Toggle("Only show it on the day", isOn: Binding(get: { t.onlyOnDay }, set: { v in store.update(id) { $0.onlyOnDay = v } }))
                        .font(.system(size: 15)).tint(Theme.accent)
                    Text("Keeps it out of Later until its day, for a routine you don't need reminding of.").font(.system(size: 12.5)).foregroundStyle(Theme.muted)
                }
                if kind != .none {
                    MonthGrid(month: $month, task: t, onPick: { pick($0, kind) })
                    if kind == .span { Text(anchor != nil ? "Now tap the last day." : "Tap the first day, then the last. Tap a past day’s ✓ to mark it.").font(.caption).foregroundStyle(.secondary) }
                }
                SmallLabel("How long")
                HStack {
                    ForEach([30, 60, 90, 120, 180], id: \.self) { m in
                        Button(fmtMinutes(m)) { store.update(id) { $0.estimate = $0.estimate == m ? nil : m } }
                            .buttonStyle(.bordered).tint(t.estimate == m ? Theme.accentInk : Theme.muted).controlSize(.small).font(.mono(13, .medium))
                    }
                }
                SmallLabel("Time blocks")
                ForEach(store.blocks(of: id)) { b in
                    HStack {
                        Button { store.tickBlock(b.id) } label: { CheckBox(checked: b.done) }.buttonStyle(.plain)
                        Text("\(fmtWeekday(b.start)) \(cal.component(.day, from: b.start))").font(.system(size: 14)).foregroundStyle(Theme.muted).frame(width: 56, alignment: .leading)
                        Text("\(fmtTime(b.start))–\(fmtTime(b.end))").font(.mono(14)).strikethrough(b.done).foregroundStyle(b.done ? Theme.faint : Theme.ink)
                        Spacer()
                        Button { store.removeBlock(b.id) } label: { Image(systemName: "xmark").foregroundStyle(.secondary) }.buttonStyle(.plain)
                    }
                }
                HStack {
                    DatePicker("Add block", selection: $newBlock).labelsHidden()
                    Button("Add block") { store.addBlock(id, start: newBlock) }.buttonStyle(.bordered).controlSize(.small)
                }
            }
            .onAppear { month = t.doDate ?? startOfDay(Date()); newBlock = at(t.doDate ?? Date(), 15 * 60) }
        }
    }

    /// One day (or a repeat's next day): the day tapped. Several days: the first tap starts a
    /// range, the second sets its last day.
    private func pick(_ d: Date, _ kind: ScheduleKind) {
        switch kind {
        case .one, .none: chosen = .one; store.update(id) { $0.doDate = d; $0.doEnd = nil }
        case .repeats: store.update(id) { $0.doDate = d }
        case .span:
            if let a = anchor {
                anchor = nil
                if d > a { store.update(id) { $0.doDate = a; $0.doEnd = d } } else if d < a { store.update(id) { $0.doDate = d; $0.doEnd = a } }
            } else {
                anchor = d
                store.update(id) { $0.doDate = d; $0.doEnd = nil }
            }
        }
    }

    private func setKind(_ k: ScheduleKind) {
        anchor = nil
        chosen = k
        store.update(id) { t in
            switch k {
            case .one: t.repeats = nil; t.doEnd = nil; t.doDate = t.doDate ?? startOfDay(Date())
            case .span: t.repeats = nil; let s = t.doDate ?? startOfDay(Date()); t.doDate = s; t.doEnd = t.doEnd ?? addDays(s, 2)
            case .repeats: t.doEnd = nil; t.repeats = t.repeats ?? "Every day"; t.doDate = t.doDate ?? startOfDay(Date())
            case .none: t.repeats = nil; t.doDate = nil; t.doEnd = nil
            }
        }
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
        let lead = (cal.component(.weekday, from: first) + 5) % 7 // Monday first
        let count = cal.range(of: .day, in: .month, for: first)!.count
        VStack(spacing: 6) {
            HStack {
                Button { month = cal.date(byAdding: .month, value: -1, to: first)! } label: { Image(systemName: "chevron.left") }
                Spacer(); Text(first.formatted(.dateTime.month(.wide).year())).font(.system(size: 15, weight: .semibold)); Spacer()
                Button { month = cal.date(byAdding: .month, value: 1, to: first)! } label: { Image(systemName: "chevron.right") }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 4) {
                ForEach(["M", "T", "W", "T", "F", "S", "S"].indices, id: \.self) { i in Text(["M", "T", "W", "T", "F", "S", "S"][i]).font(.mono(10, .medium)).foregroundStyle(Theme.faint) }
                ForEach(0..<lead, id: \.self) { _ in Color.clear.frame(height: 34) }
                ForEach(1...count, id: \.self) { n in
                    let d = addDays(first, n - 1)
                    cell(d, n)
                }
            }
        }
    }

    @ViewBuilder private func cell(_ d: Date, _ n: Int) -> some View {
        let inRange = task.isMultiDay && task.onDay(d)
        let picked = !task.isMultiDay && task.doDate.map { sameDay($0, d) } ?? false
        let done = task.isMultiDay && task.daysDone.contains(startOfDay(d))
        let missed = inRange && !done && startOfDay(d) < startOfDay(Date())
        let hasBlock = store.blocks(of: task.id).contains { sameDay($0.start, d) }
        let isDue = task.due.map { sameDay($0, d) } ?? false
        Button { onPick(d) } label: {
            ZStack {
                Text("\(n)").font(.mono(14, picked ? .bold : .regular)).foregroundStyle(picked ? Theme.onAccent : missed ? Theme.due : Theme.ink).strikethrough(missed)
                if done { Image(systemName: "checkmark").font(.system(size: 8, weight: .bold)).foregroundStyle(Theme.accentInk).offset(x: 11, y: -10) }
                if hasBlock { Circle().fill(Theme.accent).frame(width: 4, height: 4).offset(y: 12) }
                if isDue { Image(systemName: "flag.fill").font(.system(size: 7)).foregroundStyle(Theme.due).offset(x: 11, y: 10) }
            }
            .frame(maxWidth: .infinity, minHeight: 34)
            .background(picked ? Theme.accent : inRange ? Theme.accent.opacity(0.18) : .clear, in: RoundedRectangle(cornerRadius: picked ? 17 : 4))
            .overlay(sameDay(d, Date()) && !picked ? RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, lineWidth: 1.5) : nil)
        }
        .buttonStyle(.plain)
        .contextMenu {
            if inRange && startOfDay(d) <= startOfDay(Date()) {
                Button(done ? "Not done that day" : "Done that day") { store.update(task.id) { if done { $0.daysDone.remove(startOfDay(d)) } else { $0.daysDone.insert(startOfDay(d)) } } }
            }
        }
    }
}

// MARK: - Notes

/// The notes, written right on the page. A bar above the keyboard formats the line or selection;
/// typing "/" offers the block menu, as on the laptop. Spellcheck stays on here.
struct NotesField: View {
    @Environment(Store.self) private var store
    let id: String
    var focused: FocusState<Bool>.Binding
    @State private var text = ""
    @State private var selection: TextSelection?
    @State private var linking = false

    var body: some View {
        TextEditor(text: $text, selection: $selection)
            .focused(focused)
            .autocorrectionDisabled(false).textInputAutocapitalization(.sentences)
            .scrollDisabled(true)
            // Written on the page itself, as on the laptop, not in a box.
            .scrollContentBackground(.hidden)
            .padding(.horizontal, -5)
            .frame(minHeight: 160)
            .fixedSize(horizontal: false, vertical: true)
            .overlay(alignment: .topLeading) { if text.isEmpty { Text("Write notes, a checklist, links…").foregroundStyle(.tertiary).padding(.top, 8).padding(.leading, 5).allowsHitTesting(false) } }
            .onAppear { text = store.task(id)?.notes ?? "" }
            .onChange(of: text) { _, v in store.update(id) { $0.notes = v } }
            .toolbar {
                if focused.wrappedValue {
                    ToolbarItemGroup(placement: .keyboard) {
                        if slashTyped {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack {
                                    slash("Heading") { prefixLine("## ") }
                                    slash("Checklist") { prefixLine("☐ ") }
                                    slash("List") { prefixLine("• ") }
                                    slash("Quote") { prefixLine("> ") }
                                    slash("Link a task") { linking = true }
                                }
                            }
                            HideKeyboardButton()
                        } else {
                            Menu {
                                Button("Title") { prefixLine("# ") }
                                Button("Heading") { prefixLine("## ") }
                                Button("Body") { prefixLine("") }
                                Divider()
                                Button("Bold") { wrap("**") }
                                Button("Italic") { wrap("_") }
                                Button("Code") { wrap("`") }
                            } label: { Text("Aa").font(.headline) }
                            Button { prefixLine("☐ ") } label: { Image(systemName: "checklist") }
                            Button { prefixLine("• ") } label: { Image(systemName: "list.bullet") }
                            Button { linking = true } label: { Text("[[ ]]").font(.subheadline.monospaced()) }
                            Button { store.say("Attach a file or photo (not in the prototype yet)") } label: { Image(systemName: "paperclip") }
                            Button { prefixLine("> ") } label: { Image(systemName: "text.quote") }
                            Spacer()
                            Button { focused.wrappedValue = false } label: { Image(systemName: "keyboard.chevron.compact.down") }
                        }
                    }
                }
            }
            .sheet(isPresented: $linking) {
                NavigationStack {
                    List(store.tasks.filter { $0.id != id }) { t in
                        Button(t.title) { removeSlash(); insert("[[\(t.title)]] "); linking = false }
                    }
                    .navigationTitle("Link a task").navigationBarTitleDisplayMode(.inline)
                }
                .presentationDetents([.medium])
            }
    }

    private var caret: String.Index {
        if case .selection(let r) = selection?.indices, r.lowerBound <= text.endIndex { return r.lowerBound }
        return text.endIndex
    }

    /// "/" just typed at the start of a line or after a space.
    private var slashTyped: Bool {
        let i = caret
        guard i > text.startIndex, text[text.index(before: i)] == "/" else { return false }
        let j = text.index(before: i)
        return j == text.startIndex || text[text.index(before: j)] == "\n" || text[text.index(before: j)] == " "
    }

    private func slash(_ name: String, _ run: @escaping () -> Void) -> some View {
        Button(name) { removeSlash(); run() }.buttonStyle(.bordered).controlSize(.small)
    }

    private func removeSlash() {
        let i = caret
        if i > text.startIndex, text[text.index(before: i)] == "/" { text.remove(at: text.index(before: i)) }
        selection = nil
    }

    private func insert(_ s: String) { text.insert(contentsOf: s, at: caret); selection = nil }

    private func prefixLine(_ marker: String) {
        let i = caret
        let lineStart = text[..<i].lastIndex(of: "\n").map { text.index(after: $0) } ?? text.startIndex
        let end = text[lineStart...].firstIndex(of: "\n") ?? text.endIndex
        var line = text[lineStart..<end]
        for m in ["# ", "## ", "☐ ", "☑ ", "• ", "> "] where line.hasPrefix(m) { line = line.dropFirst(m.count); break }
        text.replaceSubrange(lineStart..<end, with: marker + line)
        selection = nil
    }

    private func wrap(_ mark: String) {
        if case .selection(let r) = selection?.indices, !r.isEmpty, r.upperBound <= text.endIndex {
            text.replaceSubrange(r, with: mark + String(text[r]) + mark)
        } else { insert(mark + mark) }
        selection = nil
    }
}
