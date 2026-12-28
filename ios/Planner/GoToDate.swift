// Going to a date on the iPhone's calendar: tap the date at the top and a month drops down from it;
// tap a day (in Week view, any day of the week you want). "Go to date…" in the commands opens it too,
// and a day typed there ("fri", "dec 12") goes straight to it. The laptop's src/ui/DatePicker.tsx.
import SwiftUI

extension Store {
    /// The calendar on `d`, in the view it's in. The card gets out of the way if it covers it.
    func goTo(_ d: Date) {
        withAnimation(.snappy(duration: 0.2)) { showMonth = false }
        tab = 0
        if detent == .large { withAnimation(.snappy) { detent = .height(140) } }
        day = startOfDay(d)
    }
    /// "Go to date…" in the commands.
    func openMonth() {
        tab = 0; detent = .height(140)
        withAnimation(.snappy(duration: 0.25)) { showMonth = true }
    }
}

/// "Fri, Dec 12", with the year when it isn't this one.
func fmtGoTo(_ d: Date) -> String {
    let s = d.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
    return cal.isDate(d, equalTo: Date(), toGranularity: .year) ? s : s + ", " + d.formatted(.dateTime.year())
}

/// The month under the header, over the dimmed calendar.
struct MonthDrop: View {
    @Environment(Store.self) private var store
    /// Any day of the month shown.
    @State private var month: Date
    init(day: Date) { _month = State(initialValue: day) }

    private var first: Date { cal.date(from: cal.dateComponents([.year, .month], from: month))! }
    private func turn(_ n: Int) { withAnimation(.snappy(duration: 0.2)) { month = cal.date(byAdding: .month, value: n, to: first)! } }

    var body: some View {
        let start = weekOf(first)
        let rows = (daysBetween(start, cal.date(byAdding: .month, value: 1, to: first)!) + 6) / 7
        // Six weeks take the room of five, so the month stays clear of the card at half height.
        let cell: CGFloat = rows > 5 ? 34 : 40
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                Text(first.formatted(.dateTime.month(.wide).year())).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.ink)
                    .accessibilityAddTraits(.isHeader).accessibilityIdentifier("month-name")
                Spacer()
                Button { store.goTo(Date()) } label: {
                    Text("TODAY").font(.mono(11, .medium)).foregroundStyle(Theme.accentInk).padding(.horizontal, 12).frame(height: 30)
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.line)).frame(height: 40).contentShape(Rectangle())
                }
                .accessibilityLabel("Go to today").padding(.trailing, 4)
                arrow("chevron.left", "Previous month", -1)
                arrow("chevron.right", "Next month", 1)
            }
            .buttonStyle(.plain).padding(.leading, 10)
            HStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { i in
                    Text(["S", "M", "T", "W", "T", "F", "S"][store.weekdaysInOrder[i]]).font(.mono(10.5, .medium)).foregroundStyle(Theme.faint).frame(maxWidth: .infinity)
                }
            }
            .padding(.bottom, 4).accessibilityHidden(true)
            ForEach(0..<rows, id: \.self) { r in
                HStack(spacing: 0) {
                    ForEach(0..<7, id: \.self) { i in day(addDays(start, r * 7 + i), cell) }
                }
                // Week view: the week shown.
                .background {
                    if store.weekView && sameDay(weekOf(store.day), addDays(start, r * 7)) { Capsule().fill(Theme.accent.opacity(0.14)) }
                }
            }
        }
        .padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 10)
        .background(Theme.card)
        .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: 18, bottomTrailingRadius: 18))
        .overlay { UnevenRoundedRectangle(bottomLeadingRadius: 18, bottomTrailingRadius: 18).stroke(Theme.line) }
        .shadow(color: .black.opacity(0.35), radius: 18, y: 10)
        .contentShape(Rectangle())
        // Swipe sideways for another month; up puts it away.
        .highPriorityGesture(DragGesture(minimumDistance: 24).onEnded { v in
            let d = v.translation
            if abs(d.width) > abs(d.height) { turn(d.width < 0 ? 1 : -1) }
            else if d.height < -30 { withAnimation(.snappy(duration: 0.2)) { store.showMonth = false } }
        })
        // ‹ TODAY › above still move the calendar: the month follows.
        .onChange(of: store.day) { _, d in month = d }
        .accessibilityAction(.escape) { store.showMonth = false }
    }

    private func arrow(_ icon: String, _ label: String, _ n: Int) -> some View {
        Button { turn(n) } label: { Image(systemName: icon).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.muted).frame(width: 40, height: 40).contentShape(Rectangle()) }
            .accessibilityLabel(label)
    }

    private func day(_ d: Date, _ cell: CGFloat) -> some View {
        let today = sameDay(d, Date()), on = sameDay(d, store.day), out = !cal.isDate(d, equalTo: first, toGranularity: .month)
        return Button { store.goTo(d) } label: {
            Text("\(cal.component(.day, from: d))").font(.mono(15, on || today ? .bold : .regular))
                .foregroundStyle(on ? (today ? Theme.onAccent : Theme.bg) : today ? Theme.accentInk : out ? Theme.faint.opacity(0.7) : Theme.ink)
                .frame(width: cell - 4, height: cell - 4)
                .background(on ? (today ? Theme.accent : Theme.ink) : .clear, in: Circle())
                .frame(maxWidth: .infinity, minHeight: cell).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(d.formatted(.dateTime.weekday(.wide).month(.wide).day().year()))
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
