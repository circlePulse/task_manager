// The notes on the task page: the laptop's own editor (src/embed/notes.tsx, built into
// NotesEditor/notes-embed.html by `npm run build:ios-notes`) in a web view, so headings, bold and
// italic, links, links to tasks, link and file cards, tables and numbered lists all show, and stay
// exactly as the laptop wrote them. Spellcheck and text selection are iOS's own. The bar above the
// keyboard is drawn here (NotesBar) and sends its commands to the editor.
import ObjectiveC
import SwiftUI
import WebKit

/// What the bar shows as on, from where the cursor is.
struct NotesState: Equatable {
    var block = "text"
    var bold = false, italic = false, strike = false, link = false
    var checklist = false, bullets = false, numbered = false, quote = false
    var selection = false
}

/// The phone's side of the editor: what it says (focus, height, the cursor's formatting) and the
/// commands the bar sends it.
@MainActor @Observable final class NotesBridge {
    var focused = false
    var height: CGFloat = 150
    var state = NotesState()
    /// The Link a task sheet, with what was typed after "[[" (empty from the bar's button).
    var linking: String?
    /// The Add a link prompt is open (from Aa).
    var askingLink = false
    /// A card's Edit link or Rename, from its block menu (where it is, and what it says now).
    var editingCard: CardEdit?
    /// The Files or Photos picker is open (NoteFiles.swift).
    var pickingFile = false
    var pickingMedia = false
    /// The + panel is in the keyboard's place (NotesPanel.swift).
    var panel = false
    @ObservationIgnored var keyboardHeight: CGFloat = 0
    @ObservationIgnored weak var web: WKWebView?
    /// The notes the page has now (sent to it, or received from it), so only other devices' edits are sent in.
    @ObservationIgnored var shown: JSON?

    func run(_ cmd: String, _ arg: String? = nil, _ title: String? = nil) {
        call("planner.run(\(jsString(cmd)), \(arg.map(jsString) ?? "undefined"), \(title.map(jsString) ?? "undefined"))")
    }
    /// The Edit link / Rename answer: change that card.
    func setCard(_ pos: Int, href: String? = nil, title: String? = nil, name: String? = nil) {
        var o: [String: JSON] = [:]
        if let href { o["href"] = .string(href) }
        if let title { o["title"] = .string(title) }
        if let name { o["name"] = .string(name) }
        call("planner.setCard(\(pos), \(jsonText(.object(o))))")
    }
    /// Cards for attached files, where the cursor is. False: the page has closed.
    func insertFiles(_ cards: [FileCard]) -> Bool {
        guard web != nil else { return false }
        call("planner.insertFiles(\(jsonText(.array(cards.map(\.json)))))")
        return true
    }
    func insertRef(_ t: PTask) { call("planner.insertRef(\(jsString(t.id)), \(jsString(t.title)))") }
    func blur() { call("planner.blur()"); hideKeyboard() }
    func focus() { call("planner.focus()") }
    func setDoc(_ d: JSON?) { shown = d; call("planner.setDoc(\(d.map(jsonText) ?? "null"))") }
    func setTheme(_ dark: Bool) { call("planner.setTheme('\(dark ? "dark" : "light")')") }
    func setTasks(_ json: String) { call("planner.setTasks(\(json))") }
    private func call(_ s: String) { web?.evaluateJavaScript("window.planner && \(s); 0", completionHandler: nil) }
}

func jsString(_ s: String) -> String { jsonText(.string(s)) }
func jsonText(_ j: JSON) -> String {
    (try? JSONEncoder().encode(j)).flatMap { String(data: $0, encoding: .utf8) } ?? "null"
}
private func jsonValue(_ any: Any?) -> JSON? {
    guard let any, JSONSerialization.isValidJSONObject([any]),
          let data = try? JSONSerialization.data(withJSONObject: [any]),
          let arr = try? JSONDecoder().decode([JSON].self, from: data) else { return nil }
    return arr.first
}

/// The notes as the editor takes them: the laptop's document, or notes kept only as text.
func notesDoc(_ t: PTask) -> JSON? { t.doc ?? (t.notes.isEmpty ? nil : textToDoc(t.notes)) }

