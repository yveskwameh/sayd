import AVFoundation
import SwiftUI
import Combine

/// "Find my safe music level": works out how loud music can play on this output while you talk,
/// without the mic picking it up.
///
/// 1. One second of quiet, to hear the room.
/// 2. You talk for a few seconds, so Sayd knows how loud your voice is in your mic.
/// 3. Sayd plays a test sound (pink noise, which is close to music) and steps the volume down,
///    16 bars, 14, 12 and so on. At each step it listens to how much reaches the mic.
/// 4. The safe level is the loudest step where the test sound is at least 20 dB quieter than your voice
///    (about a quarter as loud), or no louder than the room itself.
///
/// The level is saved for this output device and your volume is put back. It takes about 10 seconds.
@MainActor
final class SafeLevelFinder: ObservableObject {
    enum Stage: Equatable {
        case idle
        case quiet
        case voice
        case music(Int)
        case done(String)
        case failed(String)
    }

    @Published private(set) var stage: Stage = .idle

    private let recorder = AudioRecorder()
    private let log = LevelLog()
    private var engine: AVAudioEngine?
    private var job: Task<Void, Never>?
    private var restore: (OutputDevice, Float)?

    /// How much quieter than your voice the music has to be in the mic.
    private let gapDB: Float = 20
    private let steps = [16, 14, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]

    var isRunning: Bool {
        switch stage {
        case .quiet, .voice, .music: return true
        default: return false
        }
    }

    func start() {
        guard !isRunning else { return }
        job = Task { await run() }
    }

    func stop() {
        job?.cancel()
        finish()
        stage = .idle
    }

    private func run() async {
        guard let device = OutputDevice.current() else { return fail("Sayd can't find a sound output.") }
        guard !OtherAudio.isPlaying() else { return fail("Pause your music or video first, then try again.") }
        guard let startVolume = device.volume else {
            return fail("macOS doesn't let apps change the volume of \(device.name). Try Pause or Mute instead.")
        }

        let micUID = UserDefaults.standard.string(forKey: "microphoneUID")
        let stream: AsyncStream<AVAudioPCMBuffer>
        do {
            stream = try recorder.start(device: AudioDevices.resolve(uid: micUID))
        } catch {
            return fail("Sayd couldn't start the microphone.")
        }
        let log = self.log
        log.reset()
        Task.detached { for await buffer in stream { log.add(Self.rms(buffer)) } }

        // Let the mic settle.
        guard await pause(0.6) else { return }

        stage = .quiet
        guard let room = await listen(1.0, loudest: false) else { return }

        stage = .voice
        guard let voice = await listen(3.0, loudest: true) else { return }
        guard voice > room + 10 else {
            return fail("Sayd didn't hear you. Try again and talk at your normal volume.")
        }

        restore = (device, startVolume)
        guard startTestSound() else { return fail("Sayd couldn't play the test sound.") }

        var safeBars = 1
        for bars in steps {
            stage = .music(bars)
            device.setVolume(Float(bars) / 16)
            guard await pause(0.3) else { return }
            guard let heard = await listen(0.5, loudest: false) else { return }
            let quietEnough = heard <= voice - gapDB || heard <= room + 3
            debugLog("Sayd level test: \(bars) bars, mic hears \(heard) dB, voice \(voice) dB, room \(room) dB, safe \(quietEnough)")
            if quietEnough {
                safeBars = bars
                break
            }
        }

        finish()
        AudioDucker.setSafeLevel(Float(safeBars) / 16, for: device.uid)
        if safeBars == 1 {
            stage = .done("Your mic picks up even quiet sound on \(device.name), so Sayd will drop music to 1 bar. Mute may suit this speaker better.")
        } else {
            stage = .done("Done. While you talk, music on \(device.name) drops to \(safeBars) of 16 bars.")
        }
    }

    private func fail(_ message: String) {
        finish()
        stage = .failed(message)
    }

    /// Stops the test sound and the mic, and puts the volume back.
    private func finish() {
        engine?.stop()
        engine = nil
        recorder.stop()
        if let saved = restore {
            saved.0.setVolume(saved.1)
            restore = nil
        }
    }

    // MARK: Listening

    /// Waits, and returns false if the test was stopped.
    private func pause(_ seconds: Double) async -> Bool {
        try? await Task.sleep(for: .seconds(seconds))
        return !Task.isCancelled
    }

