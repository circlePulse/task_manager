// What the app works out from its tasks and blocks, kept until either changes: each task's place in
// the list, a task's subtasks and blocks, and each day's lists. The screens ask for these many times
// over for every change (each row, the counts, the widgets), and going through every task each time
// is what made the app slow with a big planner. Only `Store` uses it, and it hands over its lists on
// each call, so SwiftUI still sees what a screen depends on.
import Foundation

@MainActor final class Known {
    struct DayKey: Hashable { var day: Date; var today: Date; var space: String? = nil }

    // Goes up with each change, so what was kept before it is known to be old.
    private var taskStamp = 0, blockStamp = 0
    func tasksChanged() { taskStamp &+= 1; days = [:]; counts = [:] }
    func blocksChanged() { blockStamp &+= 1; days = [:]; counts = [:] }

    // MARK: Tasks by id

    private var places: [String: Int] = [:], placesAt = -1
    /// Where a task is in the list. An edit leaves every task where it was, so the places stay good
    /// (each is checked as it's used); they're only gone through again when tasks came, went or moved.
    func index(_ id: String, in tasks: [PTask]) -> Int? {
        if let i = places[id], i < tasks.count, tasks[i].id == id { return i }
        if placesAt == taskStamp { return nil }
        places = Dictionary(tasks.enumerated().map { ($0.element.id, $0.offset) }, uniquingKeysWith: { a, _ in a })
        placesAt = taskStamp
        return places[id]
    }
    func task(_ id: String, in tasks: [PTask]) -> PTask? { index(id, in: tasks).map { tasks[$0] } }

    // MARK: Subtasks and blocks by task

    // A change with many steps asks after each one: the first few times it's quicker to look through
    // the list than to sort it all by task again.
    private static let looks = 3
    private var kids: [String: [Int]] = [:], kidsAt = -1, kidLooks = (at: -1, n: 0)
    func subtasks(_ id: String, in tasks: [PTask]) -> [PTask] {
        if kidsAt != taskStamp {
            kidLooks = kidLooks.at == taskStamp ? (taskStamp, kidLooks.n + 1) : (taskStamp, 1)
            if kidLooks.n <= Known.looks { return tasks.filter { $0.parentId == id } }
            kids = [:]
            for (i, t) in tasks.enumerated() { if let p = t.parentId { kids[p, default: []].append(i) } }
            kidsAt = taskStamp
        }
        return (kids[id] ?? []).map { tasks[$0] }
    }

    private var map: Occur.Blocks = [:], mapAt = -1, blockLooks = (at: -1, n: 0)
    func blockMap(_ blocks: [Block]) -> Occur.Blocks {
        if mapAt != blockStamp { map = Occur.blockMap(blocks); mapAt = blockStamp }
        return map
    }
    func blocks(of id: String, in blocks: [Block]) -> [Block] {
        if mapAt != blockStamp {
            blockLooks = blockLooks.at == blockStamp ? (blockStamp, blockLooks.n + 1) : (blockStamp, 1)
            if blockLooks.n <= Known.looks { return blocks.filter { $0.taskId == id } }
        }
        return blockMap(blocks)[id] ?? []
    }

    // MARK: Days

    private var days: [DayKey: Occur.Lists] = [:]
    func lists(_ key: DayKey, _ workOut: () -> Occur.Lists) -> Occur.Lists {
        if let L = days[key] { return L }
        let L = workOut()
        days[key] = L
        return L
    }
    private var counts: [DayKey: (left: Int, done: Int)] = [:]
    func count(_ key: DayKey, _ workOut: () -> (left: Int, done: Int)) -> (left: Int, done: Int) {
        if let c = counts[key] { return c }
        let c = workOut()
        counts[key] = c
        return c
    }
}
