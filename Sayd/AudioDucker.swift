import AppKit
import AVFoundation
import CoreAudio
import AudioToolbox

/// What Sayd does with other sounds (music, videos) while you talk.
enum WhileTalking: String, CaseIterable, Identifiable {
    case lower, mute, pause, nothing
    var id: String { rawValue }

    static var saved: WhileTalking {
        WhileTalking(rawValue: UserDefaults.standard.string(forKey: AudioDucker.modeKey) ?? "") ?? .lower
    }
}

/// Keeps music and videos out of the microphone while Sayd listens.
///
/// - Lower: turns the Mac's sound down to a safe level (still audible, too quiet for the mic), then puts it back.
/// - Mute: silences the output, then puts it back.
/// - Pause: presses the play/pause media key, and presses it again afterwards only if Sayd pressed it.
///   If something keeps playing anyway, the sound is lowered as well.
///
/// It only acts when another app is actually playing sound, and by default only on speakers,
/// since music in headphones barely reaches the mic. The volume it changed is saved first,
/// so it can be put back after a quit or a crash.
@MainActor
final class AudioDucker {
    static let shared = AudioDucker()

    nonisolated static let modeKey = "whileTalking"
    nonisolated static let speakersOnlyKey = "whileTalkingSpeakersOnly"
    nonisolated static let safeLevelsKey = "safeMusicLevels"
    nonisolated private static let pendingKey = "whileTalkingPending"

    /// Used until "Find my safe music level" has been run for a device: about 3 to 4 of the 16 volume bars.
    /// It's a fixed level, not a share of your volume, because how much reaches the mic depends on how loud it actually is.
    nonisolated static let fallbackLevel: Float = 0.22

    private struct Change: Codable {
        let deviceUID: String
        var volume: Float?       // what the volume was before Sayd lowered it
        var setVolume: Float?    // what Sayd set it to, so a change by the user is left alone
        var wasMuted: Bool?      // the mute state before Sayd muted it
        var pressedPause = false
    }

    private var change: Change?
    private var token = 0

    // Learning the level as you dictate (no setup needed).
    // When the music was lowered, and how far, for this dictation.
    private var loweredAt: Date?
    /// This session only: outputs where lowering the music stopped helping, because the room itself is loud
    /// (a cafe, say). Sayd stops lowering further there. Cleared when Sayd restarts.
    private var roomLimited: Set<String> = []
    /// This session only: the last level tried per output, and how loud the gaps between words were.
    private var lastTry: [String: (bars: Int, gap: Float)] = [:]

    nonisolated static var speakersOnly: Bool {
        UserDefaults.standard.object(forKey: speakersOnlyKey) as? Bool ?? true
    }

    // MARK: Start and stop

