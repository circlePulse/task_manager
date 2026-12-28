// Files attached to notes: choosing them (Files or Photos), keeping them, sending them to the cloud
// and opening them. A chosen file is copied here first and its card appears at once, so attaching
// works with no connection; its record says `local/<id>` until it's in the cloud (spec/SYNC_PROTOCOL.md
// §5, `attachments`), which is tried straight away and again at every sync. The laptop's side is
// src/data/files.ts.
import PhotosUI
import QuickLook
import SwiftUI
import Supabase
import UniformTypeIdentifiers

/// A card for the notes: what the editor's fileCard keeps.
struct FileCard: Equatable {
    var id: String, name: String, size: String
    var json: JSON { .object(["name": .string(name), "size": .string(size), "attachmentId": .string(id)]) }
}

@MainActor final class NoteFiles {
    static let shared = NoteFiles()
    private let bucket = "attachments"
    private var sending = false
    /// Files the cloud won't take (too big, say): said once, not tried again until the app restarts.
    private var refused: Set<String> = []

    // MARK: On this phone

    /// Files waiting to be sent, and ones attached here while signed out: kept for good.
    private static let kept = folder(.applicationSupportDirectory)
    /// Files that are in the cloud, so they open again with no connection. iOS may clear these.
    private static let cache = folder(.cachesDirectory)
    private static func folder(_ d: FileManager.SearchPathDirectory) -> URL { FileManager.default.urls(for: d, in: .userDomainMask)[0].appendingPathComponent("attachments", isDirectory: true) }

    /// A name safe to use as a file's own: no folders in it.
    static func diskName(_ s: String) -> String {
        let n = s.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-").trimmingCharacters(in: .whitespacesAndNewlines)
        return n.isEmpty || n == "." || n == ".." ? "File" : String(n.suffix(200))
    }
    /// The name as the cloud takes it: plain letters only (Arabic, accents and the odd space in a
    /// screenshot's name are refused). The record keeps the real name. As src/data/files.ts cloudName.
    static func cloudName(_ s: String) -> String {
        let plain = s.decomposedStringWithCompatibilityMapping.unicodeScalars.filter { !(0x300...0x36F).contains($0.value) }
        let out = String(String.UnicodeScalarView(plain)).replacingOccurrences(of: "[^A-Za-z0-9._ ()-]+", with: "_", options: .regularExpression)
        return out.replacingOccurrences(of: "[_. ]", with: "", options: .regularExpression).isEmpty ? "file" : String(out.suffix(150))
    }
    /// As the laptop words it (src/data/files.ts fmtSize).
    static func sizeText(_ n: Int) -> String {
        n < 1024 ? "\(n) B" : n < 1024 * 1024 ? "\(Int((Double(n) / 1024).rounded())) KB" : String(format: "%.1f MB", Double(n) / 1024 / 1024)
    }

    /// Ids name folders here, so only plain ones.
    private static func plainId(_ id: String) -> Bool { !id.isEmpty && id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") } }

    private func here(_ id: String, _ name: String) -> URL? {
        guard Self.plainId(id) else { return nil }
        return [Self.kept, Self.cache].map { $0.appendingPathComponent(id).appendingPathComponent(Self.diskName(name)) }.first { FileManager.default.fileExists(atPath: $0.path) }
    }
    private func put(_ from: URL, _ id: String, _ name: String, in root: URL, move: Bool) throws -> URL {
        let dir = root.appendingPathComponent(id, isDirectory: true), to = dir.appendingPathComponent(Self.diskName(name))
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: to)
        if move { try FileManager.default.moveItem(at: from, to: to) } else { try FileManager.default.copyItem(at: from, to: to) }
        return to
    }
    /// Another account signed in here: the last one's files go, as its records do.
    func wipe() { for d in [Self.kept, Self.cache] { try? FileManager.default.removeItem(at: d) }; refused = [] }

    // MARK: Attaching

    /// Keep a chosen file and make its record. Its card goes in the notes; the cloud follows.
    func attach(_ url: URL, to task: String, _ store: Store) throws -> FileCard {
        // A file from the Files app is only open to us while we ask for it.
        let asked = url.startAccessingSecurityScopedResource()
        defer { if asked { url.stopAccessingSecurityScopedResource() } }
        let id = UUID().uuidString.lowercased(), name = url.lastPathComponent
        let mine = try put(url, id, name, in: Self.kept, move: false)
        let size = (try FileManager.default.attributesOfItem(atPath: mine.path)[.size] as? Int) ?? 0
        let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? ""
        store.records.write("attachments", id, ["taskId": .string(task), "name": .string(name), "size": .number(Double(size)), "mime": .string(mime), "path": .string("local/\(id)")])
        return FileCard(id: id, name: name, size: Self.sizeText(size))
    }

