import AVFoundation

/// Records the microphone for the talk screen and hands back 16 kHz mono 16-bit WAV, the format Sayd's server takes
/// (the same as Android's Recorder.kt). Also keeps recent loudness for the wave on the talk screen.
/// The session engine (keyboard dictation from other apps) builds on this later.
final class Recorder {
    private let engine = AVAudioEngine()
    private var samples: [Int16] = []
    private var levels: [Float] = []
    private let lock = NSLock()
    private var converter: AVAudioConverter?
    private let target = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!
    private(set) var started = Date()

    static func askPermission() async -> Bool { await AVAudioApplication.requestRecordPermission() }
    static var permitted: Bool { AVAudioApplication.shared.recordPermission == .granted }

    func start() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try session.setActive(true)
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        converter = AVAudioConverter(from: format, to: target)
        samples = []
        levels = []
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in self?.take(buffer) }
        engine.prepare()
        try engine.start()
        started = Date()
    }

    private func take(_ buffer: AVAudioPCMBuffer) {
        guard let converter else { return }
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
        levels.append(min(1, peak * 2.2))
        if levels.count > 120 { levels.removeFirst(levels.count - 120) }
        lock.unlock()
    }

    /// The last `n` loudness values, oldest first, 0 to 1.
    func waveLevels(_ n: Int) -> [Float] {
        lock.lock(); defer { lock.unlock() }
        let tail = Array(levels.suffix(n))
        return Array(repeating: 0, count: n - tail.count) + tail
    }

    /// Stops and returns the recording as WAV, and how many seconds were spoken.
    func stop() -> (Data, Double) {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        lock.lock(); let pcm = samples; lock.unlock()
        return (Recorder.wav(pcm), Double(pcm.count) / 16_000)
    }

    func cancel() { _ = stop() }

    static func wav(_ pcm: [Int16]) -> Data {
        var d = Data()
        func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        let bytes = UInt32(pcm.count * 2)
        d.append("RIFF".data(using: .ascii)!); u32(36 + bytes); d.append("WAVE".data(using: .ascii)!)
        d.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(16_000); u32(32_000); u16(2); u16(16)
        d.append("data".data(using: .ascii)!); u32(bytes)
        pcm.withUnsafeBytes { d.append(contentsOf: $0) }
        return d
    }
}
