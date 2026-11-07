// swift-tools-version:5.9
// Sentry for Sayd's Mac app (crash reports, Sayd/CrashReports.swift). A local copy of sentry-cocoa 9.33.0's "Sentry"
// product, macOS only: the prebuilt static Sentry.xcframework from the official release (Sentry.xcframework.zip,
// checksum ede8d9a33a43f70d33e2f24752a681dc9dcb4a7b6245bd6bca2fa7b30e2c63f5, only its macOS slice kept) and the
// small SentryCppHelper target, exactly as in sentry-cocoa's own Package.swift. Used instead of the GitHub package
// because cloning sentry-cocoa (about 145 MB with the framework) kept failing on a slow connection.
// To update: download the new release's Sentry.xcframework.zip, keep macos-arm64_arm64e_x86_64 and trim Info.plist
// to that one library, and copy Sources/SentryCppHelper from the same tag. MIT licence: LICENSE.md.
import PackageDescription

let package = Package(
    name: "SentryMac",
    platforms: [.macOS(.v11)],
    products: [
        .library(name: "Sentry", targets: ["Sentry", "SentryCppHelper"]),
    ],
    targets: [
        .binaryTarget(name: "Sentry", path: "Sentry.xcframework"),
        .target(
            name: "SentryCppHelper",
            path: "Sources/SentryCppHelper",
            linkerSettings: [.linkedLibrary("c++")]
        ),
    ]
)
