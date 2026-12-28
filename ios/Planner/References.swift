// "Referenced by" on a task's page: the tasks whose notes link to it ([[ in the notes), as the
// laptop's (src/lib/refs.ts).
import SwiftUI

enum TaskRefs {
    /// Each task's links, kept while its notes are the same, so only changed notes are read again.
    @MainActor private static var cache: [String: (doc: JSON, ids: Set<String>)] = [:]

    @MainActor static func links(of t: PTask) -> Set<String> {
        guard let doc = t.doc else { return [] }
        if let c = cache[t.id], c.doc == doc { return c.ids }
        var ids = Set<String>()
        walk(doc, &ids)
        cache[t.id] = (doc, ids)
        return ids
    }
    private static func walk(_ n: JSON, _ ids: inout Set<String>) {
        if n["type"]?.string == "taskRef", let id = n["attrs"]?["id"]?.string { ids.insert(id) }
        for k in n["content"]?.array ?? [] { walk(k, &ids) }
    }
}

extension Store {
    /// The tasks whose notes link to this one (not its own).
    func references(to id: String) -> [PTask] { tasks.filter { $0.id != id && TaskRefs.links(of: $0).contains(id) } }
}

struct ReferencedBy: View {
    @Environment(Store.self) private var store
    let id: String
    var body: some View {
        let from = store.references(to: id)
        if !from.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                SmallLabel("Referenced by").padding(.bottom, 4)
                ForEach(from) { t in
                    Button { store.openTask = t.id } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "link").font(.system(size: 13)).foregroundStyle(Theme.faint)
                            Text(t.title).font(.system(size: 15)).strikethrough(t.done).foregroundStyle(t.done ? Theme.faint : Theme.ink).multilineTextAlignment(.leading)
                            Spacer(minLength: 8)
                            Text(t.done ? "done" : t.doDate.map { doLabel($0) } ?? "").font(.mono(11, .medium)).foregroundStyle(Theme.faint)
                        }
                        .padding(.vertical, 7).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        }
    }
}
