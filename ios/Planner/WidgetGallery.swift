// Debug only: the widgets and the Live Activity drawn at their real sizes on a wallpaper, for
// screenshots in the simulator (launch with -shotWidgets YES). The real ones live in the widget
// extension and can't be placed on a Home Screen from a script.
#if DEBUG
import SwiftUI
import WidgetKit

struct WidgetGallery: View {
    @Environment(Store.self) private var store
    var body: some View {
        let entry = ListEntry(date: .now, glance: store.glance, config: ListConfig())
        let upNextConfig: ListConfig = { let c = ListConfig(); c.list = .upNext; return c }()
        let next = ListEntry(date: .now, glance: store.glance, config: upNextConfig)
        let s = TimerAttributes.ContentState(ends: .now.addingTimeInterval(18 * 60 + 42), paused: false, left: 0, length: 25 * 60, next: "3:00 Final Paper")
        let a = TimerAttributes(taskId: "t4", title: "Read ch. 3", label: "WR 39C", hex: 0x7FB0FF)
        ScrollView {
            if UserDefaults.standard.bool(forKey: "shotTitleFit") { TitleFitMocks() } else {
            VStack(spacing: 22) {
                TimerLockView(a: a, s: s)
                    .background(Color(hex: 0x141414).opacity(0.85), in: RoundedRectangle(cornerRadius: 24))
                HStack(alignment: .top, spacing: 20) {
                    ListWidgetView(entry: entry, family: .systemSmall)
                        .padding(16).frame(width: 170, height: 170)  // iOS's own widget margins
                        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
                    VStack(spacing: 2) {
                        Text("9:41").font(.system(size: 44, weight: .semibold)).foregroundStyle(.white.opacity(0.9))
                        ListWidgetView(entry: entry, family: .accessoryRectangular)
                            .foregroundStyle(.white)
                            .frame(width: 160, height: 72)
                    }
                }
                HStack(alignment: .top, spacing: 20) {
                    ListWidgetView(entry: next, family: .systemSmall)
                        .padding(16).frame(width: 170, height: 170)
                        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
                    ListWidgetView(entry: next, family: .accessoryRectangular)
                        .foregroundStyle(.white)
                        .frame(width: 160, height: 72)
                }
            }
            .padding(.top, 70).padding(.horizontal, 16)
            }
        }
        .background(LinearGradient(colors: [Color(hex: 0x123A2A), Color(hex: 0x030605)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }
}

/// Mock-ups: ways to fit a title too long for the small widget (launch with -shotWidgets YES -shotTitleFit YES).
private struct TitleFitMocks: View {
    enum Style: String, CaseIterable { case a = "A · Ellipsis (now)", b = "B · Fades under the time", c = "C · Tighter, then shrink", d = "D · Two lines", e = "E · Time above, fades out" }
    struct Row: Identifiable { let id = UUID(); let title: String; let time: String?; let hex: UInt32; var parent: String? = nil }
    let rows = [Row(title: "Read chapter 3 of the Writing reader", time: "2:00", hex: 0x7FB0FF),
                Row(title: "Front 2 and review of last week", time: "3:15", hex: 0xE5C07B, parent: "Quran"),
                Row(title: "Submit year recap", time: nil, hex: 0xA3ACA8)]

    var body: some View {
        LazyVGrid(columns: [GridItem(.fixed(170), spacing: 20), GridItem(.fixed(170))], spacing: 14) {
            ForEach(Style.allCases, id: \.self) { s in
                VStack(alignment: .leading, spacing: 6) {
                    widget(s)
                    Text(s.rawValue).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
                }
            }
        }
        .padding(.top, 70).padding(.horizontal, 16)
    }

    private func widget(_ s: Style) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text("Up next").font(.system(size: 15, weight: .bold)).foregroundStyle(W.ink)
                Spacer(minLength: 4)
                Text("5").font(.system(size: 22, weight: .bold)).foregroundStyle(W.accent)
            }
            .padding(.bottom, 4)
            ForEach(rows) { r in row(r, s).frame(maxHeight: .infinity) }
        }
        .padding(16).frame(width: 170, height: 170)
        .background(W.bg, in: RoundedRectangle(cornerRadius: 24))
        .environment(\.colorScheme, .dark)
    }

    @ViewBuilder private func row(_ r: Row, _ s: Style) -> some View {
        HStack(spacing: s == .c ? 7 : 10) {
            Circle().stroke(Color(hex: r.hex).opacity(0.9), lineWidth: 1.6).frame(width: 19, height: 19)
            switch s {
            case .a, .c, .d:
                HStack(spacing: s == .c ? 3 : 6) {
                    VStack(alignment: .leading, spacing: 0) {
                        if let p = r.parent { Text("\(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted).lineLimit(1) }
                        Text(r.title).font(.system(size: s == .d ? 12.5 : 14, weight: .medium)).foregroundStyle(W.ink)
                            .lineLimit(s == .d && r.parent == nil ? 2 : 1).minimumScaleFactor(s == .c ? 0.7 : 0.85)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                    if let t = r.time { Text(t).font(W.mono(s == .c ? 9.5 : 10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                }
            case .b:
                // The title runs the full width; the time sits on top, and the title fades out under it.
                ZStack(alignment: .trailing) {
                    VStack(alignment: .leading, spacing: 0) {
                        if let p = r.parent { Text("\(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted).lineLimit(1) }
                        Text(r.title).font(.system(size: 14, weight: .medium)).foregroundStyle(W.ink).lineLimit(1).fixedSize()
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                    .clipped()
                    .mask(LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: r.time == nil ? 0.82 : 0.5), .init(color: .clear, location: r.time == nil ? 1 : 0.74)], startPoint: .leading, endPoint: .trailing))
                    .clipped()
                    if let t = r.time { Text(t).font(W.mono(10.5, .medium)).foregroundStyle(W.accentInk).fixedSize() }
                }
            case .e:
                // The time goes on the small line above (with the parent); the title gets the whole width and fades at the edge.
                VStack(alignment: .leading, spacing: 0) {
                    if r.time != nil || r.parent != nil {
                        HStack(spacing: 4) {
                            if let t = r.time { Text(t).font(W.mono(10, .semibold)).foregroundStyle(W.accentInk) }
                            if let p = r.parent { Text("· \(p) ›").font(.system(size: 10.5)).foregroundStyle(W.muted) }
                        }
                        .lineLimit(1)
                    }
                    Text(r.title).font(.system(size: 14, weight: .medium)).foregroundStyle(W.ink).lineLimit(1).fixedSize()
                        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                        .clipped()
                        .mask(LinearGradient(stops: [.init(color: .black, location: 0.8), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing))
                        .clipped()
                }
            }
        }
    }
}
#endif
