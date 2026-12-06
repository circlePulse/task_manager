// More → Calendar: the hours the day calendar shows (synced with the laptop's Settings → Calendar).
import SwiftUI

struct CalendarSettings: View {
    @Environment(Store.self) private var store
    var body: some View {
        Form {
            Section {
                Picker("Day starts", selection: Binding(get: { store.dayStartHour }, set: { store.setDayHours(start: $0, end: store.dayEndHour) })) {
                    ForEach(0..<23, id: \.self) { h in Text(fmtTime(at(startOfDay(Date()), h * 60))).tag(h) }
                }
                Picker("Day ends", selection: Binding(get: { store.dayEndHour }, set: { store.setDayHours(start: store.dayStartHour, end: $0) })) {
                    ForEach((store.dayStartHour + 1)...23, id: \.self) { h in Text(fmtTime(at(startOfDay(Date()), h * 60))).tag(h) }
                }
            } footer: { Text("The hours the calendar shows. The same setting as on the laptop.") }
        }
        .navigationTitle("Calendar")
    }
}
