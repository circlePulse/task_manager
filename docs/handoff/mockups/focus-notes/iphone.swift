// Mock-up only: focus hours with a space and a note, on the iPhone. The same three looks as the
// desktop (A colored hours, B a tag on the edge, C a ribbon down the side) and two ways to set them
// (1 a card from the calendar, 2 in My week's list). Not part of any target. Made-up day. Draws the
// picture without a window; the glass and the sheet are imitated. On a Mac, from the repository:
//   sh docs/handoff/mockups/focus-notes/iphone.sh
import AppKit
import SwiftUI

// Theme.swift names this (Planner/Parse.swift has the real one).
enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }

let W: CGFloat = 393, H: CGFloat = 852, hourH: CGFloat = 50, first = 8
func y(_ h: Double) -> CGFloat { CGFloat(h - Double(first)) * hourH + 12 }
let glass = Color(light: 0xF6F6F6, dark: 0x232323)

enum Look { case a, b, c }
struct Band: Identifiable { let id = UUID(); let s: Double, e: Double; var note: String?; var color: Color = Theme.accentInk; var free: Double = 0 }
struct Item: Identifiable { let id = UUID(); let s: Double, e: Double, title: String, time: String; var kind = "block"; var color = Theme.blue; var done = false }

let bands = [Band(s: 8, e: 12, note: "Review reading", color: Theme.blue, free: 11), Band(s: 13, e: 16), Band(s: 19, e: 21, note: "Memorize", color: Theme.teal, free: 19)]
let items = [
    Item(s: 8.5, e: 9.75, title: "Read pages 40–62", time: "8:30–9:45 AM", done: true),
    Item(s: 10, e: 10.83, title: "ICS 33 lecture", time: "10:00", kind: "class"),
    Item(s: 13, e: 14.5, title: "Problem set 2", time: "1:00–2:30 PM"),
    Item(s: 15, e: 16, title: "Dentist", time: "3:00–4:00 PM", kind: "event", color: Theme.gray),
    Item(s: 17, e: 17.75, title: "Groceries", time: "5:00 PM", color: Theme.gray),
]

struct Phone<C: View>: View {
    let key: String, title: String, sub: String
    @ViewBuilder var content: C
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 9) {
                HStack(spacing: 10) {
                    Text(key).font(.system(size: 19, weight: .bold)).foregroundStyle(Theme.onAccent).frame(width: 32, height: 30).background(Theme.accent, in: RoundedRectangle(cornerRadius: 7))
                    Text(title).font(.system(size: 22, weight: .bold)).foregroundStyle(Theme.ink)
                }
                Text(sub).font(.system(size: 15.5)).foregroundStyle(Theme.muted).fixedSize(horizontal: false, vertical: true)
            }
            .frame(width: W, height: 122, alignment: .topLeading)
            ZStack(alignment: .top) { Theme.bg; content }
                .frame(width: W, height: H)
                .clipShape(RoundedRectangle(cornerRadius: 50, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 50, style: .continuous).strokeBorder(Theme.lineStrong, lineWidth: 1.5))
        }
    }
}

struct Status: View {
    var body: some View {
        HStack {
            Text("11:20").font(.system(size: 16, weight: .semibold)); Spacer()
            HStack(spacing: 5) { Image(systemName: "cellularbars"); Image(systemName: "wifi"); Image(systemName: "battery.75percent") }.font(.system(size: 14))
        }
        .foregroundStyle(Theme.ink).padding(.horizontal, 34).padding(.top, 18).frame(height: 52, alignment: .top)
    }
}

