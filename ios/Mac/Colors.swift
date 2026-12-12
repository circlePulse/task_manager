// What the shared code needs from the iPhone's widget file (Widgets/WidgetViews.swift), which the
// engine doesn't build until it has widgets of its own.
import SwiftUI

extension Color {
    init(hex: UInt32) { self.init(red: Double((hex >> 16) & 255) / 255, green: Double((hex >> 8) & 255) / 255, blue: Double(hex & 255) / 255) }
}
