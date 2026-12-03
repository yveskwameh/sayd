import AppKit
import AVFoundation
import Combine
import Speech
import ServiceManagement

/// Console lines for development. Builds made with Product, Archive (the Release build) print nothing,
/// so nothing about what someone says or does ends up in a log on their Mac.
func debugLog(_ items: Any..., separator: String = " ") {
    #if DEBUG
    print(items.map { "\($0)" }.joined(separator: separator))
    #endif
}

enum Phase: Equatable {
    case idle
    case listening
    case transcribing
    case polishing
    case error(String)
}

/// A short message the pill shows after a dictation, or when something changes.
enum PillNotice: Equatable {
    /// Pasted (or copied) text, with what you actually said for "Original".
    case pasted(words: Int, raw: String, copied: Bool)
    /// You switched style with ⌃⌥1 to 4. `app` is set when the style is for one app only.
    case styleSwitched(WritingMode, app: String?)
    /// An AI style was asked for while the private model is still downloading.
    case downloading
    /// The mic picked up nothing.
    case nothingHeard
    /// A new level, streak, badge or goal, shown in the pill when the window is closed.
    case celebrate(String, icon: String)
    /// This week's cloud words just ran out: private mode until Monday.
    case limitReached
    /// This week's taste of Pro just ran out (Free): Instant and plain Pidgin until Monday.
    case tasteUsed
    /// An important update is ready, or this version is too old to dictate (Updates.swift).
    case update
    /// A dictation didn't go through. Its recording is kept, so Try again sends it again (FailedDictation).
    case failed(UUID)
    /// The talk key was pressed with no account signed in, or before setup is finished: nothing is recorded,
    /// and Open Sayd shows the window. `signedIn` is true when only setup is left.
    case signIn(signedIn: Bool)
    /// "Did this come out right?" after some pastes (Feedback.thumbsNow), with the style and app it went into.
    case thumbs(mode: WritingMode, app: String?)
}

/// The last few loudness readings from the mic, newest last. Drives the waveforms.
@MainActor
final class LevelMeter: ObservableObject {
    @Published private(set) var levels: [CGFloat] = Array(repeating: 0, count: 14)

    func push(_ level: CGFloat) {
        levels = Array(levels.dropFirst()) + [level]
    }

    func reset() {
        levels = Array(repeating: 0, count: levels.count)
    }
}

/// A question that needs a yes before Sayd does something you can't undo.
/// Shown in Sayd's own dialog, not the macOS one.
struct ConfirmRequest: Identifiable {
    let id = UUID()
    var icon = "hi-trash"
    let title: String
    let message: String
    let confirmTitle: String
    var destructive = true
    let action: () -> Void
    /// Optional tap-to-pick answers shown above the buttons (id, label), such as why someone deletes their account.
    var choices: [(id: String, label: String)] = []
    var choicesTitle = "Tell us why (optional)"
    /// Picking this choice opens a text box under the choices, so they can write to us in their own words.
    var noteChoice: String? = nil
    var notePrompt = "Tell us what happened"
    /// Called instead of `action` when there are choices, with the picked id (or nil) and what they wrote (or nil).
    var choiceAction: ((String?, String?) -> Void)? = nil
}

/// A practice dictation from the setup flow: what you said and what Sayd wrote.
struct PracticeResult: Equatable {
    let raw: String
    let text: String
}

/// Coordinates one dictation: hotkey -> recording -> speech -> paste.
@MainActor
final class AppState: ObservableObject {
    @Published var phase: Phase = .idle
    /// Words heard so far. Not published, so the window doesn't redraw on every word.
    var liveText = ""
    @Published var lastTranscript = ""
    /// The app you're dictating into, with its real icon, for the pill.
    @Published var targetApp: FrontApp?
    /// The last few loudness readings, newest last. Drives the pill's waveform.
    /// The mic level lives in its own object, so only the pill and the mic test redraw
    /// 25 times a second while you talk, not the whole window.
    let meter = LevelMeter()
    /// When the current recording started, for the pill's timer.
    @Published var recordingStartedAt: Date?
    /// Words a day you aim for. Hitting it keeps your streak going.
    @Published var dailyGoal: Int = UserDefaults.standard.object(forKey: "dailyGoal") as? Int ?? 1500 {
        didSet {
            UserDefaults.standard.set(dailyGoal, forKey: "dailyGoal")
            stats = Stats(history: history, goal: dailyGoal)
        }
    }
    /// How long the last recording lasted.
    private var lastSpeakSeconds: Double?

    // MARK: Settings

    /// Which screen the main window shows. Lives here so the menu bar can open any screen.
    @Published var page: MainWindow.Page = .home
    /// A dictation to open in History (clicked in Home's Recent card). History selects it and clears this.
    @Published var historyFocus: UUID?
    @Published var playSounds: Bool = UserDefaults.standard.object(forKey: "playSounds") as? Bool ?? true {
        didSet { UserDefaults.standard.set(playSounds, forKey: "playSounds") }
    }
    @Published var showPill: Bool = UserDefaults.standard.object(forKey: "showPill") as? Bool ?? true {
        didSet { UserDefaults.standard.set(showPill, forKey: "showPill") }
    }
    @Published var copyOnly: Bool = UserDefaults.standard.bool(forKey: "copyOnly") {
        didSet { UserDefaults.standard.set(copyOnly, forKey: "copyOnly") }
    }
    @Published var pillSpot: PillSpot = PillSpot(rawValue: UserDefaults.standard.string(forKey: "pillSpot") ?? "") ?? .bottom {
        didSet { UserDefaults.standard.set(pillSpot.rawValue, forKey: "pillSpot") }
    }
    /// The key you hold to talk.
    /// Any key or combination (Settings, Shortcuts, "Record a new one").
    @Published var pushKey: TalkKey = TalkKey.load() {
        didSet {
            pushKey.save()
            hotkey.key = pushKey
        }
    }
    /// True while the talk key is held down (lights it up on the drawn keyboard).
    @Published var talkKeyDown = false
    /// Which engine turns your voice into words.
    @Published var speechChoice: SpeechChoice = SpeechChoice(rawValue: UserDefaults.standard.string(forKey: "speechChoice") ?? "") ?? .whisper {
        didSet { UserDefaults.standard.set(speechChoice.rawValue, forKey: "speechChoice") }
    }
    /// Days of history to keep. -1 keeps everything, 0 keeps nothing.
    @Published var historyKeepDays: Int = UserDefaults.standard.object(forKey: "historyKeepDays") as? Int ?? -1 {
        didSet {
            UserDefaults.standard.set(historyKeepDays, forKey: "historyKeepDays")
            pruneHistory()
        }
    }
    /// Writing styles for particular apps, by bundle ID. Apps not listed use `writingMode`.
    @Published var appStyles: [String: WritingMode] = AppState.loadAppStyles() {
        didSet { UserDefaults.standard.set(try? JSONEncoder().encode(appStyles), forKey: "appStyles") }
    }

    private static func loadAppStyles() -> [String: WritingMode] {
        guard let data = UserDefaults.standard.data(forKey: "appStyles"),
              let styles = try? JSONDecoder().decode([String: WritingMode].self, from: data) else { return [:] }
        return styles
    }

    /// The style for an app: its own if it has one, otherwise the default.
    func style(for bundleID: String?) -> WritingMode {
        if practicing, let practiceStyle { return practiceStyle }
        let chosen = bundleID.flatMap { appStyles[$0] } ?? writingMode
        // Polish and Structure are part of Pro. On Free, Sayd writes with them while the weekly taste lasts, then Instant.
        return Account.shared.allows(chosen) ? chosen : .instant
    }

