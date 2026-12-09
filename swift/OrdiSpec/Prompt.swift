import Foundation

extension OrdiSpec {
    /// The system prompt for one conversation (the app's `OrdfsPrompt.system`).
    ///
    /// - Parameters:
    ///   - allowedPaths: the read paths a page may fetch.
    ///   - maxBytes: the hard inscription limit.
    ///   - softLimitBytes: the size to aim under.
    ///   - inscriptionList: code runs may read the account's inscriptions this turn.
    ///   - walletReads: code runs may read the account's own data ("Share balances and assets").
    ///   - webTools: code runs may use the gateway's web tools this turn.
    public static func renderPrompt(
        platform: Platform,
        chain: Chain,
        allowedPaths: [String],
        maxBytes: Int,
        softLimitBytes: Int,
        inscriptionList: Bool,
        walletReads: Bool,
        webTools: Bool
    ) -> String {
        let allowed = Set(allowedPaths)
        var lines: [String] = []
        for raw in promptTemplate.components(separatedBy: "\n") {
            guard let line = promptLine(raw, allowed: allowed) else { continue }
            // A dropped block leaves no double blank line behind.
            if line.isEmpty, lines.last?.isEmpty == true { continue }
            lines.append(line)
        }
        var text = lines.joined(separator: "\n")
        let slots = prompt.slots
        guard let words = prompt.platforms[platform.rawValue], let chainName = slots.CHAIN[chain.rawValue] else {
            preconditionFailure("OrdiSpec: prompt.json has no words for \(platform) or \(chain)")
        }
        var values: [String: String] = [
            "CHAIN": chainName,
            "MAX_BYTES": String(maxBytes),
            "SOFT_BYTES": String(softLimitBytes),
            "INSCRIPTION_LIST": inscriptionList ? slots.INSCRIPTION_LIST.on : slots.INSCRIPTION_LIST.off,
            "WALLET_READS": walletReads ? slots.WALLET_READS.on : slots.WALLET_READS.off,
            "RUN_REACH": webTools ? slots.RUN_REACH.web : slots.RUN_REACH.wallet,
        ]
        values.merge(words) { current, _ in current }
        for slot in prompt.slotOrder {
            guard let value = values[slot] else { preconditionFailure("OrdiSpec: prompt slot \(slot) has no value") }
            text = text.replacingOccurrences(of: "{{\(slot)}}", with: value)
        }
        return text
    }

    /// The prompt for the pinned input, whose digest prompt.json records.
    public static func pinnedPrompt(platform: Platform) -> String {
        let input = prompt.pinned.input
        return renderPrompt(
            platform: platform, chain: input.chain, allowedPaths: input.paths, maxBytes: input.maxBytes,
            softLimitBytes: input.softLimitBytes, inscriptionList: input.inscriptionList,
            walletReads: input.walletReads, webTools: input.webTools
        )
    }

    /// A template line as sent, or nil when it reads a path the sandbox does not allow. A line may
    /// open with `@@<path>@@` or `@@<path>|<path>@@`, kept while any of those paths is allowed.
    static func promptLine(_ raw: String, allowed: Set<String>) -> String? {
        guard raw.hasPrefix("@@") else { return raw }
        let rest = raw.dropFirst(2)
        guard let close = rest.range(of: "@@") else { return raw }
        let needs = rest[rest.startIndex..<close.lowerBound].split(separator: "|").map(String.init)
        guard needs.contains(where: allowed.contains) else { return nil }
        return String(rest[close.upperBound...])
    }
}
