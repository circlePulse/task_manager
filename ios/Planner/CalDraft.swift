// Adding on the calendar by tapping, or holding and dragging, on empty time (the laptop's draft,
// docs/handoff/mockups/iphone-add-flow.png, option A). A draft block appears there; the card
// becomes a composer above the keyboard: the title, then Task/Event/Routine, the times and the
// space. Return (or Add) adds it; ✕ drops it. Nothing is saved until then.
import SwiftUI

enum DraftKind: String, CaseIterable {
    case task, event, routine
    var name: String { rawValue.capitalized }
    var next: DraftKind { let all = Self.allCases; return all[(all.firstIndex(of: self)! + 1) % all.count] }
}

struct CalDraft: Equatable {
    var day: Date
    /// Start and end, minutes from midnight.
    var s: Int
    var e: Int
    var text = ""
    var kind: DraftKind
    /// The space picked on the composer (the title's class or space wins for a task).
    var spaceId: String?
}

/// Shortest a draft can be (spec/RULES.md §13).
let draftMinLen = 15

/// A range kept on the day and at least 15 minutes long, its length kept when it's pushed back in.
func clampDraft(_ s: Int, _ e: Int) -> (s: Int, e: Int) {
    let len = min(max(draftMinLen, e - s), 24 * 60 - 1)
    let a = max(0, min(s, 24 * 60 - 1 - len))
    return (a, a + len)
}

/// The range for a drag on empty time, pressed at minute `from` and now at `at` (the web's
/// dragRange). The quarter hour pressed is always in it: dragging down starts at that quarter and
/// ends at the line nearest the finger; dragging up ends with it and starts at the one under it.
func dragRange(_ from: Double, _ at: Double, lo: Int, hi: Int) -> (s: Int, e: Int) {
    let q = Double(draftMinLen)
    func slot(_ m: Double) -> Int { max(lo, min(hi - draftMinLen, Int((m / q).rounded(.down)) * draftMinLen)) }
    let pressed = slot(from)
    if at < from { return (slot(at), pressed + draftMinLen) }
    return (pressed, max(pressed + draftMinLen, min(hi, Int((at / q).rounded()) * draftMinLen)))
}

/// Times typed in the title: "2pm", "2:30pm", "14:00", "2-3pm", "2pm-3:30pm", "2pm to 3pm". The
/// start and (when given) the end, in minutes, and the words left for the title. The iPhone's quick
/// add would put a time with no day on today, so the draft reads them itself: its day is fixed.
func draftTimes(_ text: String) -> (start: Int, end: Int?, rest: String)? {
    let words = text.split(separator: " ", omittingEmptySubsequences: true).map(String.init)
    func one(_ t: String, ampm fallback: String? = nil) -> (m: Int, ampm: String?)? {
        let low = t.lowercased()
        if low == "noon" { return (720, "p") }
        if let m = low.wholeMatch(of: /(\d{1,2})(?::(\d{2}))?(am|pm|a|p)/) {
            guard var h = Int(m.1), h >= 1, h <= 12 else { return nil }
            let min = m.2.flatMap { Int($0) } ?? 0
            guard min < 60 else { return nil }
            let pm = m.3.hasPrefix("p")
            if h == 12 { h = pm ? 12 : 0 } else if pm { h += 12 }
            return (h * 60 + min, pm ? "p" : "a")
        }
        // A time without am/pm borrows it from the end of a range ("2-3pm", "1:30-2pm"), before
        // it's read as a 24-hour one.
        if let ap = fallback, let m = low.wholeMatch(of: /(\d{1,2})(?::([0-5]\d))?/), var h = Int(m.1), h >= 1, h <= 12 {
            let min = m.2.flatMap { Int($0) } ?? 0
            let pm = ap == "p"
            if h == 12 { h = pm ? 12 : 0 } else if pm { h += 12 }
            return (h * 60 + min, ap)
        }
        if let m = low.wholeMatch(of: /([01]?\d|2[0-3]):([0-5]\d)/), let h = Int(m.1), let min = Int(m.2) { return (h * 60 + min, nil) }
        return nil
    }
    /// "2-3pm" read as a start and an end; a start after its end ("11-1pm") is in the morning.
    func range(_ a: String, _ b: String) -> (Int, Int)? {
        guard let e = one(b) else { return nil }
        guard var s = one(a, ampm: e.ampm) else { return nil }
        if s.m >= e.m, s.ampm == "p", s.m >= 12 * 60 { s.m -= 12 * 60 }
        return s.m < e.m ? (s.m, e.m) : nil
    }
    for (i, w) in words.enumerated() {
        // "2-3pm", "2pm–3pm" in one word
        let parts = w.split(whereSeparator: { $0 == "-" || $0 == "–" }).map(String.init)
        if parts.count == 2, let r = range(parts[0], parts[1]) {
            return (r.0, r.1, (words[..<i] + words[(i + 1)...]).joined(separator: " "))
        }
        // "2pm - 3pm", "2pm to 3pm"
        if i + 2 < words.count, ["-", "–", "to", "until", "till"].contains(words[i + 1].lowercased()), let r = range(w, words[i + 2]) {
            return (r.0, r.1, (words[..<i] + words[(i + 3)...]).joined(separator: " "))
        }
        if let t = one(w) {
            return (t.m, nil, (words[..<i] + words[(i + 1)...]).joined(separator: " "))
        }
    }
    return nil
}

