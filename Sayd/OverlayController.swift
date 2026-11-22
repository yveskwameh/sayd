import AppKit
import SwiftUI
import Combine

/// Where the pill appears on screen.
enum PillSpot: String, CaseIterable, Identifiable {
    case bottom, top, cursor
    var id: String { rawValue }

    var title: String {
        switch self {
        case .bottom: return "Bottom centre"
        case .top: return "Top centre"
        case .cursor: return "Near the cursor"
        }
    }
}

/// The small floating pill near the bottom of the screen.
/// It's a non-activating panel, so it never steals focus from the app you're typing in.
@MainActor
final class OverlayController {
    private var panel: NSPanel?
    private var visible = false
    private var hideToken = 0
    private weak var state: AppState?
    private let size = NSSize(width: 460, height: 76)
    private var watching: AnyCancellable?

    func attach(state: AppState) {
        self.state = state
        let panel = NSPanel(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isFloatingPanel = true
        panel.level = .statusBar
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        panel.acceptsMouseMovedEvents = true
        // The pill never makes Sayd the active app, and macOS ignores cursor changes from an app in the background,
        // so the hand never showed over the pill's buttons (Yves, 23 Nov 2026). This lets Sayd set the cursor while
        // another app is in front, the way window managers and screenshot tools do. Only pillPointer() uses it.
        BackgroundCursor.enable()

        let host = ClickThroughHostingView(rootView: OverlayView(state: state))
        host.frame = NSRect(origin: .zero, size: size)
        panel.contentView = host
        self.panel = panel
        // Whether the pill takes clicks follows what it shows (Done while hands-free, Undo, Try again, thumbs), so a
        // button never sits under a pill that lets clicks fall through to the app behind. Before, this was only set
        // when the pill appeared, so a change while it was already showing could leave its buttons dead.
        watching = state.objectWillChange
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in
                guard let self, let panel = self.panel, let state = self.state else { return }
                let ignore = !state.pillInteractive
                if panel.ignoresMouseEvents != ignore { panel.ignoresMouseEvents = ignore }
            }
    }

    func show() {
        guard let panel else { return }
        let screen = NSScreen.screens.first { $0.frame.contains(NSEvent.mouseLocation) } ?? NSScreen.main
        if let frame = screen?.visibleFrame {
            let mouse = NSEvent.mouseLocation
            var origin: NSPoint
            switch state?.pillSpot ?? .bottom {
            case .bottom:
                origin = NSPoint(x: frame.midX - size.width / 2, y: frame.minY + 28)
            case .top:
                origin = NSPoint(x: frame.midX - size.width / 2, y: frame.maxY - size.height - 12)
            case .cursor:
                origin = NSPoint(x: mouse.x - size.width / 2, y: mouse.y - size.height - 24)
                origin.x = min(max(origin.x, frame.minX + 8), frame.maxX - size.width - 8)
                origin.y = min(max(origin.y, frame.minY + 8), frame.maxY - size.height - 8)
            }
            hideToken += 1
            if !visible || !panel.isVisible {
                // Slide up and fade in, with a little overshoot.
                let fromTop = (state?.pillSpot ?? .bottom) == .top
                panel.alphaValue = 0
                panel.setFrameOrigin(NSPoint(x: origin.x, y: origin.y + (fromTop ? 16 : -16)))
                panel.orderFrontRegardless()
                NSAnimationContext.runAnimationGroup { context in
                    context.duration = 0.28
                    context.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 1.3, 0.4, 1)
                    panel.animator().alphaValue = 1
                    panel.animator().setFrameOrigin(origin)
                }
                visible = true
            }
        }
        panel.ignoresMouseEvents = !(state?.pillInteractive ?? false)
        panel.orderFrontRegardless()
    }

    func hide() {
        guard let panel, visible else { return }
        visible = false
        hideToken += 1
        let token = hideToken
        let fromTop = (state?.pillSpot ?? .bottom) == .top
        let target = NSPoint(x: panel.frame.origin.x, y: panel.frame.origin.y + (fromTop ? 10 : -10))
        NSAnimationContext.runAnimationGroup({ context in
            context.duration = 0.18
            context.timingFunction = CAMediaTimingFunction(name: .easeIn)
            panel.animator().alphaValue = 0
            panel.animator().setFrameOrigin(target)
        }, completionHandler: { [weak self] in
            MainActor.assumeIsolated {
                guard let self, self.hideToken == token else { return }
                panel.orderOut(nil)
            }
        })
    }
}

