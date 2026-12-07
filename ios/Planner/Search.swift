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
                            if q.contains("\n") { query = q.replacingOccurrences(of: "\n", with: ""); if mode == .add { addNow() } }
                        }
                        .onSubmit { if mode == .add { addNow() } }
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

    /// Add what's typed, and stay in the box for the next one.
    private func addNow() {
        let n = store.addBatch(query)
        guard n.first != nil else { return }
        store.sayAdded(n)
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
                cheat("Class", store.courses.map(\.alias), .cls)
                cheat("Space", store.spaces.map { "#" + $0.tag }, .space)
                cheat("Do", ["do fri", "do mon to wed", "fri 7pm"], .when)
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
                        if p.title.isEmpty { QAChip(text: "Title needed", style: .needed) }
                        else { Text(p.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.ink).padding(.vertical, 4).padding(.trailing, 4) }
                        if let c = store.course(p.courseId) { QAChip(text: c.name, style: .filled(Theme.mkClass)) }
                        else if let sp = store.space(p.spaceId) { QAChip(text: sp.name, style: .filled(Theme.mkClass)) }
                        if let d = p.doDate { QAChip(text: "Do \(doLabel(d).lowercased())" + (p.doEnd.map { " – \(fmtDay($0))" } ?? ""), style: .outline(Theme.accentInk)) }
                        if let t = p.blockStart { QAChip(text: "at \(fmtTime(t))", style: .outline(Theme.accentInk)) }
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
                                ("#" + (store.spaces.first?.tag ?? "space"), .space, p.spaceId == nil), ("\"quoted title\"", .quote, true)].filter { $0.2 }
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
            let tasks = store.tasks.filter { !$0.done && (matches($0.title, term) || matches($0.notes, term)) }
            let classes = store.courses.filter { matches($0.name, term) || matches($0.alias, term) }
            let events = store.events.filter { matches($0.title, term) && !$0.isClass }
            if !tasks.isEmpty { Section(header: SmallLabel("Already there")) { ForEach(tasks.prefix(8)) { t in Button { store.openTask = t.id; done() } label: { row(t.title, store.meta(t)) } } } }
            if !classes.isEmpty { Section(header: SmallLabel("Classes")) { ForEach(classes) { c in row(c.name, "\(store.space(c.spaceId)?.name ?? "") · \(c.alias)") } } }
            if !events.isEmpty { Section(header: SmallLabel("Events")) { ForEach(events) { e in row(e.title, "\(fmtDay(e.start)) · \(fmtTime(e.start))") } } }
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
            ("Week view", "calendar.day.timeline.left", { store.weekView = true; store.tab = 0 }),
            ("Start pomodoro on…", "timer", { pickTask = true }),
            ("Routine", "repeat", { store.showRoutine = true; store.showMore = true }),
            ("Add class…", "book", { store.say("Add class asks its questions here (not in the prototype yet)") }),
            ("Add event…", "calendar.badge.plus", { store.newEventAt = nil; store.showMore = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { store.showNewEvent = true } }),
            ("Settings", "gearshape", { store.showMore = true }),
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
struct BatchItem: Equatable { let text: String; let child: Bool }

func splitBatch(_ input: String) -> [BatchItem] {
    var s = input.trimmingCharacters(in: .whitespaces)
    // A leading separator is dropped. Separators need a space on each side, so "C++" stays.
    for sep in ["+ ", "-> ", "→ "] where s.hasPrefix(sep) { s = String(s.dropFirst(sep.count)); break }
    var out: [BatchItem] = []
    var child = false
    var cur: [Substring] = []
    func flush() {
        let text = cur.joined(separator: " ").trimmingCharacters(in: .whitespaces)
        if !text.isEmpty { out.append(BatchItem(text: text, child: child && !out.isEmpty)) }
        cur = []
    }
    for w in s.split(separator: " ", omittingEmptySubsequences: true) {
        if w == "+" { flush(); child = false }
        else if w == "->" || w == "→" { flush(); child = true }
        else { cur.append(w) }
    }
    flush()
    return out
}

/// The colours for a whole batch line (src/lib/batch.ts batchMarks): each piece is read on its own,
/// so the second task's class is coloured too, and the separators as keywords.
@MainActor func batchMarks(_ input: String, store: Store) -> [QAMark] {
    var out: [QAMark] = []
    var from = input.startIndex
    func piece(_ to: String.Index) {
        let sub = String(input[from..<to])
        for m in parseWithMarks(sub, store: store).marks {
            let lo = input.index(from, offsetBy: sub.distance(from: sub.startIndex, to: m.range.lowerBound))
            let hi = input.index(from, offsetBy: sub.distance(from: sub.startIndex, to: m.range.upperBound))
            out.append(QAMark(range: lo..<hi, kind: m.kind))
        }
    }
    // A separator with a space on each side, or at the very start.
    for m in input.matches(of: /(?:^\s*|\s+)(\+|->|→)\s+/) {
        piece(m.range.lowerBound)
        out.append(QAMark(range: m.output.1.startIndex..<m.output.1.endIndex, kind: .key))
        from = m.range.upperBound
    }
    piece(input.endIndex)
    return out
}

extension Store {
    /// Add every task and part in a quick-add line, all at once. Returns how many were added, and
    /// the first one's title and id. `open` opens the first task afterwards (the laptop's ⌘↵).
    @discardableResult
    func addBatch(_ line: String, open: Bool = false) -> (tasks: Int, parts: Int, first: String?) {
        var parent: String?
        var firstId: String?
        var n = (tasks: 0, parts: 0, first: String?.none)
        for item in splitBatch(line) {
            let p = parseQuickAdd(item.text, store: self)
            guard !p.title.isEmpty else { continue }
            if item.child, let pid = parent { add(p, parent: pid); n.parts += 1 }
            else { parent = add(p); n.tasks += 1; firstId = firstId ?? parent }
            n.first = n.first ?? p.title
        }
        if open, let firstId { openTask = firstId }
        return n
    }

    /// What adding a line says: "Added Lab 2", or "Added 2 tasks and 3 parts".
    func sayAdded(_ n: (tasks: Int, parts: Int, first: String?)) {
        guard let first = n.first else { return }
        if n.tasks + n.parts == 1 { say("Added \(first)"); return }
        let t = "\(n.tasks) task\(n.tasks == 1 ? "" : "s")"
        say(n.parts == 0 ? "Added \(t)" : "Added \(t) and \(n.parts) part\(n.parts == 1 ? "" : "s")")
    }
}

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
                                  p.doDate.map { "do " + doLabel($0).lowercased() },
                                  p.due.map { "due " + fmtDay($0) },
                                  p.estimate.map { fmtMinutes($0) }].compactMap { $0 }
                    if !extras.isEmpty { Text(extras.joined(separator: " · ")).font(.system(size: 12.5)).foregroundStyle(Theme.muted).lineLimit(1) }
                }
                .padding(.leading, item.child ? 14 : 0)
            }
        }
    }
}
