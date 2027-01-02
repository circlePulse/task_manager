# The test build only: a line in /tmp/shots/log.txt for each menu bar drawing and each word of a phase ending.
import re
def sub(p, a, b):
    s = open(p).read(); assert s.count(a) == 1, (p, a); open(p, 'w').write(s.replace(a, b))
P = 'ios/Mac/EnginePanel.swift'
sub(P, 'private func drawBarImage(icon: Bool, text: String) -> NSImage {\n', 'private func drawBarImage(icon: Bool, text: String) -> NSImage {\n    tryLog("BAR draw \\(text)")\n')
sub(P, '        _ = barClock.ticks // drawn again at each tick\n', '        _ = barClock.ticks // drawn again at each tick\n        tryLog("BAR body")\n')
open(P, 'a').write('''
func tryLog(_ s: String) {
    let u = URL(fileURLWithPath: "/tmp/shots/log.txt"), line = Data("\\(Date().timeIntervalSince1970) \\(s)\\n".utf8)
    if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(line); try? h.close() } else { try? line.write(to: u) }
}
''')
Q = 'ios/Mac/PhaseSound.swift'
sub(Q, '        guard sounds(began, at: Date()) else { return }\n', '        NSLog("x"); phaseLog("PHASE told \\(began.timeIntervalSince1970)")\n        guard sounds(began, at: Date()) else { return }\n')
sub(Q, '        sound?.play()\n', '        phaseLog("PHASE play \\(sound?.play() ?? false)")\n')
open(Q, 'a').write('''
func phaseLog(_ s: String) {
    let u = URL(fileURLWithPath: "/tmp/shots/log.txt"), line = Data("\\(Date().timeIntervalSince1970) \\(s)\\n".utf8)
    if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(line); try? h.close() } else { try? line.write(to: u) }
}
''')
