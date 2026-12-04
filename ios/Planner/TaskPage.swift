// The task page: a sheet over everything (swipe down to go back). Schedule works like the web's
// Schedule row: one day, several days, repeats or no day, how long, and its time blocks.
import SwiftUI

enum ScheduleKind: String, CaseIterable { case one = "One day", span = "Several", repeats = "Repeats", none = "No day" }

struct TaskPage: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var newSub = ""
    @State private var blockTime = Date()

    var body: some View {
        NavigationStack {
            if let t = store.task(id) {
                Form {
                    Section {
                        TextField("Title", text: bind(\.title), axis: .vertical).font(.title2.weight(.semibold))
                        if let p = store.task(t.parentId) {
                            Button { store.openTask = p.id } label: { Label("Subtask of \(p.title)", systemImage: "arrow.turn.down.right") }.font(.footnote)
                        }
                    } header: { Text([store.space(t.spaceId)?.name, store.course(t.courseId)?.name].compactMap { $0 }.joined(separator: " › ")) }

                    Section {
                        Picker("Space", selection: bind(\.spaceId)) {
                            Text("None").tag(String?.none)
                            ForEach(store.spaces) { Text($0.name).tag(Optional($0.id)) }
                        }
                        Picker("Class", selection: bind(\.courseId)) {
                            Text("None").tag(String?.none)
                            ForEach(store.courses.filter { t.spaceId == nil || $0.spaceId == t.spaceId }) { Text($0.name).tag(Optional($0.id)) }
                        }
                    }

                    schedule(t)

                    Section("Due") {
                        Toggle("Has a due date", isOn: Binding(get: { t.due != nil }, set: { on in store.update(id) { $0.due = on ? at(addDays(Date(), 1), 1439) : nil } }))
                        if t.due != nil { DatePicker("Due", selection: Binding(get: { t.due ?? Date() }, set: { v in store.update(id) { $0.due = v } })) }
                    }

                    Section("Status") {
                        if t.done {
                            Button("Reopen") { store.toggle(id) }
                        } else if t.isMultiDay, let sd = t.spanDay(Date()) {
                            Text(sd.n == sd.of ? "Last day" : "Day \(sd.n) of \(sd.of) · \(t.daysDone.count) done").foregroundStyle(.secondary)
                            if sd.n < sd.of { Button(t.doneOn(Date()) ? "Not done today" : "Done for today") { store.toggle(id) } }
                            Button("Finish task") { store.update(id) { $0.done = true }; store.say("Done: \(t.title)") }
                        } else {
                            Button(t.repeats != nil ? "Done for today" : "Mark done") { store.toggle(id) }
                        }
                    }

                    if t.parentId == nil {
                        Section("Subtasks \(store.subtasks(id).filter(\.done).count) of \(store.subtasks(id).count)") {
                            ForEach(store.subtasks(id)) { k in
                                HStack { CheckButton(task: k); Text(k.title).strikethrough(k.done).foregroundStyle(k.done ? .secondary : .primary) }
                            }
                            TextField("Add a subtask…", text: $newSub)
                                .autocorrectionDisabled().textInputAutocapitalization(.never)
                                .onSubmit { let p = parseQuickAdd(newSub, store: store); if !p.title.isEmpty { store.add(p, parent: id) }; newSub = "" }
                        }
                    }

                    Section("Notes") {
                        NavigationLink { NotesEditor(id: id) } label: {
                            Text(t.notes.isEmpty ? "Add notes…" : t.notes).lineLimit(6).foregroundStyle(t.notes.isEmpty ? .secondary : .primary)
                        }
                    }

                    Section {
                        Button("Delete task", role: .destructive) { store.delete(id); dismiss() }
                    }
                }
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) { Button("Close") { dismiss() } }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { store.start(id); dismiss() } label: { Label("Start", systemImage: "play.fill") }.buttonStyle(.borderedProminent)
                    }
                }
            } else {
                Text("This task was deleted.").foregroundStyle(.secondary)
            }
        }
    }

    // MARK: Schedule

    @ViewBuilder private func schedule(_ t: PTask) -> some View {
        let kind: ScheduleKind = t.repeats != nil ? .repeats : t.isMultiDay ? .span : t.doDate != nil ? .one : .none
        Section("Schedule") {
            Picker("Kind", selection: Binding(get: { kind }, set: { setKind($0, t) })) {
                ForEach(ScheduleKind.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            switch kind {
            case .one:
                DatePicker("Day", selection: dateBind(\.doDate), displayedComponents: .date)
            case .span:
                DatePicker("First day", selection: dateBind(\.doDate), displayedComponents: .date)
                DatePicker("Last day", selection: dateBind(\.doEnd), in: (t.doDate ?? Date())..., displayedComponents: .date)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        ForEach(0...daysBetween(t.doDate!, t.doEnd!), id: \.self) { i in
                            let d = addDays(startOfDay(t.doDate!), i)
                            let ok = t.daysDone.contains(d)
                            let missed = !ok && d < startOfDay(Date())
                            Button { store.update(id) { if ok { $0.daysDone.remove(d) } else { $0.daysDone.insert(d) } } } label: {
                                Text(fmtWeekday(d) + (ok ? " ✓" : "")).font(.caption.monospaced()).foregroundStyle(missed ? Color.red : ok ? Color.green : Color.primary)
                            }
                            .buttonStyle(.bordered).disabled(d > startOfDay(Date()))
                        }
                    }
                }
            case .repeats:
                Picker("Repeats", selection: bind(\.repeats)) {
                    ForEach(["Every day", "Every 3 days", "3 days after done", "Every Mon, Wed, Fri", "Weekly"], id: \.self) { Text($0).tag(Optional($0)) }
                }
                DatePicker("Next", selection: dateBind(\.doDate), displayedComponents: .date)
            case .none:
                Text(t.due != nil ? "Waits in Needs a day" : "Waits in the Inbox").foregroundStyle(.secondary)
            }
            Picker("How long", selection: bind(\.estimate)) {
                Text("Not set").tag(Int?.none)
                ForEach([15, 30, 45, 60, 90, 120, 180], id: \.self) { Text(fmtMinutes($0)).tag(Optional($0)) }
            }
        }
        Section("Time blocks") {
            ForEach(store.blocks(of: id)) { b in
                HStack {
                    Button { store.tickBlock(b.id) } label: { Image(systemName: b.done ? "checkmark.square.fill" : "square").foregroundStyle(b.done ? .green : .secondary) }.buttonStyle(.plain)
                    Text("\(doLabel(b.start)) · \(fmtTime(b.start))–\(fmtTime(b.end))").strikethrough(b.done).foregroundStyle(b.done ? .secondary : .primary)
                }
                .swipeActions { Button(role: .destructive) { store.removeBlock(b.id) } label: { Label("Remove", systemImage: "trash") } }
            }
            HStack {
                DatePicker("New block", selection: $blockTime)
                Button("Add") { store.addBlock(id, start: blockTime) }.buttonStyle(.bordered)
            }
        }
    }

    private func setKind(_ k: ScheduleKind, _ t: PTask) {
        store.update(id) { t in
            switch k {
            case .one: t.repeats = nil; t.doEnd = nil; t.doDate = t.doDate ?? startOfDay(Date())
            case .span: t.repeats = nil; let s = t.doDate ?? startOfDay(Date()); t.doDate = s; t.doEnd = t.doEnd ?? addDays(s, 2)
            case .repeats: t.doEnd = nil; t.repeats = t.repeats ?? "Every day"; t.doDate = t.doDate ?? startOfDay(Date())
            case .none: t.repeats = nil; t.doDate = nil; t.doEnd = nil
            }
        }
    }

    private func bind<T>(_ kp: WritableKeyPath<PTask, T>) -> Binding<T> {
        Binding(get: { store.task(id)![keyPath: kp] }, set: { v in store.update(id) { $0[keyPath: kp] = v } })
    }
    private func dateBind(_ kp: WritableKeyPath<PTask, Date?>) -> Binding<Date> {
        Binding(get: { store.task(id)?[keyPath: kp] ?? Date() }, set: { v in store.update(id) { $0[keyPath: kp] = startOfDay(v) } })
    }
}

