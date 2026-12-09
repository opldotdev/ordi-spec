import Foundation

/// One definition of Ordi, loaded from the spec files this package ships (spec/ in the repo).
/// The files are part of the binary: nothing is loaded from a host.
public enum OrdiSpec {
    public enum Platform: String, Codable, Sendable, CaseIterable {
        case ios, web
    }

    public enum Gate: String, Codable, Sendable, CaseIterable {
        case always, accountData, inscriptions, webTools
    }

    public enum Chain: String, Codable, Sendable {
        case main, test
    }

    // MARK: Files

    /// A spec file's bytes. The files are bundled with the package; a missing or unreadable one
    /// is a build error, not a condition to handle.
    public static func data(_ name: String) -> Data {
        let parts = name.split(separator: ".", maxSplits: 1).map(String.init)
        guard parts.count == 2, let url = Bundle.module.url(forResource: parts[0], withExtension: parts[1]) else {
            preconditionFailure("OrdiSpec: \(name) is not in the bundle")
        }
        do {
            return try Data(contentsOf: url)
        } catch {
            preconditionFailure("OrdiSpec: reading \(name): \(error)")
        }
    }

    /// A text file without its one trailing newline.
    public static func text(_ name: String) -> String {
        let text = String(decoding: data(name), as: UTF8.self)
        guard text.hasSuffix("\n") else { preconditionFailure("OrdiSpec: \(name) must end with a newline") }
        return String(text.dropLast())
    }

    static func decode<T: Decodable>(_ type: T.Type, _ name: String) -> T {
        do {
            return try JSONDecoder().decode(T.self, from: data(name))
        } catch {
            preconditionFailure("OrdiSpec: decoding \(name): \(error)")
        }
    }

    public static let catalog = decode(Catalog.self, "catalog.json")
    public static let tools = decode(Tools.self, "tools.json")
    public static let prompt = decode(Prompt.self, "prompt.json")
    public static let limits = decode(Limits.self, "limits.json")
    public static let money = decode(MoneyRules.self, "money.json")
    public static let worker = decode(Worker.self, "worker.json")
    /// consent.json and words.json, as JSON values.
    public static let consent = decode(JSONValue.self, "consent.json")
    public static let words = decode(JSONValue.self, "words.json")
    public static let promptTemplate = text("prompt.md")
    public static let workerTemplate = text("worker.js")

    // MARK: Types

    public struct Catalog: Decodable, Sendable {
        public let namespaces: [String]
        public let gates: [Gate]
        public let platforms: [Platform]
        public let methods: [Method]

        public struct Method: Decodable, Equatable, Sendable {
            public let name: String
            public let signature: String
            public let doc: String
            public let keywords: [String]
            public let gate: Gate
            public let paid: Bool
            public let platforms: [Platform]
        }

        /// The methods bound and listed on `platform`, in catalog order.
        public func methods(for platform: Platform) -> [Method] {
            methods.filter { $0.platforms.contains(platform) }
        }
    }

    public struct Tools: Decodable, Sendable {
        public let order: [String]
        public let tools: [Tool]

        public struct Tool: Decodable, Sendable {
            public let name: String
            public let description: String
            public let parameters: JSONValue
            public let needsApproval: Bool
            public let gate: Gate
            public let platforms: [Platform]
            public let slots: [String: String]?
        }

        public func tool(_ name: String) -> Tool? { tools.first { $0.name == name } }
    }

    public struct Prompt: Decodable, Sendable {
        public let version: String
        public let slots: Slots
        public let slotOrder: [String]
        public let platforms: [String: [String: String]]
        public let readPaths: [String]
        public let pinned: Pinned

        public struct Slots: Decodable, Sendable {
            public let CHAIN: [String: String]
            public let INSCRIPTION_LIST: OnOff
            public let WALLET_READS: OnOff
            public let RUN_REACH: Reach
        }

        public struct OnOff: Decodable, Sendable {
            public let on: String
            public let off: String
        }

        public struct Reach: Decodable, Sendable {
            public let web: String
            public let wallet: String
        }

        public struct Pinned: Decodable, Sendable {
            public let input: Input
            public let digests: [String: String]

            public struct Input: Decodable, Sendable {
                public let chain: Chain
                public let paths: [String]
                public let maxBytes: Int
                public let softLimitBytes: Int
                public let inscriptionList: Bool
                public let walletReads: Bool
                public let webTools: Bool
            }
        }
    }

    public struct Limits: Decodable, Sendable {
        public let sandbox: Sandbox
        public let truncate: Truncate
        public let search: Search
        public let reads: Reads
        public let web: Web
        public let inscription: Inscription

        public struct Sandbox: Decodable, Sendable {
            public let timeoutSeconds: Int
            public let maxCodeBytes: Int
            public let maxCalls: Int
            public let maxRequestBytes: Int
            public let maxResultBytes: Int
            public let maxAnswerBytes: Int
            public let maxDepth: Int
            public let maxLogLines: Int
            public let maxLogLineChars: Int
            public let maxErrorPacketChars: Int
            public let maxReplyErrorBytes: Int
            public let csp: String
        }

        public struct Truncate: Decodable, Sendable {
            public let maxChars: Int
            public let runTextExtraChars: Int
            public let marker: String
            public let maxDepth: Int
            public let stringCaps: [Int]
            public let arrayCaps: [Int]
        }

        public struct Search: Decodable, Sendable {
            public let limit: Int
            public let maxChars: Int
            public let emptyQueryMaxChars: Int
            public let webResults: Int
            public let weights: [String: Int]
            public let offNote: String
            public let webOffNote: String
        }

        public struct Reads: Decodable, Sendable {
            public let pageSize: Int
            public let activityLimit: Int
            public let txOutputLimit: Int
            public let mapValueChars: Int
            public let mapKeys: Int
            public let maxName: Int
            public let lookupTimeoutSeconds: Int
        }

        public struct Web: Decodable, Sendable {
            public let maxSearchResults: Int
            public let maxWebResults: Int
            public let maxCostUsd: Cost
            public let searchTool: String
            public let readTool: String
            public let noteChars: Int

            public struct Cost: Decodable, Sendable {
                public let min: Double
                public let max: Double
                public let `default`: Double
            }
        }

        public struct Inscription: Decodable, Sendable {
            public let softLimitBytes: Int
            public let maxBytes: Int
        }
    }

    public struct Worker: Decodable, Sendable {
        public let placeholders: [String: String]
        public let digests: [String: String]
    }
}

/// Any JSON value, for the copy files.
public enum JSONValue: Decodable, Equatable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() { self = .null }
        else if let value = try? container.decode(Bool.self) { self = .bool(value) }
        else if let value = try? container.decode(Double.self) { self = .number(value) }
        else if let value = try? container.decode(String.self) { self = .string(value) }
        else if let value = try? container.decode([JSONValue].self) { self = .array(value) }
        else { self = .object(try container.decode([String: JSONValue].self)) }
    }

    public subscript(key: String) -> JSONValue? {
        if case .object(let object) = self { return object[key] }
        return nil
    }

    public subscript(index: Int) -> JSONValue? {
        if case .array(let array) = self, array.indices.contains(index) { return array[index] }
        return nil
    }

    public var string: String? {
        if case .string(let text) = self { return text }
        return nil
    }

    public var number: Double? {
        if case .number(let number) = self { return number }
        return nil
    }

    public var array: [JSONValue]? {
        if case .array(let array) = self { return array }
        return nil
    }
}
