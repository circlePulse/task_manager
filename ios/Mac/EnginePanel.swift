// The menu bar: in the bar, how many are left today, or the running timer; clicked, a small
// panel with the timer's controls, what's next on the calendar, today's tasks still without a
// time (tick them, or start a pomodoro on one), a quick-add box, and the engine's own settings.
import SwiftUI

/// In the menu bar itself.
struct EngineLabel: View {
    @Environment(Store.self) private var store
    var body: some View {
        if store.timerPhase != .idle {
            // Updated each second while a timer runs.
            TimelineView(.periodic(from: .now, by: 1)) { ctx in
                Text("\(store.timerPhase == .paused ? "⏸" : "▶") \(clock(store.timerMode == "stopwatch" ? store.elapsed(at: ctx.date) : store.remaining(at: ctx.date)))")
                    .monospacedDigit()
            }
        } else {
            HStack(spacing: 4) {
                Image(systemName: "calendar.badge.checkmark")
                if SyncService.shared.userId != nil { Text(store.leftToday == 0 ? "Done" : "\(store.leftToday)") }
            }
        }
    }
}

func clock(_ t: TimeInterval) -> String {
    let s = max(0, Int(t.rounded()))
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
}

/// Opens a task, or just the app, in the Mac app (desktop/), which handles planner:// links.
@MainActor func openInPlanner(task id: String? = nil) {
    if let id, let url = URL(string: "planner://task/\(id)") {
        NSWorkspace.shared.open(url)
    } else if let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "io.circlepulse.planner.desktop") {
        NSWorkspace.shared.openApplication(at: app, configuration: NSWorkspace.OpenConfiguration())
    }
}

/// The panel that opens from the menu bar.
struct EnginePanel: View {
    @Environment(Store.self) private var store
    @Environment(SyncService.self) private var sync
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            header
            if !sync.configured {
                Text("This build has no Supabase settings, so it can't sync.").font(.callout).foregroundStyle(.secondary)
            } else if sync.userId == nil {
                VStack(alignment: .leading, spacing: 8) {
                    Text(sync.ready ? "Sign in with your Planner account to see your day here." : "Starting…").font(.callout).foregroundStyle(.secondary)
                    if sync.ready { Button("Sign In…") { openWindow(id: "signin"); NSApp.activate() } }
                }
            } else {
                if store.timerPhase != .idle { TimerCard() }
                QuickAddBox()
                UpNext()
                TodayList()
            }
            if let t = store.toast { ToastLine(toast: t) }
            Divider()
            HStack {
                Button { openInPlanner() } label: { Label("Open Planner", systemImage: "macwindow") }
                Spacer()
                Text(syncLine).font(.caption).foregroundStyle(.secondary)
            }
            .buttonStyle(.borderless)
        }
        .padding(14)
        .frame(width: 340)
    }

    private var header: some View {
        HStack(alignment: .firstTextBaseline) {
            Text("Today").font(.headline)
            if sync.userId != nil {
                Text(store.leftToday == 0 ? "all done" : "\(store.leftToday) left").font(.mono(11, .medium)).foregroundStyle(.secondary)
            }
            Spacer()
            Menu {
                Button("Sync Now") { Task { await sync.sync() } }.disabled(sync.userId == nil)
                Toggle("Open at Login", isOn: Binding(get: { LoginItem.isOn }, set: { LoginItem.set($0) }))
                if LoginItem.needsApproval { Button("Allow in Login Items…") { SMAppServiceSettings.open() } }
                Divider()
                if let email = sync.email {
                    Text("Signed in as \(email)")
                    Button("Sign Out") { Task { await sync.signOut() } }
                } else if sync.configured {
                    Button("Sign In…") { openWindow(id: "signin"); NSApp.activate() }
                }
                Divider()
                Button("Quit Planner Engine") { NSApp.terminate(nil) }
            } label: { Image(systemName: "gearshape") }
            .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
        }
    }

    private var syncLine: String {
        switch sync.status {
        case .syncing: return "Syncing…"
        case .offline: return "Offline"
        case .error: return "Sync problem"
        case .local: return sync.userId == nil ? "" : "Not syncing"
        case .synced:
            guard let t = sync.lastSynced else { return "Synced" }
            return Date().timeIntervalSince(t) < 60 ? "Synced just now" : "Synced " + RelativeDateTimeFormatter().localizedString(for: t, relativeTo: Date())
        }
    }
}

/// The running timer: what it counts toward, the time, and its buttons.
struct TimerCard: View {
    @Environment(Store.self) private var store
    var body: some View {
        let up = store.timerMode == "stopwatch"
        let target = store.timerTarget
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Circle().fill(target?.color ?? Theme.gray).frame(width: 7, height: 7)
                Text(target?.title ?? "Free timer").font(.callout.weight(.medium)).lineLimit(1)
                Spacer()
                Text(up ? "TIMER" : store.timerPhaseName == "work" ? "FOCUS" : "BREAK").font(.mono(10, .medium)).foregroundStyle(.secondary)
            }
            HStack(alignment: .center) {
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    Text(clock(up ? store.elapsed(at: ctx.date) : store.remaining(at: ctx.date)))
                        .font(.mono(26, .medium)).monospacedDigit()
                        .foregroundStyle(store.timerPhase == .paused ? .secondary : .primary)
                }
                Spacer()
                Button { store.timerPhase == .running ? store.pause() : store.resume(); Task { await SyncService.shared.sync() } } label: {
                    Image(systemName: store.timerPhase == .running ? "pause.fill" : "play.fill")
                }.help(store.timerPhase == .running ? "Pause" : "Resume")
                if let id = store.timerTask {
                    Button { store.toggle(id); store.stop(); Task { await SyncService.shared.sync() } } label: { Image(systemName: "checkmark") }
                        .help("Done: stop and tick it off")
                }
                Button { store.stop(); Task { await SyncService.shared.sync() } } label: { Image(systemName: "stop.fill") }.help("Stop")
            }
            .buttonStyle(.bordered).controlSize(.small)
        }
        .padding(10)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 8))
    }
}

