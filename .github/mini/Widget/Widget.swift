// The smallest widget with one setting, written three ways, to see which ones the widget receives.
import SwiftUI
import WidgetKit
import AppIntents
import os

#if ENUMV
enum Choice: String, AppEnum {
    case alpha, bravo
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Choice"
    static var caseDisplayRepresentations: [Choice: DisplayRepresentation] = [
        .alpha: DisplayRepresentation(title: "Alpha", subtitle: "The first one, the default"),
        .bravo: DisplayRepresentation(title: "Bravo", subtitle: "The second one, not default"),
    ]
}
struct Config: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Config"
    @Parameter(title: "Choice", default: .alpha) var choice: Choice
    var shown: String { choice.rawValue }
}
#elseif ENTITYV
struct Choice: AppEntity {
    var id: String
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Choice"
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(id.capitalized)") }
    static var defaultQuery = ChoiceQuery()
}
struct ChoiceQuery: EntityQuery {
    func entities(for ids: [String]) async throws -> [Choice] { ids.map(Choice.init) }
    func suggestedEntities() async throws -> [Choice] { [Choice(id: "alpha"), Choice(id: "bravo")] }
    func defaultResult() async -> Choice? { Choice(id: "alpha") }
}
struct Config: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Config"
    @Parameter(title: "Choice") var choice: Choice?
    var shown: String { choice?.id ?? "none" }
}
#else
struct Choices: DynamicOptionsProvider {
    func results() async throws -> [String] { ["Alpha", "Bravo"] }
    func defaultResult() async -> String? { "Alpha" }
}
struct Config: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Config"
    @Parameter(title: "Choice", optionsProvider: Choices()) var choice: String?
    var shown: String { choice ?? "none" }
}
#endif

struct E: TimelineEntry { let date = Date(); let text: String }
struct P: AppIntentTimelineProvider {
    func placeholder(in: Context) -> E { E(text: "placeholder") }
    func snapshot(for c: Config, in: Context) async -> E { E(text: c.shown) }
    func timeline(for c: Config, in: Context) async -> Timeline<E> {
        Logger(subsystem: "mini", category: "mini").notice("MINI got \(c.shown, privacy: .public)")
        return Timeline(entries: [E(text: c.shown)], policy: .never)
    }
}
@main struct MiniWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "Mini", intent: Config.self, provider: P()) { e in
            Text(e.text).font(.title).containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("Minitest").description("One setting, and it shows its value.").supportedFamilies([.systemSmall])
    }
}
