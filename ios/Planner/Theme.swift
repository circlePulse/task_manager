// The look, taken from the laptop app (src/styles/tokens.css): its light and dark colours, the green
// accent, JetBrains Mono for small uppercase labels and times, the checkbox, and how blocks,
// classes, routines and focus hours are drawn. Liquid Glass is used for what floats over content.
import SwiftUI
import CoreText

extension Color {
    /// A colour with a light and a dark value, like the web's tokens.
    init(light: UInt32, dark: UInt32, alpha: CGFloat = 1) {
        #if os(iOS)
        func c(_ v: UInt32) -> UIColor { UIColor(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: alpha) }
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
        #else
        func c(_ v: UInt32) -> NSColor { NSColor(srgbRed: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: alpha) }
        self.init(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? c(dark) : c(light) })
        #endif
    }
}

enum Theme {
    static let bg = Color(light: 0xFCFCFC, dark: 0x121212)
    static let rail = Color(light: 0xF8F8F8, dark: 0x171717)
    static let card = Color(light: 0xFFFFFF, dark: 0x1A1A1A)
    static let surface = Color(light: 0xF1F1F1, dark: 0x1F1F1F)
    static let raised = Color(light: 0xF0F0F0, dark: 0x262626)
    static let ink = Color(light: 0x171717, dark: 0xEDEDED)
    static let muted = Color(light: 0x5F5F5F, dark: 0xA1A1A1)
    static let faint = Color(light: 0x6E6E6E, dark: 0x8F8F8F)
    static let line = Color(light: 0xE4E4E4, dark: 0x2E2E2E)
    static let lineStrong = Color(light: 0xD0D0D0, dark: 0x3A3A3A)
    /// An empty checkbox's outline: 3:1 or better against the page and panels (tokens.css --check-line).
    static let checkLine = Color(light: 0x858585, dark: 0x6E6E6E)
    static let grid = Color(light: 0xECECEC, dark: 0x242424)
    static let accent = Color(light: 0x1C9A62, dark: 0x3ECF8E)
    static let accentInk = Color(light: 0x0B7A4B, dark: 0x3ECF8E)
    static let onAccent = Color(light: 0xFFFFFF, dark: 0x0B2E1F)
    /// A green fill with text on it: today's date, picked days, buttons in a message (tokens.css --badge).
    static let badge = Color(light: 0x0B7A4B, dark: 0x3ECF8E)
    static let btn = Color(light: 0x0B7A4B, dark: 0x006239)
    static let due = Color(light: 0xC2283D, dark: 0xF87171)
    static let focus = Color(light: 0x3ECF8E, dark: 0x3ECF8E, alpha: 0.09)
    static let focusBorder = Color(light: 0x10965F, dark: 0x3ECF8E, alpha: 0.3)
    /// A field or round button on the sheet: a faint shade of the text colour, so it shows on the
    /// sheet's glass in both modes (the laptop's surface grey vanishes on the dark sheet).
    static let field = Color(light: 0x000000, dark: 0xFFFFFF, alpha: 0.07)
    /// Laid over the sheet in dark mode only: the sheet's glass is a lighter grey than the laptop's
    /// dark panels, and this brings it down to about their shade (and to the page colour when the
    /// sheet is all the way up). Light mode keeps the glass as it is.
    #if os(iOS)
    static let sheetShade = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor.black.withAlphaComponent(0.4) : .clear })
    #else
    static let sheetShade = Color(light: 0x000000, dark: 0x000000, alpha: 0)
    #endif

    /// Quick add's colours for what it understood (tokens.css --mk-key, --mk-class, --due-ink).
    static let mkKey = Color(light: 0x7C3AED, dark: 0xC792EA)
    static let mkClass = Color(light: 0x1D5FD1, dark: 0x7AAEFC)
    static let dueInk = Color(light: 0xB02840, dark: 0xF87171)

    static func color(_ k: MarkKind) -> Color {
        switch k {
        case .key: mkKey
        case .when, .repeats, .length: accentInk
        case .due: dueInk
        case .cls, .space: mkClass
        case .quote: ink
        }
    }

    /// Space colours, from the web's palette (light, dark).
    static let blue = Color(light: 0x2F6FD6, dark: 0x7FB0FF)
    static let gold = Color(light: 0x9A6C00, dark: 0xE6BF5C)
    static let gray = Color(light: 0x6B7470, dark: 0xA3ACA8)
    static let teal = Color(light: 0x13897C, dark: 0x5ED6C4)

    /// Load the bundled JetBrains Mono (the laptop's monospace) once at launch.
    static func registerFonts() {
        if let url = Bundle.main.url(forResource: "JetBrainsMono", withExtension: "ttf") {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }
}

