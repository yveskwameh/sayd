// swift-tools-version:5.9
// Sparkle for Sayd's Mac app (updates, Sayd/Updates.swift). A local copy of Sparkle 2.10.1, the same way Sentry is
// vendored (Vendor/SentryMac): the official Sparkle-for-Swift-Package-Manager.zip from the 2.10.1 release, checksum
// 4c2e48a3e50ebcc2c88a58a4c7264a1a99c3c31857ce754357afb9cdb323022a (matches Sparkle's own Package.swift at tag
// 2.10.1), unzipped. bin/ holds Sparkle's tools from Sparkle-2.10.1.tar.xz: generate_keys (once, makes the signing key
// in your Keychain), sign_update and generate_appcast (scripts/publish-mac-update.sh uses them).
// To update: download both files from the new release, check the checksum against its Package.swift, replace these.
// MIT licence: LICENSE.
import PackageDescription

let package = Package(
    name: "Sparkle",
    platforms: [.macOS(.v12)],
    products: [
        .library(name: "Sparkle", targets: ["Sparkle"]),
    ],
    targets: [
        .binaryTarget(name: "Sparkle", path: "Sparkle.xcframework"),
    ]
)
