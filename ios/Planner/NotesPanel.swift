// The notes bar's + panel: it takes the keyboard's place, with the cursor left where it is, and has
// what goes in as a block of its own: a divider, a photo or video, a file, and a table whose size
// you pick by dragging over squares. (The web view's typing view is given another input view,
// which is how iOS swaps a keyboard for something else.)
import ObjectiveC
import SwiftUI
import WebKit

nonisolated(unsafe) private var panelKey: UInt8 = 0

/// Teach the typing view's own class (made in hideAccessoryBar) to show the panel when it's given one.
func addPanelSupport(to made: AnyClass, base: AnyClass) {
    let sel = #selector(getter: UIResponder.inputView)
    typealias Getter = @convention(c) (AnyObject, Selector) -> UIView?
    let own = class_getInstanceMethod(base, sel).map { unsafeBitCast(method_getImplementation($0), to: Getter.self) }
    let view: @convention(block) (AnyObject) -> UIView? = { me in objc_getAssociatedObject(me, &panelKey) as? UIView ?? own?(me, sel) }
    class_addMethod(made, sel, imp_implementationWithBlock(view), "@@:")
}

extension NotesBridge {
    private var typingView: UIView? { web?.scrollView.subviews.first { String(describing: type(of: $0)).hasPrefix("WKContent") } }

    func openPanel() {
        guard let v = typingView else { return }
        // As tall as the keyboard it takes the place of, so nothing above moves.
        let bottom = v.window?.safeAreaInsets.bottom ?? 34
        let height = max(keyboardHeight, NotesPanel.height + bottom)
        let host = UIHostingController(rootView: NotesPanel(bridge: self).tint(Theme.accent))
        host.view.backgroundColor = .clear
        host.safeAreaRegions = []
        let holder = PanelHolder(frame: CGRect(x: 0, y: 0, width: v.window?.bounds.width ?? 393, height: height), inputViewStyle: .keyboard)
        holder.host = host
        host.view.frame = holder.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        holder.addSubview(host.view)
        objc_setAssociatedObject(v, &panelKey, holder, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        panel = true
        v.reloadInputViews()
    }
    /// Back to the keyboard (or, once the notes aren't being written in, just gone).
    func closePanel() {
        guard panel else { return }
        panel = false
        guard let v = typingView else { return }
        objc_setAssociatedObject(v, &panelKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        v.reloadInputViews()
    }
}

private final class PanelHolder: UIInputView {
    /// Kept with the view, which is all iOS holds on to.
    var host: UIViewController?
    override var intrinsicContentSize: CGSize { CGSize(width: UIView.noIntrinsicMetric, height: frame.height) }
}

struct NotesPanel: View {
    static let height: CGFloat = 272
    let bridge: NotesBridge

    var body: some View {
        VStack(spacing: 14) {
            HStack(spacing: 10) {
                tile("minus", "Divider") { bridge.run("divider") }
                tile("photo", "Photo") { bridge.pickingMedia = true }
                tile("paperclip", "File") { bridge.pickingFile = true }
            }
            TableSizePicker { cols, rows in bridge.closePanel(); bridge.run("table", "\(cols)x\(rows)") }
        }
        .foregroundStyle(Theme.ink)
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }

    private func tile(_ img: String, _ name: String, _ run: @escaping () -> Void) -> some View {
        Button { bridge.closePanel(); run() } label: {
            VStack(spacing: 6) {
                Image(systemName: img).font(.system(size: 19, weight: .medium)).frame(height: 22)
                Text(name).font(.system(size: 13))
            }
            .frame(maxWidth: .infinity).frame(height: 66)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16)).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name == "Photo" ? "Photo or video" : name)
    }
}

/// Drag over the squares to size a table and let go to add it; or tap the square at its corner.
/// Letting go well outside the squares adds nothing.
private struct TableSizePicker: View {
    let add: (Int, Int) -> Void
    private let cols = 6, rows = 5, box = CGSize(width: 30, height: 26), gap: CGFloat = 5
    @State private var size: (cols: Int, rows: Int)?

    var body: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(spacing: gap) {
                ForEach(1...rows, id: \.self) { r in
                    HStack(spacing: gap) {
                        ForEach(1...cols, id: \.self) { c in
                            let on = size.map { c <= $0.cols && r <= $0.rows } ?? false
                            RoundedRectangle(cornerRadius: 5).fill(on ? Theme.accent.opacity(0.35) : Theme.field)
                                .overlay(RoundedRectangle(cornerRadius: 5).stroke(on ? Theme.accent : Theme.line))
                                .frame(width: box.width, height: box.height)
                                .accessibilityElement().accessibilityLabel("Table, \(c) by \(r)").accessibilityAddTraits(.isButton)
                                .accessibilityAction { add(c, r) }
                        }
                    }
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { size = at($0.location) }.onEnded { g in
                let s = at(g.location)
                size = nil
                if let s { add(s.cols, s.rows) }
            })
            .sensoryFeedback(.selection, trigger: size.map { $0.cols * 10 + $0.rows })
            VStack(alignment: .leading, spacing: 5) {
                Text("Table").font(.system(size: 17, weight: .semibold))
                if let s = size { Text("\(s.cols) × \(s.rows)").font(.mono(15, .medium)).foregroundStyle(Theme.accentInk) }
                Text(size == nil ? "Drag over the squares, then let go" : "Let go to add it").font(.system(size: 13)).foregroundStyle(Theme.muted)
            }
            .padding(.top, 4)
            .accessibilityHidden(true)
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
    }

    private func at(_ p: CGPoint) -> (cols: Int, rows: Int)? {
        let w = box.width + gap, h = box.height + gap, slack: CGFloat = 40
        guard p.x > -slack, p.y > -slack, p.x < w * CGFloat(cols) + slack, p.y < h * CGFloat(rows) + slack else { return nil }
        return (min(cols, max(1, Int(p.x / w) + 1)), min(rows, max(1, Int(p.y / h) + 1)))
    }
}