/// Add a task with the same words as everywhere else ("read ch 3 due wed", "call home fri 7pm").
struct QuickAddBox: View {
    @Environment(Store.self) private var store
    @State private var text = ""
    var body: some View {
        let p = text.trimmingCharacters(in: .whitespaces).isEmpty ? nil : parseQuickAdd(text, store: store)
        VStack(alignment: .leading, spacing: 4) {
            TextField("Add a task…", text: $text)
                .textFieldStyle(.roundedBorder)
                .onSubmit {
                    guard let p, !p.title.isEmpty else { return }
                    store.add(p)
                    store.say("Added \"\(p.title)\"")
                    text = ""
                    Task { await SyncService.shared.sync() }
                }
            if let p, !p.title.isEmpty, let s = summary(p) {
                Text(s).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }
    /// What the line will make, beyond its title.
    private func summary(_ p: Parsed) -> String? {
        var bits: [String] = []
        if let c = store.course(p.courseId) { bits.append(c.name) } else if let s = store.space(p.spaceId) { bits.append(s.name) }
        if let b = p.blockStart { bits.append("\(doLabel(b)) \(fmtTime(b))") } else if let d = p.doDate { bits.append("do \(doLabel(d).lowercased())") }
        if let r = describeRepeat(p.recurrence, nil, p.doDate) { bits.append(r.lowercased()) }
        if let d = p.due { bits.append("due \(doLabel(d).lowercased())") }
        if let e = p.estimate { bits.append("~\(fmtMinutes(e))") }
        return bits.isEmpty ? nil : bits.joined(separator: " · ")
    }
}

/// The rest of today's calendar: blocks and events not over yet, by time.
struct UpNext: View {
    @Environment(Store.self) private var store
    private struct Item: Identifiable { let id: String; let start: Date; let end: Date; let title: String; let color: Color; let taskId: String? }
    var body: some View {
        let now = Date()
        let blocks = store.blocks(on: now).filter { !$0.done && $0.end > now }.compactMap { b in
            store.task(b.taskId).map { Item(id: b.id, start: b.start, end: b.end, title: $0.title, color: store.color(of: store.task($0.parentId) ?? $0), taskId: $0.id) }
        }
        let events = store.events(on: now).filter { $0.end > now }.map { e in
            Item(id: "e\(e.id)\(e.start)", start: e.start, end: e.end, title: e.title, color: store.space(e.spaceId)?.color ?? Theme.gray, taskId: nil)
        }
        let items = (blocks + events).sorted { $0.start < $1.start }.prefix(4)
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                SectionTitle("Up next")
                ForEach(Array(items)) { i in
                    Button { if let id = i.taskId { openInPlanner(task: id) } else { openInPlanner() } } label: {
                        HStack(spacing: 8) {
                            Text(i.start <= now ? "now" : fmtTime(i.start)).font(.mono(11)).foregroundStyle(.secondary).frame(width: 64, alignment: .leading)
                            RoundedRectangle(cornerRadius: 1).fill(i.color).frame(width: 2.5, height: 14)
                            Text(i.title).lineLimit(1)
                            Spacer(minLength: 0)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
        }
    }
}

/// Today's tasks with no time yet: tick one off, start a pomodoro on it, or open it.
struct TodayList: View {
    @Environment(Store.self) private var store
    @State private var hover: String?
    var body: some View {
        let todo = store.groups(Date(), allSpaces: true).today
        VStack(alignment: .leading, spacing: 4) {
            SectionTitle(todo.isEmpty ? "No time yet · none" : "No time yet · \(todo.count)")
            ForEach(todo.prefix(8)) { t in
                HStack(spacing: 8) {
                    Button { store.toggle(t.id); Task { await SyncService.shared.sync() } } label: { CheckBox(checked: store.isDone(t)) }
                        .buttonStyle(.plain)
                    RoundedRectangle(cornerRadius: 1).fill(store.color(of: store.task(t.parentId) ?? t)).frame(width: 2.5, height: 14)
                    Button { openInPlanner(task: t.id) } label: {
                        Text((t.parentId == nil ? "" : "↳ ") + t.title).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                    if hover == t.id {
                        Button { store.start(taskId: t.id); Task { await SyncService.shared.sync() } } label: { Image(systemName: "play.fill").font(.caption) }
                            .buttonStyle(.borderless).help("Start a pomodoro")
                    }
                }
                .onHover { hover = $0 ? t.id : (hover == t.id ? nil : hover) }
            }
            if todo.count > 8 {
                Button("+\(todo.count - 8) more in Planner") { openInPlanner() }.buttonStyle(.borderless).font(.caption)
            }
        }
    }
}

struct SectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text.uppercased()).font(.mono(10, .medium)).kerning(0.6).foregroundStyle(.secondary) }
}

/// The store's latest message ("Done: Final Paper"), with its button (Undo) if it has one.
struct ToastLine: View {
    @Environment(Store.self) private var store
    let toast: Toast
    var body: some View {
        HStack {
            Text(toast.text).font(.callout).lineLimit(2)
            Spacer()
            if let action = toast.action, store.toastRun != nil {
                Button(action) { store.toastRun?(); store.toast = nil }.buttonStyle(.borderless)
            }
        }
        .padding(8).background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
    }
}
