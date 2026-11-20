import ActivityKit
import AVFoundation
import Observation
import Speech
import UIKit

/// Sessions, like Wispr (Yves, 20 Nov 2026). Sayd is opened once to start a session: the microphone stays open
/// (iOS can't start it from the background), but nothing is kept until the Sayd keyboard's mic is tapped.
/// Between dictations the audio is dropped as it arrives. A session ends after a quiet time (5, 15 or 60 minutes),
/// from the Lock Screen, or when iOS takes the microphone (a call).
@Observable
@MainActor
final class SessionEngine {
    static let shared = SessionEngine()

    /// off, ready, listening, writing, added, problem (the same words the keyboard reads).
    private(set) var phase = "off"
    private(set) var endsAt = Date()
    var on: Bool { phase != "off" }
    /// Set when the app was opened from the keyboard to start a session, so the session screen shows.
    var showScreen = false

    private let engine = AVAudioEngine()
    private let capture = Capture()
    private var recognizer: SFSpeechRecognizer?
    private var recognition: SFSpeechRecognitionTask?
    private var activity: Activity<SessionActivityAttributes>?
    private var startedAt: Date?
    private var loops: [Task<Void, Never>] = []
    private var levelTask: Task<Void, Never>?
    /// Called after a dictation lands in History, so the app redraws.
    var onSaved: () -> Void = {}

    private init() {
        Bridge.observe(.start) { [weak self] in self?.beginDictation() }
        Bridge.observe(.stop) { [weak self] in self?.finishDictation() }
        Bridge.observe(.cancel) { [weak self] in self?.cancelDictation() }
        Bridge.observe(.end) { [weak self] in self?.end() }
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            let type = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
            if type == .began { Task { @MainActor in self?.end() } }
        }
        // A session never outlives the app: if it was stopped, the keyboard sees no heartbeat and shows Session off.
        write(phase: "off")
    }

    private var minutes: Int { Store.sessionMinutes }

    // MARK: Session

    /// Starts a session. Must be called while Sayd is on screen (iOS only starts the microphone then).
    @discardableResult
    func start() async -> Bool {
        if on { extend(); return true }
        if !Recorder.permitted { guard await Recorder.askPermission() else { return false } }
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
            await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { _ in c.resume() } }
        }
        do {
            let s = AVAudioSession.sharedInstance()
            try s.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetoothHFP])
            try s.setActive(true)
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            capture.prepare(from: format)
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 2048, format: format, block: Self.tap(capture))
            engine.prepare()
            try engine.start()
        } catch {
            return false
        }
        recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
        extend()
        write(phase: "ready")
        startActivity()
        loops = [
            // The heartbeat tells the keyboard the session is alive.
            Task { [weak self] in
                while !Task.isCancelled {
                    Bridge.defaults.set(Date().timeIntervalSince1970, forKey: Bridge.Key.heartbeat)
                    try? await Task.sleep(for: .seconds(2))
                    if self?.on != true { return }
                }
            },
            // The quiet time: no dictation for this long ends the session.
            Task { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(5))
                    guard let self, self.on else { return }
                    if ["ready", "added", "problem"].contains(self.phase), Date() > self.endsAt { self.end() }
                }
            },
        ]
        return true
    }

    /// Ends the session: the microphone closes and the orange dot goes away.
    func end() {
        guard on else { return }
        recognition?.cancel()
        recognition = nil
        capture.stop()
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        loops.forEach { $0.cancel() }
        levelTask?.cancel()
        write(phase: "off")
        Bridge.defaults.set(0, forKey: Bridge.Key.heartbeat)
        let a = activity
        activity = nil
        Task { await a?.end(nil, dismissalPolicy: .immediate) }
    }

    private func extend() {
        endsAt = Date().addingTimeInterval(Double(minutes) * 60)
        Bridge.defaults.set(endsAt.timeIntervalSince1970, forKey: Bridge.Key.endsAt)
    }

    // MARK: One dictation

    private func beginDictation() {
        guard on, phase != "listening", phase != "writing" else { return }
        capture.begin()
        startedAt = Date()
        Bridge.defaults.set(startedAt!.timeIntervalSince1970, forKey: Bridge.Key.startedAt)
        Bridge.defaults.set("", forKey: Bridge.Key.live)
        startLiveWords()
        write(phase: "listening")
        updateActivity()
        levelTask?.cancel()
        levelTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                guard let self, self.phase == "listening" else { return }
                self.updateActivity()
            }
        }
    }

    private func cancelDictation() {
        guard phase == "listening" else { return }
        _ = capture.end()
        recognition?.cancel()
        recognition = nil
        extend()
        write(phase: "ready")
        updateActivity()
    }

    private func finishDictation() {
        guard phase == "listening" else { return }
        let pcm = capture.end()
        recognition?.finish()
        recognition = nil
        let secs = Double(pcm.count) / 16_000
        let request = Bridge.defaults.string(forKey: Bridge.Key.request)
        extend()
        if secs < 0.4 { problem("That was too short. Tap the mic and try again."); return }
        guard Store.token != nil else { problem("Sign in to Sayd again."); return }
        let mode = Store.mode
        write(phase: "writing")
        updateActivity()
        let wav = Recorder.wav(pcm)
        Task {
            do {
                let r = try await Dictation.run(wav, app: nil)
                Store.add(Store.Entry(time: Store.now(), app: nil, mode: r.mode, raw: r.raw, text: r.text,
                                      how: "typed by the Sayd keyboard", engine: r.engine, secs: secs))
                Bridge.defaults.set(r.text, forKey: Bridge.Key.resultText)
                Bridge.defaults.set(r.mode, forKey: Bridge.Key.resultMode)
                Bridge.defaults.set(request, forKey: Bridge.Key.resultFor)
                write(phase: "added")
                onSaved()
            } catch is Dictation.NothingHeard {
                problem("Sayd didn't catch any words. Try again.")
            } catch let e as ApiError {
                problem(e.message)
            } catch {
                Store.saveFailed(wav, Store.Failed(app: nil, mode: mode, reason: "No connection", time: Store.now()))
                onSaved()
                problem("That didn't go through. It's in History for 24 hours, so you can try again.")
            }
            extend()
            updateActivity()
        }
    }

    private func problem(_ message: String) {
        Bridge.defaults.set(message, forKey: Bridge.Key.problem)
        write(phase: "problem")
        updateActivity()
    }

    /// On-device speech for the live words in the keyboard. Whisper still writes the final text.
    private func startLiveWords() {
        recognition?.cancel()
        guard SFSpeechRecognizer.authorizationStatus() == .authorized, let recognizer, recognizer.isAvailable else { return }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        capture.speech = request
        recognition = recognizer.recognitionTask(with: request, resultHandler: Self.liveHandler())
    }

    // Made outside the main actor: the audio thread and the speech recognizer call these on their own threads.
    nonisolated private static func tap(_ capture: Capture) -> AVAudioNodeTapBlock {
        { buffer, _ in capture.take(buffer) }
    }

    nonisolated private static func liveHandler() -> (SFSpeechRecognitionResult?, Error?) -> Void {
        { result, _ in
            guard let text = result?.bestTranscription.formattedString else { return }
            DispatchQueue.main.async {
                Bridge.defaults.set(text, forKey: Bridge.Key.live)
                Bridge.post(.live)
            }
        }
    }

    private func write(phase: String) {
        self.phase = phase
        Bridge.defaults.set(phase, forKey: Bridge.Key.phase)
        Bridge.post(.state)
    }

    // MARK: Live Activity

    private func content() -> SessionActivityAttributes.ContentState {
        let shown = phase == "listening" || phase == "writing" ? phase : "ready"
        return .init(phase: shown, style: Writer.shortTitle(Store.mode), endsAt: endsAt,
                     startedAt: phase == "listening" ? startedAt : nil, levels: capture.levels(12).map(Double.init))
    }

    private func startActivity() {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        activity = try? Activity.request(attributes: SessionActivityAttributes(),
                                         content: .init(state: content(), staleDate: endsAt))
    }

    private func updateActivity() {
        guard let activity else { return }
        let c = content()
        Task { await activity.update(.init(state: c, staleDate: endsAt)) }
    }
}