extension Font {
    /// JetBrains Mono, as the laptop uses for labels, times and counts.
    static func mono(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font { .custom("JetBrains Mono", size: size).weight(weight) }
}

/// The laptop's small labels: mono, uppercase, spaced out, faint ("TODAY · 3 LEFT").
struct SmallLabel: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text.uppercased()).font(.mono(11, .medium)).kerning(0.8).foregroundStyle(Theme.faint) }
}

/// The laptop's checkbox: a small rounded square, green with a dark tick when done.
struct CheckBox: View {
    let checked: Bool
    var body: some View {
        RoundedRectangle(cornerRadius: 5)
            .fill(checked ? Theme.accent : Color.clear)
            .overlay(RoundedRectangle(cornerRadius: 5).stroke(checked ? Theme.accent : Theme.checkLine, lineWidth: 1.5))
            .overlay { if checked { Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Theme.onAccent) } }
            .frame(width: 20, height: 20)
            .contentShape(Rectangle().inset(by: -8))
    }
}

/// A space's dot.
struct Dot: View {
    let color: Color
    var size: CGFloat = 8
    var body: some View { Circle().fill(color).frame(width: size, height: size) }
}

/// Floating things (the toast, buttons over the page) are Liquid Glass.
extension View {
    /// A round button beside the search field in the sheet, the same height and fill as the field.
    /// (The sheet is already glass, so these are plain, not glass on glass.)
    func sheetCircle() -> some View { frame(width: 42, height: 42).background(Theme.field, in: Circle()).contentShape(Circle()) }
}

#if os(iOS)
/// Put the keyboard away, whichever field has it.
@MainActor func hideKeyboard() { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }

/// The keyboard-down button every keyboard gets, so there's always a way to close it.
struct HideKeyboardButton: View {
    var body: some View {
        Button { hideKeyboard() } label: { Image(systemName: "keyboard.chevron.compact.down") }.accessibilityLabel("Hide keyboard")
    }
}

#endif

/// Lays chips out in rows, wrapping to the next row when one is full.
struct Flow: Layout {
    var spacing: CGFloat = 6
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, widest: CGFloat = 0
        for s in subviews {
            let z = s.sizeThatFits(.unspecified)
            if x > 0 && x + z.width > width { x = 0; y += row + spacing; row = 0 }
            x += z.width + spacing; row = max(row, z.height); widest = max(widest, x - spacing)
        }
        return CGSize(width: proposal.width ?? widest, height: y + row)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX, y = b.minY, row: CGFloat = 0
        for s in subviews {
            let z = s.sizeThatFits(.unspecified)
            if x > b.minX && x + z.width > b.maxX { x = b.minX; y += row + spacing; row = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(z))
            x += z.width + spacing; row = max(row, z.height)
        }
    }
}

/// The laptop's quick-add chips: "Title needed" dashed and italic, a class filled in its colour,
/// days and lengths outlined in green mono, a due date outlined in red.
struct QAChip: View {
    enum Style { case needed, filled(Color, ink: Color? = nil), outline(Color) }
    let text: String
    let style: Style
    var body: some View {
        switch style {
        case .needed:
            Text(text).italic().font(.system(size: 14)).foregroundStyle(Theme.faint)
                .padding(.horizontal, 10).padding(.vertical, 5)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [3, 3])))
        case .filled(let c, let ink):
            Text(text).font(.system(size: 14, weight: .medium)).foregroundStyle(ink ?? c)
                .padding(.horizontal, 10).padding(.vertical, 5)
                .background(c.opacity(0.14), in: RoundedRectangle(cornerRadius: 6))
        case .outline(let c):
            Text(text).font(.mono(13, .medium)).foregroundStyle(c)
                .padding(.horizontal, 10).padding(.vertical, 5)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(c.opacity(0.5)))
        }
    }
}

/// The ✕ that closes the Timer and More back to Today: dark, not green, as the laptop's icons are.
struct CloseButton: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) { Image(systemName: "xmark").foregroundStyle(Theme.ink) }.accessibilityLabel("Back to Today")
    }
}

extension View {
    func glassPill() -> some View { glassEffect(.regular, in: Capsule()) }
    func glassCircle() -> some View { glassEffect(.regular.interactive(), in: Circle()) }
}

/// The laptop's dotted calendar canvas: a 1pt dot every 18pt (More → Look → Dotted calendar).
struct DotGrid: View {
    var body: some View {
        Canvas { ctx, size in
            var y: CGFloat = 9
            while y < size.height {
                var x: CGFloat = 9
                while x < size.width { ctx.fill(Path(ellipseIn: CGRect(x: x - 1, y: y - 1, width: 2, height: 2)), with: .color(Theme.dot)); x += 18 }
                y += 18
            }
        }
        .allowsHitTesting(false)
    }
}

extension Theme {
    /// The dots' colour, as the laptop's --dot.
    static let dot = Color(light: 0xDCDCDC, dark: 0x2A2A2A)
}