#if DEBUG
/// Checks spec/fixtures/draft-times.json (launch with -checkDraftTimes <path>); prints and exits.
func checkDraftTimeFixtures(_ path: String) {
    guard let data = FileManager.default.contents(atPath: path),
          let fx = try? JSONDecoder().decode(JSON.self, from: data), let cases = fx["cases"]?.array else {
        print("DRAFT TIMES: can't read \(path)"); exit(1)
    }
    let hm = { (m: Int) in String(format: "%02d:%02d", m / 60, m % 60) }
    var failed = 0
    for c in cases {
        let text = c["text"]?.string ?? "", t = draftTimes(text)
        let got = [t.map { hm($0.start) }, t?.end.map(hm)], want = [c["start"]?.string, c["end"]?.string]
        if got != want { failed += 1; print("DRAFT TIME FAILED: \(text)\n  got  \(got)\n  want \(want)") }
    }
    print(failed == 0 ? "DRAFT TIMES: all \(cases.count) passed" : "DRAFT TIMES: \(failed) failed"); exit(failed == 0 ? 0 : 1)
}
#endif

extension Store {
    private static let kindKey = "addKind"

    /// Start a draft at a range on a day (a tap: an hour from `s`).
    func openDraft(day: Date, s: Int, e: Int? = nil) {
        let r = clampDraft(s, e ?? s + 60)
        let kind: DraftKind = UserDefaults.standard.string(forKey: Self.kindKey) == "event" ? .event : .task
        calDraft = CalDraft(day: startOfDay(day), s: r.s, e: r.e, kind: kind)
    }

    func closeDraft() { calDraft = nil }

    /// A tap on empty time with a draft open: an empty draft gives way (true: start the new one);
    /// one with a title stays, with a tap of the haptic engine to say so.
    func draftMayGiveWay() -> Bool {
        guard let d = calDraft else { return true }
        if d.text.trimmingCharacters(in: .whitespaces).isEmpty { return true }
        draftNudge += 1
        return false
    }

    /// What the draft's text says: the title (times taken out) parsed as quick add, and any times.
    func draftParse(_ text: String) -> (p: Parsed, times: (start: Int, end: Int?)?) {
        if let t = draftTimes(text) { return (parseQuickAdd(t.rest, store: self), (t.start, t.end)) }
        // A time in words ("lunch at noon"): quick add read it out of the title, so it moves the draft.
        let p = parseQuickAdd(text, store: self)
        return (p, p.firstStart.map { s in let m = minutesOf(s); return (m, p.estimate.map { min(m + $0, 1439) }) })
    }

