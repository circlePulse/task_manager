// Where the quick box is on the screen: dragged by its field or its foot, it opens again where it was
// left. Near its first place (the middle, a little down from the top) it's drawn in, with a tap on the
// trackpad, as Spotlight does.
import AppKit
import SwiftUI

/// Where the box is kept, as parts of the screen, so it suits any screen: its middle across, and its
/// top edge down from the top (nil: the height it first opens at).
struct BoxSpot: Equatable {
    var x = 0.5
    var top: Double?

    static let key = "quickBoxSpot"
    static var saved: BoxSpot {
        get {
            guard let a = UserDefaults.standard.array(forKey: key) as? [Double], let x = a.first else { return BoxSpot() }
            return BoxSpot(x: x, top: a.count > 1 ? a[1] : nil)
        }
        set {
            if newValue == BoxSpot() { UserDefaults.standard.removeObject(forKey: key) }
            else { UserDefaults.standard.set([newValue.x] + (newValue.top.map { [$0] } ?? []), forKey: key) }
        }
    }

    /// The height of its first place: the box's top edge.
    static func home(_ a: NSRect) -> CGFloat { a.maxY - a.height * 0.12 - QuickBoxPanel.room }

    /// The middle of the box's top edge, for a box this size, kept on the screen.
    func place(_ box: NSSize, in a: NSRect) -> NSPoint {
        let half = box.width / 2
        let mid = a.width <= box.width ? a.midX : min(max(a.minX + a.width * x, a.minX + half), a.maxX - half)
        let y = top.map { a.maxY - a.height * $0 } ?? Self.home(a)
        return NSPoint(x: mid.rounded(), y: min(max(y, a.minY + box.height), a.maxY).rounded())
    }
}

/// A drag of the box: where on it the pointer took hold, and which of its lines it's drawn to.
struct BoxMove {
    /// From the pointer to the middle of the box's top edge.
    let hold: NSSize
    let from: NSPoint
    var moved = false
    var onMiddle: Bool, onHome: Bool

    /// It's drawn in this near to a line, and let go a little farther off, so it doesn't flicker.
    static let near: CGFloat = 10, far: CGFloat = 18

    /// The middle of the box's top edge for the pointer at `p`, and whether it has just met a line.
    /// The height only draws it in on the middle line: anywhere else it isn't "back in its place".
    mutating func at(_ p: NSPoint, in a: NSRect) -> (NSPoint, met: Bool) {
        var to = NSPoint(x: p.x + hold.width, y: min(p.y + hold.height, a.maxY))
        let home = BoxSpot.home(a), was = (onMiddle, onHome)
        onMiddle = abs(to.x - a.midX) <= (onMiddle ? Self.far : Self.near)
        onHome = onMiddle && abs(to.y - home) <= (onHome ? Self.far : Self.near)
        if onMiddle { to.x = a.midX }
        if onHome { to.y = home }
        return (to, (onMiddle && !was.0) || (onHome && !was.1))
    }
}

extension QuickBoxPanel {
    private var topMiddle: NSPoint { NSPoint(x: frame.midX, y: frame.maxY - Self.room) }

    func moveBegan() {
        let p = pointer, t = topMiddle
        guard let a = area(at: p) else { return }
        let mid = abs(t.x - a.midX) < 1
        moving = BoxMove(hold: NSSize(width: t.x - p.x, height: t.y - p.y), from: p, onMiddle: mid, onHome: mid && abs(t.y - BoxSpot.home(a)) < 1)
    }

    func moveOn() {
        let p = pointer
        guard var m = moving, let a = area(at: p) else { return }
        // A click that slips a point or two isn't a drag.
        if !m.moved, hypot(p.x - m.from.x, p.y - m.from.y) < 3 { return }
        m.moved = true
        let (to, met) = m.at(p, in: a)
        moving = m
        setFrameOrigin(NSPoint(x: (to.x - frame.width / 2).rounded(), y: (to.y + Self.room - frame.height).rounded()))
        if met { tap() }
    }

    func moveEnded() {
        guard let m = moving else { return }
        moving = nil
        guard m.moved, let a = area(at: pointer) else { return }
        let t = topMiddle
        spot = BoxSpot(x: m.onMiddle ? 0.5 : (t.x - a.minX) / a.width, top: m.onHome ? nil : (a.maxY - t.y) / a.height)
        BoxSpot.saved = spot
    }
}

/// The part of the box that moves it. A view of its own rather than SwiftUI's window drag, which
/// leaves the moving to macOS: here the box can be drawn in on the way.
struct BoxMover: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { Mover() }
    func updateNSView(_ v: NSView, context: Context) {}

    final class Mover: NSView {
        private var box: QuickBoxPanel? { window as? QuickBoxPanel }
        override var mouseDownCanMoveWindow: Bool { false }
        override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
        override func mouseDown(with e: NSEvent) { box?.moveBegan() }
        override func mouseDragged(with e: NSEvent) { box?.moveOn() }
        override func mouseUp(with e: NSEvent) { box?.moveEnded() }
    }
}
