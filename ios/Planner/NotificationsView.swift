// More → Notifications: this iPhone's own reminder choices (the laptop and the web keep theirs).
// Each kind opens its own page. Saved in UserDefaults (NotifyPrefs), sent with the phone's push
// registration, and every change schedules the reminders again.
import SwiftUI
import UserNotifications

struct NotificationsView: View {
    @Environment(Store.self) private var store
    @Environment(\.openURL) private var openURL
    @State private var p = NotifyPrefs.load()
    @State private var status: UNAuthorizationStatus = .notDetermined

    var body: some View {
        Form {
            Section {
                Toggle("Notifications", isOn: $p.on)
                switch status {
                case .notDetermined:
                    Button("Allow notifications") { Task { _ = await Notifier.ask(); await refresh() } }
                case .denied:
                    Button("Allow in iOS Settings") { if let u = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(u) } }
                default:
                    LabeledContent("Allowed in iOS Settings", value: "Yes")
                    Button("Send a test") { Task { await Notifier.sendTest() } }
                }
                Toggle(isOn: $p.badge) { VStack(alignment: .leading) { Text("App icon badge"); Text("How many are left today").font(.footnote).foregroundStyle(.secondary) } }
            } header: { SmallLabel("This iPhone") } footer: { Text("These choices are this phone's own. Your laptop and the web have theirs.") }

            Section {
                NavigationLink { blocksPage } label: { kind("Time blocks", p.blocks.on, "\(lead(p.blocks.lead))\(p.blocks.ends ? " · and when one ends" : "")") }
                NavigationLink { eventsPage } label: { kind("Events & classes", p.events.on, "\(lead(p.events.lead)) · \(eventKinds)") }
                NavigationLink { focusPage } label: { kind("Focus hours", p.focus.on, lead(p.focus.lead)) }
                NavigationLink { duePage } label: { kind("Due dates", p.due.on, dueText) }
                NavigationLink { timePage("Morning summary", $p.morning, "How many are planned today, and when the first block is.") } label: { kind("Morning summary", p.morning.on, fmtHM(p.morning.at)) }
                NavigationLink { timePage("Evening summary", $p.evening, "What's due tomorrow.") } label: { kind("Evening summary", p.evening.on, "What's due tomorrow · \(fmtHM(p.evening.at))") }
                Toggle(isOn: $p.timer) { VStack(alignment: .leading) { Text("Timer"); Text("When a pomodoro or break ends").font(.footnote).foregroundStyle(.secondary) } }
            } header: { SmallLabel("Remind me about") }

            Section {
                ForEach(store.spaces.filter { !$0.archived }) { s in
                    Button {
                        if let i = p.mutedSpaces.firstIndex(of: s.id) { p.mutedSpaces.remove(at: i) } else { p.mutedSpaces.append(s.id) }
                    } label: {
                        HStack { Circle().fill(s.color).frame(width: 9, height: 9); Text(s.name).foregroundStyle(Theme.ink); Spacer()
                            if !p.mutedSpaces.contains(s.id) { Image(systemName: "checkmark").foregroundStyle(Theme.accentInk) } }
                    }
                }
            } header: { SmallLabel("Only for") } footer: { Text("Reminders for tasks and events in the spaces you tick.") }

            Section {
                Toggle("Quiet hours", isOn: $p.quiet.on)
                if p.quiet.on {
                    DatePicker("From", selection: hmBinding($p.quiet.from), displayedComponents: .hourAndMinute)
                    DatePicker("To", selection: hmBinding($p.quiet.to), displayedComponents: .hourAndMinute)
                    Toggle("All day on weekends", isOn: $p.quiet.weekends)
                }
            } header: { SmallLabel("Quiet hours") } footer: { Text("No reminders in these hours, except the timer.") }

            Section {
                Toggle("Time blocks", isOn: $p.timeSensitive.blocks)
                Toggle("Timer", isOn: $p.timeSensitive.timer)
                Toggle("Due dates", isOn: $p.timeSensitive.dueToday)
            } header: { SmallLabel("Time Sensitive") } footer: { Text("These come through a Focus mode, like Sleep or Do Not Disturb.") }
        }
        .navigationTitle("Notifications")
        .disabled(false)
        .task { await refresh() }
        .onChange(of: p) { _, v in
            v.save()
            Notifier.reschedule(store)
            PushDevice.shared.update()
            AppActions.setIconBadge(store.glance.left ?? 0)
        }
    }

    private func refresh() async { status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus }

    private var eventKinds: String {
        let k = [p.events.classes ? "classes" : nil, p.events.routines ? "routines" : nil, p.events.oneoff ? "one-off events" : nil].compactMap { $0 }
        return k.isEmpty ? "none" : k.joined(separator: ", ")
    }
    private var dueText: String {
        let k = [p.due.atTime ? "at the due time" : nil, p.due.hourBefore ? "1 hour before" : nil, p.due.dayBefore ? "1 day before" : nil].compactMap { $0 }
        return k.isEmpty ? "None chosen" : k.joined(separator: " · ").capitalizedFirst
    }

    private func kind(_ t: String, _ on: Bool, _ sub: String) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 1) {
                Text(t)
                Text(on ? sub : "Off").font(.footnote).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            Text(on ? "On" : "Off").foregroundStyle(.secondary)
        }
    }

    private func lead(_ m: Int) -> String { m == 0 ? "At the start" : m >= 60 ? "\(m / 60) hour before" : "\(m) min before" }

    private func leadPicker(_ value: Binding<Int>, _ options: [Int]) -> some View {
        Picker("How early", selection: value) {
            ForEach(options, id: \.self) { m in Text(m == 0 ? "At start" : m >= 60 ? "\(m / 60) h" : "\(m)").tag(m) }
        }
        .pickerStyle(.segmented)
    }

    private var blocksPage: some View {
        Form {
            Section {
                Toggle("When a block starts", isOn: $p.blocks.on)
                if p.blocks.on { VStack(alignment: .leading, spacing: 8) { Text("How early"); leadPicker($p.blocks.lead, [0, 5, 10, 15, 30]) } }
                Toggle("When a block ends", isOn: $p.blocks.ends).disabled(!p.blocks.on)
            } footer: { Text("A task can choose for itself: Remind me, on its page. A block's notification has Start and Snooze.") }
        }
        .navigationTitle("Time blocks")
    }

    private var eventsPage: some View {
        Form {
            Section {
                Toggle("Events & classes", isOn: $p.events.on)
                if p.events.on { VStack(alignment: .leading, spacing: 8) { Text("How early"); leadPicker($p.events.lead, [0, 5, 10, 15, 30, 60]) } }
            }
            Section {
                Toggle("Classes", isOn: $p.events.classes)
                Toggle("Routines", isOn: $p.events.routines)
                Toggle("One-off events", isOn: $p.events.oneoff)
            } header: { SmallLabel("Which") } footer: { Text("Hold an event on the calendar to give it its own reminder.") }
            .disabled(!p.events.on)
        }
        .navigationTitle("Events & classes")
    }

    private var focusPage: some View {
        Form {
            Toggle("Focus hours starting", isOn: $p.focus.on)
            if p.focus.on { VStack(alignment: .leading, spacing: 8) { Text("How early"); leadPicker($p.focus.lead, [0, 5, 10]) } }
        }
        .navigationTitle("Focus hours")
    }

    private var duePage: some View {
        Form {
            Section {
                Toggle("Due dates", isOn: $p.due.on)
            }
            Section {
                Toggle("At the due time", isOn: $p.due.atTime)
                Toggle("1 hour before", isOn: $p.due.hourBefore)
                Toggle("1 day before", isOn: $p.due.dayBefore)
            } footer: { Text("For tasks due at a set time. Tasks due on a day show in the evening summary the night before.") }
            .disabled(!p.due.on)
        }
        .navigationTitle("Due dates")
    }

    private func timePage(_ title: String, _ v: Binding<NotifyPrefs.At>, _ foot: String) -> some View {
        Form {
            Section {
                Toggle(title, isOn: v.on)
                DatePicker("At", selection: hmBinding(v.at), displayedComponents: .hourAndMinute).disabled(!v.wrappedValue.on)
            } footer: { Text(foot) }
        }
        .navigationTitle(title)
    }
}

