// Mock-up only: white text on green in light mode, on the iPhone's own green pieces, three ways
// (as it is now, A white on today's green, B white on the buttons' green). Not part of any target.
// Made-up tasks. The numbers, sizes and colours are copied from TodayView, CalDraft, TaskPage and
// ScheduleEditor. From the top of the repository:  sh docs/handoff/mockups/white-on-green/iphone.sh
import AppKit
import SwiftUI

// Theme.swift names this (Planner/Parse.swift has the real one).
enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }

struct Look { let name: String, note: String, week: Color, add: Color, fill: Color }
let looks = [
    Look(name: "Now", note: "Dark on green in the week and on Add", week: Color(hex: 0x06251A), add: Color(hex: 0x06281A), fill: Theme.accent),
    Look(name: "A", note: "White on the same green", week: .white, add: .white, fill: Theme.accent),
    Look(name: "B", note: "White on the buttons’ deeper green", week: .white, add: .white, fill: Theme.btn),
]

struct Mini { let at: String, title: String, color: Color, block: Bool }
let days: [(String, Int, [Mini])] = [
    ("MON", 11, [Mini(at: "10", title: "ICS 33 lecture", color: Theme.blue, block: false), Mini(at: "1", title: "Research paper", color: Theme.blue, block: true), Mini(at: "6", title: "Gym", color: Theme.gray, block: true)]),
    ("TUE", 12, [Mini(at: "9:30", title: "Writing 39B", color: Theme.blue, block: false), Mini(at: "2", title: "ICS 33 lab", color: Theme.blue, block: false), Mini(at: "11:30", title: "Grammar exercises", color: Theme.teal, block: true)]),
    ("WED", 13, [Mini(at: "10", title: "ICS 33 lecture", color: Theme.blue, block: false), Mini(at: "3", title: "Dentist", color: Theme.gray, block: false), Mini(at: "1", title: "Problem set 2", color: Theme.blue, block: true)]),
    ("THU", 14, [Mini(at: "9:30", title: "Writing 39B", color: Theme.blue, block: false), Mini(at: "2", title: "ICS 33 lab", color: Theme.blue, block: false), Mini(at: "11:30", title: "Lab 2 write-up", color: Theme.blue, block: true)]),
    ("FRI", 15, [Mini(at: "10", title: "ICS 33 lecture", color: Theme.blue, block: false), Mini(at: "2:30", title: "Project 1: tests", color: Theme.blue, block: true)]),
    ("SAT", 16, [Mini(at: "9", title: "History seminar", color: Theme.teal, block: false), Mini(at: "1", title: "Clean the kitchen", color: Theme.gray, block: true)]),
    ("SUN", 17, [Mini(at: "1", title: "Family lunch", color: Theme.gray, block: false)]),
]

struct Week: View {
    let l: Look
    var body: some View {
        HStack(alignment: .top, spacing: 3) {
            ForEach(days, id: \.1) { d in
                let today = d.1 == 13
                VStack(spacing: 4) {
                    VStack(spacing: 1) {
                        Text(d.0).font(.mono(9, .semibold)).kerning(0.6).foregroundStyle(today ? Theme.accentInk : Theme.faint)
                        Text("\(d.1)").font(.system(size: 18, weight: .bold)).foregroundStyle(today ? l.week : Theme.ink)
                            .frame(width: 30, height: 30).background(today ? l.fill : .clear, in: Circle())
                    }.padding(.bottom, 2)
                    ForEach(d.2, id: \.title) { mini($0) }
                }
                .frame(maxWidth: .infinity, alignment: .top)
            }
        }
        .padding(.horizontal, 6).padding(.vertical, 10)
    }
    func mini(_ m: Mini) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(m.at).font(.mono(8.5)).foregroundStyle(Theme.muted)
            Text(m.title).font(.system(size: 10.5, weight: .medium)).lineLimit(2).foregroundStyle(Theme.ink)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 3).padding(.leading, m.block ? 6 : 4).padding(.trailing, 3)
        .background(m.block ? Theme.card : m.color.opacity(0.14), in: RoundedRectangle(cornerRadius: 5))
        .overlay(alignment: .leading) { if m.block { UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 5).fill(m.color).frame(width: 2.5) } }
        .overlay(RoundedRectangle(cornerRadius: 5).stroke(m.block ? m.color.opacity(0.35) : .clear))
    }
}