    /// Call right after the mic starts. The short delay lets Sayd's own start sound play at full volume.
    func begin() {
        token += 1
        let mine = token
        loweredAt = nil
        MicLevels.shared.reset()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { [weak self] in
            guard let self, self.token == mine else { return }
            self.apply()
            guard self.loweredAt != nil else { return }
            // Check twice while you talk, and turn the music down more straight away if it's getting in.
            for delay in [1.6, 3.2] {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                    self?.liveCheck(mine)
                }
            }
        }
    }

    /// Call when the mic stops (let go, cancel, error). Puts everything back as it was.
    func end() {
        token += 1
        guard let change else { return }
        self.change = nil
        defer { Self.clearPending() }
        learn(from: change)
        loweredAt = nil

        if change.pressedPause { MediaKey.playPause() }
        guard let device = OutputDevice.current(), device.uid == change.deviceUID else { return }
        if let before = change.wasMuted, device.isMuted == true, !before { device.setMuted(false) }
        if let before = change.volume, let set = change.setVolume, let now = device.volume {
            // Only restore if the user hasn't moved the volume themselves in the meantime.
            if abs(now - set) < 0.02 { device.setVolume(before) }
        }
    }

    /// Run at launch: if Sayd quit or crashed while the sound was lowered, put it back.
    func recoverAfterCrash() {
        guard let data = UserDefaults.standard.data(forKey: Self.pendingKey),
              let pending = try? JSONDecoder().decode(Change.self, from: data) else { return }
        change = Change(deviceUID: pending.deviceUID, volume: pending.volume, setVolume: pending.setVolume,
                        wasMuted: pending.wasMuted, pressedPause: false)
        end()
    }

    // MARK: Doing it

    private func apply() {
        let mode = WhileTalking.saved
        guard mode != .nothing, change == nil, let device = OutputDevice.current() else {
            debugLog("Sayd sound: skipped (mode \(WhileTalking.saved.rawValue), already changed \(change != nil))")
            return
        }
        let playing = OtherAudio.isPlaying()
        debugLog("Sayd sound: mode \(mode.rawValue), output \(device.name), speakers \(device.isSpeakers), other audio playing \(playing), volume \(device.volume.map { String($0) } ?? "unreadable")")
        if Self.speakersOnly && !device.isSpeakers { return }
        guard playing else { return }

        var new = Change(deviceUID: device.uid)
        switch mode {
        case .nothing:
            return
        case .lower:
            lower(device, into: &new)
        case .mute:
            if device.canMute {
                new.wasMuted = device.isMuted ?? false
                device.setMuted(true)
            } else if let volume = device.volume {
                new.volume = volume
                new.setVolume = 0
                device.setVolume(0)
            }
        case .pause:
            MediaKey.playPause()
            new.pressedPause = true
            change = new
            Self.savePending(new)
            // Some players ignore the media key. If sound is still playing, lower it too.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                guard let self, var current = self.change, current.volume == nil,
                      OtherAudio.isPlaying(), let device = OutputDevice.current() else { return }
                self.lower(device, into: &current)
                self.change = current
                Self.savePending(current)
            }
            return
        }
        change = new
        Self.savePending(new)
    }

    private func lower(_ device: OutputDevice, into change: inout Change) {
        guard let volume = device.volume else { return }
        let target = min(volume, Self.safeLevel(for: device.uid) ?? Self.fallbackLevel)
        guard target < volume - 0.01 else { return } // already quiet enough
        change.volume = volume
        change.setVolume = target
        device.setVolume(target)
        loweredAt = Date()
        debugLog("Sayd sound: lowered \(volume) to \(target), now reads \(device.volume.map { String($0) } ?? "unreadable")")
    }

    // MARK: Learning the level

    /// While you talk: if the gaps between your words are too close to your voice, the music is getting in,
    /// so lower it two bars now.
    private func liveCheck(_ mine: Int) {
        guard token == mine, var current = change, let set = current.setVolume, let loweredAt,
              let reading = MicLevels.shared.reading(since: loweredAt.addingTimeInterval(0.4)),
              reading.seconds >= 0.8, reading.voiceHeard,
              let device = OutputDevice.current(), device.uid == current.deviceUID else { return }
        debugLog("Sayd sound: live check, voice \(reading.speech) dB, gaps \(reading.gap) dB, gap to voice \(reading.margin) dB")
        guard reading.margin < 15, set > 1.5 / 16, !roomLimited.contains(device.uid) else { return }
        let lower = max(1 / 16, set - 2 / 16)
        device.setVolume(lower)
        current.setVolume = lower
        change = current
        Self.savePending(current)
        self.loweredAt = Date()
        debugLog("Sayd sound: music still getting in, lowered to \(Int((lower * 16).rounded())) bars")
    }

    /// After you let go: nudge the saved level for this output one bar down or up for next time.
    /// - Gaps less than 20 dB below your voice: one bar down, unless the last step down didn't make the gaps
    ///   any quieter, which means the noise is the room, not the music.
    /// - Gaps more than 28 dB below your voice: one bar up, so you hear more of your music.
    private func learn(from change: Change) {
        guard WhileTalking.saved == .lower, let set = change.setVolume, let loweredAt,
              let reading = MicLevels.shared.reading(since: loweredAt.addingTimeInterval(0.4)),
              reading.seconds >= 1.0, reading.voiceHeard else { return }
        let uid = change.deviceUID
        let triedBars = max(1, Int((set * 16).rounded()))
        var bars = triedBars

        if reading.margin < 20 {
            if let last = lastTry[uid], last.bars > triedBars, last.gap - reading.gap < 2 {
                roomLimited.insert(uid)
            }
            if !roomLimited.contains(uid) { bars = max(1, triedBars - 1) }
        } else if reading.margin > 28 {
            bars = min(10, triedBars + 1)
            roomLimited.remove(uid)
        }
        lastTry[uid] = (triedBars, reading.gap)
        Self.setSafeLevel(Float(bars) / 16, for: uid)
        debugLog("Sayd sound: learned \(bars) bars (tried \(triedBars), gap to voice \(reading.margin) dB, room limited \(roomLimited.contains(uid)))")
    }

    // MARK: Safe level per device

    nonisolated static func safeLevel(for uid: String) -> Float? {
        (UserDefaults.standard.dictionary(forKey: safeLevelsKey)?[uid] as? NSNumber)?.floatValue
    }

    nonisolated static func setSafeLevel(_ level: Float, for uid: String) {
        var all = UserDefaults.standard.dictionary(forKey: safeLevelsKey) ?? [:]
        all[uid] = Double(level)
        UserDefaults.standard.set(all, forKey: safeLevelsKey)
    }

    private static func savePending(_ change: Change) {
        if let data = try? JSONEncoder().encode(change) { UserDefaults.standard.set(data, forKey: pendingKey) }
    }
    private static func clearPending() {
        UserDefaults.standard.removeObject(forKey: pendingKey)
    }
}

