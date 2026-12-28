// The bar at the bottom adds by default: what you type becomes a task when you press Return
// (suggestions above the keyboard, coloured as on the laptop), and things that match it are listed under it, so the same bar
// finds things too. The other mode runs a command (tap it, or type > first).
import SwiftUI

enum SearchMode: String, CaseIterable { case add = "Add or find", command = "Command" }

/// The bar. No autocorrect, spellcheck or capitals. What you type is coloured as the laptop colours
/// it (keywords purple, days green, a class blue and dotted, a due date red): a coloured copy sits
/// under a see-through box, which wraps onto more lines instead of scrolling so the two stay lined
/// up. The mode tabs show under it while it's in use.
struct SearchField: View {
    @Environment(Store.self) private var store
    @Binding var query: String
    @Binding var mode: SearchMode
    var focused: FocusState<Bool>.Binding

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
                Image(systemName: mode == .add ? "plus" : "chevron.right").font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.muted)
                ZStack(alignment: .leading) {
                    colored.font(.system(size: 16)).lineLimit(1...4).allowsHitTesting(false)
                    TextField("", text: $query, axis: .vertical)
                        .font(.system(size: 16))
                        .lineLimit(1...4)
                        .foregroundStyle(.clear)
                        .tint(Theme.accent)
                        .focused(focused)
                        .autocorrectionDisabled(true)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.asciiCapable)
                        .submitLabel(mode == .add ? .done : .go)
                        .onChange(of: query) { _, q in
                            if mode == .add && q == ">" { mode = .command; query = ""; return }
                            // The box wraps, so Return arrives as a new line: take it as Return.
                            if q.contains("\n") { query = q.replacingOccurrences(of: "\n", with: ""); if mode == .add { addNow() } else { goNow() } }
                        }
                        .onSubmit { if mode == .add { addNow() } else { goNow() } }
                }
                if !query.isEmpty || focused.wrappedValue {
                    Button { query = ""; mode = .add; focused.wrappedValue = false } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.faint) }
                        .accessibilityLabel("Clear and close")
                }
            }
            .padding(.horizontal, 14).padding(.vertical, 9)
            .background(Theme.field, in: RoundedRectangle(cornerRadius: 20))
            if focused.wrappedValue || !query.isEmpty || mode != .add {
                // The laptop's mode tabs, small, instead of a big segmented control. Swipe to switch too.
                HStack(spacing: 4) {
                    tab(.add, "plus", "Add or find")
                    tab(.command, "chevron.right", "Command")
                    Spacer()
                }
                .gesture(DragGesture(minimumDistance: 30).onEnded { _ in mode = mode == .add ? .command : .add })
            }
        }
    }

    private func tab(_ m: SearchMode, _ icon: String, _ name: String) -> some View {
        Button { withAnimation(.snappy) { mode = m } } label: {
            Label(name, systemImage: icon).font(.system(size: 13, weight: .medium))
                .foregroundStyle(mode == m ? Theme.ink : Theme.muted)
                .padding(.horizontal, 10).padding(.vertical, 5)
                .background(mode == m ? Theme.field : .clear, in: RoundedRectangle(cornerRadius: 6))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(mode == m ? .isSelected : [])
    }

    /// The typed text in colour, or the placeholder.
    private var colored: Text {
        if query.isEmpty { return Text(mode == .add ? "Add a task, or find one" : "Type a command").foregroundStyle(Theme.faint) }
        guard mode == .add else { return Text(query).foregroundStyle(Theme.ink) }
        let marks = batchMarks(query, store: store).sorted { $0.range.lowerBound < $1.range.lowerBound }
        var out = AttributedString()
        var at = query.startIndex
        func plain(_ r: Range<String.Index>) { var a = AttributedString(String(query[r])); a.foregroundColor = Theme.ink; out += a }
        for m in marks where m.range.lowerBound >= at {
            plain(at..<m.range.lowerBound)
            var a = AttributedString(String(query[m.range]))
            a.foregroundColor = Theme.color(m.kind)
            if m.kind == .cls { a.underlineStyle = Text.LineStyle(pattern: .dot, color: Theme.mkClass) }
            out += a
            at = m.range.upperBound
        }
        plain(at..<query.endIndex)
        return Text(out)
    }

    /// Return on a day typed as a command: go there.
    private func goNow() {
        guard let d = commandDay(query) else { return }
        query = ""; mode = .add; focused.wrappedValue = false
        store.goTo(d)
    }

    /// Add what's typed, and stay in the box for the next one.
    private func addNow() {
        let n = store.addBatch(query)
        guard n.first != nil else { return }
        store.sayAdded(n)
        query = ""
        focused.wrappedValue = true
    }
}

