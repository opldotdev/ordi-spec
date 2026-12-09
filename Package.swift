// swift-tools-version: 5.9
import PackageDescription

// The spec files under spec/ are the package's resources; swift/OrdiSpec loads them. The test
// vectors stay out of the bundle: the tests read them from the checkout.
let package = Package(
    name: "OrdiSpec",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "OrdiSpec", targets: ["OrdiSpec"]),
    ],
    targets: [
        .target(
            name: "OrdiSpec",
            path: ".",
            exclude: [
                "README.md", "package.json", "bun.lock", "tsconfig.json",
                "src", "test", "scripts", "swift/Tests", "spec/vectors", "node_modules",
            ],
            sources: ["swift/OrdiSpec"],
            resources: [
                .copy("spec/catalog.json"),
                .copy("spec/tools.json"),
                .copy("spec/prompt.json"),
                .copy("spec/prompt.md"),
                .copy("spec/limits.json"),
                .copy("spec/consent.json"),
                .copy("spec/words.json"),
                .copy("spec/money.json"),
                .copy("spec/sandbox/worker.js"),
                .copy("spec/sandbox/worker.json"),
            ]
        ),
        .testTarget(
            name: "OrdiSpecTests",
            dependencies: ["OrdiSpec"],
            path: "swift/Tests/OrdiSpecTests"
        ),
    ]
)
