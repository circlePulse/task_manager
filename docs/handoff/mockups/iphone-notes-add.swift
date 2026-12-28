// Mock-up only: adding a table, a divider, a photo or a file in the iPhone's notes, three ways
// (A a + menu, B more buttons on a bar that scrolls, C a + panel in place of the keyboard), and
// changing a table once it's there, two ways (1 a table button on the bar, 2 buttons on the table's
// edges). Not part of any target. Made-up notes. Draws the pictures without a window; the glass and
// the keyboard are imitated. From the top of the repository:
//   sh docs/handoff/mockups/iphone-notes-add.sh
import AppKit
import SwiftUI

// Theme.swift names this (Planner/Parse.swift has the real one).
enum MarkKind: Hashable { case key, when, due, repeats, length, cls, space, quote }

let W: CGFloat = 393, H: CGFloat = 852, keysH: CGFloat = 300
let glass = Color(light: 0xF6F6F6, dark: 0x2A2A2A), pressed = Theme.accent.opacity(0.16)

// MARK: - The phone

struct Phone<Page: View, Bar: View, Bottom: View>: View {
    let caption: String, sub: String
    @ViewBuilder var page: Page
    @ViewBuilder var bar: Bar
    @ViewBuilder var bottom: Bottom
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 5) {
                Text(caption).font(.system(size: 21, weight: .bold)).foregroundStyle(Theme.ink)
                Text(sub).font(.system(size: 15)).foregroundStyle(Theme.muted).lineLimit(3).fixedSize(horizontal: false, vertical: true)
            }
            .frame(width: W, height: 84, alignment: .topLeading)
            ZStack(alignment: .top) {
                Theme.bg
                page.padding(.horizontal, 20).padding(.top, 116).frame(width: W, alignment: .topLeading)
                    .frame(height: H - keysH - 20, alignment: .top).clipped()
                TopBar()
                VStack(spacing: 0) { Spacer(minLength: 0); bar.padding(.horizontal, 12).padding(.bottom, 8); bottom.frame(width: W, height: keysH) }
            }
            .frame(width: W, height: H)
            .clipShape(RoundedRectangle(cornerRadius: 50, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 50, style: .continuous).strokeBorder(Theme.lineStrong, lineWidth: 1.5))
        }
    }
}

struct TopBar: View {
    var body: some View {
        VStack(spacing: 8) {
            HStack {
                Text("4:12").font(.system(size: 16, weight: .semibold)); Spacer()
                HStack(spacing: 5) { Image(systemName: "cellularbars"); Image(systemName: "wifi"); Image(systemName: "battery.75percent") }.font(.system(size: 14))
            }
            .padding(.horizontal, 34).padding(.top, 18)
            HStack(spacing: 8) {
                round("xmark"); Spacer()
                Text("Study for midterm").font(.system(size: 15, weight: .semibold)).lineLimit(1).fixedSize(); Spacer()
                HStack(spacing: 6) { Image(systemName: "play.fill"); Text("Start") }.font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 13).frame(height: 40).background(Theme.btn, in: Capsule())
                round("ellipsis")
            }
            .padding(.horizontal, 14)
        }
        .foregroundStyle(Theme.ink).padding(.bottom, 8).background(Theme.bg.opacity(0.94))
    }
    func round(_ s: String) -> some View { Image(systemName: s).font(.system(size: 16, weight: .medium)).frame(width: 40, height: 40).background(glass, in: Circle()).overlay(Circle().stroke(Theme.line)) }
}

struct Keyboard: View {
    var body: some View {
        VStack(spacing: 11) {
            row("qwertyuiop")
            row("asdfghjkl")
            HStack(spacing: 6) { key(Image(systemName: "shift"), 44, grey: true); Spacer(minLength: 4); row("zxcvbnm"); Spacer(minLength: 4); key(Image(systemName: "delete.left"), 44, grey: true) }
            HStack(spacing: 6) { key(Text("123").font(.system(size: 16)), 92, grey: true); key(Text("space").font(.system(size: 16)), nil); key(Image(systemName: "return"), 92, grey: true) }
            HStack { Image(systemName: "face.smiling"); Spacer(); Image(systemName: "mic") }.font(.system(size: 22)).foregroundStyle(Theme.muted).padding(.horizontal, 22).padding(.top, 2)
        }
        .foregroundStyle(Theme.ink).padding(.horizontal, 5).padding(.top, 12)
        .frame(width: W, height: keysH, alignment: .top).background(Color(light: 0xD9DBE0, dark: 0x1D1D1F))
    }
    func row(_ s: String) -> some View { HStack(spacing: 6) { ForEach(s.map(String.init), id: \.self) { key(Text($0).font(.system(size: 22)), 32.8) } } }
    func key(_ v: some View, _ w: CGFloat?, grey: Bool = false) -> some View {
        v.frame(width: w, height: 42).frame(maxWidth: w == nil ? .infinity : nil)
            .background(grey ? Color(light: 0xBFC3CA, dark: 0x3A3A3D) : Color(light: 0xFFFFFF, dark: 0x5B5B5F), in: RoundedRectangle(cornerRadius: 8))
    }
}

