// Today: the calendar fills the screen and the task lists sit in a sheet over it, like Maps.
// The sheet rests low (search + one line of today), half way (today's tasks) or full (every list);
// tapping search lifts it all the way.
import SwiftUI

enum SheetStop { case low, half, full }

func weekOf(_ d: Date) -> Date { cal.dateInterval(of: .weekOfYear, for: d)?.start ?? startOfDay(d) }

struct TodayView: View {
    @Environment(Store.self) private var store
    @State private var stop: SheetStop = .low
    /// Pages are counted from today.
    private let base = startOfDay(Date())

    var body: some View {
        @Bindable var store = store
        NavigationStack {
            ZStack(alignment: .bottom) {
                // Swipe sideways between days (or weeks): iOS's own paging.
                Group {
                    if store.weekView {
                        TabView(selection: Binding(get: { daysBetween(weekOf(base), weekOf(store.day)) / 7 }, set: { store.day = addDays(weekOf(base), $0 * 7) })) {
                            ForEach(-26...52, id: \.self) { w in WeekCalendar(start: addDays(weekOf(base), w * 7)).tag(w) }
                        }
                    } else {
                        TabView(selection: Binding(get: { daysBetween(base, store.day) }, set: { store.day = addDays(base, $0) })) {
                            ForEach(-90...180, id: \.self) { i in DayCalendar(day: addDays(base, i)).tag(i) }
                        }
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .padding(.bottom, 110)
                TaskSheet(stop: $stop)
            }
            .navigationTitle(store.weekView ? "Week of \(fmtDay(weekOf(store.day)))" : sameDay(store.day, Date()) ? fmtDay(store.day) : doLabel(store.day))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItemGroup(placement: .topBarLeading) {
                    Button { store.day = addDays(store.day, store.weekView ? -7 : -1) } label: { Image(systemName: "chevron.left") }
                    Button("Today") { store.day = startOfDay(Date()) }
                    Button { store.day = addDays(store.day, store.weekView ? 7 : 1) } label: { Image(systemName: "chevron.right") }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Picker("View", selection: $store.weekView) { Text("Day").tag(false); Text("Week").tag(true) }
                        .pickerStyle(.segmented).frame(width: 110)
                }
            }
        }
    }
}

// MARK: - The sheet

struct TaskSheet: View {
    @Environment(Store.self) private var store
    @Binding var stop: SheetStop
    @State private var drag: CGFloat = 0
    @State private var query = ""
    @State private var mode: SearchMode = .search
    @FocusState private var focused: Bool

    var body: some View {
        GeometryReader { geo in
            let full = geo.size.height - 6
            let stops: [SheetStop: CGFloat] = [.low: 112, .half: geo.size.height * 0.5, .full: full]
            let rest = stops[stop] ?? 112
            // How much shows: follows the finger, and stretches (with resistance) past the ends.
            let raw = rest - drag
            let shown = raw > full ? full + (raw - full) * 0.25 : raw < 112 ? 112 - (112 - raw) * 0.25 : raw
            VStack(spacing: 0) {
                VStack(spacing: 8) {
                    Capsule().fill(.secondary.opacity(0.5)).frame(width: 36, height: 5).padding(.top, 6)
                    SearchField(query: $query, mode: $mode, focused: $focused)
                }
                .padding(.horizontal, 14).padding(.bottom, 8)
                .contentShape(Rectangle())
                .onTapGesture { if stop == .low { setStop(.half, velocity: 0, stops: stops) } }

                if focused || !query.isEmpty || mode != .search {
                    SearchResults(query: $query, mode: $mode, focused: $focused)
                } else if stop == .low && drag == 0 {
                    Text(summary).font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16)
                    Spacer(minLength: 0)
                } else {
                    TaskLists(showAll: stop == .full || shown > geo.size.height * 0.6).scrollDisabled(stop != .full)
                }
            }
            .frame(width: geo.size.width, height: full, alignment: .top)
            .background(.background, in: UnevenRoundedRectangle(topLeadingRadius: 22, topTrailingRadius: 22))
            .shadow(color: .black.opacity(0.15), radius: 10, y: -2)
            // Slide it, as iOS sheets do, rather than resize it.
            .offset(y: geo.size.height - shown)
            .gesture(DragGesture(minimumDistance: 6)
                .onChanged { v in if abs(v.translation.height) > abs(v.translation.width) { drag = v.translation.height } }
                .onEnded { v in
                    let target = rest - v.predictedEndTranslation.height
                    let next = [SheetStop.low, .half, .full].min { abs((stops[$0] ?? 0) - target) < abs((stops[$1] ?? 0) - target) }!
                    setStop(next, velocity: -v.velocity.height, stops: stops, from: shown)
                })
            .onChange(of: focused) { _, f in if f { setStop(.full, velocity: 0, stops: stops) } }
        }
        .clipped()
        .ignoresSafeArea(.keyboard)
    }