// MARK: - The output device (speakers or headphones)

struct OutputDevice {
    let id: AudioObjectID
    let uid: String
    let name: String
    let transport: UInt32

    static func current() -> OutputDevice? {
        var id = AudioObjectID(kAudioObjectUnknown)
        var address = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice,
                                                 mScope: kAudioObjectPropertyScopeGlobal,
                                                 mElement: kAudioObjectPropertyElementMain)
        var size = UInt32(MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &id) == noErr,
              id != kAudioObjectUnknown else { return nil }
        return OutputDevice(id: id,
                            uid: CoreAudioProperty.string(id, kAudioDevicePropertyDeviceUID) ?? "unknown",
                            name: CoreAudioProperty.string(id, kAudioObjectPropertyName) ?? "Output",
                            transport: CoreAudioProperty.uint32(id, kAudioDevicePropertyTransportType) ?? 0)
    }

    /// Speakers let music reach the mic; headphones mostly don't.
    /// A choice the user made in Settings wins. Otherwise: the built-in output checks speakers vs the
    /// headphone jack, names like AirPods or Buds count as headphones, and everything else, including
    /// Bluetooth and USB speakers, counts as speakers.
    var isSpeakers: Bool {
        if let saved = OutputDevice.savedKind(uid) { return saved == .speakers }
        return guessedKind == .speakers
    }

    enum Kind: String { case speakers, headphones }

    var guessedKind: Kind {
        let lower = name.lowercased()
        let headphoneWords = ["airpods", "headphone", "headset", "earphone", "earbud", "buds", "beats",
                              "wh-", "wf-", "quietcomfort", "qc ", "jabra", "pods"]
        if headphoneWords.contains(where: { lower.contains($0) }) { return .headphones }
        if transport == kAudioDeviceTransportTypeBuiltIn {
            let source = CoreAudioProperty.uint32(id, kAudioDevicePropertyDataSource, scope: kAudioDevicePropertyScopeOutput)
            return source == 0x6864_706E ? .headphones : .speakers // 'hdpn' is the headphone jack
        }
        return .speakers
    }

    static let kindsKey = "outputKinds"

    static func savedKind(_ uid: String) -> Kind? {
        (UserDefaults.standard.dictionary(forKey: kindsKey)?[uid] as? String).flatMap(Kind.init)
    }

    static func saveKind(_ kind: Kind, for uid: String) {
        var all = UserDefaults.standard.dictionary(forKey: kindsKey) ?? [:]
        all[uid] = kind.rawValue
        UserDefaults.standard.set(all, forKey: kindsKey)
    }

    // Volume: the system volume slider (virtual main volume), or the first channels if that's missing.
    private var volumeAddress: AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume,
                                   mScope: kAudioDevicePropertyScopeOutput,
                                   mElement: kAudioObjectPropertyElementMain)
    }

    var volume: Float? {
        var address = volumeAddress
        if AudioObjectHasProperty(id, &address) {
            var value = Float32(0)
            var size = UInt32(MemoryLayout<Float32>.size)
            if AudioObjectGetPropertyData(id, &address, 0, nil, &size, &value) == noErr { return value }
        }
        let channels = [UInt32(1), 2].compactMap { channelVolume($0) }
        return channels.isEmpty ? nil : channels.reduce(0, +) / Float(channels.count)
    }

    func setVolume(_ value: Float) {
        let clamped = max(0, min(1, value))
        var address = volumeAddress
        var settable = DarwinBoolean(false)
        if AudioObjectHasProperty(id, &address),
           AudioObjectIsPropertySettable(id, &address, &settable) == noErr, settable.boolValue {
            var v = Float32(clamped)
            AudioObjectSetPropertyData(id, &address, 0, nil, UInt32(MemoryLayout<Float32>.size), &v)
            return
        }
        for channel in [UInt32(1), 2] { setChannelVolume(channel, clamped) }
    }

    private func channelVolume(_ channel: UInt32) -> Float? {
        var address = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyVolumeScalar,
                                                 mScope: kAudioDevicePropertyScopeOutput, mElement: channel)
        guard AudioObjectHasProperty(id, &address) else { return nil }
        var value = Float32(0)
        var size = UInt32(MemoryLayout<Float32>.size)
        return AudioObjectGetPropertyData(id, &address, 0, nil, &size, &value) == noErr ? value : nil
    }

    private func setChannelVolume(_ channel: UInt32, _ value: Float) {
        var address = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyVolumeScalar,
                                                 mScope: kAudioDevicePropertyScopeOutput, mElement: channel)
        guard AudioObjectHasProperty(id, &address) else { return }
        var v = Float32(value)
        AudioObjectSetPropertyData(id, &address, 0, nil, UInt32(MemoryLayout<Float32>.size), &v)
    }

    // Mute
    private var muteAddress: AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyMute,
                                   mScope: kAudioDevicePropertyScopeOutput,
                                   mElement: kAudioObjectPropertyElementMain)
    }

    var canMute: Bool {
        var address = muteAddress
        var settable = DarwinBoolean(false)
        return AudioObjectHasProperty(id, &address)
            && AudioObjectIsPropertySettable(id, &address, &settable) == noErr && settable.boolValue
    }

    var isMuted: Bool? {
        var address = muteAddress
        guard AudioObjectHasProperty(id, &address) else { return nil }
        var value = UInt32(0)
        var size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(id, &address, 0, nil, &size, &value) == noErr ? value != 0 : nil
    }

    func setMuted(_ muted: Bool) {
        var address = muteAddress
        var value = UInt32(muted ? 1 : 0)
        AudioObjectSetPropertyData(id, &address, 0, nil, UInt32(MemoryLayout<UInt32>.size), &value)
    }
}