    /// The mic level over the next few seconds, in dB. `loudest` takes the loud end (for speech), otherwise the middle.
    private func listen(_ seconds: Double, loudest: Bool) async -> Float? {
        let from = Date()
        guard await pause(seconds) else { return nil }
        let values = log.values(since: from).sorted()
        guard !values.isEmpty else { return -120 }
        let index = loudest ? Int(Double(values.count - 1) * 0.9) : values.count / 2
        return values[index]
    }

    nonisolated private static func rms(_ buffer: AVAudioPCMBuffer) -> Float {
        guard let data = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return -120 }
        var sum: Float = 0
        for i in 0..<Int(buffer.frameLength) { sum += data[i] * data[i] }
        let rms = (sum / Float(buffer.frameLength)).squareRoot()
        return 20 * log10(max(rms, 0.000_001))
    }

    // MARK: The test sound

    /// Pink noise at about the loudness of a normal song, looping until the test ends.
    private func startTestSound() -> Bool {
        let engine = AVAudioEngine()
        let player = AVAudioPlayerNode()
        engine.attach(player)
        let format = engine.mainMixerNode.outputFormat(forBus: 0)
        guard format.sampleRate > 0,
              let mono = AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: 1),
              let buffer = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: AVAudioFrameCount(format.sampleRate * 2)),
              let samples = buffer.floatChannelData?[0] else { return false }
        buffer.frameLength = buffer.frameCapacity

        // Paul Kellet's pink noise filter, scaled to roughly -16 dB, close to mastered music.
        var b0: Float = 0, b1: Float = 0, b2: Float = 0, b3: Float = 0, b4: Float = 0, b5: Float = 0, b6: Float = 0
        for i in 0..<Int(buffer.frameLength) {
            let white = Float.random(in: -1...1)
            b0 = 0.99886 * b0 + white * 0.0555179
            b1 = 0.99332 * b1 + white * 0.0750759
            b2 = 0.96900 * b2 + white * 0.1538520
            b3 = 0.86650 * b3 + white * 0.3104856
            b4 = 0.55000 * b4 + white * 0.5329522
            b5 = -0.7616 * b5 - white * 0.0168980
            samples[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05
            b6 = white * 0.115926
        }

        engine.connect(player, to: engine.mainMixerNode, format: mono)
        do { try engine.start() } catch { return false }
        player.scheduleBuffer(buffer, at: nil, options: .loops)
        player.play()
        self.engine = engine
        return true
    }
}

/// Mic levels collected from the audio thread, read on the main thread.
final class LevelLog: @unchecked Sendable {
    private var items: [(Date, Float)] = []
    private let lock = NSLock()

    func reset() { lock.withLock { items.removeAll() } }
    func add(_ value: Float) { lock.withLock { items.append((Date(), value)) } }
    func values(since date: Date) -> [Float] {
        lock.withLock { items.filter { $0.0 >= date }.map(\.1) }
    }
}

// MARK: - The settings row

/// Shows the saved safe level for the output playing right now, and runs the test.
struct SafeLevelRow: View {
    @StateObject private var finder = SafeLevelFinder()
    @State private var device: OutputDevice? = OutputDevice.current()
    @State private var saved: Float?
    private let tick = Timer.publish(every: 2, on: .main, in: .common).autoconnect()

    var body: some View {
        SettingRow(icon: "hi-target", title: "Safe music level", sub: line, divider: false) {
            if finder.isRunning {
                Button("Stop") { finder.stop() }.buttonStyle(SecondaryButton())
            } else {
                Button(saved == nil ? "Find my level" : "Test again") { finder.start() }
                    .buttonStyle(PrimaryButton())
                    .disabled(device == nil)
            }
        }
        .onAppear(perform: refresh)
        .onReceive(tick) { _ in refresh() }
        .onChange(of: finder.stage) { _, _ in refresh() }
        .onDisappear { if finder.isRunning { finder.stop() } }
    }

    private var line: String {
        switch finder.stage {
        case .quiet: return "Stay quiet for a second…"
        case .voice: return "Now talk normally for 3 seconds, for example \"This is how I sound when I dictate.\""
        case .music(let bars): return "Playing a test sound at \(bars) of 16 bars and listening…"
        case .done(let text), .failed(let text): return text
        case .idle:
            let name = device?.name ?? "this output"
            if let saved { return "Auto: music on \(name) drops to \(Int((saved * 16).rounded())) of 16 bars while you talk. Sayd keeps fine-tuning this as you dictate." }
            return "Auto: Sayd learns the right level for \(name) from your first dictation with music playing. No test needed."
        }
    }

    private func refresh() {
        device = OutputDevice.current()
        saved = device.flatMap { AudioDucker.safeLevel(for: $0.uid) }
    }
}