    /// What it will be: "@" in the title makes it an event (a routine if it repeats).
    func draftKind(_ d: CalDraft, _ p: Parsed) -> DraftKind { p.event ? (p.recurrence != nil ? .routine : .event) : d.kind }

    /// The space it goes in: for a task, the title's class or space, else the one picked (or none);
    /// for an event, the one picked, else Personal, else the first.
    func draftSpace(_ d: CalDraft, _ p: Parsed) -> String? {
        let fromText = p.spaceId ?? course(p.courseId)?.spaceId
        if draftKind(d, p) == .task { return fromText ?? d.spaceId }
        return fromText ?? d.spaceId ?? spaces.first { $0.name.lowercased().contains("personal") }?.id ?? spaces.first?.id
    }

    /// Add what the draft describes. False when there's nothing to add yet (no title).
    @discardableResult func saveDraft() -> Bool {
        guard let d = calDraft else { return false }
        let (p, _) = draftParse(d.text)
        guard !p.title.isEmpty else { draftNudge += 1; return false }
        let start = at(d.day, d.s), end = at(d.day, d.e)
        let spaceId = draftSpace(d, p), kind = draftKind(d, p)
        let range = "\(fmtTime(start))–\(fmtTime(end))"
        switch kind {
        case .task:
            var q = p
            q.doDate = d.day; q.doEnd = nil; q.blockStart = nil; q.usualAt = nil
            if q.spaceId == nil, q.courseId == nil { q.spaceId = spaceId }
            if q.estimate == nil { q.estimate = d.e - d.s }
            let id = add(q)
            blocks.append(Block(id: UUID().uuidString.lowercased(), taskId: id, start: start, end: end))
            show(Toast(text: "Added task \"\(q.title)\" · \(range)", action: "Undo", seconds: 5)) { [weak self] in self?.delete(id) }
        case .event, .routine:
            guard let sp = spaceId else { say("Add a space first"); return false }
            let wd = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][cal.component(.weekday, from: d.day) - 1]
            addEvent(title: p.title, start: start, end: end, rule: kind == .routine ? p.recurrence ?? "FREQ=WEEKLY;BYDAY=\(wd)" : nil, location: "", spaceId: sp)
        }
        UserDefaults.standard.set(kind == .task ? "task" : "event", forKey: Self.kindKey)
        closeDraft()
        return true
    }
}

/// While a draft is open, at the bottom of the calendar (on the keyboard while typing): the title,
/// then the kind, the times, the space and Add.
struct DraftComposer: View {
    @Environment(Store.self) private var store
    @FocusState private var focused: Bool