    var launchAtLogin: Bool {
        get { SMAppService.mainApp.status == .enabled }
        set {
            do {
                if newValue { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
            } catch {
                debugLog("Sayd: couldn't change open at login:", error)
            }
            objectWillChange.send()
        }
    }

    func pruneHistory() {
        guard historyKeepDays >= 0 else { return }
        let cutoff = Date().addingTimeInterval(-Double(historyKeepDays) * 86_400)
        let kept = history.filter { $0.date >= cutoff }
        if kept.count != history.count { history = kept }
        RecordingStore.prune(history)
    }

    /// Settings › AI and privacy › Keep recordings for: 7, 30 (default), -1 always, 0 never.
    @Published var recordingKeepDays: Int = RecordingStore.keepDays {
        didSet {
            RecordingStore.keepDays = recordingKeepDays
            RecordingStore.prune(history)
        }
    }

    /// Pastes text again into the app you were in before opening the menu.
    func pasteAgain(_ text: String) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            Paster.paste(text)
        }
    }

    // MARK: Pause

    /// While paused, the talk key does nothing, so you can use it for other things.
    @Published var pausedUntil: Date?
    private var pauseTimer: Timer?

    func pause(hours: Double) {
        let until = Date().addingTimeInterval(hours * 3600)
        pausedUntil = until
        pauseTimer?.invalidate()
        pauseTimer = Timer.scheduledTimer(withTimeInterval: hours * 3600, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.resume() }
        }
        flash("Sayd is paused for an hour")
    }

    func resume() {
        pauseTimer?.invalidate()
        pauseTimer = nil
        pausedUntil = nil
    }

    // MARK: Pill notices and hands-free

    @Published var notice: PillNotice?
    /// Hands-free: tap the talk key twice to keep talking without holding it.
    @Published var handsFree = false {
        // While hands-free is listening, Esc belongs to Sayd (it cancels), not to the app underneath.
        didSet { hotkey.claimsEscape = handsFree }
    }
    private var ignoreNextRelease = false
    /// After a quick tap the mic keeps running for a moment, in case a second tap turns it into hands-free.
    private var waitingForSecondTap = false
    /// When the first tap came up, and whether it was long enough to paste if no second tap follows.
    private var firstTapUpAt: TimeInterval = 0
    private var firstTapValid = false
    /// How long after the first tap a second press still counts as a double tap.
    private let doubleTapWindow: Double = 0.5
    private var noticeID = 0
    /// Opens the main window from anywhere. Set by the menu bar icon.
    var openMainWindow: (() -> Void)?
    /// Which Settings section to show next time Settings opens.
    @Published var settingsPaneRequest: SettingsScreen.Pane?

    /// The pill takes clicks only while it has buttons on it.
    var pillInteractive: Bool {
        if handsFree && phase == .listening { return true }
        switch notice {
        case .some(.pasted(_, _, let copied)): return !copied
        case .some(.nothingHeard), .some(.limitReached), .some(.tasteUsed), .some(.update), .some(.failed), .some(.signIn), .some(.thumbs): return true
        default: return false
        }
    }

    private func showNotice(_ newNotice: PillNotice, seconds: Double) {
        // The sign-in prompt shows even with the pill switched off, or the key would seem to do nothing.
        var always = newNotice == .nothingHeard
        if case .signIn = newNotice { always = true }
        guard showPill || always else { return }
        noticeID += 1
        let id = noticeID
        notice = newNotice
        overlay.show()
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self, self.noticeID == id, self.phase == .idle else { return }
            self.notice = nil
            self.overlay.hide()
        }
    }

    func dismissNotice() {
        noticeID += 1
        notice = nil
        if phase == .idle { overlay.hide() }
    }

    /// Undo the paste in the app you're in.
    func undoPaste() {
        StyleLearner.shared.undone()
        dismissNotice()
        Paster.undo()
    }

    /// Swap the pasted text for exactly what you said.
    func pasteOriginal() {
        guard case .some(.pasted(_, let raw, _)) = notice else { return }
        StyleLearner.shared.undone()
        dismissNotice()
        Paster.undo()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
            Paster.paste(raw)
        }
    }

    func openSettings(_ pane: SettingsScreen.Pane) {
        dismissNotice()
        page = .settings
        settingsPaneRequest = pane
        openMainWindow?()
        NSApp.activate()
    }

    /// When the talk key last went down (keyboard clock), to measure how quickly the mic opens.
    private var lastPressAt: TimeInterval = 0

    private func keyPressed(at time: TimeInterval) {
        lastPressAt = time
        if let until = pausedUntil {
            if until > Date() { return }
            resume()
        }
        if handsFree {
            // A press while hands-free finishes the dictation.
            ignoreNextRelease = true
            handsFree = false
            endDictation(commit: true)
            return
        }
        if waitingForSecondTap && phase == .listening && time - firstTapUpAt <= doubleTapWindow {
            // Second tap: keep the recording that is already running and go hands-free.
            // Nothing restarts, so nothing can fail, and the second press can be as long as you like.
            waitingForSecondTap = false
            ignoreNextRelease = true
            handsFree = true
            lastLoudAt = Date()
            if showPill { overlay.show() }
            return
        }
        if waitingForSecondTap {
            // Too late for a double tap: settle the first tap, then start fresh.
            waitingForSecondTap = false
            endDictation(commit: firstTapValid)
        }
        beginDictation()
    }

    private func keyReleased(_ valid: Bool, isTap: Bool, at time: TimeInterval) {
        if ignoreNextRelease {
            ignoreNextRelease = false
            return
        }
        if handsFree { return }
        if isTap && phase == .listening && !keyTesting {
            // Could be the first half of a double tap. Keep listening briefly, then cancel if no second tap comes.
            waitingForSecondTap = true
            firstTapUpAt = time
            firstTapValid = valid
            let id = currentID
            // A little extra time on top of the window, so a second tap that is still on its way is never missed.
            DispatchQueue.main.asyncAfter(deadline: .now() + doubleTapWindow + 0.15) { [weak self] in
                guard let self, self.waitingForSecondTap, self.currentID == id, !self.handsFree else { return }
                self.waitingForSecondTap = false
                self.endDictation(commit: self.firstTapValid)
            }
            return
        }
        endDictation(commit: valid)
    }

    /// The Done button on the hands-free pill.
    func finishHandsFree() {
        guard handsFree else { return }
        handsFree = false
        endDictation(commit: true)
    }

    private func escapePressed() -> Bool {
        guard handsFree, phase == .listening else { return false }
        handsFree = false
        endDictation(commit: false)
        return true
    }

    /// A shortcut pressed while the talk key is held (Right ⌥ is also an Option key) is a shortcut, not dictation:
    /// drop the recording that just started so the shortcut can run.
    private func settleHoldForShortcut() {
        guard phase == .listening, !handsFree else { return }
        waitingForSecondTap = false
        endDictation(commit: false)
    }

    /// ⌃⌥V pastes your last dictation again.
    private func pasteLastShortcut() {
        settleHoldForShortcut()
        guard !lastTranscript.isEmpty, phase == .idle else { return }
        let text = lastTranscript
        // ⌃⌥V fires while Control and Option are still held, and many apps read ⌘V with them held as a different
        // shortcut, so nothing pastes. Wait until they're let go (up to 1.5 seconds), then paste.
        let deadline = Date().addingTimeInterval(1.5)
        func pasteWhenReleased() {
            let held = CGEventSource.flagsState(.combinedSessionState)
            if held.contains(.maskControl) || held.contains(.maskAlternate), Date() < deadline {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { pasteWhenReleased() }
                return
            }
            Paster.paste(text)
        }
        pasteWhenReleased()
    }

    /// ⌃⌥1 to 4. Changes the style of the app you're in if it has its own, otherwise the default.
    private func switchStyleShortcut(_ index: Int) {
        let modes = WritingMode.allCases
        settleHoldForShortcut()
        guard modes.indices.contains(index), phase == .idle else { return }
        let mode = modes[index]
        let front = FrontApp.current()
        if let id = front?.bundleID, appStyles[id] != nil {
            appStyles[id] = mode
            targetApp = front
            showNotice(.styleSwitched(mode, app: front?.name), seconds: 1.6)
        } else {
            writingMode = mode
            targetApp = front
            showNotice(.styleSwitched(mode, app: nil), seconds: 1.6)
        }
    }

    // MARK: Setup flow

    /// Mic test in setup: the waveform moves without recording anything.
    @Published var micTesting = false
    /// Key test in setup: pressing the talk key counts a hit instead of recording.
    @Published var keyTesting = false
    @Published var keyTestHits = 0
    /// Practice in setup: the result shows in the setup window instead of being pasted.
    @Published var practicing = false
    @Published var practiceResult: PracticeResult?
    var practiceStyle: WritingMode?

    func startMicTest() {
        guard micGranted, phase == .idle, !micTesting else { return }
        do {
            let stream = try recorder.start(device: AudioDevices.resolve(uid: selectedMicrophoneUID))
            micTesting = true
            Task { for await _ in stream {} }
        } catch {
            debugLog("Sayd: mic test couldn't start:", error)
        }
    }

    func stopMicTest() {
        guard micTesting else { return }
        recorder.stop()
        micTesting = false
        meter.reset()
    }

    /// Start or stop a dictation with a click, for the practice screens.
    func toggleDictation() {
        if phase == .listening {
            endDictation(commit: true)
        } else {
            beginDictation()
        }
    }

    /// Sounds play on their own queue: the first sound sets up the Mac's audio output, which took over 2 seconds on
    /// the main thread once (Sentry SAYD-MAC-5, 11 Nov 2026).
    private static let soundQueue = DispatchQueue(label: "Sayd sounds", qos: .userInteractive)

    private func playSound(_ name: String) {
        guard playSounds else { return }
        Self.soundQueue.async {
            guard let sound = NSSound(named: NSSound.Name(name)) else { return }
            sound.volume = 0.35
            sound.play()
        }
    }

    /// Sets up audio output and the microphone list in the background at launch, so the first press of the talk key
    /// doesn't wait for them (Sentry SAYD-MAC-2 and SAYD-MAC-5).
    private func warmUpAudio() {
        Self.soundQueue.async {
            guard let sound = NSSound(named: NSSound.Name("Pop")) else { return }
            sound.volume = 0
            sound.play()
        }
        DispatchQueue.global(qos: .utility).async {
            guard AVCaptureDevice.authorizationStatus(for: .audio) == .authorized else { return }
            _ = AVCaptureDevice.default(for: .audio)
        }
    }

    /// What Whisper writes when it gets silence or room noise instead of speech.
    static func isSilencePhrase(_ text: String) -> Bool {
        let plain = text.lowercased()
            .components(separatedBy: CharacterSet.letters.union(.whitespaces).inverted).joined()
            .split(separator: " ").joined(separator: " ")
        let phrases: Set<String> = [
            "", "you", "thank you", "thank you very much", "thank you so much", "thanks", "thanks for watching",
            "thank you for watching", "thanks for watching and see you next time", "bye", "bye bye", "okay", "ok",
            "please subscribe", "subscribe", "like and subscribe", "see you next time", "see you in the next video",
            "the end", "music", "applause", "silence", "so", "um", "uh", "hmm", "sigh", "sighs", "laughs", "laughter",
            "cough", "coughs", "breathing", "inaudible", "blank audio", "no speech", "music playing",
        ]
        return phrases.contains(plain)
    }
    @Published var micGranted = false
    @Published var accessibilityGranted = false
    @Published var aiStatus = "Apple AI: checking…"
    @Published var speechStatus = "Speech model: getting ready…"
    @Published var speechReady = false
    @Published var microphones: [AudioInputDevice] = []
    /// UID of the microphone the user picked. Empty = automatic (built-in mic).
    @Published var selectedMicrophoneUID: String = UserDefaults.standard.string(forKey: "microphoneUID") ?? "" {
        didSet { UserDefaults.standard.set(selectedMicrophoneUID, forKey: "microphoneUID") }
    }

    /// Your personal dictionary, saved to disk on every change.
    @Published var dictionary: [DictionaryEntry] = Store.load([DictionaryEntry].self, from: "dictionary.json") ?? [] {
        didSet { Store.save(dictionary, to: "dictionary.json") }
    }
    /// Past dictations, newest first.
    @Published var history: [HistoryEntry] = Store.load([HistoryEntry].self, from: "history.json") ?? [] {
        didSet {
            // Saved off the main thread, and the numbers worked out once (Yves, 9 Nov 2026: the app lagged).
            Store.saveInBackground(history, to: "history.json")
            stats = Stats(history: history, goal: dailyGoal)
        }
    }
    /// The numbers behind Home, Progress and the menu bar, made once per change of history or goal.
    /// Views read this instead of building their own Stats on every redraw.
    private(set) lazy var stats = Stats(history: history, goal: dailyGoal)
    /// Dictations that didn't go through, newest first, to try again (FailedDictation in Store.swift).
    /// With history switched off they stay in memory only, and their recordings are removed at the next start.
    @Published var failed: [FailedDictation] = FailedStore.loadList() {
        didSet { FailedStore.saveList(historyKeepDays == 0 ? [] : failed) }
    }
    /// Developer testing (Settings, Developer, Testing): the next dictation fails on purpose, to try Try again.
    @Published var failNextDictation = false
    /// The recording of the dictation in progress, until it's pasted or saved as failed.
    private var currentAudio: (id: Int, samples: Task<[Int16], Never>)?
    /// A retry in progress: which failed dictation, and whether to paste it (from the pill, with the same app
    /// still in front) or copy it (from History, where Sayd's window is in front).
    private var retrying: (item: FailedDictation, paste: Bool)?
    /// How Sayd writes up your words: Instant, Polish, Structure or Pidgin to English.
    @Published var writingMode: WritingMode = WritingMode(rawValue: UserDefaults.standard.string(forKey: "writingMode") ?? "")
        // New installs start on Structure (Yves, 11 Nov 2026). Anyone who finished setup before that keeps Instant.
        ?? (UserDefaults.standard.bool(forKey: "setupDone") ? .instant : .structure) {
        didSet { UserDefaults.standard.set(writingMode.rawValue, forKey: "writingMode") }
    }
    /// Which instant cleanup rules are on.
    @Published var cleanup: CleanupOptions = Store.loadCleanup() {
        didSet { Store.saveCleanup(cleanup) }
    }

    /// The mic that will actually be used right now.
    var activeMicrophoneName: String {
        AudioDevices.resolve(uid: selectedMicrophoneUID)?.name ?? "macOS default"
    }

    private let hotkey = HotkeyMonitor()
    private let recorder = AudioRecorder()
    private let speech = SpeechEngine()
    private let overlay = OverlayController()
    private let writer = AIWriter()

    private var qwenWatcher: AnyCancellable?

    var aiAvailable: Bool { writer.isAvailable }

    /// For AI summaries (Summaries.swift): a free-form answer from the same engine as the writing styles.
    func askAI(instructions: String, prompt: String, maxTokens: Int, timeout: Double) async throws -> String {
        try await writer.answer(instructions: instructions, prompt: prompt, maxTokens: maxTokens, timeout: timeout)
    }

    /// How many words of dictations the summary can read at once with the current engine.
    var aiWordBudget: Int { writer.answerWordBudget }

    /// "This Mac" or "the cloud", for the line under a summary.
    var aiRunsInCloud: Bool { writer.engine == .cloud }
    var appleAIAvailable: Bool { writer.appleAvailable }
    var qwen: QwenEngine { writer.qwen }
    var cloud: CloudAI { writer.cloud }
    private var cloudWatcher: AnyCancellable?
    private var accountWatcher: AnyCancellable?
    private var upgradeWatcher: AnyCancellable?
    private var giftWatchers: [AnyCancellable] = []

    /// Which model the AI styles use on this Mac.
    var aiEngineName: String {
        switch writer.engine {
        case .cloud: return writer.cloud.label
        case .apple: return "Apple AI"
        case .qwen: return "Qwen (on this Mac)"
        case nil: return "None yet"
        }
    }

    /// Downloads (first time) and loads Qwen.
    func downloadQwen() {
        Task { await writer.qwen.load() }
    }

    private var hotkeyRunning = false
    private var permissionTimer: Timer?
    private var currentID = 0
    private var committedID: Int?
    /// The app you were in when you started speaking.
    private var targetAppName: String?

    /// Plain-English state of the Right Option shortcut, shown in the menu and Settings.
    @Published var hotkeyStatus = "Shortcut: starting…"
    /// Only sets the status when it changes, since every set redraws every open screen.
    private func setHotkeyStatus(_ text: String) { if hotkeyStatus != text { hotkeyStatus = text } }

    var statusLine: String {
        switch phase {
        case .idle: return hotkeyRunning ? "Sayd is ready" : "Shortcut isn't working, see Settings"
        case .listening: return "Listening…"
        case .transcribing: return "Writing…"
        case .polishing: return "Polishing…"
        case .error(let message): return message
        }
    }

    // MARK: Start-up

    func start() {
        // Keep the starting style (Structure for new installs), so it doesn't change once setup is done.
        if UserDefaults.standard.string(forKey: "writingMode") == nil {
            UserDefaults.standard.set(writingMode.rawValue, forKey: "writingMode")
        }
        overlay.attach(state: self)
        // An important update finished downloading: the pill says so for a few seconds, with Restart.
        Updates.shared.onImportantReady = { [weak self] in
            guard let self, self.phase == .idle else { return }
            self.showNotice(.update, seconds: 8)
        }
        hotkey.key = pushKey
        pruneHistory()
        pruneFailed()
        RecordingStore.prune(history)
        CelebrationCheck.seed(stats)
        // New words from your dictations, once Sayd has settled in.
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            self?.learnWords(force: true)
            if let self { StyleLearner.shared.learn(from: self.history) }
        }
        warmUpAudio()
        #if DEBUG
        LagWatch.start(self)
        #endif
        if lastTranscript.isEmpty { lastTranscript = history.first?.cleaned ?? "" }
        recorder.onLevel = { [weak self] level in
            Task { @MainActor in self?.pushLevel(CGFloat(level)) }
        }
        aiStatus = AIStatus.describe()
        // Refresh the window whenever Qwen's download or loading status changes.
        qwenWatcher = writer.qwen.objectWillChange.sink { [weak self] _ in
            self?.objectWillChange.send()
        }
        cloudWatcher = writer.cloud.objectWillChange.sink { [weak self] _ in
            self?.objectWillChange.send()
        }
        // Plan, sign-in and cloud word changes refresh every screen, the menu and the pill.
        accountWatcher = Account.shared.objectWillChange.sink { [weak self] _ in
            self?.objectWillChange.send()
        }
        // Just upgraded: open the window and show the welcome, which stays until you close it.
        upgradeWatcher = NotificationCenter.default.publisher(for: Account.upgraded).sink { [weak self] note in
            guard let self else { return }
            let founder = (note.object as? Bool) ?? false
            self.openMainWindow?()
            self.celebrationQueue.insert(.pro(founder: founder, seat: Account.shared.founderSeat), at: 0)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.showNextCelebration() }
        }
        // A gift was opened (from Plan and account or a gift link): open the window and show it.
        giftWatchers = [
            NotificationCenter.default.publisher(for: Account.giftOpened).sink { [weak self] note in
                guard let self, let opened = note.object as? Account.GiftOpened else { return }
                self.openMainWindow?()
                self.enteringGiftCode = false
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.giftOpened = opened }
            },
            NotificationCenter.default.publisher(for: Account.giftFailed).sink { [weak self] note in
                guard let self else { return }
                self.openMainWindow?()
                self.flash((note.object as? String) ?? "That gift couldn't be opened. Try the code in Plan and account.")
            },
        ]
        // If you use an AI style and Qwen is already downloaded, load it in the background.
        if writingMode.usesAI, writer.engine == .qwen { downloadQwen() }

        hotkey.onPress = { [weak self] time in
            self?.talkKeyDown = true
            self?.keyPressed(at: time)
        }
        hotkey.onRelease = { [weak self] valid, isTap, time in
            self?.talkKeyDown = false
            self?.keyReleased(valid, isTap: isTap, at: time)
        }
        hotkey.onPasteLast = { [weak self] in self?.pasteLastShortcut() }
        hotkey.onSwitchStyle = { [weak self] index in self?.switchStyleShortcut(index) }
        // The same shortcuts as system hot keys, which also work while secure keyboard entry is on.
        SaydShortcuts.shared.onPasteLast = { [weak self] in self?.pasteLastShortcut() }
        SaydShortcuts.shared.onSwitchStyle = { [weak self] index in self?.switchStyleShortcut(index) }
        SaydShortcuts.shared.start()
        hotkey.keysHandledElsewhere = SaydShortcuts.shared.keyCodes
        hotkey.onEscape = { [weak self] in self?.escapePressed() ?? false }

        refreshPermissions()
        refreshMicrophones()
        // Before setup is finished, the setup screens ask for access one step at a time.
        if UserDefaults.standard.bool(forKey: "setupDone") {
            if !micGranted { requestMicrophone() }
            if !accessibilityGranted { Permissions.promptAccessibility() }
        }
        SFSpeechRecognizer.requestAuthorization { _ in }

        startHotkeyIfPossible()
        // Keep checking until Accessibility is granted, then start the hotkey.
        permissionTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.refreshPermissions()
                let ai = AIStatus.describe()
                if ai != self.aiStatus { self.aiStatus = ai }
                self.refreshMicrophones()
                self.startHotkeyIfPossible()
            }
        }

        // Download Apple's speech model for this language in the background.
        prepareSpeech()
    }

    /// While recording a new talk key, every key press goes to `handler` and nothing else sees it
    /// (not dictation, not other apps, and macOS shortcuts as far as the listener can stop them).
    /// Pass nil to stop. Returns false when the keyboard listener isn't running (no Accessibility yet).
    func recordKeys(_ handler: ((KeyEventKind, Int, Set<Int>) -> Void)?) -> Bool {
        if handler != nil && !hotkeyRunning { return false }
        hotkey.recorder = handler
        return handler != nil
    }

    private func startHotkeyIfPossible() {
        guard accessibilityGranted else {
            if hotkeyRunning { hotkey.stop() }
            hotkeyRunning = false
            setHotkeyStatus("Shortcut: needs Accessibility access")
            return
        }
        if hotkeyRunning {
            hotkey.reviveIfNeeded()
            if hotkey.isHealthy {
                setHotkeyStatus("Shortcut: working")
                return
            }
            // Still off after reviving: rebuild it.
            hotkey.stop()
            hotkeyRunning = false
        }
        hotkeyRunning = hotkey.start()
        hotkeyStatus = hotkeyRunning
            ? "Shortcut: working"
            : "Shortcut: blocked by macOS. Remove Sayd from Accessibility and add it again"
    }

    func prepareSpeech() {
        speechStatus = "Speech model: downloading…"
        Task {
            let ready = await speech.prepare()
            speechReady = ready
            speechStatus = ready ? "Speech model: ready" : "Speech model: couldn't download, retrying soon"
            if !ready {
                try? await Task.sleep(for: .seconds(30))
                prepareSpeech()
            }
        }
    }

    func refreshMicrophones() {
        let devices = AudioDevices.inputDevices()
        if devices != microphones { microphones = devices }
    }

    /// Only sets what changed: every set redraws every open screen, and this runs every 2 seconds.
    func refreshPermissions() {
        let mic = Permissions.microphoneGranted, ax = Permissions.accessibilityGranted
        if mic != micGranted { micGranted = mic }
        if ax != accessibilityGranted { accessibilityGranted = ax }
    }

    func requestMicrophone() {
        Task {
            let granted = await Permissions.requestMicrophone()
            micGranted = granted
            if !granted { Permissions.openMicrophoneSettings() }
        }
    }

    func requestAccessibility() {
        Permissions.promptAccessibility()
        Permissions.openAccessibilitySettings()
    }

    func copyLast() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(lastTranscript, forType: .string)
    }

    // MARK: Dictation

    private func beginDictation() {
        SaydAPI.dictationID = UUID().uuidString
        if keyTesting {
            keyTestHits += 1
            return
        }
        if micTesting { stopMicTest() }
        guard phase == .idle || isError else { return }
        noticeID += 1
        notice = nil
        // No account, no dictation (Yves, 11 Nov 2026): the talk key works only once you're signed in and setup is
        // finished. Until then nothing is recorded, and the pill asks you to open Sayd. Setup's own practice still works.
        Account.shared.refreshIfStale()
        rewriteFailed = nil
        let hasAccount = Account.shared.signedIn
        let settingUp = !UserDefaults.standard.bool(forKey: "setupDone")
        if !hasAccount || (settingUp && !practicing) {
            Telemetry.count("gate", hasAccount ? "setup_unfinished" : "signed_out")
            showNotice(.signIn(signedIn: hasAccount), seconds: 8)
            return
        }
        // Too old to work with Sayd's server: the window shows Update Sayd to keep dictating.
        if Updates.shared.required {
            showNotice(.update, seconds: 6)
            openMainWindow?()
            NSApp.activate()
            return
        }
        guard micGranted else {
            show(error: "Allow microphone access in the Sayd menu")
            return
        }
        guard speechReady else {
            show(error: "Speech model is still downloading, try again soon")
            return
        }

        currentID += 1
        let id = currentID
        committedID = nil
        liveText = ""
        // Where the time goes between the key and the mic (Debug builds print it).
        let up = { ProcessInfo.processInfo.systemUptime }
        var marks = [String(format: "waited %.0f", (up() - lastPressAt) * 1000)]
        var last = up()
        let mark: (String) -> Void = { name in marks.append(String(format: "%@ %.0f", name, (up() - last) * 1000)); last = up() }
        targetApp = FrontApp.current()
        targetAppName = targetApp?.name ?? NSWorkspace.shared.frontmostApplication?.localizedName
        meter.reset()
        recordingStartedAt = Date()
        phase = .listening
        mark("app")
        // The sound first: it's the quickest sign that Sayd heard the key. The pill follows.
        playSound("Tink")
        mark("sound")
        if showPill { overlay.show() }
        mark("pill")
        // Free plan: once this week's 4,000 cloud words are used, everything runs on this Mac until Monday.
        Account.shared.refreshWeek()
        let cloudOK = Account.shared.canUseCloud
        writer.cloudAllowed = cloudOK
        usedCloud = false
        writer.prewarm(style(for: targetApp?.bundleID))
        mark("plan and writer")

        let micStream: AsyncStream<AVAudioPCMBuffer>
        do {
            micStream = try recorder.start(device: AudioDevices.resolve(uid: selectedMicrophoneUID))
        } catch {
            show(error: "Couldn't start the microphone")
            return
        }
        mark("mic")
        debugLog(String(format: "Sayd: talk key to mic open in %.0f ms (", (up() - lastPressAt) * 1000) + marks.joined(separator: ", ") + " ms)")
        // Keep music and videos out of the mic while you talk (Settings, General, While you talk).
        AudioDucker.shared.begin()

        // The audio goes to Apple's engine and, with Whisper on, is also kept for Whisper.
        let useWhisper = speechChoice == .whisper && WhisperCloud.isReady && cloudOK
        let (appleStream, appleInput) = AsyncStream<AVAudioPCMBuffer>.makeStream()
        // The recording is also kept in memory until the dictation is pasted, so one that fails can be tried again.
        let audioTask = Task.detached { () -> [Int16] in
            var collector = PCM16Collector()
            for await buffer in micStream {
                MicLevels.shared.add(buffer)
                collector.append(buffer)
                appleInput.yield(buffer)
            }
            appleInput.finish()
            return collector.samples
        }
        currentAudio = (id, audioTask)
        let vocabulary = dictionary.map(\.word)
        let whisperTask: Task<String, Error>? = useWhisper ? Task { [weak self] in
            let samples = await audioTask.value
            // Only upload when you actually let go to paste, not for a tap or a cancel.
            let wanted = await MainActor.run { self?.committedID == id }
            guard wanted else { throw CancellationError() }
            return try await WhisperCloud.transcribe(samples: samples, vocabulary: vocabulary)
        } : nil

        Task { [weak self] in
            guard let self else { return }
            do {
                var text = try await self.speech.transcribe(stream: appleStream) { partial in
                    Task { @MainActor in
                        if self.currentID == id, self.phase == .listening { self.liveText = partial }
                    }
                }
                if let whisperTask {
                    let appleHeard = text
                    let appleConfidence = self.speech.lastConfidence
                    do {
                        var heard = try await whisperTask.value
                        // Developer options: Apple's engine against Whisper, numbers only (SpeechCompare).
                        SpeechCompare.record(apple: appleHeard, whisper: heard, confidence: appleConfidence,
                                             seconds: self.recordingStartedAt.map { Date().timeIntervalSince($0) } ?? 0,
                                             pidgin: self.style(for: self.targetApp?.bundleID) == .pidgin)
                        // Nothing was said: Apple's engine heard no words, and Whisper made up something for the silence
                        // ("Thank you.", "Sigh.", "Thanks for watching!"). Apple hears any real word, even a short one,
                        // so when it heard nothing, a reply of three words or fewer, or a known silence phrase, is dropped.
                        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                           Self.isSilencePhrase(heard) || Stats.words(heard) <= 3 {
                            debugLog("Sayd: Whisper heard \"\(heard)\" in silence, ignoring it")
                            heard = ""
                        }
                        if !heard.isEmpty {
                            text = heard
                            self.usedCloud = true
                        }
                    } catch is CancellationError {
                    } catch {
                        debugLog("Sayd: Whisper failed, using Apple's words instead:", error)
                        Telemetry.count("fallback", "whisper_failed")
                    }
                }
                if self.failNextDictation, self.committedID == id {
                    self.failNextDictation = false
                    self.committedID = nil
                    self.saveFailed(id: id, reason: "Failed on purpose for testing")
                    return
                }
                self.finish(id: id, text: text)
            } catch {
                debugLog("Sayd: transcription failed:", error)
                // Ignore failures from a dictation that was already cancelled or replaced.
                guard self.currentID == id else { return }
                if self.phase == .listening || self.committedID == id {
                    self.committedID = nil
                    whisperTask?.cancel()
                    if case SpeechError.noAudio = error {
                        self.recorder.stop()
                        AudioDucker.shared.end()
                        self.handsFree = false
                        self.phase = .idle
                        self.showNotice(.nothingHeard, seconds: 3)
                    } else {
                        self.saveFailed(id: id, reason: "Couldn't turn it into text")
                    }
                }
            }
        }
    }

    private func endDictation(commit: Bool) {
        guard phase == .listening else { return }
        recorder.stop()
        AudioDucker.shared.end()
        lastSpeakSeconds = recordingStartedAt.map { Date().timeIntervalSince($0) }
        recordingStartedAt = nil
        if commit {
            let id = currentID
            committedID = id
            releasedAt = Date()
            playSound("Pop")
            phase = .transcribing
            // Safety net: never stay stuck on "Writing…". A long dictation goes to Whisper in pieces, so it gets longer
            // (15 s, plus about 6 s for every minute spoken).
            let wait = 15 + (lastSpeakSeconds ?? 0) * 0.1
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
                guard let self, self.committedID == id, self.phase == .transcribing else { return }
                self.committedID = nil
                self.saveFailed(id: id, reason: "That took too long")
            }
        } else {
            // A quick tap, or another key pressed while holding: do nothing.
            phase = .idle
            overlay.hide()
        }
    }

    private func finish(id: Int, text: String) {
        guard committedID == id else { return }

        speechDoneAt = Date()
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let instant = TextCleaner.clean(raw, options: cleanup, dictionary: dictionary)
        guard !instant.isEmpty else {
            committedID = nil
            retrying = nil
            phase = .idle
            overlay.hide()
            return
        }

        let mode = style(for: targetApp?.bundleID)
        // How this person writes in this app, learned on this Mac (Pro). Taken now, before the app in front changes.
        let learnedNote = StyleLearner.shared.note(for: targetApp?.bundleID, mode: mode)
        if mode.usesAI && !writer.isAvailable {
            debugLog("Sayd: \(mode.title) needs an AI model. Download Qwen in Settings. Pasting the Instant version.")
        } else {
            debugLog("Sayd: writing style is \(mode.title), using \(aiEngineName)")
        }
        guard mode.usesAI, writer.isAvailable else {
            deliver(id: id, raw: raw, text: instant, mode: .instant, engine: nil)
            if mode.usesAI, case .downloading = qwen.status, !cloud.isReady {
                showNotice(.downloading, seconds: 4)
            }
            return
        }

        if writer.engine == .cloud { usedCloud = true }
        let engineLabel = aiEngineName
        phase = .polishing
        Task { [weak self] in
            guard let self else { return }
            var final = instant
            self.rewriteFailed = nil
            var usedMode = mode
            var usedEngine: String? = engineLabel
            // Free: decided before writing, so a dictation that ends the taste still counts in full.
            let tasting = Account.shared.usesTaste(mode)
            do {
                // Your own style settings are part of Pro.
                let tuning = Account.shared.isPro ? StyleTuning.load(mode) : StyleTuning.standard(for: mode)
                let rewritten: String
                do {
                    rewritten = try await self.writer.rewrite(instant, mode: mode, vocabulary: self.dictionary, tuning: tuning, learned: learnedNote)
                } catch let failure where !(failure is AIWriter.Failure) && !(failure is CancellationError) {
                    // The AI service didn't answer (busy, a dropped connection): one more try before giving up.
                    debugLog("Sayd: AI rewrite failed, trying once more:", failure)
                    Telemetry.count("fallback", "rewrite_retry")
                    rewritten = try await self.writer.rewrite(instant, mode: mode, vocabulary: self.dictionary, tuning: tuning, learned: learnedNote)
                }
                // The model can undo dictionary spellings, so apply them again. Then your sign-off, if you set one.
                final = tuning.finish(TextCleaner.tidy(TextCleaner.applyDictionary(rewritten, self.dictionary)))
                debugLog("Sayd: AI rewrite done (\(instant.count) → \(final.count) characters)")
            } catch {
                debugLog("Sayd: AI rewrite skipped, pasting the instant version:", error)
                Telemetry.count("fallback", "rewrite_failed")
                // Why, without any of the text: the pill says the style didn't go through, and the counts show the cause.
                let reason: String
                switch error {
                case AIWriter.Failure.timedOut: reason = "timed_out"
                case AIWriter.Failure.suspicious: reason = "check_rejected"
                case AIWriter.Failure.tooLong: reason = "too_long"
                case AIWriter.Failure.unavailable: reason = "no_model"
                default: reason = "service_error"
                }
                Telemetry.count("rewrite_failed", reason)
                self.rewriteFailed = mode
                // A long dictation still gets paragraphs, so it never lands as one block.
                if mode == .structure { final = TextCleaner.paragraphs(instant) }
                usedMode = .instant
                usedEngine = nil
            }
            self.deliver(id: id, raw: raw, text: final, mode: usedMode, engine: usedEngine)
            // The weekly taste of Pro (Free): count what a Pro style wrote. When it runs out, say so in the pill.
            if tasting, usedMode != .instant, !self.practicing,
               Account.shared.addTasteWords(Stats.words(final)) {
                Telemetry.count("limit", "taste_used")
                // After the Pasted pill, so Undo stays reachable.
                DispatchQueue.main.asyncAfter(deadline: .now() + 4.2) { [weak self] in
                    guard let self, self.phase == .idle else { return }
                    self.showNotice(.tasteUsed, seconds: 6)
                }
            }
        }
    }

    private func deliver(id: Int, raw: String, text: String, mode: WritingMode, engine: String?) {
        guard committedID == id else { return }
        // How long you waited, split into speech and AI, so we can see what's slow.
        let now = Date()
        let total = releasedAt.map { now.timeIntervalSince($0) }
        let speech = zip2(releasedAt, speechDoneAt).map { $1.timeIntervalSince($0) }
        let ai = speechDoneAt.map { now.timeIntervalSince($0) }
        debugLog(String(format: "Sayd: timing: speech %.2fs, cleanup + AI %.2fs, total %.2fs (%@)",
                     speech ?? -1, ai ?? -1, total ?? -1, engine ?? "Instant"))
        committedID = nil
        phase = .idle
        overlay.hide()
        lastTranscript = text
        // The recording is kept with the dictation in History (RecordingStore, 3 Dec 2026), so it can be played and saved.
        let keepAudio = currentAudio?.id == id ? currentAudio?.samples : nil
        if currentAudio?.id == id { currentAudio = nil }
        let retry = retrying
        retrying = nil
        let retrySamples = retry.flatMap { $0.item.audioFile.flatMap(FailedStore.loadAudio) }
        if let retry { removeFailed(retry.item.id) }
        let sameAppRecently = lastPaste.map { $0.app == targetAppName && Date().timeIntervalSince($0.date) < 120 } ?? false
        if practicing {
            practiceResult = PracticeResult(raw: raw, text: text)
        } else if copyOnly || retry?.paste == false {
            copy(text)
            showNotice(.pasted(words: Stats.words(text), raw: raw, copied: true), seconds: 2.5)
        } else {
            Paster.paste(Paster.withLeadingSpace(text, sameAppRecently: sameAppRecently))
            showNotice(.pasted(words: Stats.words(text), raw: raw, copied: false), seconds: 4)
        }
        lastPaste = (targetAppName, Date())
        if let entryID = addToHistory(raw: raw, cleaned: text, mode: mode, seconds: total, engine: engine), !practicing {
            if let retrySamples { RecordingStore.save(retrySamples, id: entryID) }
            else if let keepAudio { Task.detached { let samples = await keepAudio.value; RecordingStore.save(samples, id: entryID) } }
        }
        if !practicing {
            // Counts toward the week question's success moments, and now and then asks with thumbs on the pill once
            // the Pasted notice is gone (Feedback.swift). Copies from History don't ask.
            Feedback.dictationWentThrough(seed: history.count)
            if retry == nil, !copyOnly, Feedback.thumbsNow(dictations: history.count) {
                let app = targetAppName
                DispatchQueue.main.asyncAfter(deadline: .now() + 4.3) { [weak self] in
                    guard let self, self.phase == .idle, self.notice == nil || {
                        if case .pasted = self.notice { return true }; return false
                    }() else { return }
                    self.showNotice(.thumbs(mode: mode, app: app), seconds: 6)
                }
            }
        }
        // What you do with an AI style's result teaches Sayd how you write (StyleLearner, Pro). Counts only.
        if !practicing {
            StyleLearner.shared.pasted(bundleID: targetApp?.bundleID, mode: mode)
            StyleLearner.shared.learn(from: history)
        }
        // Anonymous usage data (Telemetry.swift): which engine, how long, which style. Never the words.
        if !practicing {
            let words = Stats.words(text)
            Telemetry.count("dictation", usedCloud ? "cloud" : "this_mac", total: words)
            Telemetry.count("length", Telemetry.bucket(words: words))
            Telemetry.count("style", mode.rawValue)
        }
        // Count the words toward this week's cloud words. Crossing the limit shows the pill reminder,
        // and the limit sheet the next time the window is open.
        if usedCloud && !practicing {
            usedCloud = false
            if Account.shared.addCloudWords(Stats.words(text)) {
                Telemetry.count("limit", "reached")
                showNotice(.limitReached, seconds: 6)
            }
        }
    }

    private var releasedAt: Date?
    /// Whether this dictation used Whisper or cloud polishing, so its words count toward the weekly cloud words.
    private var usedCloud = false
    private var speechDoneAt: Date?

    private func zip2(_ a: Date?, _ b: Date?) -> (Date, Date)? {
        guard let a, let b else { return nil }
        return (a, b)
    }

    /// Where and when Sayd last pasted, to decide whether the next dictation needs a space in front.
    private var lastPaste: (app: String?, date: Date)?

    // MARK: History and dictionary

    @discardableResult
    private func addToHistory(raw: String, cleaned: String, mode: WritingMode, seconds: Double?, engine: String?) -> UUID? {
        guard historyKeepDays != 0 else { return nil }
        let before = stats
        defer {
            celebrate(CelebrationCheck.newMoments(before: before, after: stats))
        }
        let entry = HistoryEntry(
            date: Date(), raw: raw, cleaned: cleaned, appName: targetAppName,
            mode: mode, seconds: seconds, engine: engine,
            bundleID: targetApp?.bundleID, speakSeconds: lastSpeakSeconds
        )
        history = Array(([entry] + history).prefix(Store.historyLimit))
        learnWords()
        return entry.id
    }

    func deleteHistory(_ entry: HistoryEntry) {
        history.removeAll { $0.id == entry.id }
        RecordingStore.delete(entry.id)
        flash("Dictation deleted")
    }

    func clearHistory() {
        history = []
        RecordingStore.deleteAll()
        for item in failed { FailedStore.deleteAudio(item.audioFile) }
        failed = []
    }

    // MARK: Dictations that didn't go through

    /// Keeps the recording (and any words heard) of a dictation that failed, and offers Try again in the pill.
    /// Under half a second of audio isn't worth keeping: that shows the old error instead.
    private func saveFailed(id: Int, reason given: String) {
        // No internet says so, instead of blaming Sayd (Yves, 21 Nov 2026). Anything else is ours: it's reported to
        // crash reports (when they're on) so we hear about it without anyone writing in.
        let online = Net.online
        let reason = online ? given : "No internet connection"
        Feedback.noteFailure(reason)
        if online { CrashReports.reportProblem(given) }
        let heard = liveText.trimmingCharacters(in: .whitespacesAndNewlines)
        let audio = currentAudio?.id == id ? currentAudio?.samples : nil
        currentAudio = nil
        let appName = targetAppName
        let bundleID = targetApp?.bundleID
        let mode = style(for: bundleID)
        let spoke = lastSpeakSeconds
        recorder.stop()
        AudioDucker.shared.end()
        handsFree = false
        waitingForSecondTap = false
        Task { [weak self] in
            guard let self else { return }
            let samples = await audio?.value ?? []
            guard samples.count >= 8_000, let file = FailedStore.saveAudio(samples) else {
                self.show(error: reason + ", try again")
                return
            }
            let item = FailedDictation(date: Date(), appName: appName, bundleID: bundleID, mode: mode, reason: reason,
                                       speakSeconds: spoke, heard: heard, audioFile: file)
            self.failed.insert(item, at: 0)
            self.pruneFailed()
            self.phase = .idle
            Telemetry.count("failed", "saved")
            self.showNotice(.failed(item.id), seconds: 12)
        }
    }

    /// Sends a failed dictation's recording again: Whisper when the cloud is on, otherwise Apple's engine on this Mac,
    /// then the same writing style as before. From the pill it pastes into the same app if that app is still in front;
    /// from History it copies, because Sayd's window is in front.
    func retry(_ failedID: UUID, fromPill: Bool) {
        guard let item = failed.first(where: { $0.id == failedID }), phase == .idle || isError else { return }
        guard let file = item.audioFile, let samples = FailedStore.loadAudio(file) else {
            removeFailed(failedID)
            flash("That recording is gone, so it can't be tried again")
            return
        }
        dismissNotice()
        currentID += 1
        let id = currentID
        committedID = id
        releasedAt = Date()
        speechDoneAt = nil
        liveText = item.heard
        targetApp = FrontApp(name: item.appName ?? "", bundleID: item.bundleID, icon: nil)
        targetAppName = item.appName
        lastSpeakSeconds = item.speakSeconds
        retrying = (item, fromPill && FrontApp.current()?.bundleID == item.bundleID)
        phase = .transcribing
        if showPill { overlay.show() }
        Account.shared.refreshWeek()
        let cloudOK = Account.shared.canUseCloud
        writer.cloudAllowed = cloudOK
        usedCloud = false
        let useWhisper = speechChoice == .whisper && WhisperCloud.isReady && cloudOK
        let vocabulary = dictionary.map(\.word)
        Telemetry.count("failed", "retried")

        Task { [weak self] in
            guard let self else { return }
            do {
                var text = ""
                if useWhisper {
                    do {
                        text = try await WhisperCloud.transcribe(samples: samples, vocabulary: vocabulary)
                        if !text.isEmpty { self.usedCloud = true }
                    } catch {
                        debugLog("Sayd: retry with Whisper failed, trying Apple's engine:", error)
                    }
                }
                if text.isEmpty {
                    text = try await self.speech.transcribe(stream: FailedStore.stream(samples)) { _ in }
                }
                self.finish(id: id, text: text)
            } catch {
                debugLog("Sayd: retry failed:", error)
                self.retryFailedAgain(id: id, item: item, fromPill: fromPill)
            }
        }
        // Safety net, like a normal dictation's.
        DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in
            guard let self, self.committedID == id, self.phase == .transcribing else { return }
            self.retryFailedAgain(id: id, item: item, fromPill: fromPill)
        }
    }

    private func retryFailedAgain(id: Int, item: FailedDictation, fromPill: Bool) {
        guard committedID == id else { return }
        committedID = nil
        retrying = nil
        phase = .idle
        showNotice(.failed(item.id), seconds: 12)
        if !fromPill { flash("It still didn't go through. Try again in a moment.") }
    }

    func removeFailed(_ failedID: UUID) {
        guard let item = failed.first(where: { $0.id == failedID }) else { return }
        FailedStore.deleteAudio(item.audioFile)
        failed.removeAll { $0.id == failedID }
        if case .some(.failed(let shown)) = notice, shown == failedID { dismissNotice() }
    }

    /// Removes any recording that no longer belongs to a failed dictation. Failed dictations themselves are kept until
    /// they're tried again or deleted, however old (3 Dec 2026; was 24 hours).
    func pruneFailed() {
        let kept = Set(failed.compactMap(\.audioFile))
        for file in FailedStore.audioFiles() where !kept.contains(file) { FailedStore.deleteAudio(file) }
    }

    func copy(_ text: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        flash("Copied to your clipboard")
    }

    /// A short message at the bottom of the main window, like "Copied to your clipboard".
    @Published var toast: String?
    /// The confirm dialog on screen, if any.
    @Published var confirm: ConfirmRequest?
    /// Plan and account's "Have a code?" dialog is open.
    @Published var enteringGiftCode = false
    /// The feedback screen over the window (week question, feedback sheet or thank you), if any. FeedbackViews.swift.
    @Published var feedback: FeedbackSheet?

    /// Opens the feedback sheet over Sayd's window, bringing the window forward if it's closed.
    func openFeedback(_ source: Feedback.Source, answer: String? = nil, style: String? = nil, app: String? = nil) {
        dismissNotice()
        if source != .settings && source != .pro {
            openMainWindow?()
            NSApp.activate()
        }
        feedback = .tell(source: source, answer: answer, style: style, app: app)
    }

    /// Thumbs on the pill. Up is counted. Down opens the feedback sheet with the dictation's style and app (never
    /// its words).
    func thumbs(up: Bool, mode: WritingMode, app: String?) {
        dismissNotice()
        if up {
            Task { await Feedback.send(.thumbs, answer: "up", style: mode.title, app: app) }
        } else {
            openFeedback(.thumbs, answer: "down", style: mode.title, app: app)
        }
    }

    /// Asks the week question when the window opens at a success moment (Feedback.momentNow): on Home, signed in,
    /// with nothing else over the window, after a moment so it doesn't land on top of the opening animation.
    func askWeekIfDue() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self, self.page == .home, self.feedback == nil, self.celebration == nil, self.confirm == nil,
                  self.sharing == nil, !self.enteringGiftCode, self.giftOpened == nil, !Account.shared.limitSheetShowing,
                  NSApp.isActive,
                  let moment = Feedback.momentNow(streak: self.stats.streak, isPro: Account.shared.isPro, dictations: self.history.count)
            else { return }
            self.feedback = .week(moment: moment)
        }
    }
    /// A gift that was just opened, shown over the window until closed.
    @Published var giftOpened: Account.GiftOpened?
    /// The share window, when open (ShareImages.swift).
    @Published var sharing: ShareRequest?

    /// Opens the share window on one of Sayd's moments.
    func share(_ place: SharePlace, weeksAgo: Int = 0, gift: Account.GiftOpened? = nil) {
        sharing = ShareRequest(place: place, weeksAgo: weeksAgo, gift: gift)
    }
    /// The "Add an app" picker is open.
    @Published var pickingApp = false
    /// The celebration on screen in the window, if any. More can wait in the queue.
    @Published var celebration: Celebration?
    private var celebrationQueue: [Celebration] = []

    private func celebrate(_ moments: [Celebration]) {
        guard !moments.isEmpty else { return }
        celebrationQueue.append(contentsOf: moments)
        if NSApp.isActive && DockIcon.mainWindowOpen {
            showNextCelebration()
            return
        }
        // You're in another app: a short note in the pill once the Pasted note is gone.
        // Level ups and streaks wait and play in full next time you open Sayd.
        let first = moments[0]
        DispatchQueue.main.asyncAfter(deadline: .now() + 4.3) { [weak self] in
            guard let self, self.phase == .idle else { return }
            self.showNotice(.celebrate(first.pillText, icon: first.icon), seconds: 3.5)
        }
        celebrationQueue.removeAll { !$0.isBig }
    }

    /// Runs a sample through a style with your current settings, for "Try it" in the style editor.
    func tryStyle(_ mode: WritingMode, on sample: String) async -> String? {
        guard mode.usesAI, writer.isAvailable else { return nil }
        let instant = TextCleaner.clean(sample, options: cleanup, dictionary: dictionary)
        let tuning = StyleTuning.load(mode)
        do {
            let rewritten = try await writer.rewrite(instant, mode: mode, vocabulary: dictionary, tuning: tuning)
            return tuning.finish(TextCleaner.tidy(TextCleaner.applyDictionary(rewritten, dictionary)))
        } catch {
            debugLog("Sayd: style preview failed:", error)
            return nil
        }
    }

    /// Plays each kind of celebration once, so you can see them without waiting to earn them.
    func previewCelebrations() {
        let stats = Stats(history: history, goal: dailyGoal)
        celebrationQueue = [
            .levelUp(level: stats.level, title: stats.levelTitle),
            .streak(days: 7),
            .badge(title: "Zero fillers", icon: "hi-star"),
            .goal(words: dailyGoal, streak: max(stats.streak, 1)),
            .pro(founder: false, seat: nil),
            .pro(founder: true, seat: 12),
        ]
        celebration = nil
        showNextCelebration()
    }

    func showNextCelebration() {
        guard celebration == nil, !celebrationQueue.isEmpty else { return }
        celebration = celebrationQueue.removeFirst()
    }

    /// "Try Polish now" on the Welcome to Pro screen: switch to Polish and close it.
    func tryPolishAfterUpgrade() {
        writingMode = .polish
        celebrationDone()
        flash("Polish is on. Hold your talk key and try it.")
    }

    func celebrationDone() {
        celebration = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in self?.showNextCelebration() }
    }
    private var toastID = 0

    func flash(_ message: String) {
        toastID += 1
        let id = toastID
        toast = message
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) { [weak self] in
            guard let self, self.toastID == id else { return }
            self.toast = nil
        }
    }

    /// Adds a word, or merges the "heard as" list if the word is already there.
    func addWord(_ word: String, heardAs: String) {
        Telemetry.count("feature", "dictionary_add")
        let word = word.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !word.isEmpty else { return }
        let variants = heardAs
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && $0.caseInsensitiveCompare(word) != .orderedSame }

        if let index = dictionary.firstIndex(where: { $0.word.caseInsensitiveCompare(word) == .orderedSame }) {
            var entry = dictionary[index]
            entry.word = word
            for variant in variants where !entry.heardAs.contains(where: { $0.caseInsensitiveCompare(variant) == .orderedSame }) {
                entry.heardAs.append(variant)
            }
            dictionary[index] = entry
        } else {
            dictionary.append(DictionaryEntry(word: word, heardAs: variants))
        }
    }

    func removeWord(_ entry: DictionaryEntry) {
        dictionary.removeAll { $0.id == entry.id }
        // A word you took out is never learned again (WordLearner, DictionaryScreen.swift).
        WordLearner.dismiss(entry.word)
        foundWords.removeAll { $0.id == entry.word.lowercased() }
    }

    // MARK: The Dictionary fills itself (Pro)

    /// Words you use often that the Dictionary doesn't have yet. Pro adds them by itself; Free sees them with the Pro chip.
    @Published var foundWords: [WordLearner.Found] = []
    /// Learning is on (the switch on the Dictionary page).
    @Published var learningWords: Bool = WordLearner.isOn {
        didSet {
            WordLearner.isOn = learningWords
            if learningWords { learnWords(force: true) }
        }
    }
    private var lastLearnAt = Date.distantPast

    /// Reads your dictations for new words, at most every 3 minutes unless forced (opening the Dictionary, the switch).
    /// With Pro and learning on, adds up to five at a time, marked "Learned".
    func learnWords(force: Bool = false) {
        guard !learningRunning, force || Date().timeIntervalSince(lastLearnAt) > 180 else { return }
        lastLearnAt = Date()
        learningRunning = true
        Task { [weak self] in
            guard let self else { return }
            let found = await WordLearner.candidates(history: self.history, dictionary: self.dictionary)
            self.learningRunning = false
            // Words added while Sayd was counting are left out.
            let known = Set(self.dictionary.map { $0.word.lowercased() })
            self.applyLearned(found.filter { !known.contains($0.word.lowercased()) })
        }
    }

    /// Only one count at a time (it runs in the background).
    private var learningRunning = false

    private func applyLearned(_ found: [WordLearner.Found]) {
        guard Account.shared.isPro, learningWords else {
            foundWords = found
            return
        }
        let adding = Array(found.prefix(WordLearner.maxPerPass))
        foundWords = []
        guard !adding.isEmpty else { return }
        dictionary.append(contentsOf: adding.map { DictionaryEntry(word: $0.word, heardAs: [], learned: true) })
        Telemetry.count("feature", "dictionary_learned", total: adding.count)
        flash(adding.count == 1 ? "Sayd learned \(adding[0].word)" : "Sayd learned \(adding.count) new words")
    }

    // MARK: Writing test (Developer options, Yves 9 Nov 2026)

    /// Progress of the writing test: "12 of 88", nil when it isn't running.
    @Published var writingTestProgress: String?

    /// The AI style that didn't go through for the dictation just pasted (it was pasted as Instant). The pill says so.
    @Published var rewriteFailed: WritingMode?

    /// Runs writing-test.json from a folder you pick through Sayd's cloud writer, once per prompt variant, and saves
    /// writing-results.json beside it, so new prompts can be compared with today's on the same dictations and model.
    /// The test file and the results stay in that folder. File shape:
    /// { "variants": { "new": { "polish": { "instructions": "...", "reminder": "..." }, ... } },
    ///   "items": [ { "id": "...", "mode": "polish|structure|pidgin|pidginPro", "raw": "..." } ] }
    /// The variant "current" (the app's own prompts) always runs first.
    func runWritingTest(folder: URL) async {
        struct Prompt: Codable { var instructions: String; var reminder: String }
        struct Item: Codable { var id: String; var mode: String; var raw: String }
        struct TestFile: Codable { var variants: [String: [String: Prompt]]; var items: [Item] }
        struct Result: Codable { var id: String; var mode: String; var raw: String; var instant: String; var outputs: [String: String] }

        let input = folder.appendingPathComponent("writing-test.json")
        guard let data = try? Data(contentsOf: input), let test = try? JSONDecoder().decode(TestFile.self, from: data) else {
            flash("No writing-test.json in that folder")
            return
        }
        let names = ["current"] + test.variants.keys.sorted()
        // Answers that worked last time are kept, so a run cut short by rate limits only redoes what failed.
        let resultsURL = folder.appendingPathComponent("writing-results.json")
        let earlier = (try? Data(contentsOf: resultsURL)).flatMap { try? JSONDecoder().decode([Result].self, from: $0) } ?? []
        var results: [Result] = []
        let total = test.items.count * names.count
        var done = 0
        for item in test.items {
            let instant = TextCleaner.clean(item.raw, options: cleanup, dictionary: dictionary)
            var outputs: [String: String] = [:]
            for name in names {
                done += 1
                writingTestProgress = "\(done) of \(total)"
                let base: WritingMode = item.mode == "pidginPro" ? .pidgin : (WritingMode(rawValue: item.mode) ?? .polish)
                let prompt: Prompt
                if name == "current" {
                    let rich = item.mode == "pidginPro"
                    prompt = Prompt(instructions: rich ? WritingMode.richPidginInstructions : base.instructions,
                                    reminder: rich ? WritingMode.richPidginReminder : base.taskReminder)
                } else if let custom = test.variants[name]?[item.mode] {
                    prompt = custom
                } else {
                    continue
                }
                if let kept = earlier.first(where: { $0.id == item.id && $0.mode == item.mode })?.outputs[name], !kept.hasPrefix("ERROR") {
                    outputs[name] = kept
                    outputs[name + ".check"] = AIWriter.looksLikeAnEdit(of: instant, result: kept, mode: base) ? "pasted" : "rejected, Instant pasted"
                    continue
                }
                let words = instant.split(whereSeparator: \.isWhitespace).count
                let full = prompt.reminder + AIWriter.vocabularyHint(dictionary) + "\n\n<text>\n\(instant)\n</text>"
                // Free model tiers allow a few thousand tokens a minute: on a rate limit, wait and try again.
                for attempt in 0..<6 {
                    do {
                        let reply = try await writer.cloud.respond(instructions: prompt.instructions, prompt: full, maxTokens: words * 2 + 400)
                        let cleaned = AIWriter.stripWrapping(reply)
                        outputs[name] = TextCleaner.tidy(TextCleaner.applyDictionary(cleaned, dictionary))
                        // What the app would do with it: paste it, or reject it and paste Instant.
                        outputs[name + ".check"] = AIWriter.looksLikeAnEdit(of: instant, result: cleaned, mode: base) ? "pasted" : "rejected, Instant pasted"
                        break
                    } catch {
                        outputs[name] = "ERROR: \(error)"
                        guard "\(error)".contains("429"), attempt < 5 else { break }
                        writingTestProgress = "\(done) of \(total), waiting for the rate limit"
                        try? await Task.sleep(for: .seconds(12))
                    }
                }
            }
            results.append(Result(id: item.id, mode: item.mode, raw: item.raw, instant: instant, outputs: outputs))
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        do {
            try encoder.encode(results).write(to: folder.appendingPathComponent("writing-results.json"))
            flash("Saved writing-results.json")
        } catch {
            flash("Couldn't save the results")
        }
        writingTestProgress = nil
    }

    // MARK: Restyle a past dictation (Pro)

    /// Writes an old dictation again in another style, from what you said (not from the old result), so
    /// Pidgin can still be translated and nothing a style dropped is lost. Uses your own style settings.
    func restyle(_ entry: HistoryEntry, to mode: WritingMode) async throws -> String {
        let instant = TextCleaner.clean(entry.raw, options: cleanup, dictionary: dictionary)
        Telemetry.count("feature", "restyle")
        guard mode.usesAI else { return instant }
        guard writer.isAvailable else { throw AIWriter.Failure.unavailable }
        let tuning = StyleTuning.load(mode)
        let rewritten = try await writer.rewrite(instant, mode: mode, vocabulary: dictionary, tuning: tuning,
                                                learned: StyleLearner.shared.note(for: entry.bundleID, mode: mode))
        return tuning.finish(TextCleaner.tidy(TextCleaner.applyDictionary(rewritten, dictionary)))
    }

    /// Saves a restyled version in place of the old one in History.
    func keepRestyle(_ entry: HistoryEntry, text: String, mode: WritingMode) {
        guard let index = history.firstIndex(where: { $0.id == entry.id }) else { return }
        var changed = history[index]
        changed.cleaned = text
        changed.mode = mode
        changed.engine = mode.usesAI ? aiEngineName : nil
        history[index] = changed
        if lastTranscript == entry.cleaned { lastTranscript = text }
        flash("Saved as \(mode.shortTitle)")
    }

    /// Adds one loudness reading to the waveform, at most about 25 times a second.
    private var lastLevelAt = Date.distantPast
    private var lastLoudAt = Date()
    private func pushLevel(_ level: CGFloat) {
        guard phase == .listening || micTesting, Date().timeIntervalSince(lastLevelAt) > 0.04 else { return }
        lastLevelAt = Date()
        meter.push(level)
        // Hands-free ends by itself after 10 seconds of quiet, if that's switched on.
        if handsFree {
            if level > 0.15 { lastLoudAt = Date() }
            let autoStop = UserDefaults.standard.object(forKey: "handsFreeAutoStop") as? Bool ?? true
            if autoStop, Date().timeIntervalSince(lastLoudAt) > 10 { finishHandsFree() }
        }
    }

    private var isError: Bool {
        if case .error = phase { return true }
        return false
    }

    private func show(error message: String, seconds: Double = 2.5) {
        recorder.stop()
        AudioDucker.shared.end()
        handsFree = false
        waitingForSecondTap = false
        phase = .error(message)
        overlay.show()
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self, self.phase == .error(message) else { return }
            self.phase = .idle
            self.overlay.hide()
        }
    }
}


