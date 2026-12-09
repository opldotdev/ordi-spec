import Foundation

extension OrdiSpec {
    /// money.json's rules and words.
    public struct MoneyRules: Decodable, Sendable {
        public let currency: String
        public let units: [String: [String]]
        public let staleAfterSeconds: Double
        public let failures: [String: String]
        public let contextLine: ContextLine
        public let toolAnswer: ToolAnswer

        public struct ContextLine: Decodable, Sendable {
            public let withPrice: String
            public let stale: String
            public let useTool: String
            public let unavailable: String
            public let testnet: String
        }

        public struct ToolAnswer: Decodable, Sendable {
            public let price: String
            public let staleSuffix: String
            public let unavailable: String
            public let amountHeader: String
            public let sats: String
            public let roundedNote: String
            public let bsv: String
            public let usd: String
            public let usdUnavailable: String
            public let refusedPrefix: String
        }
    }
}

/// The BSV price as Ordi reads it, and exact conversions between satoshis, BSV and US dollars
/// (the app's `AgentPrice`). Satoshis are integers, BSV and dollars `Decimal`; rounding happens
/// only for display.
public enum OrdiMoney {
    public static let satsPerBSV = Decimal(100_000_000)
    static let posix = Locale(identifier: "en_US_POSIX")
    static let grouping = Locale(identifier: "en_US")

    /// The rate at a moment.
    public struct Quote: Equatable, Sendable {
        /// US dollars per BSV, exactly.
        public let usdPerBSV: Decimal
        public let fetchedAt: Date

        /// A quote from a positive decimal rate string; nil for anything else.
        public init?(usdPerBSV text: String, fetchedAt: Date) {
            // Digits with an optional fraction and nothing else: Foundation would read "12oops" as 12.
            guard OrdiMoney.isPlainDecimal(text), let rate = Decimal(string: text, locale: OrdiMoney.posix), rate > 0 else { return nil }
            self.usdPerBSV = rate
            self.fetchedAt = fetchedAt
        }

        public func isStale(now: Date) -> Bool {
            now.timeIntervalSince(fetchedAt) > OrdiSpec.money.staleAfterSeconds
        }
    }

    /// Digits, optionally a point and more digits; nothing else.
    static func isPlainDecimal(_ text: String) -> Bool {
        let parts = text.split(separator: ".", omittingEmptySubsequences: false)
        return (1...2).contains(parts.count)
            && parts.allSatisfy { !$0.isEmpty && $0.utf8.allSatisfy { (0x30...0x39).contains($0) } }
    }

    public enum Unit: String, CaseIterable, Sendable {
        case sats
        case bsv = "BSV"
        case usd = "USD"

        /// The unit the model names, in any case, with the common spellings of each.
        public init?(name: String) {
            let key = name.trimmingCharacters(in: .whitespaces).lowercased()
            guard let match = OrdiSpec.money.units.first(where: { $0.value.contains(key) }),
                  let unit = Unit(rawValue: match.key) else { return nil }
            self = unit
        }
    }

    public struct Conversion: Equatable, Sendable {
        public let sats: Int64
        public let bsv: Decimal
        public let usd: Decimal?
        public let roundedToSat: Bool
    }

    public enum Failure: Error, Equatable, LocalizedError {
        case priceUnavailable
        case notANumber(String)
        case negative
        case satsNotWhole(String)
        case tooManyBSVDecimals(String)
        case tooLarge(String)
        case unknownUnit(String)

        /// The kind of failure, as money.json names it.
        public var label: String {
            switch self {
            case .priceUnavailable: "price unavailable"
            case .notANumber: "not a number"
            case .negative: "negative"
            case .satsNotWhole: "sats not whole"
            case .tooManyBSVDecimals: "more than 8 BSV decimals"
            case .tooLarge: "too large"
            case .unknownUnit: "unknown unit"
            }
        }

        var text: String {
            switch self {
            case .priceUnavailable, .negative: ""
            case .notANumber(let t), .satsNotWhole(let t), .tooManyBSVDecimals(let t), .tooLarge(let t), .unknownUnit(let t): t
            }
        }

        public var errorDescription: String? {
            guard let words = OrdiSpec.money.failures[label] else { preconditionFailure("OrdiSpec: money.json has no words for \(label)") }
            return words.replacingOccurrences(of: "{{TEXT}}", with: text)
        }
    }

    // MARK: Conversions

    public static func convert(_ text: String, unit: Unit, quote: Quote?) throws -> Conversion {
        let amount = try parse(text)
        switch unit {
        case .sats:
            guard isWhole(amount) else { throw Failure.satsNotWhole(text) }
            let sats = try int64(amount, text: text)
            return Conversion(sats: sats, bsv: bsv(sats: sats), usd: quote.map { usd(sats: sats, quote: $0) }, roundedToSat: false)
        case .bsv:
            let raw = amount * satsPerBSV
            guard isWhole(raw) else { throw Failure.tooManyBSVDecimals(text) }
            let sats = try int64(raw, text: text)
            return Conversion(sats: sats, bsv: bsv(sats: sats), usd: quote.map { usd(sats: sats, quote: $0) }, roundedToSat: false)
        case .usd:
            guard let quote else { throw Failure.priceUnavailable }
            let exactSats = amount / quote.usdPerBSV * satsPerBSV
            let whole = rounded(exactSats, scale: 0)
            let sats = try int64(whole, text: text)
            return Conversion(sats: sats, bsv: bsv(sats: sats), usd: amount, roundedToSat: whole != exactSats)
        }
    }