// MARK: - The notes

struct Line: View { var body: some View { Rectangle().fill(Theme.accent).frame(width: 2, height: 21) } }

struct Notes: View {
    enum Tail { case empty, grid, edges }
    var tail = Tail.empty
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("What to review").font(.system(size: 21, weight: .bold))
                Text("2 of 4").font(.mono(12)).foregroundStyle(Theme.faint)
            }
            .padding(.bottom, 8)
            check("Water and its kinds", true)
            if tail == .empty { check("Conditions of wudu, with evidence", true) }
            if tail != .grid { check("Past questions, weeks 1 to 6", false) }
            if tail == .empty { check("Ask about the leather socks ruling", false) }
            if tail == .empty {
                card("doc.text", "Midterm study guide.pdf", "2.4 MB").padding(.vertical, 8)
                Text("Compare the four schools on what breaks wudu:").padding(.bottom, 10)
                HStack(spacing: 0) { Line() }.overlay(alignment: .leading) { handle.offset(x: -19) }
            } else {
                Text("What breaks wudu, by school:").padding(.top, 6).padding(.bottom, 10)
                table
                if tail == .grid {
                    Rectangle().fill(Theme.lineStrong).frame(height: 1).padding(.vertical, 18)
                    Text("Exam is in the main hall. Bring the reader.")
                }
            }
        }
        .font(.system(size: 17)).foregroundStyle(Theme.ink).frame(maxWidth: .infinity, alignment: .leading)
    }
    var handle: some View { Image(systemName: "circle.grid.2x3.fill").font(.system(size: 12)).foregroundStyle(Theme.faint) }
    func check(_ s: String, _ on: Bool) -> some View {
        HStack(spacing: 10) { CheckBox(checked: on); Text(s).strikethrough(on).foregroundStyle(on ? Theme.faint : Theme.ink) }.padding(.vertical, 4)
    }
    func card(_ img: String, _ name: String, _ size: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: img).font(.system(size: 13)).foregroundStyle(Theme.muted).frame(width: 26, height: 26).background(Theme.surface, in: RoundedRectangle(cornerRadius: 5))
            Text(name).font(.system(size: 15)); Spacer(); Text(size).font(.mono(10.5, .medium)).foregroundStyle(Theme.faint)
        }
        .padding(.horizontal, 12).padding(.vertical, 9).overlay(RoundedRectangle(cornerRadius: 10).stroke(Theme.line))
    }

    let cells = [["School", "Touching", "Sleep"], ["Hanafi", "Doesn't", "If lying down"], ["Maliki", "With desire", "If deep"], ["Shafi'i", "Does", "Unless seated"]]
    var table: some View {
        VStack(spacing: 0) {
            ForEach(0..<4, id: \.self) { r in
                HStack(spacing: 0) {
                    ForEach(0..<3, id: \.self) { c in
                        HStack(spacing: 1) { Text(cells[r][c]).font(.system(size: 15, weight: r == 0 ? .semibold : .regular)); if r == 2 && c == 1 { Line().scaleEffect(y: 0.85) } }
                            .lineLimit(1).padding(.horizontal, 8).frame(width: (W - 40 - (tail == .edges ? 26 : 0)) / 3, height: 36, alignment: .leading)
                            .background(r == 0 ? Theme.rail : r == 2 && c == 1 ? Theme.accent.opacity(0.10) : .clear)
                            .overlay(Rectangle().stroke(Theme.lineStrong, lineWidth: 0.7))
                    }
                }
            }
        }
        .overlay(alignment: .trailing) { if tail == .edges { edge("plus", 22, 144).offset(x: 26) } }
        .overlay(alignment: .bottom) { if tail == .edges { edge("plus", W - 66, 22).offset(y: 26) } }
        // The row's and the column's own handles, at the cursor's cell.
        .overlay(alignment: .topLeading) { if tail == .edges { grip(vertical: true).offset(x: -8, y: 72 + 7) } }
        .overlay(alignment: .top) { if tail == .edges { grip(vertical: false).offset(y: -8) } }
        .overlay(alignment: .topLeading) { if tail == .edges { rowMenu.offset(x: 14, y: 112) } }
    }
    func edge(_ s: String, _ w: CGFloat, _ h: CGFloat) -> some View {
        Image(systemName: s).font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.muted).frame(width: w, height: h).background(Theme.surface, in: RoundedRectangle(cornerRadius: 7))
    }
    func grip(vertical v: Bool) -> some View {
        Image(systemName: "ellipsis").font(.system(size: 11, weight: .bold)).rotationEffect(.degrees(v ? 90 : 0)).foregroundStyle(v ? Theme.onAccent : Theme.muted)
            .frame(width: v ? 16 : 30, height: v ? 24 : 16).background(v ? Theme.accent : Theme.raised, in: Capsule()).overlay(Capsule().stroke(Theme.line))
    }
    var rowMenu: some View {
        VStack(spacing: 0) { MenuRow("arrow.up", "Insert row above"); MenuRow("arrow.down", "Insert row below"); MenuRow("trash", "Delete row", danger: true) }
            .modifier(Floating(width: 224))
    }
}