#if DEBUG
/// Debug builds only (Yves, 9 Nov 2026: the app lags). Prints how long the numbers behind Home and Progress
/// take, how often the window is asked to redraw, and every moment the main thread is stuck for over 100 ms.
@MainActor
enum LagWatch {
    private static var changes = 0
    private static var watcher: AnyCancellable?

    static func start(_ state: AppState) {
        // How heavy the numbers are with this history.
        let t0 = CFAbsoluteTimeGetCurrent()
        let stats = Stats(history: state.history, goal: state.dailyGoal)
        _ = stats.streak; let t1 = CFAbsoluteTimeGetCurrent()
        _ = stats.level; let t2 = CFAbsoluteTimeGetCurrent()
        _ = stats.levelTitle; _ = stats.levelProgress; _ = stats.xpToNext; let t3 = CFAbsoluteTimeGetCurrent()
        _ = stats.summary(0); _ = stats.summary(1); let t4 = CFAbsoluteTimeGetCurrent()
        _ = stats.topFillers(0); let t5 = CFAbsoluteTimeGetCurrent()
        _ = stats.badges; let t6 = CFAbsoluteTimeGetCurrent()
        let ms = { (a: Double, b: Double) in Int((b - a) * 1000) }
        print("Sayd lag: history \(state.history.count) dictations, \(stats.totalWords) words")
        print("Sayd lag: streak \(ms(t0, t1)) ms, level \(ms(t1, t2)) ms, level title+progress+xp \(ms(t2, t3)) ms, two week summaries \(ms(t3, t4)) ms, top fillers \(ms(t4, t5)) ms, badges \(ms(t5, t6)) ms")

        // How often anything in AppState asks every open screen to redraw.
        watcher = state.objectWillChange.sink { _ in changes += 1 }
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { _ in
            Task { @MainActor in
                if changes > 0 { print("Sayd lag: \(changes) redraw requests in the last 5 s (phase \(state.phase), page \(state.page))") }
                changes = 0
            }
        }

        // The main thread being stuck: a background clock checks every 50 ms.
        let queue = DispatchQueue(label: "sayd.lagwatch")
        var waiting = false
        var sentAt = 0.0
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + 2, repeating: .milliseconds(50))
        timer.setEventHandler {
            let now = CFAbsoluteTimeGetCurrent()
            if waiting {
                let stuck = Int((now - sentAt) * 1000)
                return
            }
            waiting = true
            sentAt = now
            DispatchQueue.main.async {
                let late = Int((CFAbsoluteTimeGetCurrent() - sentAt) * 1000)
                let page = MainActor.assumeIsolated { "\(state.page)" }
                if late >= 100 { print("Sayd lag: main thread was stuck \(late) ms (page \(page))") }
                queue.async { waiting = false }
            }
        }
        timer.resume()
        lagTimer = timer
    }
    private static var lagTimer: DispatchSourceTimer?
}
#endif
