#if DEBUG
// Checks that a timer started ahead of its block's time takes away that block's reminder: what iOS
// has scheduled after each change of the timer, and (for UITests/ReminderTests.swift) a real one.
import SwiftUI
import UserNotifications

/// Launch with -checkTimerReminders YES, without the sample; it clears the app's data, so only in the
/// simulator. Prints and exits.
@MainActor func checkTimerReminders(_ s: Store) {
    #if targetEnvironment(simulator)
    Task { @MainActor in
        let center = UNUserNotificationCenter.current(), now = Date(), today = startOfDay(now), m = minutesOf(now)
        guard m + 150 < 1440 else { print("TIMER REMINDERS: failed, too late in the day to check"); exit(1) }
        _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge, .provisional])
        NotifyPrefs().save()
        center.removeAllPendingNotificationRequests()
        s.records.wipe(); s.load()
        s.tasks = [PTask(id: "a", title: "Essay", doDate: today), PTask(id: "a1", title: "Outline", parentId: "a"), PTask(id: "a2", title: "Draft", parentId: "a"), PTask(id: "b", title: "Anki", doDate: today)]
        func block(_ id: String, _ task: String, _ day: Date, _ min: Int) -> Block { Block(id: id, taskId: task, start: at(day, min), end: at(day, min + 30)) }
        s.blocks = [block("a-soon", "a", today, m + 30), block("b-soon", "b", today, m + 60), block("a-later", "a", today, m + 120), block("a-tomorrow", "a", addDays(today, 1), 600)]
        s.reconcile()

        var failed = 0, n = 0
        /// The blocks iOS will remind about, once the app has followed the change by itself.
        func expect(_ want: [String], _ what: String) async {
            try? await Task.sleep(for: .milliseconds(1800))
            // On a slow Mac the app takes longer to follow: it has a few seconds more.
            var got: [String] = []
            for _ in 0..<16 {
                got = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("planner.block:") }.map { String($0.split(separator: ":")[1]) }.sorted()
                if got == want.sorted() { break }
                try? await Task.sleep(for: .milliseconds(500))
            }
            n += 1
            if got != want.sorted() { failed += 1; print("TIMER REMINDERS FAILED: \(what)\n  got  \(got)\n  want \(want.sorted())") }
        }
        let all = ["a-soon", "b-soon", "a-later", "a-tomorrow"]
        func but(_ id: String) -> [String] { all.filter { $0 != id } }

        await expect(all, "no timer")
        s.start(taskId: "a", mode: "stopwatch"); await expect(but("a-soon"), "a timer on Essay: not its next block, but its later ones and Anki's")
        s.pause(); await expect(but("a-soon"), "paused")
        s.resume(); s.start(taskId: "b"); await expect(but("b-soon"), "switched over to a pomodoro on Anki")
        s.stop(); await expect(all, "stopped: all back")
        s.start(taskId: "a1", mode: "stopwatch"); await expect(but("a-soon"), "on a subtask: its parent's next block")
        AppActions.finish(); await expect(all, "Done on the subtask from the Live Activity: the parent's are back")
        AppActions.start("b"); await expect(but("b-soon"), "started from a widget")
        s.stop(); await expect(all, "stopped again")
        // As a sync brings it from the laptop.
        s.records.write("timer", "singleton", ["mode": .string("stopwatch"), "taskId": .string("a"), "phase": .string("work"), "phaseStartedAt": .string(Stamp.nowISO()), "elapsedBeforeMs": .number(0)])
        s.load(); await expect(but("a-soon"), "started on another device")
        s.records.write("timer", "singleton", ["mode": .string("idle"), "taskId": .null]); s.load(); await expect(all, "stopped on another device")
        // A snoozed reminder goes with it; another task's stays.
        for id in ["a", "b"] {
            let c = UNMutableNotificationContent(); c.title = id; c.userInfo = ["kind": "block", "taskId": id]
            try? await center.add(UNNotificationRequest(identifier: "planner.snooze.\(id)", content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 600, repeats: false)))
        }
        s.start(taskId: "a", mode: "stopwatch"); await expect(but("a-soon"), "on Essay again")
        let snoozed = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("planner.snooze.") }
        n += 1; if snoozed != ["planner.snooze.b"] { failed += 1; print("TIMER REMINDERS FAILED: snoozed ones left: \(snoozed)") }
        s.stop(); center.removeAllPendingNotificationRequests()
        print(failed == 0 ? "TIMER REMINDERS: all \(n) passed" : "TIMER REMINDERS: \(failed) of \(n) failed"); exit(failed == 0 ? 0 : 1)
    }
    #endif
}

/// Launch with -shotBlockReminder <title>: one block whose "In 5 min" reminder is due within a minute
/// and a half; with -shotBlockTimer YES too, a timer is already on it. Clears the app's data.
@MainActor func shotBlockReminder(_ s: Store, _ title: String, timer: Bool) {
    #if targetEnvironment(simulator)
    Task { @MainActor in
        _ = await Notifier.ask()
        NotifyPrefs().save()
        s.records.wipe(); s.load()
        let ring = Date(timeIntervalSince1970: ((Date().timeIntervalSince1970 + 85) / 60).rounded(.down) * 60)
        s.tasks = [PTask(id: "a", title: title, doDate: startOfDay(ring))]
        s.blocks = [Block(id: UUID().uuidString, taskId: "a", start: ring.addingTimeInterval(300), end: ring.addingTimeInterval(2100))]
        s.reconcile()
        if timer { s.start(taskId: "a", mode: "stopwatch") }
    }
    #endif
}
#endif
