// The Timer tab: a dial with Start, pills for the kind of timer and what it counts toward (nothing,
// a space or a class), the timer settings under the gear, and today's tasks one tap away. While a
// timer runs: the ring, what it counts toward, and Pause, Done and Stop. No search here, on purpose.
import SwiftUI

struct TimerView: View {
    @Environment(Store.self) private var store
    @State private var settings = false

    var body: some View {
        NavigationStack {
            Group {
                if store.timerPhase == .idle { TimerStart() } else { running }
            }
            .navigationTitle("Timer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { CloseButton { backToToday(store) } }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { settings = true } label: { Image(systemName: "gearshape").foregroundStyle(Theme.ink) }.accessibilityLabel("Timer settings")
                }
            }
            .sheet(isPresented: $settings) {
                NavigationStack {
                    Form { TimerSettingsRows() }
                        .navigationTitle("Timer settings").navigationBarTitleDisplayMode(.inline)
                        .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { settings = false } } }
                }
                .presentationDetents([.medium, .large])
            }
            .scrollContentBackground(.hidden)
        }
    }

    private var phaseLabel: String {
        if store.timerPhase == .paused { return "Paused" }
        if store.timerMode == "stopwatch" { return "Timer" }
        if store.timerPhaseName != "work" { return store.timerPhaseName == "long" ? "Long break" : "Break" }
        return "Pomodoro \((store.timerRound - 1) % max(1, store.pomodoroEvery) + 1)/\(store.pomodoroEvery)"
    }

    private var running: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            let watch = store.timerMode == "stopwatch"
            let shown = watch ? store.elapsed(at: ctx.date) : store.remaining(at: ctx.date)
            let progress = watch ? 1 : 1 - store.remaining(at: ctx.date) / store.phaseLength
            let target = store.timerTarget
            VStack(spacing: 14) {
                ZStack {
                    Circle().stroke(Theme.line, lineWidth: 12)
                    Circle().trim(from: 0, to: progress).stroke(Theme.accent, style: StrokeStyle(lineWidth: 12, lineCap: .round)).rotationEffect(.degrees(-90))
                        .shadow(color: Theme.accent.opacity(0.4), radius: 8)
                    VStack(spacing: 4) {
                        Text(clock(shown)).font(.mono(54, .semibold)).foregroundStyle(Theme.ink).monospacedDigit()
                        SmallLabel(phaseLabel)
                    }
                }
                .frame(width: 240, height: 240).padding(.top, 20)
                VStack(spacing: 4) {
                    if let target {
                        Button { store.openTask = store.timerTask } label: {
                            HStack(spacing: 8) { Circle().fill(target.color).frame(width: 9, height: 9); Text(target.title).font(.system(size: 20, weight: .semibold)).foregroundStyle(Theme.ink).lineLimit(1) }
                        }
                        .disabled(store.timerTask == nil)
                        if store.timerTask == nil { Text("Counts toward the \(store.timerCourse != nil ? "class" : "space")").font(.system(size: 13)).foregroundStyle(Theme.muted) }
                    } else {
                        Text("Free timer").font(.system(size: 20, weight: .semibold)).foregroundStyle(Theme.ink)
                        Text("Not tracked").font(.mono(11, .medium)).foregroundStyle(Theme.muted)
                            .padding(.horizontal, 8).padding(.vertical, 3).overlay(Capsule().strokeBorder(Theme.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [3])))
                    }
                }
                .padding(.horizontal)
                GlassEffectContainer(spacing: 12) {
                    HStack(spacing: 12) {
                        if store.timerPhaseName != "work" && store.timerPhase == .running && !watch {
                            Button { store.timerSkipBreak() } label: { Label("Skip break", systemImage: "forward.fill").frame(height: 30) }.buttonStyle(.glassProminent).tint(Theme.btn)
                        } else if store.timerPhase == .running {
                            Button { store.pause() } label: { Label("Pause", systemImage: "pause.fill").foregroundStyle(Theme.ink).frame(height: 30) }.buttonStyle(.glass)
                        } else {
                            Button { store.resume() } label: { Label("Resume", systemImage: "play.fill").frame(height: 30) }.buttonStyle(.glassProminent).tint(Theme.btn)
                        }
                        if let id = store.timerTask {
                            Button { store.toggle(id); store.stop() } label: { Label("Done", systemImage: "checkmark").foregroundStyle(Theme.accentInk).frame(height: 30) }.buttonStyle(.glass)
                        }
                        Button(role: .destructive) { store.stop() } label: { Label("Stop", systemImage: "stop.fill").foregroundStyle(Theme.due).frame(height: 30) }.buttonStyle(.glass)
                    }
                    .font(.system(size: 16, weight: .semibold))
                }
                List {
                    Section(header: SmallLabel("Up next")) {
                        ForEach(store.blocks(on: Date()).filter { $0.start > Date() && !$0.done }.sorted { $0.start < $1.start }.prefix(3)) { b in
                            HStack { Text(fmtTime(b.start)).font(.mono(14)).foregroundStyle(Theme.muted); Text(store.task(b.taskId)?.title ?? "").foregroundStyle(Theme.ink) }
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
    }
}

/// "25:00", or "1:02:05" past an hour.
private func clock(_ t: TimeInterval) -> String {
    let s = max(0, Int(t))
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
}

/// Before a timer runs: the dial with Start, the two pills, and a way to start on one of today's tasks.
private struct TimerStart: View {
    @Environment(Store.self) private var store
    // Remembered on this phone: the kind of timer, and "" (nothing), "c:<class id>" or "s:<space id>".
    @AppStorage("timerPickMode") private var mode = "pomodoro"
    @AppStorage("timerPickTarget") private var target = ""

    private var spaces: [Space] { store.spaces.filter { !$0.archived }.sorted { $0.order < $1.order } }
    private func classes(in sp: Space) -> [Course] { store.courses.filter { $0.spaceId == sp.id && !$0.archived }.sorted { $0.name < $1.name } }
    /// The picked class or space, if it still exists.
    private var picked: (name: String, color: Color, course: String?, space: String?)? {
        if target.hasPrefix("c:"), let c = store.course(String(target.dropFirst(2))), !c.archived { return (c.name, store.space(c.spaceId)?.color ?? Theme.gray, c.id, nil) }
        if target.hasPrefix("s:"), let sp = store.space(String(target.dropFirst(2))), !sp.archived { return (sp.name, sp.color, nil, sp.id) }
        return nil
    }

    var body: some View {
        let watch = mode == "stopwatch"
        let p = picked
        ScrollView {
            VStack(spacing: 16) {
                ZStack {
                    Circle().stroke(Theme.line, lineWidth: 10)
                    VStack(spacing: 12) {
                        Text(watch ? "0:00" : clock(store.pomodoroLength)).font(.mono(52, .semibold)).foregroundStyle(Theme.ink).monospacedDigit()
                        Button { store.start(courseId: p?.course, spaceId: p?.space, mode: mode) } label: {
                            Label("Start", systemImage: "play.fill").font(.system(size: 17, weight: .semibold)).frame(height: 34).padding(.horizontal, 6)
                        }
                        .buttonStyle(.glassProminent).tint(Theme.btn)
                    }
                }
                .frame(width: 240, height: 240).padding(.top, 16)
                HStack(spacing: 10) {
                    Menu {
                        Picker("Kind", selection: $mode) {
                            Label("Pomodoro", systemImage: "timer").tag("pomodoro")
                            Label("Timer (counts up)", systemImage: "stopwatch").tag("stopwatch")
                        }
                    } label: { pill(watch ? "Timer" : "Pomodoro", nil) }
                    Menu {
                        Button { target = "" } label: { if p == nil { Label("Nothing", systemImage: "checkmark") } else { Text("Nothing") } }
                        ForEach(spaces) { sp in
                            Section(sp.name) {
                                let cs = classes(in: sp)
                                option(cs.isEmpty ? sp.name : "\(sp.name) (no class)", "s:\(sp.id)")
                                ForEach(cs) { c in option(c.name, "c:\(c.id)") }
                            }
                        }
                    } label: { pill(p?.name ?? "Nothing", p?.color) }
                }
                .accessibilityElement(children: .contain)
                Text(p == nil ? "Not tracked. Pick a class or space to log the time." : "Counts toward \(p!.name).")
                    .font(.system(size: 13)).foregroundStyle(Theme.muted).multilineTextAlignment(.center).padding(.horizontal, 24)
                NavigationLink { TaskStartList() } label: {
                    HStack {
                        Image(systemName: "play.fill").foregroundStyle(Theme.accentInk)
                        Text("Start on a task").foregroundStyle(Theme.ink)
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.faint)
                    }
                    .padding(.horizontal, 16).frame(height: 48)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 14))
                }
                .padding(.horizontal, 16).padding(.top, 8)
            }
        }
    }

    private func option(_ name: String, _ value: String) -> some View {
        Button { target = value } label: { if target == value { Label(name, systemImage: "checkmark") } else { Text(name) } }
    }
    private func pill(_ text: String, _ color: Color?) -> some View {
        HStack(spacing: 6) {
            if let color { Circle().fill(color).frame(width: 8, height: 8) }
            Text(text).lineLimit(1)
            Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)).foregroundStyle(Theme.faint)
        }
        .font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.ink)
        .padding(.horizontal, 14).frame(height: 40)
        .glassEffect(.regular.interactive(), in: Capsule())
    }
}

