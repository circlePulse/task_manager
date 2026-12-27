// Quick Box Lab: the quick box (Mac/QuickBox) on its own, to try its look and feel. Sample tasks
// only (the iPhone app's screenshot sample), nothing synced. A small window shows and hides the
// box and switches its look; the box itself floats over everything on a see-through window.
import SwiftUI

@main @MainActor enum Lab {
    static func main() {
        #if DEBUG
        // -selfTest <folder>: tries the box off screen, with no window of the lab's own (SelfTest.swift).
        if SelfTest.folder != nil {
            UserDefaults.standard.set(true, forKey: "shotSample")
            Theme.registerFonts()
            SelfTest.main()
            return
        }
        #endif
        QuickBoxLabApp.main()
    }
}

struct QuickBoxLabApp: App {
    init() {
        // The sample tasks, before the store is first used; nothing is read from or written to sync.
        UserDefaults.standard.set(true, forKey: "shotSample")
        Theme.registerFonts()
    }
    var body: some Scene {
        Window("Quick Box Lab", id: "lab") { LabControls().environment(Store.shared) }
            .windowResizability(.contentSize)
    }
}

@MainActor @Observable final class LabBox {
    static let shared = LabBox()
    var shown = false
    var look: PanelLook = .auto { didSet { if shown { hide(); show() } } }
    var closeAfterAdding = true
    var lastOpened: String?
    private var panel: QuickBoxPanel?

    func toggle() { shown ? hide() : show() }

    func show() {
        let box = QuickBoxView(look: look, onOpen: { [weak self] t in self?.lastOpened = t.title; self?.hide() },
                               onClose: { [weak self] in self?.hide() }, closeAfterAdding: closeAfterAdding)
            .environment(Store.shared)
        panel?.orderOut(nil)
        panel = QuickBoxPanel(box)
        panel?.showCentred()
        shown = true
    }

    func hide() {
        panel?.orderOut(nil)
        panel = nil
        shown = false
    }
}

struct LabControls: View {
    @State private var box = LabBox.shared
    var body: some View {
        @Bindable var box = box
        VStack(alignment: .leading, spacing: 12) {
            Button(box.shown ? "Hide the box" : "Show the box") { box.toggle() }
                .keyboardShortcut(.space, modifiers: .option)
                .controlSize(.large).buttonStyle(.borderedProminent)
            Picker("Look", selection: $box.look) {
                ForEach(PanelLook.allCases, id: \.rawValue) { Text($0.label).tag($0) }
            }
            Toggle("Close after adding", isOn: $box.closeAfterAdding)
            if let t = box.lastOpened { Text("Would open: \(t)").font(.callout).foregroundStyle(.secondary) }
            Text("Sample tasks only. ⌥Space here also shows and hides the box. In the box: type to add or find, ↑↓ choose, ↩ add or open, ⌘↩ tick off, esc close.")
                .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
        .padding(18)
        .frame(width: 320)
    }
}
