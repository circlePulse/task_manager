// The quick box's text field: what quick add understood is coloured as you type, in the field
// itself (the laptop's SmartInput colours: keywords purple, days and lengths green, due red, class
// and space blue), with the Mac's own caret and editing. It also hands the box its keys.
import SwiftUI
import AppKit

enum BoxKey { case up, down, enter, commandEnter, escape, tab, backTab }

struct HighlightField: NSViewRepresentable {
    @Binding var text: String
    var placeholder: String
    var size: CGFloat = 22
    /// Coloured runs for the text.
    var marks: (String) -> [(NSRange, NSColor, underline: Bool)]
    /// A key the box handles; true when it did.
    var onKey: (BoxKey) -> Bool

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeNSView(context: Context) -> NSTextField {
        let f = NSTextField()
        f.isBordered = false
        f.drawsBackground = false
        f.focusRingType = .none
        f.font = .systemFont(ofSize: size)
        f.textColor = NSColor(Theme.ink)
        f.cell?.wraps = false
        f.cell?.isScrollable = true
        f.placeholderAttributedString = NSAttributedString(string: placeholder, attributes: [.font: NSFont.systemFont(ofSize: size), .foregroundColor: NSColor(Theme.faint)])
        f.delegate = context.coordinator
        DispatchQueue.main.async { f.window?.makeFirstResponder(f) }
        return f
    }

    func updateNSView(_ f: NSTextField, context: Context) {
        context.coordinator.parent = self
        if f.stringValue != text { f.stringValue = text }
        context.coordinator.recolor(f)
    }

    final class Coordinator: NSObject, NSTextFieldDelegate {
        var parent: HighlightField
        init(_ p: HighlightField) { parent = p }

        func controlTextDidChange(_ n: Notification) {
            guard let f = n.object as? NSTextField else { return }
            parent.text = f.stringValue
            recolor(f)
        }

        /// Colours the text being edited (the field editor's), leaving the caret and selection be.
        func recolor(_ f: NSTextField) {
            guard let tv = f.currentEditor() as? NSTextView, let ts = tv.textStorage else { return }
            let s = ts.string, all = NSRange(location: 0, length: (s as NSString).length)
            ts.beginEditing()
            ts.setAttributes([.font: NSFont.systemFont(ofSize: parent.size), .foregroundColor: NSColor(Theme.ink)], range: all)
            for (r, c, u) in parent.marks(s) where NSMaxRange(r) <= all.length {
                ts.addAttribute(.foregroundColor, value: c, range: r)
                if u { ts.addAttributes([.underlineStyle: NSUnderlineStyle.single.rawValue | NSUnderlineStyle.patternDot.rawValue, .underlineColor: c], range: r) }
            }
            ts.endEditing()
            tv.typingAttributes = [.font: NSFont.systemFont(ofSize: parent.size), .foregroundColor: NSColor(Theme.ink)]
        }

        func control(_ c: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
            switch sel {
            case #selector(NSResponder.moveUp(_:)): return parent.onKey(.up)
            case #selector(NSResponder.moveDown(_:)): return parent.onKey(.down)
            case #selector(NSResponder.cancelOperation(_:)): return parent.onKey(.escape)
            case #selector(NSResponder.insertTab(_:)): return parent.onKey(.tab)
            case #selector(NSResponder.insertBacktab(_:)): return parent.onKey(.backTab)
            case #selector(NSResponder.insertNewline(_:)):
                return parent.onKey(NSApp.currentEvent?.modifierFlags.contains(.command) == true ? .commandEnter : .enter)
            // ⌘↩ has no command of its own: it comes as noop:, told apart by its key.
            case Selector(("noop:")):
                guard let e = NSApp.currentEvent, e.type == .keyDown, e.modifierFlags.contains(.command), e.keyCode == 36 || e.keyCode == 76 else { return false }
                return parent.onKey(.commandEnter)
            default: return false
            }
        }
    }
}

/// Quick add's colours for a line (several tasks and parts too), as runs for HighlightField.
@MainActor func quickAddRuns(_ text: String, store: Store) -> [(NSRange, NSColor, underline: Bool)] {
    batchMarks(text, store: store).map { m in (NSRange(m.range, in: text), NSColor(Theme.color(m.kind)), m.kind == .cls) }
}
