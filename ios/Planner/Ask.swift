// Questions the app asks by itself, over whatever is open (a task's page, the Timer, a list): whether
// to finish a multi-day task with subtasks still open, and whether to tick off a block you've tracked
// most of. They're shown from the screen on top, because a SwiftUI alert only shows from its own.
import SwiftUI

struct Ask {
    /// The same question isn't lined up twice.
    let id: String
    let title: String
    let message: String
    let yes: String
    var no = "Cancel"
    /// Asked either way, before `run`.
    var answered: () -> Void = {}
    let run: () -> Void
}

@MainActor enum Asker {
    private static var waiting: [Ask] = []
    private static var working: Task<Void, Never>?
    private static weak var showing: UIAlertController?
    private static var busy: Bool { showing?.presentingViewController != nil || !waiting.isEmpty }

    /// Asks as soon as it can: once the app is on screen and nothing is opening or closing. (Done
    /// on the Live Activity can finish a task while the app is away: the question waits for it.)
    static func ask(_ a: Ask) {
        guard !waiting.contains(where: { $0.id == a.id }) else { return }
        waiting.append(a)
        guard working == nil else { return }
        working = Task {
            while let next = waiting.first {
                if present(next) { waiting.removeFirst() } else { try? await Task.sleep(for: .milliseconds(250)) }
            }
            working = nil
        }
    }

    /// The app's screens, from the calendar up (not the messages' window).
    private static var screens: [UIViewController] {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
        guard let root = scene?.windows.first(where: { $0.windowLevel == .normal && !$0.isHidden })?.rootViewController else { return [] }
        return Array(sequence(first: root) { $0.presentedViewController })
    }

    private static func present(_ a: Ask) -> Bool {
        guard let top = screens.last, !(top is UIAlertController), !top.isBeingPresented, !top.isBeingDismissed, top.viewIfLoaded?.window != nil else { return false }
        let box = UIAlertController(title: a.title, message: a.message, preferredStyle: .alert)
        box.addAction(UIAlertAction(title: a.no, style: .cancel) { _ in a.answered() })
        let yes = UIAlertAction(title: a.yes, style: .default) { _ in a.answered(); withAnimation(.snappy) { a.run() } }
        box.addAction(yes)
        box.preferredAction = yes
        top.present(box, animated: true)
        showing = box
        return box.presentingViewController != nil
    }

    /// Called now and then, and as the timer stops: asks about one block, when nothing else is going
    /// on (a page or a sheet open, a drag, something being added).
    static func checkBlocks(_ s: Store) {
        guard !busy, screens.count == 2, s.calDraft == nil, !s.draggingTask, let (b, tracked) = s.blockToAsk(), let t = s.task(b.taskId) else { return }
        ask(Ask(id: b.id, title: "Tick off \(t.title), \(fmtRange(b.start, b.end))?",
                message: "You tracked \(fmtMinutes(Int(tracked / 60))) of this \(fmtMinutes(Int(b.end.timeIntervalSince(b.start) / 60))) block.",
                yes: "Tick it off", no: "Not yet", answered: { s.noteAsked(b.id) }) {
            // Ticked meanwhile (on the laptop): nothing to do. Its time is tracked already.
            if s.blocks.contains(where: { $0.id == b.id && !$0.done }) { s.tickBlock(b.id, log: false) }
        })
    }
}
