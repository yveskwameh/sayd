import Combine
import Foundation
import HuggingFace
import MLXLLM
import MLXLMCommon
import Tokenizers

/// Runs Qwen on your Mac with Apple's MLX engine.
/// Used for the AI writing styles when Apple's own AI isn't available (for example on China-market Macs).
/// The model downloads once from Hugging Face (free), then works offline.
@MainActor
final class QwenEngine: ObservableObject {
    enum Status: Equatable {
        case notDownloaded
        case downloading(Double)   // 0...1
        case loading
        case ready
        case failed(String)
    }

    /// Two sizes: a light one for older or busy Macs, and a smarter one that follows instructions better.
    enum Size: String, CaseIterable, Identifiable {
        case fast
        case best

        var id: String { rawValue }

        var title: String {
            switch self {
            case .fast: return "Fast (Qwen 3.5 2B, 1.6 GB)"
            case .best: return "Best quality (Qwen 3.5 4B, 3 GB)"
            }
        }

        var downloadSize: String {
            switch self {
            case .fast: return "1.6 GB"
            case .best: return "3 GB"
            }
        }

        var configuration: ModelConfiguration {
            switch self {
            case .fast:
                return LLMRegistry.qwen3_5_2b_4bit
            case .best:
                return ModelConfiguration(
                    id: "mlx-community/Qwen3.5-4B-MLX-4bit",
                    extraEOSTokens: ["<|im_end|>"]
                )
            }
        }

        /// Rough speed factor, used to give the bigger model more time.
        var slowness: Double { self == .best ? 2.0 : 1.0 }

        fileprivate var downloadedKey: String {
            // The 2B model was saved under the old key before sizes existed.
            self == .fast ? "qwenDownloaded" : "qwenDownloaded.best"
        }
    }

    @Published private(set) var status: Status
    /// Which Qwen to use. Switching frees the old one from memory.
    @Published var size: Size = Size(rawValue: UserDefaults.standard.string(forKey: "qwenSize") ?? "") ?? .best {
        didSet {
            guard size != oldValue else { return }
            UserDefaults.standard.set(size.rawValue, forKey: "qwenSize")
            container = nil
            status = .notDownloaded
        }
    }
    private var container: ModelContainer?
    private var unloadTimer: Timer?

    init() {
        status = .notDownloaded
    }

    var downloadSize: String { size.downloadSize }
    var isDownloaded: Bool { UserDefaults.standard.bool(forKey: size.downloadedKey) }
    var isReady: Bool { container != nil }

    var statusText: String {
        switch status {
        case .notDownloaded: return isDownloaded ? "downloaded, loads when needed" : "not downloaded"
        case .downloading(let fraction): return "downloading \(Int(fraction * 100))%"
        case .loading: return "loading…"
        case .ready: return "ready"
        case .failed(let message): return message
        }
    }

    /// Downloads the model if needed and loads it into memory.
    /// Safe to call many times; it only does the work once.
    func load() async {
        if container != nil { scheduleUnload(); return }
        if status == .loading { return }
        if case .downloading = status { return }

        status = isDownloaded ? .loading : .downloading(0)
        let size = self.size
        do {
            let loaded = try await LLMModelFactory.shared.loadContainer(
                from: HubDownloader(),
                using: HubTokenizerLoader(),
                configuration: size.configuration
            ) { progress in
                let fraction = progress.fractionCompleted
                Task { @MainActor [weak self] in
                    guard let self, case .downloading = self.status else { return }
                    self.status = fraction >= 0.999 ? .loading : .downloading(fraction)
                }
            }
            UserDefaults.standard.set(true, forKey: size.downloadedKey)
            // You may have switched size while it was downloading.
            guard size == self.size else { status = .notDownloaded; return }
            container = loaded
            status = .ready
            scheduleUnload()
            debugLog("Sayd: Qwen is ready")
        } catch {
            debugLog("Sayd: Qwen failed to load:", error)
            status = .failed("couldn't download. Check your internet and try again")
        }
    }

    /// Rewrites text with Qwen. Assumes `load()` has finished.
    func respond(instructions: String, prompt: String, maxTokens: Int) async throws -> String {
        guard let container else { throw AIWriter.Failure.unavailable }
        scheduleUnload()
        let session = ChatSession(
            container,
            instructions: instructions,
            generateParameters: GenerateParameters(maxTokens: maxTokens, temperature: 0),
            additionalContext: ["enable_thinking": false]
        )
        let output = try await session.respond(to: prompt)
        return Self.removeThinking(output)
    }

    /// Frees about 2 GB of memory when you haven't dictated for a while.
    private func scheduleUnload() {
        unloadTimer?.invalidate()
        unloadTimer = Timer.scheduledTimer(withTimeInterval: 15 * 60, repeats: false) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.container != nil else { return }
                self.container = nil
                self.status = .notDownloaded
                debugLog("Sayd: Qwen unloaded to save memory")
            }
        }
    }

    /// Some Qwen versions still write a <think>…</think> block. Drop it.
    private static func removeThinking(_ text: String) -> String {
        var result = text
        while let start = result.range(of: "<think>") {
            if let end = result.range(of: "</think>", range: start.upperBound..<result.endIndex) {
                result.removeSubrange(start.lowerBound..<end.upperBound)
            } else {
                result.removeSubrange(start.lowerBound..<result.endIndex)
            }
        }
        return result.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