/// The audio side, called on the audio thread. Keeps samples only between begin() and end(); otherwise drops them.
private final class Capture: @unchecked Sendable {
    private let lock = NSLock()
    private var keeping = false
    private var samples: [Int16] = []
    private var recent: [Float] = []
    private var converter: AVAudioConverter?
    private let target = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!
    var speech: SFSpeechAudioBufferRecognitionRequest? {
        get { lock.lock(); defer { lock.unlock() }; return _speech }
        set { lock.lock(); _speech = newValue; lock.unlock() }
    }
    private var _speech: SFSpeechAudioBufferRecognitionRequest?

    func prepare(from format: AVAudioFormat) { converter = AVAudioConverter(from: format, to: target) }

    func begin() { lock.lock(); samples = []; recent = []; keeping = true; lock.unlock() }

    func end() -> [Int16] {
        lock.lock(); defer { lock.unlock() }
        keeping = false
        _speech?.endAudio()
        _speech = nil
        let out = samples
        samples = []
        return out
    }

    func stop() { _ = end() }

    func levels(_ n: Int) -> [Float] {
        lock.lock(); defer { lock.unlock() }
        let tail = Array(recent.suffix(n))
        return Array(repeating: 0, count: n - tail.count) + tail
    }

    func take(_ buffer: AVAudioPCMBuffer) {
        lock.lock()
        let keep = keeping
        let speech = _speech
        lock.unlock()
        // Between dictations nothing is kept: the buffer is dropped right here.
        guard keep, let converter else { return }
        speech?.append(buffer)
        let ratio = target.sampleRate / buffer.format.sampleRate
        guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64) else { return }
        var given = false
        converter.convert(to: out, error: nil) { _, status in
            if given { status.pointee = .noDataNow; return nil }
            given = true
            status.pointee = .haveData
            return buffer
        }
        guard let data = out.int16ChannelData?[0] else { return }
        let n = Int(out.frameLength)
        var peak: Float = 0
        for i in 0..<n { peak = max(peak, abs(Float(data[i]) / 32768)) }
        lock.lock()
        samples.append(contentsOf: UnsafeBufferPointer(start: data, count: n))
        recent.append(min(1, peak * 2.2))
        if recent.count > 60 { recent.removeFirst(recent.count - 60) }
        lock.unlock()
    }
}
