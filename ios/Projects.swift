import Foundation
import WebKit

// WKWebView keeps its ephemeral website data store. Only explicit project
// writes and the two preferences persist in the app's private container.
final class Projects: NSObject, WKScriptMessageHandlerWithReply {
    private let queue = DispatchQueue(label: "InkTrace.Projects", qos: .userInitiated)
    private enum Failure: Error { case invalid }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let request = message.body as? [String: String] else {
            replyHandler(nil, "Invalid request")
            return
        }
        queue.async {
            do {
                let result = try Self.execute(request)
                DispatchQueue.main.async { replyHandler(result, nil) }
            } catch {
                DispatchQueue.main.async { replyHandler(nil, "Project storage unavailable") }
            }
        }
    }

    nonisolated private static func execute(_ request: [String: String]) throws -> Any {
        let manager = FileManager.default
        var folder = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                     appropriateFor: nil, create: true).appendingPathComponent("Projects", isDirectory: true)
        try manager.createDirectory(at: folder, withIntermediateDirectories: true)
        var attributes = URLResourceValues()
        attributes.isExcludedFromBackup = true
        try folder.setResourceValues(attributes)
        let settings = folder.appendingPathComponent("settings.json")
        let options: Data.WritingOptions = [.atomic, .completeFileProtection]
        switch request["op"] {
        case "preferences":
            guard manager.fileExists(atPath: settings.path) else { return "{}" }
            return try String(contentsOf: settings, encoding: .utf8)
        case "setPreferences":
            guard let data = request["data"] else { throw Failure.invalid }
            try Data(data.utf8).write(to: settings, options: options)
            return true
        case "list":
            let files = try manager.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            return try files.filter { $0.pathExtension == "ink" }.map { try read($0, metadata: true) }
        default: break
        }
        guard let id = UUID(uuidString: request["id"] ?? "") else { throw Failure.invalid }
        let url = folder.appendingPathComponent(id.uuidString).appendingPathExtension("ink")
        switch request["op"] {
        case "get":
            guard manager.fileExists(atPath: url.path) else { return "null" }
            return try read(url, metadata: false)
        case "put":
            guard let meta = request["meta"], let data = request["data"],
                  let count = UInt32(exactly: meta.utf8.count) else { throw Failure.invalid }
            // Atomic single file: four-byte metadata length, metadata JSON,
            // then project JSON. Gallery reads stop before the source image.
            var length = count.bigEndian
            var bytes = Data(bytes: &length, count: 4)
            bytes.append(contentsOf: meta.utf8)
            bytes.append(contentsOf: data.utf8)
            try bytes.write(to: url, options: options)
            return true
        case "remove":
            if manager.fileExists(atPath: url.path) { try manager.removeItem(at: url) }
            return true
        default: throw Failure.invalid
        }
    }

    nonisolated private static func read(_ url: URL, metadata: Bool) throws -> String {
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        guard let header = try file.read(upToCount: 4), header.count == 4 else { throw Failure.invalid }
        let length = header.reduce(0) { ($0 << 8) | Int($1) }
        if metadata {
            guard let bytes = try file.read(upToCount: length), bytes.count == length,
                  let text = String(data: bytes, encoding: .utf8) else { throw Failure.invalid }
            return text
        }
        try file.seek(toOffset: UInt64(4 + length))
        guard let bytes = try file.readToEnd(), let text = String(data: bytes, encoding: .utf8) else {
            throw Failure.invalid
        }
        return text
    }
}
