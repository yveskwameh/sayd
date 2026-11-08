import AppKit
import Combine
import Sparkle
import SwiftUI

/// Keeps Sayd up to date by itself (Sparkle 2, Vendor/Sparkle), the Mac side of the Windows app's Updates.cs.
/// Updates are checked a quarter of a minute after Sayd opens and then every four hours, download quietly, and install
/// with Restart to update (about two seconds), or by themselves the next time you quit Sayd.
/// Next to the appcast sits update.json, written when a release is published (scripts/publish-mac-update.sh):
///   "important": a version. Copies older than it show the update more clearly (the pill, a highlighted card).
///   "minimum":   a version. Copies older than it can't dictate until they update (a broken build, or a server change).
/// Updates are off until the public signing key is in Info.plist (SUPublicEDKey, from Vendor/Sparkle/bin/generate_keys),
/// and in Debug builds from Xcode, which say so instead.
@MainActor
final class Updates: NSObject, ObservableObject, SPUUpdaterDelegate {
    static let shared = Updates()

    /// Where the releases live: Cloudflare R2 (bucket sayd-downloads, folder mac) behind download.getsayd.xyz.
    static let feed = "https://download.getsayd.xyz/mac"

    enum State: Equatable { case idle, checking, downloading, ready, upToDate, failed, notInstalled }

    @Published private(set) var now: State = .idle
    /// The version waiting to be installed, like "1.0.4".
    @Published private(set) var newVersion: String?
    /// What's new, from the appcast (plain text, first lines only).
    @Published private(set) var notes = ""
    /// This copy is older than the last important release.
    @Published private(set) var important = false
    /// This copy is older than the minimum: dictation waits until it updates.
    @Published private(set) var required = false

    /// Called when an important update is ready, so the pill can say so (AppState).
    var onImportantReady: (() -> Void)?

    private var controller: SPUStandardUpdaterController?
    private var installNow: (() -> Void)?
    private var manualCheck = false

    /// This copy's version, like "1.0.4".
    static var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0" }

    /// True when this build can update itself: a release build with the public signing key in Info.plist.
    private static var configured: Bool {
        #if DEBUG
        return false
        #else
        let key = Bundle.main.infoDictionary?["SUPublicEDKey"] as? String ?? ""
        return !key.trimmingCharacters(in: .whitespaces).isEmpty
        #endif
    }

