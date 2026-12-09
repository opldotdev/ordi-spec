import CryptoKit
import Foundation
import XCTest
@testable import OrdiSpec

/// The same vectors `bun test` runs: the prompt digests, search, money and the worker script.
final class OrdiSpecTests: XCTestCase {
    /// The repository's root, for the vectors (kept out of the bundle).
    private static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    private func vectors(_ path: String) throws -> Any {
        try JSONSerialization.jsonObject(with: Data(contentsOf: Self.root.appendingPathComponent("spec/vectors/\(path)")))
    }

    private func sha256(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private let iso: ISO8601DateFormatter = ISO8601DateFormatter()

    private let gateSets: [String: (OrdiSpec.Gate) -> Bool] = [
        "allOn": { _ in true },
        "sharingOff": { $0 == .always || $0 == .webTools },
        "webOff": { $0 != .webTools },
        "allOff": { $0 == .always },
    ]

    func test_everyFileLoads() {
        XCTAssertEqual(OrdiSpec.catalog.methods.count, 19)
        XCTAssertEqual(OrdiSpec.catalog.methods(for: .web).count, 16)
        XCTAssertEqual(OrdiSpec.tools.order, OrdiSpec.tools.tools.map(\.name))
        XCTAssertEqual(OrdiSpec.limits.sandbox.maxCalls, 25)
        XCTAssertEqual(OrdiSpec.consent["limit"]?["defaultSats"]?.number, 10_000_000)
        XCTAssertEqual(OrdiSpec.words["empty"]?["title"]?.string, "What can Ordi do for you?")
    }

    func test_promptDigests() {
        XCTAssertEqual(OrdiSpec.prompt.version, "v7")
        XCTAssertEqual(sha256(OrdiSpec.pinnedPrompt(platform: .ios)), OrdiSpec.prompt.pinned.digests["ios"])
        XCTAssertEqual(sha256(OrdiSpec.pinnedPrompt(platform: .web)), OrdiSpec.prompt.pinned.digests["web"])
    }

    func test_everyIOSPromptCombinationMatchesTheApp() throws {
        let list = try XCTUnwrap(vectors("prompt.ios.json") as? [[String: Any]])
        XCTAssertEqual(list.count, 64)
        for v in list {
            let text = OrdiSpec.renderPrompt(
                platform: .ios, chain: v["chain"] as? String == "test" ? .test : .main,
                allowedPaths: try XCTUnwrap(v["paths"] as? [String]), maxBytes: 900_000, softLimitBytes: 100_000,
                inscriptionList: try XCTUnwrap(v["inscriptionList"] as? Bool), walletReads: try XCTUnwrap(v["walletReads"] as? Bool),
                webTools: try XCTUnwrap(v["webTools"] as? Bool)
            )
            XCTAssertEqual(sha256(text), v["sha256"] as? String)
        }
    }

    func test_searchVectors() throws {
        for platform in OrdiSpec.Platform.allCases {
            let list = try XCTUnwrap(vectors("search.\(platform.rawValue).json") as? [[String: Any]])
            XCTAssertGreaterThan(list.count, 50)
            for v in list {
                let query = try XCTUnwrap(v["query"] as? String)
                let isOn = try XCTUnwrap(gateSets[try XCTUnwrap(v["gates"] as? String)])
                XCTAssertEqual(OrdiSpec.searchCatalog(query, platform: platform, isOn: isOn), v["text"] as? String, "\(platform) \"\(query)\"")
            }
        }
    }

    func test_moneyConversions() throws {
        let money = try XCTUnwrap(vectors("money.json") as? [String: Any])
        let fetched = try XCTUnwrap(iso.date(from: "2025-12-09T17:00:00Z"))
        for v in try XCTUnwrap(money["conversions"] as? [[String: Any]]) {
            let amount = try XCTUnwrap(v["amount"] as? String)
            let unitName = try XCTUnwrap(v["unit"] as? String)
            let label = "\(amount) \(unitName) at \(v["usdPerBsv"] ?? "none")"
            guard let unit = OrdiMoney.Unit(name: unitName) else {
                XCTAssertEqual(v["error"] as? String, "unknown unit", label)
                continue
            }
            let quote = (v["usdPerBsv"] as? String).flatMap { OrdiMoney.Quote(usdPerBSV: $0, fetchedAt: fetched) }
            do {
                let c = try OrdiMoney.convert(amount, unit: unit, quote: quote)
                let want = try XCTUnwrap(v["result"] as? [String: Any], label)
                XCTAssertEqual(String(c.sats), want["sats"] as? String, label)
                XCTAssertEqual(OrdiMoney.exact(c.bsv), want["bsv"] as? String, label)
                XCTAssertEqual(c.usd.map(OrdiMoney.exact), want["usd"] as? String, label)
                XCTAssertEqual(c.roundedToSat, want["roundedToSat"] as? Bool, label)
                XCTAssertEqual(OrdiMoney.displaySats(c.sats), want["displaySats"] as? String, label)
                XCTAssertEqual(OrdiMoney.displayBSV(c.bsv), want["displayBsv"] as? String, label)
                XCTAssertEqual(c.usd.map(OrdiMoney.displayUSD), want["displayUsd"] as? String, label)
            } catch let failure as OrdiMoney.Failure {
                XCTAssertEqual(failure.label, v["error"] as? String, label)
                XCTAssertEqual(failure.errorDescription, v["message"] as? String, label)
            }
        }
    }

    func test_moneyContextLinesAndAnswers() throws {
        let money = try XCTUnwrap(vectors("money.json") as? [String: Any])
        for v in try XCTUnwrap(money["contextLines"] as? [[String: Any]]) {
            let fetched = try XCTUnwrap(iso.date(from: try XCTUnwrap(v["fetchedAt"] as? String)))
            let now = try XCTUnwrap(iso.date(from: try XCTUnwrap(v["now"] as? String)))
            let quote = (v["usdPerBsv"] as? String).flatMap { OrdiMoney.Quote(usdPerBSV: $0, fetchedAt: fetched) }
            let chain: OrdiSpec.Chain = v["chain"] as? String == "test" ? .test : .main
            XCTAssertEqual(OrdiMoney.contextLine(quote: quote, chain: chain, now: now), v["line"] as? String)
        }
        for v in try XCTUnwrap(money["answers"] as? [[String: Any]]) {
            let fetched = try XCTUnwrap(iso.date(from: try XCTUnwrap(v["fetchedAt"] as? String)))
            let now = try XCTUnwrap(iso.date(from: try XCTUnwrap(v["now"] as? String)))
            let quote = (v["usdPerBsv"] as? String).flatMap { OrdiMoney.Quote(usdPerBSV: $0, fetchedAt: fetched) }
            XCTAssertEqual(
                OrdiMoney.answer(amount: v["amount"] as? String, unitName: v["unit"] as? String, quote: quote, now: now),
                v["text"] as? String
            )
        }
    }

    func test_workerScriptDigests() {
        XCTAssertEqual(sha256(OrdiSpec.workerScript(platform: .ios)), OrdiSpec.worker.digests["ios"])
        XCTAssertEqual(sha256(OrdiSpec.workerScript(platform: .web)), OrdiSpec.worker.digests["web"])
    }

    func test_walletRunListsThePlatformsMethods() throws {
        let run = try XCTUnwrap(OrdiSpec.tools.tool("wallet_run"))
        XCTAssertTrue(OrdiSpec.toolDescription(run, platform: .ios).contains("wallet.diagnose"))
        XCTAssertFalse(OrdiSpec.toolDescription(run, platform: .web).contains("wallet.diagnose"))
        XCTAssertFalse(OrdiSpec.toolDescription(run, platform: .web).contains("{{"))
    }

    func test_aQuoteNeedsAPlainDecimalRate() {
        XCTAssertNil(OrdiMoney.Quote(usdPerBSV: "12oops", fetchedAt: .now))
        XCTAssertNil(OrdiMoney.Quote(usdPerBSV: "0", fetchedAt: .now))
        XCTAssertNil(OrdiMoney.Quote(usdPerBSV: "-1", fetchedAt: .now))
        XCTAssertNotNil(OrdiMoney.Quote(usdPerBSV: "52.31", fetchedAt: .now))
    }
}