struct DayScreen: View {
    let look: Look
    var body: some View {
        VStack(spacing: 0) {
            Status()
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 2) { Text("Today").font(.system(size: 19, weight: .bold)); Text("Wed, Jan 13").font(.mono(11)).foregroundStyle(Theme.muted) }
                Spacer()
                HStack(spacing: 14) { Image(systemName: "chevron.left"); Text("TODAY").font(.mono(11, .semibold)).foregroundStyle(Theme.accentInk); Image(systemName: "chevron.right") }
                    .font(.system(size: 13, weight: .medium)).padding(.horizontal, 12).frame(height: 32).overlay(RoundedRectangle(cornerRadius: 8).stroke(Theme.line))
                HStack(spacing: 0) {
                    Text("Day").padding(.horizontal, 11).frame(height: 32).background(Theme.raised, in: RoundedRectangle(cornerRadius: 8))
                    Text("Week").foregroundStyle(Theme.muted).padding(.horizontal, 11)
                }
                .font(.system(size: 13, weight: .medium)).overlay(RoundedRectangle(cornerRadius: 8).stroke(Theme.line))
            }
            .foregroundStyle(Theme.ink).padding(.horizontal, 16).padding(.bottom, 10)
            strip
            Rectangle().fill(Theme.line).frame(height: 1)
            calendar.frame(height: H - 52 - 50 - 113, alignment: .top).clipped()
        }
        .frame(height: H, alignment: .top)
        .overlay(alignment: .bottom) { AddCard() }
    }

    var strip: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack { Text("NO TIME YET · 4").font(.mono(10, .medium)).kerning(0.8); Spacer(); Text("4h to place · 3h free").font(.mono(10.5)); Image(systemName: "chevron.up").font(.system(size: 10)) }.foregroundStyle(Theme.muted)
            bar("Research paper", "day 3 of 6", Theme.blue)
            bar("Memorize lesson 6", "day 4 of 5", Theme.teal)
            HStack(spacing: 6) {
                ForEach([("Vocabulary cards", Theme.teal), ("Email lab partner", Theme.blue), ("Ink", Theme.gray)], id: \.0) { t, c in
                    Text(t).font(.system(size: 12.5, weight: .medium)).foregroundStyle(Theme.ink).padding(.horizontal, 10).frame(height: 24)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 5)).overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 3) }.clipShape(RoundedRectangle(cornerRadius: 5)).overlay(RoundedRectangle(cornerRadius: 5).stroke(Theme.line))
                }
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 8).background(Theme.rail)
    }
    func bar(_ t: String, _ d: String, _ c: Color) -> some View {
        HStack(spacing: 7) { Text(t).font(.system(size: 12.5, weight: .medium)); Text(d).font(.mono(10.5)).opacity(0.8); Spacer() }
            .foregroundStyle(c).padding(.horizontal, 10).frame(height: 21).background(c.opacity(0.16)).overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 3) }.clipShape(RoundedRectangle(cornerRadius: 3))
    }

    var calendar: some View {
        let x: CGFloat = 54, w = W - 54 - 10, inset: CGFloat = look == .c ? 24 : 3
        return ZStack(alignment: .topLeading) {
            Color.clear.frame(width: W, height: hourH * 14)
            ForEach(first..<22, id: \.self) { h in
                HStack(spacing: 8) {
                    Text(h == 12 ? "12 PM" : h < 12 ? "\(h) AM" : "\(h - 12) PM").font(.mono(10, .medium)).foregroundStyle(Theme.faint).frame(width: 44, alignment: .trailing)
                    Rectangle().fill(Theme.grid).frame(height: 1)
                }
                .frame(width: W, height: 12).offset(y: y(Double(h)) - 6)
            }
            ForEach(bands) { b in
                let tinted = look == .a && b.note != nil, h = y(b.e) - y(b.s)
                RoundedRectangle(cornerRadius: 6).fill(tinted ? b.color.opacity(0.11) : Theme.focus)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(tinted ? b.color.opacity(0.45) : Theme.focusBorder, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    .overlay(alignment: .leading) {
                        if look == .c, let n = b.note {
                            Text(n).font(.system(size: 12, weight: .semibold)).foregroundStyle(b.color).fixedSize().rotationEffect(.degrees(-90))
                                .frame(width: 21, height: h).background(b.color.opacity(0.22)).clipShape(UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6))
                        }
                    }
                    .frame(width: w, height: h).offset(x: x, y: y(b.s))
                if look == .a, let n = b.note {
                    Text(n).font(.system(size: 13, weight: .medium)).foregroundStyle(b.color).offset(x: x + 10, y: y(b.free) + 5)
                }
            }
            ForEach(items) { i in ItemBox(item: i).frame(width: w - inset - 3, height: y(i.e) - y(i.s) - 2).offset(x: x + inset, y: y(i.s) + 1) }
            if look == .b {
                ForEach(bands.filter { $0.note != nil }) { b in
                    HStack(spacing: 6) { Circle().fill(b.color).frame(width: 7, height: 7); Text(b.note!).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.ink) }
                        .padding(.horizontal, 9).frame(height: 20).background(Theme.bg, in: Capsule()).overlay(Capsule().stroke(b.color.opacity(0.55)))
                        .offset(x: x + 8, y: y(b.s) - 10)
                }
            }
            HStack(spacing: 0) { Circle().fill(Theme.due).frame(width: 8, height: 8); Rectangle().fill(Theme.due).frame(height: 1.5) }.frame(width: w + 4).offset(x: x - 4, y: y(11.66) - 4)
        }
    }
}

