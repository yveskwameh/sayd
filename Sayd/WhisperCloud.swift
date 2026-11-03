import AVFoundation
import Foundation

/// Which engine turns your voice into words.
enum SpeechChoice: String, CaseIterable, Identifiable {
    /// Whisper large-v3-turbo on Groq. Better with accents, names and fast speech. Needs internet and a Groq key.
    case whisper
    /// Apple's engine on this Mac. Private and works offline.
    case apple

    var id: String { rawValue }

    var title: String {
        switch self {
        case .whisper: return "Whisper"
        case .apple: return "Apple"
        }
    }
}

/// Sends a recording to Whisper on Groq and returns the words.
/// Apple's engine runs at the same time, so if the internet drops, Sayd still has a result.
enum WhisperCloud {
    private static let endpoint = URL(string: "https://api.groq.com/openai/v1/audio/transcriptions")!
    private static let models = ["whisper-large-v3-turbo", "whisper-large-v3"]

    /// Your Groq key from the Keychain, the same one the Groq writing model uses.
    static var apiKey: String? { KeychainStore.get("cloud.groq") }
    static var isReady: Bool { apiKey != nil }

    /// `samples` are 16 kHz mono, 16-bit. `vocabulary` helps Whisper spell your names and brands.
    static func transcribe(samples: [Int16], vocabulary: [String]) async throws -> String {
        guard let key = apiKey else { throw CloudAI.CloudError.noKey }
        guard samples.count > 1_600 else { throw SpeechError.noAudio }
        let wav = wavData(samples, sampleRate: 16_000)
        var lastError: Error = CloudAI.CloudError.badResponse
        for model in models {
            do {
                return try await send(wav, model: model, key: key, vocabulary: vocabulary)
            } catch CloudAI.CloudError.http(let code, let body) where (code == 400 || code == 404) && body.contains("model") {
                // This model is gone or renamed; try the next one.
                lastError = CloudAI.CloudError.http(code, body)
                continue
            }
        }
        throw lastError
    }

    private static func send(_ wav: Data, model: String, key: String, vocabulary: [String]) async throws -> String {
        let boundary = "sayd-\(UUID().uuidString)"
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".data(using: .utf8)!)
        }
        field("model", model)
        field("language", "en")
        field("temperature", "0")
        field("response_format", "json")
        // A short hint with your own words. Whisper copies the spelling of words it sees here.
        let words = (["Sayd"] + vocabulary).prefix(40).joined(separator: ", ")
        field("prompt", "Names and terms: \(words).")
        body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n".data(using: .utf8)!)
        body.append(wav)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        request.httpBody = body

        let started = Date()
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            throw CloudAI.CloudError.http(status, String(data: data, encoding: .utf8) ?? "")
        }
        struct Reply: Decodable { let text: String }
        let text = try JSONDecoder().decode(Reply.self, from: data).text.trimmingCharacters(in: .whitespacesAndNewlines)
        print(String(format: "Sayd: Whisper (%@) took %.2fs for %d KB", model, Date().timeIntervalSince(started), wav.count / 1024))
        return text
    }

    /// A plain WAV file: 44-byte header, then the samples.
    private static func wavData(_ samples: [Int16], sampleRate: Int) -> Data {
        var data = Data()
        func append<T: FixedWidthInteger>(_ value: T) {
            var little = value.littleEndian
            withUnsafeBytes(of: &little) { data.append(contentsOf: $0) }
        }
        let byteCount = samples.count * 2
        data.append("RIFF".data(using: .ascii)!)
        append(UInt32(36 + byteCount))
        data.append("WAVEfmt ".data(using: .ascii)!)
        append(UInt32(16))
        append(UInt16(1))                     // PCM
        append(UInt16(1))                     // mono
        append(UInt32(sampleRate))
        append(UInt32(sampleRate * 2))        // bytes a second
        append(UInt16(2))                     // bytes a frame
        append(UInt16(16))                    // bits a sample
        data.append("data".data(using: .ascii)!)
        append(UInt32(byteCount))
        samples.withUnsafeBufferPointer { data.append(Data(buffer: $0)) }
        return data
    }
}

/// Collects the mic's audio as 16 kHz mono 16-bit samples, the smallest format Whisper reads well.
/// About 32 KB a second, so uploads stay quick on slow connections.
struct PCM16Collector {
    private(set) var samples: [Int16] = []
    private var converter: AVAudioConverter?
    private static let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!

    mutating func append(_ buffer: AVAudioPCMBuffer) {
        if converter == nil { converter = AVAudioConverter(from: buffer.format, to: Self.format) }
        guard let converter else { return }
        let ratio = Self.format.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 1024
        guard let output = AVAudioPCMBuffer(pcmFormat: Self.format, frameCapacity: capacity) else { return }
        var supplied = false
        var error: NSError?
        let status = converter.convert(to: output, error: &error) { _, inputStatus in
            if supplied {
                inputStatus.pointee = .noDataNow
                return nil
            }
            supplied = true
            inputStatus.pointee = .haveData
            return buffer
        }
        guard status != .error, let channel = output.int16ChannelData else { return }
        samples.append(contentsOf: UnsafeBufferPointer(start: channel[0], count: Int(output.frameLength)))
    }
}
