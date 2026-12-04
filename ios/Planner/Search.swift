// Search, as on the laptop, with three modes switched by tapping (typing + or > first works too):
// find things, add a task (with suggestions above the keyboard), or run a command.
import SwiftUI

enum SearchMode: String, CaseIterable { case search = "Search", add = "Add", command = "Command" }

/// The search box with its + button (straight into Add). No autocorrect, spellcheck or capitals.
struct SearchField: View {
    @Environment(Store.self) private var store
    @Binding var query: String
    @Binding var mode: SearchMode
    var focused: FocusState<Bool>.Binding

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                HStack {
                    Image(systemName: mode == .add ? "plus" : mode == .command ? "chevron.right" : "magnifyingglass").foregroundStyle(.secondary)
                    TextField(mode == .add ? "read ch 3 do fri for 1h wr39" : mode == .command ? "Type a command" : "Search", text: $query)
                        .focused(focused)
                        .autocorrectionDisabled(true)
                        .textInputAutocapitalization(.never)
                        .submitLabel(mode == .add ? .done : .search)
                        .onChange(of: query) { _, q in
                            if mode == .search && q == "+" { mode = .add; query = "" }
                            if mode == .search && q == ">" { mode = .command; query = "" }
                        }
                        .onSubmit { if mode == .add { addNow() } }
                    if !query.isEmpty || focused.wrappedValue {
                        Button { query = ""; mode = .search; focused.wrappedValue = false } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                    }
                }
                .padding(.horizontal, 10).padding(.vertical, 8)
                .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                if !focused.wrappedValue && query.isEmpty {
                    Button { mode = .add; focused.wrappedValue = true } label: { Image(systemName: "plus").font(.headline).frame(width: 36, height: 36) }
                        .buttonStyle(.borderedProminent).clipShape(Circle()).accessibilityLabel("Add a task")
                }
            }
            if focused.wrappedValue || !query.isEmpty || mode != .search {
                Picker("Mode", selection: $mode) {
                    Label("Search", systemImage: "magnifyingglass").tag(SearchMode.search)
                    Label("Add", systemImage: "plus").tag(SearchMode.add)
                    Label("Command", systemImage: "chevron.right").tag(SearchMode.command)
                }
                .pickerStyle(.segmented)
                // Swipe the box sideways to change mode.
                .gesture(DragGesture(minimumDistance: 30).onEnded { v in
                    let all = SearchMode.allCases
                    let i = all.firstIndex(of: mode)!
                    mode = all[(i + (v.translation.width < 0 ? 1 : 2)) % 3]
                })
            }
        }
        .toolbar {
            if focused.wrappedValue && mode == .add {
                ToolbarItemGroup(placement: .keyboard) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack {
                            ForEach(suggest(query, store: store), id: \.self) { s in
                                Button { query = applySuggestion(query, s) } label: {
                                    VStack(alignment: .leading, spacing: 0) { Text(s.insert).font(.subheadline.monospaced()); Text(s.detail).font(.caption2).foregroundStyle(.secondary) }
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                    }
                }
            }
        }
    }

    private func addNow() {
        let p = parseQuickAdd(query, store: store)
        guard !p.title.isEmpty else { return }
        store.add(p)
        store.say("Added \(p.title)")
        query = ""
    }
}

/// Under the box while searching: results, the Add preview and cheat sheet, or commands.
struct SearchResults: View {
    @Environment(Store.self) private var store
    @Binding var query: String
    @Binding var mode: SearchMode
    var focused: FocusState<Bool>.Binding
    @State private var pickTask = false

    var body: some View {
        List {
            switch mode {
            case .search: searchRows
            case .add: addRows
            case .command: commandRows
            }
        }
        .listStyle(.plain)
        .scrollDismissesKeyboard(.interactively)
        .sheet(isPresented: $pickTask) { PomodoroPicker().environment(store).presentationDetents([.medium]) }
    }

