// Before and after of a solid drag shadow on the iPhone's calendar, with made-up tasks. The shadow is
// LandingGhost and the blocks are ItemView, as in ios/Planner/TodayView.swift.
// Draw it on a Mac: xcrun swiftc -parse-as-library -o /tmp/m ios/Planner/Theme.swift ios/Mac/Colors.swift
//   docs/handoff/mockups/drag-shadow-solid.swift && /tmp/m docs/handoff/mockups ios/Planner/Fonts/JetBrainsMono.ttf
import SwiftUI
import AppKit

enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }

struct Ghost: View {
    let solid: Bool
    let title: String, times: String
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 6)
        shape.fill(solid ? Theme.card : .clear).overlay(shape.fill(Theme.accent.opacity(0.18)))
            .overlay(shape.stroke(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3])))
            .overlay(alignment: .topLeading) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text(times).font(.mono(10.5, .medium)).foregroundStyle(Theme.accentInk)
                }.padding(.horizontal, 8).padding(.vertical, 5)
            }
    }
}

struct Block: View {
    let title: String, times: String, color: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(title).font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.ink)
            Text(times).font(.mono(10.5)).foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(.leading, 10).padding(.vertical, 4)
        .background(RoundedRectangle(cornerRadius: 6).fill(Theme.card))
        .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6).fill(color).frame(width: 3) }
        .overlay(RoundedRectangle(cornerRadius: 6).stroke(color.opacity(0.4), lineWidth: 1))
    }
}

struct Day: View {
    let solid: Bool
    let w: CGFloat = 372
    private func y(_ h: Double) -> CGFloat { CGFloat(h - 1) * 60 + 14 }
    private func place(_ v: some View, _ a: Double, _ b: Double) -> some View {
        v.frame(width: w - 64, height: y(b) - y(a) - 2).offset(x: 50, y: y(a))
    }
    var body: some View {
        ZStack(alignment: .topLeading) {
            Theme.bg
            ForEach(1..<7) { h in
                HStack(alignment: .top, spacing: 8) {
                    Text("\(h) PM").font(.mono(10, .medium)).foregroundStyle(Theme.faint).frame(width: 38, alignment: .trailing).offset(y: -6)
                    Rectangle().fill(Theme.grid).frame(height: 1)
                }.offset(y: y(Double(h)))
            }
            place(Block(title: "Read ch. 3", times: "2:00 PM–3:00 PM", color: Theme.blue), 2, 3)
            place(Block(title: "Final Paper", times: "3:00 PM–5:00 PM", color: Theme.blue), 3, 5)
            place(Block(title: "Review lesson 8", times: "5:15 PM–6:15 PM", color: Theme.gold), 5.25, 6.25)
            place(Ghost(solid: solid, title: "Workout", times: "2:15 PM–3:45 PM"), 2.25, 3.75)
            HStack(spacing: 6) {
                Circle().fill(Theme.gray).frame(width: 8, height: 8)
                Text("Workout").font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.ink)
            }
            .padding(.horizontal, 12).padding(.vertical, 8).background(Theme.raised, in: Capsule())
            .shadow(color: .black.opacity(0.25), radius: 10, y: 4).offset(x: 212, y: y(2.25) + 8)
        }
        .frame(width: w, height: 344).clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.lineStrong))
    }
}

struct Board: View {
    private func part(_ name: String, _ solid: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(name).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.ink)
            Day(solid: solid)
        }
    }
    var body: some View {
        HStack(spacing: 28) { part("Before: see-through (now)", false); part("After: solid", true) }.padding(28).background(Theme.rail)
    }
}

@main struct Mock {
    @MainActor static func main() {
        let args = CommandLine.arguments
        CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: args[2]) as CFURL, .process, nil)
        _ = NSApplication.shared
        for dark in [false, true] {
            let look = NSAppearance(named: dark ? .darkAqua : .aqua)!
            NSApp.appearance = look
            look.performAsCurrentDrawingAppearance {
                let r = ImageRenderer(content: Board().environment(\.colorScheme, dark ? .dark : .light))
                r.scale = 2
                let png = NSBitmapImageRep(cgImage: r.cgImage!).representation(using: .png, properties: [:])!
                try! png.write(to: URL(fileURLWithPath: args[1]).appendingPathComponent("drag-shadow-solid-\(dark ? "dark" : "light").png"))
            }
        }
    }
}
