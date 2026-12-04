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

/// The calendar is always underneath; everything else lives in one iOS sheet over it (like Find My):
/// search at the top, then the lists, the timer or More, and the Today · Timer · More row at the bottom.
struct RootView: View {
    @Environment(Store.self) private var store

    var body: some View {
        @Bindable var store = store
        TodayView()
            .sheet(isPresented: .constant(true)) {
                SheetRoot()
                    .environment(store)
                    .presentationDetents([.height(150), .medium, .large], selection: $store.detent)
                    .presentationBackgroundInteraction(.enabled(upThrough: .medium))
                    .presentationDragIndicator(.visible)
                    .interactiveDismissDisabled()
            }
    }
}

/// What the sheet holds. Task pages, questions and toasts are shown from here, since the sheet is
/// what's on top.
struct SheetRoot: View {
    @Environment(Store.self) private var store
    @State private var newTitle = ""

    var body: some View {
        @Bindable var store = store
        VStack(spacing: 0) {
            switch store.tab {
            case 1: TimerView()
            case 2: MoreView()
            default: TodayPanel()
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { tabRow }
        .sheet(item: Binding(get: { store.openTask.map(TaskRef.init) }, set: { store.openTask = $0?.id })) { ref in
            TaskPage(id: ref.id).environment(store).presentationDragIndicator(.visible)
        }
        .alert(finishTitle, isPresented: Binding(get: { store.pendingFinish != nil }, set: { if !$0 { store.pendingFinish = nil } })) {
            Button("Finish task") { if let id = store.pendingFinish { store.update(id) { $0.done = true }; store.say("Done: \(store.task(id)?.title ?? "")") }; store.pendingFinish = nil }
            Button("Keep open", role: .cancel) { store.pendingFinish = nil }
        } message: { Text("That was its last block. Finish it, or keep it open to block more time.") }
        .alert("New task at \(store.createAt.map(fmtTime) ?? "")", isPresented: Binding(get: { store.createAt != nil }, set: { if !$0 { store.createAt = nil } })) {
            TextField("Title", text: $newTitle).autocorrectionDisabled()
            Button("Add") {
                if let a = store.createAt, !newTitle.isEmpty { let id = store.add(parseQuickAdd(newTitle, store: store)); store.addBlock(id, start: a) }
                newTitle = ""; store.createAt = nil
            }
            Button("Cancel", role: .cancel) { newTitle = ""; store.createAt = nil }
        }
        .overlay(alignment: .top) {
            if let t = store.toast {
                Text(t).font(.subheadline).padding(.horizontal, 14).padding(.vertical, 10)
                    .background(.regularMaterial, in: Capsule()).padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.snappy, value: store.toast)
    }

    /// Today · Timer · More, at the foot of the sheet. Timer and More open the sheet all the way.
    private var tabRow: some View {
        HStack {
            tab(0, "Today", "calendar")
            tab(1, "Timer", "timer")
            tab(2, "More", "ellipsis.circle")
        }
        .padding(.top, 6).padding(.bottom, 2)
        .background(.bar)
    }

    private func tab(_ i: Int, _ name: String, _ icon: String) -> some View {
        Button {
            store.tab = i
            if i != 0 { store.detent = .large } else if store.detent == .large { store.detent = .medium }
        } label: {
            VStack(spacing: 2) { Image(systemName: icon).font(.title3); Text(name).font(.caption2) }
                .frame(maxWidth: .infinity)
                .foregroundStyle(store.tab == i ? Color.accentColor : Color.secondary)
        }
        .buttonStyle(.plain)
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
