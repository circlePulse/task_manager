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
        .background(LinearGradient(colors: [Color(hex: 0x123A2A), Color(hex: 0x030605)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }
}
#endif