struct ItemBox: View {
    let item: Item
    var body: some View {
        let tall = item.e - item.s > 0.9, block = item.kind == "block"
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 6) {
                if item.done { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Theme.accentInk) }
                if item.kind == "event" { Circle().fill(item.color).frame(width: 7, height: 7) }
                Text(item.title).font(.system(size: 13, weight: .medium)).strikethrough(item.done)
                if !tall { Text(item.time).font(.mono(10.5)).opacity(0.8) }
            }
            if tall { Text(item.time).font(.mono(10.5)).opacity(0.8) }
        }
        .foregroundStyle(item.kind == "class" ? item.color : item.done ? Theme.muted : Theme.ink)
        .padding(.horizontal, 10).padding(.vertical, 5).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(item.kind == "class" ? AnyShapeStyle(item.color.opacity(0.16)) : AnyShapeStyle(block ? Theme.card : Theme.surface))
        .overlay(alignment: .leading) { if block { Rectangle().fill(item.color).frame(width: 3) } }
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .overlay { if block { RoundedRectangle(cornerRadius: 6).stroke(item.color.opacity(0.4)) } }
        .opacity(item.done ? 0.65 : 1)
    }
}

struct AddCard: View {
    var body: some View {
        VStack(spacing: 14) {
            Capsule().fill(Theme.faint).frame(width: 40, height: 4)
            HStack(spacing: 10) {
                HStack { Image(systemName: "plus"); Text("Add a task, or find one"); Spacer() }.font(.system(size: 15)).foregroundStyle(Theme.muted).padding(.horizontal, 14).frame(height: 40).background(Theme.field, in: Capsule())
                ForEach(["timer", "person.fill"], id: \.self) { Image(systemName: $0).font(.system(size: 15)).foregroundStyle(Theme.muted).frame(width: 40, height: 40).background(Theme.field, in: Circle()) }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14).padding(.top, 8).frame(width: W - 14, height: 96).background(glass, in: UnevenRoundedRectangle(topLeadingRadius: 30, bottomLeadingRadius: 44, bottomTrailingRadius: 44, topTrailingRadius: 30)).padding(.bottom, 7)
    }
}

struct SpaceChips: View {
    let on: String
    var body: some View {
        HStack(spacing: 6) {
            ForEach([("None", Color.clear), ("UCI", Theme.blue), ("Institute", Theme.teal), ("Personal", Theme.gray)], id: \.0) { t, c in
                HStack(spacing: 6) { if t != "None" { Circle().fill(c).frame(width: 8, height: 8) }; Text(t).font(.system(size: 14, weight: .medium)).fixedSize() }
                    .foregroundStyle(t == on ? Theme.ink : Theme.muted).padding(.horizontal, 11).frame(height: 32)
                    .background(t == on ? c.opacity(0.2) : Theme.field, in: Capsule()).overlay(Capsule().stroke(t == on ? c : .clear, lineWidth: 1.2))
            }
        }
    }
}

struct Field: View {
    let text: String; var cursor = false
    var body: some View {
        HStack(spacing: 1) { Text(text).font(.system(size: 16)).foregroundStyle(Theme.ink); if cursor { Rectangle().fill(Theme.accent).frame(width: 2, height: 20) }; Spacer() }
            .padding(.horizontal, 13).frame(height: 42).background(Theme.field, in: RoundedRectangle(cornerRadius: 11))
    }
}
func small(_ s: String) -> some View { Text(s.uppercased()).font(.mono(10.5, .medium)).kerning(0.8).foregroundStyle(Theme.faint) }

struct SetCard: View {
    var body: some View {
        DayScreen(look: .a).overlay(Color.black.opacity(0.45)).overlay(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 13) {
                Capsule().fill(Theme.faint).frame(width: 40, height: 4).frame(maxWidth: .infinity)
                HStack {
                    VStack(alignment: .leading, spacing: 3) { Text("Focus hours").font(.system(size: 20, weight: .bold)); Text("Wed 8:00 AM–12:00 PM").font(.mono(12.5)).foregroundStyle(Theme.muted) }
                    Spacer()
                    Text("Done").font(.system(size: 15, weight: .semibold)).foregroundStyle(.white).padding(.horizontal, 16).frame(height: 36).background(Theme.btn, in: Capsule())
                }
                small("For"); SpaceChips(on: "UCI")
                small("Note to yourself"); Field(text: "Review reading")
                HStack { VStack(alignment: .leading, spacing: 2) { Text("Every weekday at 8–12").font(.system(size: 16)); Text("Off: every Wednesday only").font(.system(size: 13)).foregroundStyle(Theme.muted) }; Spacer(); Toggle1() }
                Rectangle().fill(Theme.line).frame(height: 1)
                HStack { Text("Change the hours in My week").font(.system(size: 15)); Spacer(); Image(systemName: "chevron.right").font(.system(size: 13)) }.foregroundStyle(Theme.muted)
                Spacer(minLength: 0)
            }
            .foregroundStyle(Theme.ink).padding(.horizontal, 20).padding(.top, 9)
            .frame(width: W - 14, height: 408).background(glass, in: UnevenRoundedRectangle(topLeadingRadius: 34, bottomLeadingRadius: 44, bottomTrailingRadius: 44, topTrailingRadius: 34)).padding(.bottom, 7)
        }
    }
}
struct Toggle1: View { var body: some View { Capsule().fill(Theme.accent).frame(width: 54, height: 30).overlay(alignment: .trailing) { Capsule().fill(.white).frame(width: 32, height: 25).padding(2.5) } } }