    /// Settle on a stop with a spring that carries on the flick's speed.
    private func setStop(_ next: SheetStop, velocity: CGFloat, stops: [SheetStop: CGFloat], from shown: CGFloat? = nil) {
        let start = shown ?? (stops[stop] ?? 112)
        let distance = (stops[next] ?? 0) - start
        let v = abs(distance) > 1 ? velocity / distance : 0
        withAnimation(.interpolatingSpring(duration: 0.45, bounce: 0.12, initialVelocity: v)) {
            stop = next
            drag = 0
        }
        if next != .full { focused = false }
    }

    private var summary: String {
        let g = store.groups()
        let left = (g.today + g.scheduled).filter { !$0.doneOn(Date()) }.count
        let next = store.blocks(on: Date()).filter { $0.start > Date() && !$0.done }.sorted { $0.start < $1.start }.first
        return "\(left) left today" + (next.map { " · next: \(store.task($0.taskId)?.title ?? "") at \(fmtTime($0.start))" } ?? "")
    }
}

/// Every list, grouped as on the web: Today, Scheduled, Needs a day, Later, Inbox.
struct TaskLists: View {
    @Environment(Store.self) private var store
    var showAll: Bool

    var body: some View {
        @Bindable var store = store
        let g = store.groups()
        List {
            if showAll {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        chip("All", nil)
                        ForEach(store.spaces) { chip($0.name, $0.id) }
                    }
                }
                .listRowSeparator(.hidden)
            }
            section("Today · \(g.today.filter { !$0.doneOn(Date()) }.count) left", g.today)
            section("Scheduled", g.scheduled)
            if showAll {
                section("Needs a day", g.needsDay)
                section("Later", g.later)
                section("Inbox", g.inbox)
            }
        }
        .listStyle(.plain)
    }

    @ViewBuilder private func section(_ title: String, _ items: [PTask]) -> some View {
        if !items.isEmpty {
            Section(title) { ForEach(items) { TaskRow(task: $0) } }
        }
    }

    private func chip(_ name: String, _ id: String?) -> some View {
        Button(name) { store.filter = id }
            .buttonStyle(.bordered).tint(store.filter == id ? .primary : .secondary).controlSize(.small)
    }
}

// MARK: - Calendar

private let hourH: CGFloat = 56
private let firstHour = 7, lastHour = 23