/// "HH:MM" as a time of today, for DatePicker.
func hmBinding(_ s: Binding<String>) -> Binding<Date> {
    Binding(get: {
        let m = (Int(s.wrappedValue.prefix(2)) ?? 0) * 60 + (Int(s.wrappedValue.suffix(2)) ?? 0)
        return at(startOfDay(Date()), m)
    }, set: { d in
        let m = minutesOf(d)
        s.wrappedValue = String(format: "%02d:%02d", m / 60, m % 60)
    })
}
func fmtHM(_ s: String) -> String {
    let m = (Int(s.prefix(2)) ?? 0) * 60 + (Int(s.suffix(2)) ?? 0)
    return fmtTime(at(startOfDay(Date()), m))
}
private extension String { var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() } }

/// "Remind me" choices for a task or an event, as a menu.
struct RemindMenu: View {
    let value: String?
    let isTask: Bool
    let set: (String?) -> Void
    @State private var picking = false
    @State private var when = Date()

    static func label(_ v: String?, isTask: Bool) -> String {
        switch RemindSetting(v) {
        case nil: return "Default"
        case .off: return "None"
        case .before(let m): return (m == 0 ? "At start" : m == 1440 ? "1 day before" : m >= 60 ? "\(m / 60) hour before" : "\(m) min before") + (isTask ? " each block" : "")
        case .at(let s): return parseLocal(s).map { "\(fmtDay($0)) · \(fmtTime($0))" } ?? s
        }
    }

    var body: some View {
        Menu {
            Button { set(nil) } label: { if value == nil { Label("Default (from Settings)", systemImage: "checkmark") } else { Text("Default (from Settings)") } }
            Button { set("none") } label: { if value == "none" { Label("None", systemImage: "checkmark") } else { Text("None") } }
            Divider()
            ForEach([0, 5, 10, 15, 30, 60, 1440], id: \.self) { m in
                let name = m == 0 ? "At start" : m == 1440 ? "1 day before" : m >= 60 ? "1 hour before" : "\(m) min before"
                Button { set(String(m)) } label: { if value == String(m) { Label(name, systemImage: "checkmark") } else { Text(name) } }
            }
            if isTask { Divider(); Button("At a time…") { when = RemindSetting(value).flatMap { if case .at(let s) = $0 { parseLocal(s) } else { nil } } ?? Date().addingTimeInterval(3600); picking = true } }
        } label: {
            Text(Self.label(value, isTask: isTask)).foregroundStyle(value == nil ? Theme.muted : Theme.ink)
        }
        .sheet(isPresented: $picking) {
            NavigationStack {
                DatePicker("Remind me at", selection: $when, displayedComponents: [.date, .hourAndMinute]).datePickerStyle(.graphical).padding()
                    .navigationTitle("Remind me at").navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { picking = false } }
                        ToolbarItem(placement: .confirmationAction) { Button("Set") { set(localDT(when)); picking = false } }
                    }
            }
            .presentationDetents([.medium, .large])
        }
    }
}