    var body: some View {
        if let d = store.calDraft {
            let (p, _) = store.draftParse(d.text)
            let spaceId = store.draftSpace(d, p)
            let space = store.space(spaceId)
            let kind = store.draftKind(d, p)
            let fromText = kind == .task && (p.spaceId != nil || p.courseId != nil)
            VStack(spacing: 8) {
                HStack(spacing: 8) {
                    TextField("New \(kind.rawValue)", text: Binding(get: { store.calDraft?.text ?? "" }, set: { store.calDraft?.text = $0 }))
                        .focused($focused).submitLabel(.done).autocorrectionDisabled()
                        .onSubmit { if !store.saveDraft() { focused = true } }
                        .font(.system(size: 16))
                        .padding(.horizontal, 10).padding(.vertical, 8)
                        .background(Theme.bg, in: RoundedRectangle(cornerRadius: 9))
                        .overlay(RoundedRectangle(cornerRadius: 9).stroke(Theme.accent.opacity(0.8)))
                        .accessibilityIdentifier("draft-title")
                    Button { store.closeDraft() } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.muted).frame(width: 30, height: 30) }
                        .buttonStyle(.plain).accessibilityLabel("Drop it")
                }
                HStack(spacing: 6) {
                    Menu {
                        ForEach(DraftKind.allCases, id: \.self) { k in
                            Button { store.calDraft?.kind = k } label: {
                                let what = k == .task ? "block on \(fmtWeekday(d.day))" : k == .event ? "once" : "every \(fmtWeekday(d.day))"
                                if k == kind { Label("\(k.name) · \(what)", systemImage: "checkmark") } else { Text("\(k.name) · \(what)") }
                            }
                        }
                    } label: { chip("\(kind.name) ▾", on: true) }
                        .accessibilityIdentifier("draft-kind")
                    Menu {
                        Button("Start 15 min earlier") { store.calDraft.map { let r = clampDraft($0.s - 15, $0.e - 15); store.calDraft?.s = r.s; store.calDraft?.e = r.e } }
                        Button("Start 15 min later") { store.calDraft.map { let r = clampDraft($0.s + 15, $0.e + 15); store.calDraft?.s = r.s; store.calDraft?.e = r.e } }
                        Button("15 min longer") { store.calDraft.map { store.calDraft?.e = min(24 * 60 - 1, $0.e + 15) } }
                        Button("15 min shorter") { store.calDraft.map { store.calDraft?.e = max($0.s + draftMinLen, $0.e - 15) } }
                    } label: { chip("\(fmtTime(at(d.day, d.s)))–\(fmtTime(at(d.day, d.e)))", mono: true) }
                        .accessibilityIdentifier("draft-time")
                    if fromText {
                        chip(space?.name ?? store.course(p.courseId)?.name ?? "", dot: space?.color)
                    } else {
                        Menu {
                            if kind == .task { Button("No space") { store.calDraft?.spaceId = nil } }
                            ForEach(store.activeSpaces) { s in Button(s.name) { store.calDraft?.spaceId = s.id } }
                        } label: { chip(space?.name ?? "No space", dot: space?.color) }
                    }
                    Spacer(minLength: 0)
                    Button { if !store.saveDraft() { focused = true } } label: {
                        Text("Add").font(.system(size: 14, weight: .semibold)).foregroundStyle(p.title.isEmpty ? Theme.accentInk : Theme.onAccent)
                            .padding(.horizontal, 14).padding(.vertical, 6)
                            .background(p.title.isEmpty ? Theme.accent.opacity(0.16) : Theme.badge, in: RoundedRectangle(cornerRadius: 8))
                    }
                    .buttonStyle(.plain).accessibilityIdentifier("draft-add")
                }
            }
            .padding(.horizontal, 14).padding(.top, 12).padding(.bottom, 10)
            .background(Theme.card.ignoresSafeArea(edges: .bottom))
            .overlay(alignment: .top) { Rectangle().fill(Theme.line).frame(height: 1) }
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .onAppear { focused = true }
            .sensoryFeedback(.warning, trigger: store.draftNudge)
            // A time typed in the title moves the draft there (once, when those words change).
            .onChange(of: store.draftParse(d.text).times.map { "\($0.start)-\($0.end ?? -1)" }) { _, key in
                guard key != nil, let t = store.draftParse(store.calDraft?.text ?? "").times else { return }
                let len = (store.calDraft?.e ?? 0) - (store.calDraft?.s ?? 0)
                let r = clampDraft(t.start, t.end ?? t.start + len)
                store.calDraft?.s = r.s; store.calDraft?.e = r.e
            }
        }
    }

    private func chip(_ text: String, on: Bool = false, mono: Bool = false, dot: Color? = nil) -> some View {
        HStack(spacing: 5) {
            if let dot { Circle().fill(dot).frame(width: 7, height: 7) }
            Text(text).font(mono ? .mono(11.5, .medium) : .system(size: 13)).lineLimit(1)
        }
        .foregroundStyle(Theme.ink)
        .padding(.horizontal, 9).padding(.vertical, 6)
        .background(on ? Theme.raised : Theme.bg, in: RoundedRectangle(cornerRadius: 7))
        .overlay(RoundedRectangle(cornerRadius: 7).stroke(Theme.line))
    }
}
