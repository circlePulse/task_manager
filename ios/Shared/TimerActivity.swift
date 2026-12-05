// The timer's Live Activity: what it's about (fixed while it runs) and what changes (end time,
// paused). Shared by the app, which starts and updates it, and the widget extension, which draws it.
import ActivityKit
import Foundation

struct TimerAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// When the pomodoro ends, while running.
        var ends: Date
        var paused: Bool
        /// Seconds left, while paused.
        var left: Double
        /// The pomodoro's length in seconds.
        var length: Double
        /// "3:00 Final Paper", the next block today.
        var next: String?
        /// A plain timer: it counts up from `started` (and `left` holds the time so far while paused).
        var countsUp = false
        var started = Date.distantPast
    }
    var taskId: String
    var title: String
    /// The class, or the space.
    var label: String
    var hex: UInt32
}
