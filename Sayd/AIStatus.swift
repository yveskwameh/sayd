import FoundationModels

/// Asks macOS whether Apple's on-device AI model is ready on this Mac.
/// Polish, Structure and Pidgin to English need this model.
enum AIStatus {
    static func describe() -> String {
        switch SystemLanguageModel.default.availability {
        case .available:
            return "Apple AI: ready"
        case .unavailable(.deviceNotEligible):
            return "Apple AI: not supported on this Mac"
        case .unavailable(.appleIntelligenceNotEnabled):
            return "Apple AI: Apple Intelligence is off"
        case .unavailable(.modelNotReady):
            return "Apple AI: still downloading"
        case .unavailable:
            return "Apple AI: unavailable"
        }
    }
}
