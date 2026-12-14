// The menu bar panel's and the quick box's looks: solid, Liquid Glass, or glass smoked toward
// Planner's page colour (automatic: glass in light mode, smoked in dark).
import SwiftUI

/// How the panel is drawn: Planner's solid page colour, Liquid Glass with Planner's colours on it,
/// or glass darkened toward Planner's page colour.
enum PanelLook: String, CaseIterable { case auto, solid, glass, smoked
    var label: String { switch self { case .auto: "Glass, smoked in dark mode"; case .solid: "Solid"; case .glass: "Glass"; case .smoked: "Smoked glass" } }
    /// Automatic: clear glass in light mode, smoked glass in dark mode.
    func resolved(_ scheme: ColorScheme) -> PanelLook { self == .auto ? (scheme == .dark ? .smoked : .glass) : self }
}
extension EnvironmentValues { @Entry var panelLook: PanelLook = .solid }

/// The panel's own background. `framed`: draw its glass too (the mock-up window); in the menu bar,
/// macOS draws the panel's glass itself.
struct PanelBackground: ViewModifier {
    let look: PanelLook
    var framed = false
    var radius: CGFloat = 18
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        switch look {
        case .solid: if framed { content.background(Theme.bg, in: shape) } else { content.background(Theme.bg) }
        case .glass: if framed { content.glassEffect(.regular, in: shape) } else { content }
        case .smoked, .auto:
            if framed { content.background(Theme.bg.opacity(0.5), in: shape).glassEffect(.regular, in: shape) }
            else { content.background(Theme.bg.opacity(0.5)) }
        }
    }
}

/// A card inside the panel (the timer, a message): tinted solid, or a glass pane tinted the same.
struct PanelCard: ViewModifier {
    @Environment(\.panelLook) private var look
    var tint: Color? = nil
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
        if look == .solid {
            content.background(tint.map { _ in Theme.focus } ?? Theme.raised, in: shape)
                .overlay(shape.stroke(tint == nil ? Color.clear : Theme.focusBorder))
        } else {
            content.glassEffect(tint.map { .regular.tint($0.opacity(0.22)) } ?? .regular, in: shape)
        }
    }
}

/// A small mono label over a list ("UP NEXT").
struct SectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text.uppercased()).font(.mono(10, .medium)).kerning(0.6).foregroundStyle(Theme.faint) }
}
