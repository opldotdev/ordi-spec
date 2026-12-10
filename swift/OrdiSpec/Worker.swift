import Foundation

extension OrdiSpec {
    /// The worker's bindings for `platform`: one frozen object per namespace, each method a bounded call.
    public static func bindings(platform: Platform) -> String {
        let methods = catalog.methods(for: platform)
        return catalog.namespaces.map { namespace in
            let prefix = namespace + "."
            let entries = methods.filter { $0.name.hasPrefix(prefix) }.map { method in
                "\(method.name.dropFirst(prefix.count)): (...args) => call(\"\(method.name)\", args)"
            }
            return "lock(globalThis, \"\(namespace)\", Object.freeze({ \(entries.joined(separator: ", ")) }));"
        }.joined(separator: "\n")
    }

    /// The Code Mode worker script for `platform`, with the limits and bindings filled in.
    public static func workerScript(platform: Platform) -> String {
        let s = limits.sandbox
        let values: [(String, String)] = [
            ("__ORDI_MAX_RESULT_BYTES__", String(s.maxResultBytes)),
            ("__ORDI_MAX_DEPTH__", String(s.maxDepth)),
            ("__ORDI_MAX_REQUEST_BYTES__", String(s.maxRequestBytes)),
            ("__ORDI_MAX_IN_FLIGHT__", String(s.maxInFlight)),
            ("__ORDI_MAX_LOG_LINES__", String(s.maxLogLines)),
            ("__ORDI_MAX_LOG_LINE_CHARS__", String(s.maxLogLineChars)),
            ("__ORDI_BINDINGS__", bindings(platform: platform)),
        ]
        var text = workerTemplate
        for (key, value) in values { text = text.replacingOccurrences(of: key, with: value) }
        guard !text.contains("__ORDI_") else { preconditionFailure("OrdiSpec: worker script has an unfilled placeholder") }
        return text
    }

    /// A direct tool's description on `platform`, with its slots filled.
    public static func toolDescription(_ tool: Tools.Tool, platform: Platform) -> String {
        var text = tool.description
        for slot in (tool.slots ?? [:]).keys {
            switch slot {
            case "METHODS":
                text = text.replacingOccurrences(of: "{{METHODS}}", with: catalog.methods(for: platform).map(\.name).joined(separator: ", "))
            default:
                preconditionFailure("OrdiSpec: tool \(tool.name) slot \(slot) has no value")
            }
        }
        return text
    }
}