    public static func bsv(sats: Int64) -> Decimal { Decimal(sats) / satsPerBSV }

    public static func usd(sats: Int64, quote: Quote) -> Decimal { bsv(sats: sats) * quote.usdPerBSV }

    /// A plain decimal amount: digits, at most one point, nothing else.
    public static func parse(_ text: String) throws -> Decimal {
        let trimmed = text.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("-") { throw Failure.negative }
        let parts = trimmed.split(separator: ".", omittingEmptySubsequences: false)
        guard !trimmed.isEmpty, parts.count <= 2,
              parts.allSatisfy({ part in part.allSatisfy { $0.isASCII && $0.isNumber } }),
              parts.contains(where: { !$0.isEmpty }),
              let value = Decimal(string: trimmed, locale: posix)
        else { throw Failure.notANumber(text) }
        return value
    }

    private static func isWhole(_ value: Decimal) -> Bool { rounded(value, scale: 0) == value }

    private static func int64(_ value: Decimal, text: String) throws -> Int64 {
        guard value <= Decimal(Int64.max), let whole = Int64(exact(value)) else { throw Failure.tooLarge(text) }
        return whole
    }

    /// `value` rounded half away from zero to `scale` places.
    public static func rounded(_ value: Decimal, scale: Int) -> Decimal {
        var input = value
        var output = Decimal()
        NSDecimalRound(&output, &input, scale, .plain)
        return output
    }

    // MARK: Display

    public static func displayUSD(_ value: Decimal) -> String {
        "$" + rounded(value, scale: 2).formatted(.number.precision(.fractionLength(2)).locale(grouping))
    }

    public static func displayBSV(_ value: Decimal) -> String {
        rounded(value, scale: 8).formatted(.number.precision(.fractionLength(0...8)).locale(grouping))
    }

    public static func displaySats(_ value: Int64) -> String {
        value.formatted(.number.locale(grouping))
    }

    /// An exact decimal as plain text, unrounded.
    public static func exact(_ value: Decimal) -> String {
        NSDecimalNumber(decimal: value).description(withLocale: posix)
    }

    public static func iso(_ date: Date) -> String { date.formatted(.iso8601) }

    public static func age(of date: Date, now: Date) -> String {
        let seconds = max(0, Int(now.timeIntervalSince(date)))
        if seconds < 90 { return "just now" }
        if seconds < 90 * 60 { return "\(seconds / 60) min ago" }
        if seconds < 48 * 3600 { return "\(seconds / 3600) h ago" }
        return "\(seconds / 86_400) days ago"
    }

    // MARK: What Ordi reads

    private static func fill(_ template: String, _ values: [String: String]) -> String {
        values.reduce(template) { $0.replacingOccurrences(of: "{{\($1.key)}}", with: $1.value) }
    }

    /// The price line that goes with every message to the model.
    public static func contextLine(quote: Quote?, chain: OrdiSpec.Chain, now: Date) -> String {
        let words = OrdiSpec.money.contextLine
        var line: String
        if let quote {
            line = fill(words.withPrice, [
                "USD": displayUSD(quote.usdPerBSV), "EXACT": exact(quote.usdPerBSV),
                "FETCHED": iso(quote.fetchedAt), "AGE": age(of: quote.fetchedAt, now: now),
            ])
            if quote.isStale(now: now) { line += words.stale }
            line += words.useTool
        } else {
            line = words.unavailable
        }
        if chain == .test { line += words.testnet }
        return line
    }

    /// What `bsv_price` answers. Every refusal is answered in words.
    public static func answer(amount: String?, unitName: String?, quote: Quote?, now: Date) -> String {
        let words = OrdiSpec.money.toolAnswer
        do {
            var conversion: Conversion?
            var unit: Unit?
            if amount == nil, unitName == nil {
                guard quote != nil else { throw Failure.priceUnavailable }
            } else {
                guard let amount else { throw Failure.notANumber("") }
                guard let unitName else { throw Failure.unknownUnit("") }
                guard let named = Unit(name: unitName) else { throw Failure.unknownUnit(unitName) }
                unit = named
                conversion = try convert(amount, unit: named, quote: quote)
            }
            var lines: [String] = []
            if let quote {
                lines.append(fill(words.price, [
                    "USD": displayUSD(quote.usdPerBSV), "EXACT": exact(quote.usdPerBSV), "FETCHED": iso(quote.fetchedAt),
                    "AGE": age(of: quote.fetchedAt, now: now), "STALE": quote.isStale(now: now) ? words.staleSuffix : "",
                ]))
            } else {
                lines.append(words.unavailable)
            }
            if let conversion, let unit {
                lines.append(fill(words.amountHeader, ["UNIT": unit.rawValue]))
                lines.append(fill(words.sats, ["SATS": displaySats(conversion.sats)]) + (conversion.roundedToSat ? words.roundedNote : ""))
                lines.append(fill(words.bsv, ["BSV": displayBSV(conversion.bsv), "BSV_EXACT": exact(conversion.bsv)]))
                if let usd = conversion.usd {
                    lines.append(fill(words.usd, ["USD": displayUSD(usd), "USD_EXACT": exact(usd)]))
                } else {
                    lines.append(words.usdUnavailable)
                }
            }
            return lines.joined(separator: "\n")
        } catch let failure as Failure {
            return words.refusedPrefix + (failure.errorDescription ?? failure.label)
        } catch {
            preconditionFailure("OrdiMoney: \(error)")
        }
    }
}