/// A day typed as a command, with or without "go to": "fri", "go to dec 12".
private func commandDay(_ q: String) -> Date? {
    readDay(q.lowercased().replacing(/^\s*go to\s+/, with: ""), Date())
}

/// Under the bar while it's in use: what Return will add and what matches it, or commands.
struct SearchResults: View {
    @Environment(Store.self) private var store
    @Binding var query: String
    @Binding var mode: SearchMode
    var focused: FocusState<Bool>.Binding
    @State private var pickTask = false
    /// The full list of what you can type, opened from "All options" (the laptop's ⌘/).
    @State private var showAll = false

    var body: some View {
        List {
            Group {
                switch mode {
                case .add: addRows
                case .command: commandRows
                }
            }
            // On the sheet itself, not on lighter bands.
            .listRowBackground(Color.clear)
            .listRowSeparatorTint(Theme.line)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .contentMargins(.top, 4, for: .scrollContent)
        .scrollDismissesKeyboard(.interactively)
        // Above the keyboard: what the word being typed could become, coloured by kind, and the
        // keyboard-down button (there's always a way to put it away).
        .safeAreaInset(edge: .bottom, spacing: 0) { if focused.wrappedValue { suggestionBar } }
        .sheet(isPresented: $pickTask) { PomodoroPicker().environment(store).presentationDetents([.medium]) }
    }

    private var suggestionBar: some View {
        HStack(spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    if mode == .add {
                        // Another task, or a part of the last task: once there's something to follow.
                        if !query.trimmingCharacters(in: .whitespaces).isEmpty {
                            ForEach([("+", "task"), ("→", "part")], id: \.0) { sep, name in
                                Button { addSeparator(sep) } label: {
                                    HStack(spacing: 4) {
                                        Text(sep).font(.mono(14, .semibold)).foregroundStyle(Theme.accentInk)
                                        Text(name).font(.system(size: 12.5, weight: .medium)).foregroundStyle(Theme.ink)
                                    }
                                    .padding(.horizontal, 10).padding(.vertical, 6)
                                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Theme.accentInk.opacity(0.5)))
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(name == "task" ? "Add another task" : "Add a part to the last task")
                            }
                            Rectangle().fill(Theme.line).frame(width: 1, height: 20)
                        }
                        ForEach(suggest(query, store: store), id: \.self) { s in
                            Button { query = applySuggestion(query, s) } label: {
                                HStack(spacing: 5) {
                                    Text(s.insert).font(.mono(13, .medium)).foregroundStyle(Theme.color(s.kind))
                                    Text(s.detail).font(.system(size: 12)).foregroundStyle(Theme.muted)
                                }
                                .lineLimit(1)
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(Theme.field, in: RoundedRectangle(cornerRadius: 8))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.leading, 16)
            }
            HideKeyboardButton().font(.system(size: 16)).foregroundStyle(Theme.muted).padding(.trailing, 16)
        }
        .frame(height: 44)
        .background(.bar)
    }

    /// Empty: what you can type. Typing: the task Return will add as the laptop's chips, a few more
    /// things to try, then what already matches it (tap one to open it).
    @ViewBuilder private var addRows: some View {
        let q = query.trimmingCharacters(in: .whitespaces)
        if q.isEmpty || showAll {
            Section {
                cheat("Class", store.activeCourses.map(\.alias), .cls)
                cheat("Space", store.activeSpaces.map { "#" + $0.tag }, .space)
                cheat("Do", ["do fri", "do mon to wed", "fri 7pm", "3:30pm"], .when)
                cheat("Due", ["due tue", "due fri 5pm"], .due)
                cheat("How long", ["for 30m", "for 2h"], .length)
                cheat("Repeats", ["every day", "every 3 days"], .repeats)
                cheat("Title as typed", ["\"Weekly review\""], .quote)
            } header: {
                HStack {
                    SmallLabel("You can type")
                    Spacer()
                    if !q.isEmpty { Button("Hide") { showAll = false }.font(.system(size: 13)).foregroundStyle(Theme.accentInk) }
                }
            }
            if q.isEmpty {
                Section { Button { mode = .command } label: { Label("Run a command (or type > first)", systemImage: "chevron.right").font(.system(size: 15)).foregroundStyle(Theme.ink) } }
            }
        }
        if !q.isEmpty {
            let batch = splitBatch(query)
            let p = parseQuickAdd(batch.count > 1 ? batch.last!.text : query, store: store)
            Section {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        let nt = batch.filter { !$0.child }.count, np = batch.count - nt
                        SmallLabel(batch.count > 1 ? "Will add \(nt) task\(nt == 1 ? "" : "s")" + (np > 0 ? ", \(np) part\(np == 1 ? "" : "s")" : "") : "Will add")
                        Spacer()
                        Button { addNow(p) } label: { Text(batch.count > 1 ? "Add all" : "Add").font(.system(size: 13, weight: .semibold)).padding(.horizontal, 4) }
                            .buttonStyle(.borderedProminent).controlSize(.small).tint(Theme.btn).disabled(batch.isEmpty || p.title.isEmpty)
                            // The laptop's ⌘↵: hold Add to add and open the task.
                            .contextMenu {
                                Button { addNow(p, open: true) } label: { Label(batch.count > 1 ? "Add all and open the first" : "Add and open", systemImage: "arrow.up.forward.square") }
                            }
                    }
                    if batch.count > 1 { BatchPreview(items: batch) } else {
                    Flow(spacing: 6) {
                        if p.event { QAChip(text: p.recurrence != nil ? "Routine" : "Event", style: .filled(Theme.mkClass)) }
                        if p.title.isEmpty { QAChip(text: "Title needed", style: .needed) }
                        else { Text(p.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.ink).padding(.vertical, 4).padding(.trailing, 4) }
                        if let c = store.course(p.courseId) { QAChip(text: c.name, style: .filled(Theme.mkClass)) }
                        else if let sp = store.space(p.spaceId) { QAChip(text: sp.name, style: .filled(Theme.mkClass)) }
                        if let d = p.doDate { QAChip(text: "Do \(doLabel(d).lowercased())" + (p.doEnd.map { " – \(fmtDay($0))" } ?? ""), style: .outline(Theme.accentInk)) }
                        if let t = p.firstStart { QAChip(text: "at \(fmtTime(t))", style: .outline(Theme.accentInk)) }
                        if let d = p.due { QAChip(text: "Due \(fmtDay(d))" + (p.dueHasTime ? " \(fmtTime(d))" : ""), style: .outline(Theme.dueInk)) }
                        if let e = p.estimate { QAChip(text: "~\(fmtMinutes(e))", style: .outline(Theme.accentInk)) }
                        if let r = p.repeats { QAChip(text: r, style: .outline(Theme.accentInk)) }
                    }
                    }
                }
                .padding(14)
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
                .contentShape(Rectangle())
                .onTapGesture { addNow(p) }
                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                .listRowSeparator(.hidden)
                // The laptop's "Also:" line: a few things not used yet, then every option.
                if !showAll {
                    let also: [(String, MarkKind, Bool)] = [("due tue 5pm", .due, p.due == nil), ("every mon wed", .repeats, p.repeats == nil), ("for 1h", .length, p.estimate == nil),
                                ("#" + (store.activeSpaces.first?.tag ?? "space"), .space, p.spaceId == nil), ("\"quoted title\"", .quote, true)].filter { $0.2 }
                    Flow(spacing: 6) {
                        Text("Also:").font(.system(size: 13)).foregroundStyle(Theme.muted).padding(.vertical, 5)
                        ForEach(also, id: \.0) { a in
                            Button { insert(a.0) } label: {
                                Text(a.0).font(.mono(12.5)).foregroundStyle(Theme.color(a.1))
                                    .padding(.horizontal, 8).padding(.vertical, 4)
                                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.line))
                            }
                            .buttonStyle(.plain)
                        }
                        Button("All options") { showAll = true }.font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.accentInk).padding(.vertical, 5)
                    }
                    .listRowInsets(EdgeInsets(top: 2, leading: 16, bottom: 8, trailing: 16))
                    .listRowSeparator(.hidden)
                    // The laptop's footer: Return adds, ⌘↵ adds and opens, Tab completes.
                    Text("Return adds · hold Add to add and open · tap a suggestion to complete · + task, → part")
                        .font(.system(size: 12)).foregroundStyle(Theme.faint)
                        .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 8, trailing: 16))
                        .listRowSeparator(.hidden)
                }
            }
            // Match on the title part, so "read ch 3 do fri wr39" still finds "Read ch. 3"; with no
            // title left (just "wr39"), match what was typed.
            let term = p.title.isEmpty ? q : p.title
            let found = store.find(term)
            if !found.open.isEmpty { Section(header: SmallLabel("Already there")) { ForEach(found.open) { t in Button { go { store.openTask = t.id } } label: { row(t.title, store.meta(t)) } } } }
            // A class opens its next meeting, an event its next date, on the calendar.
            if !found.classes.isEmpty { Section(header: SmallLabel("Classes")) { ForEach(found.classes) { c in Button { go { store.showClass(c) } } label: { row(c.name, "\(store.space(c.spaceId)?.name ?? "") · \(c.alias)") } } } }
            if !found.events.isEmpty { Section(header: SmallLabel("Events")) { ForEach(found.events) { e in Button { go { store.showEvent(e) } } label: { row(e.title, "\(e.rrule == nil ? fmtDay(e.start) : repeatWords(e.rrule, from: e.start)) · \(fmtTime(e.start))") } } } }
            if !found.finished.isEmpty { Section(header: SmallLabel("Finished")) { ForEach(found.finished) { t in Button { go { store.openTask = t.id } } label: { row(t.title, store.finishedMeta(t), done: true) } } } }
        }
    }

    private func addNow(_ p: Parsed, open: Bool = false) {
        let n = store.addBatch(query, open: open)
        guard n.first != nil else { return }
        store.sayAdded(n); query = ""; showAll = false; focused.wrappedValue = !open
    }

    /// " + " or " → " at the end of the line, for the keyboard chips.
    private func addSeparator(_ sep: String) {
        query = query.trimmingCharacters(in: .whitespaces) + " \(sep) "
        focused.wrappedValue = true
    }

    private func insert(_ s: String) { query += (query.isEmpty || query.hasSuffix(" ") ? "" : " ") + s + " "; focused.wrappedValue = true }

    @ViewBuilder private var commandRows: some View {
        let all: [(String, String, () -> Void)] = [
            ("Go to today", "calendar", { store.day = startOfDay(Date()); store.weekView = false; store.tab = 0 }),
            ("Go to date…", "arrow.right", { store.openMonth() }),
            ("Week view", "calendar.day.timeline.left", { store.weekView = true; store.tab = 0 }),
            ("Start pomodoro on…", "timer", { pickTask = true }),
            ("My week", "repeat", { store.showRoutine = true; store.showMore = true }),
            ("Add class…", "book", { store.say("Add class asks its questions here (not in the prototype yet)") }),
            ("Add event…", "calendar.badge.plus", { store.newEventAt = nil; store.showMore = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { store.showNewEvent = true } }),
            ("Settings", "gearshape", { store.showMore = true }),
        ]
        let q = query.lowercased()
        // A day typed: straight there.
        if let d = commandDay(query) {
            Section(header: SmallLabel("Go to")) {
                Button { done(); store.goTo(d) } label: { Label(fmtGoTo(d), systemImage: "arrow.right") }
            }
        }
        let found = all.filter { q.isEmpty || $0.0.lowercased().contains(q) || ($0.0 == "My week" && "routine focus hours repeating tasks".contains(q)) }
        if !found.isEmpty {
            Section(header: SmallLabel(q.isEmpty ? "Commands" : "Matching")) {
                ForEach(found, id: \.0) { c in
                    Button { c.2(); if c.0 != "Start pomodoro on…" { done() } } label: { Label(c.0, systemImage: c.1) }
                }
            }
        }
    }

    /// Leaves search for what was tapped. From More's search, More closes first: a sheet can't open
    /// over the calendar while it's up.
    private func go(_ open: @escaping () -> Void) {
        done()
        guard store.showMore else { open(); return }
        store.showMore = false
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6, execute: open)
    }

    private func row(_ title: String, _ sub: String, done: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) { Text(title).strikethrough(done).foregroundStyle(done ? Theme.faint : Theme.ink); Text(sub).font(.system(size: 12.5)).foregroundStyle(Theme.muted) }
    }

    private func cheat(_ label: String, _ items: [String], _ kind: MarkKind) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.ink)
            Flow(spacing: 6) {
                ForEach(items, id: \.self) { s in
                    Button { insert(s) } label: {
                        Text(s).font(.mono(12.5)).foregroundStyle(Theme.color(kind))
                            .padding(.horizontal, 8).padding(.vertical, 4)
                            .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.line))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(.vertical, 2)
    }

    private func done() { query = ""; mode = .add; focused.wrappedValue = false }
}

