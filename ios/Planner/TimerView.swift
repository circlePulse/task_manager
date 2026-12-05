// The Timer tab: a big ring while a pomodoro runs (Pause, Done, Stop), else today's tasks to start one.
// No search here, on purpose.
import SwiftUI

struct TimerView: View {
    @Environment(Store.self) private var store

    var body: some View {
        NavigationStack {
            Group {
                if store.timerPhase == .idle { idle } else { running }
            }
            .navigationTitle("Timer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarLeading) { CloseButton { backToToday(store) } } }
            .scrollContentBackground(.hidden)
        }
    }

    private var running: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            let left = store.remaining(at: ctx.date)
            let progress = 1 - left / store.pomodoroLength
            VStack(spacing: 18) {
                ZStack {
                    Circle().stroke(Theme.line, lineWidth: 12)
                    Circle().trim(from: 0, to: progress).stroke(Theme.accent, style: StrokeStyle(lineWidth: 12, lineCap: .round)).rotationEffect(.degrees(-90))
                        .shadow(color: Theme.accent.opacity(0.4), radius: 8)
                    VStack(spacing: 4) {
                        Text(String(format: "%d:%02d", Int(left) / 60, Int(left) % 60)).font(.mono(54, .semibold)).foregroundStyle(Theme.ink)
                        SmallLabel(store.timerPhase == .paused ? "Paused" : store.timerPhaseName == "work" ? "Pomodoro" : "Break")
                    }
                }
                .frame(width: 240, height: 240).padding(.top, 20)
                Button { store.openTask = store.timerTask } label: { Text(store.task(store.timerTask)?.title ?? "").font(.system(size: 20, weight: .semibold)).foregroundStyle(Theme.ink) }
                GlassEffectContainer(spacing: 12) {
                    HStack(spacing: 12) {
                        if store.timerPhase == .running {
                            Button { store.pause() } label: { Label("Pause", systemImage: "pause.fill").foregroundStyle(Theme.ink).frame(height: 30) }.buttonStyle(.glass)
                        } else {
                            Button { store.resume() } label: { Label("Resume", systemImage: "play.fill").frame(height: 30) }.buttonStyle(.glassProminent).tint(Theme.btn)
                        }
                        Button { if let id = store.timerTask { store.toggle(id) }; store.stop() } label: { Label("Done", systemImage: "checkmark").foregroundStyle(Theme.accentInk).frame(height: 30) }.buttonStyle(.glass)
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

    private var idle: some View {
        List {
            Section(header: SmallLabel("Start a pomodoro on")) {
                ForEach((store.groups().today + store.groups().scheduled).filter { !$0.doneOn(Date()) }) { t in
                    Button { store.start(t.id) } label: {
                        HStack { Image(systemName: "play.fill").foregroundStyle(Theme.accentInk); Text(t.title).foregroundStyle(Theme.ink); Spacer(); Text(store.meta(t)).font(.system(size: 12)).foregroundStyle(Theme.muted).lineLimit(1) }
                    }
                }
            }
            Section {
                Stepper("Pomodoro length: \(Int(store.pomodoroLength / 60)) min", value: Binding(get: { store.pomodoroLength / 60 }, set: { store.pomodoroLength = $0 * 60 }), in: 5...90, step: 5)
            }
        }
    }
}