// MARK: - Is another app playing sound?

enum OtherAudio {
    /// True when any app other than Sayd is sending sound to an output right now (macOS 14.2 and later).
    static func isPlaying() -> Bool {
        var address = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyProcessObjectList,
                                                 mScope: kAudioObjectPropertyScopeGlobal,
                                                 mElement: kAudioObjectPropertyElementMain)
        let system = AudioObjectID(kAudioObjectSystemObject)
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &address, 0, nil, &size) == noErr, size > 0 else { return false }
        var processes = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(system, &address, 0, nil, &size, &processes) == noErr else { return false }

        let me = ProcessInfo.processInfo.processIdentifier
        for process in processes {
            guard CoreAudioProperty.uint32(process, kAudioProcessPropertyIsRunningOutput) == 1 else { continue }
            var pidAddress = AudioObjectPropertyAddress(mSelector: kAudioProcessPropertyPID,
                                                        mScope: kAudioObjectPropertyScopeGlobal,
                                                        mElement: kAudioObjectPropertyElementMain)
            var pid = pid_t(0)
            var pidSize = UInt32(MemoryLayout<pid_t>.size)
            AudioObjectGetPropertyData(process, &pidAddress, 0, nil, &pidSize, &pid)
            if pid != me { return true }
        }
        return false
    }
}