// MARK: - Menus and bars

struct MenuRow: View {
    let img: String, name: String, hint: String?, danger: Bool
    init(_ img: String, _ name: String, hint: String? = nil, danger: Bool = false) { self.img = img; self.name = name; self.hint = hint; self.danger = danger }
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: img).frame(width: 24); Text(name); Spacer()
            if let hint { Text(hint).font(.mono(12)).foregroundStyle(Theme.faint) }
        }
        .font(.system(size: 16)).foregroundStyle(danger ? Theme.due : Theme.ink).padding(.horizontal, 14).frame(height: 42)
    }
}
struct Floating: ViewModifier {
    let width: CGFloat
    func body(content: Content) -> some View {
        content.padding(4).frame(width: width).background(glass, in: RoundedRectangle(cornerRadius: 22)).overlay(RoundedRectangle(cornerRadius: 22).stroke(Theme.lineStrong))
            .shadow(color: .black.opacity(0.22), radius: 14, y: 6)
    }
}

struct Bar: View {
    enum Kind { case plus, scroll, panel, table }
    let kind: Kind
    var open = true
    var body: some View {
        HStack(spacing: 1) {
            aa
            if kind == .scroll {
                HStack(spacing: 1) { basics; icon("tablecells", glow: true); icon("minus", glow: true); icon("paperclip") }
                    .frame(width: 270, alignment: .leading).clipped()
                    .mask(LinearGradient(stops: [.init(color: .black, location: 0.88), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing))
            } else {
                basics
                if kind == .table { icon("tablecells", on: true) }
                icon("plus", on: open)
            }
            Spacer(minLength: 0)
            Image(systemName: kind == .panel ? "keyboard" : "keyboard.chevron.compact.down").font(.system(size: 17)).foregroundStyle(Theme.muted).frame(width: 40, height: 40)
        }
        .foregroundStyle(Theme.ink).padding(4).background(glass, in: Capsule()).overlay(Capsule().stroke(Theme.line))
    }
    var aa: some View { Text("Aa").font(.system(size: 18, weight: .semibold)).frame(width: 44, height: 40) }
    @ViewBuilder var basics: some View {
        icon("checklist"); icon("list.bullet"); icon("list.number")
        // In a table there are no quotes: its button takes that place.
        if kind != .table { icon("text.quote") }
        Text("[[ ]]").font(.system(size: 14, weight: .semibold, design: .monospaced)).frame(width: 46, height: 40)
    }
    func icon(_ s: String, on: Bool = false, glow: Bool = false) -> some View {
        Image(systemName: s).font(.system(size: 17, weight: .medium)).frame(width: 40, height: 40).foregroundStyle(on ? Theme.accentInk : Theme.ink).background(on ? pressed : .clear, in: Capsule())
    }
}

struct AddMenu: View {
    var body: some View {
        VStack(spacing: 0) {
            MenuRow("tablecells", "Table", hint: "3 × 3"); MenuRow("minus", "Divider")
            Divider().padding(.horizontal, 10)
            MenuRow("photo", "Photo or video"); MenuRow("paperclip", "File")
        }
        .modifier(Floating(width: 230))
    }
}
struct TableMenu: View {
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) { tile("arrow.up", "Row above"); tile("arrow.down", "Row below") }.padding(.horizontal, 4).padding(.top, 4)
            HStack(spacing: 6) { tile("arrow.left", "Column left"); tile("arrow.right", "Column right") }.padding(4).padding(.top, 2)
            Divider().padding(.horizontal, 10).padding(.top, 2)
            HStack(spacing: 0) { Image(systemName: "trash").font(.system(size: 15)).foregroundStyle(Theme.due).frame(width: 30).padding(.leading, 8); small("Row"); small("Column"); small("Table") }
        }
        .modifier(Floating(width: 290))
    }
    func tile(_ i: String, _ s: String) -> some View {
        HStack(spacing: 7) { Image(systemName: i).font(.system(size: 13, weight: .semibold)); Text(s) }.font(.system(size: 15)).frame(maxWidth: .infinity).frame(height: 42).background(Theme.field, in: RoundedRectangle(cornerRadius: 14)).foregroundStyle(Theme.ink)
    }
    func small(_ s: String) -> some View { Text(s).font(.system(size: 15)).foregroundStyle(Theme.due).frame(maxWidth: .infinity).frame(height: 42) }
}

