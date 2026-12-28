// How a message moves when it's swiped away: whether letting go sends it off or springs it back,
// and how it travels. Only numbers here; ToastSwipe.swift draws it.
import Foundation

enum ToastFlick {
    enum Axis { case across, along }

    /// How far it would coast on after being let go, in seconds of its speed.
    static let coast = 0.12
    /// How far it must get, coasting included, to leave: to either side, or off its own edge.
    static let farAcross = 90.0, farAlong = 28.0

    /// Where the message is for a finger that has moved `d` along an axis. It follows exactly, but
    /// away from its own edge (`edge`: -1 is up, 1 is down, 0 both ways) it only gives a little, like elastic.
    static func follow(_ d: Double, edge: Double) -> Double {
        guard edge != 0, d * edge < 0 else { return d }
        let room = 36.0
        return d.sign == .minus ? -(1 - 1 / (-d * 0.5 / room + 1)) * room : (1 - 1 / (d * 0.5 / room + 1)) * room
    }

    /// Let go `at` this far from its place, moving at `speed` (points a second): the way it leaves
    /// (-1 or 1), or nil when it goes back. A flick needs little distance, a slow drag more; one
    /// thrown back toward its place stays.
    static func leaves(at d: Double, speed: Double, axis: Axis, edge: Double) -> Double? {
        let end = d + speed * coast
        guard abs(end) > (axis == .across ? farAcross : farAlong) else { return nil }
        let way = end < 0 ? -1.0 : 1.0
        return axis == .along && way != edge ? nil : way
    }

    /// The way out over `distance`: it keeps the speed it was let go at and gathers more if that
    /// was slow. `start` is its first speed as a share of the average (1: steady all the way).
    static func exit(_ distance: Double, speed: Double) -> (seconds: Double, start: Double) {
        let v = max(0, speed)
        let seconds = min(0.32, max(0.1, distance / max(v, 1)))
        return (seconds, min(1, v * seconds / max(distance, 1)))
    }

    /// The spring back's first speed, as SwiftUI counts it: a share of the way back per second.
    static func springSpeed(from d: Double, speed: Double) -> Double {
        abs(d) < 1 ? 0 : max(-25, min(25, speed / -d))
    }
}
