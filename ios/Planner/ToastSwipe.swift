// Swiping a message away: it follows the finger, flies off at the speed it's let go at, and springs
// back when that wasn't enough. To either side, or off its own edge (up at the top of the screen,
// down above the card). Its time stands still meanwhile. The numbers are in ToastFlick.swift.
import SwiftUI

struct ToastSwipe: ViewModifier {
    @Environment(Store.self) private var store
    @Environment(\.accessibilityReduceMotion) private var still
    let id: UUID
    /// Its own edge: -1 at the top of the screen, 1 above the card.
    let edge: Double
    let screen: CGSize
    @State private var axis: ToastFlick.Axis?
    /// The slip before the swipe began, left out so that the message doesn't jump to the finger.
    @State private var slip = 0.0
    @State private var off = 0.0
    @State private var gone = false
    /// The message the finger took hold of: if another takes its place, the rest of the swipe does nothing.
    @State private var held: UUID?
    /// True while a finger swipes. Unlike the gesture's own end, it also ends when iOS takes the touch away.
    @GestureState private var swiping = false

    /// Far enough that a tap on a button, even a sloppy one, is still a tap.
    private static let start = 12.0

    func body(content: Content) -> some View {
        content
            .contentShape(Rectangle())
            // Before the buttons: a swipe can start on one without pressing it.
            .highPriorityGesture(swipe)
            // One piece: without this the green line runs ahead of the rest as it flies.
            .geometryGroup()
            .opacity(gone && (still || axis == .along) ? 0 : 1)
            .offset(x: axis == .across ? off : 0, y: axis == .along ? off : 0)
            .onChange(of: swiping) { _, on in if !on { if held == id && !gone { back(0) }; held = nil } }
            // Another message took its place: it starts where messages do.
            .onChange(of: id) { set { axis = nil; off = 0; gone = false } }
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: Self.start, coordinateSpace: .global)
            .updating($swiping) { _, on, _ in on = true }
            .onChanged { v in
                guard !gone else { return }
                if held == nil {
                    held = id
                    let a: ToastFlick.Axis = abs(v.translation.width) > abs(v.translation.height) ? .across : .along
                    set { axis = a; slip = max(-Self.start, min(Self.start, moved(v.translation, a))) }
                    store.holdToast()
                }
                guard held == id, let axis else { return }
                set { off = place(v, axis) }
            }
            .onEnded { v in
                guard !gone, held == id, let axis else { return }
                let at = place(v, axis), speed = moved(v.velocity, axis)
                if let way = ToastFlick.leaves(at: at, speed: speed, axis: axis, edge: edge) { leave(way, from: at, speed: speed * way, axis) } else { back(speed) }
            }
    }

    private func moved(_ s: CGSize, _ a: ToastFlick.Axis) -> Double { a == .across ? s.width : s.height }
    private func place(_ v: DragGesture.Value, _ a: ToastFlick.Axis) -> Double {
        ToastFlick.follow(moved(v.translation, a) - slip, edge: a == .across ? 0 : edge)
    }
    /// At once, whatever is animating.
    private func set(_ change: () -> Void) {
        var t = Transaction(); t.disablesAnimations = true
        withTransaction(t, change)
    }

    private func leave(_ way: Double, from: Double, speed: Double, _ a: ToastFlick.Axis) {
        let id = id
        if still {
            withAnimation(.easeOut(duration: 0.15), completionCriteria: .logicallyComplete) { gone = true } completion: { store.dismissToast(id) }
            return
        }
        // Sideways it leaves the screen; the other way it's a short trip, so it also fades.
        let to = a == .across ? screen.width : 130
        let (seconds, s) = ToastFlick.exit(max(1, to - from * way), speed: speed)
        // Steady acceleration from the finger's speed (this curve is s·t + (1−s)·t²).
        withAnimation(.timingCurve(1 / 3, s / 3, 2 / 3, (1 + s) / 3, duration: seconds), completionCriteria: .logicallyComplete) {
            off = to * way; gone = true
        } completion: { store.dismissToast(id) }
    }

    private func back(_ speed: Double) {
        guard store.toastHeld else { return }
        store.releaseToast()
        withAnimation(still ? .easeOut(duration: 0.15) : .interpolatingSpring(mass: 1, stiffness: 260, damping: 21, initialVelocity: ToastFlick.springSpeed(from: off, speed: speed))) { off = 0 }
    }
}

/// The green line that runs down until the message goes. It stands still while the message is
/// swiped. Drawn from the clock rather than animated: an animation can't be stopped midway without a flash.
struct ToastBar<S: Shape>: View {
    @Environment(Store.self) private var store
    let seconds: Double
    let shape: S
    var body: some View {
        TimelineView(.animation(paused: store.toastHeld)) { ctx in
            let left = store.toastHeld ? store.toastLeft : store.toastEnds.timeIntervalSince(ctx.date)
            GeometryReader { g in shape.fill(Theme.accent).frame(width: g.size.width * max(0, min(1, left / seconds))) }
        }
    }
}
