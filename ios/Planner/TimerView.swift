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
        }
    }

    private var running: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            let left = store.remaining(at: ctx.date)
            let progress = 1 - left / store.pomodoroLength
            VStack(spacing: 18) {
                ZStack {
                    Circle().stroke(Color.secondary.opacity(0.2), lineWidth: 14)
                    Circle().trim(from: 0, to: progress).stroke(Color.green, style: StrokeStyle(lineWidth: 14, lineCap: .round)).rotationEffect(.degrees(-90))
                    VStack {
                        Text(String(format: "%d:%02d", Int(left) / 60, Int(left) % 60)).font(.system(size: 52, weight: .bold, design: .rounded)).monospacedDigit()
                        Text(store.timerPhase == .paused ? "Paused" : "Pomodoro").foregroundStyle(.secondary)
                    }
                }
                .frame(width: 240, height: 240).padding(.top, 20)
                Text(store.task(store.timerTask)?.title ?? "").font(.title3.weight(.semibold))
                HStack(spacing: 12) {
                    if store.timerPhase == .running { Button("Pause") { store.pause() } } else { Button("Resume") { store.resume() } }
                    Button("Done") { if let id = store.timerTask { store.toggle(id) }; store.stop() }
                    Button("Stop", role: .destructive) { store.stop() }
                }
                .buttonStyle(.bordered).controlSize(.large)
                List {
                    Section("Up next") {
                        ForEach(store.blocks(on: Date()).filter { $0.start > Date() && !$0.done }.sorted { $0.start < $1.start }.prefix(3)) { b in
                            Text("\(fmtTime(b.start)) \(store.task(b.taskId)?.title ?? "")")
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
    }

    private var idle: some View {
        List {
            Section("Start a pomodoro on") {
                ForEach((store.groups().today + store.groups().scheduled).filter { !$0.doneOn(Date()) }) { t in
                    Button { store.start(t.id) } label: {
                        HStack { Image(systemName: "play.fill").foregroundStyle(.green); Text(t.title).foregroundStyle(.primary); Spacer(); Text(store.meta(t)).font(.caption).foregroundStyle(.secondary).lineLimit(1) }
                    }
                }
            }
            Section {
                Stepper("Pomodoro length: \(Int(store.pomodoroLength / 60)) min", value: Binding(get: { store.pomodoroLength / 60 }, set: { store.pomodoroLength = $0 * 60 }), in: 5...90, step: 5)
            }
        }
    }
}
