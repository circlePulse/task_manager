// The bar at the bottom adds by default: what you type becomes a task when you press Return
// (suggestions above the keyboard), and things that match it are listed under it, so the same bar
// finds things too. The other mode runs a command (tap it, or type > first).
import SwiftUI

enum SearchMode: String, CaseIterable { case add = "Add or find", command = "Command" }

/// The bar. No autocorrect, spellcheck or capitals; the mode switch shows while it's in use.
struct SearchField: View {
    @Environment(Store.self) private var store
    @Binding var query: String
    @Binding var mode: SearchMode
    var focused: FocusState<Bool>.Binding

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                HStack {
                    Image(systemName: mode == .add ? "plus" : "chevron.right").foregroundStyle(.secondary)
                    TextField(mode == .add ? "Add a task, or find one" : "Type a command", text: $query)
                        .focused(focused)
                        .autocorrectionDisabled(true)
                        .textInputAutocapitalization(.never)
                        .submitLabel(mode == .add ? .done : .go)
                        .onChange(of: query) { _, q in
                            if mode == .add && q == ">" { mode = .command; query = "" }
                        }
                        .onSubmit { if mode == .add { addNow() } }
                    if !query.isEmpty || focused.wrappedValue {
                        Button { query = ""; mode = .add; focused.wrappedValue = false } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                            .accessibilityLabel("Close")
                    }
                }
                .font(.system(size: 17))
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(Theme.field, in: Capsule())
            }
            if focused.wrappedValue || !query.isEmpty || mode != .add {
                Picker("Mode", selection: $mode) {
                    Label("Add or find", systemImage: "plus").tag(SearchMode.add)
                    Label("Command", systemImage: "chevron.right").tag(SearchMode.command)
                }
                .pickerStyle(.segmented)
                // Swipe the box sideways to change mode.
                .gesture(DragGesture(minimumDistance: 30).onEnded { _ in mode = mode == .add ? .command : .add })
            }
        }
        .toolbar {
            if focused.wrappedValue && mode == .add {
                ToolbarItemGroup(placement: .keyboard) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack {
                            ForEach(suggest(query, store: store), id: \.self) { s in
                                Button { query = applySuggestion(query, s) } label: {
                                    VStack(alignment: .leading, spacing: 0) { Text(s.insert).font(.mono(14, .medium)); Text(s.detail).font(.caption2).foregroundStyle(Theme.muted) }
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                    }
                }
            }
        }
    }

    /// Add what's typed, and stay in the box for the next one.
    private func addNow() {
        let p = parseQuickAdd(query, store: store)
        guard !p.title.isEmpty else { return }
        store.add(p)
        store.say("Added \(p.title)")
        query = ""
        focused.wrappedValue = true
    }
}

