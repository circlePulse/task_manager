// Tasks that rolled into today from an earlier day: "from Tue" on the row, red with a count after
// three days, and a line above Today that opens the ones that keep rolling over, to move them or let
// them go. As on the laptop (src/ui/TaskCard.tsx, TaskRail.tsx, Review.tsx).
import SwiftUI

/// "from Tue", or "from Tue · 4 days" once that's stale: three days or more.
func rolledWords(_ from: Date, today: Date = Date()) -> (text: String, stale: Bool) {
    let n = daysBetween(from, today)
    return n >= 3 ? ("from \(fmtWeekday(from)) · \(n) days", true) : ("from \(fmtWeekday(from))", false)
}

extension Store.Groups {
    /// Today's tasks (without a time) that have rolled over for three days or more.
    var stale: [PTask] { today.filter { t in rolledFrom[t.id].map { rolledWords($0).stale } ?? false } }
}

/// A row's details, and where it rolled over from.
struct RolledText: View {
    let meta: String
    let from: Date?
    var body: some View {
        let muted = Text(meta).foregroundStyle(Theme.muted)
        if let from {
            let r = rolledWords(from)
            let words = Text(r.text).foregroundStyle(r.stale ? Theme.due : Theme.muted)
            if meta.isEmpty { words } else { Text("\(muted)\(Text(" · ").foregroundStyle(Theme.muted))\(words)") }
        } else { muted }
    }
}

/// The line above Today.
struct RolledNote: View {
    let count: Int
    let review: () -> Void
    var body: some View {
        Button(action: review) {
            HStack(spacing: 8) {
                Text("\(count) task\(count == 1 ? " has" : "s have") rolled over for days").foregroundStyle(Theme.due)
                Spacer(minLength: 4)
                Text("Review").fontWeight(.semibold).foregroundStyle(Theme.ink)
                Image(systemName: "chevron.right").font(.system(size: 10, weight: .semibold)).foregroundStyle(Theme.faint)
            }
            .font(.system(size: 13.5)).lineLimit(1).minimumScaleFactor(0.85)
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background(Theme.due.opacity(0.1), in: RoundedRectangle(cornerRadius: 8))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Color.clear).listRowSeparator(.hidden)
        .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
    }
}

extension Store {
    /// A change to these tasks (their parts and blocks go along), with Undo in the message.
    private func changeRolled(_ ids: [String], _ text: String, sub: String? = nil, _ change: () -> Void) {
        let family = Set(ids + tasks.filter { $0.parentId.map(ids.contains) ?? false }.map(\.id))
        let was = tasks.filter { family.contains($0.id) }, its = blocks.filter { family.contains($0.taskId) }
        change()
        show(Toast(text: text, sub: sub, action: "Undo", seconds: 5, bar: true)) { [weak self] in
            guard let self else { return }
            for t in was { self.update(t.id) { $0 = t } }
            self.blocks = self.blocks.filter { !family.contains($0.taskId) } + its
        }
    }
    /// A multi-day task gets one more day rather than starting again.
    private func rollOn(_ id: String) {
        let next = addDays(startOfDay(Date()), 1)
        if task(id)?.isMultiDay == true { update(id) { $0.doEnd = next } } else { moveTo(id, next) }
    }
    func rolledToTomorrow(_ ids: [String]) {
        let one = ids.count == 1 ? task(ids[0]) : nil
        // The title has a line of its own, so that a long one doesn't cut off what happened.
        changeRolled(ids, one?.title ?? "Moved \(ids.count) tasks to tomorrow", sub: one.map { $0.isMultiDay ? "One more day, through tomorrow" : "Moved to tomorrow" }) { ids.forEach(rollOn) }
    }
    func rolledTo(_ id: String, _ day: Date) {
        guard let t = task(id) else { return }
        let n = daysBetween(Date(), day)
        changeRolled([id], t.title, sub: "Moved to \(n == 0 ? "today" : n == 1 ? "tomorrow" : fmtDay(day))") { moveTo(id, day) }
    }
    func rolledToInbox(_ id: String) {
        guard let t = task(id) else { return }
        changeRolled([id], t.title, sub: "Back in the Inbox") { update(id) { $0.doDate = nil; $0.doEnd = nil } }
    }
}

/// The tasks that keep rolling over: tick one, move it, or put it back in the Inbox. It closes once
/// none are left.
struct RolledReview: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var picking: DayPick?

    var body: some View {
        let g = store.groups()
        let stale = g.stale
        NavigationStack {
            List {
                if stale.count > 1 {
                    Button { store.rolledToTomorrow(stale.map(\.id)) } label: { Label("Move all \(stale.count) to tomorrow", systemImage: "arrow.right").foregroundStyle(Theme.accentInk) }
                        .listRowBackground(Color.clear)
                }
                ForEach(stale) { t in
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(alignment: .top, spacing: 12) {
                            CheckButton(task: t).padding(.top, 1)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(t.title).font(.system(size: 16)).foregroundStyle(Theme.ink)
                                RolledText(meta: store.meta(t), from: g.rolledFrom[t.id]).font(.system(size: 12.5))
                            }
                            Spacer(minLength: 0)
                        }
                        .contentShape(Rectangle())
                        // The task's page opens from the card, so this closes first.
                        .onTapGesture { dismiss(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { store.openTask = t.id } }
                        HStack(spacing: 8) {
                            action(t.isMultiDay ? "Add tomorrow" : "Tomorrow") { store.rolledToTomorrow([t.id]) }
                            action("Pick a day…") { picking = DayPick(id: t.id) }
                            action("Inbox") { store.rolledToInbox(t.id) }.accessibilityLabel("Back to Inbox")
                        }
                        .padding(.leading, 32)
                    }
                    .padding(.vertical, 4)
                    .listRowBackground(Color.clear).listRowSeparatorTint(Theme.line)
                }
            }
            .listStyle(.plain).scrollContentBackground(.hidden)
            .navigationTitle("Rolled over for days").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .sheet(item: $picking) { p in DayPickSheet(pick: p, move: { store.rolledTo(p.id, $0) }).environment(store).tint(Theme.accent).presentationDetents([.height(500), .large]) }
        }
        .onChange(of: stale.isEmpty) { _, none in if none { dismiss() } }
    }

    private func action(_ name: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Text(name).font(.system(size: 13.5, weight: .medium)).foregroundStyle(Theme.ink).lineLimit(1)
                .padding(.horizontal, 12).padding(.vertical, 7)
                .background(Theme.raised, in: Capsule()).overlay(Capsule().stroke(Theme.line))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}
