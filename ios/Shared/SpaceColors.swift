// Space colours on the iPhone, its widgets and the Mac's native parts: the web's pairs
// (src/ui/colors.ts). A space syncs one colour, its light-mode one; dark mode shows the lighter
// version picked for it, so names stay readable. src/test/space-colors.test.ts keeps them the same.
import SwiftUI
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

enum SpaceColor {
    static let palette: [(light: UInt32, dark: UInt32)] = [
        (0x2F6FD6, 0x7FB0FF), // Blue
        (0x13897C, 0x5ED6C4), // Teal
        (0x6B7470, 0xA3ACA8), // Gray
        (0x3B8A3E, 0x86D28A), // Green
        (0x0E7490, 0x5FC8E0), // Cyan
        (0x9A6C00, 0xE6BF5C), // Gold
        (0x8A5A3C, 0xD9A582), // Brown
        (0x66761A, 0xBCCB6A), // Olive
    ]
    /// For what has no space.
    static let gray: UInt32 = 0x6B7470

    private static func channels(_ hex: UInt32, _ f: (Double) -> Double) -> UInt32 {
        [16, 8, 0].reduce(0) { $0 | UInt32(f(Double((hex >> $1) & 255)).rounded()) << $1 }
    }
    /// The dark-mode version; a colour from outside the palette is lightened towards white.
    static func dark(_ hex: UInt32) -> UInt32 { palette.first { $0.light == hex }?.dark ?? channels(hex) { $0 * 0.55 + 255 * 0.45 } }
    /// For words in light mode: 15% darker.
    static func inkLight(_ hex: UInt32) -> UInt32 { channels(hex) { $0 * 0.85 } }

    /// Made once each. Two colours that follow light and dark never count as the same, so new ones
    /// on every read would have SwiftUI redraw everything that shows them.
    private static let lock = NSLock()
    nonisolated(unsafe) private static var made: [UInt64: Color] = [:]
    fileprivate static func color(_ light: UInt32, _ dark: UInt32) -> Color {
        lock.lock(); defer { lock.unlock() }
        let key = UInt64(light) << 32 | UInt64(dark)
        if let c = made[key] { return c }
        func part(_ v: UInt32, _ shift: UInt32) -> CGFloat { CGFloat((v >> shift) & 255) / 255 }
        #if canImport(UIKit)
        let c = Color(uiColor: UIColor { let v = $0.userInterfaceStyle == .dark ? dark : light; return UIColor(red: part(v, 16), green: part(v, 8), blue: part(v, 0), alpha: 1) })
        #else
        let c = Color(nsColor: NSColor(name: nil) { let v = $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light; return NSColor(srgbRed: part(v, 16), green: part(v, 8), blue: part(v, 0), alpha: 1) })
        #endif
        made[key] = c
        return c
    }
}

extension Color {
    /// A space's colour for dots, edges and tints, from the one it syncs.
    init(space hex: UInt32) { self = SpaceColor.color(hex, SpaceColor.dark(hex)) }
    /// The same for words.
    init(spaceInk hex: UInt32) { self = SpaceColor.color(SpaceColor.inkLight(hex), SpaceColor.dark(hex)) }
}