/// Today's tasks, each with ▶ to start a pomodoro on it.
private struct TaskStartList: View {
    @Environment(Store.self) private var store
    var body: some View {
        List {
            ForEach((store.groups().today + store.groups().scheduled).filter { !$0.doneOn(Date()) }) { t in
                Button { store.start(t.id) } label: {
                    HStack { Image(systemName: "play.fill").foregroundStyle(Theme.accentInk); Text(t.title).foregroundStyle(Theme.ink); Spacer(); Text(store.meta(t)).font(.system(size: 12)).foregroundStyle(Theme.muted).lineLimit(1) }
                }
            }
        }
        .navigationTitle("Start on a task")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// The pomodoro settings, shared with the laptop (Settings → Timer there).
struct TimerSettingsRows: View {
    @Environment(Store.self) private var store
    var body: some View {
        @Bindable var store = store
        Section(footer: Text("The same settings as Settings → Timer on the laptop; changes sync.")) {
            Stepper("Work: \(Int(store.pomodoroLength / 60)) min", value: Binding(get: { store.pomodoroLength / 60 }, set: { store.pomodoroLength = $0 * 60 }), in: 5...120, step: 5)
            Stepper("Short break: \(store.pomodoroShort) min", value: $store.pomodoroShort, in: 1...30)
            Stepper("Long break: \(store.pomodoroLong) min", value: $store.pomodoroLong, in: 5...60, step: 5)
            Stepper("Rounds before a long break: \(store.pomodoroEvery)", value: $store.pomodoroEvery, in: 1...12)
            Toggle("Sound when a phase ends", isOn: $store.pomodoroSound).tint(Theme.accent)
        }
    }
}