/// Tasks the notes can link to, for the editor's task links (their titles, and done or not).
/// Kept until one of those changes: writing notes changes the task, but not what links show.
@MainActor final class TaskLinks {
    private struct Link: Equatable { let id: String, title: String, done: Bool }
    private var links: [Link] = []
    private var text = "[]"
    /// How many times it was put together (GapChecks.swift).
    private(set) var made = 0
    func json(_ tasks: [PTask]) -> String {
        let now = tasks.map { Link(id: $0.id, title: $0.title, done: $0.done) }
        if now == links { return text }
        links = now
        made += 1
        text = jsonText(.array(now.map { .object(["id": .string($0.id), "title": .string($0.title), "status": .string($0.done ? "done" : "open")]) }))
        return text
    }
}

struct NotesEditor: View {
    let id: String
    let bridge: NotesBridge

    var body: some View {
        // Its own view, so notes that only grew taller don't work out what's in them again.
        NotesPage(id: id, bridge: bridge)
            .frame(height: max(150, bridge.height))
            // The text lines up with the page; the room on the left is for the block handle.
            .padding(.horizontal, -20)
            .onDisappear { bridge.blur() }
    }
}

private struct NotesPage: View {
    @Environment(Store.self) private var store
    @Environment(\.colorScheme) private var scheme
    @State private var links = TaskLinks()
    let id: String
    let bridge: NotesBridge
    var body: some View {
        NotesWebView(id: id, doc: store.task(id).flatMap(notesDoc), dark: scheme == .dark, tasks: links.json(store.tasks), bridge: bridge)
    }
}

private struct NotesWebView: UIViewRepresentable {
    @Environment(Store.self) private var store
    let id: String
    let doc: JSON?
    let dark: Bool
    let tasks: String
    let bridge: NotesBridge

    func makeCoordinator() -> Coordinator { Coordinator(id: id, bridge: bridge) }

