// The sound as a pomodoro phase ends. The Mac app has two parts that end a phase when they notice it
// has run out, the window (the web app, every second) and the menu bar part (every five), and which
// gets there first varies. Both come here, and each phase sounds once: the web app's two notes,
// played by the app itself, so it sounds the same with the window closed.
import AppKit

@MainActor enum PhaseSound {
    /// The latest phase that has sounded, by when it began.
    private static var phase = Date.distantPast
    private static var played = Date.distantPast
    private static var sound: NSSound?

    /// A phase that began then has ended.
    static func ended(_ began: Date) {
        guard sounds(began, at: Date()) else { return }
        NSLog("Planner Native: phase sound")
        sound = sound ?? NSSound(data: notes())
        sound?.stop()
        sound?.play()
    }

    /// Whether this one sounds, noting it if so.
    static func sounds(_ began: Date, at now: Date) -> Bool {
        // The other part's word on the same phase, or on one before it.
        guard began.timeIntervalSince(phase) > 1 else { return false }
        phase = began
        // Several that ran out while the Mac slept: one sound for them all.
        guard abs(now.timeIntervalSince(played)) > 30 else { return false }
        played = now
        return true
    }

    /// The same two notes as the web's chime() (src/data/timer.ts), as a sound file: 660 Hz, then 880
    /// a quarter of a second later, each rising fast and fading over 0.6 s.
    static func notes(rate: Int = 44100) -> Data {
        let count = Int(0.9 * Double(rate))
        var wav = Data()
        func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { wav.append(contentsOf: $0) } }
        wav.append(Data("RIFF".utf8)); put(UInt32(36 + count * 2)); wav.append(Data("WAVEfmt ".utf8))
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(rate)); put(UInt32(rate * 2)); put(UInt16(2)); put(UInt16(16))
        wav.append(Data("data".utf8)); put(UInt32(count * 2))
        /// As loud as the web's gain at this moment of a note.
        func gain(_ t: Double) -> Double {
            if t < 0 || t >= 0.65 { return 0 }
            if t < 0.02 { return 0.0001 * pow(2500, t / 0.02) }
            return t < 0.6 ? 0.25 * pow(1 / 2500, (t - 0.02) / 0.58) : 0.0001
        }
        for i in 0..<count {
            let t = Double(i) / Double(rate)
            let v = gain(t) * sin(2 * .pi * 660 * t) + gain(t - 0.25) * sin(2 * .pi * 880 * (t - 0.25))
            put(Int16(max(-1, min(1, v)) * 32767))
        }
        return wav
    }
}