struct DayCalendar: View {
    @Environment(Store.self) private var store
    let day: Date
    @State private var createAt: Date?
    @State private var newTitle = ""

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                ZStack(alignment: .topLeading) {
                    VStack(spacing: 0) {
                        ForEach(firstHour...lastHour, id: \.self) { h in
                            HStack(alignment: .top, spacing: 6) {
                                Text(h % 12 == 0 ? "12" : "\(h % 12)").font(.caption2).foregroundStyle(.secondary).frame(width: 22, alignment: .trailing).offset(y: -6)
                                VStack { Divider() }
                            }
                            .frame(height: hourH, alignment: .top).id(h)
                        }
                    }
                    ForEach(store.focus(on: day)) { r in
                        Rectangle().fill(Color.green.opacity(0.08)).overlay(alignment: .leading) { Rectangle().fill(.green.opacity(0.5)).frame(width: 2) }
                            .frame(height: y(r.end) - y(r.start)).offset(x: 34, y: y(r.start)).padding(.trailing, 34)
                    }
                    GeometryReader { geo in
                        ForEach(layout(), id: \.id) { item in
                            let w = (geo.size.width - 40) / CGFloat(item.lanes)
                            ItemView(item: item)
                                .frame(width: w - 3, height: max(22, y(item.end) - y(item.start) - 2))
                                .offset(x: 36 + w * CGFloat(item.lane), y: y(item.start))
                        }
                        if sameDay(day, Date()) {
                            Rectangle().fill(.red).frame(height: 1.5).offset(x: 30, y: y(minutesOf(Date())))
                        }
                    }
                }
                .contentShape(Rectangle())
                .onTapGesture { loc in
                    let m = Int((loc.y / hourH) * 60) + firstHour * 60
                    createAt = at(day, m / 15 * 15)
                }
                .padding(.top, 8).padding(.trailing, 8)
            }
            .onAppear { proxy.scrollTo(max(firstHour, cal.component(.hour, from: Date()) - 2), anchor: .top) }
        }
        .alert("New task at \(createAt.map(fmtTime) ?? "")", isPresented: Binding(get: { createAt != nil }, set: { if !$0 { createAt = nil } })) {
            TextField("Title", text: $newTitle).autocorrectionDisabled()
            Button("Add") {
                if let a = createAt, !newTitle.isEmpty {
                    let id = store.add(parseQuickAdd(newTitle, store: store))
                    store.addBlock(id, start: a)
                }
                newTitle = ""; createAt = nil
            }
            Button("Cancel", role: .cancel) { newTitle = ""; createAt = nil }
        }
    }

    private func y(_ m: Int) -> CGFloat { CGFloat(m - firstHour * 60) / 60 * hourH }
    private func y(_ d: Date) -> CGFloat { y(minutesOf(d)) }

    struct Item { let id: String; let start: Date; let end: Date; let event: CalEvent?; let block: Block?; var lane = 0; var lanes = 1 }

    /// Side by side when they overlap.
    private func layout() -> [Item] {
        var items = store.events(on: day).map { Item(id: $0.id, start: $0.start, end: $0.end, event: $0, block: nil) }
            + store.blocks(on: day).map { Item(id: $0.id, start: $0.start, end: $0.end, event: nil, block: $0) }
        items.sort { $0.start < $1.start }
        var laneEnds: [Date] = []
        var cluster: [Int] = []
        var clusterEnd = Date.distantPast
        func close() { for i in cluster { items[i].lanes = laneEnds.count }; cluster = []; laneEnds = [] }
        for i in items.indices {
            if items[i].start >= clusterEnd { close() }
            if let l = laneEnds.firstIndex(where: { $0 <= items[i].start }) { items[i].lane = l; laneEnds[l] = items[i].end }
            else { items[i].lane = laneEnds.count; laneEnds.append(items[i].end) }
            cluster.append(i); clusterEnd = max(clusterEnd, items[i].end)
        }
        close()
        return items
    }
}

/// A block or an event on the calendar. Long-press a block for its actions.
struct ItemView: View {
    @Environment(Store.self) private var store
    let item: DayCalendar.Item