    /// Send the files kept here to the cloud. Called after attaching and at every sync.
    func sendWaiting(_ store: Store) async {
        let sync = SyncService.shared
        guard !sending, let client = sync.client, let uid = sync.userId else { return }
        sending = true
        defer { sending = false }
        // Read again after each one: more may be attached while a big one is on its way.
        var tried: Set<String> = []
        while let rec = store.records.live("attachments").first(where: { r in
            r.data["path"]?.string?.hasPrefix("local/") == true && !tried.contains(r.id) && !refused.contains(r.id) && here(r.id, r.data["name"]?.string ?? "") != nil
        }) {
            tried.insert(rec.id)
            let name = rec.data["name"]?.string ?? "", path = "\(uid)/\(rec.id)/\(Self.cloudName(name))"
            guard let file = here(rec.id, name) else { continue }
            do {
                let mime = rec.data["mime"]?.string.flatMap { $0.isEmpty ? nil : $0 }
                try await client.storage.from(bucket).upload(path, fileURL: file, options: FileOptions(contentType: mime, upsert: true))
                // Signed out, or into another account, while it was on its way.
                guard sync.userId == uid else { return }
                store.records.write("attachments", rec.id, ["path": .string(path)])
                _ = try? put(file, rec.id, name, in: Self.cache, move: true)
                try? FileManager.default.removeItem(at: Self.kept.appendingPathComponent(rec.id))
            } catch let e as StorageError {
                // Busy, or the sign-in needs renewing: the next sync tries again. Any other no is final.
                let code = Int(e.statusCode ?? "") ?? 0
                if code >= 500 || [401, 408, 429].contains(code) { return }
                refused.insert(rec.id)
                let big = e.statusCode == "413" || e.message.localizedCaseInsensitiveContains("maximum allowed size")
                store.say(big ? "\(name) is too big to sync. It opens on this iPhone only." : "Couldn’t upload \(name): \(e.message)")
            } catch { return } // no connection: the next sync tries again
        }
    }

    // MARK: Opening

    /// Show a file over the page: from this phone if it's here, else fetched first.
    func open(_ id: String, _ store: Store, over view: UIView) async {
        guard let rec = store.records.get("attachments", id), !rec.deleted, let path = rec.data["path"]?.string else { store.say("This file is no longer available."); return }
        let name = rec.data["name"]?.string ?? "File"
        guard Self.plainId(id) else { store.say("This file is no longer available."); return }
        if let f = here(id, name) { FilePreview.show(f, over: view); return }
        if path.hasPrefix("local/") { store.say("This file is only on the device it was added on so far."); return }
        guard let client = SyncService.shared.client, SyncService.shared.userId != nil else { store.say("Sign in to open this file."); return }
        let opening = Toast(text: "Opening \(name)…", seconds: 120)
        store.show(opening)
        do {
            let data = try await client.storage.from(bucket).download(path: path)
            let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try data.write(to: tmp)
            let f = try put(tmp, id, name, in: Self.cache, move: true)
            store.dismissToast(opening.id)
            FilePreview.show(f, over: view)
        } catch {
            store.dismissToast(opening.id)
            store.say(error is URLError ? "Can’t open \(name) without a connection." : "Couldn’t open \(name).")
        }
    }
}

