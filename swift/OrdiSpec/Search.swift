import Foundation

extension OrdiSpec {
    /// `query` ranked against each method's name, keywords and doc, as `@cloudflare/codemode`
    /// `connectors/search.ts` scores them (the app's `CodeModeCatalog.search`); an empty query lists
    /// every method by name. `isOn` says whether a gate is open now, and a closed one is marked.
    public static func searchCatalog(_ query: String, platform: Platform, isOn: (Gate) -> Bool) -> String {
        let methods = catalog.methods(for: platform)
        let search = limits.search
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            let names = methods.map { "\($0.name): \($0.doc)" + (isOn($0.gate) ? "" : offNote(for: $0.gate)) }
            return truncateText(names.joined(separator: "\n"), maxChars: search.emptyQueryMaxChars)
        }
        let phrase = normalized(trimmed)
        let tokens = tokenize(trimmed)
        let weights = [search.weights["name"], search.weights["keywords"], search.weights["doc"]].map { weight -> Int in
            guard let weight else { preconditionFailure("OrdiSpec: limits.search.weights is incomplete") }
            return weight
        }
        let ranked = methods.compactMap { method -> (Catalog.Method, Int)? in
            var score = 0
            var matched = Set<String>()
            for (field, weight) in zip([method.name, method.keywords.joined(separator: " "), method.doc], weights) {
                let result = scoreField(phrase, tokens, field, weight)
                score += result.score
                matched.formUnion(result.matched)
            }
            // At least half the query's words must match somewhere.
            guard score > 0, matched.count * 2 >= tokens.count else { return nil }
            return (method, score)
        }
        .sorted { $0.1 != $1.1 ? $0.1 > $1.1 : $0.0.name < $1.0.name }
        .prefix(search.limit)
        guard !ranked.isEmpty else {
            return "Nothing matched \"\(trimmed.prefix(80))\". Methods: " + methods.map(\.name).joined(separator: ", ")
        }
        let entries = ranked.map { method, _ in
            "\(method.signature)\n  // \(method.doc)" + (isOn(method.gate) ? "" : "\n  //" + offNote(for: method.gate))
        }
        return truncateText(entries.joined(separator: "\n"), maxChars: search.maxChars)
    }

    public static func offNote(for gate: Gate) -> String {
        gate == .webTools ? limits.search.webOffNote : limits.search.offNote
    }

    /// Plain text cut to `maxChars`, with a note saying how much was left out.
    public static func truncateText(_ text: String, maxChars: Int) -> String {
        guard text.count > maxChars else { return text }
        return String(text.prefix(maxChars))
            + "\n\n\(limits.truncate.marker)\nThe answer was about \(text.count / 4) tokens (limit \(maxChars / 4)). Return less: filter in your code."
    }

    private static func normalized(_ text: String) -> String {
        var spaced = ""
        var previous: Character?
        for character in text {
            // camelCase splits into words, as Cloudflare's search does.
            if let previous, previous.isLowercase || previous.isNumber, character.isUppercase { spaced.append(" ") }
            spaced.append(character)
            previous = character
        }
        let separators = CharacterSet(charactersIn: "_./:-")
        return spaced.unicodeScalars.map { separators.contains($0) ? " " : String($0) }.joined()
            .lowercased().trimmingCharacters(in: .whitespaces)
    }

    private static func tokenize(_ text: String) -> [String] {
        normalized(text).split { !$0.isLetter && !$0.isNumber }.map(String.init)
    }

    private static func scoreField(_ phrase: String, _ tokens: [String], _ field: String, _ weight: Int) -> (score: Int, matched: Set<String>) {
        let raw = normalized(field)
        let words = tokenize(field)
        var score = 0
        var matched = Set<String>()
        if !phrase.isEmpty {
            if raw == phrase { score += weight * 14 }
            else if raw.hasPrefix(phrase) { score += weight * 9 }
            else if raw.contains(phrase) { score += weight * 6 }
        }
        for token in tokens {
            if words.contains(token) {
                score += weight * 4
                matched.insert(token)
            } else if words.contains(where: { $0.hasPrefix(token) || token.hasPrefix($0) }) {
                score += weight * 2
                matched.insert(token)
            } else if raw.contains(token) {
                score += weight
                matched.insert(token)
            }
        }
        return (score, matched)
    }
}