    var body: some View {
        if let e = item.event {
            VStack(alignment: .leading, spacing: 1) {
                Text(e.title).font(.caption.weight(.semibold))
                Text("\(fmtTime(e.start))–\(fmtTime(e.end))").font(.caption2).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(4)
            .background((store.space(e.spaceId)?.color ?? .gray).opacity(0.15), in: RoundedRectangle(cornerRadius: 5))
        } else if let b = item.block, let t = store.task(b.taskId) {
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    if b.done { Image(systemName: "checkmark").font(.caption2) }
                    Text(t.title).font(.caption.weight(.semibold)).strikethrough(b.done)
                }
                Text("\(fmtTime(b.start))–\(fmtTime(b.end))").font(.caption2).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(4)
            .background(.background, in: RoundedRectangle(cornerRadius: 5))
            .overlay(RoundedRectangle(cornerRadius: 5).stroke(store.timerTask == t.id ? Color.green : Color.primary.opacity(0.35), lineWidth: store.timerTask == t.id ? 2 : 1))
            .overlay(alignment: .leading) { Rectangle().fill(store.color(of: t)).frame(width: 3) }
            .opacity(b.done ? 0.5 : 1)
            .onTapGesture { store.openTask = t.id }
            .contextMenu {
                Button { store.start(t.id) } label: { Label("Start timer", systemImage: "play.fill") }
                Button { store.tickBlock(b.id) } label: { Label(b.done ? "Not done" : "Done", systemImage: b.done ? "arrow.uturn.backward" : "checkmark") }
                if t.isMultiDay && !t.done { Button { store.toggle(t.id, on: b.start) } label: { Label("Done for today", systemImage: "checkmark.circle") } }
                Button { store.toggle(t.id) } label: { Label("Finish task", systemImage: "checkmark.seal") }
                Divider()
                Button { store.blockTomorrow(b.id) } label: { Label("Move to tomorrow", systemImage: "arrow.right") }
                Button { store.duplicateBlock(b.id) } label: { Label("Duplicate block", systemImage: "plus.square.on.square") }
                Button { store.openTask = t.id } label: { Label("Open task", systemImage: "arrow.up.right") }
                Button(role: .destructive) { store.removeBlock(b.id) } label: { Label("Remove block", systemImage: "trash") }
            } preview: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(t.title).font(.headline)
                    Text("\(fmtTime(b.start))–\(fmtTime(b.end))").font(.subheadline)
                    Text(store.meta(t)).font(.caption).foregroundStyle(.secondary)
                }.padding().frame(width: 260, alignment: .leading)
            }
        }
    }
}

/// The week: seven narrow columns of blocks and events; tap a day to open it.
struct WeekCalendar: View {
    @Environment(Store.self) private var store
    let start: Date
    var body: some View {
        ScrollView {
            HStack(alignment: .top, spacing: 2) {
                ForEach(0..<7, id: \.self) { i in
                    let d = addDays(start, i)
                    VStack(spacing: 3) {
                        Button { store.day = d; store.weekView = false } label: {
                            VStack { Text(fmtWeekday(d)).font(.caption2); Text("\(cal.component(.day, from: d))").font(.headline) }
                                .foregroundStyle(sameDay(d, Date()) ? Color.red : Color.primary)
                        }
                        ForEach(store.events(on: d).sorted { $0.start < $1.start }) { e in mini(e.title, e.start, (store.space(e.spaceId)?.color ?? .gray).opacity(0.2)) }
                        ForEach(store.blocks(on: d).sorted { $0.start < $1.start }) { b in
                            mini(store.task(b.taskId)?.title ?? "", b.start, Color.primary.opacity(0.08)).opacity(b.done ? 0.5 : 1)
                                .onTapGesture { store.openTask = b.taskId }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .top)
                }
            }
            .padding(.horizontal, 4)
        }
    }
    private func mini(_ title: String, _ at: Date, _ bg: Color) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(fmtTime(at)).font(.system(size: 9)).foregroundStyle(.secondary)
            Text(title).font(.system(size: 10, weight: .medium)).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(3).background(bg, in: RoundedRectangle(cornerRadius: 4))
    }
}