/// Editing notes, with a formatting bar above the keyboard (like Notes or Notion). Spellcheck stays on here.
struct NotesEditor: View {
    @Environment(Store.self) private var store
    let id: String
    @State private var text = ""
    @State private var selection: TextSelection?
    @State private var linking = false
    @FocusState private var focused: Bool

    var body: some View {
        TextEditor(text: $text, selection: $selection)
            .focused($focused)
            .padding(.horizontal, 12)
            .navigationTitle(store.task(id)?.title ?? "Notes")
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { text = store.task(id)?.notes ?? ""; focused = true }
            .onChange(of: text) { _, v in store.update(id) { $0.notes = v } }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("Done") { focused = false } }
                ToolbarItemGroup(placement: .keyboard) {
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
                    Button { focused = false } label: { Image(systemName: "keyboard.chevron.compact.down") }
                }
            }
            .sheet(isPresented: $linking) {
                NavigationStack {
                    List(store.tasks.filter { $0.id != id }) { t in
                        Button(t.title) { insert("[[\(t.title)]] "); linking = false }
                    }
                    .navigationTitle("Link a task").navigationBarTitleDisplayMode(.inline)
                }
                .presentationDetents([.medium])
            }
    }

    private var caret: String.Index {
        if case .selection(let r) = selection?.indices { return r.lowerBound }
        return text.endIndex
    }

    private func insert(_ s: String) {
        let i = caret
        text.insert(contentsOf: s, at: i)
        selection = nil
    }

    /// Put a marker at the start of the caret's line (replacing an existing one).
    private func prefixLine(_ marker: String) {
        let i = caret
        let lineStart = text[..<i].lastIndex(of: "\n").map { text.index(after: $0) } ?? text.startIndex
        var line = text[lineStart...].prefix { $0 != "\n" }
        for m in ["# ", "## ", "☐ ", "☑ ", "• ", "> "] where line.hasPrefix(m) { line = line.dropFirst(m.count); break }
        let end = text[lineStart...].firstIndex(of: "\n") ?? text.endIndex
        text.replaceSubrange(lineStart..<end, with: marker + line)
        selection = nil
    }

    private func wrap(_ mark: String) {
        if case .selection(let r) = selection?.indices, !r.isEmpty {
            let inner = String(text[r])
            text.replaceSubrange(r, with: mark + inner + mark)
        } else { insert(mark + mark) }
        selection = nil
    }
}