    func makeUIView(context: Context) -> WKWebView {
        let c = context.coordinator
        c.store = store
        let config = WKWebViewConfiguration()
        let ucc = WKUserContentController()
        ucc.add(WeakHandler(c), name: "planner")
        // The first notes go in before the page starts, so they show at once.
        let initial = "window.plannerInitial = {doc: \(doc.map(jsonText) ?? "null"), tasks: \(tasks), theme: '\(dark ? "dark" : "light")'};"
            + "window.addEventListener('error', function (e) { window.webkit.messageHandlers.planner.postMessage({type: 'error', message: String(e.message)}); });"
        ucc.addUserScript(WKUserScript(source: initial, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = ucc
        config.dataDetectorTypes = []
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 150), configuration: config)
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        // The page around scrolls; this view is as tall as the notes.
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.delegate = c
        web.navigationDelegate = c
        #if DEBUG
        web.isInspectable = true
        #endif
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "shotNotesFocus") { allowScriptFocus(web) }
        #endif
        if let url = Bundle.main.url(forResource: "notes-embed", withExtension: "html") {
            web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        c.web = web
        bridge.web = web
        bridge.shown = doc
        c.dark = dark
        c.tasks = tasks
        hideAccessoryBar(web)
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        let c = context.coordinator
        c.store = store
        // Another device changed the notes: show them, unless you're typing here.
        if doc != bridge.shown && !bridge.focused { bridge.setDoc(doc) }
        if dark != c.dark { c.dark = dark; bridge.setTheme(dark) }
        if tasks != c.tasks { c.tasks = tasks; bridge.setTasks(tasks) }
    }

    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "planner")
    }

    @MainActor final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, UIScrollViewDelegate {
        let id: String
        let bridge: NotesBridge
        weak var web: WKWebView?
        var store: Store?
        var dark = false
        var tasks = ""
        private var keyboardTop: CGFloat?
        private var lastCaret: (CGFloat, CGFloat)?

        init(id: String, bridge: NotesBridge) {
            self.id = id
            self.bridge = bridge
            super.init()
            let nc = NotificationCenter.default
            nc.addObserver(self, selector: #selector(keyboard(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
            nc.addObserver(self, selector: #selector(keyboardShown), name: UIResponder.keyboardDidShowNotification, object: nil)
        }

        @objc private func keyboard(_ n: Notification) {
            guard let f = n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
            keyboardTop = f.minY >= (web?.window?.screen.bounds.height ?? .infinity) ? nil : f.minY
            if keyboardTop != nil && bridge.focused && !bridge.panel { bridge.keyboardHeight = f.height }
        }
        @objc private func keyboardShown() { if let (t, b) = lastCaret, bridge.focused { reveal(t, b) } }

        func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let m = message.body as? [String: Any], let type = m["type"] as? String else { return }
            switch type {
            case "change":
                guard let doc = jsonValue(m["doc"]) else { return }
                bridge.shown = doc
                store?.update(id) { $0.doc = doc; $0.notes = docToText(doc) }
                #if DEBUG
                if UserDefaults.standard.bool(forKey: "checkNotes") { print("notes check: saved →", store?.task(id)?.notes.split(separator: "\n").prefix(3).joined(separator: " | ") ?? "") }
                #endif
            case "height":
                if let h = m["h"] as? Double { bridge.height = CGFloat(h) }
            case "state":
                var s = NotesState()
                s.block = m["block"] as? String ?? "text"
                func on(_ k: String) -> Bool { m[k] as? Bool ?? false }
                s.bold = on("bold"); s.italic = on("italic"); s.strike = on("strike"); s.link = on("link")
                s.checklist = on("checklist"); s.bullets = on("bullets"); s.numbered = on("numbered"); s.quote = on("quote")
                s.selection = on("selection")
                if s != bridge.state { bridge.state = s }
            case "focus":
                bridge.focused = m["on"] as? Bool ?? false
                if !bridge.focused { bridge.closePanel() }
            case "caret":
                // A tap in the notes: back to writing.
                if m["moved"] as? Bool == true { bridge.closePanel() }
                if let t = m["top"] as? Double, let b = m["bottom"] as? Double { lastCaret = (t, b); reveal(t, b, retry: true) }
            case "tap":
                // So is one where the cursor already was.
                bridge.closePanel()
            case "ref":
                bridge.linking = m["query"] as? String ?? ""
            case "holding":
                // A finger is dragging a block: the page mustn't scroll under it.
                scroller?.panGestureRecognizer.isEnabled = !(m["on"] as? Bool ?? false)
            case "openTask":
                if let id = m["id"] as? String { bridge.blur(); store?.openTask = id }
            case "openUrl":
                if let s = m["href"] as? String, let url = URL(string: s), url.scheme != "file" { UIApplication.shared.open(url) }
            case "editCard":
                guard let pos = m["pos"] as? Int else { return }
                bridge.editingCard = CardEdit(pos: pos, isLink: m["kind"] as? String == "link",
                                              href: m["href"] as? String ?? "", title: m["title"] as? String ?? "", name: m["name"] as? String ?? "")
            case "openFile":
                guard let id = m["id"] as? String, let store, let web else { return }
                bridge.blur()
                Task { await NoteFiles.shared.open(id, store, over: web) }
            case "error":
                print("notes editor:", m["message"] ?? "")
            #if DEBUG
            case "log": print("notes check:", m["message"] ?? "")
            #endif
            default: break
            }
        }

        /// The task page's scrolling view, around this one.
        private var scroller: UIScrollView? {
            var v = web?.superview
            while let x = v { if let s = x as? UIScrollView { return s }; v = x.superview }
            return nil
        }

        /// Scroll the page so this part of the notes (the cursor, an open menu) is above the keyboard and the bar.
        private func reveal(_ top: CGFloat, _ bottom: CGFloat, retry: Bool = false) {
            guard let web, let scroll = scroller, let win = web.window else { return }
            let r = web.convert(CGRect(x: 0, y: top, width: 1, height: max(1, bottom - top)), to: win)
            let frame = scroll.convert(scroll.bounds, to: win)
            let visTop = frame.minY + scroll.adjustedContentInset.top + 8
            let visBottom = min(frame.maxY - scroll.adjustedContentInset.bottom, (keyboardTop ?? win.bounds.maxY) - 64) - 12
            var dy: CGFloat = 0
            if r.maxY > visBottom { dy = r.maxY - visBottom } else if r.minY < visTop { dy = r.minY - visTop }
            guard abs(dy) > 1 else { return }
            let maxY = max(-scroll.adjustedContentInset.top, scroll.contentSize.height - scroll.bounds.height + scroll.adjustedContentInset.bottom)
            let want = scroll.contentOffset.y + dy
            let y = min(max(want, -scroll.adjustedContentInset.top), maxY)
            scroll.setContentOffset(CGPoint(x: scroll.contentOffset.x, y: y), animated: true)
            // The page hasn't grown to the notes' new height yet (an open menu): try again once it has.
            if retry && want > maxY + 1 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.reveal(top, bottom) } }
        }

        // The web view never scrolls itself (iOS tries to, to show the cursor): the page does.
        func scrollViewDidScroll(_ s: UIScrollView) { if s.contentOffset != .zero { s.contentOffset = .zero } }

        func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
            if let url = action.request.url, url.isFileURL || url.scheme == "about" { decisionHandler(.allow); return }
            if let url = action.request.url { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }

        func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
            hideAccessoryBar(web)
            #if DEBUG
            if UserDefaults.standard.bool(forKey: "shotNotesFocus") {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [bridge] in bridge.focus() }
                let d = UserDefaults.standard
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [bridge, weak web] in
                    if let q = d.string(forKey: "shotNotesLink") { bridge.linking = q }
                    if d.bool(forKey: "checkNotes") { web?.evaluateJavaScript(notesCheckScript) }
                    if d.bool(forKey: "shotNotesMenu") {
                        web?.evaluateJavaScript("(() => { const h = document.querySelector('.block-handle'); for (const t of ['pointerdown', 'pointerup']) h.dispatchEvent(new PointerEvent(t, {bubbles: true, pointerId: 1, clientX: 5, clientY: h.getBoundingClientRect().top + 5})); })(); 0")
                    }
                }
            }
            #endif
        }
    }
}