    @ViewBuilder private var searchRows: some View {
        let q = query.trimmingCharacters(in: .whitespaces)
        if q.isEmpty {
            Section("Start here") {
                Button { mode = .add } label: { Label("Add a task", systemImage: "plus") }
                Button { mode = .command } label: { Label("Run a command", systemImage: "chevron.right") }
            }
        } else {
            let tasks = store.tasks.filter { $0.title.localizedStandardContains(q) || $0.notes.localizedStandardContains(q) }
            let classes = store.courses.filter { $0.name.localizedStandardContains(q) || $0.alias.localizedStandardContains(q) }
            let events = store.events.filter { $0.title.localizedStandardContains(q) && !$0.isClass }
            if !tasks.isEmpty { Section("Tasks") { ForEach(tasks) { t in Button { store.openTask = t.id; done() } label: { row(t.title, store.meta(t)) } } } }
            if !classes.isEmpty { Section("Classes") { ForEach(classes) { c in row(c.name, "\(store.space(c.spaceId)?.name ?? "") · \(c.alias)") } } }
            if !events.isEmpty { Section("Events") { ForEach(events) { e in row(e.title, "\(fmtDay(e.start)) · \(fmtTime(e.start))") } } }
            Section("Commands") {
                Button { mode = .add } label: { Label("Add a task: \(q)", systemImage: "plus") }
            }
        }
    }

    @ViewBuilder private var addRows: some View {
        if query.isEmpty {
            Section("You can type") {
                cheat("Class", store.courses.map(\.alias))
                cheat("Space", store.spaces.map { "#" + $0.tag })
                cheat("Do", ["do fri", "do mon to wed", "fri 7pm"])
                cheat("Due", ["due tue", "due fri 5pm"])
                cheat("How long", ["for 30m", "for 2h"])
                cheat("Repeats", ["every day", "every 3 days"])
                cheat("Title as typed", ["\"Weekly review\""])
            }
        } else {
            let p = parseQuickAdd(query, store: store)
            Section("Will add") {
                VStack(alignment: .leading, spacing: 6) {
                    Text(p.title.isEmpty ? "Title needed" : p.title).font(.headline).foregroundStyle(p.title.isEmpty ? .secondary : .primary)
                    let chips = [store.course(p.courseId)?.name ?? store.space(p.spaceId)?.name, p.doDate.map { "Do \(doLabel($0))" + (p.doEnd.map { " – \(fmtDay($0))" } ?? "") },
                                 p.blockStart.map { "at \(fmtTime($0))" }, p.due.map { "Due \(fmtDay($0))" }, p.estimate.map { "~\(fmtMinutes($0))" }, p.repeats].compactMap { $0 }
                    if !chips.isEmpty { Text(chips.joined(separator: " · ")).font(.subheadline).foregroundStyle(.secondary) }
                }
                Button("Add task") {
                    guard !p.title.isEmpty else { return }
                    store.add(p); store.say("Added \(p.title)"); query = ""
                }
                .disabled(p.title.isEmpty)
            }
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
        Section(q.isEmpty ? "Commands" : "Matching") {
            ForEach(all.filter { q.isEmpty || $0.0.lowercased().contains(q) }, id: \.0) { c in
                Button { c.2(); if c.0 != "Start pomodoro on…" { done() } } label: { Label(c.0, systemImage: c.1) }
            }
        }
    }

    private func row(_ title: String, _ sub: String) -> some View {
        VStack(alignment: .leading, spacing: 2) { Text(title).foregroundStyle(.primary); Text(sub).font(.caption).foregroundStyle(.secondary) }
    }

    private func cheat(_ label: String, _ items: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption).foregroundStyle(.secondary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack { ForEach(items, id: \.self) { s in Button(s) { query += (query.isEmpty || query.hasSuffix(" ") ? "" : " ") + s + " "; focused.wrappedValue = true }.buttonStyle(.bordered).font(.caption.monospaced()) } }
            }
        }
    }

    private func done() { query = ""; mode = .search; focused.wrappedValue = false }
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
    @State private var mode: SearchMode = .search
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