    func start() {
        guard Self.configured else { now = .notInstalled; return }
        let controller = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil)
        controller.updater.automaticallyChecksForUpdates = true
        controller.updater.automaticallyDownloadsUpdates = true
        controller.updater.updateCheckInterval = 4 * 60 * 60
        controller.startUpdater()
        self.controller = controller
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in self?.check() }
    }

    /// Looks for a new version and downloads it. manual: the person asked (Settings), so "Up to date" is shown.
    func check(manual: Bool = false) {
        guard let controller else { now = .notInstalled; return }
        if now == .ready { return }
        manualCheck = manual
        Task { await readFlags() }
        guard controller.updater.canCheckForUpdates else { return }
        now = .checking
        controller.updater.checkForUpdatesInBackground()
    }

    /// Installs the downloaded update and opens Sayd again, about two seconds.
    func restart() {
        guard let installNow else { return }
        AudioDucker.shared.end()
        installNow()
    }

    /// One line for Settings and the menu bar panel.
    var statusLine: String {
        switch now {
        case .checking: return "Checking for updates..."
        case .downloading: return "Downloading Sayd \(newVersion ?? "")..."
        case .ready: return "Sayd \(newVersion ?? "") is ready. Restart to update"
        case .upToDate: return "Sayd is up to date"
        case .failed: return "Couldn't check for updates. Try again later"
        case .notInstalled: return "Updates work in the downloaded app"
        case .idle: return "Sayd checks for updates by itself"
        }
    }

    /// The card on Home and in the menu bar panel shows when there's something to do.
    var cardVisible: Bool { now == .ready || required || (important && now == .downloading) }

    // MARK: Sparkle

    nonisolated func updater(_ updater: SPUUpdater, didFindValidUpdate item: SUAppcastItem) {
        let version = item.displayVersionString
        let text = Self.summary(item.itemDescription ?? "")
        Task { @MainActor in
            self.newVersion = version
            self.notes = text
            if self.now != .ready { self.now = .downloading }
        }
    }

    nonisolated func updaterDidNotFindUpdate(_ updater: SPUUpdater) {
        Task { @MainActor in if self.now != .ready { self.now = .upToDate } }
    }

    nonisolated func updater(_ updater: SPUUpdater, failedToDownloadUpdate item: SUAppcastItem, error: Error) {
        Task { @MainActor in self.now = .failed }
    }

    nonisolated func updater(_ updater: SPUUpdater, didAbortWithError error: Error) {
        let none = (error as NSError).code == Int(SUError.noUpdateError.rawValue)
        Task { @MainActor in
            guard self.now != .ready else { return }
            self.now = none ? .upToDate : .failed
        }
    }

    /// The update is downloaded. Sayd takes over installing it: Restart to update, or quitting Sayd.
    nonisolated func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit item: SUAppcastItem,
                             immediateInstallationBlock immediateInstallHandler: @escaping () -> Void) -> Bool {
        let version = item.displayVersionString
        Task { @MainActor in
            self.installNow = immediateInstallHandler
            self.newVersion = version
            self.now = .ready
            if self.important { self.onImportantReady?() }
        }
        return true
    }

    // MARK: update.json

    private func readFlags() async {
        guard let url = URL(string: "\(Self.feed)/update.json") else { return }
        do {
            // No cache-busting: Cloudflare's cache answers this (refreshed every 5 minutes), like Windows.
            let (data, _) = try await URLSession.shared.data(from: url)
            let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            let flag = { (key: String) -> String? in (json?[key] as? String).flatMap { $0.isEmpty ? nil : $0 } }
            required = flag("minimum").map { Self.older(Self.version, than: $0) } ?? false
            important = required || (flag("important").map { Self.older(Self.version, than: $0) } ?? false)
        } catch {
            // Missing or unreadable: nothing is important or required.
        }
    }

    /// "1.0.4" against "1.1": number by number.
    static func older(_ mine: String, than other: String) -> Bool {
        let a = mine.split(separator: ".").map { Int($0) ?? 0 }
        let b = other.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(a.count, b.count) {
            let x = i < a.count ? a[i] : 0, y = i < b.count ? b[i] : 0
            if x != y { return x < y }
        }
        return false
    }

    /// The first couple of lines of the release notes, without HTML or markdown marks.
    nonisolated private static func summary(_ html: String) -> String {
        let plain = html.replacingOccurrences(of: "<[^>]+>", with: "\n", options: .regularExpression)
        let lines = plain.split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "#-* \t")) }
            .filter { !$0.isEmpty }
        let text = lines.prefix(2).joined(separator: " ")
        return text.count > 140 ? String(text.prefix(137)) + "..." : text
    }
}

// MARK: - The update card (Home, and compact in the menu bar panel)

/// "Sayd 1.0.4 is ready" with Restart to update, or the download of an important or required update.
/// The same card as the Windows app's (Controls/Widgets.cs, UpdateCard).
struct UpdateCard: View {
    @ObservedObject var updates = Updates.shared
    var compact = false