struct Composer: View {
    let l: Look
    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                Text("Return library books").font(.system(size: 16)).foregroundStyle(Theme.ink).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 10).padding(.vertical, 8).background(Theme.bg, in: RoundedRectangle(cornerRadius: 9))
                    .overlay(RoundedRectangle(cornerRadius: 9).stroke(Theme.accent.opacity(0.8)))
                Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.muted).frame(width: 30, height: 30)
            }
            HStack(spacing: 6) {
                chip("Task ▾", on: true); chip("4:00–4:45 PM", mono: true); chip("Personal", dot: Theme.gray)
                Spacer(minLength: 0)
                Text("Add").font(.system(size: 14, weight: .semibold)).foregroundStyle(l.add)
                    .padding(.horizontal, 14).padding(.vertical, 6).background(l.fill, in: RoundedRectangle(cornerRadius: 8))
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12).background(Theme.card)
        .overlay(alignment: .top) { Rectangle().fill(Theme.line).frame(height: 1) }
    }
    func chip(_ text: String, on: Bool = false, mono: Bool = false, dot: Color? = nil) -> some View {
        HStack(spacing: 5) {
            if let dot { Circle().fill(dot).frame(width: 7, height: 7) }
            Text(text).font(mono ? .mono(11.5, .medium) : .system(size: 13)).lineLimit(1)
        }
        .foregroundStyle(Theme.ink).padding(.horizontal, 9).padding(.vertical, 6)
        .background(on ? Theme.raised : Theme.bg, in: RoundedRectangle(cornerRadius: 7))
        .overlay(RoundedRectangle(cornerRadius: 7).stroke(Theme.line))
    }
}

/// Already white in the app today: the weekday buttons and the picked date.
struct Others: View {
    let l: Look
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 0) {
                ForEach(Array("MTWTFSS".enumerated()), id: \.offset) { i, c in
                    let on = [0, 2, 4].contains(i)
                    Text(String(c)).font(.mono(13, .semibold)).foregroundStyle(on ? .white : Theme.muted)
                        .frame(width: 36, height: 36).background(on ? l.fill : Theme.raised, in: Circle())
                    if i < 6 { Spacer(minLength: 0) }
                }
            }
            HStack(spacing: 0) {
                ForEach(11..<18, id: \.self) { n in
                    Text("\(n)").font(.mono(14, n == 15 ? .bold : .regular)).foregroundStyle(n == 15 ? .white : Theme.ink)
                        .frame(maxWidth: .infinity, minHeight: 34).background(n == 15 ? l.fill : .clear, in: RoundedRectangle(cornerRadius: 17))
                        .overlay(n == 13 ? RoundedRectangle(cornerRadius: 6).stroke(Theme.accent, lineWidth: 1.5) : nil)
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14).background(Theme.card)
    }
}

@main struct Mock {
    @MainActor static func main() {
        let args = CommandLine.arguments
        guard args.count > 2 else { print("usage: mock <folder for the pictures> <JetBrainsMono.ttf>"); exit(1) }
        CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: args[2]) as CFURL, .process, nil)
        _ = NSApplication.shared
        let look = NSAppearance(named: .aqua)!
        NSApp.appearance = look
        look.performAsCurrentDrawingAppearance {
            for l in looks {
                save("iphone-week-\(l.name)", args[1], Week(l: l))
                save("iphone-add-\(l.name)", args[1], Composer(l: l))
                save("iphone-others-\(l.name)", args[1], Others(l: l))
            }
        }
    }
    @MainActor static func save(_ name: String, _ out: String, _ v: some View) {
        let r = ImageRenderer(content: v.frame(width: 390).background(Theme.bg).environment(\.colorScheme, .light))
        r.scale = 3
        guard let img = r.cgImage, let png = NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:]) else { print("couldn't draw \(name)"); exit(1) }
        try! png.write(to: URL(fileURLWithPath: out).appendingPathComponent(name + ".png"))
        print("\(name).png \(img.width)×\(img.height)")
    }
}