/// The script handler, held weakly (the web view's controller would otherwise keep the page alive).
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ t: WKScriptMessageHandler) { target = t }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { target?.userContentController(c, didReceive: m) }
}

/// iOS puts its own "‹ › Done" bar over a web view's keyboard; the notes have their own bar, so it's
/// removed (the view that takes the typing gets a subclass with no accessory view).
@MainActor private func hideAccessoryBar(_ web: WKWebView) {
    guard let content = web.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
    let base: AnyClass = type(of: content)
    let name = "\(NSStringFromClass(base))_PlannerNoBar"
    if NSStringFromClass(base) == name { return }
    var cls: AnyClass? = NSClassFromString(name)
    if cls == nil, let made = objc_allocateClassPair(base, name, 0) {
        let none: @convention(block) (AnyObject) -> UIView? = { _ in nil }
        class_addMethod(made, #selector(getter: UIResponder.inputAccessoryView), imp_implementationWithBlock(none), "@@:")
        addPanelSupport(to: made, base: base)
        objc_registerClassPair(made)
        cls = made
    }
    if let cls { object_setClass(content, cls) }
}

#if DEBUG
/// -checkNotes YES: drag the last block to the top with the handle, then make the first line bold
/// and a checklist; each step logs the outline, and each save logs the task's notes.
private let notesCheckScript = """
(async () => {
  const log = (m) => webkit.messageHandlers.planner.postMessage({type: 'log', message: m});
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const outline = () => planner.getJSON().content.map((b) => b.type + (b.attrs && b.attrs.level ? b.attrs.level : '')).join(' ');
  log('start: ' + outline());
  const h = document.querySelector('.block-handle');
  const top = document.querySelector('.ProseMirror h2').getBoundingClientRect().top + 3;
  const y0 = h.getBoundingClientRect().top + 5;
  h.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerId: 1, clientX: 5, clientY: y0}));
  for (let i = 1; i <= 6; i++) { h.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, pointerId: 1, clientX: 5, clientY: y0 + (top - y0) * i / 6})); await wait(30); }
  log('drop line shown: ' + !!document.querySelector('.block-drop-line'));
  h.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 1, clientX: 5, clientY: top}));
  await wait(100);
  log('after drag: ' + outline());
  planner.run('bold'); planner.run('checklist');
  await wait(100);
  log('after checklist: ' + outline());
  await wait(600);
})(); 0
"""

/// Screenshots only: let the page put the cursor in the notes without a tap (iOS only shows the
/// keyboard for a focus the user started).
@MainActor private func allowScriptFocus(_ web: WKWebView) {
    guard let content = web.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
    var n: UInt32 = 0
    guard let list = class_copyMethodList(type(of: content), &n) else { return }
    for i in 0..<Int(n) {
        let sel = method_getName(list[i])
        let name = NSStringFromSelector(sel)
        guard name.hasPrefix("_elementDidFocus:") else { continue }
        print("notes focus hook:", name, method_getTypeEncoding(list[i]).map { String(cString: $0) } ?? "")
        let m = list[i]
        let original = method_getImplementation(m)
        // (self, _cmd, const FocusedElementInformation*, BOOL userIsInteracting, BOOL blurPreviousNode, OptionSet<ActivityState> (16 bits), id userObject)
        guard name == "_elementDidFocus:userIsInteracting:blurPreviousNode:activityStateChanges:userObject:" else { continue }
        typealias F = @convention(c) (AnyObject, Selector, UnsafeRawPointer, Bool, Bool, UInt16, AnyObject?) -> Void
        let f = unsafeBitCast(original, to: F.self)
        let block: @convention(block) (AnyObject, UnsafeRawPointer, Bool, Bool, UInt16, AnyObject?) -> Void = { me, info, _, blur, state, obj in f(me, sel, info, true, blur, state, obj) }
        method_setImplementation(m, imp_implementationWithBlock(block))
    }
    free(list)
}
#endif

// MARK: - The bar above the keyboard

/// A floating glass bar with room around it: Aa (the kind of line, and bold, italic, strikethrough,
/// link), checklist, bullets, numbers, quote, link a task, + (NotesPanel.swift), and hide the
/// keyboard. Icons are ink; only what's on is green.
struct NotesBar: View {
    let bridge: NotesBridge
    @State private var aa = false

    var body: some View {
        let s = bridge.state
        VStack(alignment: .leading, spacing: 8) {
        if aa { menu(s).transition(.opacity) }
        HStack(spacing: 1) {
            Button { bridge.closePanel(); aa.toggle() } label: {
                Text("Aa").font(.system(size: 18, weight: .semibold)).frame(width: 46, height: 40)
                    .foregroundStyle(aa ? Theme.accentInk : Theme.ink)
                    .background(aa ? Theme.accent.opacity(0.16) : .clear, in: Capsule())
            }
            .accessibilityLabel("Text style")
            icon("checklist", s.checklist, "Checklist") { bridge.run("checklist") }
            icon("list.bullet", s.bullets, "Bulleted list") { bridge.run("bullets") }
            icon("list.number", s.numbered, "Numbered list") { bridge.run("numbered") }
            icon("text.quote", s.quote, "Quote") { bridge.run("quote") }
            Button { aa = false; bridge.closePanel(); bridge.linking = "" } label: {
                Text("[[ ]]").font(.system(size: 14, weight: .semibold, design: .monospaced)).frame(width: 46, height: 40)
            }
            .accessibilityLabel("Link a task")
            Button { aa = false; if bridge.panel { bridge.closePanel() } else { bridge.openPanel() } } label: {
                Image(systemName: "plus").font(.system(size: 17, weight: .medium)).frame(minWidth: 34, maxWidth: 40, minHeight: 40)
                    .foregroundStyle(bridge.panel ? Theme.accentInk : Theme.ink)
                    .background(bridge.panel ? Theme.accent.opacity(0.16) : .clear, in: Capsule())
            }
            .accessibilityLabel("Add to the notes").accessibilityAddTraits(bridge.panel ? .isSelected : [])
            Spacer(minLength: 0)
            // With the panel up, back to the keyboard; else the keyboard goes.
            Button { aa = false; if bridge.panel { bridge.closePanel() } else { bridge.blur() } } label: {
                Image(systemName: bridge.panel ? "keyboard" : "keyboard.chevron.compact.down").font(.system(size: 17)).frame(width: 40, height: 40).foregroundStyle(Theme.muted)
            }
            .accessibilityLabel(bridge.panel ? "Show keyboard" : "Hide keyboard")
        }
        .buttonStyle(.plain)
        .foregroundStyle(Theme.ink)
        .padding(4)
        .background(.ultraThinMaterial, in: Capsule()).overlay(Capsule().stroke(Theme.line))
        }
        .padding(.horizontal, 12).padding(.bottom, 8)
        .onChange(of: bridge.focused) { _, f in if !f { aa = false } }
        #if DEBUG
        .onAppear { if UserDefaults.standard.bool(forKey: "shotNotesAa") { aa = true } }
        #endif
    }

    private func icon(_ name: String, _ on: Bool, _ label: String, _ run: @escaping () -> Void) -> some View {
        Button { aa = false; run() } label: {
            Image(systemName: name).font(.system(size: 17, weight: .medium)).frame(minWidth: 34, maxWidth: 40, minHeight: 40)
                .foregroundStyle(on ? Theme.accentInk : Theme.ink)
                .background(on ? Theme.accent.opacity(0.16) : .clear, in: Capsule())
        }
        .accessibilityLabel(label).accessibilityAddTraits(on ? .isSelected : [])
    }

    /// Aa: the kind of line (the current one ticked), then bold, italic, strikethrough and link.
    private func menu(_ s: NotesState) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach([("Title", "title", "textformat.size.larger"), ("Heading", "heading", "textformat.size"), ("Text", "text", "text.alignleft")], id: \.1) { name, cmd, img in
                Button { bridge.run(cmd); aa = false } label: {
                    HStack {
                        Image(systemName: img).frame(width: 22)
                        Text(name)
                        Spacer()
                        if s.block == cmd { Image(systemName: "checkmark").foregroundStyle(Theme.accentInk) }
                    }
                    .font(.system(size: 16)).padding(.horizontal, 14).padding(.vertical, 11).contentShape(Rectangle())
                }
            }
            Divider().padding(.horizontal, 10)
            HStack(spacing: 0) {
                mark("bold", s.bold, "Bold") { bridge.run("bold") }
                mark("italic", s.italic, "Italic") { bridge.run("italic") }
                mark("strikethrough", s.strike, "Strikethrough") { bridge.run("strike") }
                mark(s.link ? "link.badge.minus" : "link", s.link, s.link ? "Remove link" : "Link") {
                    if s.link { bridge.run("unlink") } else { bridge.askingLink = true; aa = false }
                }
            }
            .padding(.vertical, 2)
        }
        .buttonStyle(.plain)
        .foregroundStyle(Theme.ink)
        .padding(4)
        .frame(width: 250)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Theme.line))
    }

    private func mark(_ img: String, _ on: Bool, _ label: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Image(systemName: img).font(.system(size: 17, weight: .medium)).frame(maxWidth: .infinity).frame(height: 40)
                .foregroundStyle(on ? Theme.accentInk : Theme.ink)
                .background(on ? Theme.accent.opacity(0.16) : .clear, in: Capsule())
                .contentShape(Rectangle())
        }
        .accessibilityLabel(label)
    }
}

