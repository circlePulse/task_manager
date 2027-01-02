// The quick box in Planner Native: ⌥Space from any app opens it over whatever you're doing (the
// app stays in the background), to add tasks or find one. Choosing a task opens it in Planner's
// window; clicking elsewhere, esc or ⌥Space again closes it. Settings → Menu bar can turn it off.
import AppKit
import Carbon.HIToolbox
import SwiftUI

@MainActor final class QuickBox: NSObject, NSWindowDelegate {
    static let shared = QuickBox()
    private var panel: QuickBoxPanel?
    private var hotKey: EventHotKeyRef?
    private var handler: EventHandlerRef?

    static var enabled: Bool { UserDefaults.standard.object(forKey: "quickBox") as? Bool ?? true }

    func toggle() { panel?.isVisible == true ? hide() : show() }

    func show() {
        let look = PanelLook(rawValue: UserDefaults.standard.string(forKey: "panelLook") ?? "") ?? .auto
        // After adding, the box closes itself a moment later: only itself, not one opened meanwhile.
        weak var own: QuickBoxPanel?
        let box = SignedInBox(look: look,
                              onOpen: { t in QuickBox.shared.hide(); MainWindow.shared.show(task: t.id) },
                              onClose: { if let own, own === QuickBox.shared.panel { QuickBox.shared.hide() } })
            .environment(Store.shared).environment(SyncService.shared)
        panel?.orderOut(nil)
        let p = QuickBoxPanel(box)
        p.delegate = self
        own = p
        panel = p
        p.show()
    }

    func hide() {
        guard let p = panel else { return }
        p.delegate = nil
        panel = nil
        p.leave()
    }

    /// Clicked somewhere else: it goes, like Spotlight.
    /// Not until macOS is done moving the keys: until then the box may still seem to have them, and
    /// handing them on (QuickBoxPanel.leave) could take them from what was clicked.
    func windowDidResignKey(_ n: Notification) {
        let p = n.object as? QuickBoxPanel
        DispatchQueue.main.async { if let p, p === self.panel, !p.isKeyWindow { self.hide() } }
    }

    // MARK: The shortcut (⌥Space), through Carbon's hot keys: no Accessibility permission needed.

    func updateShortcut() {
        if Self.enabled { register() } else { unregister() }
    }

    private func register() {
        guard hotKey == nil else { return }
        if handler == nil {
            var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
                Task { @MainActor in QuickBox.shared.toggle() }
                return noErr
            }, 1, &spec, nil, &handler)
        }
        let id = EventHotKeyID(signature: OSType(0x504C4E52), id: 1) // "PLNR"
        let status = RegisterEventHotKey(UInt32(kVK_Space), UInt32(optionKey), id, GetApplicationEventTarget(), 0, &hotKey)
        if status != noErr { NSLog("Planner Native: ⌥Space is taken (\(status))"); hotKey = nil }
    }

    private func unregister() {
        if let hotKey { UnregisterEventHotKey(hotKey) }
        hotKey = nil
        hide()
    }
}

/// The box, asking to sign in when the menu bar part is signed out (as its panel does). A build with
/// no Supabase settings has no account to sign in to, and until the saved sign-in has been read
/// nobody knows, so those go on as usual.
private struct SignedInBox: View {
    @Environment(SyncService.self) private var sync
    let look: PanelLook
    let onOpen: (PTask) -> Void
    let onClose: () -> Void
    var body: some View {
        QuickBoxView(look: look, onOpen: onOpen, onClose: onClose,
                     signedOut: sync.configured && sync.ready && sync.userId == nil,
                     onSignIn: { QuickBox.shared.hide(); SignInWindow.show() })
    }
}