/// Under the bar while it's in use: what Return will add and what matches it, or commands.
struct SearchResults: View {
    @Environment(Store.self) private var store
    @Binding var query: String
    @Binding var mode: SearchMode
    var focused: FocusState<Bool>.Binding
    @State private var pickTask = false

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
        .scrollDismissesKeyboard(.interactively)
        .sheet(isPresented: $pickTask) { PomodoroPicker().environment(store).presentationDetents([.medium]) }
    }

    /// Empty: what you can type. Typing: the task Return will add, then what already matches it
    /// (tap one to open it), so finding something is the same box.
    @ViewBuilder private var addRows: some View {
        let q = query.trimmingCharacters(in: .whitespaces)
        if q.isEmpty {
            Section(header: SmallLabel("Type a task, then Return")) {
                cheat("Class", store.courses.map(\.alias))
                cheat("Space", store.spaces.map { "#" + $0.tag })
                cheat("Do", ["do fri", "do mon to wed", "fri 7pm"])
                cheat("Due", ["due tue", "due fri 5pm"])
                cheat("How long", ["for 30m", "for 2h"])
                cheat("Repeats", ["every day", "every 3 days"])
                cheat("Title as typed", ["\"Weekly review\""])
            }
            Section {
                Button { mode = .command } label: { Label("Run a command (or type > first)", systemImage: "chevron.right") }
            }
        } else {
            let p = parseQuickAdd(query, store: store)
            Section(header: SmallLabel("Return adds")) {
                Button {
                    guard !p.title.isEmpty else { return }
                    store.add(p); store.say("Added \(p.title)"); query = ""; focused.wrappedValue = true
                } label: {
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: "plus").font(.system(size: 13, weight: .bold)).foregroundStyle(Theme.onAccent)
                            .frame(width: 22, height: 22).background(p.title.isEmpty ? Theme.faint : Theme.accent, in: RoundedRectangle(cornerRadius: 6))
                        VStack(alignment: .leading, spacing: 3) {
                            Text(p.title.isEmpty ? "Type a title" : p.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(p.title.isEmpty ? Theme.faint : Theme.ink)
                            let chips = [store.course(p.courseId)?.name ?? store.space(p.spaceId)?.name, p.doDate.map { "Do \(doLabel($0))" + (p.doEnd.map { " – \(fmtDay($0))" } ?? "") },
                                         p.blockStart.map { "at \(fmtTime($0))" }, p.due.map { "Due \(fmtDay($0))" }, p.estimate.map { "~\(fmtMinutes($0))" }, p.repeats].compactMap { $0 }
                            if !chips.isEmpty { Text(chips.joined(separator: " · ")).font(.system(size: 12.5)).foregroundStyle(Theme.muted) }
                        }
                    }
                }
                .disabled(p.title.isEmpty)
            }
            // Match on the title part, so "read ch 3 do fri wr39" still finds "Read ch. 3"; with no
            // title left (just "wr39"), match what was typed.
            let term = p.title.isEmpty ? q : p.title
            let tasks = store.tasks.filter { !$0.done && (matches($0.title, term) || matches($0.notes, term)) }
            let classes = store.courses.filter { matches($0.name, term) || matches($0.alias, term) }
            let events = store.events.filter { matches($0.title, term) && !$0.isClass }
            if !tasks.isEmpty { Section(header: SmallLabel("Already there")) { ForEach(tasks.prefix(8)) { t in Button { store.openTask = t.id; done() } label: { row(t.title, store.meta(t)) } } } }
            if !classes.isEmpty { Section(header: SmallLabel("Classes")) { ForEach(classes) { c in row(c.name, "\(store.space(c.spaceId)?.name ?? "") · \(c.alias)") } } }
            if !events.isEmpty { Section(header: SmallLabel("Events")) { ForEach(events) { e in row(e.title, "\(fmtDay(e.start)) · \(fmtTime(e.start))") } } }
        }
    }

    @ViewBuilder private var commandRows: some View {
        let all: [(String, String, () -> Void)] = [
            ("Go to today", "calendar", { store.day = startOfDay(Date()); store.weekView = false; store.tab = 0 }),
            ("Week view", "calendar.day.timeline.left", { store.weekView = true; store.tab = 0 }),
            ("Start pomodoro on…", "timer", { pickTask = true }),
            ("Routine", "repeat", { store.showRoutine = true; store.tab = 2 }),
            ("Add class…", "book", { store.say("Add class asks its questions here (not in the prototype yet)") }),
            ("Add event…", "calendar.badge.plus", { store.say("Add event asks its questions here (not in the prototype yet)") }),
            ("Settings", "gearshape", { store.tab = 2 }),
        ]
        let q = query.lowercased()
        Section(header: SmallLabel(q.isEmpty ? "Commands" : "Matching")) {
            ForEach(all.filter { q.isEmpty || $0.0.lowercased().contains(q) }, id: \.0) { c in
                Button { c.2(); if c.0 != "Start pomodoro on…" { done() } } label: { Label(c.0, systemImage: c.1) }
            }
        }
    }

    /// Every typed word appears in the text, ignoring case, accents and punctuation, so "read ch 3"
    /// finds "Read ch. 3" and "tahara" finds "Ṭahārah".
    private func matches(_ text: String, _ term: String) -> Bool {
        func words(_ s: String) -> String {
            String(s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).map { $0.isLetter || $0.isNumber ? $0 : " " })
        }
        let hay = words(text)
        let needles = words(term).split(separator: " ")
        return !needles.isEmpty && needles.allSatisfy { hay.contains($0) }
    }

    private func row(_ title: String, _ sub: String) -> some View {
        VStack(alignment: .leading, spacing: 2) { Text(title).foregroundStyle(Theme.ink); Text(sub).font(.system(size: 12.5)).foregroundStyle(Theme.muted) }
    }

    private func cheat(_ label: String, _ items: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.ink)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack { ForEach(items, id: \.self) { s in Button(s) { query += (query.isEmpty || query.hasSuffix(" ") ? "" : " ") + s + " "; focused.wrappedValue = true }.buttonStyle(.bordered).font(.mono(12)) } }
            }
        }
    }

    private func done() { query = ""; mode = .add; focused.wrappedValue = false }
}

/// Pick a task to start a pomodoro on.
struct PomodoroPicker: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List(store.groups().today.filter { !$0.doneOn(Date()) } + store.groups().scheduled) { t in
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