/// The Add a link prompt, kept on the page (the bar goes while the prompt has the keyboard).
/// A card being edited from its block menu.
struct CardEdit: Equatable { var pos: Int; var isLink: Bool; var href: String; var title: String; var name: String }

/// Add a link (with an optional title), Edit link and Rename, kept on the page (the bar goes
/// while a prompt has the keyboard).
struct NotesLinkPrompt: ViewModifier {
    @Bindable var bridge: NotesBridge
    @State private var href = ""
    @State private var title = ""
    @State private var name = ""
    @State private var pos = 0
    func body(content: Content) -> some View {
        content
            .alert("Add a link", isPresented: $bridge.askingLink) {
                TextField("https://…", text: $href).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                if !bridge.state.selection { TextField("Title (optional)", text: $title) }
                Button("Cancel", role: .cancel) { href = ""; title = "" }
                Button("Add") {
                    let h = href.trimmingCharacters(in: .whitespaces), t = title.trimmingCharacters(in: .whitespaces)
                    href = ""; title = ""
                    if !h.isEmpty { bridge.run("link", h, t.isEmpty ? nil : t) }
                }
            } message: {
                Text(bridge.state.selection ? "The chosen words become the link." : "It's added as a link card. Left blank, the title comes from the link.")
            }
            .alert("Edit link", isPresented: Binding(get: { bridge.editingCard?.isLink == true }, set: { if !$0 { bridge.editingCard = nil } })) {
                TextField("https://…", text: $href).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                TextField("Title (optional)", text: $title)
                Button("Cancel", role: .cancel) {}
                Button("Save") {
                    let h = href.trimmingCharacters(in: .whitespaces)
                    if !h.isEmpty { bridge.setCard(pos, href: h, title: title.trimmingCharacters(in: .whitespaces)) }
                }
            }
            .alert("Rename file", isPresented: Binding(get: { bridge.editingCard.map { !$0.isLink } ?? false }, set: { if !$0 { bridge.editingCard = nil } })) {
                TextField("Name", text: $name)
                Button("Cancel", role: .cancel) {}
                Button("Rename") {
                    let n = name.trimmingCharacters(in: .whitespaces)
                    if !n.isEmpty { bridge.setCard(pos, name: n) }
                }
            }
            // Fill the fields with what the card says now.
            .onChange(of: bridge.editingCard) { _, c in if let c { pos = c.pos; href = c.href; title = c.title; name = c.name } }
    }
}