/// Lets the pill's buttons work on the first click, without Sayd taking focus from your app.
final class ClickThroughHostingView<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    /// Hover (the hand cursor, the buttons' hover feel) has to work while Sayd is in the background, so the pill
    /// tracks the pointer whether or not Sayd is the active app.
    private var always: NSTrackingArea?
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let always { removeTrackingArea(always) }
        let area = NSTrackingArea(rect: .zero, options: [.activeAlways, .mouseMoved, .mouseEnteredAndExited, .inVisibleRect, .cursorUpdate],
                                  owner: self, userInfo: nil)
        addTrackingArea(area)
        always = area
    }
}

/// The pill itself. Matches the Evergreen design: the app's icon on the left,
/// then what Sayd is doing right now.
struct OverlayView: View {
    @ObservedObject var state: AppState

    var body: some View {
        HStack(spacing: 10) {
            if showsApp, let icon = state.targetApp?.icon {
                Image(nsImage: icon)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: 28, height: 28)
                    .help(state.targetApp?.name ?? "")
            } else if showsApp {
                RoundedRectangle(cornerRadius: 7)
                    .fill(Palette.sunken)
                    .frame(width: 28, height: 28)
                    .overlay(HugeIcon("hi-laptop", size: 16).foregroundStyle(Palette.muted))
            }
            Group { content }
                .id(contentKey)
                .transition(AnyTransition.opacity.combined(with: AnyTransition.scale(scale: 0.85)))
        }
        .padding(.leading, showsApp ? 8 : 14)
        .padding(.trailing, 16)
        .frame(height: 44)
        .background(Capsule().fill(Palette.pill))
        .overlay(Capsule().strokeBorder(ringColor, lineWidth: 1))
        .background(Capsule().fill(glowColor).padding(-4))
        .animation(.spring(duration: 0.4, bounce: 0.35), value: contentKey)
        .frame(width: 460, height: 76)
    }

    /// Changes whenever the pill shows something different, so the switch can animate.
    private var contentKey: String {
        switch state.phase {
        case .idle:
            switch state.notice {
            case .some(.pasted): return "pasted"
            case .some(.styleSwitched(let mode, _)): return "style-\(mode.rawValue)"
            case .some(.downloading): return "downloading"
            case .some(.nothingHeard): return "nothing"
            case .some(.celebrate(let text, _)): return "celebrate-\(text)"
            case .some(.limitReached): return "limit"
            case .some(.tasteUsed): return "taste"
            case .some(.update): return "update"
            case .some(.failed(let id)): return "failed-\(id)"
            case .some(.signIn(let signedIn)): return "signin-\(signedIn)"
            case .some(.thumbs): return "thumbs"
            case .none: return "idle"
            }
        case .listening: return state.handsFree ? "handsfree" : "listening"
        case .transcribing, .polishing: return "writing"
        case .error(let message): return "error-\(message)"
        }
    }

    private var showsApp: Bool {
        if case .error = state.phase { return false }
        if state.phase == .idle, state.notice == .downloading { return false }
        return true
    }

    @ViewBuilder
    private var content: some View {
        switch state.phase {
        case .listening:
            HugeIcon(state.handsFree ? "hi-lock" : "hi-mic", size: 18)
                .foregroundStyle(state.handsFree ? Palette.accentText : Palette.record)
                .help(state.handsFree ? "Hands-free. Press your talk key or Done to finish, Esc to cancel." : "")
            Waveform(meter: state.meter)
            if let started = state.recordingStartedAt {
                TimelineView(.periodic(from: started, by: 1)) { context in
                    Text(Self.clock(context.date.timeIntervalSince(started)))
                        .font(.geist(12, .medium))
                        .monospacedDigit()
                        .foregroundStyle(Palette.muted)
                }
            }
            if state.handsFree {
                PillAction(label: "Done", icon: "hi-check", primary: true) { state.finishHandsFree() }
            }
        case .transcribing, .polishing:
            HugeIcon("hi-sparkles", size: 18).foregroundStyle(Palette.accentText)
            Shimmer()
            Text(state.phase == .polishing ? "Polishing" : "Writing")
                .font(.geist(13, .semibold))
                .foregroundStyle(Palette.ink)
        case .error(let message):
            HugeIcon(message.lowercased().contains("hear") ? "hi-mic" : "hi-info", size: 18)
                .foregroundStyle(Palette.warnText)
            Text(message)
                .font(.geist(13, .semibold))
                .foregroundStyle(Palette.ink)
                .lineLimit(1)
                .truncationMode(.tail)
        case .idle:
            if let notice = state.notice { noticeView(notice) }
        }
    }

    @ViewBuilder
    private func noticeView(_ notice: PillNotice) -> some View {
        switch notice {
        case .pasted(let words, _, let copied):
            HugeIcon("hi-check", size: 18).foregroundStyle(Palette.accentText)
            // When the AI style didn't go through, the label itself says what was pasted (short, so it never cuts off).
            Text(copied ? "Copied" : (state.rewriteFailed != nil && !Account.shared.limitReached ? "Pasted as Instant" : "Pasted"))
                .font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1).fixedSize()
            if Account.shared.limitReached {
                // Free plan, cloud words used up: a small reminder each time you dictate.
                Button { state.openSettings(.account) } label: {
                    HStack(spacing: 5) {
                        HugeIcon("hi-laptop", size: 12)
                        Text("Private until Monday").font(.geist(11.5, .semibold)).lineLimit(1)
                    }
                    .foregroundStyle(Palette.accentText)
                    .padding(.horizontal, 9)
                    .frame(height: 24)
                    .background(Capsule().fill(Palette.accentSoft))
                }
                .buttonStyle(.pointer)
                .pillPointer()
            } else {
                if state.rewriteFailed == nil {
                    Text("\(words) \(words == 1 ? "word" : "words")").font(.geist(12)).foregroundStyle(Palette.muted)
                }
            }
            if !copied {
                Color.clear.frame(width: 4, height: 1)
                PillAction(label: "Undo", icon: "hi-undo") { state.undoPaste() }
                if !Account.shared.limitReached {
                    PillAction(label: "Original", icon: "hi-mic") { state.pasteOriginal() }
                }
            }
        case .styleSwitched(let mode, let app):
            HStack(spacing: 4) {
                ForEach(WritingMode.allCases) { item in
                    HugeIcon(item.icon, size: 13)
                        .foregroundStyle(item == mode ? Palette.onAccent : Palette.muted)
                        .frame(width: 24, height: 24)
                        .background(Circle().fill(item == mode ? Palette.accent : Palette.pillSunken))
                }
            }
            Text(mode.shortTitle).font(.geist(13, .semibold)).foregroundStyle(Palette.ink)
            Text(app.map { "for \($0)" } ?? "⌃⌥\((WritingMode.allCases.firstIndex(of: mode) ?? 0) + 1)")
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
                .lineLimit(1)
        case .downloading:
            HugeIcon("hi-download", size: 18).foregroundStyle(Palette.accentText)
            Text("Private AI").font(.geist(13, .semibold)).foregroundStyle(Palette.ink)
            if let fraction = downloadFraction {
                Capsule()
                    .fill(Palette.pillSunken)
                    .frame(width: 90, height: 6)
                    .overlay(alignment: .leading) {
                        Capsule().fill(Palette.accent).frame(width: 90 * fraction, height: 6)
                    }
                Text("\(Int(fraction * 100))%").font(.geist(12, .medium)).monospacedDigit().foregroundStyle(Palette.muted)
            }
            Text("Instant until ready").font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(1)
        case .celebrate(let text, let icon):
            HugeIcon(icon, size: 18).foregroundStyle(Palette.gold)
            Text(text).font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
            HugeIcon("hi-sparkles", size: 15).foregroundStyle(Palette.gold)
        case .update:
            HugeIcon("hi-download", size: 18).foregroundStyle(Palette.accentText)
            if Updates.shared.now == .ready {
                Text(Updates.shared.required ? "Update to keep dictating" : "Important update ready")
                    .font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
                PillAction(label: "Restart", icon: "hi-refresh") { Updates.shared.restart() }
            } else {
                Text("Update Sayd to keep dictating").font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
                Text("Getting it now").font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(1)
            }
        case .tasteUsed:
            HugeIcon("hi-sparkles", size: 18).foregroundStyle(Palette.gold)
            Text("Pro words used until Monday").font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
            PillAction(label: "Upgrade", icon: "hi-sparkles") { state.openSettings(.account) }
        case .limitReached:
            HugeIcon("hi-laptop", size: 18).foregroundStyle(Palette.accentText)
            Text("Private mode until Monday").font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
            PillAction(label: "Upgrade", icon: "hi-sparkles") { state.openSettings(.account) }
        case .signIn(let signedIn):
            HugeIcon("hi-mic", size: 18).foregroundStyle(Palette.accentText)
            Text(signedIn ? "Finish setup to start dictating"
                 : Account.shared.signedOutElsewhere ? "Signed in on another computer" : "Sign in to start dictating")
                .font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
            PillAction(label: "Open Sayd", icon: "hi-home", primary: true) {
                state.dismissNotice()
                state.openMainWindow?()
                NSApp.activate()
            }
        case .failed(let id):
            let offline = state.failed.first(where: { $0.id == id })?.reason == "No internet connection"
            HugeIcon(offline ? "hi-wifioff" : "hi-refresh", size: 18).foregroundStyle(Palette.warnText)
            Text(offline ? "No internet" : "Didn't go through")
                .font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
            PillAction(label: "Try again", icon: "hi-refresh", primary: true) { state.retry(id, fromPill: true) }
            if !offline {
                PillAction(label: "Tell us", icon: "hi-message") { state.openFeedback(.failed) }
            }
        case .thumbs(let mode, let app):
            HugeIcon("hi-message", size: 18).foregroundStyle(Palette.accentText)
            Text("Did this come out right?").font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1).fixedSize()
            PillAction(label: "Yes", icon: "hi-thumb-up") { state.thumbs(up: true, mode: mode, app: app) }
            PillAction(label: "No", icon: "hi-thumb-down") { state.thumbs(up: false, mode: mode, app: app) }
        case .nothingHeard:
            HugeIcon("hi-mic", size: 18).foregroundStyle(Palette.muted)
            HStack(spacing: 3) {
                ForEach(0..<8, id: \.self) { _ in
                    Capsule().fill(Palette.muted).frame(width: 3, height: 3)
                }
            }
            Text("Didn't catch that").font(.geist(13, .semibold)).foregroundStyle(Palette.ink)
            PillAction(label: "Check mic", icon: "hi-settings") { state.openSettings(.microphone) }
        }
    }

    private var downloadFraction: Double? {
        if case .downloading(let fraction) = state.qwen.status { return fraction }
        return nil
    }

    private var ringColor: Color {
        if state.phase == .idle, case .some(.styleSwitched) = state.notice { return Palette.accent }
        if state.phase == .idle, case .some(.celebrate) = state.notice { return Palette.gold }
        if state.phase == .idle, case .some(.limitReached) = state.notice { return Palette.accent }
        switch state.phase {
        case .listening: return state.handsFree ? Palette.accent : Palette.record
        case .transcribing, .polishing: return Palette.accent
        case .error: return Palette.warnText
        case .idle: return Palette.pillLine
        }
    }

    private var glowColor: Color {
        if state.phase == .idle, case .some(.styleSwitched) = state.notice { return Palette.accent.opacity(0.14) }
        if state.phase == .idle, case .some(.celebrate) = state.notice { return Palette.gold.opacity(0.16) }
        if state.phase == .idle, case .some(.limitReached) = state.notice { return Palette.accent.opacity(0.14) }
        switch state.phase {
        case .listening: return (state.handsFree ? Palette.accent : Palette.record).opacity(0.14)
        case .transcribing, .polishing: return Palette.accent.opacity(0.14)
        case .error: return Palette.warnText.opacity(0.12)
        case .idle: return .clear
        }
    }

    private static func clock(_ seconds: TimeInterval) -> String {
        let s = max(0, Int(seconds))
        return String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// A small button on the pill, like Undo or Done.
private struct PillAction: View {
    let label: String
    let icon: String
    var primary = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                HugeIcon(icon, size: 13)
                Text(label).font(.geist(12, .semibold))
            }
            .foregroundStyle(primary ? Palette.onAccent : Palette.ink)
            .padding(.horizontal, 10)
            .frame(height: 28)
            .background(Capsule().fill(primary ? Palette.accent : Palette.pillSunken))
            .contentShape(Capsule())
        }
        .buttonStyle(.pointer)
        .pillPointer()
    }
}