/// C: tiles in place of the keyboard, and the table's size picked by dragging over squares.
struct Panel: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 10) { tile("minus", "Divider"); tile("photo", "Photo"); tile("paperclip", "File") }
            HStack(alignment: .top, spacing: 16) {
                VStack(spacing: 5) {
                    ForEach(0..<5, id: \.self) { r in HStack(spacing: 5) { ForEach(0..<6, id: \.self) { c in
                        RoundedRectangle(cornerRadius: 5).fill(r < 4 && c < 3 ? Theme.accent.opacity(0.35) : Theme.field).overlay(RoundedRectangle(cornerRadius: 5).stroke(r < 4 && c < 3 ? Theme.accent : Theme.line)).frame(width: 30, height: 26)
                    } } }
                }
                VStack(alignment: .leading, spacing: 5) {
                    Text("Table").font(.system(size: 17, weight: .semibold))
                    Text("3 × 4").font(.mono(15, .medium)).foregroundStyle(Theme.accentInk)
                    Text("Drag over the squares, then let go").font(.system(size: 13)).foregroundStyle(Theme.muted)
                }
                .padding(.top, 4)
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading).background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
        }
        .foregroundStyle(Theme.ink).padding(14).frame(width: W, height: keysH, alignment: .top).background(Color(light: 0xE9EAED, dark: 0x1D1D1F))
    }
    func tile(_ i: String, _ s: String) -> some View {
        VStack(spacing: 6) { Image(systemName: i).font(.system(size: 19, weight: .medium)).frame(height: 22); Text(s).font(.system(size: 13)) }.frame(maxWidth: .infinity).frame(height: 66).background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
    }
}

// MARK: - The pictures

@main struct Mock {
    @MainActor static func main() {
        let args = CommandLine.arguments
        guard args.count > 2 else { print("usage: mock <folder for the pictures> <JetBrainsMono.ttf>"); exit(1) }
        CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: args[2]) as CFURL, .process, nil)
        _ = NSApplication.shared
        let out = URL(fileURLWithPath: args[1])
        for dark in [true, false] {
            let look = dark ? "dark" : "light"
            save("iphone-notes-add-\(look)", out, dark: dark, HStack(alignment: .top, spacing: 44) {
                Phone(caption: "A · A + menu", sub: "One new button, after [[ ]]. It opens a small menu like the one under Aa. A table starts at 3 × 3.") { Notes() } bar: {
                    VStack(alignment: .trailing, spacing: 8) { AddMenu(); Bar(kind: .plus) }
                } bottom: { Keyboard() }
                Phone(caption: "B · More buttons on the bar", sub: "Table, divider and attach get their own buttons. The bar no longer fits, so you swipe it sideways to reach them.") { Notes() } bar: { Bar(kind: .scroll) } bottom: { Keyboard() }
                Phone(caption: "C · A + panel", sub: "+ swaps the keyboard for big buttons, and you pick the table's size before adding it.") { Notes() } bar: { Bar(kind: .panel) } bottom: { Panel() }
            })
            save("iphone-notes-table-\(look)", out, dark: dark, HStack(alignment: .top, spacing: 44) {
                Phone(caption: "1 · A table button on the bar", sub: "It shows only while the cursor is in a table, and acts on the row or column you're in.") { Notes(tail: .grid) } bar: {
                    VStack(alignment: .trailing, spacing: 8) { TableMenu(); Bar(kind: .table, open: false) }
                } bottom: { Keyboard() }
                Phone(caption: "2 · Buttons on the table itself", sub: "+ along the edges adds a row or column at the end. The handles by the cursor's row and column open a menu.") { Notes(tail: .edges) } bar: { Bar(kind: .plus, open: false) } bottom: { Keyboard() }
            })
        }
    }

    @MainActor static func save(_ name: String, _ out: URL, dark: Bool, _ v: some View) {
        let look = NSAppearance(named: dark ? .darkAqua : .aqua)!
        NSApp.appearance = look
        look.performAsCurrentDrawingAppearance {
            let r = ImageRenderer(content: v.padding(44).background(dark ? Color(hex: 0x080808) : Color(hex: 0xEDEEF0)).environment(\.colorScheme, dark ? .dark : .light))
            r.scale = 2
            guard let img = r.cgImage, let png = NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:]) else { print("couldn't draw \(name)"); return }
            try! png.write(to: out.appendingPathComponent(name + ".png"))
            print("\(name).png \(img.width)×\(img.height)")
        }
    }
}