/// Pick a task to start a pomodoro on.
struct PomodoroPicker: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List(store.groups().today + store.groups().scheduled) { t in
                Button { store.start(t.id); dismiss() } label: { Label(t.title, systemImage: "play.fill") }
            }
            .navigationTitle("Start pomodoro on")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

/// Search from pages without the Today sheet (More): the same box and results, full screen.
struct SearchScreen: View {
    @State private var query = ""
    @State private var mode: SearchMode = .add
    @FocusState private var focused: Bool
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                SearchField(query: $query, mode: $mode, focused: $focused).padding(.horizontal).padding(.bottom, 8)
                SearchResults(query: $query, mode: $mode, focused: $focused)
            }
            .onAppear { focused = true }
        }
    }
}

// MARK: Several at once

/// One piece of a batch line: " + " starts another task, " -> " or " → " adds a part to the last
/// task before it ("a -> b -> c + d -> e" is a with b and c, and d with e). As `src/lib/batch.ts`.
/// The batch preview under the bar: each task, its parts indented under it.
struct BatchPreview: View {
    @Environment(Store.self) private var store
    let items: [BatchItem]
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                let p = parseQuickAdd(item.text, store: store)
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    if item.child { Text("↳").font(.system(size: 14)).foregroundStyle(Theme.faint) }
                    Text(p.title.isEmpty ? "Title needed" : p.title)
                        .font(.system(size: item.child ? 14.5 : 16, weight: item.child ? .regular : .semibold))
                        .italic(p.title.isEmpty)
                        .foregroundStyle(p.title.isEmpty ? Theme.faint : Theme.ink)
                    let extras = [store.course(p.courseId)?.alias ?? store.space(p.spaceId)?.name,
                                  p.event ? (p.recurrence != nil ? "routine" : "event") : nil,
                                  p.doDate.map { "do " + doLabel($0).lowercased() + (p.firstStart.map { " " + fmtTime($0) } ?? "") },
                                  p.due.map { "due " + fmtDay($0) },
                                  p.estimate.map { fmtMinutes($0) }].compactMap { $0 }
                    if !extras.isEmpty { Text(extras.joined(separator: " · ")).font(.system(size: 12.5)).foregroundStyle(Theme.muted).lineLimit(1) }
                }
                .padding(.leading, item.child ? 14 : 0)
            }
        }
    }
}