    var body: some View {
        let ready = updates.now == .ready
        let strong = updates.important || updates.required
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 12) {
                HugeIcon("hi-download", size: compact ? 15 : 17)
                    .foregroundStyle(strong ? Palette.onAccent : Palette.accentText)
                    .frame(width: compact ? 30 : 36, height: compact ? 30 : 36)
                    .background(RoundedRectangle(cornerRadius: compact ? 9 : 11).fill(strong ? Palette.accent : Palette.accentSoft))
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.geist(compact ? 13 : 14, .semibold)).foregroundStyle(Palette.ink)
                    Text(sub).font(.geist(compact ? 11.5 : 12)).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if ready && !compact {
                    Spacer(minLength: 12)
                    restartButton
                }
            }
            if ready && compact {
                restartButton.frame(maxWidth: .infinity)
            } else if !ready {
                ProgressStripe().frame(height: 4)
            }
        }
        .padding(compact ? 12 : 16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: compact ? 12 : 16).fill(strong ? Palette.accentSoft : Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: compact ? 12 : 16).strokeBorder(strong ? Palette.accent.opacity(0.5) : Palette.line))
    }

    private var title: String {
        if updates.required { return "Update Sayd to keep dictating" }
        if updates.important { return updates.now == .ready ? "Important update ready" : "Getting an important update" }
        return "Sayd \(updates.newVersion ?? "") is ready"
    }

    private var sub: String {
        if updates.now != .ready { return "Downloading. It installs in about two seconds once it's here." }
        return updates.notes.isEmpty ? "Installs in about two seconds, then Sayd opens again by itself." : updates.notes
    }

    private var restartButton: some View {
        Button { updates.restart() } label: {
            HStack(spacing: 6) {
                HugeIcon("hi-refresh", size: 14)
                Text("Restart to update")
            }
            .frame(maxWidth: compact ? .infinity : nil)
        }
        .buttonStyle(PrimaryButton())
    }
}

/// A thin bar with a stripe moving through it, for a download Sparkle doesn't report progress for.
struct ProgressStripe: View {
    @State private var phase: CGFloat = -0.35
    var body: some View {
        GeometryReader { geo in
            Capsule().fill(Palette.sunken)
                .overlay(alignment: .leading) {
                    Capsule().fill(Palette.accent)
                        .frame(width: geo.size.width * 0.35)
                        .offset(x: geo.size.width * phase)
                }
                .clipShape(Capsule())
        }
        .onAppear {
            withAnimation(.easeInOut(duration: 1.4).repeatForever(autoreverses: false)) { phase = 1 }
        }
    }
}

// MARK: - Update required (can't be closed)

/// This version is too old to work with Sayd's server: a card over the window until the update is installed.
/// It follows the download and ends with Restart to update. The Windows app's Overlays.UpdateRequired.
struct UpdateRequiredSheet: View {
    @ObservedObject var updates = Updates.shared
    @State private var shown = false

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.38 : 0).ignoresSafeArea().contentShape(Rectangle())
            VStack(spacing: 0) {
                HugeIcon("hi-download", size: 30)
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 72, height: 72)
                    .background(Circle().fill(Palette.accentSoft))
                    .padding(.bottom, 16)
                Text("Update Sayd to keep dictating")
                    .font(.serif(26)).tracking(-0.4)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 10)
                Text("This version is too old to work with Sayd's servers. The update is free and takes a few seconds. Your history, words and settings stay.")
                    .font(.geist(14)).foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center).lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 20)
                switch updates.now {
                case .ready:
                    Button("Restart to update") { updates.restart() }.buttonStyle(BigButton(kind: .green))
                case .failed, .upToDate, .idle, .notInstalled:
                    Button("Try again") { updates.check(manual: true) }.buttonStyle(BigButton(kind: .green))
                    Button {
                        if let url = URL(string: "https://getsayd.xyz/download") { NSWorkspace.shared.open(url) }
                    } label: {
                        Text("Or download it from getsayd.xyz")
                            .font(.geist(13, .semibold)).foregroundStyle(Palette.muted)
                            .frame(height: 32).contentShape(Rectangle())
                    }
                    .buttonStyle(.pointer)
                    .padding(.top, 8)
                default:
                    Text("Getting the update...").font(.geist(13, .semibold)).padding(.bottom, 8)
                    ProgressStripe().frame(height: 6)
                }
            }
            .padding(28)
            .frame(width: 420)
            .background(RoundedRectangle(cornerRadius: 22).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Palette.line))
            .shadow(color: .black.opacity(0.3), radius: 40, y: 24)
            .scaleEffect(shown ? 1 : 0.88)
            .offset(y: shown ? 0 : 24)
            .opacity(shown ? 1 : 0)
        }
        .onAppear { withAnimation(.spring(duration: 0.42, bounce: 0.32)) { shown = true } }
    }
}
