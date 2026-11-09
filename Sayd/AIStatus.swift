/// Asks macOS whether Apple's on-device AI model is ready on this Mac.
/// Polish, Structure and Pidgin to English use it when it is (macOS 26 and later); otherwise Qwen or the cloud.
enum AIStatus {
    @MainActor static func describe() -> String { AppleAI.describe() }
}