extension View {
    /// The hand cursor over the pill's buttons. The pill never makes Sayd the active app (so your app keeps its
    /// typing), and macOS only applies an app's own cursors while it's active, so the usual link pointer never
    /// showed there. This sets the hand on every move over the button and puts the arrow back when the pointer leaves.
    func pillPointer() -> some View {
        onContinuousHover { phase in
            switch phase {
            case .active: NSCursor.pointingHand.set()
            case .ended: NSCursor.arrow.set()
            }
        }
        .onHover { inside in (inside ? NSCursor.pointingHand : NSCursor.arrow).set() }
    }
}

/// Live bars that move with your voice.
private struct Waveform: View {
    @ObservedObject var meter: LevelMeter
    private var levels: [CGFloat] { meter.levels }

    var body: some View {
        HStack(alignment: .center, spacing: 3) {
            ForEach(Array(levels.enumerated()), id: \.offset) { _, level in
                Capsule()
                    .fill(Palette.accent)
                    .frame(width: 3, height: 4 + 20 * level)
            }
        }
        .frame(height: 24)
        .animation(.linear(duration: 0.08), value: levels)
    }
}

/// A soft light sweeping across a bar while Sayd writes.
private struct Shimmer: View {
    @State private var phase: CGFloat = -1

    var body: some View {
        Capsule()
            .fill(Palette.pillSunken)
            .frame(width: 92, height: 6)
            .overlay(
                GeometryReader { geo in
                    Capsule()
                        .fill(LinearGradient(colors: [.clear, Palette.accent, .clear], startPoint: .leading, endPoint: .trailing))
                        .frame(width: geo.size.width * 0.6)
                        .offset(x: phase * geo.size.width)
                }
            )
            .clipShape(Capsule())
            .onAppear {
                withAnimation(.linear(duration: 1.1).repeatForever(autoreverses: false)) { phase = 1 }
            }
    }
}

/// Lets Sayd change the cursor while another app is active (CoreGraphics' "SetsCursorInBackground" setting on Sayd's
/// own window-server connection). Not in Apple's public headers, so it's looked up when Sayd starts and simply does
/// nothing if a future macOS removes it.
enum BackgroundCursor {
    private typealias DefaultConnection = @convention(c) () -> Int32
    private typealias SetProperty = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32
    private static var done = false

    static func enable() {
        guard !done else { return }
        done = true
        guard let handle = dlopen("/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices", RTLD_LAZY),
              let connectionSymbol = dlsym(handle, "_CGSDefaultConnection"),
              let setSymbol = dlsym(handle, "CGSSetConnectionProperty") else {
            debugLog("Sayd: background cursor not available")
            return
        }
        let connection = unsafeBitCast(connectionSymbol, to: DefaultConnection.self)()
        let set = unsafeBitCast(setSymbol, to: SetProperty.self)
        let result = set(connection, connection, "SetsCursorInBackground" as CFString, kCFBooleanTrue)
        debugLog("Sayd: background cursor", result == 0 ? "on" : "failed (\(result))")
    }
}