/// iOS's own viewer (Quick Look), with its Done and Share buttons. Marking up is off: a change here
/// wouldn't reach the other devices.
@MainActor final class FilePreview: NSObject, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    private static var current: FilePreview?
    private let url: URL
    private init(_ u: URL) { url = u }

    static func show(_ url: URL, over view: UIView) {
        // The page was closed while the file was on its way: nothing to show it over.
        guard var top = view.window?.rootViewController else { return }
        while let p = top.presentedViewController, !p.isBeingDismissed { top = p }
        guard !(top is QLPreviewController) else { return }
        let me = FilePreview(url), c = QLPreviewController()
        c.dataSource = me; c.delegate = me
        current = me
        #if DEBUG
        // TEMPORARY: which way keeps the photo viewer's close button (-tryViewer nav|sheet|over|edit).
        let way = UserDefaults.standard.string(forKey: "tryViewer") ?? ""
        let shut = UIAction { [weak top] _ in top?.dismiss(animated: true) }
        if way == "nav" || way == "over" {
            let n = UINavigationController(rootViewController: c)
            n.modalPresentationStyle = .fullScreen
            if way == "nav" { c.navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: shut) } else {
                let b = UIButton(configuration: .glass(), primaryAction: shut)
                b.setImage(UIImage(systemName: "xmark"), for: .normal); b.accessibilityLabel = "Over close"
                b.frame = CGRect(x: 16, y: 66, width: 44, height: 44); n.view.addSubview(b)
            }
            top.present(n, animated: true); return
        }
        if way == "sheet" { c.modalPresentationStyle = .pageSheet }
        if way == "edit" { me.editing = .createCopy }
        #endif
        top.present(c, animated: true)
    }
    private var editing = QLPreviewItemEditingMode.disabled
    func numberOfPreviewItems(in c: QLPreviewController) -> Int { 1 }
    func previewController(_ c: QLPreviewController, previewItemAt i: Int) -> QLPreviewItem { url as NSURL }
    func previewController(_ c: QLPreviewController, editingModeFor item: QLPreviewItem) -> QLPreviewItemEditingMode { editing }
    func previewControllerDidDismiss(_ c: QLPreviewController) { Self.current = nil }
}

// MARK: - Choosing

/// A photo or video from the library, as a file with its own name.
private struct PickedMedia: Transferable {
    let url: URL
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .item) { got in
            // The file is only there for this call.
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let to = dir.appendingPathComponent(got.file.lastPathComponent)
            try FileManager.default.copyItem(at: got.file, to: to)
            return PickedMedia(url: to)
        }
    }
}

/// The Files and Photos pickers, kept on the page (the bar goes while one is open).
struct NotesFilePicker: ViewModifier {
    @Environment(Store.self) private var store
    let id: String
    @Bindable var bridge: NotesBridge
    @State private var media: [PhotosPickerItem] = []

    func body(content: Content) -> some View {
        content
            .fileImporter(isPresented: $bridge.pickingFile, allowedContentTypes: [.data], allowsMultipleSelection: true) { result in
                switch result {
                case .success(let urls): add(urls)
                case .failure(let e): store.say("Couldn’t attach it: \(e.localizedDescription)")
                }
            }
            // Photos come as JPEG and videos as H.264, so they open on the laptop too.
            .photosPicker(isPresented: $bridge.pickingMedia, selection: $media, maxSelectionCount: 10, matching: .any(of: [.images, .videos]), preferredItemEncoding: .compatible)
            .onChange(of: media) { _, items in
                guard !items.isEmpty else { return }
                media = []
                Task {
                    // One still in iCloud takes a while to arrive.
                    let wait = Toast(text: items.count == 1 ? "Adding it…" : "Adding \(items.count)…", seconds: 120)
                    store.show(wait)
                    var urls: [URL] = []
                    for i in items { if let m = try? await i.loadTransferable(type: PickedMedia.self) { urls.append(m.url) } }
                    store.dismissToast(wait.id)
                    add(urls)
                    for u in urls { try? FileManager.default.removeItem(at: u.deletingLastPathComponent()) }
                    if urls.count < items.count { store.say(items.count == 1 ? "Couldn’t get it from Photos." : "Couldn’t get \(items.count - urls.count) of \(items.count) from Photos.") }
                }
            }
    }

    private func add(_ urls: [URL]) {
        var cards: [FileCard] = []
        for u in urls {
            do { cards.append(try NoteFiles.shared.attach(u, to: id, store)) }
            catch { store.say("Couldn’t attach \(u.lastPathComponent): \(error.localizedDescription)") }
        }
        guard !cards.isEmpty else { return }
        if !bridge.insertFiles(cards) {
            // The page closed before a photo arrived: its card goes at the end of the notes.
            store.update(id) { t in
                var doc = (notesDoc(t) ?? textToDoc("")).object ?? ["type": .string("doc")]
                doc["content"] = .array((doc["content"]?.array ?? []) + cards.map { .object(["type": .string("fileCard"), "attrs": $0.json]) })
                t.doc = .object(doc)
            }
        }
        Task { await NoteFiles.shared.sendWaiting(store) }
    }
}