// MARK: - Link a task

/// Pick a task to link to, as the laptop's "[[" menu: matches first (each with its parent, class or
/// space, and day), then the tasks added most recently.
struct NotesLinkSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    let selfId: String
    @State var query: String
    let pick: (PTask) -> Void
    @FocusState private var typing: Bool

    var body: some View {
        let candidates = store.tasks.filter { $0.id != selfId }
        let q = query.trimmingCharacters(in: .whitespaces)
        let found = q.isEmpty ? [] : candidates.filter { matches(haystack($0), q) }
            .sorted { ($0.done ? 1 : 0, $0.doDate ?? .distantFuture) < ($1.done ? 1 : 0, $1.doDate ?? .distantFuture) }
            .prefix(12)
        let recent = candidates.filter { !$0.done && !found.contains($0) }
            .sorted { $0.createdAt > $1.createdAt }.prefix(q.isEmpty ? 12 : 5)
        NavigationStack {
            List {
                if !q.isEmpty {
                    Section {
                        if found.isEmpty { Text("No task matches").foregroundStyle(Theme.muted) }
                        ForEach(Array(found)) { row($0) }
                    } header: { head("Matches") }
                }
                if !recent.isEmpty { Section { ForEach(Array(recent)) { row($0) } } header: { head("Recent") } }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .safeAreaInset(edge: .top) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Theme.muted)
                    TextField("Search tasks", text: $query).focused($typing).submitLabel(.done)
                        .onSubmit { if let first = found.first ?? recent.first { choose(first) } }
                    if !query.isEmpty { Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.faint) }.buttonStyle(.plain) }
                }
                .font(.system(size: 16)).padding(.horizontal, 12).padding(.vertical, 10)
                .background(Theme.field, in: RoundedRectangle(cornerRadius: 12))
                .padding(.horizontal, 16).padding(.bottom, 6)
            }
            .navigationTitle("Link a task").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarLeading) { Button { dismiss() } label: { Image(systemName: "xmark").foregroundStyle(Theme.ink) }.accessibilityLabel("Cancel") } }
        }
        .presentationDetents([.medium, .large])
        .presentationBackground(Theme.card)
        .onAppear { typing = true }
    }

    private func head(_ s: String) -> some View {
        Text(s.uppercased()).font(.mono(10.5, .semibold)).foregroundStyle(Theme.faint)
    }

    private func choose(_ t: PTask) { pick(t); dismiss() }

    private func row(_ t: PTask) -> some View {
        let parent = t.parentId.flatMap { store.task($0) }
        let course = store.course(t.courseId)
        let space = store.space(t.spaceId ?? course?.spaceId ?? parent?.spaceId)
        let place = course?.name ?? space?.name
        let when = t.done ? "Done" : t.repeats ?? t.doDate.map { doLabel($0) }
        return Button { choose(t) } label: {
            HStack(spacing: 10) {
                Circle().fill(space?.color ?? Theme.gray).frame(width: 8, height: 8)
                VStack(alignment: .leading, spacing: 1) {
                    if let parent { Text("\(parent.title) ›").font(.system(size: 11)).foregroundStyle(Theme.muted).lineLimit(1) }
                    Text(t.title).font(.system(size: 16, weight: .medium)).foregroundStyle(t.done ? Theme.muted : Theme.ink).strikethrough(t.done).lineLimit(2)
                    let meta = [place, when].compactMap { $0 }.joined(separator: " · ")
                    if !meta.isEmpty { Text(meta).font(.system(size: 12)).foregroundStyle(Theme.muted).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }
            .padding(.vertical, 2).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Color.clear)
    }

    private func haystack(_ t: PTask) -> String {
        let course = store.course(t.courseId)
        return [t.title, course?.name, course?.alias, store.space(t.spaceId ?? course?.spaceId)?.name, t.parentId.flatMap { store.task($0)?.title }]
            .compactMap { $0 }.joined(separator: " ")
    }

    /// Every typed word appears, ignoring case, accents and punctuation.
    private func matches(_ text: String, _ term: String) -> Bool {
        func words(_ s: String) -> String {
            String(s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).map { $0.isLetter || $0.isNumber ? $0 : " " })
        }
        let hay = words(text)
        let needles = words(term).split(separator: " ")
        return !needles.isEmpty && needles.allSatisfy { hay.contains($0) }
    }
}
