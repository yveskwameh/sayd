# Sayd

Hold a key, talk, let go. Clean text appears wherever your cursor is.
Native Swift Mac app. Speech runs on the Mac with Apple's on-device engine.

## Week 1 scope

- Menu bar app (no Dock icon)
- Hold **Right Option** to dictate. Quick taps and Option shortcuts are ignored.
- Records with AVAudioEngine, transcribes with Apple SpeechAnalyzer (on device)
- Live words in a floating pill at the bottom of the screen
- Pastes at the cursor, then restores your clipboard
- Menu shows permissions and whether Apple's on-device AI model is ready

## First-time setup

1. Install XcodeGen (it creates the Xcode project from `project.yml`):
   ```
   brew install xcodegen
   ```
2. In Terminal, go to this folder and generate the project:
   ```
   cd ~/Documents/Porjects/sayd
   xcodegen generate
   ```
3. Open `Sayd.xcodeproj` in Xcode.
4. Click **Sayd** (blue icon, top of the left sidebar) > **Signing & Capabilities** > **Team** > pick your Apple ID (Personal Team).
   Keep the same team every time, so macOS remembers Sayd's permissions between builds.
5. Press **Cmd+R** to build and run. A waveform icon appears in the menu bar.
6. Allow **Microphone** when asked.
7. Allow **Accessibility**: System Settings > Privacy & Security > Accessibility > switch **Sayd** on.
8. Click into any text box (Notes, Claude), hold Right Option, speak, let go.

Run `xcodegen generate` again whenever new Swift files are added.

## Files

| File | Job |
| --- | --- |
| `SaydApp.swift` | App entry and menu bar menu |
| `AppState.swift` | Runs one dictation: hotkey, record, transcribe, paste |
| `HotkeyMonitor.swift` | Right Option tap-versus-hold logic |
| `AudioRecorder.swift` | Microphone recording |
| `SpeechEngine.swift` | Apple SpeechAnalyzer, the only file that talks to the speech API |
| `Paster.swift` | Paste at the cursor, restore the clipboard |
| `OverlayController.swift` | Floating pill that never takes focus |
| `Permissions.swift` | Microphone and Accessibility checks |
| `AIStatus.swift` | Checks Apple's on-device AI model |
| `QwenEngine.swift` | Downloads and runs Qwen on your Mac with MLX, for Macs without Apple's AI |
| `HubBridge.swift` | Connects MLX to Hugging Face for the Qwen download |
| `CloudAI.swift` | Cloud AI providers (Groq, Cerebras, Gemini, Claude, Kimi) for testing |
| `KeychainStore.swift` | Saves API keys in the macOS Keychain |
| `AIWriter.swift` | Writing styles on Apple's on-device AI, with a timeout and safety checks |
| `TextCleaner.swift` | Instant cleanup: fillers, repeats, spoken punctuation, "scratch that", dictionary |
| `Store.swift` | Saves dictionary and history in ~/Library/Application Support/Sayd |
| `MainWindow.swift` | The Sayd window: History, Dictionary, Settings |
