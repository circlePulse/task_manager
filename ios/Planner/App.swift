// The app: three tabs (Today, Timer, More), the task page as a sheet over everything, toasts,
// and the question when a task's last block is ticked off.
import SwiftUI

@main
struct PlannerApp: App {
    @State private var store = Store()
    var body: some Scene {
        WindowGroup { RootView().environment(store) }
    }
}

/// Lets a task id drive `.sheet(item:)`.
struct TaskRef: Identifiable { let id: String }

struct RootView: View {
    @Environment(Store.self) private var store

    var body: some View {
        @Bindable var store = store
        TabView(selection: $store.tab) {
            TodayView().tabItem { Label("Today", systemImage: "calendar") }.tag(0)
            TimerView().tabItem { Label("Timer", systemImage: "timer") }.tag(1)
            MoreView().tabItem { Label("More", systemImage: "ellipsis.circle") }.tag(2)
        }
        .sheet(item: Binding(get: { store.openTask.map(TaskRef.init) }, set: { store.openTask = $0?.id })) { ref in
            TaskPage(id: ref.id).environment(store).presentationDragIndicator(.visible)
        }
        .alert(finishTitle, isPresented: Binding(get: { store.pendingFinish != nil }, set: { if !$0 { store.pendingFinish = nil } })) {
            Button("Finish task") { if let id = store.pendingFinish { store.update(id) { $0.done = true }; store.say("Done: \(store.task(id)?.title ?? "")") }; store.pendingFinish = nil }
            Button("Keep open", role: .cancel) { store.pendingFinish = nil }
        } message: { Text("That was its last block. Finish it, or keep it open to block more time.") }
        .overlay(alignment: .top) {
            if let t = store.toast {
                Text(t).font(.subheadline).padding(.horizontal, 14).padding(.vertical, 10)
                    .background(.regularMaterial, in: Capsule()).padding(.top, 4)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.snappy, value: store.toast)
    }

    private var finishTitle: String { "Finish \(store.task(store.pendingFinish)?.title ?? "task")?" }
}

/// A task's checkbox: done, or done for today on a multi-day task.
struct CheckButton: View {
    @Environment(Store.self) private var store
    let task: PTask
    var day = Date()
    var body: some View {
        Button { store.toggle(task.id, on: day) } label: {
            Image(systemName: task.doneOn(day) ? "checkmark.square.fill" : "square").font(.title3)
                .foregroundStyle(task.doneOn(day) ? Color.green : Color.secondary)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(task.doneOn(day) ? "Not done: \(task.title)" : "Done: \(task.title)")
    }
}

/// One task in a list: checkbox, title, the second line; tap opens it; swipe for actions.
struct TaskRow: View {
    @Environment(Store.self) private var store
    let task: PTask
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            CheckButton(task: task)
            VStack(alignment: .leading, spacing: 2) {
                Text(task.title).strikethrough(task.doneOn(Date())).foregroundStyle(task.doneOn(Date()) ? .secondary : .primary)
                let meta = store.meta(task)
                if !meta.isEmpty { Text(meta).font(.caption).foregroundStyle(.secondary) }
            }
            Spacer()
            Circle().fill(store.color(of: task)).frame(width: 8, height: 8).padding(.top, 6)
        }
        .contentShape(Rectangle())
        .onTapGesture { store.openTask = task.id }
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            Button { store.toggle(task.id) } label: { Label(task.isMultiDay ? "Done today" : "Done", systemImage: "checkmark") }.tint(.green)
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            Button(role: .destructive) { store.delete(task.id) } label: { Label("Delete", systemImage: "trash") }
            Button { store.tomorrow(task.id) } label: { Label("Tomorrow", systemImage: "arrow.right") }.tint(.blue)
        }
    }
}