// MARK: - The play/pause media key

enum MediaKey {
    /// Presses the keyboard's play/pause key, the same as F8. Spotify, Music and most browsers listen for it.
    static func playPause() {
        let playKey: Int32 = 16 // NX_KEYTYPE_PLAY
        for down in [true, false] {
            let flags = NSEvent.ModifierFlags(rawValue: down ? 0xA00 : 0xB00)
            let data1 = Int((playKey << 16) | ((down ? 0xA : 0xB) << 8))
            let event = NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: flags,
                                           timestamp: 0, windowNumber: 0, context: nil,
                                           subtype: 8, data1: data1, data2: -1)
            event?.cgEvent?.post(tap: .cghidEventTap)
        }
    }
}

// MARK: - Small Core Audio helpers

enum CoreAudioProperty {
    static func uint32(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector,
                       scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> UInt32? {
        var address = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
        guard AudioObjectHasProperty(object, &address) else { return nil }
        var value = UInt32(0)
        var size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr ? value : nil
    }

    static func string(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> String? {
        var address = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal,
                                                 mElement: kAudioObjectPropertyElementMain)
        guard AudioObjectHasProperty(object, &address) else { return nil }
        var value: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr,
              let text = value?.takeRetainedValue() else { return nil }
        return text as String
    }
}


// MARK: - Mic levels during dictation

/// How loud the mic is, buffer by buffer, during the current dictation. Fed from the audio thread.
/// Sayd compares the loud parts (your voice) with the quiet gaps between words (music plus the room).
final class MicLevels: @unchecked Sendable {
    static let shared = MicLevels()

    struct Reading {
        let speech: Float   // dB, the loud end: your voice
        let gap: Float      // dB, the quiet end: the gaps between words
        let seconds: Double
        var margin: Float { speech - gap }
        /// Enough difference between loud and quiet parts to say someone actually talked.
        var voiceHeard: Bool { margin >= 6 }
    }

    private var items: [(Date, Float)] = []
    private let lock = NSLock()

    func reset() { lock.withLock { items.removeAll() } }

    func add(_ buffer: AVAudioPCMBuffer) {
        guard let data = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        var sum: Float = 0
        for i in 0..<Int(buffer.frameLength) { sum += data[i] * data[i] }
        let db = 20 * log10(max((sum / Float(buffer.frameLength)).squareRoot(), 0.000_001))
        lock.withLock {
            items.append((Date(), db))
            if items.count > 4000 { items.removeFirst(items.count - 4000) }
        }
    }

    func reading(since date: Date) -> Reading? {
        let recent = lock.withLock { items.filter { $0.0 >= date } }
        guard recent.count >= 20, let first = recent.first?.0, let last = recent.last?.0 else { return nil }
        let values = recent.map(\.1).sorted()
        let speech = values[Int(Double(values.count - 1) * 0.9)]
        let gap = values[Int(Double(values.count - 1) * 0.15)]
        return Reading(speech: speech, gap: gap, seconds: last.timeIntervalSince(first))
    }
}