struct MyWeekDay: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Status()
            ZStack { Text("Wednesday").font(.system(size: 17, weight: .semibold)); HStack { Spacer(); Text("Done").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.accentInk).padding(.horizontal, 15).frame(height: 40).background(Theme.surface, in: Capsule()) } }.padding(.horizontal, 16).padding(.bottom, 18)
            VStack(alignment: .leading, spacing: 11) {
                small("Focus hours").padding(.leading, 14)
                stretch("8:00 AM", "12:00 PM", "UCI", Theme.blue, "Review reading", true)
                stretch("1:00 PM", "4:00 PM", "No space", nil, "Add a note", false)
                stretch("7:00 PM", "9:00 PM", "Institute", Theme.teal, "Memorize", true)
                row { Label("Add a stretch", systemImage: "plus").foregroundStyle(Theme.accentInk) }.background(Theme.card, in: RoundedRectangle(cornerRadius: 22))
                VStack(spacing: 0) {
                    row { Text("Copy to weekdays").foregroundStyle(Theme.accentInk) }
                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 16)
                    row { Text("Clear day").foregroundStyle(Theme.due) }
                }
                .background(Theme.card, in: RoundedRectangle(cornerRadius: 22)).padding(.top, 10)
            }
            .padding(.horizontal, 16)
        }
        .font(.system(size: 16)).foregroundStyle(Theme.ink)
    }
    func row(@ViewBuilder _ c: () -> some View) -> some View { HStack(spacing: 9) { c(); Spacer(minLength: 0) }.padding(.horizontal, 16).frame(height: 48) }
    func time(_ t: String) -> some View { Text(t).font(.system(size: 16)).padding(.horizontal, 11).frame(height: 34).background(Theme.field, in: Capsule()) }
    func stretch(_ a: String, _ b: String, _ space: String, _ c: Color?, _ note: String, _ set: Bool) -> some View {
        VStack(spacing: 0) {
            row { time(a); Text("–"); time(b) }
            Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 16)
            row {
                HStack(spacing: 7) {
                    if let c { Circle().fill(c).frame(width: 9, height: 9) }
                    Text(space).fixedSize(); Image(systemName: "chevron.up.chevron.down").font(.system(size: 11)).foregroundStyle(Theme.faint)
                }
                .foregroundStyle(c == nil ? Theme.muted : Theme.ink).frame(width: 112, alignment: .leading)
                Rectangle().fill(Theme.line).frame(width: 1, height: 24)
                Text(note).foregroundStyle(set ? Theme.ink : Theme.faint).padding(.leading, 5)
            }
        }
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 22))
    }
}

