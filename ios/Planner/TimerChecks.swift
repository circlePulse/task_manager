#if DEBUG
// Checks the timer on two devices when this one catches up late (spec/SYNC_PROTOCOL.md §6; the same
// cases as the web's src/test/timer.devices.test.ts).
import SwiftUI

/// Launch with -checkLateTimer YES, without the sample; it clears the app's data, so only in the
/// simulator. Prints and exits.
@MainActor func checkLateTimer(_ s: Store) {
    #if targetEnvironment(simulator)
    var failed = 0, n = 0
    func expect(_ ok: Bool, _ what: String, _ got: Any?) { n += 1; if !ok { failed += 1; print("LATE TIMER FAILED: \(what); got \(String(describing: got))") } }
    s.pomodoroLength = 25 * 60   // (The times below need it; the app may have been left on another.)
    let now = Date(), work = s.pomodoroLength
    func iso(_ ago: TimeInterval) -> String { Stamp.iso.string(from: now.addingTimeInterval(-ago)) }
    func local(_ ago: TimeInterval) -> String { localDTs(now.addingTimeInterval(-ago)) }
    func row(_ kind: String, _ id: String, _ data: RecordData, _ ago: TimeInterval) -> WireRecord {
        WireRecord(kind: kind, id: id, data: data, clock: data.mapValues { _ in iso(ago) }, seq: 1)
    }
    func start(over: TimeInterval) {   // A pomodoro that ran out `over` seconds ago, as this device knows it.
        s.records.wipe()
        s.records.apply([row("tasks", "a", ["title": .string("Essay"), "status": .string("open")], 90000),
                         row("entries", "first", ["taskId": .string("a"), "start": .string(local(work + over)), "source": .string("pomodoro")], work + over),
                         row("timer", "singleton", ["mode": .string("pomodoro"), "taskId": .string("a"), "phase": .string("work"), "round": .number(1), "phaseStartedAt": .string(iso(work + over)),
                                                    "pausedAt": .null, "elapsedBeforeMs": .number(0), "entryId": .string("first")], work + over - 0.01)])
        s.load(); s.loadTimer()
    }
    func end(_ id: String) -> String? { s.records.get("entries", id)?.data["end"]?.string }
    func timer(_ f: String) -> JSON? { s.records.get("timer", "singleton")?.data[f] }

    start(over: 60)
    s.advanceTimer()
    expect(timer("phase")?.string == "short" && end("first") == local(60), "the work phase ends at its own time", end("first"))
    s.records.apply([row("entries", "second", ["taskId": .string("a"), "start": .string(local(20)), "source": .string("pomodoro")], 20),
                     row("timer", "singleton", ["phase": .string("work"), "round": .number(2), "phaseStartedAt": .string(iso(20)), "pausedAt": .null, "elapsedBeforeMs": .number(0), "entryId": .string("second")], 19.9)])
    s.load(); s.loadTimer(); s.advanceTimer()
    expect(timer("entryId")?.string == "second" && timer("phase")?.string == "work", "the round started on another device stands", timer("entryId"))
    expect(end("second") == nil, "its entry is running", end("second"))
    s.timerStop()
    expect(end("second") != nil, "Stop ends it", end("second"))

    start(over: 60)
    s.advanceTimer()
    s.records.apply([row("entries", "first", ["end": .string(local(300))], 300), row("timer", "singleton", ["mode": .string("idle"), "entryId": .null], 300)])
    s.load(); s.loadTimer()
    expect(timer("mode")?.string == "idle" && end("first") == local(300), "a stop made elsewhere before it ran out stands", end("first"))

    func lost(_ rows: [WireRecord], idle: TimeInterval) { s.records.wipe(); s.records.apply(rows + [row("timer", "singleton", ["mode": .string("idle"), "entryId": .null], idle)]); s.load(); s.loadTimer(); s.advanceTimer() }
    func run(_ id: String, _ ago: TimeInterval, _ source: String) -> WireRecord { row("entries", id, ["taskId": .string("a"), "start": .string(local(ago)), "source": .string(source)], ago) }
    lost([run("x", 40000, "pomodoro"), run("y", 39700, "timer")], idle: 30000)
    expect(end("x") == local(39700), "a lost entry ends where the timer next ran", end("x"))
    expect(end("y") == local(30000), "a lost plain one, when the timer last changed", end("y"))
    lost([run("x", 40000, "pomodoro")], idle: 30000)
    expect(end("x") == local(40000 - work), "or after one pomodoro", end("x"))
    s.records.apply([row("entries", "x", ["end": .string(local(39990))], 39990)])
    expect(end("x") == local(39990), "its real end, arriving later, wins", end("x"))
    lost([run("x", 100, "timer")], idle: 200)
    expect(end("x") == nil, "one newer than what's known of the timer is left alone", end("x"))
    s.records.wipe()
    print(failed == 0 ? "LATE TIMER: all \(n) passed" : "LATE TIMER: \(failed) of \(n) failed"); exit(failed == 0 ? 0 : 1)
    #endif
}
#endif
