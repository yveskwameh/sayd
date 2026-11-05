import AudioToolbox
import CoreAudio
import AVFoundation
import CoreMedia

enum RecorderError: Error {
    case noMicrophone
}

/// Records from the chosen microphone and hands out audio buffers as a stream.
///
/// Uses AVCaptureSession, which only opens the microphone. The older AVAudioEngine approach
/// also opened the speaker side, so a Bluetooth speaker or headset could switch modes,
/// time out and stop the recording from starting.
final class AudioRecorder: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate {
    private var session: AVCaptureSession?
    private var continuation: AsyncStream<AVAudioPCMBuffer>.Continuation?
    private let queue = DispatchQueue(label: "com.yveskwameh.sayd.audio")
    /// How loud you are right now, from 0 (silent) to 1 (loud). Drives the pill's waveform.
    var onLevel: ((Float) -> Void)?

    /// Starts recording from `device`, or from the Mac's default input if `device` is nil.
    func start(device: AudioInputDevice?) throws -> AsyncStream<AVAudioPCMBuffer> {
        stop()

        var captureDevice: AVCaptureDevice?
        if let device {
            captureDevice = AVCaptureDevice(uniqueID: device.uid)
            if captureDevice == nil { debugLog("Sayd: couldn't open \(device.name), using the default mic") }
        }
        if captureDevice == nil { captureDevice = AVCaptureDevice.default(for: .audio) }
        guard let captureDevice else { throw RecorderError.noMicrophone }

        let input = try AVCaptureDeviceInput(device: captureDevice)
        let session = AVCaptureSession()
        guard session.canAddInput(input) else { throw RecorderError.noMicrophone }
        session.addInput(input)

        let output = AVCaptureAudioDataOutput()
        // Ask for plain 32-bit float mono audio, which is what the speech engine wants.
        output.audioSettings = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 32,
            AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsNonInterleaved: false,
            AVLinearPCMIsBigEndianKey: false,
        ]
        guard session.canAddOutput(output) else { throw RecorderError.noMicrophone }
        session.addOutput(output)

        let (stream, continuation) = AsyncStream<AVAudioPCMBuffer>.makeStream()
        self.continuation = continuation
        output.setSampleBufferDelegate(self, queue: queue)

        // Starting the mic can take a few hundred milliseconds. Doing it off the main thread
        // keeps the keyboard listener free, so quick taps are read the moment they happen.
        self.session = session
        let name = captureDevice.localizedName
        sessionQueue.async {
            session.startRunning()
            if session.isRunning {
                debugLog("Sayd: recording from \(name)")
            } else {
                debugLog("Sayd: the mic didn't start")
                continuation.finish()
            }
        }
        return stream
    }

    /// Starts and stops the mic in order, away from the main thread.
    private let sessionQueue = DispatchQueue(label: "com.yveskwameh.sayd.mic-session")

    func stop() {
        if let session {
            sessionQueue.async { session.stopRunning() }
        }
        session = nil
        continuation?.finish()
        continuation = nil
    }

    // Called on the audio queue for every chunk of sound.
    func captureOutput(
        _ output: AVCaptureOutput,
        didOutput sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        guard let continuation,
              let description = CMSampleBufferGetFormatDescription(sampleBuffer) else { return }
        let format = AVAudioFormat(cmAudioFormatDescription: description)
        let frames = CMSampleBufferGetNumSamples(sampleBuffer)
        guard frames > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames)) else { return }
        buffer.frameLength = AVAudioFrameCount(frames)
        let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(
            sampleBuffer,
            at: 0,
            frameCount: Int32(frames),
            into: buffer.mutableAudioBufferList
        )
        if status == noErr {
            if let onLevel, let samples = buffer.floatChannelData?[0] {
                var sum: Float = 0
                let count = Int(buffer.frameLength)
                for i in 0..<count { sum += samples[i] * samples[i] }
                let rms = (sum / Float(max(count, 1))).squareRoot()
                let db = 20 * log10(max(rms, 0.000_01))
                onLevel(min(max((db + 50) / 40, 0), 1))
            }
            continuation.yield(buffer)
        }
    }
}

extension AVAudioPCMBuffer {
    /// The microphone reuses its buffers, so copy each one before handing it on.
    func deepCopy() -> AVAudioPCMBuffer? {
        guard let copy = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frameLength) else { return nil }
        copy.frameLength = frameLength
        let source = UnsafeMutableAudioBufferListPointer(mutableAudioBufferList)
        let destination = UnsafeMutableAudioBufferListPointer(copy.mutableAudioBufferList)
        for (from, to) in zip(source, destination) {
            guard let fromData = from.mData, let toData = to.mData else { continue }
            memcpy(toData, fromData, Int(min(from.mDataByteSize, to.mDataByteSize)))
        }
        return copy
    }
}

// MARK: - Microphone list


struct AudioInputDevice: Identifiable, Hashable {
    let id: AudioDeviceID
    let uid: String
    let name: String
    let isBuiltIn: Bool
}

/// Lists the Mac's microphones (built-in, USB, Bluetooth...) using Core Audio.
enum AudioDevices {
    static func inputDevices() -> [AudioInputDevice] {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let system = AudioObjectID(kAudioObjectSystemObject)
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &address, 0, nil, &size) == noErr else { return [] }
        var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        guard AudioObjectGetPropertyData(system, &address, 0, nil, &size, &ids) == noErr else { return [] }

        return ids.compactMap { id in
            guard hasInput(id),
                  let uid = stringProperty(id, kAudioDevicePropertyDeviceUID),
                  let name = stringProperty(id, kAudioObjectPropertyName) else { return nil }
            return AudioInputDevice(id: id, uid: uid, name: name, isBuiltIn: transportType(id) == kAudioDeviceTransportTypeBuiltIn)
        }
    }

    /// The device to record from: the chosen one if it's still connected, otherwise the built-in mic.
    /// `nil` means "use whatever macOS has as the default input".
    static func resolve(uid: String?) -> AudioInputDevice? {
        let devices = inputDevices()
        if let uid, !uid.isEmpty, let chosen = devices.first(where: { $0.uid == uid }) {
            return chosen
        }
        return devices.first(where: { $0.isBuiltIn })
    }

    private static func hasInput(_ id: AudioDeviceID) -> Bool {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyStreams,
            mScope: kAudioObjectPropertyScopeInput,
            mElement: kAudioObjectPropertyElementMain
        )
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(id, &address, 0, nil, &size) == noErr else { return false }
        return size > 0
    }

    private static func stringProperty(_ id: AudioDeviceID, _ selector: AudioObjectPropertySelector) -> String? {
        var address = AudioObjectPropertyAddress(
            mSelector: selector,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var value: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, &value) == noErr,
              let value else { return nil }
        return value.takeRetainedValue() as String
    }

    private static func transportType(_ id: AudioDeviceID) -> UInt32 {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyTransportType,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var value: UInt32 = 0
        var size = UInt32(MemoryLayout<UInt32>.size)
        guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, &value) == noErr else { return 0 }
        return value
    }
}