@main struct Mock {
    @MainActor static func main() {
        let args = CommandLine.arguments
        guard args.count > 2 else { print("usage: mock <folder for the picture> <JetBrainsMono.ttf>"); exit(1) }
        CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: args[2]) as CFURL, .process, nil)
        _ = NSApplication.shared
        let look = NSAppearance(named: .darkAqua)!
        NSApp.appearance = look
        look.performAsCurrentDrawingAppearance {
            let v = HStack(alignment: .top, spacing: 70) {
                group("How it looks on the calendar") {
                    Phone(key: "A", title: "Colored hours", sub: "The hours take the space's color, with the note in the first free spot. If blocks fill them, only the color is left.") { DayScreen(look: .a) }
                    Phone(key: "B", title: "Tag on the edge", sub: "The hours stay green. A small tag with the space's dot and your note sits on the top edge, always in view.") { DayScreen(look: .b) }
                    Phone(key: "C", title: "Ribbon down the side", sub: "The hours stay green. The note runs up a ribbon in the space's color. Blocks get a little narrower.") { DayScreen(look: .c) }
                }
                group("How you set it") {
                    Phone(key: "1", title: "A card from the calendar", sub: "Tap the note, or the word FOCUS, and this card comes up. It holds the same things as the desktop's card.") { SetCard() }
                    Phone(key: "2", title: "In My week", sub: "Each stretch of a day's hours gets a second line for its space and note, under the times you set today.") { MyWeekDay() }
                }
            }
            let r = ImageRenderer(content: v.padding(44).background(Color(hex: 0x080808)).environment(\.colorScheme, .dark))
            r.scale = 2
            guard let img = r.cgImage, let png = NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:]) else { print("couldn't draw"); exit(1) }
            try! png.write(to: URL(fileURLWithPath: args[1]).appendingPathComponent("iphone.png"))
            print("iphone.png \(img.width)×\(img.height)")
        }
    }
    static func group(_ t: String, @ViewBuilder _ c: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 24) { Text(t).font(.system(size: 27, weight: .bold)).foregroundStyle(Theme.ink); HStack(alignment: .top, spacing: 40) { c() } }
    }
}
